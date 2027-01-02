/**
 * Phase 6 exit evidence on a real database (DEC-40): a complete sandbox month is earned, closed, paid in a batch by three
 * people, confirmed by the bank statement and reconciled with no difference; a declined payout, a payout that comes back, a
 * lost answer followed by a late success, a refund after payment and a replay all end in the right balances.
 * Must never: need a real payout company, or send money.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { FinanceCheck, LedgerDesk, PayoutBatchRow, PayoutDesk } from '@c369/contracts';
import { LedgerService } from '../src/finance/ledger.service';
import { OpsService } from '../src/finance/ops.service';
import { PayoutService } from '../src/finance/payout.service';
import { skipNoDb } from './helpers';
import { type Client, PW, R, World, inDays, istMonthAt, ok } from './sales';

const F = '/api/admin/finance';

describe('Finance and payouts (PostgreSQL)', { skip: skipNoDb }, () => {
  let w: World;
  let releaser: Client, compliance: Client, owner: Client, freelancer: { id: string; c: Client };
  let first: { id: string; ref: string };

  before(async () => {
    w = await World.start();
    const rel = await w.person('rel.f', ['payout_releaser']);
    releaser = rel.c;
    const codes = await w.twoStep(releaser);
    await ok(releaser.call('POST', '/api/access/activation', { hours: 8, reason: 'release batches', code: codes[0] }));
    compliance = (await w.person('comp.f', ['compliance'])).c;
    await w.twoStep(compliance);
    owner = (await w.person('own.f', ['owner'])).c;
    await w.twoStep(owner);
    freelancer = await w.person('free.f', ['customer', 'freelancer'], 'Farah Freelance');
    await w.pool.query(`INSERT INTO programme_enrolment (user_id, programme, status, via) VALUES ($1, 'freelancer', 'active', 'existing') ON CONFLICT DO NOTHING`, [freelancer.id]);
  });
  after(() => w.stop());

  const set = (key: string, value: unknown) => ok(owner.call('PUT', `${F}/settings`, { key, value, reason: 'test setting' }));
  const payouts = async (c = w.finance): Promise<PayoutDesk> => ok(c.call('GET', `${F}/payouts`));
  const ledger = async (month = ''): Promise<LedgerDesk> => ok(w.finance.call('GET', `${F}/ledger?month=${month}`));
  const bal = (l: LedgerDesk, account: string) => l.balances.find((b) => b.account === account)!.testBalance / R;
  const differences = (l: LedgerDesk): FinanceCheck[] => l.checks.filter((c) => c.level === 'difference');
  const payable = async (i: number) => (await payouts()).payables.find((p) => p.userId === w.members[i]!.id && p.test);
  const giveBank = (c: Client, accountNumber: string, currentPassword = PW) => c.call('POST', '/api/me/payout-account', { holderName: 'As in bank', accountNumber, ifsc: 'hdfc0001234', currentPassword });
  async function bank(userId: string, c: Client, number: string) {
    await ok(giveBank(c, number));
    const a = (await payouts(compliance)).accounts!.find((x) => x.userId === userId && x.status === 'submitted')!;
    await ok(compliance.call('POST', `${F}/accounts/${a.id}/decision`, { approve: true, note: 'Cheque seen' }));
  }
  const prepare = (programme = 'member', test = true, by = w.finance) => by.call('POST', `${F}/batches`, { programme, test, note: 'Monthly payout' });
  async function approved(programme = 'member'): Promise<string> {
    const { id } = await ok(prepare(programme), 201);
    await ok(w.approver.call('POST', `${F}/batches/${id}/decision`, { approve: true, note: 'Checked against statements' }));
    return id;
  }
  const release = (id: string) => ok(releaser.call('POST', `${F}/batches/${id}/release`, { note: 'Released' }));
  const batch = async (id: string): Promise<PayoutBatchRow> => (await payouts()).batches.find((b) => b.id === id)!;
  const statuses = async (id: string) => Object.fromEntries((await batch(id)).items.map((i) => [w.members.findIndex((m) => m.id === i.userId), i.status]));
  const statement = () => ok(w.finance.call('POST', `${F}/statement`, { from: inDays(-1), to: inDays(1) }));
  /** Runs the payout worker as if its waiting time had passed. */
  const worker = async () => {
    await w.pool.query(`UPDATE payout_item SET next_attempt_at = now() WHERE status = 'submitted'`);
    await w.app.get(PayoutService).processDue();
  };

  it('posts every sale to a balanced ledger once, however often it runs', async () => {
    first = await w.sale();
    await w.sale();
    const svc = w.app.get(LedgerService);
    await Promise.all([svc.sweep(), svc.sweep(), svc.sweep()]);
    const n = (await w.pool.query('SELECT count(*)::int AS n FROM journal')).rows[0].n;
    assert.equal(n, 2 + 8, 'two payments and eight awards');
    assert.equal(await svc.sweep(), 0, 'a replay adds nothing');
    const l = await ledger();
    assert.deepEqual([bal(l, 'customer_receipts'), bal(l, 'provider_clearing'), bal(l, 'commission'), bal(l, 'member_payable')], [60_000, 60_000, 2_800, 2_800]);
    assert.ok(l.balances.every((b) => b.balance === 0), 'no real money anywhere');
    assert.deepEqual(differences(l), []);
  });

  it('the database refuses unbalanced, changed and late lines', async () => {
    const ins = `INSERT INTO journal (source_type, source_id, source_key, occurred_at, month, test, memo) VALUES ('payment', 'x', 'x:1', now(), $1, true, 'x')`;
    await assert.rejects(w.pool.query(ins, [istMonthAt(0)]), /does not balance/);
    await assert.rejects(w.pool.query('UPDATE journal_line SET debit = 1'), /append-only|not allowed|forbid/i);
    await assert.rejects(w.pool.query(`INSERT INTO journal_line (journal_id, account, debit) VALUES ((SELECT min(id) FROM journal), 'bank', 5)`), /takes no more lines/);
  });

  it('only people with a finance permission see finance; each duty is separate', async () => {
    for (const path of ['payouts', 'ledger']) assert.equal((await w.desk.call('GET', `${F}/${path}`)).status, 403);
    assert.equal((await w.members[0]!.c.call('GET', `${F}/payouts`)).status, 403);
    assert.equal((await prepare('member', true, w.approver)).status, 403);
    assert.equal((await payouts()).accounts, null, 'bank details are for the people who check them');
  });

  it('bank details: only when open, with the password, checked by someone else, flagged when shared, and after a wait', async () => {
    const m0 = w.members[0]!;
    assert.equal((await giveBank(m0.c, '111122223333')).status, 403, 'closed by default');
    await set('bank_details_collection', true);
    assert.equal((await giveBank(m0.c, '111122223333', 'wrong-pass')).status, 403);
    assert.equal((await giveBank(w.desk, '111122223333')).status, 403, 'not a Member or Freelancer');
    await ok(giveBank(m0.c, '111122223333'));
    await ok(giveBank(w.members[1]!.c, '111122223333'));
    const stored = (await w.pool.query('SELECT number_sealed, last4 FROM payee_account LIMIT 1')).rows[0];
    assert.ok(!stored.number_sealed.includes('111122223333'));
    const list = (await payouts(compliance)).accounts!;
    assert.deepEqual(list.map((a) => [a.last4, a.ifsc, a.sharedWith]), [['3333', 'HDFC0001234', 1], ['3333', 'HDFC0001234', 1]]);
    assert.ok(!JSON.stringify(list).includes('111122223333'));
    const a0 = list.find((a) => a.userId === m0.id)!;
    assert.equal((await w.finance.call('POST', `${F}/accounts/${a0.id}/reveal`, { note: 'check' })).status, 403);
    assert.equal((await ok(compliance.call('POST', `${F}/accounts/${a0.id}/reveal`, { note: 'Compare with cheque' }))).accountNumber, '111122223333');
    assert.equal((await w.pool.query(`SELECT count(*)::int AS n FROM audit_event WHERE action = 'payee.revealed'`)).rows[0].n, 1);
    await ok(compliance.call('POST', `${F}/accounts/${a0.id}/decision`, { approve: true, note: 'Cheque seen' }));
    await ok(compliance.call('POST', `${F}/accounts/${list.find((a) => a !== a0)!.id}/decision`, { approve: false, note: 'Same account as another Member' }));

    await w.lastMonth(1);
    assert.match((await payable(0))!.blocked!, /KYC/);
    await w.pool.query(`INSERT INTO programme_kyc (user_id, pan_sealed, pan_last4, name_on_pan, status) SELECT id, 'x', '234F', 'As in bank', 'verified' FROM app_user WHERE username LIKE 'mem.c%' OR username = 'free.f'`);
    assert.match((await payable(0))!.blocked!, /New bank details/);
    await w.pool.query(`UPDATE payee_account SET usable_from = now()`);
    assert.equal((await payable(0))!.blocked, null);
    assert.match((await payable(1))!.blocked!, /bank details/i);
    await set('bank_change_wait_days', 0);
  });

  it('only closed months are payable, a hold keeps a sale out, and real money cannot leave', async () => {
    const extra = await w.sale();
    let p = (await payable(0))!;
    assert.deepEqual([p.amount / R, p.later / R], [2000, 1000]);
    const by = (await w.pool.query(`SELECT id FROM app_user WHERE username = 'comp.f'`)).rows[0].id;
    await w.pool.query(`INSERT INTO programme_hold (booking_id, reason, placed_by) VALUES ($1, 'check', $2)`, [first.id, by]);
    p = (await payable(0))!;
    assert.deepEqual([p.amount / R, p.held / R], [1000, 1000]);
    await w.pool.query('UPDATE programme_hold SET released_at = now()');
    await w.cancel(extra.id);
    p = (await payable(0))!;
    assert.deepEqual([p.amount / R, p.later / R], [2000, 0]);
    const real = await prepare('member', false);
    assert.equal(real.status, 409);
    assert.match(real.body.message, /real payouts/i);
  });

  let paid: string;
  it('three people pay a closed month: one prepares, one approves, one releases, and the bank confirms', async () => {
    await set('withholding_member_bps', 500);
    await bank(w.members[1]!.id, w.members[1]!.c, '222200000001'); // sandbox: declined
    await bank(w.members[2]!.id, w.members[2]!.c, '222200000002'); // sandbox: paid, then comes back
    await bank(w.members[3]!.id, w.members[3]!.c, '222200000003'); // sandbox: the first answer is lost
    const both = await Promise.all([prepare(), prepare()]);
    assert.deepEqual(both.map((r) => r.status).sort(), [201, 409], 'an earning is in one batch only');
    const id = (paid = both.find((r) => r.status === 201)!.body.id);
    let b = await batch(id);
    assert.deepEqual([b.gross / R, b.withheld / R, b.net / R, b.items.length], [2800, 140, 2660, 4]);
    assert.equal((await w.finance.call('POST', `${F}/batches/${id}/decision`, { approve: true, note: 'mine' })).status, 403);
    assert.equal((await releaser.call('POST', `${F}/batches/${id}/release`, { note: 'early' })).status, 409, 'not approved yet');
    await ok(w.approver.call('POST', `${F}/batches/${id}/decision`, { approve: true, note: 'Checked' }));
    assert.equal((await w.approver.call('POST', `${F}/batches/${id}/release`, { note: 'mine' })).status, 403);
    await release(id);
    assert.deepEqual(await statuses(id), { 0: 'processed', 1: 'failed', 2: 'processed', 3: 'submitted' });
    let l = await ledger();
    assert.deepEqual([bal(l, 'member_payable'), bal(l, 'tax_withheld'), bal(l, 'payout_clearing'), bal(l, 'bank')], [500, 115, -2185, 0]);
    assert.deepEqual(differences(l), []);

    await worker();
    assert.deepEqual(await statuses(id), { 0: 'processed', 1: 'failed', 2: 'processed', 3: 'processed' }, 'asked again with the same key');
    assert.equal((await w.pool.query('SELECT count(*)::int AS n FROM sandbox_payout')).rows[0].n, 4, 'nothing sent twice');
    await statement();
    await statement();
    b = await batch(id);
    assert.deepEqual(await statuses(id), { 0: 'settled', 1: 'failed', 2: 'returned', 3: 'settled' });
    assert.equal(b.status, 'closed');
    assert.ok(b.items[0]!.bankRef);
    l = await ledger();
    assert.deepEqual([bal(l, 'member_payable'), bal(l, 'tax_withheld'), bal(l, 'payout_clearing'), bal(l, 'bank')], [700, 105, 0, -1995]);
    assert.deepEqual(differences(l), []);
    await assert.rejects(w.pool.query(`UPDATE payout_item SET net = 1`), /cannot be changed/);
    await assert.rejects(w.pool.query(`UPDATE payout_batch SET released_by = prepared_by WHERE id = $1`, [id]), /check/i);
  });

  it('a failed or returned payout is not sent to the same account again until someone allows it', async () => {
    assert.match((await payable(1))!.blocked!, /last payout/i);
    assert.equal((await prepare()).status, 409, 'nobody can be paid');
    const item = (await batch(paid)).items.find((i) => i.userId === w.members[1]!.id)!;
    await ok(w.finance.call('POST', `${F}/payouts/${item.id}/retry`, { note: 'Bank was down' }));
    assert.equal((await payable(1))!.blocked, null);
    await bank(w.members[2]!.id, w.members[2]!.c, '444455556666'); // new details
    assert.equal((await payable(2))!.blocked, null);
  });

  it('a refund after payment becomes a recovery and is taken from the next payout; a refund before release stops it', async () => {
    await w.cancel(first.id);
    let l = await ledger();
    // m0 and m3 had been paid for this sale; m1 and m2 had not.
    assert.deepEqual([bal(l, 'member_recovery'), bal(l, 'member_payable')], [1050, 350]);
    assert.deepEqual(differences(l), []);
    assert.equal((await payable(0))!.amount, -1000 * R);

    const second = await w.sale();
    await w.sale();
    await w.lastMonth(1).catch(() => undefined); // the month is closed already: the awards join it
    assert.equal((await payable(0))!.amount, 1000 * R, 'two new awards less the recovery');
    l = await ledger();
    assert.equal(bal(l, 'member_recovery'), 0);
    assert.deepEqual(differences(l), []);

    const id = await approved();
    await w.cancel(second.id);
    await release(id);
    const s = await statuses(id);
    assert.equal(s[0], 'skipped');
    const it0 = (await batch(id)).items.find((i) => i.userId === w.members[0]!.id)!;
    assert.match(it0.reason!, /less is payable/i);
    assert.deepEqual(differences(await ledger()), []);
  });

  it('a hold placed after approval leaves the person out at release', async () => {
    const id = (await w.pool.query(`SELECT id FROM payout_batch WHERE status = 'released' LIMIT 1`)).rows[0]?.id;
    if (id) await statement();
    await w.sale();
    await w.sale();
    await w.timeTravel(`UPDATE commission_entry SET month = $1 WHERE month = $2`, [istMonthAt(-1), istMonthAt(0)]);
    const next = await approved();
    const by = (await w.pool.query(`SELECT id FROM app_user WHERE username = 'comp.f'`)).rows[0].id;
    await w.pool.query(`INSERT INTO programme_hold (member_id, reason, placed_by) VALUES ($1, 'check', $2)`, [w.members[0]!.id, by]);
    await release(next);
    assert.equal((await statuses(next))[0], 'skipped');
    await w.pool.query('UPDATE programme_hold SET released_at = now()');
    await statement();
    assert.deepEqual(differences(await ledger()), []);
  });

  it('a sale held after approval is not paid, even when a newer sale covers the amount', async () => {
    const closeAwards = () => w.timeTravel(`UPDATE commission_entry SET month = $1 WHERE month = $2`, [istMonthAt(-1), istMonthAt(0)]);
    const held = await w.sale();
    await closeAwards();
    const id = await approved();
    await w.sale();
    await closeAwards();
    const by = (await w.pool.query(`SELECT id FROM app_user WHERE username = 'comp.f'`)).rows[0].id;
    await w.pool.query(`INSERT INTO programme_hold (booking_id, reason, placed_by) VALUES ($1, 'check', $2)`, [held.id, by]);
    await release(id);
    const row = (await batch(id)).items.find((i) => i.userId === w.members[0]!.id)!;
    assert.equal(row.status, 'skipped');
    assert.match(row.reason!, /held or changed/i);
    await w.pool.query('UPDATE programme_hold SET released_at = now()');
    await w.award();
    assert.deepEqual(differences(await ledger()), []);
  });

  it('a Member sees their own payouts and nothing about customers', async () => {
    const mine = await ok(w.members[3]!.c.call('GET', '/api/me/payouts'));
    assert.ok(mine.payouts.some((p: { status: string; gross: number; withheld: number; test: boolean }) => p.status === 'settled' && p.gross === 100 * R && p.withheld === 5 * R && p.test));
    assert.equal(mine.account.last4, '0003');
    assert.ok(!/Meera|meera@|C369-|Member0|222200000003/.test(JSON.stringify(mine)));
    assert.equal((await w.desk.call('GET', '/api/me/payouts')).status, 403);
  });

  it('pays an approved Freelancer fee the same way, apart from commissions', async () => {
    const mk = (test: boolean) => w.desk.call('POST', '/api/admin/work', { freelancerId: freelancer.id, title: 'Itinerary', scope: 'Write the Hampi itinerary', fee: 800 * R, test });
    for (const test of [true, false]) {
      const { id } = await ok(mk(test), 201);
      await ok(freelancer.c.call('POST', `/api/me/work/${id}/respond`, { action: 'accept' }));
      await ok(freelancer.c.call('POST', `/api/me/work/${id}/submit`, { note: 'Done', evidence: 'doc' }));
      await ok(w.desk.call('POST', `/api/admin/work/${id}/review`, { action: 'complete', note: 'Good' }));
      await ok(w.approver.call('POST', `/api/admin/work/${id}/fee`, { approve: true, note: 'Fine' }));
    }
    await bank(freelancer.id, freelancer.c, '777788889999');
    const id = await approved('freelancer');
    assert.equal((await batch(id)).gross, 800 * R, 'the test fee only');
    await release(id);
    await statement();
    const l = await ledger();
    assert.equal(bal(l, 'freelancer_payable'), 0);
    assert.equal(l.balances.find((b) => b.account === 'freelancer_payable')!.balance, 800 * R, 'the real fee is still owed');
    assert.deepEqual(differences(l), []);
  });

  it('journals by a person need two people and cannot touch what Members are owed; supplier money is verified', async () => {
    const draft = (lines: unknown[]) => w.finance.call('POST', `${F}/journals`, { memo: 'Recognise Hampi sale', test: true, lines });
    const line = (account: string, debit: number, credit: number) => ({ account, debit, credit });
    assert.equal((await draft([line('sales', 0, 5), line('bank', 4, 0)])).status, 400);
    assert.equal((await draft([line('member_payable', 0, 500), line('bank', 500, 0)])).status, 400);
    const d = await ok(draft([line('customer_receipts', 30_000 * R, 0), line('sales', 0, 30_000 * R)]), 201);
    assert.equal((await w.finance.call('POST', `${F}/journals/${d.id}/decision`, { approve: true, note: 'mine' })).status, 403);
    await ok(w.approver.call('POST', `${F}/journals/${d.id}/decision`, { approve: true, note: 'As the CA wrote' }));
    assert.equal(bal(await ledger(), 'sales'), 30_000);

    const sup = (await w.pool.query(`INSERT INTO supplier (name, kind) VALUES ('Hill Stays', 'hotel') RETURNING id`)).rows[0].id;
    const entry = (kind: string, reference: string) => w.finance.call('POST', `${F}/supplier-entries`, { supplierId: sup, kind, amount: 24_000 * R, reference, dated: inDays(0), bookingReference: first.ref });
    for (const [kind, ref] of [['bill', 'HS-22'], ['payment', 'UTR-9']]) {
      const e = await ok(entry(kind!, ref!), 201);
      assert.equal((await entry(kind!, ref!)).status, 409, 'once per reference');
      await ok(w.approver.call('POST', `${F}/supplier-entries/${e.id}/decision`, { approve: true, note: 'Seen on paper' }));
    }
    const l = await ledger();
    assert.deepEqual([bal(l, 'supplier_cost'), bal(l, 'supplier_payable')], [24_000, 0]);
  });

  it('settlements move money from the payment company to the bank, fee and GST apart', async () => {
    await ok(w.finance.call('POST', '/api/admin/payments/reconcile', { from: inDays(-1), to: inDays(1) }));
    const l = await ledger();
    assert.equal(bal(l, 'provider_clearing'), 0);
    assert.ok(bal(l, 'payment_fees') > 0 && bal(l, 'gst_on_fees') > 0);
    assert.deepEqual(differences(l), []);
  });

  it('closes a finance month with two people; nothing enters it afterwards and later changes land in the open month', async () => {
    const month = istMonthAt(-1);
    await w.timeTravel(`UPDATE journal SET month = $1`, [month]);
    assert.equal((await w.finance.call('POST', `${F}/months/${istMonthAt(0)}/close`, {})).status, 400, 'not over yet');
    const k = await ok(w.finance.call('POST', `${F}/months/${month}/close`, {}), 201);
    assert.equal((await w.finance.call('POST', `${F}/closes/${k.id}/decision`, { approve: true, note: 'mine' })).status, 403);
    await ok(w.approver.call('POST', `${F}/closes/${k.id}/decision`, { approve: true, note: 'Zero differences' }));
    assert.equal((await w.finance.call('POST', `${F}/months/${month}/close`, {})).status, 409);
    await assert.rejects(w.pool.query(`INSERT INTO journal (source_type, source_id, source_key, occurred_at, month, test, memo) VALUES ('payment', 'x', 'x:2', now(), $1, true, 'x')`, [month]), /is closed/);
    const before = (await ledger(month)).journals.length;
    await w.sale();
    await w.timeTravel(`UPDATE payment SET captured_at = captured_at - interval '1 month' WHERE captured_at = (SELECT max(captured_at) FROM payment)`);
    const now = await ledger(istMonthAt(0));
    assert.ok(now.journals.some((j) => j.source === 'payment'), 'late evidence is recorded in the open month');
    assert.equal((await ledger(month)).journals.length, before);
  });

  it('exports the ledger and the audit trail, and records who took them', async () => {
    const get = (c: Client, path: string) => fetch(`${w.base}${path}`, { headers: { cookie: c.cookie } });
    const csv = await get(w.finance, `${F}/export/ledger?month=${istMonthAt(-1)}`);
    assert.match(csv.headers.get('content-type')!, /text\/csv/);
    const text = await csv.text();
    assert.match(text.split('\r\n')[0]!, /Journal.*Account.*Debit/);
    assert.equal((await get(w.finance, `${F}/export/audit?from=${inDays(-1)}&to=${inDays(0)}`)).status, 403);
    const log = await get(owner, `${F}/export/audit?from=${inDays(-1)}&to=${inDays(0)}`);
    assert.match(await log.text(), /payout\.released/);
    assert.equal((await w.pool.query(`SELECT count(*)::int AS n FROM audit_event WHERE action IN ('ledger.exported', 'audit.exported')`)).rows[0].n, 2);
  });

  it('notices a book that was tampered with, a bank line that does not fit, and a silent job', async () => {
    const before = differences(await ledger()).length;
    assert.equal(before, 0);
    await w.pool.query(`INSERT INTO job_run (name, last_ok_at) VALUES ('payments', now() - interval '2 days') ON CONFLICT (name) DO UPDATE SET last_ok_at = EXCLUDED.last_ok_at`);
    const item = (await w.pool.query(`SELECT id FROM payout_item WHERE status = 'failed' LIMIT 1`)).rows[0].id;
    await w.pool.query(`INSERT INTO payout_bank_line (provider, line_id, kind, payout_key, amount, booked_on, match_status, item_id, note) VALUES ('sandbox', 'odd', 'payout', $1::text, 1, now(), 'mismatch', $1::uuid, 'The bank paid a payout we hold as not paid')`, [item]);
    await w.timeTravel(`UPDATE journal_line SET credit = credit + 100 WHERE id = (SELECT max(id) FROM journal_line WHERE account = 'member_payable' AND credit > 0)`);
    const l = await ledger();
    assert.ok(l.checks.some((c) => c.level === 'alert' && /payments/.test(c.what)));
    assert.ok(l.checks.some((c) => c.level === 'alert' && /backup/i.test(c.what)), 'no off-server backup yet');
    assert.ok(differences(l).some((c) => /do not balance/.test(c.what)));
    await w.pool.query(`INSERT INTO backup_run (kind, ok, off_server, file, bytes, detail, at) VALUES ('backup', true, true, 'a', 1, '', now()), ('restore_test', true, true, 'a', 1, '', now() - interval '1 day'), ('restore_test', false, false, '', 0, 'Stopped while: decrypting', now())`);
    assert.ok((await ledger()).checks.some((c) => /last restore rehearsal failed/.test(c.what)), 'a newer failure is not hidden by an older success');
    assert.ok(differences(l).some((c) => /Member/.test(c.what)));
    assert.ok(differences(l).some((c) => /bank statement/i.test(c.what)));
    assert.match((await payable(1))?.blocked ?? '', /bank statement/i);

    const ops = w.app.get(OpsService);
    assert.equal(await ops.watch(), 0, 'nobody to tell yet');
    await set('alert_email', 'owner@example.com');
    assert.ok((await ops.watch()) >= 4);
    assert.equal(await ops.watch(), 0, 'each problem once a day');
    const line = (await payouts()).problems.find((p) => p.of === 'payout')!;
    await ok(w.finance.call('POST', `${F}/lines/payout/${line.id}/resolve`, { note: 'The bank corrected its statement' }));
    assert.doesNotMatch((await payable(1))?.blocked ?? '', /bank statement/i);
  });

  it('a batch taken back before release frees its earnings', async () => {
    await w.sale();
    await w.timeTravel(`UPDATE commission_entry SET month = $1 WHERE month = $2`, [istMonthAt(-1), istMonthAt(0)]);
    const owed = (await payable(3))!.amount;
    const id = await approved();
    assert.equal(await payable(3), undefined);
    await ok(w.finance.call('POST', `${F}/batches/${id}/withdraw`, { note: 'Wrong day' }));
    assert.equal((await payable(3))!.amount, owed);
    assert.equal((await releaser.call('POST', `${F}/batches/${id}/release`, { note: 'late' })).status, 409);
  });
});
