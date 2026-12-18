/**
 * Shared reads for the Member and Freelancer programmes (0.24.0, DEC-34): the programme settings, finding an active
 * Member by Member ID or share code, and masking a customer's name for a Member's screen.
 * An active Member holds the member role, has an active account and is not suspended. Suspended Members' links and
 * IDs credit nothing new.
 * Must never: return more about a Member than id, name and Member ID, or a customer's full name to a Member.
 * Consumers: AttributionService, ProgrammeService, WorkService, ShareService.
 */
import type { Pool, PoolClient } from 'pg';
import { DEFAULT_PROGRAMME_SETTINGS, PROGRAMME_SETTING_KEYS, PROGRAMME_SETTING_SCHEMAS, type ProgrammeSettingKey, type ProgrammeSettings } from '@c369/contracts';

export async function loadProgrammeSettings(q: Pool | PoolClient): Promise<ProgrammeSettings> {
  const { rows } = await q.query('SELECT key, value FROM programme_setting');
  const out: Record<string, unknown> = { ...DEFAULT_PROGRAMME_SETTINGS };
  for (const r of rows) {
    if (!(PROGRAMME_SETTING_KEYS as string[]).includes(r.key)) continue;
    const parsed = PROGRAMME_SETTING_SCHEMAS[r.key as ProgrammeSettingKey].safeParse(r.value);
    if (parsed.success) out[r.key] = parsed.data;
  }
  return out as unknown as ProgrammeSettings;
}

/** SQL condition: the account u is an active Member right now. */
export const ACTIVE_MEMBER = `u.status = 'active' AND EXISTS (SELECT 1 FROM user_role r WHERE r.user_id = u.id AND r.role_code = 'member')
  AND NOT EXISTS (SELECT 1 FROM programme_enrolment e WHERE e.user_id = u.id AND e.programme = 'member' AND e.status = 'suspended')`;

export interface MemberRef {
  id: string;
  name: string;
  memberId: string | null;
}

/** A Member by Member ID (M000123) or share code (8 letters and digits); active ones only unless `any`. */
export async function findMember(q: Pool | PoolClient, code: string, any = false): Promise<MemberRef | null> {
  const raw = code.trim();
  if (!raw) return null;
  const upper = raw.toUpperCase();
  const lower = raw.toLowerCase();
  const where = /^M[0-9]{6,}$/.test(upper) ? 'u.member_code = $1' : /^[a-z0-9]{8}$/.test(lower) ? 'u.id = (SELECT user_id FROM share_code WHERE code = $1)' : null;
  if (!where) return null;
  const { rows } = await q.query(
    `SELECT u.id, u.display_name, u.member_code FROM app_user u WHERE ${where} ${any ? `AND EXISTS (SELECT 1 FROM programme_enrolment e WHERE e.user_id = u.id AND e.programme = 'member')` : `AND ${ACTIVE_MEMBER}`}`,
    [where.startsWith('u.member_code') ? upper : lower],
  );
  return rows[0] ? { id: rows[0].id, name: rows[0].display_name, memberId: rows[0].member_code } : null;
}

export async function memberActive(q: Pool | PoolClient, userId: string): Promise<boolean> {
  const { rowCount } = await q.query(`SELECT 1 FROM app_user u WHERE u.id = $1 AND ${ACTIVE_MEMBER}`, [userId]);
  return !!rowCount;
}

/** "Asha Rao" → "A. R."; a Member sees initials only. */
export function initials(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  return parts.length ? parts.slice(0, 3).map((p) => `${p[0]!.toUpperCase()}.`).join(' ') : 'Customer';
}

/** The statement month (YYYY-MM) of a UTC timestamp, in Asia/Kolkata as shown to people (AGENTS.md §5). */
export function istMonth(iso: string): string {
  return new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).slice(0, 7);
}
