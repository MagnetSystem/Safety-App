import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

interface PushPayload {
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

interface ExpoPushResponse {
  data?: { status: string; details?: { error?: string } }[];
  errors?: { code: string; details?: unknown }[];
}

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
/** Expo rejects the whole request above this. */
const MAX_PER_REQUEST = 100;

/**
 * Delivers notifications through Expo's push service. Best-effort: any failure
 * is logged and swallowed so it never blocks the API response. The in-app
 * feed (Notification rows) remains the source of truth.
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);

  constructor(private readonly prisma: PrismaService) {}

  async sendToUsers(userIds: string[], payload: PushPayload): Promise<void> {
    if (userIds.length === 0) return;
    const rows = await this.prisma.pushToken.findMany({
      where: { userId: { in: userIds } },
      select: { token: true },
    });
    await this.sendToTokens(
      rows.map((r) => r.token),
      payload,
    );
  }

  async sendToTokens(tokens: string[], payload: PushPayload): Promise<void> {
    const valid = tokens.filter(
      (t) => t.startsWith('ExponentPushToken') || t.startsWith('ExpoPushToken'),
    );
    const batches: string[][] = [];
    for (let i = 0; i < valid.length; i += MAX_PER_REQUEST)
      batches.push(valid.slice(i, i + MAX_PER_REQUEST));
    // Each batch handles its own failure, so one bad batch never stops the others.
    await Promise.all(batches.map((batch) => this.sendBatch(batch, payload)));
  }

  private async sendBatch(
    tokens: string[],
    payload: PushPayload,
    canSplit = true,
  ): Promise<void> {
    const messages = tokens.map((to) => ({
      to,
      sound: 'default',
      title: payload.title,
      body: payload.body,
      data: payload.data ?? {},
      priority: 'high',
      // The channel the app creates before it registers. Without it, a closed app
      // shows the alert on Android's quieter fallback channel.
      channelId: 'default',
    }));

    try {
      const res = await fetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(messages),
      });
      const json = (await res.json().catch(() => ({}))) as ExpoPushResponse;

      const mixed = json.errors?.find(
        (e) => e.code === 'PUSH_TOO_MANY_EXPERIENCE_IDS',
      );
      if (mixed && canSplit) {
        const groups = this.splitByProject(tokens, mixed.details);
        await Promise.all(
          groups.map((group) => this.sendBatch(group, payload, false)),
        );
        return;
      }
      if (!res.ok || json.errors?.length) {
        const codes = json.errors?.map((e) => e.code).join(', ');
        this.logger.warn(
          `Expo push responded ${res.status}${codes ? ` (${codes})` : ''}`,
        );
        return;
      }

      const dead: string[] = [];
      json.data?.forEach((ticket, i) => {
        if (ticket.status !== 'error') return;
        if (ticket.details?.error === 'DeviceNotRegistered')
          dead.push(tokens[i]);
        else
          this.logger.warn(
            `Expo push ticket failed: ${ticket.details?.error ?? 'unknown error'}`,
          );
      });
      if (dead.length > 0) {
        await this.prisma.pushToken.deleteMany({
          where: { token: { in: dead } },
        });
        this.logger.debug(`Pruned ${dead.length} stale push tokens`);
      }
    } catch (err) {
      this.logger.warn(
        `Push send failed: ${err instanceof Error ? err.message : err}`,
      );
    }
  }

  /** Expo refuses a request that mixes projects, and lists which tokens belong to which. */
  private splitByProject(tokens: string[], details: unknown): string[][] {
    const left = new Set(tokens);
    const groups = Object.values(details ?? {})
      .filter((group): group is string[] => Array.isArray(group))
      .map((group) => group.filter((token) => left.delete(token)))
      .filter((group) => group.length > 0);
    // Anything Expo did not list goes out on its own, so nobody misses an alert.
    return [...groups, ...[...left].map((token) => [token])];
  }

  async registerToken(userId: string, token: string, platform?: string) {
    return this.prisma.pushToken.upsert({
      where: { token },
      create: { userId, token, platform },
      update: { userId, platform, updatedAt: new Date() },
    });
  }

  async removeToken(userId: string, token: string) {
    await this.prisma.pushToken.deleteMany({ where: { token, userId } });
    return { success: true };
  }
}
