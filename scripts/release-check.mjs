#!/usr/bin/env node
/**
 * Release check: the rules that let several AI agents (Claude Code, Codex, …) and people change one repository safely.
 * Why: two agents working the same day can ship the same version, reuse a migration number or edit a migration that
 *      already ran in production. This turns AGENTS.md section 3 into a CI failure.
 * Rules:
 *   1. one version in VERSION, every package.json, internal dependencies and package-lock.json;
 *   2. with --base: the version is strictly above the base branch's version;
 *   3. CHANGELOG.md has "## [x.y.z] · YYYY-MM-DD · Agent: <name>" for the version;
 *   4. migrations db/migrations/NNNN_words.sql have unique numbers; with --base, new ones are numbered above every
 *      migration on the base branch and no base migration was edited or deleted;
 *   5. decision IDs (DEC-n) in docs/DECISIONS.md are defined once.
 * Must never: change a file, reach the network, or pass when a rule is broken.
 * Usage: node scripts/release-check.mjs [--base origin/main]. Prints OK or one line per problem (exit 1).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SEMVER, compare, readVersions } from './lib/versions.mjs';

const MIGRATION = /^(\d{4})_[a-z0-9_]+\.sql$/;
const CHANGELOG_HEADING = /^## \[(\d+\.\d+\.\d+)\] · (\d{4}-\d{2}-\d{2}) · Agent: (\S.*)$/;

function git(root, args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

/** Version and migrations of a base ref, read through git without checking it out. */
export function readBase(root, ref) {
  // A base without VERSION (the repository's first release) has no version to stay above.
  let version = '';
  try {
    version = git(root, ['show', `${ref}:VERSION`]).trim();
  } catch {
    git(root, ['rev-parse', '--verify', `${ref}^{commit}`]); // the ref itself must exist
  }
  let names = [];
  try {
    names = git(root, ['ls-tree', '--name-only', `${ref}:db/migrations`]).split('\n').filter(Boolean);
  } catch {
    names = [];
  }
  const migrations = {};
  for (const n of names) if (n.endsWith('.sql')) migrations[n] = git(root, ['show', `${ref}:db/migrations/${n}`]);
  return { version, migrations };
}

export function problems(root, base) {
  const out = [];
  const found = readVersions(root);
  const version = found.VERSION;
  if (!SEMVER.test(version)) return [`VERSION "${version}" is not MAJOR.MINOR.PATCH`];
  for (const [where, v] of Object.entries(found)) {
    if (v !== version) out.push(`${where} says ${v}, VERSION says ${version}: run "npm run version:set -- ${version}"`);
  }
  if (base?.version && SEMVER.test(base.version) && compare(version, base.version) <= 0) {
    out.push(`version ${version} must be above main's ${base.version}: merge origin/main, then take the next version`);
  }

  const changelog = existsSync(join(root, 'CHANGELOG.md')) ? readFileSync(join(root, 'CHANGELOG.md'), 'utf8') : '';
  const heading = changelog.split('\n').find((l) => l.startsWith(`## [${version}]`));
  if (!heading) out.push(`CHANGELOG.md has no "## [${version}] · YYYY-MM-DD · Agent: <name>" entry`);
  else if (!CHANGELOG_HEADING.test(heading)) out.push(`CHANGELOG.md heading for ${version} must read "## [${version}] · YYYY-MM-DD · Agent: <name>"`);

  const dir = join(root, 'db', 'migrations');
  const names = existsSync(dir) ? readdirSync(dir).filter((n) => n.endsWith('.sql')).sort() : [];
  const numbers = new Map();
  for (const n of names) {
    const m = MIGRATION.exec(n);
    if (!m) out.push(`db/migrations/${n} is not named NNNN_lowercase_words.sql`);
    else numbers.set(m[1], [...(numbers.get(m[1]) ?? []), n]);
  }
  for (const [num, files] of numbers) if (files.length > 1) out.push(`migration number ${num} is used by ${files.join(' and ')}`);
  if (base) {
    const baseNames = Object.keys(base.migrations);
    const baseMax = Math.max(0, ...baseNames.map((n) => Number(MIGRATION.exec(n)?.[1] ?? 0)));
    for (const n of names) {
      if (base.migrations[n] !== undefined) continue;
      const num = Number(MIGRATION.exec(n)?.[1] ?? 0);
      if (num <= baseMax) out.push(`new migration ${n} must be numbered above main's last (${String(baseMax).padStart(4, '0')}): renumber it`);
    }
    for (const n of baseNames) {
      if (!names.includes(n)) out.push(`migration ${n} from main was deleted or renamed: migrations are never removed`);
      else if (readFileSync(join(dir, n), 'utf8') !== base.migrations[n]) out.push(`migration ${n} from main was edited: add a new migration instead`);
    }
  }

  const decisions = join(root, 'docs', 'DECISIONS.md');
  if (existsSync(decisions)) {
    const ids = [...readFileSync(decisions, 'utf8').matchAll(/^\| (DEC-\d+) \|/gm)].map((m) => m[1]);
    const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
    for (const id of new Set(dup)) out.push(`${id} is defined more than once in docs/DECISIONS.md: take the next free number`);
  }
  return out;
}

function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const i = process.argv.indexOf('--base');
  let base;
  if (i !== -1) {
    const ref = process.argv[i + 1];
    if (!ref) throw new Error('--base needs a git ref, e.g. origin/main');
    try {
      base = readBase(root, ref);
    } catch (err) {
      console.error(`Cannot read ${ref} (run "git fetch origin main" first): ${err.message.split('\n')[0]}`);
      process.exit(1);
    }
  }
  const found = problems(root, base);
  if (found.length) {
    for (const p of found) console.log(`FAIL ${p}`);
    process.exit(1);
  }
  const against = base ? (base.version ? ` (above ${base.version})` : ' (first release)') : '';
  console.log(`OK ${readVersions(root).VERSION}${against}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
