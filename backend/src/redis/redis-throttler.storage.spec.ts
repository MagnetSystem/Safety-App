import { ConfigService } from '@nestjs/config';
import { RedisService } from './redis.service';
import { RedisThrottlerStorage } from './redis-throttler.storage';

describe('RedisThrottlerStorage', () => {
  // No REDIS_URL and no onModuleInit: RedisService uses its in-memory fallback.
  const storage = new RedisThrottlerStorage(new RedisService(new ConfigService({})));

  it('blocks once the limit is passed', async () => {
    const results: Awaited<ReturnType<typeof storage.increment>>[] = [];
    for (let i = 0; i < 3; i++) results.push(await storage.increment('k1', 60_000, 2));
    expect(results.map((r) => r.isBlocked)).toEqual([false, false, true]);
    expect(results[2].totalHits).toBe(3);
    expect(results[2].timeToBlockExpire).toBeGreaterThan(0);
    expect(results[2].timeToBlockExpire).toBeLessThanOrEqual(60);
  });

  it('counts keys separately', async () => {
    await storage.increment('a', 60_000, 1);
    expect((await storage.increment('b', 60_000, 1)).isBlocked).toBe(false);
  });
});
