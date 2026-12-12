#!/usr/bin/env node
/**
 * Set the release version everywhere at once: npm run version:set -- 0.2.0
 * Also accepts "major", "minor" or "patch" to bump from the current VERSION.
 * Must never: reinstall packages or touch anything but version fields.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setVersion } from './lib/versions.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = process.argv[2];
const current = readFileSync(join(root, 'VERSION'), 'utf8').trim();
const [ma, mi, pa] = current.split('.').map(Number);
const next = { major: `${ma + 1}.0.0`, minor: `${ma}.${mi + 1}.0`, patch: `${ma}.${mi}.${pa + 1}` }[arg] ?? arg;
if (!next) {
  console.error('Usage: npm run version:set -- <x.y.z|major|minor|patch>');
  process.exit(1);
}
setVersion(root, next);
console.log(`${current} → ${next}. Now add "## [${next}] · ${new Date().toISOString().slice(0, 10)} · Agent: <name>" to CHANGELOG.md.`);
