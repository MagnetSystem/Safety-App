import { Injectable } from '@nestjs/common';
import { RedisService } from './redis.service';

/**
 * Fixed-window rate-limit counter shared by every API instance through Redis.
 * `@nestjs/throttler` v6 only rejects a request when the storage reports
 * `isBlocked`, so the limit check lives here. Times are returned in seconds.
 */
@Injectable()
export class RedisThrottlerStorage {
  constructor(private readonly redis: RedisService) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
  ): Promise<{
    totalHits: number;
    timeToExpire: number;
    isBlocked: boolean;
    timeToBlockExpire: number;
  }> {
    const ttlSeconds = Math.max(1, Math.ceil(ttl / 1000));
    const totalHits = await this.redis.incr(`throttle:${key}`, ttlSeconds);
    const remaining = await this.redis.ttl(`throttle:${key}`);
    const secondsLeft = remaining > 0 ? remaining : ttlSeconds;
    const isBlocked = totalHits > limit;
    return {
      totalHits,
      timeToExpire: secondsLeft,
      isBlocked,
      timeToBlockExpire: isBlocked ? secondsLeft : 0,
    };
  }
}
