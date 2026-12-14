import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { generateInviteCode, hashToken } from '../common/codes';

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** Trusted contacts (pending + active) one person can have. */
export const MAX_TRUSTED_CONTACTS = 5;
const ALERT_HISTORY_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Trusted contacts ("guardians"): people a member invites with a one-time code.
 * They are alerted only when the member presses SOS, never for routine reports,
 * and see only those SOS alerts. Every query bypasses RLS, so every query is
 * scoped explicitly to the caller's own links.
 */
@Injectable()
export class GuardiansService {
  constructor(private readonly prisma: PrismaService) {}

  private async memberOf(userId: string) {
    const member = await this.prisma.bypassRls(() => this.prisma.member.findUnique({ where: { userId }, select: { id: true, name: true } }));
    if (!member) throw new NotFoundException('Member profile not found');
    return member;
  }

  async invite(userId: string) {
    const member = await this.memberOf(userId);
    return this.prisma.bypassRls(async () => {
      // Expired invites don't count toward the limit.
      await this.prisma.guardianLink.updateMany({
        where: { memberId: member.id, status: 'PENDING', inviteCodeExpiresAt: { lt: new Date() } },
        data: { status: 'REVOKED', inviteCodeHash: null },
      });
      const count = await this.prisma.guardianLink.count({ where: { memberId: member.id, status: { in: ['PENDING', 'ACTIVE'] } } });
      if (count >= MAX_TRUSTED_CONTACTS) {
        throw new BadRequestException(`You can have up to ${MAX_TRUSTED_CONTACTS} trusted contacts. Remove one to invite someone new.`);
      }
      const code = generateInviteCode();
      const link = await this.prisma.guardianLink.create({
        data: {
          memberId: member.id,
          inviteCodeHash: hashToken(code),
          inviteCodeExpiresAt: new Date(Date.now() + INVITE_TTL_MS),
          status: 'PENDING',
        },
        select: { id: true, status: true, inviteCodeExpiresAt: true },
      });
      return { id: link.id, code, expiresAt: link.inviteCodeExpiresAt, status: link.status };
    });
  }

  /** My trusted contacts. */
  async listMine(userId: string) {
    const member = await this.memberOf(userId);
    const links = await this.prisma.bypassRls(() =>
      this.prisma.guardianLink.findMany({
        where: {
          memberId: member.id,
          OR: [{ status: 'ACTIVE' }, { status: 'PENDING', inviteCodeExpiresAt: { gt: new Date() } }],
        },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true, status: true, createdAt: true, acceptedAt: true, inviteCodeExpiresAt: true,
          guardian: { select: { email: true, member: { select: { name: true } } } },
        },
      }),
    );
    return links.map((l) => ({
      id: l.id,
      status: l.status,
      createdAt: l.createdAt,
      acceptedAt: l.acceptedAt,
      expiresAt: l.status === 'PENDING' ? l.inviteCodeExpiresAt : null,
      name: l.guardian?.member?.name ?? null,
      email: l.guardian?.email ?? null,
    }));
  }

  async revoke(userId: string, linkId: string) {
    const member = await this.memberOf(userId);
    const result = await this.prisma.bypassRls(() =>
      this.prisma.guardianLink.updateMany({
        where: { id: linkId, memberId: member.id, status: { in: ['PENDING', 'ACTIVE'] } },
        data: { status: 'REVOKED', inviteCodeHash: null },
      }),
    );
    if (result.count === 0) throw new NotFoundException('Trusted contact not found');
    return { success: true };
  }

  /** Become someone's trusted contact with the code they shared. */
  async accept(user: { id: string; role: UserRole }, rawCode: string) {
    if (user.role !== UserRole.MEMBER && user.role !== UserRole.GUARDIAN) {
      // Staff accounts are work accounts; a person protects family from their personal account.
      throw new ForbiddenException('Use your personal Sayaa account to become a trusted contact');
    }
    const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    return this.prisma.bypassRls(async () => {
      const link = await this.prisma.guardianLink.findUnique({
        where: { inviteCodeHash: hashToken(code) },
        select: { id: true, status: true, memberId: true, inviteCodeExpiresAt: true, member: { select: { userId: true, name: true } } },
      });
      if (!link || link.status !== 'PENDING') throw new BadRequestException('This code is not valid. Ask them to send a new one.');
      if (link.inviteCodeExpiresAt && link.inviteCodeExpiresAt < new Date()) {
        throw new BadRequestException('This code has expired. Ask them to send a new one.');
      }
      if (link.member.userId === user.id) throw new BadRequestException('You cannot be your own trusted contact');
      const existing = await this.prisma.guardianLink.findFirst({
        where: { memberId: link.memberId, guardianUserId: user.id, status: 'ACTIVE' },
        select: { id: true },
      });
      if (existing) throw new BadRequestException(`You are already ${link.member.name}'s trusted contact`);

      const claimed = await this.prisma.guardianLink.updateMany({
        where: { id: link.id, status: 'PENDING' },
        data: { guardianUserId: user.id, status: 'ACTIVE', acceptedAt: new Date(), inviteCodeHash: null, inviteCodeExpiresAt: null },
      });
      if (claimed.count === 0) throw new BadRequestException('This code was just used. Ask them to send a new one.');
      return { id: link.id, member: { name: link.member.name } };
    });
  }

  /** People I am a trusted contact for. */
  async listProtecting(userId: string) {
    const links = await this.prisma.bypassRls(() =>
      this.prisma.guardianLink.findMany({
        where: { guardianUserId: userId, status: 'ACTIVE' },
        orderBy: { acceptedAt: 'desc' },
        select: { id: true, acceptedAt: true, member: { select: { name: true } } },
      }),
    );
    return links.map((l) => ({ id: l.id, acceptedAt: l.acceptedAt, name: l.member.name }));
  }

  async stopProtecting(userId: string, linkId: string) {
    const result = await this.prisma.bypassRls(() =>
      this.prisma.guardianLink.updateMany({
        where: { id: linkId, guardianUserId: userId, status: 'ACTIVE' },
        data: { status: 'REVOKED' },
      }),
    );
    if (result.count === 0) throw new NotFoundException('Link not found');
    return { success: true };
  }

  /** SOS alerts from the people I protect, last 7 days, newest first. */
  async listAlerts(userId: string) {
    const memberIds = await this.wardIds(userId);
    if (memberIds.length === 0) return [];
    const alerts = await this.prisma.bypassRls(() =>
      this.prisma.incident.findMany({
        where: { memberId: { in: memberIds }, type: 'EMERGENCY', createdAt: { gte: new Date(Date.now() - ALERT_HISTORY_MS) } },
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: ALERT_SELECT,
      }),
    );
    return alerts;
  }

  async getAlert(userId: string, incidentId: string) {
    const memberIds = await this.wardIds(userId);
    const alert = memberIds.length === 0 ? null : await this.prisma.bypassRls(() =>
      this.prisma.incident.findFirst({
        where: { id: incidentId, memberId: { in: memberIds }, type: 'EMERGENCY' },
        select: {
          ...ALERT_SELECT,
          locations: { orderBy: { createdAt: 'desc' }, take: 200, select: { lat: true, lng: true, accuracy: true, createdAt: true } },
        },
      }),
    );
    if (!alert) throw new NotFoundException('Alert not found');
    return { ...alert, locations: alert.locations.reverse() };
  }

  private async wardIds(userId: string): Promise<string[]> {
    const links = await this.prisma.bypassRls(() =>
      this.prisma.guardianLink.findMany({ where: { guardianUserId: userId, status: 'ACTIVE' }, select: { memberId: true } }),
    );
    return links.map((l) => l.memberId);
  }
}

/** What a trusted contact may see of an SOS: who, when, where, and whether help is coming. Nothing else. */
const ALERT_SELECT = {
  id: true,
  code: true,
  status: true,
  createdAt: true,
  gpsLat: true,
  gpsLng: true,
  gpsAccuracy: true,
  lastLocationAt: true,
  reporterSafeAt: true,
  acknowledgedAt: true,
  acknowledgedByName: true,
  member: { select: { name: true, mobile: true } },
  organization: { select: { name: true } },
} as const;
