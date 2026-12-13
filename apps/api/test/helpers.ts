import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Pool } from 'pg';
import { Config, findRoot } from '../src/config';

export const TEST_DB = process.env.TEST_DATABASE_URL ?? '';
export const skipNoDb = TEST_DB ? false : 'TEST_DATABASE_URL is not set';
export const MIGRATIONS = join(findRoot(), 'db', 'migrations');

/** Wipes the test database (it must be a dedicated test database). */
export async function resetDb(): Promise<Pool> {
  if (!/test/i.test(TEST_DB)) throw new Error('TEST_DATABASE_URL must name a test database (contain "test")');
  const pool = new Pool({ connectionString: TEST_DB, max: 2 });
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  return pool;
}

export function tempMigrations(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'c369-mig-'));
  for (const [name, sql] of Object.entries(files)) writeFileSync(join(dir, name), sql);
  return dir;
}

export function testConfig(overrides: Partial<Config> = {}): Config {
  return { env: 'test', host: '127.0.0.1', port: 0, databaseUrl: TEST_DB, migrationsDir: MIGRATIONS, version: '0.0.0-test', commit: 'test', secureCookies: false, dataKey: Buffer.alloc(32, 7), ...overrides };
}
