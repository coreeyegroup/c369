/**
 * Server-only release identity and API status for the web app.
 * Must never: run in the browser (uses server-only environment).
 */
import 'server-only';
import { HealthSchema, ReadinessSchema, type Health, type Readiness } from '@c369/contracts';

/** Set at build time by next.config.ts from VERSION and RELEASE. */
export function webRelease(): { version: string; commit: string } {
  return { version: process.env.C369_VERSION ?? '0.0.0', commit: process.env.C369_COMMIT ?? 'development' };
}

const API = process.env.API_INTERNAL_URL ?? `http://127.0.0.1:${process.env.API_PORT ?? 4100}`;

async function getJson(path: string): Promise<unknown> {
  const res = await fetch(`${API}${path}`, { cache: 'no-store', signal: AbortSignal.timeout(2500) });
  return res.json();
}

export async function apiStatus(): Promise<{ health?: Health; ready?: Readiness; error?: string }> {
  try {
    const [h, r] = await Promise.all([getJson('/api/health'), getJson('/api/ready')]);
    return { health: HealthSchema.parse(h), ready: ReadinessSchema.parse(r) };
  } catch {
    return { error: 'API not reachable' };
  }
}
