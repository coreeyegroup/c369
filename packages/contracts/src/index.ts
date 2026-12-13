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

/* ---------- Identity and access (0.2.0) ---------- */

export const ROLE_CODES = [
  'customer', 'member', 'freelancer', 'booking_operator', 'supplier_operator', 'support', 'compliance',
  'plan_author', 'finance_preparer', 'independent_approver', 'auditor', 'admin', 'developer',
] as const;
/** Roles only a Developer (or the server command line) may grant, remove, or whose holders only a Developer may change. */
export const TOP_ROLES = ['admin', 'developer'] as const;
export const RoleCodeSchema = z.enum(ROLE_CODES);
export type RoleCode = z.infer<typeof RoleCodeSchema>;
export const isRoleCode = (code: string): code is RoleCode => (ROLE_CODES as readonly string[]).includes(code);

const email = z.string().trim().toLowerCase().max(254).email();
/** NIST SP 800-63B: length over composition rules; 12 characters minimum, long passphrases allowed. */
export const PasswordSchema = z.string().min(12, 'Use at least 12 characters.').max(200);

export const RegisterSchema = z.object({
  email,
  displayName: z.string().trim().min(1).max(120),
  password: PasswordSchema,
});
export type RegisterInput = z.infer<typeof RegisterSchema>;

export const LoginSchema = z.object({ email, password: z.string().min(1).max(200) });
export type LoginInput = z.infer<typeof LoginSchema>;

export const AccountSchema = z.object({
  id: z.string().uuid(),
  email: z.string(),
  displayName: z.string(),
  status: z.enum(['active', 'disabled']),
  /** Role codes this release does not know (e.g. after a code-only rollback) are dropped, not rejected. */
  roles: z.array(z.string()).transform((codes) => codes.filter(isRoleCode)),
  createdAt: z.string(),
});
export type Account = z.infer<typeof AccountSchema>;

export const AccountSummarySchema = z.object({ total: z.number().int(), active: z.number().int(), members: z.number().int(), staff: z.number().int() });
export type AccountSummary = z.infer<typeof AccountSummarySchema>;

export const RoleSchema = z.object({ code: RoleCodeSchema, name: z.string(), privileged: z.boolean(), description: z.string() });
export type Role = z.infer<typeof RoleSchema>;
/** The role list as read by a screen: entries with a role code this release does not know are skipped. */
export const RoleCatalogSchema = z.array(z.unknown()).transform((items) => items.flatMap((i) => {
  const r = RoleSchema.safeParse(i);
  return r.success ? [r.data] : [];
}));

export const GrantRoleSchema = z.object({ role: RoleCodeSchema, reason: z.string().trim().min(3).max(500) });
export const SetStatusSchema = z.object({ status: z.enum(['active', 'disabled']), reason: z.string().trim().min(3).max(500) });

/** Every API error has this shape; `message` is safe to show to the person. */
export const ApiErrorSchema = z.object({ statusCode: z.number(), error: z.string(), message: z.string() });
export type ApiError = z.infer<typeof ApiErrorSchema>;

/* ---------- Dashboards (0.3.0) ---------- */

export const CreateAccountSchema = z.object({
  email,
  displayName: z.string().trim().min(1).max(120),
  roles: z.array(RoleCodeSchema).min(1),
  reason: z.string().trim().min(3).max(500),
});
export type CreateAccountInput = z.infer<typeof CreateAccountSchema>;

/** An account created by an administrator, with its one-time password (shown once, never stored in clear). */
export const CreatedAccountSchema = z.object({ account: AccountSchema, oneTimePassword: z.string() });
export type CreatedAccount = z.infer<typeof CreatedAccountSchema>;

export const AuditEventSchema = z.object({
  id: z.string(),
  occurredAt: z.string(),
  actorType: z.enum(['user', 'system', 'provider']),
  actorEmail: z.string().nullable(),
  action: z.string(),
  entityType: z.string(),
  entityId: z.string().nullable(),
  entityLabel: z.string().nullable(),
  reason: z.string().nullable(),
  details: z.record(z.string(), z.unknown()),
});
export type AuditEvent = z.infer<typeof AuditEventSchema>;
