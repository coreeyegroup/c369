/**
 * Access policy (DEC-16): turns the permission rows a person holds into what they can use right now, under the
 * owner-configurable settings in access_setting. Pure functions plus one settings loader, so every endpoint and test
 * uses the same rules:
 * - two_step_required: those permissions are withheld while the person has two-step sign-in off;
 * - eligible mode (assignment mode, or the eligible_permissions setting): withheld unless activated now;
 * - scopes: which records a permission covers (all, own, region:X, branch:X);
 * - amount limits: per permission in a set version, and the Owner above owner_approval_above_paise.
 * Must never: grant anything not held, or treat a missing setting as "no rule" (defaults below apply).
 * Consumers: IdentityService.principal/accessFor, AccessService.
 */
import type { Pool, PoolClient } from 'pg';
import { ACCESS_SETTING_KEYS, ACCESS_SETTING_SCHEMAS, type AccessSettings } from '@c369/contracts';

/** The same values migration 0006 stores; used only if a row is missing. */
export const DEFAULT_SETTINGS: AccessSettings = {
  scope_levels: ['all', 'own'],
  owner_approval_above_paise: 5_000_000,
  owner_approval_permissions: ['refunds.approve', 'payouts.batch.approve'],
  eligible_permissions: ['payouts.batch.release'],
  activation_max_hours: 8,
  two_step_required: [], // filled from the catalogue by the migration; a missing row is reported by the settings screen
};

export async function loadSettings(q: Pool | PoolClient): Promise<AccessSettings> {
  const { rows } = await q.query('SELECT key, value FROM access_setting');
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const r of rows) {
    if (!(ACCESS_SETTING_KEYS as string[]).includes(r.key)) continue;
    const parsed = ACCESS_SETTING_SCHEMAS[r.key as keyof typeof ACCESS_SETTING_SCHEMAS].safeParse(r.value);
    if (parsed.success) out[r.key] = parsed.data;
  }
  return out as unknown as AccessSettings;
}

/** One row per (permission, where it comes from), as EFFECTIVE_SQL returns them. */
export interface HeldRow {
  code: string;
  source: string;
  scope: string;
  scope_ref: string | null;
  mode: string;
  limit_paise: string | number | null;
}

export interface Resolved {
  usable: string[];
  withheld: { code: string; why: 'two_step' | 'activation' }[];
  /** For each usable permission, the scopes it covers ("all" alone when any source covers all). */
  scopes: Record<string, string[]>;
  /** The rows usable now (an eligible source that is not activated is left out). */
  live: HeldRow[];
}

const scopeLabel = (r: HeldRow) => (r.scope === 'region' || r.scope === 'branch' ? `${r.scope}:${r.scope_ref}` : r.scope);

export function resolve(rows: HeldRow[], s: AccessSettings, ctx: { mfaEnabled: boolean; activeUntil: Date | null; now?: Date }): Resolved {
  const now = ctx.now ?? new Date();
  const active = ctx.activeUntil !== null && ctx.activeUntil > now;
  const byCode = new Map<string, HeldRow[]>();
  for (const r of rows) byCode.set(r.code, [...(byCode.get(r.code) ?? []), r]);
  const usable: string[] = [];
  const withheld: Resolved['withheld'] = [];
  const scopes: Record<string, string[]> = {};
  const liveRows: HeldRow[] = [];
  for (const [code, held] of [...byCode].sort(([a], [b]) => a.localeCompare(b))) {
    if (s.two_step_required.includes(code) && !ctx.mfaEnabled) {
      withheld.push({ code, why: 'two_step' });
      continue;
    }
    const live = held.filter((r) => active || (r.mode !== 'eligible' && !s.eligible_permissions.includes(code)));
    if (!live.length) {
      withheld.push({ code, why: 'activation' });
      continue;
    }
    usable.push(code);
    liveRows.push(...live);
    const labels = [...new Set(live.map(scopeLabel))].sort();
    scopes[code] = labels.includes('all') ? ['all'] : labels;
  }
  return { usable, withheld, scopes, live: liveRows };
}

/** Whether a scope list covers a record. Records without a region/branch/owner are covered only by "all". */
export function inScope(scopes: string[] | undefined, userId: string, record: { region?: string | null; branch?: string | null; ownerId?: string | null }): boolean {
  for (const sc of scopes ?? []) {
    if (sc === 'all') return true;
    if (sc === 'own' && record.ownerId && record.ownerId === userId) return true;
    if (sc.startsWith('region:') && record.region && sc.slice(7) === record.region) return true;
    if (sc.startsWith('branch:') && record.branch && sc.slice(7) === record.branch) return true;
  }
  return false;
}

/**
 * Whether a person may act on an amount with a permission. Allowed when the permission is usable, some source usable
 * now (never an eligible source that is not activated) has no limit or a limit at or above the amount, and, for the Owner-threshold permissions above the threshold, the
 * person holds the Owner role.
 */
export function amountAllowed(
  code: string, amountPaise: number, rows: HeldRow[], resolved: Resolved, s: AccessSettings, isOwner: boolean,
): { allowed: true } | { allowed: false; reason: string } {
  if (!resolved.usable.includes(code)) return { allowed: false, reason: 'You do not hold this permission now.' };
  const limits = resolved.live.filter((r) => r.code === code).map((r) => (r.limit_paise === null ? Infinity : Number(r.limit_paise)));
  if (Math.max(...limits) < amountPaise) return { allowed: false, reason: 'The amount is above the limit of your permission set.' };
  if (s.owner_approval_permissions.includes(code) && amountPaise > s.owner_approval_above_paise && !isOwner) {
    return { allowed: false, reason: 'Above this amount the Owner must approve.' };
  }
  return { allowed: true };
}
