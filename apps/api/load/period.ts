/**
 * Load check for one month (0.29.0, DEC-40; the build plan asks for 50,000 eligible lines). One real sale is made through the
 * public routes and copied in the test database until there are 50,000 commission lines for 2,000 Members. The normal code then
 * posts, closes, prepares, approves, releases, sends, confirms and reconciles them, and the totals are checked by arithmetic.
 * It also times public quotes and holds.
 * Must never: run as part of npm test (it takes about a minute) or outside a test database.
 * Run: cd apps/api && npx tsc -p tsconfig.json && TEST_DATABASE_URL=... node dist-test/load/period.js [sales]
 */
import assert from 'node:assert/strict';
import type { LedgerDesk, PayoutDesk } from '@c369/contracts';
import { LedgerService } from '../src/finance/ledger.service';
import { PayoutService } from '../src/finance/payout.service';
import { seal } from '../src/identity/mfa';
import { client, testConfig } from '../test/helpers';
import { R, World, inDays, ok } from '../test/sales';

const SALES = Number(process.argv[2] ?? 12_500);
const GROUPS = 500; // sponsor lines of four Members
const F = '/api/admin/finance';
const out = (what: string, value: string) => console.log(`${what.padEnd(52)} ${value}`);
async function timed<T>(what: string, run: () => Promise<T>): Promise<T> {
  const t = performance.now();
  const r = await run();
  out(what, `${((performance.now() - t) / 1000).toFixed(1)} s`);
  return r;
}

async function main(): Promise<void> {
  const w = await World.start();
  try {
    const releaser = (await w.person('rel.load', ['payout_releaser'])).c;
    const codes = await w.twoStep(releaser);
    await ok(releaser.call('POST', '/api/access/activation', { hours: 8, reason: 'load check', code: codes[0] }));
    const owner = (await w.person('own.load', ['owner'])).c; // a batch this large is above everyone else's limit
    await w.twoStep(owner);
    const { id } = await w.sale();
    await timed('(Copying the sale)', () => copy(w, id));
    const lines = Number((await w.pool.query('SELECT count(*) AS n FROM commission_entry')).rows[0].n);
    out('Commission lines / Members / sales', `${lines} / ${GROUPS * 4} / ${SALES}`);

    await timed('Eligibility and commission sweep, nothing new', () => w.award());
    assert.equal(Number((await w.pool.query('SELECT count(*) AS n FROM commission_entry')).rows[0].n), lines, 'a replay of the sweep awards nothing');
    await timed('Post every line and payment to the ledger', () => w.app.get(LedgerService).sweep());
    await timed('Close the month (two people)', () => w.lastMonth(1));
    const b = await timed('Prepare one batch', () => ok(w.finance.call('POST', `${F}/batches`, { programme: 'member', test: true, note: 'Load check' }), 201));
    await timed('Approve', () => ok(owner.call('POST', `${F}/batches/${b.id}/decision`, { approve: true, note: 'Load check' })));
    await timed('Release', () => ok(releaser.call('POST', `${F}/batches/${b.id}/release`, { note: 'Released' })));
    const open = async () => Number((await w.pool.query(`SELECT count(*) AS n FROM payout_item WHERE status = 'submitted'`)).rows[0].n);
    await timed('Send every payout and hear back', async () => {
      for (let i = 0; i < 500 && (await open()); i++) {
        await w.pool.query(`UPDATE payout_item SET next_attempt_at = now() WHERE status = 'submitted'`);
        await w.app.get(PayoutService).processDue();
      }
    });
    await timed('Import the bank statement', () => ok(w.finance.call('POST', `${F}/statement`, { from: inDays(-1), to: inDays(1) })));
    const ledger: LedgerDesk = await timed('Open the ledger with every check', () => ok(w.finance.call('GET', `${F}/ledger?month=`)));
    const desk: PayoutDesk = await timed('Open Payouts', () => ok(w.finance.call('GET', `${F}/payouts`)));

    // The independent check: arithmetic, not the code under test.
    const expected = SALES * (1_000 + 250 + 100 + 50) * R;
    const t = (await w.pool.query(`SELECT count(*)::int AS n, sum(net)::bigint AS net, count(*) FILTER (WHERE status = 'settled')::int AS settled FROM payout_item`)).rows[0];
    assert.deepEqual([t.n, t.settled, Number(t.net)], [GROUPS * 4, GROUPS * 4, expected]);
    const bal = (a: string) => ledger.balances.find((x) => x.account === a)!.testBalance;
    assert.deepEqual([bal('commission'), bal('member_payable'), bal('payout_clearing'), bal('bank')], [expected, 0, 0, -expected]);
    assert.deepEqual(ledger.checks.filter((c) => c.level === 'difference'), []);
    assert.ok(desk.batches.length === 1);
    out('Paid, by arithmetic and by the ledger', `₹${(expected / R).toLocaleString('en-IN')}, no difference`);
    await selling(w);
  } finally {
    await w.stop();
  }
}

/** Copies the sale and its four Members; foreign keys and append-only guards are off only for this. */
async function copy(w: World, id: string): Promise<void> {
  const sealed = seal(testConfig().dataKey!, '123456784444');
  const ids = w.members.map((m) => m.id);
  const c = await w.pool.connect();
  const clone = (table: string, from: string, change: string, where: string) =>
    c.query(`INSERT INTO ${table} SELECT r.* FROM ${table} t, ${from}, LATERAL jsonb_populate_record(NULL::${table}, to_jsonb(t) || jsonb_build_object(${change})) r WHERE ${where}`);
  try {
    await c.query('SET session_replication_role = replica');
    await c.query(`CREATE TEMP TABLE person AS SELECT g, i, CASE WHEN g = 0 THEN ($1::uuid[])[i] ELSE gen_random_uuid() END AS id, ($1::uuid[])[i] AS old FROM generate_series(0, ${GROUPS - 1}) g, generate_series(1, 4) i`, [ids]);
    await c.query(`CREATE TEMP TABLE sale AS SELECT n, n % ${GROUPS} AS g, gen_random_uuid() AS booking, gen_random_uuid() AS quote, nextval('attribution_eligibility_id_seq') AS elig, nextval('commission_calculation_id_seq') AS calc FROM generate_series(1, ${SALES - 1}) n`);
    await c.query('CREATE INDEX ON person (g, old); ANALYZE person; ANALYZE sale');
    await clone('app_user', 'person p', `'id', p.id, 'username', 'load' || p.g || 'x' || p.i, 'member_code', 'M' || (900000 + p.g * 4 + p.i), 'email', NULL, 'mobile', NULL`, 't.id = p.old AND p.g > 0');
    await clone('user_role', 'person p', `'user_id', p.id`, 't.user_id = p.old AND p.g > 0');
    await clone('member_sponsor', 'person p, person s', `'id', nextval('member_sponsor_id_seq'), 'member_id', p.id, 'sponsor_id', s.id`, 't.member_id = p.old AND t.sponsor_id = s.old AND s.g = p.g AND p.g > 0');
    await clone('quote', 'sale s', `'id', s.quote`, `t.id = (SELECT quote_id FROM booking WHERE id = '${id}')`);
    await clone('booking', 'sale s', `'id', s.booking, 'quote_id', s.quote, 'reference', 'LOAD-' || s.n`, `t.id = '${id}'`);
    await clone('payment', 'sale s', `'id', gen_random_uuid(), 'booking_id', s.booking, 'provider_order_id', 'load_' || s.n, 'provider_payment_id', 'loadp_' || s.n`, `t.booking_id = '${id}'`);
    const member = (col: string) => `'${col}', (SELECT p.id FROM person p WHERE p.g = s.g AND p.old = t.${col})`;
    await clone('sale_attribution', 'sale s', `'id', gen_random_uuid(), 'booking_id', s.booking, ${member('member_id')}`, `t.booking_id = '${id}'`);
    await clone('attribution_eligibility', 'sale s', `'id', s.elig, 'booking_id', s.booking, ${member('member_id')}`, `t.id = (SELECT max(id) FROM attribution_eligibility WHERE booking_id = '${id}')`);
    await clone('booking_commission', 'sale s', `'booking_id', s.booking`, `t.booking_id = '${id}'`);
    await clone('commission_calculation', 'sale s', `'id', s.calc, 'eligibility_id', s.elig, 'booking_id', s.booking, ${member('member_id')}`, `t.booking_id = '${id}'`);
    await clone('commission_entry', 'sale s', `'id', nextval('commission_entry_id_seq'), 'calculation_id', s.calc, 'booking_id', s.booking, ${member('member_id')}`, `t.booking_id = '${id}'`);
    await c.query(
      `INSERT INTO payee_account (user_id, holder_name, number_sealed, last4, ifsc, fingerprint, status, decided_by, decided_at, usable_from) SELECT p.id, 'Load Check', $1, '4444', 'HDFC0001234', 'load', 'verified', gen_random_uuid(), now(), now() - interval '1 day' FROM person p`,
      [sealed],
    );
    await c.query(`INSERT INTO programme_kyc (user_id, pan_sealed, pan_last4, name_on_pan, status) SELECT id, 'x', '123A', 'Load Check', 'verified' FROM person`);
    await c.query('ANALYZE');
  } finally {
    await c.query('SET session_replication_role = DEFAULT');
    c.release();
  }
}

/** Public quotes and holds at the same time. */
async function selling(w: World): Promise<void> {
  const d = await ok(w.desk.call('POST', `/api/admin/tours/${w.tourId}/departures`, { startDate: inDays(200), endDate: inDays(203), seatsTotal: 900, roomsTotal: 450, supplement: 0 }), 201);
  const departureId = d.departures.find((x: { startDate: string }) => x.startDate === inDays(200)).id;
  const times: number[] = [];
  const t = performance.now();
  await Promise.all(Array.from({ length: 20 }, async () => {
    for (let i = 0; i < 20; i++) {
      const g = client(w.base);
      const s = performance.now();
      const q = await ok(g.call('POST', '/api/quotes', { departureId, adults: 2, rooms: { double: 1 } }), 201);
      await ok(g.call('POST', '/api/holds', { quoteId: q.id }), 201);
      times.push(performance.now() - s);
    }
  }));
  times.sort((a, b) => a - b);
  out('Quote and hold, 400 on one departure, 20 at a time', `${Math.round(400 / ((performance.now() - t) / 1000))} a second, 95% under ${Math.round(times[379]!)} ms`);
}

void main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
