import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { IncidentStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { IncidentsService } from './incidents.service';
import { activeGuardianUserIds, isActiveGuardianOf } from '../guardians/guardian-links';
import type { AuthenticatedUser } from '../auth/types/jwt-payload.interface';
import type { RecordLocationDto } from './dto/record-location.dto';

/** Phones send a fix every ~15 s; anything faster is dropped rather than stored. */
export const MIN_LOCATION_INTERVAL_MS = 10_000;
/** Live sharing stops on its own a day after the SOS, even if nobody closes the case. */
export const LIVE_LOCATION_WINDOW_MS = 24 * 60 * 60 * 1000;
const OPEN_STATUSES: IncidentStatus[] = ['SUBMITTED', 'UNDER_REVIEW', 'INVESTIGATING', 'MORE_INFO_REQUESTED'];
const TRAIL_LIMIT = 500;

export function isOpenStatus(status: IncidentStatus): boolean {
  return OPEN_STATUSES.includes(status);
}

@Injectable()
export class SosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly incidents: IncidentsService,
  ) {}

  /** The reporter's phone reports where they are now. Only the reporter, only while the SOS is open. */
  async recordLocation(user: AuthenticatedUser, id: string, dto: RecordLocationDto) {
    const incident = await this.prisma.incident.findUnique({
      where: { id },
      select: { type: true, status: true, createdAt: true, lastLocationAt: true, reporterSafeAt: true, member: { select: { userId: true } } },
    });
    if (!incident || incident.member?.userId !== user.id) throw new NotFoundException('Incident not found');
    if (incident.type !== 'EMERGENCY') throw new BadRequestException('Live location is only shared for SOS alerts');
    const now = Date.now();
    if (!isOpenStatus(incident.status) || incident.reporterSafeAt || now - incident.createdAt.getTime() > LIVE_LOCATION_WINDOW_MS) {
      return { accepted: false, sharing: false };
    }
    if (incident.lastLocationAt && now - incident.lastLocationAt.getTime() < MIN_LOCATION_INTERVAL_MS) {
      return { accepted: false, sharing: true };
    }

    const at = new Date(now);
    await this.prisma.incident.update({
      where: { id },
      data: {
        gpsLat: dto.lat,
        gpsLng: dto.lng,
        gpsAccuracy: dto.accuracy,
        lastLocationAt: at,
        locations: { create: { lat: dto.lat, lng: dto.lng, accuracy: dto.accuracy, createdAt: at } },
      },
    });
    return { accepted: true, sharing: true };
  }

  /** Recent trail, newest last. Same access as the case itself. */
  async listLocations(user: AuthenticatedUser, id: string) {
    const incident = await this.prisma.incident.findUnique({
      where: { id },
      select: { organizationId: true, memberId: true, assignedToUserId: true, type: true },
    });
    if (!incident) throw new NotFoundException('Incident not found');
    await this.incidents.assertAccess(user, incident);
    return this.trail(id);
  }

  trail(incidentId: string) {
    return this.prisma.incidentLocation
      .findMany({
        where: { incidentId },
        orderBy: { createdAt: 'desc' },
        take: TRAIL_LIMIT,
        select: { lat: true, lng: true, accuracy: true, createdAt: true },
      })
      .then((rows) => rows.reverse());
  }

  /**
   * "I'm on it": the first responder stops escalation and the reporter learns who is coming.
   * Staff who can see the case, or an active trusted contact of the reporter, may acknowledge.
   */
  async acknowledge(user: AuthenticatedUser, id: string) {
    const incident = await this.prisma.bypassRls(() =>
      this.prisma.incident.findUnique({
        where: { id },
        select: {
          id: true, code: true, type: true, status: true, organizationId: true, memberId: true,
          assignedToUserId: true, acknowledgedAt: true, acknowledgedByName: true,
          member: { select: { userId: true } },
        },
      }),
    );
    if (!incident) throw new NotFoundException('Incident not found');
    if (incident.type !== 'EMERGENCY') throw new BadRequestException('Only SOS alerts are acknowledged');

    const operator = user.role === UserRole.STAFF || user.role === UserRole.ADMIN
      || user.role === UserRole.OWNER || user.role === UserRole.SUPPORT;
    if (operator) {
      await this.incidents.assertAccess(user, incident);
    } else if (!incident.memberId || !(await isActiveGuardianOf(this.prisma, user.id, incident.memberId))) {
      throw new ForbiddenException('You cannot respond to this alert');
    }

    if (incident.acknowledgedAt) {
      return { acknowledgedAt: incident.acknowledgedAt, acknowledgedByName: incident.acknowledgedByName, alreadyAcknowledged: true };
    }

    const name = await this.displayName(user.id, operator);
    const at = new Date();
    const claimed = await this.prisma.bypassRls(() =>
      this.prisma.incident.updateMany({
        where: { id, acknowledgedAt: null },
        data: { acknowledgedAt: at, acknowledgedByUserId: user.id, acknowledgedByName: name },
      }),
    );
    if (claimed.count === 0) {
      // Someone else acknowledged a moment earlier.
      const current = await this.prisma.bypassRls(() =>
        this.prisma.incident.findUnique({ where: { id }, select: { acknowledgedAt: true, acknowledgedByName: true } }),
      );
      return { ...current, alreadyAcknowledged: true };
    }

    await this.prisma.bypassRls(async () => {
      await this.prisma.incidentTimeline.create({
        data: { incidentId: id, status: incident.status, actorId: user.id, note: `${name} is responding` },
      });
      const who = operator ? `${name} from your safety team` : `${name}, your trusted contact,`;
      if (incident.member?.userId) {
        await this.notifications.create({
          userId: incident.member.userId,
          type: 'SOS_ACKNOWLEDGED',
          title: `${name} is responding`,
          body: `${who} has seen your SOS and is responding.`,
          data: { incidentId: id, complaintId: id },
        });
      }
    });

    return { acknowledgedAt: at, acknowledgedByName: name, alreadyAcknowledged: false };
  }

  /**
   * "I'm safe now", from the reporter: stops escalation and live location, tells their trusted
   * contacts (who otherwise keep seeing an open alert) and records it on the case timeline.
   */
  async markSafe(user: AuthenticatedUser, id: string) {
    const incident = await this.prisma.bypassRls(() =>
      this.prisma.incident.findUnique({
        where: { id },
        select: { id: true, type: true, status: true, memberId: true, reporterSafeAt: true, member: { select: { userId: true, name: true } } },
      }),
    );
    if (!incident || incident.member?.userId !== user.id) throw new NotFoundException('Incident not found');
    if (incident.type !== 'EMERGENCY') throw new BadRequestException('Only an SOS can be marked safe');
    if (incident.reporterSafeAt) return { reporterSafeAt: incident.reporterSafeAt, alreadySafe: true };

    const at = new Date();
    const claimed = await this.prisma.bypassRls(() =>
      this.prisma.incident.updateMany({ where: { id, reporterSafeAt: null }, data: { reporterSafeAt: at } }),
    );
    if (claimed.count === 0) return { reporterSafeAt: at, alreadySafe: true };

    // Looked up before the write transaction below, so it never holds two connections.
    const guardianIds = incident.memberId ? await activeGuardianUserIds(this.prisma, incident.memberId) : [];
    const name = incident.member?.name?.trim() || 'They';
    await this.prisma.bypassRls(async () => {
      await this.prisma.incidentTimeline.create({
        data: { incidentId: id, status: incident.status, actorId: user.id, note: `${name} marked themselves safe` },
      });
      await this.notifications.createMany(guardianIds.map((userId) => ({
        userId,
        type: 'SOS_REPORTER_SAFE' as const,
        title: `${name} is safe`,
        body: `${name} marked themselves safe. You no longer need to respond to this SOS.`,
        data: { guardianAlertId: id },
      })));
    });
    return { reporterSafeAt: at, alreadySafe: false };
  }

  private async displayName(userId: string, operator: boolean): Promise<string> {
    const user = await this.prisma.bypassRls(() =>
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { email: true, orgStaff: { select: { name: true } }, member: { select: { name: true } } },
      }),
    );
    const name = (operator ? user?.orgStaff?.name : user?.member?.name) ?? user?.orgStaff?.name ?? user?.member?.name;
    return name?.trim() || user?.email.split('@')[0] || 'Someone';
  }
}
