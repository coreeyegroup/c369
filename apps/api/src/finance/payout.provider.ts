/**
 * The payout company adapter (0.29.0, DEC-40). PayoutService only knows this interface, so a real company (RazorpayX,
 * Cashfree Payouts, a bank's file upload) is one new class. It follows what they share: one payment per key of ours, a
 * question by key before any retry, and a statement that settles or returns a payment later.
 * SandboxPayouts plays the company inside our database so each path can be tried: an account number ending 0001 is refused,
 * 0002 is paid and then comes back, 0003 is paid but the answer is lost, anything else is paid.
 * Must never: be marked live here, keep or log an account number, or be given live credentials without the owner's approval
 * (AGENTS.md §4 rule 7).
 * Consumers: PayoutService, AppModule.
 */
import { randomInt } from 'node:crypto';
import { ServiceUnavailableException } from '@nestjs/common';
import type { Pool } from 'pg';

export const PAYOUT_PROVIDER = Symbol('PAYOUT_PROVIDER');

/** failed is a final "no" from the company; unknown means it never heard of the key, so sending again is safe. */
export interface PayoutResult {
  status: 'processed' | 'pending' | 'failed' | 'unknown';
  ref: string | null;
  error?: string;
}
export interface StatementLine {
  lineId: string;
  kind: 'payout' | 'return';
  key: string;
  bankRef: string;
  amount: number;
  bookedOn: string;
}
export interface PayoutProvider {
  readonly name: string;
  /** True only for a company that moves real money. No such adapter exists in this release. */
  readonly live: boolean;
  /** Pays once per key; a repeat answers with the first result. May throw when no answer came. */
  send(p: { key: string; amount: number; holder: string; accountNumber: string; ifsc: string; narration: string }): Promise<PayoutResult>;
  fetch(key: string): Promise<PayoutResult>;
  /** Payouts and returns on the bank statement between two India dates, inclusive. */
  statement(from: string, to: string): Promise<StatementLine[]>;
}

export class SandboxPayouts implements PayoutProvider {
  readonly name = 'sandbox';
  readonly live = false;
  constructor(private readonly pool: Pool) {}

  async send(p: { key: string; amount: number; accountNumber: string }): Promise<PayoutResult> {
    const end = p.accountNumber.slice(-4);
    const error = end === '0001' ? 'The bank refused this account (sandbox).' : null;
    const made = await this.pool.query(
      `INSERT INTO sandbox_payout (key, ref, amount, status, error, bank_ref, returned) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (key) DO NOTHING`,
      [p.key, `sbx_pout_${p.key.slice(0, 13)}`, p.amount, error ? 'failed' : 'processed', error, error ? null : `SBXUTR${randomInt(1e9, 1e10)}`, end === '0002'],
    );
    if (made.rowCount && end === '0003') throw new Error('No answer from the payout company (sandbox).');
    return this.fetch(p.key);
  }
  async fetch(key: string): Promise<PayoutResult> {
    const r = (await this.pool.query('SELECT ref, status, error FROM sandbox_payout WHERE key = $1', [key])).rows[0];
    return r ? { status: r.status, ref: r.ref, error: r.error ?? undefined } : { status: 'unknown', ref: null };
  }
  async statement(from: string, to: string): Promise<StatementLine[]> {
    const { rows } = await this.pool.query(
      `SELECT *, to_char(created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day FROM sandbox_payout WHERE status = 'processed' AND (created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1::date AND $2::date ORDER BY created_at`,
      [from, to],
    );
    return rows.flatMap((r) => {
      const line: StatementLine = { lineId: `${r.ref}:out`, kind: 'payout', key: r.key, bankRef: r.bank_ref, amount: Number(r.amount), bookedOn: r.day };
      return r.returned ? [line, { ...line, lineId: `${r.ref}:back`, kind: 'return' as const }] : [line];
    });
  }
}

/** PAYOUT_PROVIDER=off: nothing is sent. */
export const offPayouts: PayoutProvider = {
  name: 'off',
  live: false,
  send: async () => {
    throw new ServiceUnavailableException('Payouts are off on this server.');
  },
  fetch: async () => ({ status: 'unknown', ref: null }),
  statement: async () => [],
};
