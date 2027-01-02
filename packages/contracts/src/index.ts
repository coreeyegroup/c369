/**
 * Shared boundary contracts for LinkUp369.
 * Why: the API and the web app must agree on every payload; one schema here is the single definition.
 * Must never: hold business logic, secrets or provider-specific types.
 * Consumers: apps/api (responses), apps/web (parsing API answers).
 */
import { z } from 'zod';
import { DEFAULT_SITE_PHOTOS, SitePhotoSchema } from './photos';

export * from './photos';
export * from './commission';
export * from './finance';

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
  'plan_author', 'finance_preparer', 'independent_approver', 'auditor', 'admin', 'developer', 'owner', 'payout_releaser',
] as const;
/** Roles only a Developer (or the server command line) may grant, remove, or whose holders only a Developer may change. */
export const TOP_ROLES = ['admin', 'developer', 'owner'] as const;
/** Roles that may approve power over accounts or access, and access for Admin, Developer or Owner holders (DEC-16). */
export const ACCESS_APPROVER_ROLES = ['developer', 'owner'] as const;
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

/**
 * Changing the name and sign-in details of an account (0.27.0, DEC-38). A field left out stays as it is; an empty one is
 * removed. The person confirms with their password; staff give a reason instead and can also change the user ID.
 */
const changeable = (schema: z.ZodType<string>) => z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), schema.nullable().optional());
const ContactFields = z.object({ displayName: z.string().trim().min(1, 'Enter a name.').max(120).optional(), email: changeable(email), mobile: changeable(mobile) });
export const ChangeOwnDetailsSchema = ContactFields.extend({ currentPassword: z.string().min(1, 'Enter your password.').max(200) });
export const ChangeDetailsSchema = ContactFields.extend({ username: changeable(username), reason: z.string().trim().min(3).max(500) });
export type AccountDetails = Partial<Pick<z.infer<typeof ChangeDetailsSchema>, 'displayName' | 'email' | 'mobile' | 'username'>>;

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
  /** Only on "me": the permissions this person holds now (built-in sets of their roles + active assignments). */
  permissions: z.array(z.string()).optional(),
  /** Only on "me": permissions held but not usable now, and why (two-step sign-in off, or not activated). */
  withheld: z.array(z.object({ code: z.string(), why: z.enum(['two_step', 'activation']) })).optional(),
  /** Only on "me": eligible permissions are active until this time (ISO), or null. */
  activeUntil: z.string().nullable().optional(),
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

/* ---------- Permissions (0.5.0, DEC-15) ---------- */

/**
 * The permission catalogue: one entry per action on a module, `module.resource.action`. The code checks these, never
 * role names. Later-phase modules are listed now (phase > 1) so permission sets and conflict rules can be planned;
 * their endpoints arrive with their phase. The `permission` table must hold exactly these codes (checked by a test).
 * There is deliberately no permission for enrolment fees, recruitment or placement rewards (AGENTS.md §4.2).
 */
export const PERMISSION_CATALOGUE = [
  // Accounts and access (phase 1, live)
  { code: 'access.users.read', module: 'Accounts and access', phase: 1, label: 'Find and view accounts' },
  { code: 'access.users.create', module: 'Accounts and access', phase: 1, label: 'Create accounts' },
  { code: 'access.users.update', module: 'Accounts and access', phase: 1, label: 'Disable, enable, reset passwords and two-step sign-in' },
  { code: 'access.roles.grant', module: 'Accounts and access', phase: 1, label: 'Give and remove built-in roles' },
  { code: 'access.sets.read', module: 'Accounts and access', phase: 1, label: 'View permission sets and effective access' },
  { code: 'access.sets.draft', module: 'Accounts and access', phase: 1, label: 'Draft and submit permission sets' },
  { code: 'access.sets.approve', module: 'Accounts and access', phase: 1, label: 'Approve or reject permission sets (not your own)' },
  { code: 'access.assignments.request', module: 'Accounts and access', phase: 1, label: 'Request a permission set for a person' },
  { code: 'access.assignments.approve', module: 'Accounts and access', phase: 1, label: 'Approve or reject access requests (not your own)' },
  { code: 'access.assignments.revoke', module: 'Accounts and access', phase: 1, label: 'Remove a person’s permission set' },
  { code: 'accounts.record.read', module: 'Accounts and access', phase: 1, label: 'Open any one account by its ID (support lookups)' },
  { code: 'audit.read', module: 'Audit log', phase: 1, label: 'Read the audit log' },
  { code: 'audit.export', module: 'Audit log', phase: 1, label: 'Export the audit log' },
  { code: 'system.status.read', module: 'System and settings', phase: 1, label: 'View system status and releases' },
  { code: 'system.settings.configure', module: 'System and settings', phase: 1, label: 'Change technical settings' },
  // Website pages (0.10.0, DEC-20): legal and help pages are versioned; a second person publishes
  { code: 'site.pages.edit', module: 'Website pages', phase: 2, label: 'Draft website pages (legal, help, about)' },
  { code: 'site.pages.publish', module: 'Website pages', phase: 2, label: 'Publish or return website pages (not your own draft)' },
  // Members (phase 2–4)
  { code: 'members.profile.read', module: 'Members', phase: 4, label: 'View Member profiles' },
  { code: 'members.profile.update', module: 'Members', phase: 4, label: 'Edit Member profiles' },
  { code: 'members.enrolment.create', module: 'Members', phase: 4, label: 'Enrol Members' },
  { code: 'members.agreement.approve', module: 'Members', phase: 4, label: 'Approve Member agreements' },
  { code: 'members.status.suspend', module: 'Members', phase: 4, label: 'Suspend or reinstate Members' },
  { code: 'members.bank.reveal', module: 'Members', phase: 4, label: 'See full bank, PAN and Aadhaar details' },
  { code: 'members.kyc.read', module: 'Member KYC', phase: 4, label: 'View KYC status' },
  { code: 'members.kyc.update', module: 'Member KYC', phase: 4, label: 'Collect and update KYC documents' },
  { code: 'members.kyc.approve', module: 'Member KYC', phase: 4, label: 'Approve KYC' },
  { code: 'members.kyc.reveal', module: 'Member KYC', phase: 4, label: 'Open KYC documents' },
  // Customers (phase 2)
  { code: 'customers.read', module: 'Customers', phase: 2, label: 'View customers (masked)' },
  { code: 'customers.update', module: 'Customers', phase: 2, label: 'Edit customers' },
  { code: 'customers.reveal', module: 'Customers', phase: 2, label: 'See full mobile, email and ID documents' },
  { code: 'customers.export', module: 'Customers', phase: 2, label: 'Export customer lists' },
  // Tour catalogue (phase 2)
  { code: 'catalog.read', module: 'Tour catalogue', phase: 2, label: 'View tours, departures and prices' },
  { code: 'catalog.tours.update', module: 'Tour catalogue', phase: 2, label: 'Edit tours' },
  { code: 'catalog.departures.update', module: 'Tour catalogue', phase: 2, label: 'Edit departures and seats' },
  { code: 'catalog.prices.approve', module: 'Tour catalogue', phase: 2, label: 'Approve prices' },
  { code: 'catalog.publish', module: 'Tour catalogue', phase: 2, label: 'Publish tours to the website' },
  { code: 'catalog.costs.reveal', module: 'Tour catalogue', phase: 2, label: 'See supplier costs and margins' },
  // Bookings and orders (phase 2–3)
  { code: 'bookings.read', module: 'Bookings and orders', phase: 2, label: 'View bookings' },
  { code: 'bookings.create', module: 'Bookings and orders', phase: 2, label: 'Create bookings for customers' },
  { code: 'bookings.update', module: 'Bookings and orders', phase: 2, label: 'Change bookings' },
  { code: 'bookings.cancel.approve', module: 'Bookings and orders', phase: 3, label: 'Approve cancellations' },
  // Payments and refunds (phase 3)
  { code: 'payments.read', module: 'Payments and refunds', phase: 3, label: 'View payments' },
  { code: 'refunds.request', module: 'Payments and refunds', phase: 3, label: 'Request refunds' },
  { code: 'refunds.approve', module: 'Payments and refunds', phase: 3, label: 'Approve refunds' },
  { code: 'payments.record', module: 'Payments and refunds', phase: 3, label: 'Record and verify offline payments, reconcile, close disputes' },
  // Suppliers (phase 3)
  { code: 'suppliers.read', module: 'Suppliers', phase: 3, label: 'View suppliers' },
  { code: 'suppliers.update', module: 'Suppliers', phase: 3, label: 'Edit suppliers and allotments' },
  { code: 'suppliers.contracts.approve', module: 'Suppliers', phase: 3, label: 'Approve supplier contracts' },
  // Attribution (phase 4)
  { code: 'attribution.read', module: 'Attribution', phase: 4, label: 'View which Member a sale is credited to' },
  { code: 'attribution.links.manage', module: 'Attribution', phase: 4, label: 'Manage referral links and codes' },
  { code: 'attribution.override.approve', module: 'Attribution', phase: 4, label: 'Approve attribution corrections' },
  // Commission plans (phase 5)
  { code: 'plans.read', module: 'Commission plans', phase: 5, label: 'View commission plans' },
  { code: 'plans.draft', module: 'Commission plans', phase: 5, label: 'Draft and simulate plans' },
  { code: 'plans.approve', module: 'Commission plans', phase: 5, label: 'Approve and publish plans' },
  // Earnings (phase 5)
  { code: 'earnings.read', module: 'Earnings and adjustments', phase: 5, label: 'View earnings' },
  { code: 'adjustments.request', module: 'Earnings and adjustments', phase: 5, label: 'Request earning adjustments' },
  { code: 'adjustments.approve', module: 'Earnings and adjustments', phase: 5, label: 'Approve earning adjustments' },
  // Payouts (phase 6)
  { code: 'payouts.read', module: 'Payouts', phase: 6, label: 'View payout batches' },
  { code: 'payouts.batch.prepare', module: 'Payouts', phase: 6, label: 'Prepare payout batches' },
  { code: 'payouts.batch.approve', module: 'Payouts', phase: 6, label: 'Approve payout batches' },
  { code: 'payouts.batch.release', module: 'Payouts', phase: 6, label: 'Release approved batches to the bank' },
  // Finance and ledger (phase 6)
  { code: 'ledger.read', module: 'Finance and ledger', phase: 6, label: 'View the ledger' },
  { code: 'ledger.journal.prepare', module: 'Finance and ledger', phase: 6, label: 'Prepare journals' },
  { code: 'ledger.journal.post', module: 'Finance and ledger', phase: 6, label: 'Post journals' },
  { code: 'ledger.period.close', module: 'Finance and ledger', phase: 6, label: 'Close accounting periods' },
  // Freelancers (phase 6)
  { code: 'freelancers.read', module: 'Freelancers and work fees', phase: 6, label: 'View Freelancers' },
  { code: 'freelancers.manage', module: 'Freelancers and work fees', phase: 4, label: 'Onboard Freelancers, review submitted work, answer disputes' },
  { code: 'workorders.create', module: 'Freelancers and work fees', phase: 6, label: 'Create work orders' },
  { code: 'workfees.approve', module: 'Freelancers and work fees', phase: 6, label: 'Approve work fees' },
  // Support and grievances (phase 3–6)
  { code: 'cases.read', module: 'Support and grievances', phase: 3, label: 'View cases' },
  { code: 'cases.update', module: 'Support and grievances', phase: 3, label: 'Work on cases' },
  { code: 'cases.close', module: 'Support and grievances', phase: 3, label: 'Close cases' },
  { code: 'grievances.escalate', module: 'Support and grievances', phase: 4, label: 'Escalate grievances' },
  // Compliance (phase 4–6)
  { code: 'compliance.read', module: 'Compliance and holds', phase: 4, label: 'View compliance holds and flags' },
  { code: 'holds.place', module: 'Compliance and holds', phase: 4, label: 'Place holds' },
  { code: 'holds.release', module: 'Compliance and holds', phase: 4, label: 'Release holds' },
] as const;

export type PermissionCode = (typeof PERMISSION_CATALOGUE)[number]['code'];
export const PERMISSION_CODES = PERMISSION_CATALOGUE.map((p) => p.code) as PermissionCode[];
export const isPermissionCode = (c: string): c is PermissionCode => (PERMISSION_CODES as string[]).includes(c);

/**
 * Pairs one person may not hold together (separation of duties). Checked when a set is published (a set may not
 * contain a pair) and when a role or set is given (a person may not end up with both).
 */
export const CONFLICTS: readonly (readonly [PermissionCode, PermissionCode, string])[] = [
  ['payouts.batch.prepare', 'payouts.batch.approve', 'Preparing and approving payouts'],
  ['payouts.batch.approve', 'payouts.batch.release', 'Approving and releasing payouts'],
  ['plans.draft', 'plans.approve', 'Drafting and approving commission plans'],
  ['refunds.request', 'refunds.approve', 'Requesting and approving refunds'],
  ['members.kyc.update', 'members.kyc.approve', 'Collecting and approving KYC'],
  ['adjustments.request', 'adjustments.approve', 'Requesting and approving earning adjustments'],
  ['ledger.journal.prepare', 'ledger.journal.post', 'Preparing and posting journals'],
  ['members.profile.update', 'payouts.batch.release', 'Changing Member bank details and releasing payouts'],
];

/** Pairs in `held` that conflict; empty when none. */
export function conflictsIn(held: Iterable<string>): { a: string; b: string; why: string }[] {
  const set = new Set(held);
  return CONFLICTS.filter(([a, b]) => set.has(a) && set.has(b)).map(([a, b, why]) => ({ a, b, why }));
}

export const PermissionSetSchema = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  description: z.string(),
  builtIn: z.boolean(),
  roleCode: z.string().nullable(),
  /** The published permissions (empty until a first version is approved). */
  permissions: z.array(z.string()),
  /** Amount limits (paise) of the published version, by permission; permissions without a limit are absent. */
  limits: z.record(z.string(), z.number()).default({}),
  /** A version waiting for approval, or a draft, if any. */
  pending: z
    .object({
      versionId: z.string(), versionNo: z.number(), status: z.enum(['draft', 'submitted']), permissions: z.array(z.string()),
      limits: z.record(z.string(), z.number()).default({}), submittedBy: z.string().nullable(), note: z.string().nullable(),
    })
    .nullable(),
  publishedVersion: z.number().nullable(),
});
export type PermissionSet = z.infer<typeof PermissionSetSchema>;

export const DraftSetSchema = z.object({
  name: z.string().trim().min(3).max(80),
  description: z.string().trim().max(300).default(''),
  permissions: z.array(z.string().refine(isPermissionCode, 'Unknown permission')).min(1),
  note: z.string().trim().min(3).max(500),
  /** Optional amount limits in paise for money permissions (MONEY_PERMISSIONS), e.g. { "refunds.approve": 2500000 }. */
  limits: z.record(z.string(), z.number().int().positive().max(1e15)).default({}),
});
export const ReviseSetSchema = DraftSetSchema.pick({ permissions: true, note: true, limits: true });
export const DecideSchema = z.object({ approve: z.boolean(), note: z.string().trim().min(3).max(500) });

export const AssignmentSchema = z.object({
  id: z.string(),
  userId: z.string(),
  userLabel: z.string(),
  setId: z.string(),
  setName: z.string(),
  scope: z.enum(['all', 'region', 'branch', 'own']),
  scopeRef: z.string().nullable().default(null),
  mode: z.enum(['always', 'eligible']).default('always'),
  validFrom: z.string(),
  validTo: z.string().nullable(),
  status: z.enum(['pending', 'active', 'rejected', 'revoked', 'expired']),
  reason: z.string(),
  requestedBy: z.string().nullable(),
  decidedBy: z.string().nullable(),
});
export type Assignment = z.infer<typeof AssignmentSchema>;

export const RequestAssignmentSchema = z.object({
  /** Member ID, mobile number, email or user ID of the person who gets the set. */
  login: z.string().trim().min(1).max(254),
  setId: z.string().uuid(),
  /** Last day of access (Asia/Kolkata), or empty for no end date. */
  validTo: z.preprocess((v) => (v === '' ? undefined : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  reason: z.string().trim().min(3).max(500),
  /** Which records it covers. Only levels switched on in the scope_levels setting are accepted. */
  scope: z.enum(['all', 'region', 'branch', 'own']).default('all'),
  /** Region or branch name, for those scopes. */
  scopeRef: z.preprocess((v) => (v === '' ? undefined : v), z.string().trim().min(1).max(80).optional()),
  /** eligible: the set works only while the person has activated it (two-step code + reason). */
  mode: z.enum(['always', 'eligible']).default('always'),
});

export const EffectiveAccessSchema = z.object({
  userId: z.string(),
  permissions: z.array(
    z.object({
      code: z.string(),
      sources: z.array(z.string()),
      /** Scopes it covers: "all", "own", "region:South", "branch:Mysuru". */
      scopes: z.array(z.string()).default(['all']),
      /** Usable now; otherwise why not. */
      usable: z.boolean().default(true),
      why: z.enum(['two_step', 'activation']).nullable().default(null),
    }),
  ),
  activeUntil: z.string().nullable().default(null),
});
export type EffectiveAccess = z.infer<typeof EffectiveAccessSchema>;

/* ---------- Permission options (0.6.0, DEC-16): each built, each a setting; defaults in migration 0006 ---------- */

/** Permissions that move money and can carry an amount limit in a set. */
export const MONEY_PERMISSIONS: readonly PermissionCode[] = [
  'refunds.request', 'refunds.approve', 'payouts.batch.prepare', 'payouts.batch.approve', 'payouts.batch.release',
  'adjustments.request', 'adjustments.approve', 'ledger.journal.prepare', 'ledger.journal.post', 'workfees.approve',
];
export const SCOPE_LEVELS = ['all', 'region', 'branch', 'own'] as const;

const codeList = z.array(z.string().refine(isPermissionCode, 'Unknown permission'));
/** Each setting with its allowed values. */
export const ACCESS_SETTING_SCHEMAS = {
  scope_levels: z.array(z.enum(SCOPE_LEVELS)).min(1).refine((l) => l.includes('all'), 'Keep "all" switched on.'),
  owner_approval_above_paise: z.number().int().positive().max(1e15),
  owner_approval_permissions: codeList,
  eligible_permissions: codeList,
  activation_max_hours: z.number().int().min(1).max(24),
  two_step_required: codeList,
} as const;
export type AccessSettingKey = keyof typeof ACCESS_SETTING_SCHEMAS;
export const ACCESS_SETTING_KEYS = Object.keys(ACCESS_SETTING_SCHEMAS) as AccessSettingKey[];
export interface AccessSettings {
  scope_levels: (typeof SCOPE_LEVELS)[number][];
  owner_approval_above_paise: number;
  owner_approval_permissions: string[];
  eligible_permissions: string[];
  activation_max_hours: number;
  two_step_required: string[];
}
export const ACCESS_SETTING_LABELS: Record<AccessSettingKey, string> = {
  scope_levels: 'Scope levels that can be given',
  owner_approval_above_paise: 'Above this amount the Owner must approve',
  owner_approval_permissions: 'Approvals the Owner amount applies to',
  eligible_permissions: 'Permissions that work only while activated',
  activation_max_hours: 'Longest activation (hours)',
  two_step_required: 'Permissions that need two-step sign-in',
};
export const UpdateSettingSchema = z.object({ key: z.enum(ACCESS_SETTING_KEYS as [AccessSettingKey, ...AccessSettingKey[]]), value: z.unknown(), reason: z.string().trim().min(3).max(500) });
export const ActivateSchema = z.object({ hours: z.number().int().min(1).max(24), reason: z.string().trim().min(3).max(500), code: z.string().trim().min(6).max(40) });

/* ---------- Tour catalogue and booking (0.7.0, Phase 2, DEC-17). Money in paise, dates YYYY-MM-DD. ---------- */

const paise = z.number().int().min(0).max(1e12);
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
export const TOUR_CATEGORIES = ['domestic', 'international'] as const;

export const ItineraryDaySchema = z.object({ day: z.number().int().min(1).max(61), title: z.string().trim().min(1).max(120), details: z.string().trim().max(2000).default('') });
export const AddonSchema = z.object({
  code: z.string().trim().regex(/^[a-z0-9-]{2,40}$/, 'Lower-case letters, digits and dashes'),
  name: z.string().trim().min(2).max(80),
  price: paise,
  per: z.enum(['person', 'booking']),
});
export const CancellationTierSchema = z.object({ daysBefore: z.number().int().min(0).max(365), refundPercent: z.number().int().min(0).max(100) });

/** A photo shown by a version, in order (the first is the cover), with alt text for screen readers (0.9.0). */
export const TourImageSchema = z.object({ id: z.string().uuid(), alt: z.string().trim().min(3, 'Describe each photo in a few words (alt text).').max(200) });
export type TourImage = z.infer<typeof TourImageSchema>;
/** Where the browser loads a stored photo. */
export const mediaUrl = (id: string) => `/api/media/${id}`;
/** A photo in a tour's library (uploaded, not necessarily shown). */
export const MediaAssetSchema = z.object({ id: z.string(), url: z.string(), contentType: z.string(), bytes: z.number(), originalName: z.string(), createdAt: z.string() });
export type MediaAsset = z.infer<typeof MediaAssetSchema>;
export const MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

/** What staff edit in a draft version of a tour. */
/**
 * How a tour is sold (0.11.0, DEC-21; owner: keep agent and marketplace both open). Set on each tour version, with
 * the Website setting default_selling_model for new tours. It decides the seller named to the customer; tax treatment,
 * contracts and payouts follow it in the operator work (each needs counsel and finance sign-off before go-live).
 */
export const SELLING_MODELS = ['principal', 'agent', 'marketplace'] as const;
export type SellingModel = (typeof SELLING_MODELS)[number];
/**
 * Models staff may save now. Marketplace is read everywhere from 0.11.0 but saved only from the next release, so the
 * release before (0.10.x, which knows principal and agent only) can still read every tour if the owner rolls back
 * (AGENTS.md: expand, deploy, then use). The next release adds 'marketplace' here.
 */
export const WRITABLE_SELLING_MODELS = ['principal', 'agent'] as const satisfies readonly SellingModel[];
export const SELLING_MODEL_LABELS: Record<SellingModel, string> = {
  principal: 'Principal: we sell our own package and answer for it as the seller',
  agent: 'Agent: we sell on behalf of the named operator, who supplies the trip',
  marketplace: 'Marketplace: the operator sells through our site; we run the platform, payment and complaints',
};

/**
 * What a traveller checks before paying (0.17.0, DEC-27): where the trip starts and ends, group size, guide, meals,
 * fitness, best season, where they stay, travel documents and questions about this tour. All optional: a section
 * shows on the tour page only when filled in.
 */
export const FITNESS_LEVELS = ['', 'easy', 'moderate', 'challenging'] as const;
export const FITNESS_WORDS: Record<(typeof FITNESS_LEVELS)[number], string> = {
  '': '',
  easy: 'Easy: gentle walking, suits most ages',
  moderate: 'Moderate: some long days and walks on uneven ground',
  challenging: 'Challenging: high altitude or long treks; good fitness needed',
};
export const TourStaySchema = z.object({ nights: z.number().int().min(1).max(60), place: z.string().trim().min(1).max(120), hotel: z.string().trim().max(160).default('') });
export const TourFaqSchema = z.object({ q: z.string().trim().min(3).max(200), a: z.string().trim().min(1).max(1500) });
export const TourDetailsSchema = z.object({
  startPoint: z.string().trim().max(160).default(''),
  endPoint: z.string().trim().max(160).default(''),
  groupSize: z.string().trim().max(80).default(''),
  guide: z.string().trim().max(160).default(''),
  meals: z.string().trim().max(300).default(''),
  fitness: z.enum(FITNESS_LEVELS).default(''),
  bestSeason: z.string().trim().max(160).default(''),
  stays: z.array(TourStaySchema).max(30).default([]),
  documents: z.string().trim().max(2000).default(''),
  faqs: z.array(TourFaqSchema).max(20).default([]),
});
export type TourDetails = z.infer<typeof TourDetailsSchema>;
export const EMPTY_TOUR_DETAILS: TourDetails = { startPoint: '', endPoint: '', groupSize: '', guide: '', meals: '', fitness: '', bestSeason: '', stays: [], documents: '', faqs: [] };

export const TourDraftSchema = z
  .object({
    title: z.string().trim().min(3).max(120),
    summary: z.string().trim().max(2000).default(''),
    category: z.enum(TOUR_CATEGORIES),
    destination: z.string().trim().min(2).max(120),
    nights: z.number().int().min(0).max(60),
    itinerary: z.array(ItineraryDaySchema).max(61).default([]),
    inclusions: z.array(z.string().trim().min(1).max(200)).max(50).default([]),
    exclusions: z.array(z.string().trim().min(1).max(200)).max(50).default([]),
    supplierName: z.string().trim().max(120).default(''),
    contractingModel: z.enum(WRITABLE_SELLING_MODELS).default('principal'),
    priceSingle: paise.positive().nullable().default(null),
    priceDouble: paise.positive().nullable().default(null),
    priceTriple: paise.positive().nullable().default(null),
    priceChildBed: paise.nullable().default(null),
    priceChildNoBed: paise.nullable().default(null),
    priceInfant: paise.nullable().default(null),
    childMaxAge: z.number().int().min(2).max(17).default(11),
    infantMaxAge: z.number().int().min(0).max(4).default(1),
    addons: z.array(AddonSchema).max(30).default([]),
    cancellation: z.array(CancellationTierSchema).max(10).default([]),
    policyText: z.string().trim().max(4000).default(''),
    images: z.array(TourImageSchema).max(20).default([]),
    /** Holiday styles this tour belongs to (0.11.0), picked from the Website setting holiday_styles; used for browsing. */
    styles: z.array(z.string().trim().min(2).max(40)).max(12).default([]),
    /** Trip facts, stays, documents and questions (0.17.0). */
    details: TourDetailsSchema.default(EMPTY_TOUR_DETAILS),
  })
  .refine((t) => new Set(t.images.map((i) => i.id)).size === t.images.length, 'Each photo can be shown once.')
  .refine((t) => t.priceSingle !== null || t.priceDouble !== null || t.priceTriple !== null, 'Give at least one adult price (single, double or triple room).')
  .refine((t) => new Set(t.addons.map((a) => a.code)).size === t.addons.length, 'Add-on codes must be different.');
export type TourDraft = z.infer<typeof TourDraftSchema>;

export const NewTourSchema = z.object({ code: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/, 'Web address: lower-case letters, digits and dashes'), draft: TourDraftSchema });

export const TourVersionSchema = z.object({
  id: z.string(),
  versionNo: z.number(),
  status: z.enum(['draft', 'submitted', 'published', 'superseded', 'rejected']),
  title: z.string(),
  summary: z.string(),
  category: z.enum(TOUR_CATEGORIES),
  destination: z.string(),
  nights: z.number(),
  itinerary: z.array(ItineraryDaySchema),
  inclusions: z.array(z.string()),
  exclusions: z.array(z.string()),
  supplierName: z.string(),
  contractingModel: z.enum(SELLING_MODELS),
  priceSingle: z.number().nullable(),
  priceDouble: z.number().nullable(),
  priceTriple: z.number().nullable(),
  priceChildBed: z.number().nullable(),
  priceChildNoBed: z.number().nullable(),
  priceInfant: z.number().nullable(),
  childMaxAge: z.number(),
  infantMaxAge: z.number(),
  addons: z.array(AddonSchema),
  cancellation: z.array(CancellationTierSchema),
  policyText: z.string(),
  note: z.string().nullable(),
  submittedBy: z.string().nullable(),
  decidedBy: z.string().nullable(),
  /** The reviewer's note when a version was published or sent back (0.8.0). */
  decisionNote: z.string().nullable().default(null),
  /** Photos in order; the first is the cover (0.9.0). */
  images: z.array(TourImageSchema).default([]),
  /** Holiday styles (0.11.0). */
  styles: z.array(z.string()).default([]),
  /** Trip facts (0.17.0). */
  details: TourDetailsSchema.default(EMPTY_TOUR_DETAILS),
});
export type TourVersion = z.infer<typeof TourVersionSchema>;

export const DepartureSchema = z.object({
  id: z.string(),
  packageId: z.string(),
  startDate: z.string(),
  endDate: z.string(),
  seatsTotal: z.number(),
  roomsTotal: z.number(),
  seatsLeft: z.number(),
  roomsLeft: z.number(),
  seatsHeld: z.number(),
  seatsBooked: z.number(),
  supplement: z.number(),
  allotment: z.enum(['confirmed', 'on_request']),
  status: z.enum(['open', 'closed', 'cancelled']),
  /** open and bookable now; sold_out; closed (by staff, cancelled, or within the booking cut-off). */
  availability: z.enum(['available', 'sold_out', 'closed']),
});
export type Departure = z.infer<typeof DepartureSchema>;

/** Staff view of a tour: its published version, an open draft if any, its departures. */
export const TourAdminSchema = z.object({
  id: z.string(),
  code: z.string(),
  published: TourVersionSchema.nullable(),
  open: TourVersionSchema.nullable(),
  /** The newest version sent back by a reviewer, when no draft or submitted version is open after it (0.8.0). */
  returned: TourVersionSchema.nullable().default(null),
  departures: z.array(DepartureSchema),
});
export type TourAdmin = z.infer<typeof TourAdminSchema>;

/** Public view: the published version and bookable departures only. */
export const TourPublicSchema = z.object({
  code: z.string(),
  version: TourVersionSchema.omit({ note: true, submittedBy: true, decidedBy: true, decisionNote: true, supplierName: true, contractingModel: true }),
  /** The operator who runs the trip (0.11.0, DEC-21): the supplier name, shown while the Website setting show_operator is on; null when off or not given. */
  operator: z.string().nullable().default(null),
  /** How this tour is sold (0.11.0): decides the seller wording on the tour page. */
  sellingModel: z.enum(SELLING_MODELS).default('principal'),
  fromPrice: z.number(),
  departures: z.array(DepartureSchema),
});
export type TourPublic = z.infer<typeof TourPublicSchema>;

export const NewDepartureSchema = z
  .object({ startDate: dateStr, endDate: dateStr, seatsTotal: z.number().int().min(1).max(5000), roomsTotal: z.number().int().min(0).max(2500), supplement: z.number().int().min(-1e9).max(1e9).default(0), allotment: z.enum(['confirmed', 'on_request']).default('confirmed'), allowDuplicate: z.boolean().default(false) })
  .refine((d) => d.endDate >= d.startDate, 'The end date is before the start date.');
export const UpdateDepartureSchema = z.object({ seatsTotal: z.number().int().min(0).max(5000).optional(), roomsTotal: z.number().int().min(0).max(2500).optional(), status: z.enum(['open', 'closed', 'cancelled']).optional(), reason: z.string().trim().min(3).max(500) });

export const QuoteRequestSchema = z.object({
  departureId: z.string().uuid(),
  adults: z.number().int().min(1).max(100),
  childrenBed: z.number().int().min(0).max(100).default(0),
  childrenNoBed: z.number().int().min(0).max(100).default(0),
  infants: z.number().int().min(0).max(100).default(0),
  /** Rooms by occupancy: adults fill them (single = 1, double = 2, triple = 3 adults). */
  rooms: z.object({ single: z.number().int().min(0).max(100).default(0), double: z.number().int().min(0).max(100).default(0), triple: z.number().int().min(0).max(100).default(0) }),
  addons: z.array(z.string()).max(30).default([]),
});
export type QuoteRequest = z.infer<typeof QuoteRequestSchema>;

export const QuoteLineSchema = z.object({ label: z.string(), quantity: z.number(), unit: z.number(), amount: z.number() });
export const QuoteSchema = z.object({
  id: z.string(),
  departureId: z.string(),
  tourCode: z.string(),
  tourTitle: z.string(),
  versionNo: z.number(),
  startDate: z.string(),
  endDate: z.string(),
  lines: z.array(QuoteLineSchema),
  total: z.number(),
  seats: z.number(),
  rooms: z.number(),
  expiresAt: z.string(),
  cancellation: z.array(CancellationTierSchema),
  policyText: z.string(),
});
export type Quote = z.infer<typeof QuoteSchema>;

export const BOOKING_STATUSES = ['held', 'hold_expired', 'pending_confirmation', 'confirmed', 'waitlisted', 'cancelled', 'rejected'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];
/** Short words for staff lists and filters (0.9.0). */
export const BOOKING_STATUS_SHORT: Record<BookingStatus, string> = {
  held: 'Held',
  hold_expired: 'Hold ended',
  pending_confirmation: 'To confirm',
  confirmed: 'Confirmed',
  waitlisted: 'Waitlisted',
  cancelled: 'Cancelled',
  rejected: 'Not available',
};
export const BOOKING_STATUS_WORDS: Record<BookingStatus, string> = {
  held: 'Your seats are held while you add the travellers',
  hold_expired: 'The hold ended and the seats were released',
  pending_confirmation: 'Request received: we are confirming your rooms and seats',
  confirmed: 'Confirmed',
  waitlisted: 'On the waitlist',
  cancelled: 'Cancelled',
  rejected: 'We could not confirm this booking',
};

export const TravellerSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  kind: z.enum(['adult', 'child_bed', 'child_no_bed', 'infant']),
  age: z.number().int().min(0).max(120).nullable().default(null),
  /** International journeys (0.17.0): nationality and date of birth as on the passport. Passport numbers are asked
   * for by the team after confirmation, not stored by the website. */
  nationality: z.string().trim().max(60).nullable().default(null),
  dateOfBirth: dateStr.nullable().default(null),
});
export const CheckoutSchema = z.object({
  contactName: z.string().trim().min(2).max(120),
  contactEmail: z.string().trim().toLowerCase().email().max(254).optional().or(z.literal('').transform(() => undefined)),
  contactMobile: z.string().trim().max(22).optional().or(z.literal('').transform(() => undefined)),
  travellers: z.array(TravellerSchema).min(1).max(100),
  /** International journeys: every traveller holds a passport valid six months beyond the return date (0.17.0). */
  passportsValid: z.boolean().default(false),
  /** For a GST invoice in a business name (optional, 0.17.0). */
  gstin: z.string().trim().toUpperCase().regex(/^$|^[0-9]{2}[A-Z0-9]{13}$/, 'A GSTIN has 15 letters and digits.').default(''),
  /** 0.24.0 (DEC-34): the Member who helped, as a Member ID (M000123) or share code; optional, never changes the price. */
  memberCode: z.string().trim().max(20).default(''),
});
export const HoldSchema = z.object({ quoteId: z.string().uuid() });

/** One customer message in the outbox (0.9.0). sandboxed = written but not sent (EMAIL_PROVIDER=sandbox). */
export const NOTICE_STATUSES = ['pending', 'sent', 'sandboxed', 'failed'] as const;
export const NoticeSchema = z.object({
  id: z.string(),
  channel: z.enum(['email', 'sms']),
  template: z.string(),
  recipient: z.string(),
  subject: z.string(),
  bodyText: z.string(),
  status: z.enum(NOTICE_STATUSES),
  attempts: z.number(),
  lastError: z.string().nullable(),
  createdAt: z.string(),
  sentAt: z.string().nullable(),
});
export type Notice = z.infer<typeof NoticeSchema>;
export const NOTICE_STATUS_WORDS: Record<Notice['status'], string> = {
  pending: 'Waiting to send',
  sent: 'Sent',
  sandboxed: 'Not sent (sandbox: email sending is off on this server)',
  failed: 'Failed',
};

/* ---------- Phase 3: payment, fulfillment and aftercare (0.23.0, DEC-33) ---------- */

export const FULFILLMENT_STATES = ['not_started', 'completed', 'partially_performed', 'no_show'] as const;
export const FULFILLMENT_WORDS: Record<(typeof FULFILLMENT_STATES)[number], string> = {
  not_started: 'Not travelled yet', completed: 'Travelled: completed', partially_performed: 'Partly delivered', no_show: 'Did not travel (no-show)',
};
export const TRAVELLER_STATES = ['active', 'cancelled', 'substituted', 'no_show'] as const;
export const PAYMENT_STATUSES = ['created', 'captured', 'failed', 'expired', 'unverified', 'rejected'] as const;
export const PAYMENT_STATUS_WORDS: Record<(typeof PAYMENT_STATUSES)[number], string> = {
  created: 'Started, not paid yet', captured: 'Paid', failed: 'Failed', expired: 'Not completed in time', unverified: 'Recorded, waiting for a second person to verify', rejected: 'Not verified',
};
export const PAYMENT_METHODS = ['online', 'bank_transfer', 'upi', 'cash', 'cheque'] as const;
export const REFUND_STATUSES = ['requested', 'approved', 'rejected', 'processing', 'succeeded', 'failed'] as const;
export const REFUND_STATUS_WORDS: Record<(typeof REFUND_STATUSES)[number], string> = {
  requested: 'Waiting for approval', approved: 'Approved, being sent', rejected: 'Not approved', processing: 'Sent to the payment company', succeeded: 'Refunded', failed: 'Failed: the team is looking into it',
};
export const REFUND_KINDS = ['cancellation', 'partial_cancellation', 'not_available', 'late_capture', 'overpayment', 'amendment', 'goodwill'] as const;
export const CANCELLATION_CAUSES = ['customer', 'operator', 'supplier', 'force_majeure'] as const;
export const DOCUMENT_KINDS = ['receipt', 'invoice', 'voucher', 'credit_note'] as const;
export const DOCUMENT_WORDS: Record<(typeof DOCUMENT_KINDS)[number], string> = { receipt: 'Payment receipt', invoice: 'Invoice', voucher: 'Travel voucher and itinerary', credit_note: 'Credit note' };
export const SUPPLIER_KINDS = ['hotel', 'transport', 'dmc', 'activity', 'guide', 'airline', 'other'] as const;

export const BookingMoneySchema = z.object({
  /** Price agreed plus every amendment (add-ons, cancellations), in paise. */
  value: z.number(),
  paid: z.number(),
  refunded: z.number(),
  /** Lost chargebacks: money the provider took back. */
  disputed: z.number(),
  /** value − (paid − refunded − disputed); never below 0 here (credit shows separately). */
  due: z.number(),
  credit: z.number(),
  depositAmount: z.number(),
  balanceDueDate: z.string().nullable(),
  /** What the Customer may pay now, with server-computed amounts; empty when nothing is due or paying is closed. */
  options: z.array(z.object({ option: z.enum(['deposit', 'full', 'balance']), amount: z.number(), label: z.string() })),
  /** Why paying online is not offered now, in plain words (or null). */
  closedReason: z.string().nullable(),
  sandbox: z.boolean(),
});
export type BookingMoney = z.infer<typeof BookingMoneySchema>;

export const PaymentSchema = z.object({
  id: z.string(), purpose: z.enum(['deposit', 'full', 'balance']), method: z.enum(PAYMENT_METHODS), amount: z.number(), capturedAmount: z.number().nullable(),
  status: z.enum(PAYMENT_STATUSES), provider: z.string(), providerPaymentId: z.string().nullable(), evidenceRef: z.string().nullable(), review: z.string().nullable(),
  reviewed: z.boolean(), createdAt: z.string(), capturedAt: z.string().nullable(), createdBy: z.string().nullable(),
});
export type Payment = z.infer<typeof PaymentSchema>;
export const RefundSchema = z.object({
  id: z.string(), paymentId: z.string(), kind: z.enum(REFUND_KINDS), amount: z.number(), reason: z.string(), status: z.enum(REFUND_STATUSES),
  calc: z.record(z.string(), z.unknown()), requestedBy: z.string().nullable(), approvedBy: z.string().nullable(), provider: z.string(),
  providerRefundId: z.string().nullable(), offlineRef: z.string().nullable(), lastError: z.string().nullable(), createdAt: z.string(), completedAt: z.string().nullable(),
});
export type Refund = z.infer<typeof RefundSchema>;
export const DocumentSummarySchema = z.object({ id: z.string(), kind: z.enum(DOCUMENT_KINDS), number: z.string(), amount: z.number(), status: z.enum(['issued', 'superseded']), issuedAt: z.string() });
export type DocumentSummary = z.infer<typeof DocumentSummarySchema>;
export const BookingDocumentSchema = DocumentSummarySchema.extend({ reference: z.string(), content: z.record(z.string(), z.unknown()) });
export type BookingDocument = z.infer<typeof BookingDocumentSchema>;
export const CancellationCalcSchema = z.object({
  rule: z.string(), daysBefore: z.number(), refundPercent: z.number(), base: z.number(), charge: z.number(), chargeCapped: z.boolean(),
  paidAvailable: z.number(), refund: z.number(), valueReduction: z.number(),
});
export type CancellationCalc = z.infer<typeof CancellationCalcSchema>;
export const CancellationSchema = z.object({
  id: z.string(), scope: z.enum(['full', 'travellers']), positions: z.array(z.number()), cause: z.enum(CANCELLATION_CAUSES), reason: z.string(),
  status: z.enum(['requested', 'approved', 'rejected', 'withdrawn']), requestedVia: z.enum(['customer', 'staff']), requestedBy: z.string().nullable(),
  calc: CancellationCalcSchema, refundEstimate: z.number(), overrideRefund: z.number().nullable(), overrideReason: z.string().nullable(),
  decisionNote: z.string().nullable(), createdAt: z.string(), decidedAt: z.string().nullable(),
});
export type Cancellation = z.infer<typeof CancellationSchema>;
export const AmendmentSchema = z.object({ kind: z.string(), details: z.record(z.string(), z.unknown()), priceDelta: z.number(), reason: z.string(), at: z.string() });
export const BookingSupplierSchema = z.object({ id: z.string(), supplierId: z.string(), supplierName: z.string(), service: z.string(), status: z.enum(['requested', 'confirmed', 'declined', 'cancelled']), confirmationRef: z.string(), note: z.string(), updatedAt: z.string() });

/* Request bodies */
const reasonText = z.string().trim().min(3).max(500);
const guestProof = { token: z.string().max(200).optional(), email: z.string().trim().toLowerCase().email().max(254).optional() };
export const StartPaymentSchema = z.object({ option: z.enum(['deposit', 'full', 'balance']), ...guestProof });
export const GuestProofSchema = z.object(guestProof);
export const SandboxPaySchema = z.object({ outcome: z.enum(['success', 'failure', 'abandon']) });
export const ManualPaymentSchema = z.object({
  amount: z.number().int().min(100).max(1_000_000_000), method: z.enum(['bank_transfer', 'upi', 'cash', 'cheque']),
  evidenceRef: z.string().trim().min(3).max(120).regex(/^[^\d]*(\d[^\d]*){0,12}$/, 'Give the transaction reference, not an account or card number.'),
  note: z.string().trim().max(500).default(''),
});
export const VerifyPaymentSchema = z.object({ approve: z.boolean(), note: reasonText });
export const ReviewPaymentSchema = z.object({ note: reasonText });
export const CustomerCancelSchema = z.object({
  scope: z.enum(['full', 'travellers']).default('full'), positions: z.array(z.number().int().min(1).max(200)).max(100).default([]),
  reason: z.string().trim().min(3).max(500), ...guestProof,
});
export const StaffCancelSchema = z.object({
  scope: z.enum(['full', 'travellers']), positions: z.array(z.number().int().min(1).max(200)).max(100).default([]), roomsReleased: z.number().int().min(0).max(100).default(0),
  shareValue: z.number().int().min(0).max(1_000_000_000).optional(), cause: z.enum(CANCELLATION_CAUSES), reason: reasonText,
  overrideRefund: z.number().int().min(0).max(1_000_000_000).optional(), overrideReason: z.string().trim().min(3).max(500).optional(),
});
export const CancellationDecisionSchema = z.object({ approve: z.boolean(), note: reasonText });
export const RefundRequestSchema = z.object({ paymentId: z.string().uuid(), amount: z.number().int().min(100).max(1_000_000_000), kind: z.enum(['goodwill', 'amendment', 'overpayment']), reason: reasonText });
export const RefundDecisionSchema = z.object({ approve: z.boolean(), note: reasonText });
export const OfflineRefundSchema = z.object({ reference: z.string().trim().min(3).max(120) });
export const SubstitutionSchema = z.object({ position: z.number().int().min(1).max(200), traveller: TravellerSchema, reason: reasonText });
export const AddonChangeSchema = z.object({ code: z.string().trim().min(1).max(40), action: z.enum(['add', 'remove']), reason: reasonText });
export const ItineraryChangeSchema = z.object({ change: z.string().trim().min(3).max(2000), priceDelta: z.number().int().min(-1_000_000_000).max(1_000_000_000).default(0), reason: reasonText });
export const FulfillmentSchema = z.object({
  outcome: z.enum(['completed', 'partially_performed', 'no_show']), evidence: z.string().trim().min(3).max(1000),
  noShowPositions: z.array(z.number().int().min(1).max(200)).max(100).default([]),
});
export const DisputeCloseSchema = z.object({ outcome: z.enum(['won', 'lost']), note: reasonText });
export const ReconcileSchema = z.object({ from: dateStr, to: dateStr });
export const SupplierInputSchema = z.object({
  name: z.string().trim().min(2).max(160), kind: z.enum(SUPPLIER_KINDS), contactName: z.string().trim().max(120).default(''),
  email: z.string().trim().toLowerCase().max(254).default(''), phone: z.string().trim().max(30).default(''), gstin: z.string().trim().toUpperCase().max(15).default(''),
  address: z.string().trim().max(500).default(''), notes: z.string().trim().max(2000).default(''), status: z.enum(['active', 'inactive']).default('active'),
});
export const BookingSupplierInputSchema = z.object({
  supplierId: z.string().uuid(), service: z.string().trim().min(2).max(160), status: z.enum(['requested', 'confirmed', 'declined', 'cancelled']).default('requested'),
  confirmationRef: z.string().trim().max(120).default(''), note: z.string().trim().max(500).default(''),
});
export const RecoveryInputSchema = z.object({
  supplierId: z.string().uuid(), cancellationId: z.string().uuid().optional(), expected: z.number().int().min(0).max(1_000_000_000),
  recovered: z.number().int().min(0).max(1_000_000_000).default(0), status: z.enum(['open', 'recovered', 'written_off']).default('open'), note: z.string().trim().max(500).default(''),
});
export const PhoneBookingSchema = z.object({
  quote: z.lazy(() => QuoteRequestSchema),
  checkout: z.lazy(() => CheckoutSchema),
  note: reasonText,
});

export const BookingSchema = z.object({
  id: z.string(),
  reference: z.string(),
  status: z.enum(BOOKING_STATUSES),
  tourCode: z.string(),
  tourTitle: z.string(),
  versionNo: z.number(),
  startDate: z.string(),
  endDate: z.string(),
  seats: z.number(),
  rooms: z.number(),
  /** The traveller mix from the quote; checkout names exactly these travellers. */
  party: z.object({ adults: z.number(), childrenBed: z.number(), childrenNoBed: z.number(), infants: z.number() }),
  lines: z.array(QuoteLineSchema),
  total: z.number(),
  policy: z.object({ cancellation: z.array(CancellationTierSchema), policyText: z.string() }),
  holdExpiresAt: z.string().nullable(),
  contactName: z.string().nullable(),
  contactEmail: z.string().nullable(),
  contactMobile: z.string().nullable(),
  travellers: z.array(TravellerSchema),
  /** Domestic or international journey (0.17.0): international bookings ask for passport details. */
  category: z.enum(TOUR_CATEGORIES).default('domestic'),
  gstin: z.string().default(''),
  operatorNote: z.string().nullable(),
  allotment: z.enum(['confirmed', 'on_request']),
  createdAt: z.string(),
  events: z.array(z.object({ from: z.string().nullable(), to: z.string(), reason: z.string().nullable(), at: z.string() })),
  /** Messages to the customer about this booking. Filled for staff only (0.9.0); empty on customer views. */
  notices: z.array(NoticeSchema).default([]),
  /* Phase 3 (0.23.0, DEC-33): money, documents, changes and delivery. Supplier records are filled for staff only. */
  fulfillment: z.enum(FULFILLMENT_STATES).default('not_started'),
  channel: z.enum(['online', 'phone']).default('online'),
  travellerStatus: z.array(z.enum(TRAVELLER_STATES)).default([]),
  money: BookingMoneySchema.nullable().default(null),
  payments: z.array(PaymentSchema).default([]),
  refunds: z.array(RefundSchema).default([]),
  documents: z.array(DocumentSummarySchema).default([]),
  cancellation: CancellationSchema.nullable().default(null),
  amendments: z.array(AmendmentSchema).default([]),
  suppliers: z.array(BookingSupplierSchema).default([]),
});
export type Booking = z.infer<typeof BookingSchema>;


export const BookingDecisionSchema = z.object({ action: z.enum(['confirm', 'reject', 'cancel']), reason: z.string().trim().min(3).max(500) });
export const WaitlistSchema = z.object({
  departureId: z.string().uuid(),
  seats: z.number().int().min(1).max(100),
  contactName: z.string().trim().min(2).max(120),
  contactEmail: z.string().trim().toLowerCase().email().max(254).optional().or(z.literal('').transform(() => undefined)),
  contactMobile: z.string().trim().max(22).optional().or(z.literal('').transform(() => undefined)),
});

/** Booking options (DEC-17), each a setting. */
export const BOOKING_SETTING_SCHEMAS = {
  quote_minutes: z.number().int().min(5).max(1440),
  hold_minutes: z.number().int().min(5).max(1440),
  booking_cutoff_days: z.number().int().min(0).max(90),
  max_travellers: z.number().int().min(1).max(100),
  guest_checkout: z.boolean(),
  waitlist_enabled: z.boolean(),
  infant_takes_seat: z.boolean(),
  customer_emails: z.boolean(),
  // Phase 3 (0.23.0, DEC-33)
  online_payments: z.boolean(),
  pay_before_confirmation: z.boolean(),
  deposit_percent: z.number().int().min(0).max(100),
  balance_due_days: z.number().int().min(0).max(180),
  payment_minutes: z.number().int().min(5).max(1440),
  voucher_needs_full_payment: z.boolean(),
  cancellation_charge_capped: z.boolean(),
  waitlist_auto_offer: z.boolean(),
  waitlist_offer_hours: z.number().int().min(1).max(168),
  customer_sms: z.boolean(),
  stale_confirmation_hours: z.number().int().min(1).max(720),
  balance_reminder_days: z.number().int().min(0).max(60),
} as const;
export type BookingSettingKey = keyof typeof BOOKING_SETTING_SCHEMAS;
export const BOOKING_SETTING_KEYS = Object.keys(BOOKING_SETTING_SCHEMAS) as BookingSettingKey[];
export type BookingSettings = { [K in BookingSettingKey]: z.infer<(typeof BOOKING_SETTING_SCHEMAS)[K]> };
export const BOOKING_SETTING_LABELS: Record<BookingSettingKey, string> = {
  quote_minutes: 'A quote is valid for (minutes)',
  hold_minutes: 'Seats are held for (minutes)',
  booking_cutoff_days: 'Bookings close this many days before departure',
  max_travellers: 'Most travellers in one booking',
  guest_checkout: 'Book without an account',
  waitlist_enabled: 'Waitlist when sold out',
  infant_takes_seat: 'Infants take a seat',
  customer_emails: 'Email the customer about their booking',
  online_payments: 'Customers can pay online',
  pay_before_confirmation: 'Customers can pay before the desk confirms',
  deposit_percent: 'Deposit to secure a booking (% of the price; 0 = pay in full)',
  balance_due_days: 'Balance due this many days before departure',
  payment_minutes: 'An online payment page stays open for (minutes)',
  voucher_needs_full_payment: 'Vouchers only once fully paid',
  cancellation_charge_capped: 'Cancellation charge never more than what was paid',
  waitlist_auto_offer: 'Offer freed seats to the waitlist automatically',
  waitlist_offer_hours: 'A waitlist offer is kept for (hours)',
  customer_sms: 'Text the customer about their booking (SMS)',
  stale_confirmation_hours: 'Flag bookings waiting for confirmation longer than (hours)',
  balance_reminder_days: 'Remind about the balance this many days before it is due',
};
export const UpdateBookingSettingSchema = z.object({ key: z.enum(BOOKING_SETTING_KEYS as [BookingSettingKey, ...BookingSettingKey[]]), value: z.unknown(), reason: z.string().trim().min(3).max(500) });
/** ₹ text for paise, e.g. 2500000 → "₹25,000". */
export const rupees = (p: number): string => `${p < 0 ? '-' : ''}₹${(Math.abs(p) / 100).toLocaleString('en-IN', { minimumFractionDigits: p % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

/** Small request bodies for the booking routes. */
export const TourNoteSchema = z.object({ note: z.string().trim().max(500).default('') });
export const BookingTokenSchema = z.object({ token: z.string().max(200).optional() });
export const BookingLookupSchema = z.object({ reference: z.string().trim().min(5).max(20), email: z.string().trim().toLowerCase().email().max(254) });

/* ---------- Public website texts (0.9.0, DEC-19). Each is a setting with a standard default. ---------- */

/** How the signature effects move (0.14.0, DEC-24). */
export const FX_SPEEDS = ['still', 'calm', 'lively'] as const;
/** The home banner (0.19.0, DEC-29): a living globe of your places' photographs, or full photographs that turn. */
export const HERO_STYLES = ['globe', 'photo'] as const;
/** Home page layout. "earth" (0.26.0, DEC-36, the default) opens on a globe of famous places inside the logo pin, with the trust page's content; "trust" (0.22.0, DEC-32) is the quiet-trust page built around the three ways to travel; "classic" keeps the 0.18 to 0.21 photo, globe and Wide Open page. */
export const HOME_LAYOUTS = ['earth', 'trust', 'classic'] as const;
export const HOME_LAYOUT_LABELS: Record<(typeof HOME_LAYOUTS)[number], string> = { earth: 'Earth: a globe of famous places inside the logo, navy and gold', trust: 'Quiet trust: group, custom and privilege trips', classic: 'Classic: photo, globe or Wide Open banner' };
export const HERO_STYLE_LABELS: Record<(typeof HERO_STYLES)[number], string> = { globe: 'The world, connected: a globe of your places, each in its photograph', photo: 'Full photographs that turn (the Photo library banner photos)' };
export const FX_SPEED_LABELS: Record<(typeof FX_SPEEDS)[number], string> = { still: 'Still (drawn, not moving)', calm: 'Calm', lively: 'Lively' };

/** Site colour themes (0.15.0, DEC-25): noir and gold (dark, default) or ivory and navy (light, 0.12.0 look). */
export const SITE_THEMES = ['noir', 'ivory'] as const;
export type SiteTheme = (typeof SITE_THEMES)[number];
export const SITE_THEME_LABELS: Record<SiteTheme, string> = { noir: 'Noir and gold (dark)', ivory: 'Ivory and navy (light)' };

/**
 * Colour mode (0.16.0, DEC-26): the site follows each visitor's device by default (system), or is fixed light or dark.
 * Visitors can switch with the header control while mode_toggle is on; their choice is kept in their own browser.
 * Replaces site_theme, which stays readable for older saved values but no longer changes the look.
 */
export const COLOR_MODES = ['system', 'light', 'dark'] as const;
export type ColorMode = (typeof COLOR_MODES)[number];
export const COLOR_MODE_LABELS: Record<ColorMode, string> = { system: "Match each visitor's device (light or dark)", light: 'Light', dark: 'Dark' };

/** World regions for browsing (0.16.0): India first, then the regions travellers think in. */
export const WORLD_REGIONS = ['India', 'Asia', 'Middle East', 'Europe', 'Africa', 'Americas', 'Oceania'] as const;
export type WorldRegion = (typeof WORLD_REGIONS)[number];
const REGION_BY_COUNTRY: Record<string, WorldRegion> = Object.fromEntries(
  (
    [
      ['Asia', 'indonesia|bali|thailand|vietnam|malaysia|singapore|japan|china|korea|south korea|sri lanka|maldives|nepal|bhutan|cambodia|laos|myanmar|philippines|taiwan|hong kong|mongolia|bangladesh|kazakhstan|uzbekistan|kyrgyzstan|azerbaijan|georgia|armenia'],
      ['Middle East', 'uae|united arab emirates|dubai|abu dhabi|oman|qatar|saudi arabia|bahrain|kuwait|jordan|israel|turkey|türkiye|egypt'],
      ['Europe', 'france|italy|spain|portugal|greece|germany|switzerland|austria|netherlands|belgium|uk|united kingdom|england|scotland|ireland|iceland|norway|sweden|finland|denmark|czechia|czech republic|hungary|poland|croatia|montenegro|slovenia|romania|bulgaria|malta|cyprus|monaco|estonia|latvia|lithuania'],
      ['Africa', 'kenya|tanzania|south africa|morocco|mauritius|seychelles|madagascar|namibia|botswana|zambia|zimbabwe|uganda|rwanda|ethiopia|tunisia|ghana'],
      ['Americas', 'usa|united states|canada|mexico|brazil|argentina|peru|chile|colombia|ecuador|bolivia|cuba|costa rica|panama|jamaica|bahamas'],
      ['Oceania', 'australia|new zealand|fiji|french polynesia|tahiti|papua new guinea'],
    ] as [WorldRegion, string][]
  ).flatMap(([region, names]) => names.split('|').map((n) => [n, region] as const)),
);
/**
 * The world region of a tour from its destination ("Bali, Indonesia") and category: the last part of the destination
 * names the country; a domestic tour is India. Unknown countries fall back to null so they show under "All" only.
 */
export function regionOf(destination: string, category?: string): WorldRegion | null {
  if (category === 'domestic') return 'India';
  const parts = destination.toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);
  for (const p of [...parts].reverse()) {
    if (p === 'india') return 'India';
    const r = REGION_BY_COUNTRY[p];
    if (r) return r;
  }
  return null;
}

/**
 * Fine-line icons the owner can name at the start of a list line ("lock | Discretion"), 0.15.0. A line without a known
 * icon name keeps its whole text and gets an icon by position.
 */
export const LINE_ICONS = [
  'suitcase', 'people', 'car', 'mountain', 'plane', 'home', 'columns', 'bell', 'shield', 'layers', 'lock', 'target',
  'scales', 'infinity', 'compass', 'globe', 'ship', 'star', 'key', 'leaf',
] as const;
export type LineIcon = (typeof LINE_ICONS)[number];
/** Splits "icon | text" into a known icon (or null) and the text. */
export const iconLine = (line: string): { icon: LineIcon | null; text: string } => {
  const [head, ...rest] = line.split('|');
  const name = head.trim().toLowerCase();
  if (rest.length && (LINE_ICONS as readonly string[]).includes(name)) return { icon: name as LineIcon, text: rest.join('|').trim() };
  return { icon: null, text: line.trim() };
};

/** Orders for the public tour list (0.13.0, DEC-23): staff picks, soonest departure, price, length. */
export const TOUR_SORTS = ['recommended', 'soonest', 'price_low', 'price_high', 'shortest', 'longest'] as const;
export type TourSort = (typeof TOUR_SORTS)[number];
export const TOUR_SORT_LABELS: Record<TourSort, string> = {
  recommended: 'Recommended',
  soonest: 'Departing soonest',
  price_low: 'Price: low to high',
  price_high: 'Price: high to low',
  shortest: 'Shortest first',
  longest: 'Longest first',
};

const text = (max: number) => z.string().trim().max(max);
/** Home page sections that can be ordered or hidden (0.18.0, DEC-28). */
export const HOME_SECTIONS = ['promises', 'feelings', 'story', 'journeys', 'globe', 'destinations', 'passed', 'private', 'specialists', 'reviews', 'inspiration', 'closing'] as const;
export type HomeSection = (typeof HOME_SECTIONS)[number];
export const HOME_SECTION_LABELS: Record<HomeSection, string> = {
  promises: 'Promise band',
  feelings: 'Travel by feeling (travel styles)',
  story: 'Featured destination story',
  journeys: 'Departing soon',
  globe: 'The world, connected (globe)',
  destinations: 'Destinations mosaic',
  passed: 'Passed from person to person (journeys shared between people)',
  private: 'Private Travel & Experiences',
  specialists: 'People who look after you (needs the team list)',
  reviews: 'What travellers say (needs published reviews)',
  inspiration: 'Inspiration: seasonal collections',
  closing: 'Closing invitation',
};
/** Share links (0.21.0, DEC-31): a Member's link /s/<code> is remembered in the visitor's browser, and a booking made
 * within the window records, once and for ever, that the Member shared it. Never changes a price or creates money. */
export const SHARE_COOKIE = 'c369_by';
export const SHARE_CODE_RE = /^[a-z0-9]{8}$/;
export const SHARE_RULE = 'latest-link-v1';
export const ShareMineSchema = z.object({ code: z.string(), path: z.string(), bookings: z.number().int(), confirmed: z.number().int(), windowDays: z.number().int() });
export type ShareMine = z.infer<typeof ShareMineSchema>;
export const SharedBySchema = z.object({ name: z.string() });

export const SITE_SETTING_SCHEMAS = {
  brand_name: text(60).min(2),
  tagline: text(160),
  intro: text(600),
  contact_email: z.union([z.literal(''), z.string().trim().toLowerCase().email().max(254)]),
  contact_phone: text(30),
  contact_whatsapp: text(30),
  office_hours: text(120),
  address: text(400),
  /** Tour web addresses to feature first, in order; empty = the tours with the soonest departures. */
  featured_tours: z.array(z.string().trim().toLowerCase().regex(/^[a-z0-9-]{3,60}$/)).max(24),
  featured_count: z.number().int().min(0).max(24),
  /** Tours kept off the public site (list, home page, tour page and booking), e.g. test tours; staff still see them. */
  hidden_tours: z.array(z.string().trim().toLowerCase().regex(/^[a-z0-9-]{3,60}$/)).max(200),
  // Legal identity (0.10.0, DEC-20). Shown in the footer and on the contact, grievance and disclosure pages, as the
  // Consumer Protection (Direct Selling) Rules, 2021 require. Defaults are marked placeholders until the owner sets them.
  legal_name: text(160).min(2),
  registered_office: text(400),
  branch_offices: text(1000),
  registration_numbers: text(400),
  grievance_officer_name: text(120),
  grievance_officer_designation: text(120),
  grievance_officer_email: z.union([z.literal(''), z.string().trim().toLowerCase().email().max(254)]),
  grievance_officer_phone: text(30),
  nodal_officer_name: text(120),
  nodal_officer_designation: text(120),
  nodal_officer_email: z.union([z.literal(''), z.string().trim().toLowerCase().email().max(254)]),
  nodal_officer_phone: text(30),
  /** Complaint timers: acknowledge within this many hours, resolve within this many days (Rules: 48 working hours, one month). */
  grievance_ack_hours: z.number().int().min(1).max(168),
  grievance_resolve_days: z.number().int().min(1).max(31),
  // Home page (0.11.0, DEC-21). The tagline is the small line above the headline; the introduction is the text under it.
  hero_title: text(120).min(3),
  /** Tour web address whose cover photo fills the home page banner; empty = the first featured tour with a photo. */
  hero_tour: z.union([z.literal(''), z.string().trim().toLowerCase().regex(/^[a-z0-9-]{3,60}$/)]),
  /** Reasons to book, one per line as "Title | text"; shown under the banner. Empty = section hidden. */
  trust_points: z.array(z.string().trim().min(3).max(200)).max(6),
  /** Holiday styles staff can tag tours with; shown on the home page and as filters on the tour list. */
  holiday_styles: z.array(z.string().trim().min(2).max(40)).max(20),
  /** Name the tour operator who runs each trip on tour cards and pages (the supplier name on the tour). */
  show_operator: z.boolean(),
  /** Selling model a new tour starts with (each tour can differ). */
  default_selling_model: z.enum(WRITABLE_SELLING_MODELS),
  /** "Who does what" section: what the company does and what the operator does, one point per line. Either empty = hidden. */
  role_company: z.array(z.string().trim().min(3).max(200)).max(8),
  role_operator: z.array(z.string().trim().min(3).max(200)).max(8),
  /** Closing invitation for a custom trip; empty = hidden. */
  custom_trip_text: text(300),
  // Booking journey (0.13.0, DEC-23).
  /** How the tour list is ordered until the visitor picks another order. */
  tour_sort_default: z.enum(TOUR_SORTS),
  /** Budget choices on the tour list, as top prices per person in paise, lowest first; empty = no budget filter. */
  budget_steps: z.array(paise.min(100)).max(8),
  /** Show "Only N seats left" on a departure at or below this many seats; 0 = never. */
  low_seats_alert: z.number().int().min(0).max(50),
  /** What happens after a booking request, one step per line; shown on the booking page. Empty = hidden. */
  next_steps: z.array(z.string().trim().min(3).max(200)).max(6),
  // Signature effects (0.14.0, DEC-24): the "connected universe" metaphor. Each can be switched off; motion obeys the
  // visitor's reduced-motion setting whatever is chosen here.
  /** Slowly turning globe of light points with arcs between them, in the home page banner. */
  fx_globe: z.boolean(),
  /** Drifting constellation of connected points behind the dark "Our promise" band. */
  fx_field: z.boolean(),
  /** Sections rise gently into view as the visitor scrolls. */
  fx_reveal: z.boolean(),
  /** The 3-6-9 emblem (three rings joined by 3, 6 and 9 points) in section headings, the meaning section and the footer. */
  fx_motif: z.boolean(),
  /** How the effects move: still (drawn, not moving), calm (default) or lively. */
  fx_speed: z.enum(FX_SPEEDS),
  /** "The meaning of 369" on the home page, one line per ring as "Title | text"; empty = hidden. */
  brand_meaning: z.array(z.string().trim().min(3).max(200)).max(3),
  // 0.15.0 (DEC-25): noir and gold redesign, gold arcs, and the Private Travel & Experiences service.
  /** Colour theme of the whole site: noir and gold (dark) or ivory and navy (light). */
  site_theme: z.enum(SITE_THEMES),
  /** Fine gold arcs sweeping across the corners of the banner and the dark sections, with a slow light along them. */
  fx_arcs: z.boolean(),
  /** Private Travel & Experiences: its page, the menu link and the consultation form. Off = page answers "not found". */
  private_enabled: z.boolean(),
  /** Private Travel & Experiences feature on the home page (needs private_enabled). */
  private_home: z.boolean(),
  private_menu_label: text(40).min(2),
  private_eyebrow: text(80),
  private_title: text(120).min(3),
  private_motto: text(160),
  /** Overview paragraphs, one per line. */
  private_overview: z.array(z.string().trim().min(3).max(600)).max(4),
  private_philosophy: text(400),
  /** Values row under the philosophy, one per line as "icon | Value"; empty = hidden. */
  private_values: z.array(z.string().trim().min(2).max(60)).max(9),
  private_scope_title: text(80),
  private_scope_intro: text(200),
  /** Scope of arrangements, one per line as "icon | text"; empty = hidden. */
  private_capabilities: z.array(z.string().trim().min(3).max(120)).max(16),
  /** Privacy & Discretion paragraphs, one per line; empty = hidden. */
  private_privacy: z.array(z.string().trim().min(3).max(600)).max(4),
  /** Private Engagement paragraphs, one per line; empty = hidden. */
  private_engagement: z.array(z.string().trim().min(3).max(600)).max(4),
  private_tagline: text(160),
  private_tagline_sub: text(200),
  private_closing: text(160),
  private_closing_sub: text(200),
  private_form_intro: text(400),
  private_disclaimer: text(600),
  /** Photo from the photo library behind the Private Travel banner and home feature (its id); empty = drawn backdrop. */
  private_photo: z.union([z.literal(''), z.string().uuid()]),
  // 0.16.0 (DEC-26): traveller-first redesign.
  /** Light, dark, or the visitor's device (default). */
  color_mode: z.enum(COLOR_MODES),
  /** The light, dark and device buttons in the header, so each visitor can choose. */
  mode_toggle: z.boolean(),
  /** Home page: "Browse by region" with world-region tabs drawn from the tours on sale. */
  home_regions: z.boolean(),
  /** Home page: the older "The meaning of 369" text section (off by default: the symbols carry the idea). */
  home_meaning: z.boolean(),
  /** Home page: "Passed from person to person" (0.21.0). On: it shows even where a saved home_order predates it. */
  home_passed: z.boolean(),
  /** Home page: the older "Who does what on your trip" band (off by default; the same facts stay on each tour page and in the footer). */
  home_roles: z.boolean(),
  /** Home page: the older "How booking works" steps (off by default; the page itself stays in the footer). */
  home_how: z.boolean(),
  /** Home page: closing invitation title. */
  closing_title: text(120),
  // 0.17.0 (DEC-27): audit fixes. Each new section stays hidden until it has content or is switched on.
  /** When we reply to a booking request or question, in the traveller's words; shown in checkout and after it. */
  reply_promise: text(200),
  /** Memberships, licences and approvals shown as a strip on the home page and About (one per line); empty = hidden. */
  memberships: z.array(z.string().trim().min(2).max(80)).max(12),
  /** The people who look after travellers, on About: "Name | Role | photo id" per line (photo optional); empty = hidden. */
  team: z.array(z.string().trim().min(3).max(300)).max(24),
  /** Destination pages: a photo for each world region, "Region | photo id" per line; empty = drawn scenes. */
  region_photos: z.array(z.string().trim().min(3).max(120)).max(12),
  /** Destination pages: an introduction for each world region, "Region | text" per line. */
  region_intros: z.array(z.string().trim().min(3).max(700)).max(12),
  /** Travel-style pages: an introduction for each holiday style, "Style | text" per line. */
  style_intros: z.array(z.string().trim().min(3).max(700)).max(20),
  /** Reviews from travellers with a completed booking: the invitation after the trip and the reviews on tour pages. */
  reviews_enabled: z.boolean(),
  /** Let search engines list the site (off until the public launch). */
  search_indexing: z.boolean(),
  /** Note on tax collected at source for journeys outside India, shown on international tours and at checkout; empty = hidden. */
  tcs_note: text(600),
  /** International journeys: ask each traveller's nationality and date of birth, and a passport-validity check, at checkout. */
  international_details: z.boolean(),
  /** Share buttons (WhatsApp, copy link) and the shortlist heart on tours. */
  share_tools: z.boolean(),
  // 0.18.0 (DEC-28): photographic redesign. The photo library, the home page order and its new sections.
  /** The site photo library: banner, story, Private Travel, closing band, destinations and travel styles. */
  site_photos: z.array(SitePhotoSchema).max(300),
  /** Home page sections in order; a section left out is hidden. */
  home_order: z.array(z.enum(HOME_SECTIONS)).max(HOME_SECTIONS.length),
  /** Banner: rotate slowly through the banner photos (every 8 seconds, with a pause button; never with reduced motion). */
  hero_style: z.enum(HERO_STYLES),
  home_wide_open: z.boolean(),
  hero_rotate: z.boolean(),
  /** Banner: a short muted film loop (a web address on this site, under 6 MB); empty = photographs only. Never plays with reduced motion or data saver. */
  hero_film: z.union([z.literal(''), z.string().trim().max(300).regex(/^\/[^\s]*\.(mp4|webm)$/i, 'A web address on this site ending in .mp4 or .webm')]),
  /** Featured destination story: the place (its journeys are listed), title, text and best season. */
  story_place: text(80),
  story_title: text(120),
  story_text: text(400),
  story_season: text(120),
  /** The "world, connected" line under the globe; {places} and {countries} are replaced by the real counts. */
  globe_line: text(160),
  /** Seasonal collections ("Inspiration"), one per line: Title | web address on this site | place or style for the photo. */
  collections: z.array(z.string().trim().min(3).max(300)).max(8),
  /** Tour pages opened from a Member's shared link: a small factual "Shared with you by" line (off until the owner and counsel approve). */
  shared_by_line: z.boolean(),
  share_window_days: z.number().int().min(1).max(90),
  /** "Partner with us" page and its links in the menu and footer (off until counsel approves its words). */
  partner_page: z.boolean(),
  // 0.22.0 (DEC-32): the quiet-trust site built around group, custom and privilege trips.
  home_layout: z.enum(HOME_LAYOUTS),
  /** Member Program information page (/member-program) and its links in the top bar and footer. */
  member_program_page: z.boolean(),
  /** Travel partners page (/travel-partners) for travel companies, and its footer link. */
  travel_partners_page: z.boolean(),
  /** Contact for travel companies who want to partner (an email address or phone); empty = the main contact. */
  partners_contact: text(120),
} as const;
export type SiteSettingKey = keyof typeof SITE_SETTING_SCHEMAS;
export const SITE_SETTING_KEYS = Object.keys(SITE_SETTING_SCHEMAS) as SiteSettingKey[];
export type SiteSettings = { [K in SiteSettingKey]: z.infer<(typeof SITE_SETTING_SCHEMAS)[K]> };
export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  brand_name: 'LinkUp369',
  tagline: 'Journeys across India and the world',
  intro: 'Handpicked journeys to the places you have always meant to see, priced in full and looked after from the first idea to the flight home.',
  contact_email: '',
  contact_phone: '',
  contact_whatsapp: '',
  office_hours: 'Monday to Saturday, 10 AM to 6 PM IST',
  address: '',
  featured_tours: [],
  featured_count: 6,
  hidden_tours: [],
  legal_name: '[Placeholder] Registered company name',
  registered_office: '[Placeholder] Registered office address',
  branch_offices: '',
  registration_numbers: '[Placeholder] CIN and GSTIN',
  grievance_officer_name: '[Placeholder] Grievance Officer name',
  grievance_officer_designation: '[Placeholder] Designation',
  grievance_officer_email: 'grievance.placeholder@example.com',
  grievance_officer_phone: '[Placeholder] phone',
  nodal_officer_name: '[Placeholder] Nodal Officer name',
  nodal_officer_designation: '[Placeholder] Designation',
  nodal_officer_email: 'nodal.placeholder@example.com',
  nodal_officer_phone: '[Placeholder] phone',
  grievance_ack_hours: 48,
  grievance_resolve_days: 30,
  hero_title: 'The world, connected.',
  hero_tour: '',
  trust_points: [
    'compass | Handpicked journeys | Every route chosen and checked by people who travel',
    'scales | The whole price, upfront | See every tax and fee before you hold seats',
    'bell | One team, start to finish | With you before, during and after your trip',
    'shield | Hold your seats free | Pay only after we confirm your booking',
  ],
  holiday_styles: ['Honeymoon', 'Family holidays', 'Adventure and treks', 'Pilgrimage', 'Weekend getaways', 'Senior-friendly', 'Group and corporate'],
  show_operator: true,
  default_selling_model: 'agent',
  role_company: [
    'Checks and approves each operator and itinerary',
    'Shows the full price and cancellation rules',
    'Takes your payment and issues refunds',
    'Your single contact before, during and after the trip',
    'Named Grievance Officer with fixed reply times',
  ],
  role_operator: ['Named on every tour page', 'Runs the trip: hotels, transport and guides', 'Confirms your rooms and seats with us', 'Bound by our standards and service terms'],
  custom_trip_text: 'Tell us where your heart is set, and we will shape a journey around you: your dates, your pace, your kind of stay.',
  tour_sort_default: 'recommended',
  budget_steps: [1500000, 2500000, 5000000, 10000000],
  low_seats_alert: 5,
  next_steps: [
    'We check your rooms and seats with your hosts.',
    'We confirm your booking by email or phone.',
    'You pay once your booking is confirmed. Nothing is charged before that.',
  ],
  fx_globe: true,
  fx_field: true,
  fx_reveal: true,
  fx_motif: true,
  fx_speed: 'calm',
  brand_meaning: [
    'Three | You, your hosts on the ground and our team: three hands joined on every journey',
    'Six | Choose, price, hold, confirm, pay and travel: six clear steps from first look to the journey home',
    'Nine | One full circle: we stay connected with you before, during and after the trip',
  ],
  site_theme: 'noir',
  fx_arcs: true,
  private_enabled: true,
  private_home: true,
  private_menu_label: 'Private travel',
  private_eyebrow: 'Private travel',
  private_title: 'Private Travel & Experiences',
  private_motto: 'Journeys made for you alone',
  private_overview: [
    'Some journeys should be yours alone: a villa for three generations, a private guide through a city you have always wanted to know, a celebration far from home, a trip arranged quietly at short notice.',
    'Tell us what matters to you. One person plans it with you from the first conversation to your return, and everything is arranged around your dates, your pace and your privacy.',
  ],
  private_philosophy: 'The best service is the kind you hardly notice: everything ready before you need it.',
  private_values: ['lock | Discreet', 'layers | Made for you', 'target | Every detail checked', 'infinity | One person, start to finish'],
  private_scope_title: 'What we arrange',
  private_scope_intro: 'A few of the journeys travellers ask us for.',
  private_capabilities: [
    'suitcase | Journeys planned around you',
    'people | Private family holidays',
    'home | Villas, retreats and private stays',
    'car | Chauffeurs and private transfers',
    'plane | Private jets, yachts and charters',
    'columns | Private guides for culture and heritage',
    'star | Celebrations, proposals and milestones',
    'bell | A concierge at your destination',
  ],
  private_privacy: [
    'Your details, plans and preferences stay between you and the person planning your journey. We share them only with the hosts who need them to look after you, or where the law requires it.',
  ],
  private_engagement: [
    'Start with a short conversation by phone, WhatsApp or email, whichever you prefer. There is no charge for the conversation and no obligation.',
  ],
  private_tagline: 'Private by nature. Considered in every detail.',
  private_tagline_sub: 'One conversation · One planner · Everything arranged',
  private_closing: 'Tell us where you would like to be.',
  private_closing_sub: 'We will take care of the rest.',
  private_form_intro: 'Share as much or as little as you like. Your planner reads every request personally and replies in the way you choose.',
  private_disclaimer: 'Every private journey is subject to availability and agreed terms. Some services, such as private flights, are provided by licensed partners we work with.',
  private_photo: '',
  color_mode: 'system',
  mode_toggle: true,
  home_regions: true,
  home_meaning: false,
  home_passed: true,
  home_roles: false,
  home_how: false,
  closing_title: 'Where will the world take you next?',
  reply_promise: 'We reply during office hours, usually the same working day.',
  memberships: [],
  team: [],
  region_photos: [],
  region_intros: [
    'India | From the backwaters of Kerala to the forts of Rajasthan and the high Himalaya: journeys at home, planned with the care of a long trip abroad.',
    'Asia | Island villas, temple towns and night markets, a short flight away.',
    'Middle East | Desert camps, modern skylines and old souks, with easy flights and warm winters.',
    'Europe | Alpine railways, old towns and long summer evenings, with every connection planned.',
    'Africa | Safaris, wide horizons and coastlines that feel untouched.',
    'Americas | Great cities, national parks and journeys across two continents.',
    'Oceania | Reefs, wine country and open roads at the far side of the world.',
  ],
  style_intros: [
    'Honeymoon | Slow mornings, beautiful stays and private moments, with the details looked after.',
    'Family holidays | Journeys paced for every age, with rooms, meals and days planned for the whole family.',
    'Adventure and treks | Trails, mountains and open country, with guides who know the way.',
    'Pilgrimage | Sacred journeys made comfortable, with darshan timings, stays and travel arranged.',
    'Weekend getaways | Short breaks close to home, easy to plan and easy to take.',
    'Senior-friendly | Gentle pace, comfortable stays and help at every step.',
    'Group and corporate | Offsites, celebrations and group journeys, planned around your people.',
  ],
  reviews_enabled: false,
  search_indexing: false,
  tcs_note: 'For journeys outside India, tax collected at source (TCS) is added by law when you pay, at the rate then in force. It is not a fee: you can claim it back against your income tax.',
  international_details: true,
  share_tools: true,
  site_photos: DEFAULT_SITE_PHOTOS,
  home_order: ['promises', 'feelings', 'story', 'journeys', 'globe', 'destinations', 'passed', 'private', 'specialists', 'reviews', 'closing'],
  hero_style: 'globe',
  home_wide_open: true,
  hero_rotate: true,
  hero_film: '',
  story_place: 'Kerala',
  story_title: 'Wake on the backwaters of Kerala.',
  story_text: 'Houseboats drift past coconut groves, fishing nets rise against the evening sky, and the days slow to the pace of the water. Spend a night afloat, then climb into the cool tea hills of Munnar.',
  story_season: 'Best from October to March',
  globe_line: 'From your doorstep to {places} places across {countries} countries.',
  collections: [
    'Winter in the Himalaya | /tours?style=Adventure%20and%20treks | style:Adventure and treks',
    'Diwali getaways | /tours?style=Weekend%20getaways | style:Weekend getaways',
    'Islands and beaches | /tours?q=Maldives | place:Maldives',
  ],
  shared_by_line: false,
  share_window_days: 30,
  partner_page: false,
  home_layout: 'earth',
  member_program_page: true,
  travel_partners_page: true,
  partners_contact: '',
};
/** Marks a default that must be replaced before the public launch (shown to staff as a warning). */
export const PLACEHOLDER_MARK = '[Placeholder]';
const isPlaceholderValue = (v: unknown) => typeof v === 'string' && (v.includes(PLACEHOLDER_MARK) || v.endsWith('.placeholder@example.com'));
/** Settings that still hold a placeholder value, in form order. */
export const placeholderKeys = (s: SiteSettings): SiteSettingKey[] => SITE_SETTING_KEYS.filter((k) => isPlaceholderValue(s[k]));
export const SITE_SETTING_LABELS: Record<SiteSettingKey, string> = {
  brand_name: 'Business name',
  tagline: 'Tagline (small line above the home page headline)',
  intro: 'Introduction (under the home page headline)',
  contact_email: 'Contact email (shown to customers, used as reply-to)',
  contact_phone: 'Contact phone',
  contact_whatsapp: 'WhatsApp number',
  office_hours: 'Office hours',
  address: 'Office address',
  featured_tours: 'Featured tours (web addresses, one per line, in order)',
  featured_count: 'How many tours the home page shows',
  hidden_tours: 'Tours kept off the public site (web addresses, one per line; for example test tours)',
  legal_name: 'Registered company name',
  registered_office: 'Registered office address',
  branch_offices: 'Branch offices (one per line; empty if none)',
  registration_numbers: 'Registration numbers (CIN, GSTIN and others)',
  grievance_officer_name: 'Grievance Officer: name',
  grievance_officer_designation: 'Grievance Officer: designation',
  grievance_officer_email: 'Grievance Officer: email',
  grievance_officer_phone: 'Grievance Officer: phone',
  nodal_officer_name: 'Nodal Officer: name',
  nodal_officer_designation: 'Nodal Officer: designation',
  nodal_officer_email: 'Nodal Officer: email',
  nodal_officer_phone: 'Nodal Officer: phone',
  grievance_ack_hours: 'Acknowledge complaints within (hours)',
  grievance_resolve_days: 'Resolve complaints within (days)',
  hero_title: 'Home page headline',
  hero_tour: 'Banner photo: web address of the tour whose cover photo to use (empty = first featured tour with a photo)',
  trust_points: 'Reasons to book (one per line: Title | text)',
  holiday_styles: 'Holiday styles (one per line; tours are tagged with them)',
  show_operator: 'Name the tour operator on tour cards and pages',
  default_selling_model: 'How new tours are sold (each tour can be changed)',
  role_company: 'Who does what: what we do (one per line)',
  role_operator: 'Who does what: what the tour operator does (one per line)',
  custom_trip_text: 'Custom trip invitation (empty = hidden)',
  tour_sort_default: 'Tour list: order shown first',
  budget_steps: 'Tour list: budget choices in rupees per person (one per line, lowest first; empty = no budget filter)',
  low_seats_alert: 'Show "Only N seats left" at or below this many seats (0 = never)',
  next_steps: 'Booking page: what happens after a request (one step per line; empty = hidden)',
  fx_globe: 'Effects: turning globe of connected light points in the home banner',
  fx_field: 'Effects: drifting constellation behind the promises band under the banner',
  fx_reveal: 'Effects: sections rise gently into view on scroll',
  fx_motif: 'Effects: the 3-6-9 emblem in headings, the meaning section and the footer',
  fx_speed: 'Effects: how they move',
  brand_meaning: 'Home page "The meaning of 369" (three lines: Title | text; empty = hidden)',
  site_theme: 'Retired in 0.16.0 (use Colour mode): older noir or ivory theme',
  fx_arcs: 'Effects: gold arcs from India on the globe, and fine arcs on the Private travel banner',
  private_enabled: 'Private Travel & Experiences: show the page, the menu link and the consultation form',
  private_home: 'Private Travel & Experiences: feature it on the home page',
  private_menu_label: 'Private Travel: menu link text',
  private_eyebrow: 'Private Travel: small line above the title',
  private_title: 'Private Travel: title',
  private_motto: 'Private Travel: italic line under the title',
  private_overview: 'Private Travel: overview (one paragraph per line)',
  private_philosophy: 'Private Travel: philosophy statement (empty = hidden)',
  private_values: 'Private Travel: values row (one per line: icon | Value; empty = hidden)',
  private_scope_title: 'Private Travel: scope heading',
  private_scope_intro: 'Private Travel: scope introduction',
  private_capabilities: 'Private Travel: scope of arrangements (one per line: icon | text; empty = hidden)',
  private_privacy: 'Private Travel: Privacy & Discretion (one paragraph per line; empty = hidden)',
  private_engagement: 'Private Travel: Private Engagement (one paragraph per line; empty = hidden)',
  private_tagline: 'Private Travel: tagline (empty = hidden)',
  private_tagline_sub: 'Private Travel: line under the tagline',
  private_closing: 'Private Travel: closing line (empty = hidden)',
  private_closing_sub: 'Private Travel: line under the closing line',
  private_form_intro: 'Private Travel: text above the consultation form',
  private_disclaimer: 'Private Travel: disclaimer at the foot of the page (empty = hidden)',
  private_photo: 'Private Travel: banner photo id from the photo library (empty = drawn backdrop)',
  color_mode: 'Colour mode of the whole site (light, dark, or each visitor\'s device)',
  mode_toggle: 'Header: let visitors switch light, dark or device mode',
  home_regions: 'Home page: browse destinations by world region',
  home_meaning: 'Home page: show the "The meaning of 369" text section',
  home_passed: 'Home page: show "Passed from person to person" (placed after Destinations if Home order does not list it)',
  home_roles: 'Home page: show the "Who does what on your trip" band',
  home_how: 'Home page: show the "How booking works" steps',
  closing_title: 'Home page: closing invitation title (empty = hidden)',
  reply_promise: 'When we reply to booking requests and questions (shown in checkout and after it)',
  memberships: 'Memberships, licences and approvals (one per line; empty = hidden)',
  team: 'About page: the people who look after travellers (one per line: Name | Role | photo id; empty = hidden)',
  region_photos: 'Destination pages: photo for each region (one per line: Region | photo id)',
  region_intros: 'Destination pages: introduction for each region (one per line: Region | text)',
  style_intros: 'Travel-style pages: introduction for each holiday style (one per line: Style | text)',
  reviews_enabled: 'Reviews: invite travellers to review after their trip, and show published reviews',
  search_indexing: 'Let search engines list the site (switch on at the public launch)',
  tcs_note: 'International journeys: note on tax collected at source (empty = hidden)',
  international_details: 'International journeys: ask nationality, date of birth and passport validity at checkout',
  share_tools: 'Share buttons and the shortlist on tours',
  site_photos: 'Photo library: banner, story, Private Travel, closing band, destinations and travel styles',
  home_order: 'Home page: sections in order (a section left out is hidden)',
  hero_style: 'Classic banner: globe or photographs (used when Wide Open is off)',
  home_wide_open: 'Home page: Wide Open layout and destination stories',
  hero_rotate: 'Banner: rotate slowly through the banner photos (pause button; never with reduced motion)',
  hero_film: 'Banner: short muted film loop, a web address on this site ending .mp4 or .webm (empty = photographs only)',
  story_place: 'Featured story: destination (its journeys are listed; change it by season)',
  story_title: 'Featured story: title',
  story_text: 'Featured story: text',
  story_season: 'Featured story: best season (empty = hidden)',
  globe_line: 'Globe section: line under the globe ({places} and {countries} are the real counts)',
  collections: 'Inspiration: seasonal collections (one per line: Title | web address | place:Name or style:Name for the photo)',
  shared_by_line: 'Shared links: show "Shared with you by <first name>" under the header after someone opens a Member\'s link (owner and counsel to approve)',
  share_window_days: 'Shared links: days a Member\'s link is remembered in the visitor\'s browser (the latest link opened counts)',
  partner_page: 'Show the "Partner with us" page and its menu and footer links (counsel to approve its words first)',
  home_layout: 'Home page layout: Earth (globe of famous places), quiet trust, or the classic banner page',
  member_program_page: 'Show the Member Program information page and its links in the top bar and footer',
  travel_partners_page: 'Show the travel partners page for travel companies and its footer link',
  partners_contact: 'Travel partners page: email or phone for travel companies (empty = the main contact)',
};
export const UpdateSiteSettingSchema = z.object({ key: z.enum(SITE_SETTING_KEYS as [SiteSettingKey, ...SiteSettingKey[]]), value: z.unknown(), reason: z.string().trim().min(3).max(500) });


/* ---------- Website pages (0.10.0, DEC-20): versioned legal, help and about pages, published by a second person. ---------- */

export const SITE_PAGES = [
  { slug: 'about', title: 'About us', legal: false },
  { slug: 'how-it-works', title: 'How booking works', legal: false },
  { slug: 'help', title: 'Help and FAQs', legal: false },
  { slug: 'terms', title: 'Terms of use', legal: true },
  { slug: 'booking-conditions', title: 'Booking conditions', legal: true },
  { slug: 'cancellation-refund', title: 'Cancellation and refund policy', legal: true },
  { slug: 'privacy', title: 'Privacy notice', legal: true },
  { slug: 'direct-selling', title: 'Direct selling disclosures', legal: true },
  { slug: 'accessibility', title: 'Accessibility', legal: false },
  { slug: 'partner', title: 'Partner with us', legal: true },
  // 0.24.0 (DEC-34): the agreements a person accepts when enrolling; versioned and published by a second person.
  { slug: 'member-agreement', title: 'Member agreement', legal: true },
  { slug: 'freelancer-agreement', title: 'Freelancer agreement', legal: true },
] as const;
export type SitePageSlug = (typeof SITE_PAGES)[number]['slug'];
export const SITE_PAGE_SLUGS = SITE_PAGES.map((p) => p.slug) as SitePageSlug[];
export const isSitePageSlug = (s: string): s is SitePageSlug => (SITE_PAGE_SLUGS as string[]).includes(s);

const ISO_DAY = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
export const PageDraftSchema = z.object({
  title: z.string().trim().min(2).max(120),
  /** Plain text: blank line between paragraphs, "## " starts a heading, "- " starts a list item. No HTML. */
  body: z.string().trim().min(10).max(40_000),
  effectiveDate: ISO_DAY,
});
export const PageSubmitSchema = z.object({ note: z.string().trim().max(500).default('') });
export const PageDecisionSchema = z.object({ approve: z.boolean(), note: z.string().trim().max(500).default('') });

export const PAGE_STATUSES = ['draft', 'submitted', 'published', 'returned'] as const;
export const PageVersionSchema = z.object({
  id: z.string(),
  slug: z.string(),
  versionNo: z.number().int(),
  title: z.string(),
  body: z.string(),
  effectiveDate: z.string(),
  status: z.enum(PAGE_STATUSES),
  editedBy: z.string().nullable(),
  editedById: z.string().nullable(),
  submittedBy: z.string().nullable(),
  submittedById: z.string().nullable(),
  submitNote: z.string(),
  decidedBy: z.string().nullable(),
  decisionNote: z.string(),
  updatedAt: z.string(),
  decidedAt: z.string().nullable(),
});
export type PageVersion = z.infer<typeof PageVersionSchema>;
export const SitePagePublicSchema = z.object({
  slug: z.string(),
  title: z.string(),
  body: z.string(),
  /** 0 = the standard text built into this release (nothing published yet). */
  versionNo: z.number().int(),
  effectiveDate: z.string().nullable(),
});
export type SitePagePublic = z.infer<typeof SitePagePublicSchema>;
export const SitePageAdminSchema = z.object({
  slug: z.string(),
  live: SitePagePublicSchema,
  versions: z.array(PageVersionSchema),
});
export type SitePageAdmin = z.infer<typeof SitePageAdminSchema>;

/* ---------- Grievances (0.10.0, DEC-20): complaint ticket, acknowledgement and resolution timers. ---------- */

export const GRIEVANCE_CATEGORIES = ['booking', 'payment_refund', 'tour_experience', 'member_or_seller', 'privacy', 'website', 'other'] as const;
export type GrievanceCategory = (typeof GRIEVANCE_CATEGORIES)[number];
export const GRIEVANCE_CATEGORY_WORDS: Record<GrievanceCategory, string> = {
  booking: 'A booking',
  payment_refund: 'A payment or refund',
  tour_experience: 'Something on a tour',
  member_or_seller: 'A person who recommended or sold you a journey',
  privacy: 'My personal data',
  website: 'This website',
  other: 'Something else',
};
export const GRIEVANCE_STATUSES = ['received', 'acknowledged', 'resolved'] as const;
export type GrievanceStatus = (typeof GRIEVANCE_STATUSES)[number];
export const GRIEVANCE_STATUS_WORDS: Record<GrievanceStatus, string> = { received: 'Received', acknowledged: 'Being looked into', resolved: 'Resolved' };

export const GrievanceCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email().max(254),
  phone: z.string().trim().max(30).default(''),
  category: z.enum(GRIEVANCE_CATEGORIES),
  bookingReference: z.string().trim().toUpperCase().max(20).default(''),
  message: z.string().trim().min(10).max(4000),
});
export const GrievanceLookupSchema = z.object({ ticket: z.string().trim().toUpperCase().min(5).max(20), email: z.string().trim().toLowerCase().email().max(254) });
export const GrievanceActionSchema = z.object({ note: z.string().trim().min(3).max(2000) });

export const GrievanceUpdateSchema = z.object({ at: z.string(), status: z.enum(GRIEVANCE_STATUSES), text: z.string() });
export const GrievancePublicSchema = z.object({
  ticket: z.string(),
  category: z.enum(GRIEVANCE_CATEGORIES),
  status: z.enum(GRIEVANCE_STATUSES),
  createdAt: z.string(),
  ackDueAt: z.string(),
  resolveDueAt: z.string(),
  updates: z.array(GrievanceUpdateSchema),
});
export type GrievancePublic = z.infer<typeof GrievancePublicSchema>;
export const GrievanceStaffSchema = GrievancePublicSchema.extend({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  phone: z.string(),
  bookingReference: z.string(),
  message: z.string(),
  ackOverdue: z.boolean(),
  resolveOverdue: z.boolean(),
});
export type GrievanceStaff = z.infer<typeof GrievanceStaffSchema>;


/* ---------- Private consultation enquiries (0.15.0, DEC-25): the Private Travel form, worked by the staff desk. ---------- */

/** Which service an enquiry is about; more services join this list later (custom trips, products). */
export const ENQUIRY_SERVICES = ['private_travel', 'journey_question', 'custom_trip'] as const;
export type EnquiryService = (typeof ENQUIRY_SERVICES)[number];
export const ENQUIRY_SERVICE_WORDS: Record<EnquiryService, string> = {
  private_travel: 'Private Travel & Experiences',
  journey_question: 'Question about a journey',
  custom_trip: 'Custom trip request',
};
export const ENQUIRY_STATUSES = ['new', 'in_progress', 'closed'] as const;
export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number];
export const ENQUIRY_STATUS_WORDS: Record<EnquiryStatus, string> = { new: 'New', in_progress: 'In conversation', closed: 'Closed' };
export const ENQUIRY_CONTACT_WAYS = ['phone', 'whatsapp', 'email'] as const;
export type EnquiryContactWay = (typeof ENQUIRY_CONTACT_WAYS)[number];
export const ENQUIRY_CONTACT_WORDS: Record<EnquiryContactWay, string> = { phone: 'A phone call', whatsapp: 'WhatsApp', email: 'Email' };

export const EnquiryCreateSchema = z.object({
  service: z.enum(ENQUIRY_SERVICES).default('private_travel'),
  name: z.string().trim().min(2, 'Please give your name.').max(120),
  email: z.string().trim().toLowerCase().email('Please give a valid email address.').max(254),
  phone: z.string().trim().max(30).default(''),
  contactWay: z.enum(ENQUIRY_CONTACT_WAYS).default('email'),
  interest: z.string().trim().max(120).default(''),
  destinations: z.string().trim().max(300).default(''),
  timing: z.string().trim().max(120).default(''),
  travellers: z.number().int().min(1).max(500).nullable().default(null),
  message: z.string().trim().min(10, 'Please tell us a little more (10 characters or more).').max(3000),
  consent: z.literal(true, { error: 'Please agree that we may contact you about this request.' }),
  /** Left empty by people; filled by form robots. */
  website: z.string().max(200).default(''),
});
export type EnquiryCreate = z.infer<typeof EnquiryCreateSchema>;
export const EnquiryReceiptSchema = z.object({ reference: z.string() });
export const EnquiryActionSchema = z.object({ status: z.enum(ENQUIRY_STATUSES), note: z.string().trim().min(3).max(2000) });
export const EnquiryEventSchema = z.object({ at: z.string(), status: z.enum(ENQUIRY_STATUSES), note: z.string(), by: z.string() });
export const EnquiryStaffSchema = z.object({
  id: z.string(),
  reference: z.string(),
  service: z.enum(ENQUIRY_SERVICES),
  status: z.enum(ENQUIRY_STATUSES),
  name: z.string(),
  email: z.string(),
  phone: z.string(),
  contactWay: z.enum(ENQUIRY_CONTACT_WAYS),
  interest: z.string(),
  destinations: z.string(),
  timing: z.string(),
  travellers: z.number().nullable(),
  message: z.string(),
  createdAt: z.string(),
  events: z.array(EnquiryEventSchema),
});
export type EnquiryStaff = z.infer<typeof EnquiryStaffSchema>;


/* ---------- Traveller reviews (0.17.0, DEC-27): only from a confirmed booking whose journey has ended. ---------- */

export const REVIEW_STATUSES = ['pending', 'published', 'hidden'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];
export const REVIEW_STATUS_WORDS: Record<ReviewStatus, string> = { pending: 'Waiting for review', published: 'Published', hidden: 'Not published' };
export const ReviewCreateSchema = z.object({
  token: z.string().max(200).optional(),
  /** The email given at checkout, for a traveller who found the booking with reference and email. */
  email: z.string().trim().toLowerCase().max(254).optional(),
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().min(3, 'Give your review a short title.').max(120),
  body: z.string().trim().min(20, 'Please write a few sentences (20 characters or more).').max(3000),
  /** How the name appears, e.g. "Asha R., Bengaluru". */
  displayName: z.string().trim().min(2).max(80),
});
export type ReviewCreate = z.infer<typeof ReviewCreateSchema>;
export const ReviewPublicSchema = z.object({ rating: z.number(), title: z.string(), body: z.string(), displayName: z.string(), travelledOn: z.string(), tourTitle: z.string(), tourCode: z.string() });
export type ReviewPublic = z.infer<typeof ReviewPublicSchema>;
export const ReviewSummarySchema = z.object({ count: z.number(), average: z.number().nullable(), items: z.array(ReviewPublicSchema) });
export type ReviewSummary = z.infer<typeof ReviewSummarySchema>;
export const ReviewStaffSchema = ReviewPublicSchema.extend({ id: z.string(), status: z.enum(REVIEW_STATUSES), bookingReference: z.string(), createdAt: z.string(), decidedBy: z.string().nullable(), decisionNote: z.string().nullable() });
export type ReviewStaff = z.infer<typeof ReviewStaffSchema>;
export const ReviewDecisionSchema = z.object({ status: z.enum(['published', 'hidden']), note: z.string().trim().min(3).max(500) });
/** Whether this booking can be reviewed now, and the review already given. */
export const ReviewStateSchema = z.object({ canReview: z.boolean(), review: ReviewPublicSchema.extend({ status: z.enum(REVIEW_STATUSES) }).nullable() });
export type ReviewState = z.infer<typeof ReviewStateSchema>;


/* ---------- Member and Freelancer workspaces (0.24.0, DEC-34, build plan Phase 4) ----------
 * Enrolment under a versioned agreement, the sponsor (who introduced a Member), attribution of booking lines to at
 * most one Member, eligibility worked out from payment and delivery evidence, and Freelancer assignments with fees.
 * Nothing here is payable: commission amounts are Phase 5 and payouts Phase 6. There is deliberately no type for an
 * enrolment, recruitment or placement reward (AGENTS.md §4.2). */

export const PROGRAMMES = ['member', 'freelancer'] as const;
export type Programme = (typeof PROGRAMMES)[number];
export const ENROLMENT_STATUSES = ['applied', 'active', 'rejected', 'suspended', 'resigned'] as const;
export type EnrolmentStatus = (typeof ENROLMENT_STATUSES)[number];
export const ENROLMENT_STATUS_WORDS: Record<EnrolmentStatus, string> = {
  applied: 'Application received, waiting for review', active: 'Active', rejected: 'Not approved', suspended: 'Suspended', resigned: 'Left the programme',
};
export const AGREEMENT_SLUG: Record<Programme, 'member-agreement' | 'freelancer-agreement'> = { member: 'member-agreement', freelancer: 'freelancer-agreement' };

/** Programme options (DEC-34), each a setting with a standard default; counsel-dependent ones start off. */
export const PROGRAMME_SETTING_SCHEMAS = {
  member_enrolment: z.boolean(),
  freelancer_applications: z.boolean(),
  enrolment_approval: z.boolean(),
  kyc_collection: z.boolean(),
  sponsor_at_enrolment: z.boolean(),
  invite_links: z.boolean(),
  checkout_member_code: z.boolean(),
  repeat_customer_days: z.number().int().min(0).max(730),
  self_purchase_counts: z.boolean(),
  eligibility_hold_days: z.number().int().min(0).max(180),
  earnings_estimates: z.boolean(),
} as const;
export type ProgrammeSettingKey = keyof typeof PROGRAMME_SETTING_SCHEMAS;
export const PROGRAMME_SETTING_KEYS = Object.keys(PROGRAMME_SETTING_SCHEMAS) as ProgrammeSettingKey[];
export type ProgrammeSettings = { [K in ProgrammeSettingKey]: z.infer<(typeof PROGRAMME_SETTING_SCHEMAS)[K]> };
export const DEFAULT_PROGRAMME_SETTINGS: ProgrammeSettings = {
  member_enrolment: false, freelancer_applications: false, enrolment_approval: true, kyc_collection: false, sponsor_at_enrolment: true,
  invite_links: false, checkout_member_code: true, repeat_customer_days: 0, self_purchase_counts: false, eligibility_hold_days: 14, earnings_estimates: true,
};
export const PROGRAMME_SETTING_LABELS: Record<ProgrammeSettingKey, string> = {
  member_enrolment: 'People can enrol as Members online (counsel approves the agreement first)',
  freelancer_applications: 'People can apply as Freelancers online',
  enrolment_approval: 'A second person approves every enrolment',
  kyc_collection: 'Collect PAN for KYC (privacy notice and counsel first)',
  sponsor_at_enrolment: 'A new Member may name who introduced them',
  invite_links: 'Members see a link to pass on to people who want to join (counsel to approve the wording)',
  checkout_member_code: 'Customers may give a Member ID at checkout',
  repeat_customer_days: 'Credit a repeat booking to the same Member within (days; 0 = off)',
  self_purchase_counts: 'A Member’s own purchase can become eligible',
  eligibility_hold_days: 'Days after the trip ends before a credited sale is eligible',
  earnings_estimates: 'Members see an estimate before a sale is eligible',
};
export const UpdateProgrammeSettingSchema = z.object({ key: z.enum(PROGRAMME_SETTING_KEYS as [ProgrammeSettingKey, ...ProgrammeSettingKey[]]), value: z.unknown(), reason: z.string().trim().min(3).max(500) });

export const EnrolmentSchema = z.object({
  id: z.string(), programme: z.enum(PROGRAMMES), status: z.enum(ENROLMENT_STATUSES), via: z.enum(['online', 'staff', 'existing']),
  profile: z.record(z.string(), z.unknown()), createdAt: z.string(), decidedAt: z.string().nullable(), decisionNote: z.string().nullable(),
});
export type Enrolment = z.infer<typeof EnrolmentSchema>;
export const AgreementStateSchema = z.object({
  slug: z.string(), title: z.string(), versionNo: z.number().int(), effectiveDate: z.string().nullable(),
  acceptedVersionNo: z.number().int().nullable(), acceptedAt: z.string().nullable(), current: z.boolean(),
});
export type AgreementState = z.infer<typeof AgreementStateSchema>;
export const KYC_STATUSES = ['submitted', 'verified', 'rejected'] as const;
export const KycSchema = z.object({ status: z.enum(KYC_STATUSES), panLast4: z.string(), nameOnPan: z.string(), submittedAt: z.string(), note: z.string().nullable() });
export type Kyc = z.infer<typeof KycSchema>;
export const SponsorSchema = z.object({ name: z.string(), memberId: z.string().nullable(), since: z.string() });
export const ProgrammeMeSchema = z.object({
  settings: z.object({ memberEnrolment: z.boolean(), freelancerApplications: z.boolean(), kycCollection: z.boolean(), sponsorAtEnrolment: z.boolean(), inviteLinks: z.boolean() }),
  member: z.object({ enrolment: EnrolmentSchema.nullable(), agreement: AgreementStateSchema, sponsor: SponsorSchema.nullable(), inviteCode: z.string().nullable() }),
  freelancer: z.object({ enrolment: EnrolmentSchema.nullable(), agreement: AgreementStateSchema }),
  kyc: KycSchema.nullable(),
});
export type ProgrammeMe = z.infer<typeof ProgrammeMeSchema>;

const yes = z.literal(true, { message: 'Please confirm each statement.' });
export const MemberApplySchema = z.object({
  agreementVersion: z.number().int().min(0),
  sponsorCode: z.string().trim().max(20).default(''),
  inviteCode: z.string().trim().max(20).default(''),
  city: z.string().trim().max(80).default(''),
  declarations: z.object({ noFeePaid: yes, noPurchaseRequired: yes, rulesRead: yes }),
});
export const FreelancerApplySchema = z.object({
  agreementVersion: z.number().int().min(0),
  city: z.string().trim().max(80).default(''),
  skills: z.array(z.string().trim().min(2).max(60)).max(12).default([]),
  languages: z.string().trim().max(200).default(''),
  about: z.string().trim().max(1000).default(''),
});
export const FreelancerProfileSchema = FreelancerApplySchema.omit({ agreementVersion: true });
export const AcceptAgreementSchema = z.object({ versionNo: z.number().int().min(0) });
export const ResignSchema = z.object({ reason: z.string().trim().min(3).max(500) });
export const KycSubmitSchema = z.object({
  pan: z.string().trim().toUpperCase().regex(/^[A-Z]{5}[0-9]{4}[A-Z]$/, 'A PAN has 5 letters, 4 digits and a letter, like ABCDE1234F.'),
  nameOnPan: z.string().trim().min(2).max(120),
});

export const ATTRIBUTION_SOURCES = ['code', 'link', 'repeat', 'none', 'correction'] as const;
export type AttributionSource = (typeof ATTRIBUTION_SOURCES)[number];
export const ATTRIBUTION_SOURCE_WORDS: Record<AttributionSource, string> = {
  code: 'Member ID given at checkout', link: 'Your shared link', repeat: 'Repeat booking by the same customer', none: 'Not credited', correction: 'Corrected by the team',
};
export const ELIGIBILITY_STATES = ['estimated', 'eligible', 'held', 'not_eligible'] as const;
export type EligibilityState = (typeof ELIGIBILITY_STATES)[number];
export const ELIGIBILITY_WORDS: Record<EligibilityState, string> = { estimated: 'Estimated', eligible: 'Eligible', held: 'On hold', not_eligible: 'Not eligible' };
export const ATTRIBUTION_RULE = 'priority-v1 (code > link > repeat)';
export const ELIGIBILITY_RULE = 'eligibility-v1';

/** One credited booking as its Member sees it: customer and traveller details masked. */
export const MemberSaleSchema = z.object({
  id: z.string(), tourTitle: z.string(), startDate: z.string(), endDate: z.string(), travellers: z.number().int(), customer: z.string(),
  bookingStatus: z.string(), source: z.enum(ATTRIBUTION_SOURCES), creditedAt: z.string(), selfPurchase: z.boolean(),
  state: z.enum(ELIGIBILITY_STATES), reason: z.string(), basis: z.number(), eligibleSince: z.string().nullable(),
});
export type MemberSale = z.infer<typeof MemberSaleSchema>;
const Bucket = z.object({ count: z.number().int(), basis: z.number() });
export const MemberSalesSchema = z.object({
  sales: z.array(MemberSaleSchema),
  summary: z.object({ estimated: Bucket, eligible: Bucket, held: Bucket, not_eligible: Bucket }),
  statements: z.array(z.object({ month: z.string(), credited: z.number().int(), estimated: Bucket, eligible: Bucket, held: Bucket, notEligible: Bucket })),
  holdDays: z.number().int(),
});
export type MemberSales = z.infer<typeof MemberSalesSchema>;

export const CandidateSchema = z.object({ source: z.string(), memberId: z.string().nullable(), memberCode: z.string().nullable().optional(), valid: z.boolean(), outcome: z.string(), note: z.string().optional() });
export const AttributionRowSchema = z.object({
  bookingId: z.string(), reference: z.string(), tourTitle: z.string(), startDate: z.string(), endDate: z.string(), bookingStatus: z.string(), value: z.number(),
  member: z.object({ id: z.string(), name: z.string(), memberId: z.string().nullable() }).nullable(),
  source: z.enum(ATTRIBUTION_SOURCES), rule: z.string(), conflict: z.boolean(), selfPurchase: z.boolean(), versionNo: z.number().int(), decidedAt: z.string(),
  candidates: z.array(CandidateSchema), state: z.enum(ELIGIBILITY_STATES).nullable(), reason: z.string().nullable(), basis: z.number().nullable(),
  correction: z.object({ id: z.string(), toName: z.string().nullable(), reason: z.string(), requestedBy: z.string(), requestedById: z.string(), requestedAt: z.string() }).nullable(),
  history: z.array(z.object({ versionNo: z.number().int(), memberName: z.string().nullable(), source: z.string(), decidedAt: z.string() })),
});
export type AttributionRow = z.infer<typeof AttributionRowSchema>;
export const CorrectionCreateSchema = z.object({ toMemberCode: z.string().trim().max(20).default(''), reason: z.string().trim().min(3).max(500), disputeId: z.string().uuid().optional() });
export const ProgrammeDecisionSchema = z.object({ approve: z.boolean(), note: z.string().trim().min(3).max(500) });
export const MemberStatusSchema = z.object({ action: z.enum(['suspend', 'reinstate']), reason: z.string().trim().min(3).max(500) });
export const SponsorChangeSchema = z.object({ sponsorCode: z.string().trim().max(20).default(''), reason: z.string().trim().min(3).max(500) });
export const StaffEnrolSchema = z.object({ login: z.string().trim().min(3).max(254), programme: z.enum(PROGRAMMES), note: z.string().trim().min(3).max(500) });
export const HoldCreateSchema = z.object({ memberCode: z.string().trim().max(20).default(''), bookingReference: z.string().trim().max(20).default(''), reason: z.string().trim().min(3).max(500) });
export const HoldReleaseSchema = z.object({ note: z.string().trim().min(3).max(500) });
export const HoldSchemaRow = z.object({ id: z.string(), memberName: z.string().nullable(), memberId: z.string().nullable(), bookingReference: z.string().nullable(), reason: z.string(), placedBy: z.string(), placedAt: z.string() });
export type HoldRow = z.infer<typeof HoldSchemaRow>;

export const STAFF_MEMBER_FIELDS = z.object({
  userId: z.string(), enrolmentId: z.string(), programme: z.enum(PROGRAMMES), displayName: z.string(), memberId: z.string().nullable(), login: z.string(),
  status: z.enum(ENROLMENT_STATUSES), via: z.string(), createdAt: z.string(), appliedBy: z.string().nullable(), appliedById: z.string().nullable(),
  sponsor: SponsorSchema.nullable(), agreementVersion: z.number().int().nullable(), kyc: z.enum(KYC_STATUSES).nullable(), kycLast4: z.string().nullable(),
  introduced: z.number().int(), credited: z.number().int(), profile: z.record(z.string(), z.unknown()), declarations: z.record(z.string(), z.unknown()),
  decisionNote: z.string().nullable(),
});
export type StaffMember = z.infer<typeof STAFF_MEMBER_FIELDS>;

export const DISPUTE_SUBJECTS = ['credit', 'missing_sale', 'eligibility', 'work', 'fee', 'other'] as const;
export const DISPUTE_SUBJECT_WORDS: Record<(typeof DISPUTE_SUBJECTS)[number], string> = {
  credit: 'A credited booking', missing_sale: 'A booking I think is missing', eligibility: 'Why a sale is not eligible', work: 'An assignment', fee: 'A work fee', other: 'Something else',
};
export const DisputeCreateSchema = z.object({
  programme: z.enum(PROGRAMMES), subject: z.enum(DISPUTE_SUBJECTS), saleId: z.string().uuid().optional(), assignmentId: z.string().uuid().optional(),
  bookingReference: z.string().trim().toUpperCase().max(20).default(''), message: z.string().trim().min(5, 'Please describe the question (5 characters or more).').max(2000),
});
export const DisputeAnswerSchema = z.object({ answer: z.string().trim().min(3).max(2000), close: z.boolean().default(true) });
export const DisputeSchema = z.object({
  id: z.string(), number: z.string(), programme: z.enum(PROGRAMMES), subject: z.enum(DISPUTE_SUBJECTS), bookingReference: z.string(), assignmentNumber: z.string().nullable(),
  message: z.string(), status: z.enum(['open', 'answered', 'closed']), answer: z.string().nullable(), answeredAt: z.string().nullable(), createdAt: z.string(),
  raisedBy: z.string().optional(), raisedById: z.string().optional(), bookingId: z.string().nullable().optional(),
});
export type Dispute = z.infer<typeof DisputeSchema>;

export const WORK_STATUSES = ['offered', 'declined', 'in_progress', 'submitted', 'revision', 'completed', 'approved', 'fee_rejected', 'cancelled'] as const;
export type WorkStatus = (typeof WORK_STATUSES)[number];
export const WORK_STATUS_WORDS: Record<WorkStatus, string> = {
  offered: 'Offered, waiting for your answer', declined: 'Declined', in_progress: 'In progress', submitted: 'Submitted for review', revision: 'Changes asked',
  completed: 'Work accepted, fee waiting for approval', approved: 'Fee approved', fee_rejected: 'Fee not approved', cancelled: 'Cancelled',
};
export const WorkEventSchema = z.object({ kind: z.string(), note: z.string(), evidence: z.string(), actor: z.string().nullable(), at: z.string(), details: z.record(z.string(), z.unknown()) });
export const WorkAssignmentSchema = z.object({
  id: z.string(), number: z.string(), freelancerId: z.string(), freelancerName: z.string(), title: z.string(), scope: z.string(), fee: z.number(), dueDate: z.string().nullable(),
  bookingReference: z.string().nullable(), tourTitle: z.string().nullable(), status: z.enum(WORK_STATUSES), createdBy: z.string(), createdById: z.string(),
  reviewedById: z.string().nullable(), createdAt: z.string(), feeDecidedAt: z.string().nullable(), test: z.boolean().default(false), events: z.array(WorkEventSchema),
});
export type WorkAssignment = z.infer<typeof WorkAssignmentSchema>;
export const WorkCreateSchema = z.object({
  freelancerId: z.string().uuid(), title: z.string().trim().min(3).max(120), scope: z.string().trim().min(5).max(4000), fee: z.number().int().min(0).max(100_000_000),
  dueDate: z.string().regex(/^$|^\d{4}-\d{2}-\d{2}$/).default(''), bookingReference: z.string().trim().toUpperCase().max(20).default(''),
  /** Only to try the system: the fee is test money and can never be paid for real (0.29.0). */
  test: z.boolean().default(false),
});
export const WorkChangeSchema = z.object({
  title: z.string().trim().min(3).max(120), scope: z.string().trim().min(5).max(4000), fee: z.number().int().min(0).max(100_000_000),
  dueDate: z.string().regex(/^$|^\d{4}-\d{2}-\d{2}$/).default(''), reason: z.string().trim().min(3).max(500),
});
export const WorkRespondSchema = z.object({ action: z.enum(['accept', 'decline']), note: z.string().trim().max(500).default('') });
export const WorkSubmitSchema = z.object({ note: z.string().trim().min(3).max(2000), evidence: z.string().trim().max(500).default('') });
export const WorkReviewSchema = z.object({ action: z.enum(['complete', 'revision']), note: z.string().trim().min(3).max(1000) });
export const WorkCancelSchema = z.object({ reason: z.string().trim().min(3).max(500) });
export const FeeStatementSchema = z.array(z.object({ month: z.string(), approved: z.number().int(), total: z.number(), waiting: z.number().int(), waitingTotal: z.number() }));
export type FeeStatement = z.infer<typeof FeeStatementSchema>;
