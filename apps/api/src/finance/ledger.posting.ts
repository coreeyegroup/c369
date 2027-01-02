/**
 * Turns evidence into journals (0.29.0, DEC-40): every payment, refund, lost chargeback, matched settlement, commission
 * entry, approved work fee, verified supplier entry, supplier recovery and payout event becomes one balanced journal.
 * Each has a key made from its evidence, so running this again, or twice at once, adds nothing.
 * What a person owes us back (a refund after payment) is kept apart from what we owe them; one of the two is always zero.
 * Customer money stays "Received from customers" until a person's journal recognises it, because whether LinkUp369 sells or
 * only arranges a tour decides the amount, and that is the CA's decision.
 * Must never: change evidence, write a journal without it, use floating point, or know an enrolment or a recruit.
 * Consumers: LedgerService.
 */
import type { PoolClient } from 'pg';
import { istMonth } from '../programme/programme.common';
import { LEDGER_LOCK, thisMonth } from './finance.common';

type Row = { source: string; id: string; key: string; at: Date; test: boolean; party: string | null; a: string; b: string; c: string; x: string; memo: string };
type Line = [account: string, debit: number, party?: string | null];

const TEST_BOOKING = (id: string) => `EXISTS (SELECT 1 FROM payment tp WHERE tp.booking_id = ${id} AND tp.status = 'captured' AND tp.provider = 'sandbox')`;
const money = (provider: string) => `CASE WHEN ${provider} = 'offline' THEN 'bank' ELSE 'provider_clearing' END`;
const NOON = (day: string) => `(${day} + time '12:00') AT TIME ZONE 'Asia/Kolkata'`;

/** Evidence without a journal. rank puts earnings before the payouts that pay them. */
const PENDING = `
  SELECT * FROM (
    SELECT 1 AS rank, 'commission' AS source, e.id::text AS id, 'commission:' || e.id AS key, e.at, e.test, e.member_id AS party, e.amount AS a, 0::bigint AS b, 0::bigint AS c, e.kind AS x,
           'Commission, ' || b.reference AS memo, e.id AS ord
      FROM commission_entry e JOIN booking b ON b.id = e.booking_id
    UNION ALL
    SELECT 1, 'work_fee', w.id::text, 'work_fee:' || w.id, w.fee_decided_at, w.test, w.freelancer_id, w.fee, 0, 0, '', 'Work fee, ' || w.number, 0
      FROM work_assignment w WHERE w.status = 'approved' AND w.fee > 0
    UNION ALL
    SELECT 1, 'payment', p.id::text, 'payment:' || p.id, p.captured_at, p.provider = 'sandbox', NULL, p.captured_amount, 0, 0, ${money('p.provider')}, 'Payment, ' || b.reference, 0
      FROM payment p JOIN booking b ON b.id = p.booking_id WHERE p.status = 'captured'
    UNION ALL
    SELECT 1, 'refund', r.id::text, 'refund:' || r.id, r.completed_at, r.provider = 'sandbox', NULL, r.amount, 0, 0, ${money('r.provider')}, 'Refund, ' || b.reference, 0
      FROM refund r JOIN booking b ON b.id = r.booking_id WHERE r.status = 'succeeded'
    UNION ALL
    SELECT 1, 'chargeback', d.id::text, 'chargeback:' || d.id, coalesce(d.closed_at, d.opened_at), p.provider = 'sandbox', NULL, d.amount, 0, 0, '', 'Chargeback lost, ' || b.reference, 0
      FROM payment_dispute d JOIN payment p ON p.id = d.payment_id JOIN booking b ON b.id = d.booking_id WHERE d.status = 'lost'
    UNION ALL
    SELECT 1, 'settlement', s.id::text, 'settlement:' || s.id, ${NOON('s.settled_on')}, s.provider = 'sandbox', NULL, s.amount, s.fee, s.tax, s.kind, 'Settlement ' || s.settlement_id, 0
      FROM settlement_line s WHERE s.match_status = 'matched'
    UNION ALL
    SELECT 1, 'supplier_' || s.kind, s.id::text, 'supplier:' || s.id, ${NOON('s.dated')}, s.test, NULL, s.amount, 0, 0, '', (CASE s.kind WHEN 'bill' THEN 'Supplier bill ' ELSE 'Paid to supplier ' END) || s.reference || ', ' || u.name, 0
      FROM supplier_entry s JOIN supplier u ON u.id = s.supplier_id WHERE s.status = 'verified'
    UNION ALL
    SELECT 1, 'supplier_recovery', r.id::text, 'supplier_recovery:' || r.id || ':' || g.n + 1, r.updated_at, ${TEST_BOOKING('r.booking_id')}, NULL, r.recovered - g.posted, 0, 0, '', 'Recovered from supplier, ' || b.reference, 0
      FROM supplier_recovery r JOIN booking b ON b.id = r.booking_id
      JOIN LATERAL (SELECT count(*) AS n, coalesce(sum(l.debit - l.credit), 0)::bigint AS posted FROM journal j JOIN journal_line l ON l.journal_id = j.id AND l.account = 'bank' WHERE j.source_type = 'supplier_recovery' AND j.source_id = r.id::text) g ON true
      WHERE r.recovered <> g.posted
    UNION ALL
    SELECT 2, 'payout_' || e.kind, i.id::text, 'payout_' || e.kind || ':' || i.id, e.at, k.test, i.user_id, i.gross, i.withheld, i.net, k.programme, 'Payout ' || k.number, e.id
      FROM payout_event e JOIN payout_item i ON i.id = e.item_id JOIN payout_batch k ON k.id = i.batch_id WHERE e.kind <> 'processed'
  ) v WHERE NOT EXISTS (SELECT 1 FROM journal j WHERE j.source_key = v.key)`;

/** Posts up to limit journals; call again until it returns 0. */
export async function postPending(c: PoolClient, limit = 5000): Promise<number> {
  await c.query(LEDGER_LOCK);
  const rows: Row[] = (await c.query(`${PENDING} ORDER BY rank, ord, at, key LIMIT $1`, [limit])).rows;
  if (!rows.length) return 0;
  const closed = new Set((await c.query(`SELECT month FROM ledger_period WHERE status = 'closed'`)).rows.map((r) => r.month));
  const owed = new Map<string, number>(); // per person and kind of money: positive we owe them, negative they owe us
  const parties = [...new Set(rows.filter((r) => r.party).map((r) => r.party))];
  const bal = await c.query(
    `SELECT l.party_id, j.test, sum(l.credit - l.debit) AS n FROM journal_line l JOIN journal j ON j.id = l.journal_id WHERE l.party_id = ANY($1) AND l.account IN ('member_payable', 'member_recovery') GROUP BY 1, 2`,
    [parties],
  );
  for (const r of bal.rows) owed.set(`${r.party_id}|${r.test}`, Number(r.n));

  /** Credits (positive) or debits a Member, settling what is open on the other side first. */
  const member = (r: Row, amount: number): Line[] => {
    const key = `${r.party}|${r.test}`;
    const was = owed.get(key) ?? 0;
    const now = was + amount;
    owed.set(key, now);
    return [['member_payable', Math.max(0, was) - Math.max(0, now), r.party], ['member_recovery', Math.max(0, -now) - Math.max(0, -was), r.party]];
  };
  const person = (r: Row, amount: number): Line[] => (r.x === 'freelancer' ? [['freelancer_payable', -amount, r.party]] : member(r, amount));
  const lines = (r: Row): Line[] => {
    const [a, b, n] = [Number(r.a), Number(r.b), Number(r.c)];
    switch (r.source) {
      case 'commission': return [['commission', a], ...member(r, a)];
      case 'work_fee': return [['work_fees', a], ['freelancer_payable', -a, r.party]];
      case 'payment': return [[r.x, a], ['customer_receipts', -a]];
      case 'refund': return [['customer_receipts', a], [r.x, -a]];
      case 'chargeback': return [['customer_receipts', a], ['provider_clearing', -a]];
      case 'settlement': return r.x === 'payment' ? [['bank', a - b - n], ['payment_fees', b], ['gst_on_fees', n], ['provider_clearing', -a]] : [['provider_clearing', a], ['bank', -a]];
      case 'supplier_bill': return [['supplier_cost', a], ['supplier_payable', -a]];
      case 'supplier_payment': return [['supplier_payable', a], ['bank', -a]];
      case 'supplier_recovery': return [['bank', a], ['supplier_cost', -a]];
      case 'payout_sent': return [...person(r, -a), ['tax_withheld', -b], ['payout_clearing', -n]];
      case 'payout_failed': return [...person(r, a), ['tax_withheld', b], ['payout_clearing', n]];
      case 'payout_settled': return [['payout_clearing', n], ['bank', -n]];
      case 'payout_returned': return [...person(r, a), ['tax_withheld', b], ['bank', n]];
      default: throw new Error(`no posting rule for ${r.source}`);
    }
  };

  const month = (at: Date) => {
    const m = istMonth(at.toISOString());
    return closed.has(m) ? thisMonth() : m;
  };
  const ins = await c.query(
    `INSERT INTO journal (source_type, source_id, source_key, occurred_at, month, test, memo)
     SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::timestamptz[], $5::text[], $6::boolean[], $7::text[]) RETURNING id, source_key`,
    [rows.map((r) => r.source), rows.map((r) => r.id), rows.map((r) => r.key), rows.map((r) => r.at), rows.map((r) => month(r.at)), rows.map((r) => r.test), rows.map((r) => r.memo)],
  );
  const ids = new Map(ins.rows.map((r) => [r.source_key, r.id]));
  const all = rows.flatMap((r) => lines(r).filter((l) => l[1] !== 0).map((l) => [ids.get(r.key), ...l] as const));
  await c.query(
    `INSERT INTO journal_line (journal_id, account, debit, credit, party_id) SELECT id, account, greatest(n, 0), greatest(-n, 0), party FROM unnest($1::bigint[], $2::text[], $3::bigint[], $4::uuid[]) AS x (id, account, n, party)`,
    [all.map((l) => l[0]), all.map((l) => l[1]), all.map((l) => l[2]), all.map((l) => l[3] ?? null)],
  );
  return rows.length;
}
