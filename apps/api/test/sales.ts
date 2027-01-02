/**
 * Test fixture (0.29.0): a running API with staff, four Members in one sponsor line, the build plan's ₹30,000 tour on the
 * Sunflower plan, and helpers that take a sale from booking to award through the public routes.
 * Must never: be used outside tests (it moves dates and months directly in the test database).
 * Consumers: finance.test.ts, ../load/period.ts.
 */
import assert from 'node:assert/strict';
import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
import { PLAN_TEMPLATES } from '@c369/contracts';
import { createApp } from '../src/app';
import type { Config } from '../src/config';
import { CommissionService } from '../src/commission/commission.service';
import { migrate } from '../src/db/migrator';
import { IdentityService } from '../src/identity/identity.service';
import { currentStep, totpAt } from '../src/identity/mfa';
import { AttributionService } from '../src/programme/attribution.service';
import { MIGRATIONS, client, resetDb, testConfig } from './helpers';

export const PW = 'test-pass-1';
export const R = 100;
export type Client = ReturnType<typeof client>;
export const inDays = (n: number) => new Date(Date.now() + n * 86_400_000 + 5.5 * 3_600_000).toISOString().slice(0, 10);
/** The India month n months from now ("2026-12"). */
export function istMonthAt(n: number): string {
  const [y, m] = inDays(0).split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1 + n, 1)).toISOString().slice(0, 7);
}
export async function ok(p: Promise<{ status: number; body: any }>, status = 200) {
  const r = await p;
  assert.equal(r.status, status, JSON.stringify(r.body));
  return r.body;
}

export class World {
  app!: INestApplication;
  base!: string;
  pool!: Pool;
  ids!: IdentityService;
  desk!: Client;
  author!: Client;
  approver!: Client;
  finance!: Client;
  members: { id: string; code: string; c: Client }[] = [];
  tourId!: string;
  private next = 30;

  static async start(cfg: Partial<Config> = {}): Promise<World> {
    const w = new World();
    w.pool = await resetDb();
    await migrate(w.pool, MIGRATIONS);
    w.app = await createApp(testConfig(cfg));
    w.app.useLogger(false);
    await w.app.listen(0, '127.0.0.1');
    w.base = `http://127.0.0.1:${w.app.getHttpServer().address().port}`;
    w.ids = w.app.get(IdentityService);
    w.desk = (await w.person('desk.c', ['booking_operator'])).c;
    w.author = (await w.person('author.c', ['plan_author'])).c;
    w.approver = (await w.person('appr.c', ['independent_approver'])).c;
    w.finance = (await w.person('fin.c', ['finance_preparer'])).c;
    await w.twoStep(w.approver);
    for (let i = 0; i < 4; i++) {
      const p = await w.person(`mem.c${i}`, ['customer', 'member'], `Member${i} Line`);
      const code = (await w.pool.query('SELECT member_code FROM app_user WHERE id = $1', [p.id])).rows[0].member_code;
      w.members.push({ id: p.id, code, c: p.c });
    }
    for (let i = 0; i < 3; i++) await w.pool.query(`INSERT INTO member_sponsor (member_id, sponsor_id, source, valid_from) VALUES ($1, $2, 'staff', now() - interval '1 day')`, [w.members[i]!.id, w.members[i + 1]!.id]);
    await w.tourOnPlan();
    return w;
  }
  async stop(): Promise<void> {
    await this.app.close();
    await this.pool.end();
  }

  async person(username: string, roles: Parameters<IdentityService['createAccount']>[1], displayName = username): Promise<{ id: string; c: Client }> {
    await this.ids.createAccount({ username, displayName, password: PW }, roles, null, {}, 'test');
    const c = client(this.base);
    await ok(c.call('POST', '/api/auth/login', { login: username, password: PW }));
    return { id: (await this.pool.query('SELECT id FROM app_user WHERE username = $1', [username])).rows[0].id, c };
  }
  async twoStep(c: Client): Promise<string[]> {
    const setup = await c.call('POST', '/api/auth/mfa/setup');
    return (await ok(c.call('POST', '/api/auth/mfa/confirm', { code: totpAt(setup.body.secret, currentStep()) }))).recoveryCodes;
  }

  private async tourOnPlan(): Promise<void> {
    const { author, approver, desk } = this;
    const t = await ok(desk.call('POST', '/api/admin/tours', {
      code: 'hampi-stones',
      draft: {
        title: 'Hampi Stones', summary: 'Three nights', category: 'domestic', destination: 'Hampi, Karnataka', nights: 3, itinerary: [], inclusions: [], exclusions: [], supplierName: 'Hill Stays', contractingModel: 'principal',
        priceSingle: null, priceDouble: 15_000 * R, priceTriple: null, priceChildBed: null, priceChildNoBed: null, priceInfant: null, childMaxAge: 11, infantMaxAge: 1, addons: [], cancellation: [{ daysBefore: 1, refundPercent: 90 }], policyText: '', note: 'first',
      },
    }), 201);
    this.tourId = t.id;
    await desk.call('POST', `/api/admin/tours/${t.id}/submit`, { note: 'ready' });
    const vid = (await desk.call('GET', `/api/admin/tours/${t.id}`)).body.open.id;
    await ok(approver.call('POST', `/api/admin/tours/${t.id}/versions/${vid}/decision`, { approve: true, note: 'all ok' }), 201);
    const API = '/api/admin/commission';
    const p = await ok(author.call('POST', `${API}/plans`, { name: 'Sunflower test', config: PLAN_TEMPLATES.sunflower, note: '' }), 201);
    const sale = { saleValue: 30_000 * R, contribution: 5_000 * R, travellers: 2, members: [0, 1, 2, 3].map((i) => ({ name: `M${i}`, eligible: true })) };
    await ok(author.call('POST', `${API}/simulate`, { versionId: p.versionId, case: sale }));
    await ok(author.call('POST', `${API}/versions/${p.versionId}/submit`));
    await ok(approver.call('POST', `${API}/versions/${p.versionId}/decision`, { approve: true, note: 'Checked' }));
    await ok(approver.call('POST', `${API}/versions/${p.versionId}/counsel`, { reference: 'Letter 12', reviewedOn: inDays(0) }));
    const a = await ok(author.call('POST', `${API}/assignments`, { scope: 'company', target: '', versionId: p.versionId, startsOn: '', reason: 'pilot' }), 201);
    await ok(approver.call('POST', `${API}/assignments/${a.id}/decision`, { approve: true, note: 'Checked' }));
    const m = await ok(author.call('POST', `${API}/margins`, { scope: 'offer', target: t.id, costPerTraveller: 12_000 * R, costPerBooking: 400 * R, percentBps: 200, source: 'Quote HS-22' }), 201);
    await ok(approver.call('POST', `${API}/margins/${m.id}/decision`, { approve: true, note: 'Matches' }));
  }

  /** A ₹30,000 sale by Member 0: booked, paid with test money, travelled, past the hold period, awarded 1,000/250/100/50. */
  async sale(): Promise<{ id: string; ref: string }> {
    const d = this.next++;
    const dep = (await ok(this.desk.call('POST', `/api/admin/tours/${this.tourId}/departures`, { startDate: inDays(d), endDate: inDays(d + 3), seatsTotal: 20, roomsTotal: 10, supplement: 0 }), 201)).departures.find((x: { startDate: string }) => x.startDate === inDays(d)).id;
    const g = client(this.base);
    const q = await ok(g.call('POST', '/api/quotes', { departureId: dep, adults: 2, rooms: { double: 1 } }), 201);
    const { booking, guestToken: token } = await ok(g.call('POST', '/api/holds', { quoteId: q.id }), 201);
    await ok(g.call('POST', `/api/bookings/${booking.reference}/checkout`, {
      token, contactName: 'Meera Rao', contactEmail: 'meera@example.com', memberCode: this.members[0]!.code,
      travellers: [{ fullName: 'Meera Rao', kind: 'adult', age: null }, { fullName: 'Arun Rao', kind: 'adult', age: null }],
    }));
    await ok(this.desk.call('POST', `/api/admin/bookings/${booking.id}/decision`, { action: 'confirm', reason: 'Hotel confirmed' }));
    const pay = await ok(g.call('POST', `/api/bookings/${booking.reference}/payments`, { option: 'full', token }));
    await client(this.base).call('POST', `/api/payments/sandbox/${pay.checkoutUrl.split('/').pop()}`, { outcome: 'success' });
    await this.pool.query(`UPDATE departure SET start_date = $2, end_date = $3 WHERE id = $1`, [dep, inDays(-20 - d), inDays(-17 - d)]);
    await ok(this.desk.call('POST', `/api/admin/bookings/${booking.id}/fulfillment`, { outcome: 'completed', evidence: 'Tour leader report' }));
    await this.award();
    return { id: booking.id, ref: booking.reference };
  }
  async award(): Promise<void> {
    await this.app.get(AttributionService).refreshAll();
    await this.app.get(CommissionService).sweep();
  }
  async cancel(id: string): Promise<void> {
    await this.pool.query(`UPDATE booking SET status = 'cancelled' WHERE id = $1`, [id]);
    await this.award();
  }

  /** Runs SQL with the append-only and month triggers off, as if time had passed. */
  async timeTravel(sql: string, params: unknown[] = []): Promise<void> {
    const c = await this.pool.connect();
    try {
      await c.query(`SET session_replication_role = replica`);
      await c.query(sql, params);
    } finally {
      await c.query(`SET session_replication_role = DEFAULT`);
      c.release();
    }
  }
  /** Moves every award still in this month to the month n months ago and closes that month with two people. */
  async lastMonth(n: number): Promise<string> {
    const month = istMonthAt(-n);
    await this.timeTravel(`UPDATE commission_entry SET month = $1, at = at - make_interval(months => $2) WHERE month = $3`, [month, n, istMonthAt(0)]);
    const k = await ok(this.finance.call('POST', `/api/admin/commission/months/${month}/close`), 201);
    await ok(this.approver.call('POST', `/api/admin/commission/closes/${k.id}/decision`, { approve: true, note: 'Checked' }));
    return month;
  }
}
