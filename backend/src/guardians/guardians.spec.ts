import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { GuardiansService, MAX_TRUSTED_CONTACTS } from './guardians.service';
import { hashToken } from '../common/codes';

function prismaMock() {
  return {
    bypassRls: (fn: () => unknown) => fn(),
    member: { findUnique: jest.fn().mockResolvedValue({ id: 'm1', name: 'Asha' }) },
    guardianLink: {
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockResolvedValue({ id: 'link', status: 'PENDING', inviteCodeExpiresAt: new Date() }),
      findUnique: jest.fn(),
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
    },
    incident: { findFirst: jest.fn(), findMany: jest.fn() },
  };
}

describe('GuardiansService', () => {
  it('creates an invite and stores only a hash of the code', async () => {
    const prisma = prismaMock();
    const result = await new GuardiansService(prisma as never).invite('u1');
    expect(result.code).toMatch(/^[A-Z2-9]{8}$/);
    const stored = prisma.guardianLink.create.mock.calls[0][0].data.inviteCodeHash;
    expect(stored).toBe(hashToken(result.code));
  });

  it(`stops at ${MAX_TRUSTED_CONTACTS} trusted contacts`, async () => {
    const prisma = prismaMock();
    prisma.guardianLink.count.mockResolvedValue(MAX_TRUSTED_CONTACTS);
    await expect(new GuardiansService(prisma as never).invite('u1')).rejects.toBeInstanceOf(BadRequestException);
  });

  describe('accept', () => {
    const pending = (extra = {}) => ({
      id: 'link', status: 'PENDING', memberId: 'm1', inviteCodeExpiresAt: new Date(Date.now() + 60_000),
      member: { userId: 'asha', name: 'Asha' }, ...extra,
    });

    it('links a personal account, accepting spaces and lower case in the code', async () => {
      const prisma = prismaMock();
      prisma.guardianLink.findUnique.mockResolvedValue(pending());
      await expect(new GuardiansService(prisma as never).accept({ id: 'mom', role: UserRole.MEMBER }, ' abcd efgh '))
        .resolves.toEqual({ id: 'link', member: { name: 'Asha' } });
      expect(prisma.guardianLink.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { inviteCodeHash: hashToken('ABCDEFGH') } }));
      expect(prisma.guardianLink.updateMany).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ guardianUserId: 'mom', status: 'ACTIVE', inviteCodeHash: null }),
      }));
    });

    it('refuses staff work accounts without changing their role', async () => {
      const prisma = prismaMock();
      await expect(new GuardiansService(prisma as never).accept({ id: 'boss', role: UserRole.ADMIN }, 'ABCDEFGH'))
        .rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.guardianLink.updateMany).not.toHaveBeenCalled();
    });

    it('refuses expired, used, and self invites', async () => {
      const prisma = prismaMock();
      const svc = new GuardiansService(prisma as never);
      prisma.guardianLink.findUnique.mockResolvedValue(pending({ inviteCodeExpiresAt: new Date(Date.now() - 1) }));
      await expect(svc.accept({ id: 'mom', role: UserRole.MEMBER }, 'ABCDEFGH')).rejects.toThrow('expired');
      prisma.guardianLink.findUnique.mockResolvedValue(pending({ status: 'ACTIVE' }));
      await expect(svc.accept({ id: 'mom', role: UserRole.MEMBER }, 'ABCDEFGH')).rejects.toThrow('not valid');
      prisma.guardianLink.findUnique.mockResolvedValue(pending());
      await expect(svc.accept({ id: 'asha', role: UserRole.MEMBER }, 'ABCDEFGH')).rejects.toThrow('your own');
    });
  });

  it('shows a trusted contact only SOS alerts from people they protect', async () => {
    const prisma = prismaMock();
    prisma.guardianLink.findMany.mockResolvedValue([{ memberId: 'm1' }]);
    prisma.incident.findFirst.mockResolvedValue(null);
    await expect(new GuardiansService(prisma as never).getAlert('mom', 'other-incident')).rejects.toThrow('Alert not found');
    expect(prisma.incident.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'other-incident', memberId: { in: ['m1'] }, type: 'EMERGENCY' },
    }));
  });
});
