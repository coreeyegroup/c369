/**
 * The files that carry the release version. One value everywhere (AGENTS.md rule 1).
 * Must never: change a file unless asked through setVersion.
 * Consumers: release-check.mjs, set-version.mjs, their tests.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export function compare(a, b) {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

/** Workspace package.json files: package.json, apps/x/package.json, packages/x/package.json. */
export function packageFiles(root) {
  const out = ['package.json'];
  for (const group of ['apps', 'packages']) {
    const dir = join(root, group);
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir).sort()) {
      if (existsSync(join(dir, name, 'package.json'))) out.push(`${group}/${name}/package.json`);
    }
  }
  return out;
}

const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));

/** Every place that states the version: { where: version }. */
export function readVersions(root) {
  const found = { VERSION: readFileSync(join(root, 'VERSION'), 'utf8').trim() };
  const internal = new Set();
  for (const f of packageFiles(root)) {
    const pkg = readJson(join(root, f));
    found[f] = pkg.version;
    if (f !== 'package.json') internal.add(pkg.name);
  }
  // Workspace packages depend on each other at the exact release version.
  for (const f of packageFiles(root)) {
    const pkg = readJson(join(root, f));
    for (const [dep, v] of Object.entries(pkg.dependencies ?? {})) {
      if (internal.has(dep)) found[`${f} → ${dep}`] = v;
    }
  }
  const lockPath = join(root, 'package-lock.json');
  if (existsSync(lockPath)) {
    const lock = readJson(lockPath);
    found['package-lock.json'] = lock.version;
    for (const f of packageFiles(root)) {
      const key = f === 'package.json' ? '' : f.replace(/\/package\.json$/, '');
      found[`package-lock.json packages["${key}"]`] = lock.packages?.[key]?.version;
    }
  }
  return found;
}

/** Write one version into every version file (and the lock file) without reinstalling. */
export function setVersion(root, version) {
  if (!SEMVER.test(version)) throw new Error(`Not a MAJOR.MINOR.PATCH version: ${version}`);
  writeFileSync(join(root, 'VERSION'), `${version}\n`);
  const internal = new Set(packageFiles(root).filter((f) => f !== 'package.json').map((f) => readJson(join(root, f)).name));
  const bump = (deps) => {
    for (const dep of Object.keys(deps ?? {})) if (internal.has(dep)) deps[dep] = version;
  };
  for (const f of packageFiles(root)) {
    const pkg = readJson(join(root, f));
    pkg.version = version;
    bump(pkg.dependencies);
    writeFileSync(join(root, f), `${JSON.stringify(pkg, null, 2)}\n`);
  }
  const lockPath = join(root, 'package-lock.json');
  if (existsSync(lockPath)) {
    const lock = readJson(lockPath);
    lock.version = version;
    for (const f of packageFiles(root)) {
      const key = f === 'package.json' ? '' : f.replace(/\/package\.json$/, '');
      if (lock.packages?.[key]) {
        lock.packages[key].version = version;
        bump(lock.packages[key].dependencies);
      }
    }
    writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`);
  }
}
