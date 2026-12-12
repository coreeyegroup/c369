/**
 * Forward-only SQL migrations: db/migrations/NNNN_words.sql, applied once each, in order.
 * Why: plain SQL keeps the schema readable by any person or AI tool and avoids ORM lock-in.
 * Purpose: apply pending files in one transaction each, under an advisory lock so two deploys cannot race,
 *          and refuse to run when an already-applied file was edited (its checksum changed).
 * Must never: edit or re-run an applied migration, or continue after a failed one.
 * Dependencies: pg. Consumers: migrate.ts (CLI used by deploy), health readiness check, tests.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Client, Pool, PoolClient } from 'pg';

export const MIGRATION_FILE = /^(\d{4})_[a-z0-9_]+\.sql$/;
const LOCK_KEY = 369_000_001; // pg_advisory_lock key reserved for migrations

export interface MigrationFile {
  id: string; // file name without .sql, e.g. 0001_foundation
  path: string;
  checksum: string;
  sql: string;
}

type Queryable = Pool | PoolClient | Client;

export function readMigrations(dir: string): MigrationFile[] {
  const names = readdirSync(dir).filter((n) => n.endsWith('.sql')).sort();
  const seen = new Set<string>();
  return names.map((name) => {
    const m = MIGRATION_FILE.exec(name);
    if (!m) throw new Error(`Migration file name must be NNNN_lowercase_words.sql: ${name}`);
    if (seen.has(m[1])) throw new Error(`Two migrations share number ${m[1]}`);
    seen.add(m[1]);
    const sql = readFileSync(join(dir, name), 'utf8');
    return { id: name.slice(0, -4), path: join(dir, name), sql, checksum: createHash('sha256').update(sql).digest('hex') };
  });
}

async function ensureTable(db: Queryable): Promise<void> {
  await db.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    id text PRIMARY KEY,
    checksum text NOT NULL,
    applied_at timestamptz NOT NULL DEFAULT now()
  )`);
}

export interface MigrationStatus {
  applied: { id: string; checksum: string }[];
  pending: string[];
  edited: string[]; // applied files whose content changed since
  unknown: string[]; // applied in the database but missing from the folder (e.g. after a code rollback)
}

export async function status(db: Queryable, dir: string): Promise<MigrationStatus> {
  const files = readMigrations(dir);
  const exists = await db.query(`SELECT to_regclass('schema_migrations') IS NOT NULL AS ok`);
  const rows: { id: string; checksum: string }[] = exists.rows[0].ok
    ? (await db.query('SELECT id, checksum FROM schema_migrations ORDER BY id')).rows
    : [];
  const applied = new Map(rows.map((r) => [r.id, r.checksum]));
  const known = new Set(files.map((f) => f.id));
  return {
    applied: rows,
    pending: files.filter((f) => !applied.has(f.id)).map((f) => f.id),
    edited: files.filter((f) => applied.has(f.id) && applied.get(f.id) !== f.checksum).map((f) => f.id),
    unknown: rows.filter((r) => !known.has(r.id)).map((r) => r.id),
  };
}

/** Apply every pending migration. Returns the ids applied (empty when up to date). */
export async function migrate(pool: Pool, dir: string, log: (line: string) => void = () => {}): Promise<string[]> {
  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
    await ensureTable(client);
    const st = await status(client, dir);
    if (st.edited.length) {
      throw new Error(`Applied migrations were edited after they ran: ${st.edited.join(', ')}. Add a new migration instead.`);
    }
    const files = readMigrations(dir).filter((f) => st.pending.includes(f.id));
    const done: string[] = [];
    for (const file of files) {
      log(`applying ${file.id}`);
      await client.query('BEGIN');
      try {
        await client.query(file.sql);
        await client.query('INSERT INTO schema_migrations (id, checksum) VALUES ($1, $2)', [file.id, file.checksum]);
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`Migration ${file.id} failed and was rolled back: ${(err as Error).message}`);
      }
      done.push(file.id);
    }
    return done;
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]).catch(() => undefined);
    client.release();
  }
}
