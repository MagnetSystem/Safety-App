import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { SosService, MIN_LOCATION_INTERVAL_MS } from './sos.service';
import { SosEscalationService, dueEscalationLevel, dueForEscalation, ESCALATION_STEPS_MS } from './sos-escalation.service';
import type { AuthenticatedUser } from '../auth/types/jwt-payload.interface';

const min = 60_000;
const member = { id: 'reporter', role: UserRole.MEMBER } as AuthenticatedUser;
const staff = { id: 'staff-1', role: UserRole.STAFF, organizationId: 'org-1' } as AuthenticatedUser;

function prismaMock(overrides: Record<string, unknown> = {}) {
  return {
    bypassRls: (fn: () => unknown) => fn(),
    incident: { findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn(), findMany: jest.fn() },
    incidentLocation: { findMany: jest.fn() },
    incidentTimeline: { create: jest.fn() },
    guardianLink: { findFirst: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
    orgStaff: { findMany: jest.fn().mockResolvedValue([]) },
    user: { findUnique: jest.fn().mockResolvedValue({ email: 'priya@org.in', orgStaff: { name: 'Priya' }, member: null }) },
    ...overrides,
  };
}
const notificationsMock = () => ({ create: jest.fn(), createMany: jest.fn() });

describe('dueEscalationLevel', () => {
  const t0 = new Date('2026-12-14T10:00:00Z');
  const at = (ms: number) => new Date(t0.getTime() + ms);
  it('waits 2 minutes, then 5 minutes', () => {
    expect(dueEscalationLevel(t0, at(1 * min))).toBe(0);
    expect(dueEscalationLevel(t0, at(ESCALATION_STEPS_MS[0]))).toBe(1);
    expect(dueEscalationLevel(t0, at(4 * min))).toBe(1);
    expect(dueEscalationLevel(t0, at(ESCALATION_STEPS_MS[1]))).toBe(2);
  });
  it('leaves alerts older than 2 hours alone', () => {
    expect(dueEscalationLevel(t0, at(3 * 60 * min))).toBe(0);
  });
});

describe('SosService.recordLocation', () => {
  const open = (extra = {}) => ({
    type: 'EMERGENCY', status: 'SUBMITTED', createdAt: new Date(), lastLocationAt: null, member: { userId: 'reporter' }, ...extra,
  });

  it('stores a fix from the reporter', async () => {
    const prisma = prismaMock();
    prisma.incident.findUnique.mockResolvedValue(open());
    const sos = new SosService(prisma as never, notificationsMock() as never, {} as never);
    await expect(sos.recordLocation(member, 'i1', { lat: 12.9, lng: 77.6, accuracy: 8 })).resolves.toEqual({ accepted: true, sharing: true });
    expect(prisma.incident.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ gpsLat: 12.9, gpsLng: 77.6, locations: { create: expect.objectContaining({ lat: 12.9 }) } }),
    }));
  });

  it('drops fixes sent faster than every 10 seconds', async () => {
    const prisma = prismaMock();
    prisma.incident.findUnique.mockResolvedValue(open({ lastLocationAt: new Date(Date.now() - MIN_LOCATION_INTERVAL_MS / 2) }));
    const sos = new SosService(prisma as never, notificationsMock() as never, {} as never);
    await expect(sos.recordLocation(member, 'i1', { lat: 1, lng: 1 })).resolves.toEqual({ accepted: false, sharing: true });
    expect(prisma.incident.update).not.toHaveBeenCalled();
  });

  it('stops sharing once the case is resolved', async () => {
    const prisma = prismaMock();
    prisma.incident.findUnique.mockResolvedValue(open({ status: 'RESOLVED' }));
    const sos = new SosService(prisma as never, notificationsMock() as never, {} as never);
    await expect(sos.recordLocation(member, 'i1', { lat: 1, lng: 1 })).resolves.toEqual({ accepted: false, sharing: false });
  });

  it("refuses someone else's SOS and non-SOS reports", async () => {
    const prisma = prismaMock();
    const sos = new SosService(prisma as never, notificationsMock() as never, {} as never);
    prisma.incident.findUnique.mockResolvedValue(open({ member: { userId: 'someone-else' } }));
    await expect(sos.recordLocation(member, 'i1', { lat: 1, lng: 1 })).rejects.toBeInstanceOf(NotFoundException);
    prisma.incident.findUnique.mockResolvedValue(open({ type: 'NORMAL' }));
    await expect(sos.recordLocation(member, 'i1', { lat: 1, lng: 1 })).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('SosService.acknowledge', () => {
  const sosIncident = (extra = {}) => ({
    id: 'i1', code: 'SP-1', type: 'EMERGENCY', status: 'SUBMITTED', organizationId: 'org-1', memberId: 'm1',
    assignedToUserId: null, acknowledgedAt: null, acknowledgedByName: null, member: { userId: 'reporter' }, ...extra,
  });

  it('records the first responder and tells the reporter who is coming', async () => {
    const prisma = prismaMock();
    prisma.incident.findUnique.mockResolvedValue(sosIncident());
    prisma.incident.updateMany.mockResolvedValue({ count: 1 });
    const notifications = notificationsMock();
    const incidents = { assertAccess: jest.fn() };
    const sos = new SosService(prisma as never, notifications as never, incidents as never);

    const result = await sos.acknowledge(staff, 'i1');
    expect(result).toMatchObject({ acknowledgedByName: 'Priya', alreadyAcknowledged: false });
    expect(incidents.assertAccess).toHaveBeenCalled();
    expect(prisma.incident.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'i1', acknowledgedAt: null } }));
    expect(notifications.create).toHaveBeenCalledWith(expect.objectContaining({
      userId: 'reporter', type: 'SOS_ACKNOWLEDGED', title: 'Priya is responding',
    }));
  });

  it('is a no-op when someone already acknowledged', async () => {
    const prisma = prismaMock();
    prisma.incident.findUnique.mockResolvedValue(sosIncident({ acknowledgedAt: new Date(), acknowledgedByName: 'Ravi' }));
    const notifications = notificationsMock();
    const sos = new SosService(prisma as never, notifications as never, { assertAccess: jest.fn() } as never);
    await expect(sos.acknowledge(staff, 'i1')).resolves.toMatchObject({ acknowledgedByName: 'Ravi', alreadyAcknowledged: true });
    expect(prisma.incident.updateMany).not.toHaveBeenCalled();
    expect(notifications.create).not.toHaveBeenCalled();
  });

  it('loses a race gracefully: only one responder is recorded', async () => {
    const prisma = prismaMock();
    prisma.incident.findUnique
      .mockResolvedValueOnce(sosIncident())
      .mockResolvedValueOnce({ acknowledgedAt: new Date(), acknowledgedByName: 'Ravi' });
    prisma.incident.updateMany.mockResolvedValue({ count: 0 });
    const notifications = notificationsMock();
    const sos = new SosService(prisma as never, notifications as never, { assertAccess: jest.fn() } as never);
    await expect(sos.acknowledge(staff, 'i1')).resolves.toMatchObject({ acknowledgedByName: 'Ravi', alreadyAcknowledged: true });
    expect(notifications.create).not.toHaveBeenCalled();
  });

  it('lets a trusted contact respond, but not a stranger', async () => {
    const prisma = prismaMock();
    prisma.incident.findUnique.mockResolvedValue(sosIncident());
    prisma.incident.updateMany.mockResolvedValue({ count: 1 });
    prisma.user.findUnique.mockResolvedValue({ email: 'mom@home.in', orgStaff: null, member: { name: 'Mom' } });
    const sos = new SosService(prisma as never, notificationsMock() as never, { assertAccess: jest.fn() } as never);
    const contact = { id: 'mom', role: UserRole.MEMBER } as AuthenticatedUser;

    prisma.guardianLink.findFirst.mockResolvedValue({ id: 'link' });
    await expect(sos.acknowledge(contact, 'i1')).resolves.toMatchObject({ acknowledgedByName: 'Mom' });

    prisma.guardianLink.findFirst.mockResolvedValue(null);
    await expect(sos.acknowledge(contact, 'i1')).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('SosEscalationService.tick', () => {
  const t0 = new Date('2026-12-14T10:00:00Z');
  const unanswered = (extra = {}) => ({
    id: 'i1', code: 'SP-1', status: 'SUBMITTED', createdAt: t0, escalationLevel: 0, organizationId: 'org-1', memberId: 'm1',
    member: { userId: 'reporter', name: 'Asha' }, ...extra,
  });

  it('after 2 minutes, pages all active staff and trusted contacts', async () => {
    const prisma = prismaMock();
    prisma.incident.findMany.mockResolvedValue([unanswered()]);
    prisma.incident.updateMany.mockResolvedValue({ count: 1 });
    prisma.orgStaff.findMany.mockResolvedValue([{ userId: 'owner' }, { userId: 'staff-1' }]);
    prisma.guardianLink.findMany.mockResolvedValue([{ guardianUserId: 'mom' }]);
    const notifications = notificationsMock();
    const job = new SosEscalationService(prisma as never, notifications as never);

    await expect(job.tick(new Date(t0.getTime() + 2.5 * min))).resolves.toBe(1);
    expect(prisma.incident.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'i1', escalationLevel: 0, acknowledgedAt: null }, data: { escalationLevel: 1 },
    }));
    const sent = notifications.createMany.mock.calls[0][0] as Array<{ userId: string }>;
    expect(sent.map((n) => n.userId).sort()).toEqual(['mom', 'owner', 'staff-1']);
    expect(notifications.create).not.toHaveBeenCalled(); // reporter isn't told to call 112 yet
  });

  it('at 5 minutes, also tells the reporter to call 112', async () => {
    const prisma = prismaMock();
    prisma.incident.findMany.mockResolvedValue([unanswered({ escalationLevel: 1 })]);
    prisma.incident.updateMany.mockResolvedValue({ count: 1 });
    prisma.orgStaff.findMany.mockResolvedValue([{ userId: 'owner' }]);
    const notifications = notificationsMock();
    const job = new SosEscalationService(prisma as never, notifications as never);

    await job.tick(new Date(t0.getTime() + 5.5 * min));
    expect(notifications.create).toHaveBeenCalledWith(expect.objectContaining({ userId: 'reporter', title: 'No one has responded yet' }));
  });

  it('tells the reporter at once when there is nobody to page', async () => {
    const prisma = prismaMock();
    prisma.incident.findMany.mockResolvedValue([unanswered({ organizationId: null })]);
    prisma.incident.updateMany.mockResolvedValue({ count: 1 });
    const notifications = notificationsMock();
    const job = new SosEscalationService(prisma as never, notifications as never);

    await job.tick(new Date(t0.getTime() + 2.5 * min));
    expect(notifications.create).toHaveBeenCalledWith(expect.objectContaining({ userId: 'reporter' }));
  });

  it('fetches only alerts whose next step is due, oldest first', async () => {
    const prisma = prismaMock();
    prisma.incident.findMany.mockResolvedValue([]);
    const job = new SosEscalationService(prisma as never, notificationsMock() as never);
    const now = new Date(t0.getTime() + 10 * min);

    await job.tick(now);
    const [[query]] = prisma.incident.findMany.mock.calls as Array<[{ orderBy: unknown; where: { OR: unknown } }]>;
    expect(query.orderBy).toEqual({ createdAt: 'asc' });
    expect(query.where.OR).toEqual([
      { escalationLevel: 0, createdAt: { lte: new Date(now.getTime() - 2 * min) } },
      { escalationLevel: 1, createdAt: { lte: new Date(now.getTime() - 5 * min) } },
    ]);
  });

  it('keeps going past the first batch when many SOS are unanswered', async () => {
    const prisma = prismaMock();
    const page = Array.from({ length: 100 }, (_, i) => unanswered({ id: `i${i}`, organizationId: null }));
    prisma.incident.findMany.mockResolvedValueOnce(page).mockResolvedValueOnce([unanswered({ id: 'last', organizationId: null })]);
    prisma.incident.updateMany.mockResolvedValue({ count: 1 });
    const job = new SosEscalationService(prisma as never, notificationsMock() as never);

    await expect(job.tick(new Date(t0.getTime() + 2.5 * min))).resolves.toBe(101);
    expect(prisma.incident.findMany).toHaveBeenCalledTimes(2);
  });

  it('does nothing when another server already claimed this step', async () => {
    const prisma = prismaMock();
    prisma.incident.findMany.mockResolvedValue([unanswered()]);
    prisma.incident.updateMany.mockResolvedValue({ count: 0 });
    const notifications = notificationsMock();
    const job = new SosEscalationService(prisma as never, notifications as never);

    await expect(job.tick(new Date(t0.getTime() + 2.5 * min))).resolves.toBe(0);
    expect(notifications.createMany).not.toHaveBeenCalled();
  });
});

describe('SosService.markSafe', () => {
  const sosIncident = (extra = {}) => ({
    id: 'i1', type: 'EMERGENCY', status: 'SUBMITTED', memberId: 'm1', reporterSafeAt: null,
    member: { userId: 'reporter', name: 'Asha' }, ...extra,
  });

  it('records it, writes the timeline and tells trusted contacts', async () => {
    const prisma = prismaMock();
    prisma.incident.findUnique.mockResolvedValue(sosIncident());
    prisma.incident.updateMany.mockResolvedValue({ count: 1 });
    prisma.guardianLink.findMany.mockResolvedValue([{ guardianUserId: 'mom' }]);
    const notifications = notificationsMock();
    const sos = new SosService(prisma as never, notifications as never, {} as never);

    const result = await sos.markSafe(member, 'i1');
    expect(result.alreadySafe).toBe(false);
    expect(prisma.incident.updateMany).toHaveBeenCalledWith({ where: { id: 'i1', reporterSafeAt: null }, data: { reporterSafeAt: expect.any(Date) } });
    expect(prisma.incidentTimeline.create).toHaveBeenCalledWith({ data: expect.objectContaining({ note: 'Asha marked themselves safe' }) });
    expect(notifications.createMany).toHaveBeenCalledWith([expect.objectContaining({
      userId: 'mom', type: 'SOS_REPORTER_SAFE', title: 'Asha is safe', data: { guardianAlertId: 'i1' },
    })]);
  });

  it('only the reporter can mark their SOS safe', async () => {
    const prisma = prismaMock();
    prisma.incident.findUnique.mockResolvedValue(sosIncident({ member: { userId: 'someone-else', name: 'X' } }));
    const sos = new SosService(prisma as never, notificationsMock() as never, {} as never);
    await expect(sos.markSafe(member, 'i1')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.incident.updateMany).not.toHaveBeenCalled();
  });

  it('a second tap changes nothing and tells nobody again', async () => {
    const prisma = prismaMock();
    prisma.incident.findUnique.mockResolvedValue(sosIncident({ reporterSafeAt: new Date() }));
    const notifications = notificationsMock();
    const sos = new SosService(prisma as never, notifications as never, {} as never);
    await expect(sos.markSafe(member, 'i1')).resolves.toEqual(expect.objectContaining({ alreadySafe: true }));
    expect(prisma.incident.updateMany).not.toHaveBeenCalled();
    expect(notifications.createMany).not.toHaveBeenCalled();
  });

  it('stops live location once the reporter is safe', async () => {
    const prisma = prismaMock();
    prisma.incident.findUnique.mockResolvedValue({
      type: 'EMERGENCY', status: 'SUBMITTED', createdAt: new Date(), lastLocationAt: null, reporterSafeAt: new Date(), member: { userId: 'reporter' },
    });
    const sos = new SosService(prisma as never, notificationsMock() as never, {} as never);
    await expect(sos.recordLocation(member, 'i1', { lat: 1, lng: 1 })).resolves.toEqual({ accepted: false, sharing: false });
  });
});

describe('dueForEscalation', () => {
  it('skips SOS whose reporter is safe', () => {
    expect(dueForEscalation(new Date()).reporterSafeAt).toBeNull();
  });
});
