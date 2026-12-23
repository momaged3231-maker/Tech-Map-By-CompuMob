import { Global, Inject, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import type { Pool } from 'pg';
import { loadApiEnv } from '../config/env';
import { createPgPool, PG_POOL } from './pg-pool.provider';
import { UnitOfWork } from './unit-of-work';

/** Closes the pool when the application shuts down. */
@Injectable()
class PgPoolLifecycle implements OnApplicationShutdown {
  constructor(@Inject(PG_POOL) private readonly pool: Pool | null) {}

  async onApplicationShutdown(): Promise<void> {
    await this.pool?.end();
  }
}

/**
 * Database access for the API. Both providers are null when DATABASE_URL is not
 * configured, so unit tests, e2e tests and CI run without a database. A use case
 * that needs the database must be explicit about that; none exists yet.
 */
@Global()
@Module({
  providers: [
    { provide: PG_POOL, useFactory: (): Pool | null => createPgPool(loadApiEnv()) },
    {
      provide: UnitOfWork,
      useFactory: (pool: Pool | null): UnitOfWork | null => (pool ? new UnitOfWork(pool) : null),
      inject: [PG_POOL],
    },
    PgPoolLifecycle,
  ],
  exports: [PG_POOL, UnitOfWork],
})
export class DatabaseModule {}
