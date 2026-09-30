import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { tenantAls, type TenantStore } from '../tenant';
import type { AuthenticatedUser } from '../../auth/types/jwt-payload.interface';

@Injectable()
export class TenantInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest();
    const user = request.user as AuthenticatedUser | undefined;
    const store: TenantStore = {
      organizationId: user?.organizationId ?? null,
      userId: user?.id ?? null,
      bypassRls: user?.role === 'SUPPORT',
    };

    // Start the deferred handler subscription inside its own request context.
    return new Observable((subscriber) => tenantAls.run(store, () => next.handle().subscribe(subscriber)));
  }
}
