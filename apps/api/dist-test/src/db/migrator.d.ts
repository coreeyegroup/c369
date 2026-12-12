import type { Client, Pool, PoolClient } from 'pg';
export declare const MIGRATION_FILE: RegExp;
export interface MigrationFile {
    id: string;
    path: string;
    checksum: string;
    sql: string;
}
type Queryable = Pool | PoolClient | Client;
export declare function readMigrations(dir: string): MigrationFile[];
export interface MigrationStatus {
    applied: {
        id: string;
        checksum: string;
    }[];
    pending: string[];
    edited: string[];
    unknown: string[];
}
export declare function status(db: Queryable, dir: string): Promise<MigrationStatus>;
/** Apply every pending migration. Returns the ids applied (empty when up to date). */
export declare function migrate(pool: Pool, dir: string, log?: (line: string) => void): Promise<string[]>;
export {};
