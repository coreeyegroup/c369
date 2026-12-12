import { Pool } from 'pg';
import { Config } from '../src/config';
export declare const TEST_DB: string;
export declare const skipNoDb: string | boolean;
export declare const MIGRATIONS: string;
/** Wipes the test database (it must be a dedicated test database). */
export declare function resetDb(): Promise<Pool>;
export declare function tempMigrations(files: Record<string, string>): string;
export declare function testConfig(overrides?: Partial<Config>): Config;
