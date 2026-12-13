/**
 * Runtime configuration and release identity.
 * Why: one place reads the environment, so every module sees the same values and tests can override them.
 * Must never: log or return secrets (DATABASE_URL holds a password).
 * Dependencies: process.env, the VERSION and RELEASE files at the repository (or release) root.
 * Consumers: main.ts, health controller, database service, migration CLI.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/** The repository or release root: the nearest parent folder holding VERSION. */
export function findRoot(start: string = __dirname): string {
  let dir = resolve(start);
  for (;;) {
    if (existsSync(join(dir, 'VERSION'))) return dir;
    const parent = dirname(dir);
    if (parent === dir) throw new Error(`VERSION file not found above ${start}`);
    dir = parent;
  }
}

export interface Config {
  env: string;
  host: string;
  port: number;
  databaseUrl: string;
  migrationsDir: string;
  version: string;
  commit: string;
  /** Session cookies only over HTTPS: on unless COOKIE_SECURE=false (local http development). */
  secureCookies: boolean;
  /**
   * 32-byte key (DATA_KEY, base64) that encrypts stored authenticator secrets. On the server it is generated once into
   * /etc/c369/secrets.env. Outside production a fixed development key is used when it is not set; in production
   * without it, turning on two-step sign-in is refused (sign-in itself keeps working).
   */
  dataKey: Buffer | null;
}

function dataKey(env: string): Buffer | null {
  const raw = process.env.DATA_KEY;
  if (raw) {
    const key = Buffer.from(raw, 'base64');
    if (key.length !== 32) throw new Error('DATA_KEY must be 32 bytes, base64 encoded (openssl rand -base64 32).');
    return key;
  }
  return env === 'production' ? null : createHash('sha256').update('c369 development-only data key').digest();
}

function readTrimmed(path: string): string | undefined {
  return existsSync(path) ? readFileSync(path, 'utf8').trim() : undefined;
}

/** RELEASE is written by scripts/server-deploy.sh: "commit=<sha>" lines. Absent in development. */
function releaseCommit(root: string): string {
  const text = readTrimmed(join(root, 'RELEASE'));
  const match = text?.match(/^commit=(\S+)$/m);
  return process.env.GIT_COMMIT || match?.[1] || 'development';
}

export function loadConfig(overrides: Partial<Config> = {}): Config {
  const root = findRoot();
  const port = Number(process.env.API_PORT ?? 4100);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) throw new Error(`API_PORT is not a valid port: ${process.env.API_PORT}`);
  const env = process.env.APP_ENV ?? 'development';
  return {
    env,
    host: process.env.API_HOST ?? '127.0.0.1',
    port,
    databaseUrl: process.env.DATABASE_URL ?? '',
    migrationsDir: process.env.MIGRATIONS_DIR ?? join(root, 'db', 'migrations'),
    version: readTrimmed(join(root, 'VERSION')) ?? '0.0.0',
    commit: releaseCommit(root),
    secureCookies: (process.env.COOKIE_SECURE ?? (process.env.APP_ENV === 'production' ? 'true' : 'false')) === 'true',
    dataKey: dataKey(env),
    ...overrides,
  };
}

export const CONFIG = Symbol('CONFIG');
