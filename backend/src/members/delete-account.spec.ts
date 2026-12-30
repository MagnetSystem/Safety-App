import type { AuthenticatedUser } from '../auth/types/jwt-payload.interface';
import { MembersService } from './members.service';

type Call = { step: string; args: unknown; bypassed: boolean };

function setup(member: { id: string } | null = { id: 'm1' }) {
  const calls: Call[] = [];
  let bypassed = false;
  const step = (name: string, result: unknown) => (args: unknown) => {
    calls.push({ step: name, args, bypassed });
    return Promise.resolve(result);
  };
  const tx = {
    incident: {
      deleteMany: step('delete alerts', { count: 1 }),
      updateMany: step('unlink reports', { count: 1 }),
    },
    user: { delete: step('delete user', { email: 'aarav@example.com' }) },
  };
  const prisma = {
    member: { findUnique: () => Promise.resolve(member) },
    $transaction: (work: (client: typeof tx) => unknown) => work(tx),
    bypassRls: async (work: () => Promise<unknown>) => {
      bypassed = true;
      try {
        return await work();
      } finally {
        bypassed = false;
      }
    },
  };
  const emails = { accountDeleted: jest.fn() };
  const members = new MembersService(
    prisma as never,
    emails as never,
    {} as never,
  );
  return { members, calls, emails };
}

const user = { id: 'u1' } as AuthenticatedUser;

describe('Deleting your own account', () => {
  it('works after an SOS sent without an organization, and keeps no trace of it', async () => {
    const { members, calls, emails } = setup();
    await expect(members.deleteMe(user.id)).resolves.toEqual({ success: true });
    expect(calls).toEqual([
      {
        step: 'delete alerts',
        args: { where: { memberId: 'm1', organizationId: null } },
        bypassed: true,
      },
      {
        step: 'unlink reports',
        args: { where: { memberId: 'm1' }, data: { memberId: null } },
        bypassed: true,
      },
      {
        step: 'delete user',
        args: { where: { id: 'u1' }, select: { email: true } },
        bypassed: true,
      },
    ]);
    expect(emails.accountDeleted).toHaveBeenCalledWith('aarav@example.com');
  });

  it('deletes nothing when there is no member profile', async () => {
    const { members, calls } = setup(null);
    await expect(members.deleteMe(user.id)).rejects.toThrow('not found');
    expect(calls).toEqual([]);
  });
});
