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
  return { env: 'test', host: '127.0.0.1', port: 0, databaseUrl: TEST_DB, migrationsDir: MIGRATIONS, version: '0.0.0-test', commit: 'test', secureCookies: false, dataKey: Buffer.alloc(32, 7),
    publicUrl: 'http://localhost:3100', mediaDir: mkdtempSync(join(tmpdir(), 'c369-media-')), mediaMaxBytes: 1024 * 1024,
    email: { provider: 'sandbox', from: 'LinkUp369 <test@example.com>', replyTo: '', smtpUrl: '', pollSeconds: 3600 },
    payments: { provider: 'sandbox', webhookSecret: 'test-webhook-secret', sweepSeconds: 3600 }, payouts: { provider: 'sandbox' }, sms: { provider: 'sandbox' }, ...overrides };
}

/** A tiny cookie-keeping client for one browser. */
export function client(base: string) {
  const jar = new Map<string, string>();
  const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
  return {
    get cookie() {
      return cookie();
    },
    async call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
      const c = cookie();
      const res = await fetch(`${base}${path}`, {
        method,
        headers: { 'content-type': 'application/json', ...(c ? { cookie: c } : {}), ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const all = res.headers.getSetCookie();
      for (const sc of all) {
        const [pair] = sc.split(';');
        const i = pair.indexOf('=');
        const name = pair.slice(0, i);
        const value = pair.slice(i + 1);
        if (value) jar.set(name, value);
        else jar.delete(name);
      }
      const text = await res.text();
      return { status: res.status, body: text ? JSON.parse(text) : null, setCookie: all.join(', ') || null };
    },
  };
}

