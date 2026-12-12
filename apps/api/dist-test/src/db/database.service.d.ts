/**
 * One PostgreSQL connection pool for the API process.
 * Why: every module shares the pool; it closes cleanly on shutdown so restarts never leak connections.
 * Must never: expose the connection string, or swallow a query error silently.
 * Dependencies: pg, Config. Consumers: health controller, future domain modules.
 */
import { OnModuleDestroy } from '@nestjs/common';
import { Pool } from 'pg';
import { Config } from '../config';
export declare class DatabaseService implements OnModuleDestroy {
    readonly pool: Pool;
    constructor(cfg: Config);
    onModuleDestroy(): Promise<void>;
}
