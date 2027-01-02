/**
 * Shared by the finance services (0.29.0, DEC-40): settings, months, CSV cells, and the two locks.
 * Lock order is always commission, then payouts, then ledger, so the jobs never wait for each other in a circle.
 * Must never: return a setting that does not fit its schema, or let a spreadsheet run a cell as a formula.
 * Consumers: LedgerService, PayoutService, PayeeService, OpsService.
 */
import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';
import { DEFAULT_FINANCE_SETTINGS, FINANCE_SETTING_KEYS, FINANCE_SETTING_SCHEMAS, type FinanceSettingKey, type FinanceSettings } from '@c369/contracts';
import { todayIst } from '../payments/money';

export type Q = Pool | PoolClient;
export const PAYOUT_LOCK = `SELECT pg_advisory_xact_lock(hashtextextended('c369.payouts', 0))`;
export const LEDGER_LOCK = `SELECT pg_advisory_xact_lock(hashtextextended('c369.ledger', 0))`;
export const thisMonth = () => todayIst().slice(0, 7);
export const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

export async function loadFinanceSettings(q: Q): Promise<FinanceSettings> {
  const { rows } = await q.query('SELECT key, value FROM finance_setting');
  const out: Record<string, unknown> = { ...DEFAULT_FINANCE_SETTINGS };
  for (const r of rows) {
    if (!(FINANCE_SETTING_KEYS as string[]).includes(r.key)) continue;
    const v = FINANCE_SETTING_SCHEMAS[r.key as FinanceSettingKey].safeParse(r.value);
    if (v.success) out[r.key] = v.data;
  }
  return out as unknown as FinanceSettings;
}

/** Locks a row that waits for a second person, and checks that it still waits and that the decider is someone else. */
export async function waitingRow(c: PoolClient, sql: string, id: string, waits: string, askedBy: string, by: string): Promise<Record<string, any>> {
  const r = (await c.query(sql, [id])).rows[0];
  if (!r) throw new NotFoundException('Not found.');
  if (r.status !== waits) throw new ConflictException('This is already decided.');
  if (r[askedBy] === by) throw new ForbiddenException('Someone other than the person who entered this must decide it.');
  return r;
}

export function csv(rows: (string | number | boolean | null)[][]): Buffer {
  const cell = (v: string | number | boolean | null) => {
    const s = v === null ? '' : String(v);
    const safe = typeof v === 'string' && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  return Buffer.from('\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n', 'utf8');
}
/** Paise as rupees with two decimals, exactly ("1234.50"). */
export const rupees = (p: number | bigint) => {
  const n = BigInt(p);
  const a = n < 0n ? -n : n;
  return `${n < 0n ? '-' : ''}${a / 100n}.${String(a % 100n).padStart(2, '0')}`;
};
