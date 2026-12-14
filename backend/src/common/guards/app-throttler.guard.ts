import { ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

/** Requests per minute allowed for one signed-in account. */
export const USER_REQUESTS_PER_MINUTE = 120;
/**
 * Requests per minute for one IP when nobody is signed in (login, register, refresh).
 * Kept high because many phones share one IP on mobile networks (CGNAT) and on
 * campus/office Wi-Fi. Password guessing is stopped per account in AuthService.login.
 */
export const ANONYMOUS_REQUESTS_PER_MINUTE = 300;

/**
 * Runs after JwtAuthGuard, so `req.user` is set on authenticated routes.
 * Signed-in users are limited per account, not per IP, so people behind one
 * shared IP don't use up each other's limit. Emergency SOS is never throttled.
 */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected async shouldSkip(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const req = context.switchToHttp().getRequest();
    return (
      req.method === 'POST' &&
      context.getHandler().name === 'create' &&
      context.getClass().name === 'IncidentsController' &&
      req.body?.type === 'EMERGENCY'
    );
  }

  protected async getTracker(req: Record<string, any>): Promise<string> {
    return req.user?.id ? `user:${req.user.id}` : `ip:${req.ip}`;
  }
}

export function requestLimitFor(context: ExecutionContext): number {
  const req = context.switchToHttp().getRequest();
  return req.user?.id
    ? USER_REQUESTS_PER_MINUTE
    : ANONYMOUS_REQUESTS_PER_MINUTE;
}
