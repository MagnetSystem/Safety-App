import { PrismaClient } from '@prisma/client';

/**
 * Prisma client for one-off scripts (seed, reset) that must bypass row-level security.
 *
 * `app.bypass_rls` is a per-connection session setting, so the client is pinned to a
 * single connection: with a pool, later queries could run on a connection that never
 * had the setting and be rejected by RLS (only visible with a non-superuser DB role,
 * i.e. in production).
 */
export async function createBypassRlsClient(): Promise<PrismaClient> {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error('DATABASE_URL is not set');

  const url = new URL(raw);
  url.searchParams.set('connection_limit', '1');

  const prisma = new PrismaClient({
    datasources: { db: { url: url.toString() } },
  });
  await prisma.$executeRaw`SELECT set_config('app.bypass_rls', 'true', false)`;
  return prisma;
}
