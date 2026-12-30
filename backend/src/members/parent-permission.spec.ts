import { ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AuthService } from '../auth/auth.service';
import type { AuthenticatedUser } from '../auth/types/jwt-payload.interface';
import { birthDateLimit } from '../common/age';
import { IncidentsService } from '../incidents/incidents.service';
import { MembersService } from './members.service';

const born = (years: number) => birthDateLimit(years);
const iso = (years: number) => born(years).toISOString().slice(0, 10);
const admin = {
  id: 'a1',
  email: 'priya@org.in',
  role: UserRole.ADMIN,
  organizationId: 'o1',
} as AuthenticatedUser;

type Row = Record<string, unknown>;

/** Keeps one member in memory, so that what a call saves is what the next one reads. */
function setup(over: Row = {}) {
  const row: Row = {
    id: 'm1',
    userId: 'u1',
    name: 'Aarav',
    organizationId: 'o1',
    organization: null,
    dateOfBirth: born(15),
    parentPermissionAt: null,
    profile: {},
    bloodGroup: null,
    medicalConditions: null,
    allergies: null,
    disability: null,
    ...over,
  };
  const member = {
    findUnique: jest.fn(() => Promise.resolve({ ...row })),
    update: jest.fn(({ data }: { data: Row }) => {
      for (const [key, value] of Object.entries(data))
        if (value !== undefined) row[key] = value;
      return Promise.resolve({ ...row });
    }),
  };
  const user = {
    findUnique: jest.fn().mockResolvedValue(null),
    create: jest.fn(({ data }: { data: Row }) =>
      Promise.resolve({ ...data, id: 'u1', member: { id: 'm1' } }),
    ),
  };
  const incident = {
    create: jest.fn(({ data }: { data: Row }) =>
      Promise.resolve({ id: 'i1', member: { name: 'Aarav' }, ...data }),
    ),
  };
  const prisma = {
    bypassRls: (fn: () => unknown) => fn(),
    $transaction: (fn: () => unknown) => fn(),
    afterCommit: (task: () => Promise<unknown>) => void task(),
    member,
    user,
    incident,
    organization: {
      findUnique: jest
        .fn()
        .mockResolvedValue({ id: 'o1', name: 'Org', status: 'ACTIVE' }),
    },
    orgStaff: {
      findUnique: jest.fn().mockResolvedValue({ id: 's1', name: 'Priya' }),
      findMany: jest.fn().mockResolvedValue([{ userId: 'a1' }]),
    },
    guardianLink: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const alerts = { create: jest.fn(), createMany: jest.fn() };
  const members = new MembersService(
    prisma as never,
    {} as never,
    alerts as never,
  );
  const auth = new AuthService(
    prisma as never,
    { signAsync: jest.fn().mockResolvedValue('token') } as never,
    { get: () => 'secret' } as never,
    { welcomeMember: jest.fn() } as never,
    {} as never,
    {} as never,
    {} as never,
    alerts as never,
  );
  const incidents = new IncidentsService(prisma as never, alerts as never);
  return { row, prisma, alerts, members, auth, incidents };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));
const askedManagers = (alerts: { createMany: jest.Mock }) =>
  (alerts.createMany.mock.calls as [{ title: string }[]][])
    .flatMap(([list]) => list)
    .filter((n) => n.title.includes('permission')).length;

describe('signing up', () => {
  const details = { email: 'a@b.co', password: 'long-enough', name: 'Aarav' };

  it('refuses someone under 13, even with a join code, and saves nothing', async () => {
    const { auth, prisma } = setup();
    await expect(
      auth.registerMember({
        ...details,
        joinCode: 'CODE1',
        dateOfBirth: iso(12),
      }),
    ).rejects.toMatchObject({ response: { code: 'TOO_YOUNG' } });
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('refuses a missing birth date', async () => {
    const { auth } = setup();
    await expect(auth.registerMember(details)).rejects.toThrow(/update Sayaa/);
  });

  it('lets anyone from 13 sign up on their own, without a join code', async () => {
    for (const age of [13, 15, 18]) {
      const { auth, alerts } = setup();
      await expect(
        auth.registerMember({ ...details, dateOfBirth: iso(age) }),
      ).resolves.toMatchObject({ user: { id: 'u1' } });
      await settle();
      expect(askedManagers(alerts)).toBe(0);
    }
  });

  it('asks the managers once someone under 18 joins an organization later', async () => {
    const { members, alerts } = setup({ organizationId: null });
    await expect(
      members.joinOrganization('u1', 'CODE1'),
    ).resolves.toMatchObject({ parentPermission: 'NEEDED' });
    expect(askedManagers(alerts)).toBe(1);
  });

  it('asks the managers for permission only when the new member is under 18', async () => {
    const minor = setup();
    await minor.auth.registerMember({
      ...details,
      joinCode: 'CODE1',
      dateOfBirth: iso(15),
    });
    await settle();
    expect(askedManagers(minor.alerts)).toBe(1);

    const adult = setup();
    await adult.auth.registerMember({
      ...details,
      joinCode: 'CODE1',
      dateOfBirth: iso(30),
    });
    await settle();
    expect(askedManagers(adult.alerts)).toBe(0);
  });
});

describe('while waiting for a parent', () => {
  const user = { id: 'u1', role: UserRole.MEMBER } as AuthenticatedUser;
  const report = (type: string) =>
    ({ type, category: 'OTHER', description: 'help' }) as never;

  it('always lets an SOS through, and holds back reports', async () => {
    const { incidents, prisma } = setup();
    await expect(
      incidents.create(user, report('EMERGENCY')),
    ).resolves.toMatchObject({ id: 'i1' });
    prisma.incident.create.mockClear();
    for (const type of ['NORMAL', 'ANONYMOUS'])
      await expect(incidents.create(user, report(type))).rejects.toMatchObject({
        response: { code: 'PARENT_PERMISSION_NEEDED' },
      });
    expect(prisma.incident.create).not.toHaveBeenCalled();
  });

  it('lets someone under 18 without an organization send an SOS', async () => {
    const { incidents } = setup({ organizationId: null });
    await expect(
      incidents.create(user, report('EMERGENCY')),
    ).resolves.toMatchObject({ id: 'i1' });
  });

  it('does not hold back older accounts whose age is not known yet', async () => {
    const { incidents } = setup({ dateOfBirth: null });
    await expect(
      incidents.create(user, report('NORMAL')),
    ).resolves.toMatchObject({ id: 'i1' });
  });

  it('refuses medical details, but saves the emergency contact', async () => {
    const { members, row } = setup();
    await expect(
      members.updateMe('u1', { bloodGroup: 'O+' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await members.updateMe('u1', {
      emergencyContactName: 'Meera',
      bloodGroup: '',
    });
    expect(row.emergencyContactName).toBe('Meera');
  });

  it('does not let someone under 18 change themselves into an adult', async () => {
    const { members } = setup();
    await expect(
      members.updateMe('u1', { dateOfBirth: iso(20) }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      members.updateMe('u1', { dateOfBirth: iso(12) }),
    ).rejects.toMatchObject({ response: { code: 'TOO_YOUNG' } });
    await expect(
      members.updateMe('u1', { dateOfBirth: iso(16) }),
    ).resolves.toMatchObject({ parentPermission: 'NEEDED' });
  });

  it('asks the managers when an older account turns out to be under 18', async () => {
    const { members, alerts } = setup({ dateOfBirth: null });
    await members.updateMe('u1', { dateOfBirth: iso(15) });
    expect(askedManagers(alerts)).toBe(1);
  });
});

describe('confirming a parent’s permission', () => {
  const dto = {
    parentName: ' Meera Mehta ',
    method: 'SIGNED_FORM',
    confirmed: true,
  } as const;

  it('keeps who, how and when, then opens reports and medical details', async () => {
    const { members, incidents, row, alerts } = setup();
    await expect(
      members.giveParentPermission(admin, 'm1', dto),
    ).resolves.toMatchObject({ parentPermission: 'GIVEN' });
    expect(row).toMatchObject({
      guardianName: 'Meera Mehta',
      parentPermissionMethod: 'SIGNED_FORM',
      parentPermissionById: 'a1',
      parentPermissionByName: 'Priya',
      parentPermissionAt: expect.any(Date) as Date,
    });
    expect(alerts.create).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'u1' }),
    );
    await members.updateMe('u1', { bloodGroup: 'O+' });
    await expect(
      incidents.create(
        { id: 'u1', role: UserRole.MEMBER } as never,
        {
          type: 'NORMAL',
          category: 'OTHER',
          description: 'x',
        } as never,
      ),
    ).resolves.toMatchObject({ id: 'i1' });
  });

  it('is refused for another organization, an adult, or an unknown age', async () => {
    for (const over of [
      { organizationId: 'other' },
      { dateOfBirth: born(18) },
      { dateOfBirth: null },
    ]) {
      const { members, prisma } = setup(over);
      await expect(
        members.giveParentPermission(admin, 'm1', dto),
      ).rejects.toThrow();
      expect(prisma.member.update).not.toHaveBeenCalled();
    }
  });

  it('lets a manager correct a birth date, but not to under 13 or in another organization', async () => {
    const { members, row } = setup();
    await expect(
      members.correctBirthDate(admin, 'm1', iso(12)),
    ).rejects.toThrow(/13 and over/);
    await expect(
      members.correctBirthDate(admin, 'm1', iso(19)),
    ).resolves.toMatchObject({ parentPermission: 'NOT_NEEDED' });
    expect(row.dateOfBirth).toEqual(born(19));
    await expect(
      setup({ organizationId: 'other' }).members.correctBirthDate(
        admin,
        'm1',
        iso(19),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('can be taken back, which also removes the medical details', async () => {
    const { members, row } = setup({
      parentPermissionAt: new Date(),
      allergies: 'Nuts',
    });
    await expect(
      members.withdrawParentPermission(admin, 'm1'),
    ).resolves.toMatchObject({ parentPermission: 'NEEDED' });
    expect(row.allergies).toBeNull();
  });
});
