// Why: a backup nobody has restored is a hope. This makes real encrypted backups of a real database, restores one into an
// empty database, and checks that a damaged copy, a wrong key and a missing destination are reported and recorded (0.29.0).
// Never: touches any database except the two it creates next to TEST_DATABASE_URL, or a file outside its own temporary folder.
// Used by: npm run test:scripts (CI and agents). Needs the API built (npm run build), pg_dump, psql and gpg.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const admin = process.env.TEST_DATABASE_URL ?? '';
const db = (name) => admin.replace(/\/[^/?]+(\?.*)?$/, `/${name}$1`);
const [LIVE, SPARE] = ['c369_test_backup', 'c369_test_restore'];
const sql = (url, text) => execFileSync('psql', [url, '-qAt', '-v', 'ON_ERROR_STOP=1', '-c', text], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

describe('nightly backup and restore rehearsal', { skip: admin ? false : 'TEST_DATABASE_URL is not set' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'c369-backup-'));
  const dest = join(dir, 'elsewhere');
  const env = {
    PATH: process.env.PATH, HOME: dir, DATABASE_URL: db(LIVE), C369_BACKUPS: join(dir, 'here'), BACKUP_ETC: join(dir, 'etc'), MEDIA_DIR: join(dir, 'media'), BACKUP_STATE: join(dir, 'state'),
    BACKUP_PASSPHRASE: 'test-backup-key', BACKUP_DEST: `dir:${dest}`,
  };
  const run = (what, extra = {}) => spawnSync('bash', [join(root, 'scripts/server-backup.sh'), what], { env: { ...env, ...extra }, encoding: 'utf8' });
  const last = () => sql(db(LIVE), 'SELECT kind, ok, off_server, detail FROM backup_run ORDER BY id DESC LIMIT 1');
  const spare = () => {
    sql(admin, `DROP DATABASE IF EXISTS ${SPARE}`);
    sql(admin, `CREATE DATABASE ${SPARE}`);
    return { RESTORE_URL: db(SPARE) };
  };

  before(() => {
    for (const d of ['etc', 'media', 'elsewhere', 'here']) mkdirSync(join(dir, d));
    writeFileSync(join(dir, 'etc/c369.env'), 'APP_ENV=production\n');
    writeFileSync(join(dir, 'etc/secrets.env'), 'DATA_KEY=a-very-secret-data-key\n');
    writeFileSync(join(dir, 'media/photo.jpg'), 'photo');
    sql(admin, `DROP DATABASE IF EXISTS ${LIVE}`);
    sql(admin, `CREATE DATABASE ${LIVE}`);
    execFileSync(process.execPath, [join(root, 'apps/api/dist/db/migrate.js')], { env: { ...process.env, DATABASE_URL: db(LIVE) }, stdio: 'ignore' });
    sql(db(LIVE), `BEGIN;
      INSERT INTO journal (source_type, source_id, source_key, occurred_at, month, test, memo) VALUES ('payment', 'p', 'payment:p', now(), '2027-01', true, 'Payment');
      INSERT INTO journal_line (journal_id, account, debit) SELECT id, 'bank', 500 FROM journal;
      INSERT INTO journal_line (journal_id, account, credit) SELECT id, 'customer_receipts', 500 FROM journal; COMMIT;`);
  });
  after(() => {
    sql(admin, `DROP DATABASE IF EXISTS ${LIVE}`);
    sql(admin, `DROP DATABASE IF EXISTS ${SPARE}`);
    rmSync(dir, { recursive: true, force: true });
  });

  it('makes one encrypted file, copies it and records it; a folder on the same disk is not "outside"', () => {
    const r = run('nightly');
    assert.equal(r.status, 0, r.stderr);
    const [name] = readdirSync(dest);
    assert.match(name, /^\d{8}-\d{6}-c369\.tar\.gpg$/);
    const bytes = readFileSync(join(dest, name));
    for (const secret of ['a-very-secret-data-key', 'test-backup-key', 'PGDMP', 'photo.jpg']) assert.ok(!bytes.includes(secret), `${secret} is readable in the copy`);
    assert.match(last(), /^backup\|t\|f\|copied and compared$/);
  });

  it('restores the newest copy into an empty database and checks it', () => {
    const r = run('rehearse', spare());
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /1 ledger entries; the ledger balances/);
    assert.match(last(), /^restore_test\|t\|f\|From outside the server in \d+ s: 0 bookings, 0 payments, 1 ledger entries, 1 photo files$/);
    assert.equal(sql(db(SPARE), 'SELECT sum(debit) FROM journal_line'), '500');
  });

  it('never restores over the live database', () => {
    assert.notEqual(run('rehearse', { RESTORE_URL: env.DATABASE_URL }).status, 0);
    assert.equal(sql(db(LIVE), 'SELECT count(*) FROM journal'), '1');
  });

  it('says so, and records it, when the key is wrong, a copy is damaged or the destination is gone', () => {
    assert.notEqual(run('rehearse', { ...spare(), BACKUP_PASSPHRASE: 'another' }).status, 0);
    assert.match(last(), /^restore_test\|f\|f\|Stopped while: decrypting$/);
    const file = join(dest, readdirSync(dest).sort().at(-1));
    const bytes = readFileSync(file);
    bytes[Math.floor(bytes.length / 2)] ^= 0xff;
    writeFileSync(file, bytes);
    assert.notEqual(run('rehearse', spare()).status, 0);
    assert.match(last(), /^restore_test\|f/);
    const r = run('nightly', { BACKUP_DEST: 'dir:/nowhere/c369' });
    assert.notEqual(r.status, 0);
    assert.match(last(), /^backup\|f\|f\|Stopped while: copying it outside the server$/);
  });

  it('keeps two files here and every copy there', async () => {
    for (let i = 0; i < 2; i++) {
      await new Promise((r) => setTimeout(r, 1100)); // names carry the second
      assert.equal(run('nightly').status, 0);
    }
    assert.equal(readdirSync(join(dir, 'here/nightly')).filter((f) => f.endsWith('.gpg')).length, 2);
    assert.equal(readdirSync(dest).length, 3);
  });
});
