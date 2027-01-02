/**
 * Where Members and Freelancers are paid (0.29.0, DEC-40), and their own payout page.
 * Changing bank details is how payouts get stolen, so: the password is asked again, another person checks each change against
 * the KYC name, the person is told by email, and a new account waits some days before its first payout.
 * Must never: store, log or return a full account number (except the audited reveal), take details while collecting is off,
 *   or show a person anyone else's payouts, a customer or another Member.
 * Consumers: FinanceController.
 */
import { createHmac } from 'node:crypto';
import { ForbiddenException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { MyPayouts, PayeeAccountRow, PayoutProgramme } from '@c369/contracts';
import { audit } from '../common/audit';
import { CONFIG, type Config } from '../config';
import { DatabaseService } from '../db/database.service';
import { IdentityService, type Principal, type RequestMeta } from '../identity/identity.service';
import { open, seal } from '../identity/mfa';
import { EMAIL_SENDER, type EmailSender } from '../notify/email.adapter';
import { iso, loadFinanceSettings, waitingRow } from './finance.common';
import { loadPayables } from './payables';

@Injectable()
export class PayeeService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(CONFIG) private readonly cfg: Config,
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(EMAIL_SENDER) private readonly email: EmailSender,
  ) {}

  private key(): Buffer {
    if (!this.cfg.dataKey) throw new ServiceUnavailableException('Bank details are not set up on this server yet (DATA_KEY missing).');
    return this.cfg.dataKey;
  }
  /** The full number, only to hand to the payout company or to an audited reveal. */
  accountNumber(sealed: string): string {
    return open(this.key(), sealed);
  }

  private static programmes(p: Principal): PayoutProgramme[] {
    const mine = (['member', 'freelancer'] as const).filter((r) => p.roles.includes(r));
    if (!mine.length) throw new ForbiddenException('This page is for Members and Freelancers.');
    return mine;
  }

  async submit(p: Principal, input: { holderName: string; accountNumber: string; ifsc: string; currentPassword: string }, meta: RequestMeta): Promise<void> {
    PayeeService.programmes(p);
    if (!(await loadFinanceSettings(this.db.pool)).bank_details_collection) throw new ForbiddenException('We do not take bank details yet. We will tell you when this opens.');
    await this.identity.confirmPassword(p, input.currentPassword, 'bank_details', meta);
    const fingerprint = createHmac('sha256', this.key()).update(`payee ${input.ifsc.slice(0, 4)} ${input.accountNumber.replace(/^0+/, '')}`).digest('hex');
    const last4 = input.accountNumber.slice(-4);
    await this.db.tx(async (c) => {
      await c.query('SELECT 1 FROM app_user WHERE id = $1 FOR UPDATE', [p.id]);
      await c.query(`UPDATE payee_account SET status = 'replaced' WHERE user_id = $1 AND status = 'submitted'`, [p.id]);
      const { rows } = await c.query(
        `INSERT INTO payee_account (user_id, holder_name, number_sealed, last4, ifsc, fingerprint) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [p.id, input.holderName, seal(this.key(), input.accountNumber), last4, input.ifsc, fingerprint],
      );
      await audit(c, { actorType: 'user', actorId: p.id, action: 'payee.submitted', entityType: 'payee_account', entityId: rows[0].id, requestId: meta.requestId, details: { last4, ifsc: input.ifsc } });
    });
    await this.tell(p.id, 'Your bank details for payouts were changed', `New bank details (account ending ${last4}) were entered on your LinkUp369 account. Our team checks them before they are used.\n\nIf this was not you, change your password now and contact us.`);
  }

  /** Best effort: the change itself never fails because an email did. */
  private async tell(userId: string, subject: string, text: string): Promise<void> {
    const to = (await this.db.pool.query('SELECT email FROM app_user WHERE id = $1', [userId])).rows[0]?.email;
    if (!to || this.cfg.email.provider === 'off') return;
    await this.email.send({ to, from: this.cfg.email.from, replyTo: this.cfg.email.replyTo || undefined, subject, text, html: `<p>${text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('\n\n', '</p><p>')}</p>` })
      .catch((e: Error) => console.error(JSON.stringify({ level: 'error', msg: 'bank details email failed', error: e.message })));
  }

  async accounts(): Promise<PayeeAccountRow[]> {
    const { rows } = await this.db.pool.query(
      `SELECT a.*, u.display_name, u.member_code, k.name_on_pan,
              (SELECT count(DISTINCT o.user_id)::int FROM payee_account o WHERE o.fingerprint = a.fingerprint AND o.user_id <> a.user_id AND o.status <> 'rejected') AS shared
         FROM payee_account a JOIN app_user u ON u.id = a.user_id LEFT JOIN programme_kyc k ON k.user_id = a.user_id
        WHERE a.status IN ('submitted', 'verified') ORDER BY (a.status = 'submitted') DESC, a.submitted_at LIMIT 500`,
    );
    return rows.map((r) => ({
      id: r.id, userId: r.user_id, name: r.display_name, memberCode: r.member_code, holderName: r.holder_name, last4: r.last4, ifsc: r.ifsc, status: r.status, submittedAt: r.submitted_at.toISOString(), usableFrom: iso(r.usable_from),
      note: r.note, panName: r.name_on_pan, sharedWith: r.shared,
    }));
  }

  async decide(by: Principal, id: string, approve: boolean, note: string, meta: RequestMeta): Promise<void> {
    const r = await this.db.tx(async (c) => {
      const a = await waitingRow(c, 'SELECT * FROM payee_account WHERE id = $1 FOR UPDATE', id, 'submitted', 'user_id', by.id);
      const wait = (await loadFinanceSettings(c)).bank_change_wait_days;
      if (approve) await c.query(`UPDATE payee_account SET status = 'replaced' WHERE user_id = $1 AND status = 'verified'`, [a.user_id]);
      await c.query(
        `UPDATE payee_account SET status = $2, decided_by = $3, decided_at = now(), note = $4, usable_from = CASE WHEN $5 THEN now() + make_interval(days => $6) END WHERE id = $1`,
        [id, approve ? 'verified' : 'rejected', by.id, note, approve, wait],
      );
      await audit(c, { actorType: 'user', actorId: by.id, action: approve ? 'payee.verified' : 'payee.rejected', entityType: 'payee_account', entityId: id, requestId: meta.requestId, reason: note, details: { userId: a.user_id, last4: a.last4 } });
      return a;
    });
    await this.tell(r.user_id, approve ? 'Your bank details are checked' : 'Your bank details could not be accepted', approve ? `Payouts can now go to your account ending ${r.last4}. If you did not enter it, contact us at once.` : `We could not accept the account ending ${r.last4}: ${note}\n\nPlease enter your bank details again.`);
  }

  async reveal(by: Principal, id: string, note: string, meta: RequestMeta): Promise<{ accountNumber: string }> {
    return this.db.tx(async (c) => {
      const a = (await c.query('SELECT user_id, number_sealed, last4 FROM payee_account WHERE id = $1', [id])).rows[0];
      if (!a) throw new NotFoundException('Not found.');
      await audit(c, { actorType: 'user', actorId: by.id, action: 'payee.revealed', entityType: 'payee_account', entityId: id, requestId: meta.requestId, reason: note, details: { userId: a.user_id, last4: a.last4 } });
      return { accountNumber: this.accountNumber(a.number_sealed) };
    });
  }

  async mine(p: Principal): Promise<MyPayouts> {
    const programmes = PayeeService.programmes(p);
    const q = this.db.pool;
    const s = await loadFinanceSettings(q);
    const acc = (await q.query(`SELECT * FROM payee_account WHERE user_id = $1 ORDER BY submitted_at DESC`, [p.id])).rows;
    const at = (st: string) => acc.find((a) => a.status === st);
    const [verified, waiting] = [at('verified'), at('submitted')];
    const balances = [];
    for (const programme of programmes) {
      const r = (await loadPayables(q, programme, s, { userId: p.id })).find((x) => !x.test);
      balances.push({ programme, ready: r?.amount ?? 0, later: r?.later ?? 0, held: r?.held ?? 0, blocked: r?.blocked ?? null });
    }
    const { rows } = await q.query(
      `SELECT i.*, k.programme, k.number, k.test, k.released_at, a.last4,
              (SELECT coalesce(jsonb_agg(jsonb_build_object('what', x.what, 'amount', x.amount)), '[]') FROM (
                 SELECT coalesce(v.title, w.number || ' ' || w.title) AS what, sum(s.amount) AS amount FROM payout_source s
                   LEFT JOIN commission_entry e ON e.id = s.commission_entry_id LEFT JOIN booking b ON b.id = e.booking_id LEFT JOIN tour_version v ON v.id = b.version_id
                   LEFT JOIN work_assignment w ON w.id = s.work_assignment_id WHERE s.item_id = i.id GROUP BY 1, coalesce(e.booking_id, w.id)) x) AS covers
         FROM payout_item i JOIN payout_batch k ON k.id = i.batch_id JOIN payee_account a ON a.id = i.account_id
        WHERE i.user_id = $1 AND k.released_at IS NOT NULL AND i.status <> 'skipped' ORDER BY k.released_at DESC LIMIT 200`,
      [p.id],
    );
    return {
      collecting: s.bank_details_collection,
      account: verified ? { holderName: verified.holder_name, last4: verified.last4, ifsc: verified.ifsc, usableFrom: iso(verified.usable_from) } : null,
      waiting: waiting ? { last4: waiting.last4, submittedAt: waiting.submitted_at.toISOString() } : null,
      refused: acc[0]?.status === 'rejected' ? acc[0].note : null,
      balances,
      payouts: rows.map((r) => ({
        id: r.id, programme: r.programme, number: r.number, date: r.released_at.toISOString(), gross: Number(r.gross), withheld: Number(r.withheld), net: Number(r.net), status: r.status, reason: r.reason, bankRef: r.bank_ref, last4: r.last4, test: r.test, covers: r.covers,
      })),
    };
  }
}
