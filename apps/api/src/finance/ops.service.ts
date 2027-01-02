/**
 * Watches the machinery (0.29.0, DEC-40): background jobs, off-server backups, restore rehearsals and the finance checks, and
 * sends at most one email per problem and day. Also holds the finance settings.
 * Must never: say all is well when it could not look, put a secret or a person's details in an alert, or send an alert twice a day.
 * Consumers: FinanceController, the watch timer; backup_run is written by scripts/server-backup.sh.
 */
import { BadRequestException, Inject, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { FINANCE_SETTING_SCHEMAS, type FinanceCheck, type FinanceSettingKey, type FinanceSettings, type LedgerDesk, type OpsView } from '@c369/contracts';
import { audit } from '../common/audit';
import { JOBS, every } from '../common/jobs';
import { CONFIG, type Config } from '../config';
import { DatabaseService } from '../db/database.service';
import type { Principal, RequestMeta } from '../identity/identity.service';
import { EMAIL_SENDER, type EmailSender } from '../notify/email.adapter';
import { todayIst } from '../payments/money';
import { iso, loadFinanceSettings } from './finance.common';
import { LedgerService } from './ledger.service';

@Injectable()
export class OpsService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(CONFIG) private readonly cfg: Config,
    @Inject(LedgerService) private readonly ledger: LedgerService,
    @Inject(EMAIL_SENDER) private readonly email: EmailSender,
  ) {}

  onModuleInit(): void {
    this.timer = every(this.db.pool, 'watch', 600, () => this.watch());
  }
  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async view(): Promise<OpsView> {
    const jobs = await this.db.pool.query('SELECT * FROM job_run WHERE name = ANY($1) ORDER BY name', [[...JOBS.keys()]]);
    const last = (kind: string) => this.db.pool.query(`SELECT * FROM backup_run WHERE kind = $1 ${kind === 'backup' ? 'AND ok ORDER BY off_server DESC,' : 'ORDER BY'} at DESC LIMIT 1`, [kind]).then((r) => r.rows[0]);
    const [b, t] = [await last('backup'), await last('restore_test')];
    return {
      jobs: jobs.rows.map((r) => ({ name: r.name, lastOk: iso(r.last_ok_at), lastError: r.last_error, errorAt: iso(r.last_error_at) })),
      backup: b ? { at: b.at.toISOString(), offServer: b.off_server, bytes: Number(b.bytes) } : null,
      restoreTest: t ? { at: t.at.toISOString(), ok: t.ok, detail: t.detail } : null,
    };
  }

  /** A job is late after three missed runs, and never before 30 minutes. */
  private alerts(v: OpsView, s: FinanceSettings): FinanceCheck[] {
    const out: FinanceCheck[] = [];
    const alert = (key: string, what: string, action: string) => out.push({ key, level: 'alert', what, action, amount: null });
    for (const j of v.jobs) {
      const failing = j.errorAt && (!j.lastOk || j.errorAt > j.lastOk);
      const late = Date.now() - Date.parse(j.lastOk ?? j.errorAt ?? '') > Math.max(1800, 3 * (JOBS.get(j.name) ?? 60)) * 1000;
      if (failing || late) alert(`job_${j.name}`, `The background job “${j.name}” ${failing ? 'is failing' : 'has stopped'}`, 'Restart the site (sudo systemctl restart c369-api) and look at the server log');
    }
    const old = (at: string, hours: number) => Date.now() - Date.parse(at) > hours * 3_600_000;
    if (!v.backup?.offServer) alert('backup', 'There is no backup outside the server yet', 'Set it up once: docs/DEPLOY.md, “Backups outside the server”');
    else if (old(v.backup.at, s.backup_max_age_hours)) alert('backup', `The last backup outside the server is older than ${s.backup_max_age_hours} hours`, 'Run: bash scripts/server-backup.sh run');
    if (v.backup?.offServer && !v.restoreTest?.ok) alert('restore', v.restoreTest ? 'The last restore rehearsal failed' : 'No backup has been restored as a rehearsal yet', 'Run: bash scripts/server-backup.sh test-restore');
    else if (v.restoreTest && old(v.restoreTest.at, 24 * 100)) alert('restore', 'The last restore rehearsal is more than three months old', 'Run: bash scripts/server-backup.sh test-restore');
    return out;
  }

  async desk(month: string): Promise<LedgerDesk> {
    const d = await this.ledger.desk(month);
    const ops = await this.view();
    return { ...d, ops, checks: [...d.checks, ...this.alerts(ops, await loadFinanceSettings(this.db.pool))] };
  }

  /** Emails each new difference or alert once a day to the address in the settings. */
  async watch(): Promise<number> {
    const s = await loadFinanceSettings(this.db.pool);
    if (!s.alert_email) return 0;
    const bad = [...(await this.ledger.checks()), ...this.alerts(await this.view(), s)].filter((c) => c.level !== 'waiting');
    const day = todayIst();
    const known = new Set((await this.db.pool.query('SELECT key FROM alert_sent WHERE day = $1', [day])).rows.map((r) => r.key));
    const fresh = bad.filter((c) => !known.has(c.key));
    if (!fresh.length) return 0;
    const text = `${fresh.map((c) => `${c.what}.\n${c.action}.`).join('\n\n')}\n\nSee ${this.cfg.publicUrl}/admin/finance`;
    await this.email.send({ to: s.alert_email, from: this.cfg.email.from, subject: `LinkUp369: ${fresh.length === 1 ? fresh[0]!.what : `${fresh.length} things need attention`}`, text, html: `<pre style="font:inherit;white-space:pre-wrap">${text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')}</pre>` });
    await this.db.pool.query(`INSERT INTO alert_sent (day, key, what, sent) SELECT $1, x.k, x.w, $4 FROM unnest($2::text[], $3::text[]) AS x (k, w) ON CONFLICT DO NOTHING`, [day, fresh.map((c) => c.key), fresh.map((c) => c.what), this.email.name !== 'sandbox']);
    return fresh.length;
  }

  async updateSetting(by: Principal, key: FinanceSettingKey, value: unknown, reason: string, meta: RequestMeta): Promise<FinanceSettings> {
    const v = FINANCE_SETTING_SCHEMAS[key].safeParse(value);
    if (!v.success) throw new BadRequestException(`Not a valid value: ${v.error.issues[0]?.message ?? 'check it'}`);
    await this.db.tx(async (c) => {
      const before = await c.query('SELECT value FROM finance_setting WHERE key = $1 FOR UPDATE', [key]);
      await c.query(`INSERT INTO finance_setting (key, value, updated_by, updated_at) VALUES ($1, $2, $3, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`, [key, JSON.stringify(v.data), by.id]);
      await audit(c, { actorType: 'user', actorId: by.id, action: 'finance.setting_changed', entityType: 'finance_setting', requestId: meta.requestId, reason, details: { key, before: before.rows[0]?.value ?? null, after: v.data } });
    });
    return loadFinanceSettings(this.db.pool);
  }
}
