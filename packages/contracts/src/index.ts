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
/** Owner decision (DEC-14): at least 6 characters; long passphrases allowed. Lockout after 5 wrong tries limits guessing. */
export const PASSWORD_MIN = 6;
export const PasswordSchema = z.string().min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters.`).max(200);

/* ---------- Sign-in identifiers (0.4.0, DEC-14) ---------- */

/** User IDs: lower case, start with a letter, 3–40 of a-z 0-9 . _ - ; never shaped like a Member ID (M + digits). */
export const USERNAME_RE = /^[a-z][a-z0-9._-]{2,39}$/;
export const MEMBER_ID_RE = /^M\d{6,}$/;

/**
 * A mobile number in E.164 (+919876543210), or null when it is not one. Accepts spaces, dashes and brackets;
 * a 10-digit number starting 6–9 is taken as Indian (+91); a leading 0 before 10 digits is dropped.
 */
export function normaliseMobile(input: string): string | null {
  const raw = input.trim();
  if (!/^\+?[\d\s().-]{8,22}$/.test(raw)) return null;
  const digits = raw.replace(/\D/g, '');
  if (raw.startsWith('+')) return /^[1-9]\d{7,14}$/.test(digits) ? `+${digits}` : null;
  if (/^0?[6-9]\d{9}$/.test(digits)) return `+91${digits.slice(-10)}`;
  if (/^91[6-9]\d{9}$/.test(digits)) return `+${digits}`;
  return null;
}

export type LoginKind = 'email' | 'mobile' | 'memberId' | 'username';
/** Works out which identifier someone typed in the one sign-in box. */
export function classifyLogin(input: string): { kind: LoginKind; value: string } | null {
  const v = input.trim();
  if (!v || v.length > 254) return null;
  if (v.includes('@')) return { kind: 'email', value: v.toLowerCase() };
  if (/^m\d{6,}$/i.test(v)) return { kind: 'memberId', value: v.toUpperCase() };
  const mobile = normaliseMobile(v);
  if (mobile) return { kind: 'mobile', value: mobile };
  if (USERNAME_RE.test(v.toLowerCase())) return { kind: 'username', value: v.toLowerCase() };
  return null;
}

const optionalText = (schema: z.ZodType<string>) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), schema.optional());
const mobile = z.string().transform((v, ctx) => {
  const m = normaliseMobile(v);
  if (!m) ctx.addIssue({ code: 'custom', message: 'Enter a mobile number, e.g. 98765 43210 or +91 98765 43210.' });
  return m ?? '';
});
const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(USERNAME_RE, 'User ID: 3–40 characters, starting with a letter; letters, digits, dot, dash, underscore.')
  .refine((v) => !/^m\d+$/.test(v), 'A user ID cannot look like a Member ID.');

export const RegisterSchema = z
  .object({
    email: optionalText(email),
    mobile: optionalText(mobile),
    displayName: z.string().trim().min(1).max(120),
    password: PasswordSchema,
  })
  .refine((v) => v.email || v.mobile, { message: 'Give an email or a mobile number.', path: ['email'] });
export type RegisterInput = z.infer<typeof RegisterSchema> & { username?: string };

/** One box: Member ID, mobile number, email or user ID. `email` is still accepted from older forms. */
export const LoginSchema = z.preprocess(
  (v) => (v && typeof v === 'object' && !('login' in v) && 'email' in v ? { ...v, login: (v as { email: unknown }).email } : v),
  z.object({ login: z.string().trim().min(1).max(254), password: z.string().min(1).max(200) }),
);
export type LoginInput = z.infer<typeof LoginSchema>;

/** The answer to a correct password when two-step sign-in is on: the code comes next (challenge in a cookie). */
export const MfaRequiredSchema = z.object({ mfaRequired: z.literal(true) });
export const LoginCodeSchema = z.object({ code: z.string().trim().min(6).max(20) });

export const ChangePasswordSchema = z.object({ currentPassword: z.string().min(1).max(200), newPassword: PasswordSchema });
export const MfaSetupSchema = z.object({ secret: z.string(), otpauthUrl: z.string(), qrDataUrl: z.string() });
export type MfaSetup = z.infer<typeof MfaSetupSchema>;
export const MfaConfirmSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code from the app.') });
export const MfaRecoveryCodesSchema = z.object({ recoveryCodes: z.array(z.string()) });
export const MfaDisableSchema = z.object({ password: z.string().min(1).max(200), code: z.string().trim().min(6).max(20) });

export const AccountSchema = z.object({
  id: z.string().uuid(),
  email: z.string().nullable(),
  username: z.string().nullable().default(null),
  mobile: z.string().nullable().default(null),
  memberId: z.string().nullable().default(null),
  displayName: z.string(),
  status: z.enum(['active', 'disabled']),
  /** Role codes this release does not know (e.g. after a code-only rollback) are dropped, not rejected. */
  roles: z.array(z.string()).transform((codes) => codes.filter(isRoleCode)),
  mustChangePassword: z.boolean().default(false),
  mfaEnabled: z.boolean().default(false),
  createdAt: z.string(),
});
export type Account = z.infer<typeof AccountSchema>;
/** How to name an account on screen and in logs: email, else user ID, else mobile. */
export const loginLabel = (a: { email: string | null; username?: string | null; mobile?: string | null }): string => a.email ?? a.username ?? a.mobile ?? '';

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

export const CreateAccountSchema = z
  .object({
    email: optionalText(email),
    username: optionalText(username),
    mobile: optionalText(mobile),
    displayName: z.string().trim().min(1).max(120),
    roles: z.array(RoleCodeSchema).min(1),
    reason: z.string().trim().min(3).max(500),
  })
  .refine((v) => v.email || v.username || v.mobile, { message: 'Give an email, a mobile number or a user ID.', path: ['email'] });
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
