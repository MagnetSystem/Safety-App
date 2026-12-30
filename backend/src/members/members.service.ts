import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthenticatedUser } from '../auth/types/jwt-payload.interface';
import { QueryMembersDto } from './dto/query-members.dto';
import { UpdateMemberProfileDto } from './dto/update-member-profile.dto';
import { EmailsService } from '../mail/emails.service';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { Paginated } from '../common/dto/pagination.dto';
import { isOrgOperator } from '../common/org-roles';
import { ADULT_AGE, MIN_AGE, birthDateLimit, isUnder, parentPermission, parseBirthDate, requireMinimumAge } from '../common/age';
import { NotificationsService } from '../notifications/notifications.service';
import { GiveParentPermissionDto } from './dto/parent-permission.dto';
import { askForParentPermission } from './parent-permission';

const BCRYPT_ROUNDS = 10;

/** Health details of someone under 18 are kept only once a parent has agreed. */
const HEALTH_FIELDS = ['bloodGroup', 'medicalConditions', 'allergies', 'disability'] as const;

const PROFILE_INCLUDE = {
  user: { select: { id: true, email: true, isActive: true, createdAt: true } },
  organization: {
    select: {
      id: true,
      name: true,
      code: true,
      industry: true,
      settings: true,
      organizationType: {
        select: {
          slug: true,
          label: true,
          blurb: true,
          memberFields: true,
          orgSetupFields: true,
          features: true,
        },
      },
    },
  },
  assignedDepartment: { select: { id: true, name: true, slug: true } },
} as const;

@Injectable()
export class MembersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly emails: EmailsService,
    private readonly notifications: NotificationsService,
  ) {}

  async findAll(requester: AuthenticatedUser, query: QueryMembersDto): Promise<Paginated<unknown>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const where: Prisma.MemberWhereInput = {};

    if (isOrgOperator(requester.role)) {
      where.organizationId = requester.organizationId!;
    } else if (query.collegeId) {
      where.organizationId = query.collegeId;
    }

    if (query.parentPermission === 'NEEDED') {
      where.dateOfBirth = { gt: birthDateLimit(ADULT_AGE) };
      where.parentPermissionAt = null;
    }

    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { memberNumber: { contains: query.search, mode: 'insensitive' } },
        { mobile: { contains: query.search, mode: 'insensitive' } },
        { department: { contains: query.search, mode: 'insensitive' } },
        { user: { email: { contains: query.search, mode: 'insensitive' } } },
        { assignedDepartment: { name: { contains: query.search, mode: 'insensitive' } } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.member.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: PROFILE_INCLUDE,
      }),
      this.prisma.member.count({ where }),
    ]);

    return {
      items: items.map((item) => ({
        ...item,
        studentNumber: item.memberNumber,
        collegeId: item.organizationId,
        college: item.organization,
        parentPermission: parentPermission(item),
      })),
      total,
      page,
      pageSize,
    };
  }

  async findOneForRequester(requester: AuthenticatedUser, id: string) {
    const member = await this.prisma.member.findUnique({ where: { id }, include: PROFILE_INCLUDE });
    if (!member) throw new NotFoundException('Member not found');

    if (isOrgOperator(requester.role) && member.organizationId !== requester.organizationId) {
      throw new ForbiddenException('This member belongs to a different organization');
    }
    return { ...member, parentPermission: parentPermission(member) };
  }

  async giveParentPermission(requester: AuthenticatedUser, id: string, dto: GiveParentPermissionDto) {
    const member = await this.findOneForRequester(requester, id);
    if (member.parentPermission === 'AGE_UNKNOWN') {
      throw new BadRequestException('This member has not given their date of birth yet.');
    }
    if (member.parentPermission === 'NOT_NEEDED') {
      throw new BadRequestException('This member is 18 or older, so no permission is needed.');
    }
    const staff = await this.prisma.orgStaff.findUnique({ where: { userId: requester.id }, select: { name: true } });
    await this.prisma.member.update({
      where: { id },
      data: {
        guardianName: dto.parentName.trim(),
        guardianPhone: dto.parentPhone?.trim() || null,
        parentPermissionAt: new Date(),
        parentPermissionMethod: dto.method,
        parentPermissionById: requester.id,
        parentPermissionByName: staff?.name ?? requester.email,
      },
    });
    if (member.parentPermission === 'NEEDED') {
      await this.notifications.create({
        userId: member.userId,
        type: 'GENERIC',
        title: 'You’re all set',
        body: 'Your organization confirmed your parent’s permission. You can now use all of Sayaa.',
      });
    }
    return this.findOneForRequester(requester, id);
  }

  /** The parent changed their mind. Who gave it and when stays in the audit log. */
  async withdrawParentPermission(requester: AuthenticatedUser, id: string) {
    const member = await this.findOneForRequester(requester, id);
    if (!member.parentPermissionAt) throw new BadRequestException('There is no permission to remove.');
    await this.prisma.member.update({
      where: { id },
      data: {
        parentPermissionAt: null,
        parentPermissionMethod: null,
        parentPermissionById: null,
        parentPermissionByName: null,
        // They were kept on the strength of that permission.
        ...(member.parentPermission === 'GIVEN'
          ? { bloodGroup: null, medicalConditions: null, allergies: null, disability: null }
          : {}),
      },
    });
    return this.findOneForRequester(requester, id);
  }

  async correctBirthDate(requester: AuthenticatedUser, id: string, value: string) {
    await this.findOneForRequester(requester, id);
    const dateOfBirth = parseBirthDate(value);
    if (isUnder(MIN_AGE, dateOfBirth)) {
      throw new BadRequestException('Sayaa is for people aged 13 and over. If this date is right, ask Sayaa support to delete the account.');
    }
    await this.prisma.member.update({ where: { id }, data: { dateOfBirth } });
    return this.findOneForRequester(requester, id);
  }

  async findMe(userId: string) {
    const member = await this.prisma.member.findUnique({
      where: { userId },
      include: PROFILE_INCLUDE,
    });
    if (!member) throw new NotFoundException('Member profile not found');
    return {
      ...member,
      studentNumber: member.memberNumber,
      collegeId: member.organizationId,
      college: member.organization,
      parentPermission: parentPermission(member),
    };
  }

  async updateMe(userId: string, dto: UpdateMemberProfileDto) {
    const member = await this.prisma.member.findUnique({ where: { userId } });
    if (!member) throw new NotFoundException('Member profile not found');

    const { studentNumber, assignedDepartmentId, profile, ...rest } = dto;
    if (assignedDepartmentId) {
      const department = await this.prisma.department.findFirst({
        where: { id: assignedDepartmentId, organizationId: member.organizationId ?? '' },
        select: { id: true },
      });
      if (!department) throw new BadRequestException('Department must belong to your organization');
    }
    // Preserve existing profile answers when saving only a subset of fields.
    const existingProfile = (member.profile && typeof member.profile === 'object' ? member.profile : {}) as object;
    const dateOfBirth = this.nextBirthDate(member.dateOfBirth, dto.dateOfBirth);
    const permission = parentPermission({ dateOfBirth, parentPermissionAt: member.parentPermissionAt });
    if (permission === 'NEEDED' && HEALTH_FIELDS.some((key) => !!dto[key]?.trim() && dto[key] !== member[key])) {
      throw new ForbiddenException('You can add medical details once your organization confirms your parent’s permission.');
    }
    const updated = await this.prisma.member.update({
      where: { userId },
      data: {
        ...rest,
        ...(studentNumber !== undefined ? { memberNumber: studentNumber } : {}),
        ...(assignedDepartmentId !== undefined ? { assignedDepartmentId } : {}),
        ...(profile !== undefined ? { profile: { ...existingProfile, ...(profile as object) } } : {}),
        dateOfBirth: dateOfBirth ?? undefined,
      },
      include: PROFILE_INCLUDE,
    });
    if (permission === 'NEEDED' && !member.dateOfBirth && member.organizationId) {
      await askForParentPermission(this.prisma, this.notifications, {
        id: member.id, name: updated.name, organizationId: member.organizationId,
      });
    }
    return { ...updated, parentPermission: permission };
  }

  /** Someone who said they are under 18 cannot make themselves an adult; their organization can correct a mistake. */
  private nextBirthDate(current: Date | null, value?: string): Date | null {
    if (!value) return current;
    const next = parseBirthDate(value);
    if (current && next.getTime() === current.getTime()) return current;
    requireMinimumAge(next);
    if (current && isUnder(ADULT_AGE, current) && !isUnder(ADULT_AGE, next)) {
      throw new ForbiddenException('To correct your date of birth, ask your organization or write to Sayaa support.');
    }
    return next;
  }

  async joinOrganization(userId: string, joinCode: string) {
    const member = await this.prisma.member.findUnique({ where: { userId } });
    if (!member) throw new NotFoundException('Member profile not found');
    if (member.organizationId) {
      throw new BadRequestException('You already belong to an organization');
    }

    const organization = await this.prisma.bypassRls(() =>
      this.prisma.organization.findUnique({ where: { joinCode: joinCode.trim().toUpperCase() } }),
    );
    if (!organization || organization.status !== 'ACTIVE') {
      throw new BadRequestException('Join code is invalid or the organization is not active');
    }

    const joined = await this.prisma.bypassRls(() =>
      this.prisma.member.update({
        where: { userId },
        data: { organizationId: organization.id },
        include: PROFILE_INCLUDE,
      }),
    );
    const permission = parentPermission(joined);
    if (permission === 'NEEDED') {
      await askForParentPermission(this.prisma, this.notifications, {
        id: joined.id, name: joined.name, organizationId: organization.id,
      });
    }
    return { ...joined, parentPermission: permission };
  }

  async exportMe(userId: string) {
    const member = await this.prisma.member.findUnique({
      where: { userId },
      include: {
        user: { select: { email: true, role: true, createdAt: true, privacyVersion: true, privacyAcceptedAt: true } },
        organization: { select: { name: true, code: true } },
        incidents: {
          orderBy: { createdAt: 'asc' },
          include: {
            timeline: { orderBy: { createdAt: 'asc' } },
            messages: { orderBy: { createdAt: 'asc' } },
            evidence: { select: { fileName: true, type: true, createdAt: true } },
          },
        },
      },
    });
    if (!member) throw new NotFoundException('Member profile not found');

    const notifications = await this.prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
      select: { type: true, title: true, body: true, isRead: true, createdAt: true },
    });

    return {
      exportedAt: new Date().toISOString(),
      account: member.user,
      organization: member.organization,
      profile: member,
      notifications,
    };
  }

  async deleteMe(userId: string) {
    const member = await this.prisma.member.findUnique({ where: { userId } });
    if (!member) throw new NotFoundException('Member profile not found');

    // Row-level security refuses to save an incident that no longer belongs to the caller, so this runs
    // without it. Every query below is limited to this member.
    const { email } = await this.prisma.bypassRls(() =>
      this.prisma.$transaction(async (tx) => {
        // An SOS sent without an organization has nobody left to keep it for.
        await tx.incident.deleteMany({ where: { memberId: member.id, organizationId: null } });
        await tx.incident.updateMany({
          where: { memberId: member.id },
          data: { memberId: null },
        });
        return tx.user.delete({ where: { id: userId }, select: { email: true } });
      }),
    );
    this.emails.accountDeleted(email);

    return { success: true };
  }

  async resetPassword(memberId: string, dto: ResetPasswordDto) {
    const member = await this.prisma.member.findUnique({ where: { id: memberId } });
    if (!member) throw new NotFoundException('Member profile not found');

    const passwordHash = await bcrypt.hash(dto.newPassword, BCRYPT_ROUNDS);
    const user = await this.prisma.user.update({ where: { id: member.userId }, data: { passwordHash }, select: { email: true } });
    this.emails.passwordSetByAdmin(user.email);
    return { success: true };
  }

  async bulkImport(
    requester: AuthenticatedUser,
    rows: { name: string; email: string; memberNumber?: string }[],
  ) {
    if (!requester.organizationId) throw new ForbiddenException('Organization is required');
    if (rows.length === 0) throw new BadRequestException('No rows to import');
    if (rows.length > 500) throw new BadRequestException('Import is limited to 500 rows at a time');

    const created: { email: string; temporaryPassword: string }[] = [];
    const errors: { email: string; error: string }[] = [];

    for (const row of rows) {
      try {
        const existing = await this.prisma.user.findUnique({ where: { email: row.email } });
        if (existing) throw new ConflictException('Email already exists');
        const temporaryPassword = `Tmp-${Math.random().toString(36).slice(2, 10)}A1`;
        const passwordHash = await bcrypt.hash(temporaryPassword, BCRYPT_ROUNDS);

        await this.prisma.user.create({
          data: {
            email: row.email,
            passwordHash,
            role: UserRole.MEMBER,
            member: {
              create: {
                name: row.name,
                organizationId: requester.organizationId,
                memberNumber: row.memberNumber,
              },
            },
          },
          include: { member: true },
        });

        created.push({ email: row.email, temporaryPassword });
      } catch (err) {
        errors.push({ email: row.email, error: err instanceof Error ? err.message : 'Failed' });
      }
    }

    return { created, errors };
  }
}
