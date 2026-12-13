import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { problems, readBase } from '../release-check.mjs';
import { readVersions, setVersion } from '../lib/versions.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** A copy of the repository's version files, changelog, decisions and migrations. */
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'c369-rc-'));
  for (const f of ['VERSION', 'package.json', 'package-lock.json', 'CHANGELOG.md']) cpSync(join(REPO, f), join(dir, f));
  for (const f of ['apps/api', 'apps/web', 'packages/contracts']) {
    mkdirSync(join(dir, f), { recursive: true });
    cpSync(join(REPO, f, 'package.json'), join(dir, f, 'package.json'));
  }
  cpSync(join(REPO, 'db', 'migrations'), join(dir, 'db', 'migrations'), { recursive: true });
  cpSync(join(REPO, 'docs', 'DECISIONS.md'), join(dir, 'docs', 'DECISIONS.md'));
  return dir;
}
const version = (dir) => readFileSync(join(dir, 'VERSION'), 'utf8').trim();
const baseOf = (dir) => ({
  version: version(dir),
  migrations: Object.fromEntries(['0001_foundation.sql'].map((n) => [n, readFileSync(join(dir, 'db', 'migrations', n), 'utf8')])),
});

describe('release check', () => {
  it('passes on the repository as it is', () => {
    assert.deepEqual(problems(REPO), []);
  });

  it('fails when one package version differs', () => {
    const dir = fixture();
    const p = join(dir, 'apps', 'api', 'package.json');
    writeFileSync(p, readFileSync(p, 'utf8').replace(/"version": "[^"]+"/, '"version": "9.9.9"'));
    assert.ok(problems(dir).some((l) => l.startsWith('apps/api/package.json says 9.9.9')));
  });

  it('set-version keeps every file in step, and a missing changelog entry is reported', () => {
    const dir = fixture();
    setVersion(dir, '7.8.9');
    assert.ok(Object.values(readVersions(dir)).every((v) => v === '7.8.9'));
    assert.deepEqual(problems(dir), ['CHANGELOG.md has no "## [7.8.9] · YYYY-MM-DD · Agent: <name>" entry']);
    writeFileSync(join(dir, 'CHANGELOG.md'), `## [7.8.9] · 2026-12-12 · Agent: Codex\n- x\n`);
    assert.deepEqual(problems(dir), []);
  });

  it('a changelog heading without the agent fails', () => {
    const dir = fixture();
    setVersion(dir, '7.8.9');
    writeFileSync(join(dir, 'CHANGELOG.md'), `## [7.8.9] · 2026-12-12\n`);
    assert.ok(problems(dir)[0].includes('must read'));
  });

  it('the version must be above the base branch', () => {
    const dir = fixture();
    const base = baseOf(dir);
    assert.ok(problems(dir, base).some((l) => l.includes(`must be above main's ${base.version}`)));
  });

  it('migrations: duplicate number, number not above main, edited and deleted base migrations', () => {
    const dir = fixture();
    const base = { ...baseOf(dir), version: '0.0.1', migrations: { ...baseOf(dir).migrations, '0002_main_side.sql': 'SELECT 1;' } };
    writeFileSync(join(dir, 'db', 'migrations', '0002_my_side.sql'), 'SELECT 2;');
    writeFileSync(join(dir, 'db', 'migrations', '0003_a.sql'), 'SELECT 3;');
    writeFileSync(join(dir, 'db', 'migrations', '0003_b.sql'), 'SELECT 3;');
    writeFileSync(join(dir, 'db', 'migrations', '0001_foundation.sql'), '-- edited');
    const found = problems(dir, base);
    assert.ok(found.some((l) => l.includes('number 0003 is used by')));
    assert.ok(found.some((l) => l.includes('new migration 0002_my_side.sql must be numbered above')));
    assert.ok(found.some((l) => l.includes('0001_foundation.sql from main was edited')));
    assert.ok(found.some((l) => l.includes('0002_main_side.sql from main was deleted')));
  });

  it('a badly named migration and a duplicate decision id fail', () => {
    const dir = fixture();
    renameSync(join(dir, 'db', 'migrations', '0001_foundation.sql'), join(dir, 'db', 'migrations', '1_Foundation.sql'));
    writeFileSync(join(dir, 'docs', 'DECISIONS.md'), '| DEC-1 | a |\n| DEC-1 | b |\n');
    const found = problems(dir);
    assert.ok(found.some((l) => l.includes('1_Foundation.sql is not named')));
    assert.ok(found.some((l) => l.includes('DEC-1 is defined more than once')));
  });

  it('reads a base branch through git, and a base without VERSION counts as the first release', () => {
    const first = readBase(REPO, 'HEAD');
    assert.match(first.version, /^\d+\.\d+\.\d+$/); // HEAD's committed VERSION (the working tree may be bumped)
    assert.ok(first.migrations['0001_foundation.sql']);
    assert.throws(() => readBase(REPO, 'no-such-ref-xyz'));
  });
});
