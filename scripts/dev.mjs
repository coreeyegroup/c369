#!/usr/bin/env node
/**
 * Local development: builds the shared contracts, then runs the API (rebuilds and restarts on change) and the web
 * app (Next.js dev server) together. Reads .env at the repository root. Stop with Ctrl+C.
 * Must never: be used on the server (production runs the systemd units).
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (existsSync(join(root, '.env'))) process.loadEnvFile(join(root, '.env'));
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const run = (cmd, argv, opts = {}) => spawnSync(cmd, argv, { cwd: root, stdio: 'inherit', ...opts });

if (run(npm, ['run', 'build', '-w', 'packages/contracts']).status !== 0) process.exit(1);
if (run(npm, ['run', 'build', '-w', 'apps/api']).status !== 0) process.exit(1);

const children = [
  spawn(npm, ['run', 'dev', '-w', 'apps/api'], { cwd: root, stdio: 'inherit' }),
  spawn(process.execPath, ['--watch-path=apps/api/dist', 'apps/api/dist/main.js'], { cwd: root, stdio: 'inherit' }),
  spawn(npm, ['exec', '-w', 'apps/web', '--', 'next', 'dev', '-H', process.env.WEB_HOST ?? '127.0.0.1', '-p', process.env.WEB_PORT ?? '3100'], { cwd: root, stdio: 'inherit' }),
];
const stop = () => {
  for (const c of children) c.kill('SIGTERM');
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const c of children) c.on('exit', (code) => code && code !== 0 && stop());
