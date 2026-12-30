import { AuthService } from './auth.service';

describe('AuthService.recordConsent', () => {
  it('stores the version and time, and only ever moves to a newer version', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const service = new AuthService(
      { user: { updateMany } } as never,
      ...([] as never[] as [never, never, never, never, never, never, never]),
    );
    await expect(service.recordConsent('u1', '2026-12-29')).resolves.toEqual({
      success: true,
    });
    expect(updateMany).toHaveBeenCalledWith({
      where: {
        id: 'u1',
        OR: [
          { privacyVersion: null },
          { privacyVersion: { lt: '2026-12-29' } },
        ],
      },
      data: {
        privacyVersion: '2026-12-29',
        privacyAcceptedAt: expect.any(Date) as Date,
      },
    });
  });
});
