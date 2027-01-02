/**
 * Finance routes (0.29.0, DEC-40, build plan Phase 6): payout batches, bank details, the ledger, supplier entries, month
 * closing, settings and exports under /admin/finance; a Member's or Freelancer's own payouts under /me.
 * Must never: offer a route that pays without three people, or that returns a full account number without a reason and a record.
 * Consumers: /admin/finance, /member/payouts, /freelancer.
 */
import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query, Req, StreamableFile } from '@nestjs/common';
import {
  BatchPrepareSchema, DateRangeSchema, FinanceDecisionSchema, FinanceNoteSchema, JournalDraftSchema, MonthSchema, PayeeAccountSchema, PeriodRequestSchema, SupplierEntrySchema, UpdateFinanceSettingSchema,
} from '@c369/contracts';
import { parseBody } from '../common/validate';
import { AuthedRequest, Can, CurrentUser, SignedIn } from '../identity/access.guard';
import { meta } from '../identity/auth.controller';
import type { Principal } from '../identity/identity.service';
import { LedgerService } from './ledger.service';
import { OpsService } from './ops.service';
import { PayeeService } from './payee.service';
import { PayoutService } from './payout.service';

const OK = { ok: true };
const file = (body: Buffer, name: string) => new StreamableFile(body, { type: 'text/csv; charset=utf-8', disposition: `attachment; filename="${name}"` });

@Controller()
export class FinanceController {
  constructor(
    @Inject(PayoutService) private readonly payouts: PayoutService,
    @Inject(PayeeService) private readonly payees: PayeeService,
    @Inject(LedgerService) private readonly ledger: LedgerService,
    @Inject(OpsService) private readonly ops: OpsService,
  ) {}

  /* ---------- The Member or Freelancer ---------- */

  @Get('me/payouts')
  @SignedIn()
  mine(@CurrentUser() p: Principal) {
    return this.payees.mine(p);
  }

  @Post('me/payout-account')
  @SignedIn()
  @HttpCode(200)
  async submit(@CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    await this.payees.submit(p, parseBody(PayeeAccountSchema, body), meta(req));
    return OK;
  }

  /* ---------- Payouts ---------- */

  @Get('admin/finance/payouts')
  @Can('payouts.read', 'members.kyc.approve')
  desk(@CurrentUser() p: Principal) {
    return this.payouts.desk(p);
  }

  @Post('admin/finance/batches')
  @Can('payouts.batch.prepare')
  prepare(@CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.payouts.prepare(p, parseBody(BatchPrepareSchema, body), meta(req));
  }

  @Post('admin/finance/batches/:id/decision')
  @Can('payouts.batch.approve')
  @HttpCode(200)
  async decide(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    const d = parseBody(FinanceDecisionSchema, body);
    await this.payouts.decide(p, id, d.approve, d.note, meta(req));
    return OK;
  }

  @Post('admin/finance/batches/:id/withdraw')
  @Can('payouts.batch.prepare')
  @HttpCode(200)
  async withdraw(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    await this.payouts.withdraw(p, id, parseBody(FinanceNoteSchema, body).note, meta(req));
    return OK;
  }

  @Post('admin/finance/batches/:id/release')
  @Can('payouts.batch.release')
  @HttpCode(200)
  release(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.payouts.release(p, id, parseBody(FinanceNoteSchema, body).note, meta(req));
  }

  @Post('admin/finance/payouts/:id/retry')
  @Can('payouts.batch.prepare')
  @HttpCode(200)
  async retry(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    await this.payouts.allowRetry(p, id, parseBody(FinanceNoteSchema, body).note, meta(req));
    return OK;
  }

  @Post('admin/finance/statement')
  @Can('payouts.batch.prepare')
  @HttpCode(200)
  statement(@CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    const r = parseBody(DateRangeSchema, body);
    return this.payouts.importStatement(p, r.from, r.to, meta(req));
  }

  @Post('admin/finance/lines/:of/:id/resolve')
  @Can('payouts.batch.prepare')
  @HttpCode(200)
  async resolve(@Param('of') of: string, @Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    await this.payouts.resolve(p, of, id, parseBody(FinanceNoteSchema, body).note, meta(req));
    return OK;
  }

  /* ---------- Bank details ---------- */

  @Post('admin/finance/accounts/:id/decision')
  @Can('members.kyc.approve')
  @HttpCode(200)
  async account(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    const d = parseBody(FinanceDecisionSchema, body);
    await this.payees.decide(p, id, d.approve, d.note, meta(req));
    return OK;
  }

  @Post('admin/finance/accounts/:id/reveal')
  @Can('members.bank.reveal')
  @HttpCode(200)
  reveal(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.payees.reveal(p, id, parseBody(FinanceNoteSchema, body).note, meta(req));
  }

  /* ---------- The ledger ---------- */

  @Get('admin/finance/ledger')
  @Can('ledger.read')
  books(@Query('month') month?: string) {
    return this.ops.desk(String(month ?? ''));
  }

  @Get('admin/finance/ops')
  @Can('system.status.read', 'ledger.read')
  machinery() {
    return this.ops.view();
  }

  @Post('admin/finance/journals')
  @Can('ledger.journal.prepare')
  draft(@CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.ledger.draft(p, parseBody(JournalDraftSchema, body), meta(req));
  }

  @Post('admin/finance/journals/:id/decision')
  @Can('ledger.journal.post')
  @HttpCode(200)
  async post(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    const d = parseBody(FinanceDecisionSchema, body);
    await this.ledger.decideDraft(p, id, d.approve, d.note, meta(req));
    return OK;
  }

  @Post('admin/finance/supplier-entries')
  @Can('ledger.journal.prepare')
  supplier(@CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.ledger.supplierEntry(p, parseBody(SupplierEntrySchema, body), meta(req));
  }

  @Post('admin/finance/supplier-entries/:id/decision')
  @Can('ledger.journal.post')
  @HttpCode(200)
  async supplierDecision(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    const d = parseBody(FinanceDecisionSchema, body);
    await this.ledger.decideSupplierEntry(p, id, d.approve, d.note, meta(req));
    return OK;
  }

  @Post('admin/finance/months/:month/close')
  @Can('ledger.journal.prepare')
  close(@Param('month') month: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.ledger.requestClose(p, parseBody(MonthSchema, month), parseBody(PeriodRequestSchema, body).note, meta(req));
  }

  @Post('admin/finance/closes/:id/decision')
  @Can('ledger.period.close')
  @HttpCode(200)
  async closeDecision(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    const d = parseBody(FinanceDecisionSchema, body);
    await this.ledger.decideClose(p, id, d.approve, d.note, meta(req));
    return OK;
  }

  /* ---------- Exports and settings ---------- */

  @Get('admin/finance/export/ledger')
  @Can('ledger.read')
  async exportLedger(@Query('month') month: string | undefined, @CurrentUser() p: Principal, @Req() req: AuthedRequest) {
    const m = parseBody(MonthSchema, month);
    return file(await this.ledger.exportLedger(p, m, meta(req)), `ledger-${m}.csv`);
  }

  @Get('admin/finance/export/audit')
  @Can('audit.export')
  async exportAudit(@Query('from') from: string | undefined, @Query('to') to: string | undefined, @CurrentUser() p: Principal, @Req() req: AuthedRequest) {
    const r = parseBody(DateRangeSchema, { from, to });
    return file(await this.ledger.exportAudit(p, r.from, r.to, meta(req)), `audit-${r.from}-${r.to}.csv`);
  }

  @Put('admin/finance/settings')
  @Can('system.settings.configure')
  setting(@CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    const s = parseBody(UpdateFinanceSettingSchema, body);
    return this.ops.updateSetting(p, s.key, s.value, s.reason, meta(req));
  }
}
