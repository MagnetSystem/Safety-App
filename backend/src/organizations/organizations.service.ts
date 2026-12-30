import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { OnboardOrganizationDto } from './dto/onboard-organization.dto';
import { UpdateOrganizationDto } from './dto/update-organization.dto';
import { UpdateOrganizationStatusDto } from './dto/update-organization-status.dto';
import { QueryOrganizationsDto } from './dto/query-organizations.dto';
import { Paginated } from '../common/dto/pagination.dto';
import { generateJoinCode, slugCodeFromName } from '../common/codes';
import { parseSettings } from '../common/industry';
import { EmailsService } from '../mail/emails.service';
import { StorageService } from '../evidence/storage.service';
import { CacheService } from '../redis/cache.service';
import { OrganizationTypesService } from '../organization-types/organization-types.service';

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly orgTypes: OrganizationTypesService,
    private readonly emails: EmailsService,
    private readonly storage: StorageService,
  ) {}

  async create(dto: CreateOrganizationDto) {
    const code = dto.code?.trim() || slugCodeFromName(dto.name);
    const existing = await this.prisma.bypassRls(() =>
      this.prisma.organization.findUnique({ where: { code } }),
    );
    if (existing) throw new ConflictException('An organization with this code already exists');

    const industry = ((dto as { industry?: string }).industry ?? 'EDUCATION').toUpperCase();
    const catalog = await this.orgTypes.resolve(industry);
    const typeRow = await this.orgTypes.findTypeRow(industry);
    const settings = await this.orgTypes.settingsForSlug(industry);
    const organization = await this.prisma.bypassRls(() =>
      this.prisma.organization.create({
        data: {
          name: dto.name,
          code,
          joinCode: generateJoinCode(8),
          industry: catalog.id,
          organizationTypeId: typeRow?.id,
          address: dto.address,
          state: dto.state,
          district: dto.district,
          contactName: dto.principal,
          phone: dto.phone,
          email: dto.email,
          settings: settings as unknown as Prisma.InputJsonValue,
        },
      }),
    );
    const templates = catalog.defaultDepartments;
    if (templates.length > 0) {
      await this.prisma.department.createMany({
        data: templates.map((t, i) => ({
          organizationId: organization.id,
          name: t.name,
          slug: t.slug,
          description: t.description,
          isDefault: i === 0,
        })),
      });
    }
    return organization;
  }

  async onboardClient(dto: OnboardOrganizationDto) {
    const existingUser = await this.prisma.user.findUnique({ where: { email: dto.ownerEmail } });
    if (existingUser) throw new ConflictException('An account with this email already exists');

    const organization = await this.create({
      name: dto.name,
      code: dto.code || dto.name.slice(0, 8),
      address: dto.address,
      state: dto.state,
      district: dto.district,
      principal: dto.principal,
      phone: dto.phone,
      email: dto.email,
      industry: dto.industry,
    });

    const passwordHash = await bcrypt.hash(dto.ownerPassword, 10);
    const owner = await this.prisma.user.create({
      data: {
        email: dto.ownerEmail,
        passwordHash,
        role: UserRole.OWNER,
        orgStaff: {
          create: {
            name: dto.ownerName,
            phone: dto.ownerPhone,
            organizationId: organization.id,
            orgRole: 'OWNER',
          },
        },
      },
    });

    this.emails.addedToTeam(owner, dto.ownerName, organization.name);
    return {
      organization: {
        id: organization.id,
        name: organization.name,
        code: organization.code,
        joinCode: organization.joinCode,
        industry: organization.industry,
      },
      owner: { email: dto.ownerEmail, name: dto.ownerName },
    };
  }

  async findAll(query: QueryOrganizationsDto): Promise<Paginated<unknown>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const where: Prisma.OrganizationWhereInput = query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: 'insensitive' } },
            { code: { contains: query.search, mode: 'insensitive' } },
            { state: { contains: query.search, mode: 'insensitive' } },
          ],
        }
      : {};

    return this.prisma.bypassRls(async () => {
      const [items, total] = await Promise.all([
        this.prisma.organization.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * pageSize,
          take: pageSize,
          include: {
            _count: { select: { members: true, staff: true, incidents: true } },
            organizationType: { select: { id: true, slug: true, label: true } },
          },
        }),
        this.prisma.organization.count({ where }),
      ]);
      return { items, total, page, pageSize };
    });
  }

  async findPublicActive() {
    return this.prisma.bypassRls(() =>
      this.prisma.organization.findMany({
        where: { status: 'ACTIVE' },
        orderBy: { name: 'asc' },
        select: { id: true, name: true, code: true, state: true, district: true, industry: true },
      }),
    );
  }

  async findOne(id: string) {
    return this.cache.wrap(this.cache.orgKey(id, 'detail'), 30, async () => {
      const organization = await this.prisma.organization.findUnique({
        where: { id },
        include: {
          _count: { select: { members: true, staff: true, incidents: true, departments: true } },
          departments: { orderBy: { name: 'asc' }, select: { id: true, name: true, slug: true, description: true, isDefault: true } },
          organizationType: {
            select: { id: true, slug: true, label: true, blurb: true, memberFields: true, orgSetupFields: true, features: true },
          },
          staff: {
            where: { orgRole: 'OWNER' },
            take: 1,
            select: {
              id: true,
              name: true,
              phone: true,
              user: { select: { id: true, email: true, isActive: true } },
            },
          },
        },
      });
      if (!organization) throw new NotFoundException('Organization not found');
      return organization;
    });
  }

  async update(id: string, dto: UpdateOrganizationDto) {
    await this.findOne(id);
    const data: Prisma.OrganizationUpdateInput = {
      name: dto.name,
      address: dto.address,
      state: dto.state,
      district: dto.district,
      contactName: dto.principal,
      phone: dto.phone,
      email: dto.email,
    };
    const updated = await this.prisma.organization.update({ where: { id }, data });
    await this.cache.invalidateOrg(id);
    return updated;
  }

  async updateSettings(id: string, raw: unknown) {
    await this.findOne(id);
    const updated = await this.prisma.organization.update({
      where: { id },
      data: { settings: parseSettings(raw) as unknown as Prisma.InputJsonValue },
    });
    await this.cache.invalidateOrg(id);
    return updated;
  }

  async getJoinCode(id: string) {
    const organization = await this.prisma.organization.findUnique({
      where: { id },
      select: { id: true, joinCode: true },
    });
    if (!organization) throw new NotFoundException('Organization not found');
    return organization;
  }

  async rotateJoinCode(id: string) {
    const existing = await this.prisma.organization.findUnique({ where: { id }, select: { id: true } });
    if (!existing) throw new NotFoundException('Organization not found');

    for (let i = 0; i < 8; i++) {
      const joinCode = generateJoinCode(i < 6 ? 8 : 10);
      try {
        const updated = await this.prisma.organization.update({
          where: { id },
          data: { joinCode },
          select: { id: true, joinCode: true },
        });
        await this.cache.invalidateOrg(id);
        return updated;
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') continue;
        throw err;
      }
    }
    throw new ConflictException('Could not generate a unique access code. Try again.');
  }

  async updateStatus(id: string, dto: UpdateOrganizationStatusDto) {
    await this.findOne(id);
    return this.prisma.bypassRls(() =>
      this.prisma.organization.update({ where: { id }, data: { status: dto.status } }),
    );
  }

  /**
   * Closes an organization for good: its reports, its staff's and members' accounts, its activity log
   * and the organization itself, as the delete-account page promises. All or nothing.
   */
  async remove(id: string, confirmName: string) {
    const deleted = await this.prisma.bypassRls(() =>
      this.prisma.$transaction(async (tx) => {
        const organization = await tx.organization.findUnique({ where: { id }, select: { name: true } });
        if (!organization) throw new NotFoundException('Organization not found');
        if (confirmName.trim() !== organization.name.trim()) {
          throw new BadRequestException("The name does not match this organization's name");
        }

        // Also the alerts its members sent before they joined, which belong to no organization.
        const incidents: Prisma.IncidentWhereInput = {
          OR: [{ organizationId: id }, { member: { organizationId: id } }],
        };
        const files = await tx.incidentEvidence.findMany({ where: { incident: incidents }, select: { storagePath: true } });
        const uploads = await tx.evidenceUploadReservation.findMany({ where: { incident: incidents }, select: { storagePath: true } });
        const members = await tx.member.count({ where: { organizationId: id } });
        const staff = await tx.orgStaff.count({ where: { organizationId: id } });

        const reports = await tx.incident.deleteMany({ where: incidents });
        await tx.auditLog.deleteMany({ where: { organizationId: id } });
        // Never a super admin. Profiles, trusted contacts, notifications and phone tokens go with the account.
        await tx.user.deleteMany({
          where: {
            role: { not: UserRole.SUPPORT },
            OR: [{ member: { organizationId: id } }, { orgStaff: { organizationId: id } }],
          },
        });
        await tx.organization.delete({ where: { id } });

        const paths = [...new Set([...files, ...uploads].map((file) => file.storagePath))];
        return { members, staff, reports: reports.count, paths };
      }),
    );

    await this.cache.invalidateOrg(id).catch(() => undefined);
    // Only after the records are gone, so a failed delete never leaves reports without their files.
    const filesLeft = await this.storage.deleteObjects(deleted.paths);
    return {
      success: true,
      members: deleted.members,
      staff: deleted.staff,
      reports: deleted.reports,
      filesLeft: filesLeft.length,
    };
  }

  async resetOwnerPassword(organizationId: string, newPassword: string) {
    const owner = await this.prisma.orgStaff.findFirst({
      where: { organizationId, orgRole: 'OWNER' },
    });
    if (!owner) throw new NotFoundException('Owner account not found');
    const passwordHash = await bcrypt.hash(newPassword, 10);
    const { email } = await this.prisma.user.update({
      where: { id: owner.userId },
      data: { passwordHash },
      select: { email: true },
    });
    this.emails.passwordSetByAdmin(email);
    return { success: true, ownerEmail: email };
  }
}
