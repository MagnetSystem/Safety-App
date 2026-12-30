import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { IncidentStatus, Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { AuthenticatedUser } from '../auth/types/jwt-payload.interface';
import { CreateIncidentDto } from './dto/create-incident.dto';
import { UpdateIncidentStatusDto } from './dto/update-incident-status.dto';
import { AssignCommitteeDto } from './dto/assign-committee.dto';
import { QueryIncidentsDto } from './dto/query-incidents.dto';
import { CreateMessageDto } from './dto/create-message.dto';
import { Paginated } from '../common/dto/pagination.dto';
import { maskAnonymousIncident } from './incidents.util';
import { canSeeAllOrgCases, isOrgOperator } from '../common/org-roles';
import { parentPermission } from '../common/age';
import { parseSettings } from '../common/industry';
import { activeGuardianUserIdsForUser } from '../guardians/guardian-links';

const DETAIL_INCLUDE = {
  member: { select: { id: true, name: true, memberNumber: true, mobile: true } },
  organization: { select: { id: true, name: true, code: true } },
  assignedTo: { select: { id: true, email: true, role: true } },
  department: { select: { id: true, name: true, slug: true } },
  evidence: true,
  timeline: { orderBy: { createdAt: 'asc' as const } },
} satisfies Prisma.IncidentInclude;

const LIST_INCLUDE = {
  member: { select: { id: true, name: true, memberNumber: true } },
  organization: { select: { id: true, name: true, code: true } },
  assignedTo: { select: { id: true, email: true } },
  department: { select: { id: true, name: true, slug: true } },
} satisfies Prisma.IncidentInclude;

@Injectable()
export class IncidentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async create(user: AuthenticatedUser, dto: CreateIncidentDto) {
    const isEmergency = dto.type === 'EMERGENCY';
    // Look trusted contacts up before the transaction: bypassRls inside it would need a
    // second pooled connection per SOS, and a burst of SOS then starves the pool.
    const guardianIds = isEmergency ? await activeGuardianUserIdsForUser(this.prisma, user.id) : [];
    const result = await this.prisma.$transaction(async () => {
      // Serialize retries before creating or notifying, including concurrent requests.
      if (dto.requestId) {
        await this.prisma.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${dto.requestId}, 0))`;
        const existing = await this.prisma.incident.findUnique({
          where: { clientRequestId: dto.requestId }, include: DETAIL_INCLUDE,
        });
        if (existing) {
          const member = await this.prisma.member.findUnique({ where: { userId: user.id }, select: { id: true } });
          if (existing.memberId !== member?.id) throw new ForbiddenException('Request identifier is already in use');
          return existing;
        }
      }
      const incident = await this.createReport(user, dto);
      await this.notifyOnSubmit(incident, user.id, isEmergency, guardianIds);
      return incident;
    });
    if (result.type !== 'EMERGENCY' || !result.memberId) return maskAnonymousIncident(result);
    // Tells the reporter's phone who was alerted, so it can say "your 2 trusted contacts were alerted".
    return { ...maskAnonymousIncident(result), guardiansNotified: guardianIds.length };
  }

  private async createReport(user: AuthenticatedUser, dto: CreateIncidentDto) {
    const member = await this.prisma.member.findUnique({
      where: { userId: user.id },
      include: { organization: true },
    });
    if (!member) throw new NotFoundException('Member profile not found');

    const isEmergency = dto.type === 'EMERGENCY';
    const isAnonymous = dto.type === 'ANONYMOUS';

    if (!member.organizationId && !isEmergency) {
      throw new BadRequestException('Join an organization to file routine reports. Emergency SOS is available without one.');
    }

    // SOS never waits for this.
    if (!isEmergency && parentPermission(member) === 'NEEDED') {
      throw new ForbiddenException({
        code: 'PARENT_PERMISSION_NEEDED',
        message: 'Your organization needs to confirm your parent’s permission before you can send reports. SOS works now. You can also call Childline on 1098.',
      });
    }

    if (member.organizationId && member.organization) {
      const settings = parseSettings(member.organization.settings);
      if (!settings.features.reporting && !isEmergency) {
        throw new BadRequestException('Reporting is not enabled for this organization');
      }
    }

    const code = `SP-${new Date().getFullYear()}-${randomUUID().split('-')[0].toUpperCase()}`;
    const settings = member.organization ? parseSettings(member.organization.settings, member.organization.industry) : null;
    const departmentId = isEmergency || !settings?.features.departmentsEnabled
      ? null
      : ((dto as { departmentId?: string }).departmentId ?? member.assignedDepartmentId ?? null);
    if (departmentId) {
      const department = await this.prisma.department.findFirst({
        where: { id: departmentId, organizationId: member.organizationId ?? '' }, select: { id: true },
      });
      if (!department) throw new BadRequestException('Department must belong to your organization');
    }

    const incident = await this.prisma.incident.create({
      data: {
        code,
        clientRequestId: dto.requestId,
        organizationId: member.organizationId,
        memberId: member.id,
        departmentId,
        type: dto.type,
        category: dto.category,
        priority: isEmergency ? 'CRITICAL' : 'NORMAL',
        isAnonymous,
        description: dto.description,
        incidentDate: dto.incidentDate ? new Date(dto.incidentDate) : undefined,
        location: dto.location,
        suspectedPeople: dto.suspectedPeople ?? dto.suspectedStudents,
        witnesses: dto.witnesses,
        gpsLat: dto.gpsLat,
        gpsLng: dto.gpsLng,
        gpsAccuracy: dto.gpsAccuracy,
        deviceInfo: dto.deviceInfo,
        timeline: {
          create: { status: 'SUBMITTED', actorId: user.id, note: 'Report submitted' },
        },
      },
      include: DETAIL_INCLUDE,
    });

    return incident;
  }

  private async notifyOnSubmit(
    incident: Prisma.IncidentGetPayload<{ include: typeof DETAIL_INCLUDE }>,
    memberUserId: string,
    isEmergency: boolean,
    guardianIds: string[] = [],
  ) {
    await this.notifications.create({
      userId: memberUserId,
      type: 'REPORT_SUBMITTED',
      title: isEmergency ? 'Emergency SOS sent' : 'Report submitted',
      body: isEmergency
        ? `Help is on the way. Your alert ${incident.code} was sent.`
        : `Your report ${incident.code} has been submitted and is being reviewed.`,
      data: { incidentId: incident.id, complaintId: incident.id },
    });

    if (isEmergency && guardianIds.length > 0) {
      await this.notifications.createMany(guardianIds.map((userId) => ({
        userId,
        type: 'GUARDIAN_EMERGENCY' as const,
        title: `${incident.member?.name ?? 'Someone you protect'} pressed SOS`,
        body: 'Open the alert to see where they are and tell them you are responding.',
        data: { guardianAlertId: incident.id },
      })));
    }

    if (incident.organizationId) {
      const staffWhere: Prisma.OrgStaffWhereInput = incident.departmentId && !isEmergency
        ? {
            organizationId: incident.organizationId,
            OR: [
              { orgRole: { in: ['OWNER', 'ADMIN'] } },
              { departments: { some: { departmentId: incident.departmentId } } },
            ],
          }
        : {
            organizationId: incident.organizationId,
            orgRole: { in: ['OWNER', 'ADMIN'] },
          };
      const staff = await this.prisma.orgStaff.findMany({
        where: staffWhere,
        select: { userId: true },
      });
      await this.notifications.createMany(
        staff.map((row) => ({
          userId: row.userId,
          type: incident.priority === 'CRITICAL' ? 'NEW_EMERGENCY_REPORT' : 'NEW_COMPLAINT',
          title: incident.priority === 'CRITICAL' ? 'New emergency SOS' : 'New incident filed',
          body: `${incident.code} · ${incident.category.replaceAll('_', ' ')}`,
          data: { incidentId: incident.id, complaintId: incident.id },
        })),
      );
    }

  }

  async findAll(user: AuthenticatedUser, query: QueryIncidentsDto): Promise<Paginated<unknown>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const where: Prisma.IncidentWhereInput = {};
    if (!([UserRole.MEMBER, UserRole.STAFF, UserRole.ADMIN, UserRole.OWNER, UserRole.SUPPORT] as UserRole[]).includes(user.role)) {
      throw new ForbiddenException('This account cannot access incidents');
    }

    if (user.role === UserRole.MEMBER) {
      let memberId = user.memberId ?? null;
      if (!memberId) {
        const member = await this.prisma.member.findUnique({ where: { userId: user.id } });
        if (!member) throw new NotFoundException('Member profile not found');
        memberId = member.id;
      }
      where.memberId = memberId;
    } else if (user.role === UserRole.STAFF) {
      // Staff only see cases assigned to them, plus every emergency org-wide so someone
      // can respond before an admin gets to assign it. Department membership alone no
      // longer grants visibility — that leaked unassigned department cases into the list
      // even though assertAccess() would then refuse to open them.
      where.organizationId = user.organizationId!;
      where.OR = [{ assignedToUserId: user.id }, { type: 'EMERGENCY' }];
    } else if (isOrgOperator(user.role)) {
      where.organizationId = user.organizationId!;
    } else if (user.role === UserRole.SUPPORT) {
      const orgId = query.organizationId ?? query.collegeId ?? user.organizationId;
      if (!orgId) {
        return { items: [], total: 0, page, pageSize };
      }
      where.organizationId = orgId;
    }

    if (query.status) where.status = query.status;
    if (query.type) where.type = query.type;
    if (query.category) where.category = query.category;
    if (query.priority) where.priority = query.priority;
    if (query.assignedToUserId && canSeeAllOrgCases(user)) {
      where.assignedToUserId = query.assignedToUserId;
    }
    if ((query as { departmentId?: string }).departmentId && canSeeAllOrgCases(user)) {
      where.departmentId = (query as { departmentId?: string }).departmentId;
    }
    if (query.from || query.to) {
      where.createdAt = {
        gte: query.from ? new Date(query.from) : undefined,
        lte: query.to ? new Date(query.to) : undefined,
      };
    }
    if (query.search) {
      where.AND = [
        {
          OR: [
            { code: { contains: query.search, mode: 'insensitive' } },
            { description: { contains: query.search, mode: 'insensitive' } },
          ],
        },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.incident.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: LIST_INCLUDE,
      }),
      this.prisma.incident.count({ where }),
    ]);

    return {
      items: items.map((item) => maskAnonymousIncident(item)),
      total,
      page,
      pageSize,
    };
  }

  async findOneForRequester(user: AuthenticatedUser, id: string) {
    const incident = await this.prisma.incident.findUnique({ where: { id }, include: DETAIL_INCLUDE });
    if (!incident) throw new NotFoundException('Incident not found');
    await this.assertAccess(user, incident);
    return maskAnonymousIncident(incident);
  }

  async getTimeline(user: AuthenticatedUser, id: string) {
    const incident = await this.prisma.incident.findUnique({
      where: { id },
      include: { timeline: { orderBy: { createdAt: 'asc' } } },
    });
    if (!incident) throw new NotFoundException('Incident not found');
    await this.assertAccess(user, incident);
    return incident.isAnonymous
      ? incident.timeline.map((row) => ({ ...row, actorId: null }))
      : incident.timeline;
  }

  async updateStatus(user: AuthenticatedUser, id: string, dto: UpdateIncidentStatusDto) {
    const incident = await this.prisma.incident.findUnique({
      where: { id },
      select: { organizationId: true, assignedToUserId: true, member: { select: { userId: true } } },
    });
    if (!incident) throw new NotFoundException('Incident not found');
    this.assertStaffWrite(user, incident);

    const updated = await this.prisma.incident.update({
      where: { id },
      data: {
        status: dto.status,
        ...(dto.resolutionReport && { resolutionReport: dto.resolutionReport }),
        timeline: {
          create: { status: dto.status, note: dto.note, actorId: user.id },
        },
      },
      include: DETAIL_INCLUDE,
    });

    if (incident.member?.userId) {
      await this.notifyStatusChange(incident.member.userId, updated);
    }

    return maskAnonymousIncident(updated);
  }

  private async notifyStatusChange(
    memberUserId: string,
    incident: Prisma.IncidentGetPayload<{ include: typeof DETAIL_INCLUDE }>,
  ) {
    const copy: Record<IncidentStatus, { title: string; body: string; type: string }> = {
      SUBMITTED: { title: 'Report submitted', body: 'Your report has been submitted.', type: 'REPORT_SUBMITTED' },
      UNDER_REVIEW: { title: 'Report under review', body: `${incident.code} is now under review.`, type: 'STATUS_CHANGED' },
      INVESTIGATING: { title: 'Investigation started', body: `${incident.code} is now being investigated.`, type: 'INVESTIGATION_STARTED' },
      MORE_INFO_REQUESTED: { title: 'More information needed', body: `Staff need more information on ${incident.code}.`, type: 'MORE_INFO_REQUESTED' },
      RESOLVED: { title: 'Report resolved', body: `${incident.code} has been resolved.`, type: 'STATUS_CHANGED' },
      CLOSED: { title: 'Report closed', body: `${incident.code} has been closed.`, type: 'REPORT_CLOSED' },
    };
    const entry = copy[incident.status];
    await this.notifications.create({
      userId: memberUserId,
      type: entry.type as 'STATUS_CHANGED',
      title: entry.title,
      body: entry.body,
      data: { incidentId: incident.id, complaintId: incident.id },
    });
  }

  async assignCommittee(user: AuthenticatedUser, id: string, dto: AssignCommitteeDto) {
    const incident = await this.prisma.incident.findUnique({ where: { id } });
    if (!incident) throw new NotFoundException('Incident not found');
    if (incident.organizationId !== user.organizationId && user.role !== UserRole.SUPPORT) {
      throw new ForbiddenException('This incident belongs to a different organization');
    }
    if (user.role === UserRole.STAFF) {
      throw new ForbiddenException('Staff cannot assign cases');
    }

    const assignedToUserId = dto.assignedToUserId ?? dto.userIds?.[0];
    if (!assignedToUserId) throw new BadRequestException('assignedToUserId is required');

    const staff = await this.prisma.orgStaff.findUnique({ where: { userId: assignedToUserId } });
    if (!staff || staff.organizationId !== incident.organizationId) {
      throw new BadRequestException('Assignee must be staff in this organization');
    }

    const nextStatus = incident.status === 'SUBMITTED' ? 'UNDER_REVIEW' : incident.status;
    const updated = await this.prisma.incident.update({
      where: { id },
      data: {
        assignedToUserId,
        status: nextStatus,
        timeline: {
          create: {
            status: nextStatus,
            note: 'Assigned to staff',
            actorId: user.id,
          },
        },
      },
      include: DETAIL_INCLUDE,
    });

    await this.notifications.create({
      userId: assignedToUserId,
      type: 'NEW_COMPLAINT',
      title: 'Case assigned to you',
      body: `${updated.code} was assigned to you.`,
      data: { incidentId: updated.id, complaintId: updated.id },
    });

    return maskAnonymousIncident(updated);
  }

  async listMessages(user: AuthenticatedUser, id: string) {
    const incident = await this.prisma.incident.findUnique({
      where: { id },
      select: { organizationId: true, memberId: true, assignedToUserId: true, type: true, isAnonymous: true },
    });
    if (!incident) throw new NotFoundException('Incident not found');
    await this.assertAccess(user, incident);

    const messages = await this.prisma.incidentMessage.findMany({
      where: { incidentId: id },
      orderBy: { createdAt: 'asc' },
      select: { id: true, body: true, authorRole: true, authorId: true, createdAt: true },
    });
    return incident.isAnonymous ? messages.map((row) => ({ ...row, authorId: null })) : messages;
  }

  async addMessage(user: AuthenticatedUser, id: string, dto: CreateMessageDto) {
    const incident = await this.prisma.incident.findUnique({
      where: { id },
      select: {
        organizationId: true,
        memberId: true,
        assignedToUserId: true,
        type: true,
        code: true,
        isAnonymous: true,
        member: { select: { userId: true } },
      },
    });
    if (!incident) throw new NotFoundException('Incident not found');
    await this.assertAccess(user, incident);

    const message = await this.prisma.incidentMessage.create({
      data: {
        incidentId: id,
        authorId: user.id,
        authorRole: user.role,
        body: dto.body,
      },
      select: { id: true, body: true, authorRole: true, authorId: true, createdAt: true },
    });

    if (user.role === UserRole.MEMBER) {
      const recipients = await this.staffRecipientIds(incident);
      await this.notifications.createMany(
        recipients.map((userId) => ({
          userId,
          type: 'NEW_MESSAGE' as const,
          title: 'New reply from member',
          body: `${incident.code}: ${dto.body.slice(0, 80)}`,
          data: { incidentId: id, complaintId: id },
        })),
      );
    } else if (incident.member?.userId) {
      await this.notifications.create({
        userId: incident.member.userId,
        type: 'NEW_MESSAGE',
        title: 'Message from staff',
        body: `${incident.code}: ${dto.body.slice(0, 80)}`,
        data: { incidentId: id, complaintId: id },
      });
    }

    return incident.isAnonymous ? { ...message, authorId: null } : message;
  }

  private async staffRecipientIds(incident: { organizationId: string | null; assignedToUserId: string | null }) {
    if (incident.assignedToUserId) return [incident.assignedToUserId];
    if (!incident.organizationId) return [];
    const staff = await this.prisma.orgStaff.findMany({
      where: { organizationId: incident.organizationId, orgRole: { in: ['OWNER', 'ADMIN'] } },
      select: { userId: true },
    });
    return staff.map((s) => s.userId);
  }

  async assertAccess(
    user: AuthenticatedUser,
    incident: { organizationId: string | null; memberId: string | null; assignedToUserId?: string | null; type?: string },
  ) {
    if (user.role === UserRole.SUPPORT) return;

    if (user.role === UserRole.STAFF) {
      if (incident.organizationId !== user.organizationId) {
        throw new ForbiddenException('This incident belongs to a different organization');
      }
      if (incident.assignedToUserId !== user.id && incident.type !== 'EMERGENCY') {
        throw new ForbiddenException('You do not have access to this incident');
      }
      return;
    }

    if (user.role === UserRole.ADMIN || user.role === UserRole.OWNER) {
      if (incident.organizationId !== user.organizationId) {
        throw new ForbiddenException('This incident belongs to a different organization');
      }
      return;
    }

    let memberId = user.memberId ?? null;
    if (!memberId) {
      const member = await this.prisma.member.findUnique({ where: { userId: user.id } });
      if (!member) throw new NotFoundException('Member profile not found');
      memberId = member.id;
    }
    if (incident.memberId !== memberId) {
      throw new ForbiddenException('You do not have access to this incident');
    }
  }

  private assertStaffWrite(
    user: AuthenticatedUser,
    incident: { organizationId: string | null; assignedToUserId: string | null },
  ) {
    if (user.role === UserRole.SUPPORT) return;
    if (user.role === UserRole.STAFF) {
      if (incident.organizationId !== user.organizationId || incident.assignedToUserId !== user.id) {
        throw new ForbiddenException('You can only update cases assigned to you');
      }
      return;
    }
    if (user.role === UserRole.ADMIN || user.role === UserRole.OWNER) {
      if (incident.organizationId !== user.organizationId) {
        throw new ForbiddenException('This incident belongs to a different organization');
      }
      return;
    }
    throw new ForbiddenException('You cannot update this incident');
  }
}
