/**
 * Who can be paid how much, and why not (0.29.0, DEC-40).
 * Owed: commission entries and approved work fees that no live payout covers. Member entries are paid once their month is
 * closed; if a sale went down again in an open month, that is taken off at once. A sale on hold or under review stays out, but
 * never when it lowers the amount. So a payment can never be more than what the ledger says we owe.
 * Must never: count test and real money together, count a source another live payout holds, or read enrolment or recruits as
 *   a reason to pay.
 * Consumers: PayoutService, PayeeService (the person's own page).
 */
import type { FinanceSettings, PayableRow, PayoutProgramme } from '@c369/contracts';
import { inr } from '../payments/books';
import type { Q } from './finance.common';

export type Source = { id: string; amount: number };
export type Payable = PayableRow & { accountId: string | null; last4: string | null; sources: Source[] };

/** batchId: treat what that batch holds as free, to check it again before release. */
const MEMBER = `
  WITH free AS (
    SELECT e.id, e.member_id, e.booking_id, e.test, e.amount, EXISTS (SELECT 1 FROM commission_month_close k WHERE k.month = e.month AND k.status = 'closed') AS closed
      FROM commission_entry e
     WHERE ($1::uuid IS NULL OR e.member_id = $1)
       AND NOT EXISTS (SELECT 1 FROM payout_source s JOIN payout_item i ON i.id = s.item_id WHERE s.commission_entry_id = e.id AND s.active AND i.batch_id IS DISTINCT FROM $2::uuid)),
  sale AS (
    SELECT member_id, booking_id, test, coalesce(sum(amount) FILTER (WHERE closed), 0)::bigint AS done, coalesce(sum(amount) FILTER (WHERE NOT closed), 0)::bigint AS open FROM free GROUP BY 1, 2, 3),
  judged AS (
    SELECT s.*, s.done + least(s.open, 0) AS amount,
           (EXISTS (SELECT 1 FROM programme_hold h WHERE h.booking_id = s.booking_id AND h.released_at IS NULL)
            OR (SELECT x.state FROM attribution_eligibility x WHERE x.booking_id = s.booking_id ORDER BY x.id DESC LIMIT 1) = 'held') AS held FROM sale s),
  picked AS (
    SELECT member_id, test, jsonb_agg(jsonb_build_array(f.id::text, f.amount)) AS sources FROM free f JOIN judged g USING (member_id, booking_id, test)
     WHERE (NOT g.held OR g.amount <= 0) AND (f.closed OR g.open < 0) GROUP BY 1, 2)
  SELECT j.member_id AS user_id, j.test, sum(j.amount) FILTER (WHERE NOT j.held OR j.amount <= 0) AS amount, sum(j.amount) FILTER (WHERE j.held AND j.amount > 0) AS held, sum(greatest(j.open, 0)) AS later, p.sources
    FROM judged j LEFT JOIN picked p USING (member_id, test) GROUP BY 1, 2, p.sources`;
const FREELANCER = `
  SELECT w.freelancer_id AS user_id, w.test, sum(w.fee) AS amount, 0 AS held, 0 AS later, jsonb_agg(jsonb_build_array(w.id::text, w.fee)) AS sources FROM work_assignment w
   WHERE w.status = 'approved' AND w.fee > 0 AND ($1::uuid IS NULL OR w.freelancer_id = $1)
     AND NOT EXISTS (SELECT 1 FROM payout_source s JOIN payout_item i ON i.id = s.item_id WHERE s.work_assignment_id = w.id AND s.active AND i.batch_id IS DISTINCT FROM $2::uuid)
   GROUP BY 1, 2`;

export async function loadPayables(q: Q, programme: PayoutProgramme, s: FinanceSettings, only: { userId?: string; batchId?: string } = {}): Promise<Payable[]> {
  const { rows } = await q.query(programme === 'member' ? MEMBER : FREELANCER, [only.userId ?? null, only.batchId ?? null]);
  const who = await q.query(
    `SELECT u.id, u.display_name, u.member_code, u.status,
            EXISTS (SELECT 1 FROM programme_enrolment e WHERE e.user_id = u.id AND e.programme = $2 AND e.status = 'suspended') AS suspended,
            EXISTS (SELECT 1 FROM programme_hold h WHERE h.member_id = u.id AND h.released_at IS NULL) AS held,
            (SELECT k.status FROM programme_kyc k WHERE k.user_id = u.id) AS kyc,
            EXISTS (SELECT 1 FROM payout_bank_line l JOIN payout_item i ON i.id = l.item_id WHERE i.user_id = u.id AND l.match_status <> 'matched' AND l.resolved_at IS NULL) AS mismatch,
            EXISTS (SELECT 1 FROM payee_account w WHERE w.user_id = u.id AND w.status = 'submitted') AS changing,
            a.id AS account_id, a.last4, a.usable_from, a.usable_from > now() AS too_new,
            (SELECT i.status IN ('failed', 'returned') AND i.retry_by IS NULL FROM payout_item i WHERE i.account_id = a.id AND i.status NOT IN ('waiting', 'skipped') ORDER BY i.submitted_at DESC LIMIT 1) AS refused
       FROM app_user u LEFT JOIN payee_account a ON a.user_id = u.id AND a.status = 'verified' WHERE u.id = ANY($1)`,
    [rows.map((r) => r.user_id), programme],
  );
  const people = new Map(who.rows.map((r) => [r.id, r]));
  return rows
    .map((r): Payable => {
      const p = people.get(r.user_id)!;
      const amount = Number(r.amount ?? 0);
      const blocked = p.held ? 'On hold by the compliance team'
        : p.status !== 'active' || p.suspended ? 'The account is not active'
        : p.mismatch ? 'A line on the bank statement does not fit their last payout'
        : s.payout_needs_kyc && p.kyc !== 'verified' ? 'KYC is not verified'
        : p.changing ? 'New bank details wait to be checked'
        : !p.account_id ? 'No verified bank details'
        : p.too_new ? `New bank details can be used from ${p.usable_from.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long' })}`
        : p.refused ? 'The last payout to this account did not arrive'
        : amount <= 0 ? 'Nothing to pay now'
        : amount < s.payout_min_paise ? `Less than the smallest payout of ${inr(s.payout_min_paise)}`
        : null;
      return {
        userId: r.user_id, name: p.display_name, memberCode: p.member_code, programme, test: r.test, amount, held: Number(r.held ?? 0), later: Number(r.later ?? 0), blocked,
        accountId: p.account_id, last4: p.last4, sources: (r.sources ?? []).map(([id, n]: [string, number]) => ({ id, amount: Number(n) })),
      };
    })
    .filter((r) => r.amount || r.held || r.later)
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
}
