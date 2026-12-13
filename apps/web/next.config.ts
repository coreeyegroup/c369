/**
 * Next.js settings. Caddy terminates HTTPS and routes /api/* to the API; everything else comes here.
 * The release identity (VERSION, and RELEASE written by scripts/server-deploy.sh) is read once at build time.
 * Must never: expose server-only settings (API_INTERNAL_URL, DATABASE_URL) to the browser.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NextConfig } from 'next';

const root = join(__dirname, '..', '..');
const read = (f: string) => (existsSync(join(root, f)) ? readFileSync(join(root, f), 'utf8').trim() : '');

const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  transpilePackages: ['@c369/contracts'],
  // Development: the browser talks to one origin, as it does through Caddy in production (where /api/* never reaches Next).
  async rewrites() {
    const api = process.env.API_INTERNAL_URL ?? `http://127.0.0.1:${process.env.API_PORT ?? 4100}`;
    return [{ source: '/api/:path*', destination: `${api}/api/:path*` }];
  },
  env: {
    C369_VERSION: read('VERSION') || '0.0.0',
    C369_COMMIT: process.env.GIT_COMMIT || read('RELEASE').match(/^commit=(\S+)$/m)?.[1] || 'development',
  },
};

export default config;
