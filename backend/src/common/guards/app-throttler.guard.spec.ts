import { ExecutionContext } from '@nestjs/common';
import { AppThrottlerGuard, ANONYMOUS_REQUESTS_PER_MINUTE, USER_REQUESTS_PER_MINUTE, requestLimitFor } from './app-throttler.guard';

class IncidentsController { create() {} list() {} }
class AuthController { login() {} }

function ctx(req: Record<string, unknown>, cls: new () => object, handler: string): ExecutionContext {
  return {
    getType: () => 'http',
    getClass: () => cls,
    getHandler: () => (cls.prototype as Record<string, () => void>)[handler],
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => ({}) }),
  } as unknown as ExecutionContext;
}

describe('AppThrottlerGuard', () => {
  const guard = Object.create(AppThrottlerGuard.prototype) as {
    shouldSkip(c: ExecutionContext): Promise<boolean>;
    getTracker(req: Record<string, unknown>): Promise<string>;
  };

  it('never throttles an emergency SOS', async () => {
    const req = { method: 'POST', body: { type: 'EMERGENCY' }, user: { id: 'u1' } };
    expect(await guard.shouldSkip(ctx(req, IncidentsController, 'create'))).toBe(true);
  });

  it('still throttles routine reports and other routes', async () => {
    const routine = { method: 'POST', body: { type: 'ROUTINE' }, user: { id: 'u1' } };
    expect(await guard.shouldSkip(ctx(routine, IncidentsController, 'create'))).toBe(false);
    const login = { method: 'POST', body: { type: 'EMERGENCY' } };
    expect(await guard.shouldSkip(ctx(login, AuthController, 'login'))).toBe(false);
  });

  it('tracks signed-in users by account and anonymous requests by IP', async () => {
    expect(await guard.getTracker({ ip: '1.2.3.4', user: { id: 'u1' } })).toBe('user:u1');
    expect(await guard.getTracker({ ip: '1.2.3.4' })).toBe('ip:1.2.3.4');
  });

  it('gives signed-in and anonymous requests their own limits', () => {
    expect(requestLimitFor(ctx({ user: { id: 'u1' } }, AuthController, 'login'))).toBe(USER_REQUESTS_PER_MINUTE);
    expect(requestLimitFor(ctx({}, AuthController, 'login'))).toBe(ANONYMOUS_REQUESTS_PER_MINUTE);
  });
});
