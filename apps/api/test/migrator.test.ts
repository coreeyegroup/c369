import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { migrate, readMigrations, status } from '../src/db/migrator';
import { MIGRATIONS, resetDb, skipNoDb, tempMigrations } from './helpers';

describe('migration files', () => {
  it('repository migrations are well named and uniquely numbered', () => {
    const files = readMigrations(MIGRATIONS);
    assert.ok(files.length >= 1);
    assert.equal(files[0].id, '0001_foundation');
  });

  it('rejects a badly named file and a duplicate number', () => {
    assert.throws(() => readMigrations(tempMigrations({ '1_bad.sql': 'SELECT 1' })), /NNNN_lowercase_words/);
    assert.throws(() => readMigrations(tempMigrations({ '0001_a.sql': '', '0001_b.sql': '' })), /share number 0001/);
  });
});

describe('migrate (PostgreSQL)', { skip: skipNoDb }, () => {
  it('applies the repository migrations once; a second run applies nothing', async () => {
    const pool = await resetDb();
    try {
      assert.deepEqual(await migrate(pool, MIGRATIONS), readMigrations(MIGRATIONS).map((f) => f.id));
      assert.deepEqual(await migrate(pool, MIGRATIONS), []);
      const st = await status(pool, MIGRATIONS);
      assert.deepEqual(st.pending, []);
    } finally {
      await pool.end();
    }
  });

  it('audit_event is append-only', async () => {
    const pool = await resetDb();
    try {
      await migrate(pool, MIGRATIONS);
      await pool.query(`INSERT INTO audit_event (actor_type, action, entity_type) VALUES ('system', 'test', 'demo')`);
      await assert.rejects(pool.query(`UPDATE audit_event SET action = 'changed'`), /append-only/);
      await assert.rejects(pool.query(`DELETE FROM audit_event`), /append-only/);
      await assert.rejects(pool.query(`TRUNCATE audit_event`), /append-only/);
      const { rows } = await pool.query('SELECT count(*)::int AS n FROM audit_event');
      assert.equal(rows[0].n, 1);
    } finally {
      await pool.end();
    }
  });

  it('a failing migration is rolled back and stops the run', async () => {
    const pool = await resetDb();
    const dir = tempMigrations({
      '0001_ok.sql': 'CREATE TABLE t1 (id int);',
      '0002_bad.sql': 'CREATE TABLE t2 (id int); SELECT * FROM missing_table;',
      '0003_later.sql': 'CREATE TABLE t3 (id int);',
    });
    try {
      await assert.rejects(migrate(pool, dir), /0002_bad failed and was rolled back/);
      const { rows } = await pool.query(`SELECT to_regclass('t1') AS t1, to_regclass('t2') AS t2, to_regclass('t3') AS t3`);
      assert.deepEqual(rows[0], { t1: 't1', t2: null, t3: null });
      assert.deepEqual((await status(pool, dir)).pending, ['0002_bad', '0003_later']);
    } finally {
      await pool.end();
    }
  });

  it('refuses to run when an applied migration was edited', async () => {
    const pool = await resetDb();
    const dir = tempMigrations({ '0001_ok.sql': 'CREATE TABLE t1 (id int);' });
    try {
      await migrate(pool, dir);
      writeFileSync(join(dir, '0001_ok.sql'), 'CREATE TABLE t1 (id bigint);');
      writeFileSync(join(dir, '0002_next.sql'), 'CREATE TABLE t2 (id int);');
      await assert.rejects(migrate(pool, dir), /edited after they ran: 0001_ok/);
      assert.deepEqual((await status(pool, dir)).edited, ['0001_ok']);
    } finally {
      await pool.end();
    }
  });

  it('two concurrent runs apply each migration exactly once', async () => {
    const pool = await resetDb();
    try {
      const [a, b] = await Promise.all([migrate(pool, MIGRATIONS), migrate(pool, MIGRATIONS)]);
      assert.equal(a.length + b.length, readMigrations(MIGRATIONS).length);
    } finally {
      await pool.end();
    }
  });
});
