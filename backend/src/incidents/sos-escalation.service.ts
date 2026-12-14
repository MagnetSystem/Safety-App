import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { IncidentStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { activeGuardianUserIds } from '../guardians/guardian-links';

/**
 * When nobody says "I'm on it", an SOS is pushed again to a wider group:
 *  1. after 2 minutes: every active staff member of the organization (not just owners
 *     and admins) and every trusted contact;
 *  2. after 5 minutes: everyone again, and the reporter is told to call 112.
 * A phone-call step can be added here once a calling provider (e.g. Exotel) is set up.
 */
export const ESCALATION_STEPS_MS = [2 * 60_000, 5 * 60_000] as const;
/** Older unanswered alerts are left to humans; we don't page people about yesterday. */
export const ESCALATION_WINDOW_MS = 2 * 60 * 60_000;
const TICK_MS = 30_000;
const OPEN_STATUSES = ['SUBMITTED', 'UNDER_REVIEW', 'INVESTIGATING', 'MORE_INFO_REQUESTED'] as const;

/** Which escalation level an unanswered SOS should be at now, given its age. */
const BATCH_SIZE = 100;
const MAX_BATCHES_PER_TICK = 20;

/** Open, unanswered SOS whose next escalation step is due now. Only these are fetched. */
export function dueForEscalation(now: Date): Prisma.IncidentWhereInput {
  return {
    type: 'EMERGENCY',
    acknowledgedAt: null,
    reporterSafeAt: null,
    status: { in: [...OPEN_STATUSES] },
    createdAt: { gte: new Date(now.getTime() - ESCALATION_WINDOW_MS) },
    OR: ESCALATION_STEPS_MS.map((step, level) => ({
      escalationLevel: level,
      createdAt: { lte: new Date(now.getTime() - step) },
    })),
  };
}

export function dueEscalationLevel(createdAt: Date, now: Date): number {
  const age = now.getTime() - createdAt.getTime();
  if (age > ESCALATION_WINDOW_MS) return 0;
  return ESCALATION_STEPS_MS.filter((step) => age >= step).length;
}

@Injectable()
export class SosEscalationService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SosEscalationService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test' || process.env.SOS_ESCALATION_DISABLED === 'true') return;
    this.timer = setInterval(() => void this.tick(), TICK_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(now = new Date()): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    let escalated = 0;
    try {
      // A mass SOS can leave hundreds unanswered: work through all that are due, oldest
      // first, in batches, instead of one arbitrary batch per tick.
      for (let batch = 0; batch < MAX_BATCHES_PER_TICK; batch++) {
        const candidates = await this.prisma.bypassRls(() =>
          this.prisma.incident.findMany({
            where: dueForEscalation(now),
            select: {
              id: true, code: true, status: true, createdAt: true, escalationLevel: true, organizationId: true, memberId: true,
              member: { select: { userId: true, name: true } },
            },
            orderBy: { createdAt: 'asc' },
            take: BATCH_SIZE,
          }),
        );
        let progressed = 0;
        for (const incident of candidates) {
          const due = dueEscalationLevel(incident.createdAt, now);
          if (due <= incident.escalationLevel) continue;
          if (await this.escalate(incident, due, now)) { escalated++; progressed++; }
        }
        if (candidates.length < BATCH_SIZE || progressed === 0) break;
      }
    } catch (err) {
      this.logger.error(`SOS escalation tick failed: ${(err as Error).message}`);
    } finally {
      this.running = false;
    }
    return escalated;
  }

  private async escalate(
    incident: { id: string; code: string; status: IncidentStatus; createdAt: Date; escalationLevel: number; organizationId: string | null; memberId: string | null; member: { userId: string; name: string } | null },
    level: number,
    now: Date,
  ): Promise<boolean> {
    return this.prisma.bypassRls(async () => {
      // Claim this level atomically, so two API instances never page people twice.
      const claimed = await this.prisma.incident.updateMany({
        where: { id: incident.id, escalationLevel: incident.escalationLevel, acknowledgedAt: null },
        data: { escalationLevel: level },
      });
      if (claimed.count === 0) return false;

      const staff = incident.organizationId
        ? await this.prisma.orgStaff.findMany({
          where: { organizationId: incident.organizationId, user: { isActive: true } },
          select: { userId: true },
        })
        : [];
      const guardians = incident.memberId ? await activeGuardianUserIds(this.prisma, incident.memberId) : [];
      const minutes = Math.max(1, Math.round((now.getTime() - incident.createdAt.getTime()) / 60_000));
      const who = incident.member?.name ?? 'Someone';
      const final = level >= ESCALATION_STEPS_MS.length;

      const responders = [...new Set([...staff.map((s) => s.userId), ...guardians])];
      await this.notifications.createMany([
        ...staff.map((s) => ({
          userId: s.userId,
          type: 'SOS_ESCALATED' as const,
          title: final ? `Still unanswered: SOS ${incident.code}` : `SOS not answered yet: ${incident.code}`,
          body: `${who} pressed SOS ${minutes} min ago and nobody has said they are responding. Open it and tap "I'm on it".`,
          data: { incidentId: incident.id, complaintId: incident.id },
        })),
        ...guardians.filter((id) => !staff.some((s) => s.userId === id)).map((userId) => ({
          userId,
          type: 'SOS_ESCALATED' as const,
          title: `${who} still needs help`,
          body: `Their SOS from ${minutes} min ago has no response yet. Open the alert and tap "I'm on it" if you are going.`,
          data: { guardianAlertId: incident.id },
        })),
      ]);

      await this.prisma.incidentTimeline.create({
        data: {
          incidentId: incident.id,
          status: incident.status,
          note: `No response after ${minutes} min, alert sent again to ${responders.length} ${responders.length === 1 ? 'person' : 'people'}`,
        },
      });

      // Tell the reporter not to wait on us: at the last step, or at once if there is nobody to page.
      const tellReporter = responders.length === 0 ? level === 1 : final;
      if (tellReporter && incident.member?.userId) {
        await this.notifications.create({
          userId: incident.member.userId,
          type: 'SOS_ESCALATED',
          title: 'No one has responded yet',
          body: 'If you are in danger, call 112 now. Your alert stays open and we keep trying.',
          data: { incidentId: incident.id, complaintId: incident.id },
        });
      }
      this.logger.warn(`SOS ${incident.code} escalated to level ${level} (${responders.length} responders)`);
      return true;
    });
  }
}
