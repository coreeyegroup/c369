/**
 * One PostgreSQL connection pool for the API process.
 * Why: every module shares the pool; it closes cleanly on shutdown so restarts never leak connections.
 * Must never: expose the connection string, or swallow a query error silently.
 * Dependencies: pg, Config. Consumers: health controller, future domain modules.
 */
import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { Pool } from 'pg';
import { CONFIG, Config } from '../config';

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  readonly pool: Pool;

  constructor(@Inject(CONFIG) cfg: Config) {
    this.pool = new Pool({
      connectionString: cfg.databaseUrl || undefined,
      max: 10,
      connectionTimeoutMillis: 3000,
      idleTimeoutMillis: 30000,
      application_name: 'c369-api',
    });
    // An idle client error (e.g. database restart) must not crash the process; the next query reconnects.
    this.pool.on('error', (err) => console.error(JSON.stringify({ level: 'error', msg: 'pg pool error', error: err.message })));
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
