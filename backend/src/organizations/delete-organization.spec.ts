import { UserRole } from '@prisma/client';
import { ROLES_KEY } from '../common/decorators/roles.decorator';
import { OrganizationsController } from './organizations.controller';
import { OrganizationsService } from './organizations.service';

function setup(name: string | null = 'Greenfield School') {
  const steps: string[] = [];
  const step = (label: string, result: unknown) =>
    jest.fn((args: unknown) => {
      void args;
      steps.push(label);
      return Promise.resolve(result);
    });
  const tx = {
    organization: {
      findUnique: jest.fn().mockResolvedValue(name === null ? null : { name }),
      delete: step('organization', {}),
    },
    incidentEvidence: {
      findMany: jest.fn().mockResolvedValue([{ storagePath: 'i1/a' }]),
    },
    evidenceUploadReservation: {
      findMany: jest
        .fn()
        .mockResolvedValue([{ storagePath: 'i1/a' }, { storagePath: 'i1/b' }]),
    },
    member: { count: jest.fn().mockResolvedValue(3) },
    orgStaff: { count: jest.fn().mockResolvedValue(2) },
    incident: { deleteMany: step('reports', { count: 4 }) },
    auditLog: { deleteMany: step('activity log', { count: 9 }) },
    user: { deleteMany: step('accounts', { count: 5 }) },
  };
  const prisma = {
    bypassRls: (work: () => unknown) => work(),
    $transaction: (work: (client: typeof tx) => unknown) => work(tx),
  };
  const cache = { invalidateOrg: jest.fn().mockResolvedValue([]) };
  const storage = {
    deleteObjects: jest.fn((paths: string[]) => {
      steps.push('files');
      return Promise.resolve(paths.slice(1));
    }),
  };
  const service = new OrganizationsService(
    prisma as never,
    cache as never,
    {} as never,
    {} as never,
    storage as never,
  );
  return { service, tx, storage, steps };
}

describe('Deleting an organization', () => {
  it('removes reports, accounts and the organization, then the files', async () => {
    const { service, tx, storage, steps } = setup();
    await expect(service.remove('o1', ' Greenfield School ')).resolves.toEqual({
      success: true,
      members: 3,
      staff: 2,
      reports: 4,
      filesLeft: 1,
    });
    expect(steps).toEqual([
      'reports',
      'activity log',
      'accounts',
      'organization',
      'files',
    ]);
    expect(storage.deleteObjects).toHaveBeenCalledWith(['i1/a', 'i1/b']);
    expect(tx.user.deleteMany).toHaveBeenCalledWith({
      where: {
        role: { not: UserRole.SUPPORT },
        OR: [
          { member: { organizationId: 'o1' } },
          { orgStaff: { organizationId: 'o1' } },
        ],
      },
    });
  });

  it.each(['', 'greenfield school', 'Greenfield'])(
    'deletes nothing when the typed name is "%s"',
    async (typed) => {
      const { service, steps } = setup();
      await expect(service.remove('o1', typed)).rejects.toThrow(
        'does not match',
      );
      expect(steps).toEqual([]);
    },
  );

  it('deletes nothing when the organization is already gone', async () => {
    const { service, steps } = setup(null);
    await expect(service.remove('o1', 'Greenfield School')).rejects.toThrow(
      'not found',
    );
    expect(steps).toEqual([]);
  });

  it('is only for a super admin', () => {
    expect(
      Reflect.getMetadata(
        ROLES_KEY,
        // eslint-disable-next-line @typescript-eslint/unbound-method
        OrganizationsController.prototype.remove,
      ),
    ).toEqual([UserRole.SUPPORT]);
  });
});
