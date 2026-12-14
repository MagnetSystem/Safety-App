import type { PrismaService } from '../prisma/prisma.service';

/**
 * Trusted-contact lookups used by SOS code. They bypass RLS on purpose (the caller
 * is often the reporter or a background job, not the contact) and always filter on
 * an ACTIVE link, so a revoked or pending invite never grants anything.
 */
export async function activeGuardianUserIds(prisma: PrismaService, memberId: string): Promise<string[]> {
  const links = await prisma.bypassRls(() =>
    prisma.guardianLink.findMany({
      where: { memberId, status: 'ACTIVE', guardianUserId: { not: null }, guardian: { isActive: true } },
      select: { guardianUserId: true },
    }),
  );
  return links.map((l) => l.guardianUserId).filter((id): id is string => !!id);
}

/** Same as activeGuardianUserIds, keyed by the member's own user id (one query, no member lookup first). */
export async function activeGuardianUserIdsForUser(prisma: PrismaService, memberUserId: string): Promise<string[]> {
  const links = await prisma.bypassRls(() =>
    prisma.guardianLink.findMany({
      where: { member: { userId: memberUserId }, status: 'ACTIVE', guardianUserId: { not: null }, guardian: { isActive: true } },
      select: { guardianUserId: true },
    }),
  );
  return links.map((l) => l.guardianUserId).filter((id): id is string => !!id);
}

export async function isActiveGuardianOf(prisma: PrismaService, userId: string, memberId: string): Promise<boolean> {
  const link = await prisma.bypassRls(() =>
    prisma.guardianLink.findFirst({
      where: { memberId, guardianUserId: userId, status: 'ACTIVE' },
      select: { id: true },
    }),
  );
  return !!link;
}
