/**
 * Commission routes (0.28.0, DEC-39, build plan Phase 5): the staff Commission Control Center under /admin/commission
 * and the Member's own earnings and terms under /me/member.
 * Must never: offer a route that pays money, or that awards anything by hand without a booking and a second person.
 * Consumers: /admin/commissions, /member pages.
 */
import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query, Req } from '@nestjs/common';
import {
  AdjustmentCreateSchema, AssignmentCreateSchema, CommissionDecisionSchema, CommissionReasonSchema, CounselSchema, MarginCreateSchema, PlanCreateSchema, PlanVersionSaveSchema, ReplaySchema, SimulateSchema,
} from '@c369/contracts';
import { parseBody } from '../common/validate';
import { AuthedRequest, Can, CurrentUser, SignedIn } from '../identity/access.guard';
import { meta } from '../identity/auth.controller';
import type { Principal } from '../identity/identity.service';
import { CommissionService } from './commission.service';
import { PlanService } from './plan.service';

const OK = { ok: true };

@Controller()
export class CommissionController {
  constructor(
    @Inject(PlanService) private readonly plans: PlanService,
    @Inject(CommissionService) private readonly earnings: CommissionService,
  ) {}

  /* ---------- The Member ---------- */

  @Get('me/member/earnings')
  @SignedIn()
  mine(@CurrentUser() p: Principal) {
    return this.earnings.memberEarnings(p);
  }

  @Get('me/member/terms')
  @SignedIn()
  terms(@CurrentUser() p: Principal) {
    return this.earnings.memberTerms(p);
  }

  /* ---------- Plans and versions ---------- */

  @Get('admin/commission')
  @Can('plans.read')
  desk(@CurrentUser() p: Principal) {
    return this.plans.desk(p);
  }

  @Post('admin/commission/plans')
  @Can('plans.draft')
  create(@CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.plans.createPlan(p, parseBody(PlanCreateSchema, body), meta(req));
  }

  @Post('admin/commission/plans/:id/versions')
  @Can('plans.draft')
  version(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.plans.newVersion(p, id, parseBody(PlanVersionSaveSchema, body), meta(req));
  }

  @Put('admin/commission/versions/:id')
  @Can('plans.draft')
  async save(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    await this.plans.saveDraft(p, id, parseBody(PlanVersionSaveSchema, body), meta(req));
    return OK;
  }

  @Post('admin/commission/versions/:id/submit')
  @Can('plans.draft')
  @HttpCode(200)
  async submit(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Req() req: AuthedRequest) {
    await this.plans.submit(p, id, meta(req));
    return OK;
  }

  @Post('admin/commission/versions/:id/decision')
  @Can('plans.approve')
  @HttpCode(200)
  async decide(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    const d = parseBody(CommissionDecisionSchema, body);
    await this.plans.decideVersion(p, id, d.approve, d.note, meta(req));
    return OK;
  }

  @Post('admin/commission/versions/:id/counsel')
  @Can('plans.approve')
  @HttpCode(200)
  async counsel(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    await this.plans.recordCounsel(p, id, parseBody(CounselSchema, body), meta(req));
    return OK;
  }

  @Post('admin/commission/versions/:id/retire')
  @Can('plans.approve')
  @HttpCode(200)
  async retire(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    await this.plans.retire(p, id, parseBody(CommissionReasonSchema, body).reason, meta(req));
    return OK;
  }

  /* ---------- Previews ---------- */

  @Post('admin/commission/simulate')
  @Can('plans.draft', 'plans.approve')
  @HttpCode(200)
  simulate(@CurrentUser() p: Principal, @Body() body: unknown) {
    return this.plans.simulate(p, parseBody(SimulateSchema, body));
  }

  @Post('admin/commission/replay')
  @Can('plans.draft', 'plans.approve')
  @HttpCode(200)
  replay(@CurrentUser() p: Principal, @Body() body: unknown) {
    return this.plans.replay(p, parseBody(ReplaySchema, body));
  }

  /* ---------- Assignments and costs ---------- */

  @Post('admin/commission/assignments')
  @Can('plans.draft')
  async propose(@CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    return { id: await this.plans.propose(p, parseBody(AssignmentCreateSchema, body), meta(req)) };
  }

  @Post('admin/commission/assignments/:id/decision')
  @Can('plans.approve')
  @HttpCode(200)
  async decideAssignment(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    const d = parseBody(CommissionDecisionSchema, body);
    await this.plans.decideAssignment(p, id, d.approve, d.note, meta(req));
    return OK;
  }

  @Post('admin/commission/assignments/:id/end')
  @Can('plans.approve')
  @HttpCode(200)
  async end(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    await this.plans.endAssignment(p, id, parseBody(CommissionReasonSchema, body).reason, meta(req));
    return OK;
  }

  @Post('admin/commission/margins')
  @Can('plans.draft')
  async margin(@CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    return { id: await this.plans.proposeMargin(p, parseBody(MarginCreateSchema, body), meta(req)) };
  }

  @Post('admin/commission/margins/:id/decision')
  @Can('plans.approve')
  @HttpCode(200)
  async decideMargin(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    const d = parseBody(CommissionDecisionSchema, body);
    await this.plans.decideMargin(p, id, d.approve, d.note, meta(req));
    return OK;
  }

  /* ---------- Earnings, corrections and months ---------- */

  @Get('admin/commission/earnings')
  @Can('earnings.read')
  earningsDesk(@Query('month') month?: string) {
    return this.earnings.desk(String(month ?? ''));
  }

  @Get('admin/commission/bookings/:id')
  @Can('earnings.read')
  trace(@Param('id', ParseUUIDPipe) id: string) {
    return this.earnings.trace(id);
  }

  @Post('admin/commission/adjustments')
  @Can('adjustments.request')
  async adjust(@CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    return { id: await this.earnings.requestAdjustment(p, parseBody(AdjustmentCreateSchema, body), meta(req)) };
  }

  @Post('admin/commission/adjustments/:id/decision')
  @Can('adjustments.approve')
  @HttpCode(200)
  async decideAdjustment(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    const d = parseBody(CommissionDecisionSchema, body);
    await this.earnings.decideAdjustment(p, id, d.approve, d.note, meta(req));
    return OK;
  }

  @Post('admin/commission/months/:month/close')
  @Can('adjustments.request')
  async close(@Param('month') month: string, @CurrentUser() p: Principal, @Req() req: AuthedRequest) {
    return { id: await this.earnings.requestClose(p, month, meta(req)) };
  }

  @Post('admin/commission/closes/:id/decision')
  @Can('adjustments.approve')
  @HttpCode(200)
  async decideClose(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    const d = parseBody(CommissionDecisionSchema, body);
    await this.earnings.decideClose(p, id, d.approve, d.note, meta(req));
    return OK;
  }
}
