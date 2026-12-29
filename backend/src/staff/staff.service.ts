import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { OrgRole, Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateStaffDto } from './dto/create-staff.dto';
import { UpdateStaffDto } from './dto/update-staff.dto';
import { EmailsService } from '../mail/emails.service';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { QueryStaffDto } from './dto/query-staff.dto';
import { Paginated } from '../common/dto/pagination.dto';
import type { AuthenticatedUser } from '../auth/types/jwt-payload.interface';
import { canManageAdmins, canManageStaff, orgRoleToUserRole } from '../common/org-roles';

const BCRYPT_ROUNDS = 10;

const SAFE_SELECT = {
  id: true,
  name: true,
  phone: true,
  organizationId: true,
  orgRole: true,
  organization: { select: { id: true, name: true, code: true } },
  user: { select: { id: true, email: true, isActive: true, role: true, createdAt: true } },
  departments: { include: { department: { select: { id: true, name: true, slug: true } } } },
} as const;

@Injectable()
export class StaffService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly emails: EmailsService,
  ) {}

  async create(requester: AuthenticatedUser, dto: CreateStaffDto) {
    const organizationId =
      requester.role === UserRole.SUPPORT
        ? (dto.organizationId ?? dto.collegeId)
        : requester.organizationId;
    if (!organizationId) throw new ForbiddenException('Organization is required');

    const orgRole = dto.orgRole ?? OrgRole.STAFF;
    if (orgRole === OrgRole.OWNER || orgRole === OrgRole.ADMIN) {
      if (!canManageAdmins(requester) && requester.role !== UserRole.SUPPORT) {
        throw new ForbiddenException('Only an Owner can add Admins');
      }
    } else if (!canManageStaff(requester) && requester.role !== UserRole.SUPPORT) {
      throw new ForbiddenException('You cannot add staff');
    }

    const organization = await this.prisma.organization.findUnique({ where: { id: organizationId } });
    if (!organization) throw new NotFoundException('Organization not found');
    if (dto.departmentIds?.length) {
      const departmentIds = [...new Set(dto.departmentIds)];
      const count = await this.prisma.department.count({ where: { id: { in: departmentIds }, organizationId } });
      if (count !== departmentIds.length) throw new BadRequestException('Departments must belong to this organization');
    }

    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) throw new ConflictException('An account with this email already exists');

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        passwordHash,
        role: orgRoleToUserRole(orgRole),
        orgStaff: {
          create: {
            name: dto.name,
            phone: dto.phone,
            organizationId,
            orgRole,
          },
        },
      },
      include: { orgStaff: true },
    });

    if (dto.departmentIds?.length && user.orgStaff) {
      await this.prisma.departmentStaff.createMany({
        data: dto.departmentIds.map((departmentId) => ({
          departmentId,
          orgStaffId: user.orgStaff!.id,
        })),
        skipDuplicates: true,
      });
    }

    this.emails.addedToTeam(user, dto.name, organization.name);
    return this.findOne(requester, user.orgStaff!.id);
  }

  async findAll(requester: AuthenticatedUser, query: QueryStaffDto): Promise<Paginated<unknown>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const organizationId =
      requester.role === UserRole.SUPPORT
        ? (query.organizationId ?? query.collegeId ?? undefined)
        : requester.organizationId!;
    const where: Prisma.OrgStaffWhereInput = organizationId ? { organizationId } : {};

    const [items, total] = await Promise.all([
      this.prisma.orgStaff.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: SAFE_SELECT,
      }),
      this.prisma.orgStaff.count({ where }),
    ]);

    return {
      items: items.map((item) => ({
        ...item,
        collegeId: item.organizationId,
        college: item.organization,
      })),
      total,
      page,
      pageSize,
    };
  }

  async findOne(requester: AuthenticatedUser, id: string) {
    const staff = await this.prisma.orgStaff.findUnique({ where: { id }, select: SAFE_SELECT });
    if (!staff) throw new NotFoundException('Staff member not found');
    this.assertTenant(requester, staff.organizationId);
    return staff;
  }

  private assertTenant(requester: AuthenticatedUser, organizationId: string) {
    if (requester.role !== UserRole.SUPPORT && organizationId !== requester.organizationId) {
      throw new ForbiddenException('Staff member belongs to a different organization');
    }
  }

  /**
   * Same hierarchy `create()` enforces: managing an Owner or Admin requires Owner (or Support)
   * rights, not just "any Admin/Owner" — otherwise an Admin could edit or reset the password of
   * the Owner above them.
   */
  private assertCanManageTarget(requester: AuthenticatedUser, targetOrgRole: OrgRole) {
    if (requester.role === UserRole.SUPPORT) return;
    const targetIsAdminOrOwner = targetOrgRole === OrgRole.OWNER || targetOrgRole === OrgRole.ADMIN;
    if (targetIsAdminOrOwner) {
      if (!canManageAdmins(requester)) {
        throw new ForbiddenException('Only an Owner can manage an Owner or Admin account');
      }
    } else if (!canManageStaff(requester)) {
      throw new ForbiddenException('You cannot manage staff');
    }
  }

  async update(requester: AuthenticatedUser, id: string, dto: UpdateStaffDto) {
    const staff = await this.findOne(requester, id);
    this.assertCanManageTarget(requester, staff.orgRole);
    await this.prisma.orgStaff.update({ where: { id }, data: dto });
    return this.findOne(requester, id);
  }

  async updateStatus(requester: AuthenticatedUser, id: string, isActive: boolean) {
    const staff = await this.prisma.orgStaff.findUnique({ where: { id } });
    if (!staff) throw new NotFoundException('Staff member not found');
    this.assertTenant(requester, staff.organizationId);
    this.assertCanManageTarget(requester, staff.orgRole);
    if (staff.orgRole === OrgRole.OWNER && !isActive) {
      throw new ForbiddenException('The owner account cannot be deactivated');
    }
    await this.prisma.user.update({ where: { id: staff.userId }, data: { isActive } });
    return this.findOne(requester, id);
  }

  async resetPassword(requester: AuthenticatedUser, id: string, dto: ResetPasswordDto) {
    const staff = await this.prisma.orgStaff.findUnique({ where: { id } });
    if (!staff) throw new NotFoundException('Staff member not found');
    this.assertTenant(requester, staff.organizationId);
    this.assertCanManageTarget(requester, staff.orgRole);
    const passwordHash = await bcrypt.hash(dto.newPassword, BCRYPT_ROUNDS);
    const user = await this.prisma.user.update({ where: { id: staff.userId }, data: { passwordHash }, select: { email: true } });
    this.emails.passwordSetByAdmin(user.email);
    return { success: true };
  }
}
