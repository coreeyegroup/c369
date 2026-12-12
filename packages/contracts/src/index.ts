/**
 * Shared boundary contracts for Connect369.
 * Why: the API and the web app must agree on every payload; one schema here is the single definition.
 * Must never: hold business logic, secrets or provider-specific types.
 * Consumers: apps/api (responses), apps/web (parsing API answers).
 */
import { z } from 'zod';

/** Liveness: the API process is up. Never touches the database. */
export const HealthSchema = z.object({
  status: z.literal('ok'),
  service: z.literal('c369-api'),
  version: z.string(),
  commit: z.string(),
  environment: z.string(),
  time: z.string(),
  uptimeSeconds: z.number().int().nonnegative(),
});
export type Health = z.infer<typeof HealthSchema>;

/** Readiness: the API can serve traffic (database reachable, migrations applied). */
export const ReadinessSchema = z.object({
  status: z.enum(['ready', 'not_ready']),
  version: z.string(),
  commit: z.string(),
  checks: z.object({
    database: z.object({
      ok: z.boolean(),
      latencyMs: z.number().nonnegative().optional(),
      error: z.string().optional(),
    }),
    migrations: z.object({
      ok: z.boolean(),
      applied: z.number().int().nonnegative(),
      pending: z.array(z.string()),
      latest: z.string().nullable(),
    }),
  }),
});
export type Readiness = z.infer<typeof ReadinessSchema>;
