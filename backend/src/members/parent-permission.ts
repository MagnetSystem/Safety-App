import type { PrismaService } from '../prisma/prisma.service';
import type { NotificationsService } from '../notifications/notifications.service';

/** Asks the people who manage an organization to confirm a parent's permission for a new member under 18. */
export async function askForParentPermission(
  prisma: PrismaService,
  notifications: NotificationsService,
  member: { id: string; name: string; organizationId: string },
): Promise<void> {
  // The caller is often the member, who cannot look up staff accounts themselves.
  await prisma.bypassRls(async () => {
    const managers = await prisma.orgStaff.findMany({
      where: {
        organizationId: member.organizationId,
        orgRole: { in: ['OWNER', 'ADMIN'] },
        user: { isActive: true },
      },
      select: { userId: true },
    });
    await notifications.createMany(
      managers.map(({ userId }) => ({
        userId,
        type: 'GENERIC' as const,
        title: 'Parent’s permission needed',
        body: `${member.name} is under 18. Confirm a parent’s permission so they can use reports.`,
        data: { memberId: member.id },
      })),
    );
  });
}
