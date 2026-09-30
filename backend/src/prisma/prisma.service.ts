import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { AsyncLocalStorage } from 'async_hooks';
import { getTenant, tenantAls, type TenantStore } from '../common/tenant';

interface TransactionScope {
  client: Prisma.TransactionClient;
  tenant: TenantStore;
  active: boolean;
  afterCommit: Array<() => Promise<unknown>>;
}

const transactions = new AsyncLocalStorage<TransactionScope>();
const anonymousTenant: TenantStore = { organizationId: null, userId: null, bypassRls: false };
const modelNames = new Set(Object.values(Prisma.ModelName).map((name) => name[0].toLowerCase() + name.slice(1)));
const rawMethods = new Set(['$queryRaw', '$executeRaw', '$queryRawUnsafe', '$executeRawUnsafe']);
type TransactionOptions = { maxWait?: number; timeout?: number; isolationLevel?: Prisma.TransactionIsolationLevel };

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    super();
    // Standalone operations get a short pinned transaction; external IO does not hold one open.
    const service = this;
    const delegates = new Map<string, object>();
    return new Proxy(this, {
      get(target, property, receiver) {
        if (property === '$transaction') {
          return <T>(work: (tx: Prisma.TransactionClient) => Promise<T>, options?: TransactionOptions) => {
            if (typeof work !== 'function') throw new Error('Use an interactive transaction callback for tenant-scoped queries');
            return service.inTransaction(getTenant() ?? anonymousTenant, work, options);
          };
        }
        if (typeof property === 'string' && rawMethods.has(property)) {
          return (...args: unknown[]) => service.inTransaction(getTenant() ?? anonymousTenant, async (tx) =>
            Reflect.apply(Reflect.get(tx, property), tx, args));
        }
        if (typeof property === 'string' && modelNames.has(property)) {
          if (!delegates.has(property)) {
            const delegate = Reflect.get(target, property) as object;
            delegates.set(property, new Proxy(delegate, {
              get(model, operation) {
                const value = Reflect.get(model, operation);
                if (typeof value !== 'function') return value;
                return (...args: unknown[]) => service.inTransaction(getTenant() ?? anonymousTenant, async (tx) => {
                  const scopedModel = Reflect.get(tx, property);
                  return Reflect.apply(Reflect.get(scopedModel, operation), scopedModel, args);
                });
              },
            }));
          }
          return delegates.get(property);
        }
        const value = Reflect.get(target, property, receiver);
        return typeof value === 'function' ? value.bind(receiver) : value;
      },
    });
  }

  async onModuleInit() {
    await this.$connect();
    this.logger.log('Connected to database');
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  private async inTransaction<T>(tenant: TenantStore, work: (tx: Prisma.TransactionClient) => Promise<T>, options?: TransactionOptions): Promise<T> {
    const current = transactions.getStore();
    if (current?.active && current.tenant.organizationId === tenant.organizationId &&
        current.tenant.userId === tenant.userId && current.tenant.bypassRls === tenant.bypassRls) {
      return work(current.client);
    }

    const afterCommit: Array<() => Promise<unknown>> = [];
    const result = await super.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT
        set_config('app.bypass_rls', ${tenant.bypassRls ? 'true' : 'false'}, true),
        set_config('app.organization_id', ${tenant.organizationId ?? ''}, true),
        set_config('app.user_id', ${tenant.userId ?? ''}, true)`;
      const scope: TransactionScope = { client: tx, tenant, active: true, afterCommit };
      try {
        return await tenantAls.run(tenant, () => transactions.run(scope, () => work(tx)));
      } finally {
        scope.active = false;
      }
    }, { maxWait: 10_000, timeout: 30_000, ...options });

    for (const task of afterCommit) {
      transactions.exit(() => tenantAls.run(tenant, () => {
        void task().catch((error: unknown) => this.logger.error('Post-commit task failed', error instanceof Error ? error.stack : undefined));
      }));
    }
    return result;
  }

  /** Auth/public lookups use a pinned transaction; bypass state cannot leak into the pool. */
  bypassRls<T>(fn: () => Promise<T>): Promise<T> {
    const tenant = { ...(getTenant() ?? anonymousTenant), bypassRls: true };
    return this.inTransaction(tenant, () => fn());
  }

  afterCommit(task: () => Promise<unknown>): void {
    const scope = transactions.getStore();
    if (scope?.active) scope.afterCommit.push(task);
    else void task().catch((error: unknown) => this.logger.error('Background task failed', error instanceof Error ? error.stack : undefined));
  }
}
