/**
 * Member and Freelancer workspace routes (0.24.0, DEC-34, build plan Phase 4).
 * Self-service under /me (enrolment, agreement, KYC, credited sales, assignments, questions) for the signed-in person;
 * staff desks under /admin with the permission each action needs. Record rules (own assignments only, nobody decides
 * their own case) sit in the services.
 * Must never: show a Member customer details, show a Freelancer anyone else's work, or offer an action that pays money.
 * Consumers: the Member and Freelancer areas, /member/join, /freelancer/apply, the staff Members and Freelancers desks.
 */
import { Body, Controller, ForbiddenException, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Post, Put, Query, Req } from '@nestjs/common';
import {
  AcceptAgreementSchema, CorrectionCreateSchema, DisputeAnswerSchema, DisputeCreateSchema, FreelancerApplySchema, FreelancerProfileSchema, HoldCreateSchema, HoldReleaseSchema,
  KycSubmitSchema, MemberApplySchema, MemberStatusSchema, PROGRAMMES, ProgrammeDecisionSchema, ResignSchema, SponsorChangeSchema, StaffEnrolSchema, UpdateProgrammeSettingSchema,
  WorkCancelSchema, WorkChangeSchema, WorkCreateSchema, WorkRespondSchema, WorkReviewSchema, WorkSubmitSchema, type Programme,
} from '@c369/contracts';
import { parseBody } from '../common/validate';
import { AuthedRequest, Can, CurrentUser, Public, SignedIn } from '../identity/access.guard';
import type { Principal } from '../identity/identity.service';
import { meta } from '../identity/auth.controller';
import { AttributionService } from './attribution.service';
import { ProgrammeService } from './programme.service';
import { WorkService } from './work.service';

const programme = (p: string): Programme => {
  if (!(PROGRAMMES as readonly string[]).includes(p)) throw new NotFoundException('No such programme.');
  return p as Programme;
};

@Controller()
export class ProgrammeController {
  constructor(
    @Inject(ProgrammeService) private readonly programmes: ProgrammeService,
    @Inject(AttributionService) private readonly attribution: AttributionService,
    @Inject(WorkService) private readonly work: WorkService,
  ) {}

  /* ---------- The signed-in person ---------- */

  @Get('me/programme')
  @SignedIn()
  me(@CurrentUser() p: Principal) {
    return this.programmes.me(p);
  }

  /** Public: whether checkout offers the optional Member ID box and whether online enrolment is open. */
  @Get('programme/checkout-options')
  @Public()
  async checkoutOptions() {
    const s = await this.programmes.settings();
    return { memberCode: s.checkout_member_code, memberEnrolment: s.member_enrolment, freelancerApplications: s.freelancer_applications };
  }

  @Get('programme/sponsor')
  @SignedIn()
  async sponsor(@Query('code') code: string | undefined) {
    return (await this.programmes.sponsorName(String(code ?? '').slice(0, 20))) ?? { name: '', memberId: null };
  }

  @Post('me/programme/member')
  @SignedIn()
  applyMember(@CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.programmes.applyMember(p, parseBody(MemberApplySchema, body), meta(req));
  }

  @Post('me/programme/freelancer')
  @SignedIn()
  applyFreelancer(@CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.programmes.applyFreelancer(p, parseBody(FreelancerApplySchema, body), meta(req));
  }

  @Post('me/programme/:p/agreement')
  @SignedIn()
  @HttpCode(200)
  async agreement(@Param('p') prog: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    await this.programmes.acceptAgreement(p, programme(prog), parseBody(AcceptAgreementSchema, body).versionNo, meta(req));
    return { ok: true };
  }

  @Post('me/programme/:p/resign')
  @SignedIn()
  @HttpCode(200)
  async resign(@Param('p') prog: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    await this.programmes.resign(p, programme(prog), parseBody(ResignSchema, body).reason, meta(req));
    return { ok: true };
  }

  @Put('me/programme/freelancer/profile')
  @SignedIn()
  async profile(@CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    await this.programmes.updateProfile(p, parseBody(FreelancerProfileSchema, body), meta(req));
    return { ok: true };
  }

  @Post('me/kyc')
  @SignedIn()
  @HttpCode(200)
  async kyc(@CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    await this.programmes.submitKyc(p, parseBody(KycSubmitSchema, body), meta(req));
    return { ok: true };
  }

  @Get('me/member/sales')
  @SignedIn()
  sales(@CurrentUser() p: Principal) {
    return this.attribution.memberSales(p);
  }

  @Get('me/disputes')
  @SignedIn()
  myDisputes(@CurrentUser() p: Principal) {
    return this.programmes.myDisputes(p);
  }

  @Post('me/disputes')
  @SignedIn()
  raise(@CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.programmes.raiseDispute(p, parseBody(DisputeCreateSchema, body), meta(req));
  }

  @Get('me/work')
  @SignedIn()
  myWork(@CurrentUser() p: Principal) {
    return this.work.mine(p);
  }

  @Post('me/work/:id/respond')
  @SignedIn()
  @HttpCode(200)
  async respond(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    const input = parseBody(WorkRespondSchema, body);
    await this.work.respond(p, id, input.action, input.note, meta(req));
    return { ok: true };
  }

  @Post('me/work/:id/submit')
  @SignedIn()
  @HttpCode(200)
  async submit(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    const input = parseBody(WorkSubmitSchema, body);
    await this.work.submit(p, id, input.note, input.evidence, meta(req));
    return { ok: true };
  }

  /* ---------- Staff: programme options ---------- */

  @Get('admin/programme-settings')
  @Can('members.profile.read', 'freelancers.read', 'attribution.read', 'system.settings.configure')
  settings() {
    return this.programmes.settings();
  }

  @Put('admin/programme-settings')
  @Can('system.settings.configure')
  updateSetting(@CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    const input = parseBody(UpdateProgrammeSettingSchema, body);
    return this.programmes.updateSetting(p, input.key, input.value, input.reason, meta(req));
  }

  /* ---------- Staff: enrolments ---------- */

  @Get('admin/programme/:p/people')
  @Can('members.profile.read', 'freelancers.read')
  people(@Param('p') prog: string, @CurrentUser() by: Principal, @Query('status') status?: string, @Query('q') q?: string) {
    const pr = programme(prog);
    ProgrammeController.reads(by, pr);
    return this.programmes.staffList(pr, String(status ?? '').slice(0, 20), String(q ?? '').slice(0, 80));
  }

  private static reads(by: Principal, pr: Programme) {
    const need = pr === 'member' ? 'members.profile.read' : 'freelancers.read';
    if (!by.permissions.includes(need)) throw new ForbiddenException('You do not have the permission for this.');
  }

  @Post('admin/enrolments/:id/decision')
  @Can('members.agreement.approve', 'freelancers.manage')
  @HttpCode(200)
  async decide(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    const input = parseBody(ProgrammeDecisionSchema, body);
    await this.programmes.decide(p, id, input.approve, input.note, meta(req));
    return { ok: true };
  }

  @Post('admin/enrolments')
  @Can('members.enrolment.create', 'freelancers.manage')
  async enrol(@CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    return { id: await this.programmes.staffEnrol(p, parseBody(StaffEnrolSchema, body), meta(req)) };
  }

  @Post('admin/programme/:p/people/:userId/status')
  @Can('members.status.suspend', 'freelancers.manage')
  @HttpCode(200)
  async status(@Param('p') prog: string, @Param('userId', ParseUUIDPipe) userId: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    const input = parseBody(MemberStatusSchema, body);
    await this.programmes.setStatus(p, userId, programme(prog), input.action, input.reason, meta(req));
    return { ok: true };
  }

  @Get('admin/members/:userId/sponsors')
  @Can('members.profile.read')
  sponsors(@Param('userId', ParseUUIDPipe) userId: string) {
    return this.programmes.sponsorHistory(userId);
  }

  @Post('admin/members/:userId/sponsor')
  @Can('members.profile.update')
  @HttpCode(200)
  async changeSponsor(@Param('userId', ParseUUIDPipe) userId: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    const input = parseBody(SponsorChangeSchema, body);
    await this.programmes.changeSponsor(p, userId, input.sponsorCode, input.reason, meta(req));
    return { ok: true };
  }

  /* ---------- Staff: KYC ---------- */

  @Get('admin/kyc')
  @Can('members.kyc.read')
  kycList() {
    return this.programmes.kycList();
  }

  @Post('admin/kyc/:userId/decision')
  @Can('members.kyc.approve')
  @HttpCode(200)
  async kycDecide(@Param('userId', ParseUUIDPipe) userId: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    const input = parseBody(ProgrammeDecisionSchema, body);
    await this.programmes.kycDecide(p, userId, input.approve, input.note, meta(req));
    return { ok: true };
  }

  @Post('admin/kyc/:userId/reveal')
  @Can('members.kyc.reveal')
  @HttpCode(200)
  kycReveal(@Param('userId', ParseUUIDPipe) userId: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.programmes.kycReveal(p, userId, parseBody(ResignSchema, body).reason, meta(req));
  }

  /* ---------- Staff: attribution, corrections, holds ---------- */

  @Get('admin/attributions')
  @Can('attribution.read')
  attributions(@Query('filter') filter?: string, @Query('q') q?: string) {
    return this.attribution.staffList(String(filter ?? ''), String(q ?? '').slice(0, 40));
  }

  @Post('admin/attributions/:bookingId/corrections')
  @Can('attribution.links.manage')
  async correction(@Param('bookingId', ParseUUIDPipe) bookingId: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    return { id: await this.attribution.requestCorrection(p, bookingId, parseBody(CorrectionCreateSchema, body), meta(req)) };
  }

  @Post('admin/attribution-corrections/:id/decision')
  @Can('attribution.override.approve')
  @HttpCode(200)
  async correctionDecision(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    const input = parseBody(ProgrammeDecisionSchema, body);
    await this.attribution.decideCorrection(p, id, input.approve, input.note, meta(req));
    return { ok: true };
  }

  @Get('admin/programme-holds')
  @Can('compliance.read', 'holds.place', 'attribution.read')
  holds() {
    return this.attribution.holds();
  }

  @Post('admin/programme-holds')
  @Can('holds.place')
  async placeHold(@CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    return { id: await this.attribution.placeHold(p, parseBody(HoldCreateSchema, body), meta(req)) };
  }

  @Post('admin/programme-holds/:id/release')
  @Can('holds.release')
  @HttpCode(200)
  async releaseHold(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    await this.attribution.releaseHold(p, id, parseBody(HoldReleaseSchema, body).note, meta(req));
    return { ok: true };
  }

  /* ---------- Staff: questions and disputes ---------- */

  @Get('admin/programme-disputes')
  @Can('members.profile.read', 'attribution.read', 'freelancers.read')
  disputes(@CurrentUser() p: Principal) {
    return this.programmes.staffDisputes(p);
  }

  @Post('admin/programme-disputes/:id/answer')
  @Can('members.profile.update', 'attribution.links.manage', 'attribution.override.approve', 'freelancers.manage')
  @HttpCode(200)
  async answer(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    const input = parseBody(DisputeAnswerSchema, body);
    await this.programmes.answerDispute(p, id, input.answer, input.close, meta(req));
    return { ok: true };
  }

  /* ---------- Staff: Freelancer work ---------- */

  @Get('admin/work')
  @Can('freelancers.read', 'workorders.create', 'workfees.approve')
  workList(@Query('status') status?: string) {
    return this.work.staffList(String(status ?? '').slice(0, 20));
  }

  @Get('admin/work/freelancers')
  @Can('freelancers.read', 'workorders.create')
  freelancers() {
    return this.work.freelancers();
  }

  @Post('admin/work')
  @Can('workorders.create')
  async createWork(@CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    return { id: await this.work.create(p, parseBody(WorkCreateSchema, body), meta(req)) };
  }

  @Put('admin/work/:id')
  @Can('workorders.create')
  async changeWork(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    await this.work.change(p, id, parseBody(WorkChangeSchema, body), meta(req));
    return { ok: true };
  }

  @Post('admin/work/:id/review')
  @Can('freelancers.manage')
  @HttpCode(200)
  async review(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    const input = parseBody(WorkReviewSchema, body);
    await this.work.review(p, id, input.action, input.note, meta(req));
    return { ok: true };
  }

  @Post('admin/work/:id/fee')
  @Can('workfees.approve')
  @HttpCode(200)
  async fee(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    const input = parseBody(ProgrammeDecisionSchema, body);
    await this.work.decideFee(p, id, input.approve, input.note, meta(req));
    return { ok: true };
  }

  @Post('admin/work/:id/cancel')
  @Can('workorders.create')
  @HttpCode(200)
  async cancelWork(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Body() body: unknown, @Req() req: AuthedRequest) {
    await this.work.cancel(p, id, parseBody(WorkCancelSchema, body).reason, meta(req));
    return { ok: true };
  }
}
