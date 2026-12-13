/**
 * Runtime configuration and release identity.
 * Why: one place reads the environment, so every module sees the same values and tests can override them.
 * Must never: log or return secrets (DATABASE_URL holds a password).
 * Dependencies: process.env, the VERSION and RELEASE files at the repository (or release) root.
 * Consumers: main.ts, health controller, database service, migration CLI.
 */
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
  return {
    env: process.env.APP_ENV ?? 'development',
    host: process.env.API_HOST ?? '127.0.0.1',
    port,
    databaseUrl: process.env.DATABASE_URL ?? '',
    migrationsDir: process.env.MIGRATIONS_DIR ?? join(root, 'db', 'migrations'),
    version: readTrimmed(join(root, 'VERSION')) ?? '0.0.0',
    commit: releaseCommit(root),
    secureCookies: (process.env.COOKIE_SECURE ?? (process.env.APP_ENV === 'production' ? 'true' : 'false')) === 'true',
    ...overrides,
  };
}

export const CONFIG = Symbol('CONFIG');
