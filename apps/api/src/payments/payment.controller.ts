/**
 * Payment, refund and cancellation routes (0.23.0, DEC-33).
 * Customer routes are public and prove the booking with the signed-in account, the guest token or the checkout
 * email (in the body, never in the address). The provider webhook is public and verified by signature over the raw
 * body. Staff routes each declare their permission; record scope is checked in the services.
 * Must never: take an amount from a Customer, or put personal data in a URL.
 * Consumers: the booking page, the sandbox payment page, the booking desk and the Payments page.
 */
import { BadRequestException, Body, Controller, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import {
  CancellationDecisionSchema, CustomerCancelSchema, DisputeCloseSchema, GuestProofSchema, ManualPaymentSchema, OfflineRefundSchema, ReconcileSchema, RefundDecisionSchema,
  RefundRequestSchema, ReviewPaymentSchema, SandboxPaySchema, StaffCancelSchema, StartPaymentSchema, VerifyPaymentSchema, type Booking,
} from '@c369/contracts';
import { parseBody } from '../common/validate';
import { AuthedRequest, Can, CurrentUser, Public } from '../identity/access.guard';
import type { Principal } from '../identity/identity.service';
import { meta } from '../identity/auth.controller';
import { BookingService } from '../catalog/booking.service';
import { DatabaseService } from '../db/database.service';
import { DocumentService } from './document.service';
import { PaymentService } from './payment.service';
import { RefundService } from './refund.service';

const ref = (r: string) => String(r).trim().toUpperCase().slice(0, 20);
const proof = (req: AuthedRequest, body: unknown) => {
  const p = parseBody(GuestProofSchema, { token: (body as { token?: unknown } | null)?.token, email: (body as { email?: unknown } | null)?.email });
  return { user: req.principal, token: p.token, email: p.email };
};

@Controller()
export class PaymentController {
  constructor(
    @Inject(PaymentService) private readonly payments: PaymentService,
    @Inject(RefundService) private readonly refunds: RefundService,
    @Inject(DocumentService) private readonly docs: DocumentService,
    @Inject(BookingService) private readonly bookings: BookingService,
    @Inject(DatabaseService) private readonly db: DatabaseService,
  ) {}

  /* ---------- Customer ---------- */

  @Post('bookings/:ref/payments')
  @Public()
  @HttpCode(200)
  start(@Param('ref') r: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    const input = parseBody(StartPaymentSchema, body);
    return this.payments.start(ref(r), { user: req.principal, token: input.token, email: input.email }, input.option);
  }

  @Post('bookings/:ref/payments/:id/verify')
  @Public()
  @HttpCode(200)
  verify(@Param('ref') r: string, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.payments.verifyReturn(ref(r), proof(req, body), id);
  }

  @Post('bookings/:ref/documents/:number')
  @Public()
  @HttpCode(200)
  async document(@Param('ref') r: string, @Param('number') n: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    const b = await this.payments.bookingFor(ref(r), proof(req, body));
    return this.docs.one(b.id, decodeURIComponent(String(n)).slice(0, 40));
  }

  /** The policy estimate for a cancellation the Customer is considering. */
  @Post('bookings/:ref/cancellation-estimate')
  @Public()
  @HttpCode(200)
  async estimate(@Param('ref') r: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    const input = parseBody(CustomerCancelSchema, { reason: 'estimate', ...(body as object) });
    const b = await this.payments.bookingFor(ref(r), proof(req, body));
    return (await this.refunds.estimate(this.db.pool, b.id, { scope: input.scope, positions: input.positions, cause: 'customer' })).calc;
  }

  @Post('bookings/:ref/cancellation-request')
  @Public()
  @HttpCode(200)
  async requestCancel(@Param('ref') r: string, @Body() body: unknown, @Req() req: AuthedRequest): Promise<Booking> {
    const input = parseBody(CustomerCancelSchema, body);
    const b = await this.payments.bookingFor(ref(r), proof(req, body));
    await this.refunds.requestByCustomer(b.id, req.principal, input);
    return this.bookings.load(b.id);
  }

  @Post('bookings/:ref/cancellation-request/withdraw')
  @Public()
  @HttpCode(200)
  async withdraw(@Param('ref') r: string, @Body() body: unknown, @Req() req: AuthedRequest): Promise<Booking> {
    const b = await this.payments.bookingFor(ref(r), proof(req, body));
    await this.refunds.withdraw(b.id, 'Withdrawn by the Customer', req.principal?.id ?? null);
    return this.bookings.load(b.id);
  }

  /* ---------- Provider and sandbox ---------- */

  @Post('payments/webhook/:provider')
  @Public()
  @HttpCode(200)
  webhook(@Req() req: AuthedRequest & { rawBody?: Buffer }) {
    if (!req.rawBody) throw new BadRequestException('Empty body.');
    return this.payments.webhook(req.rawBody, req.headers);
  }

  @Get('payments/sandbox/:order')
  @Public()
  sandboxOrder(@Param('order') o: string) {
    return this.payments.sandboxOrder(String(o).slice(0, 60));
  }

  @Post('payments/sandbox/:order')
  @Public()
  @HttpCode(200)
  sandboxPay(@Param('order') o: string, @Body() body: unknown) {
    return this.payments.sandboxPay(String(o).slice(0, 60), parseBody(SandboxPaySchema, body).outcome);
  }

  /* ---------- Staff: payments ---------- */

  @Get('admin/payments')
  @Can('payments.read')
  recent(@CurrentUser() p: Principal) {
    return this.payments.recent(p);
  }

  /** Every staff action on a payment, dispute or refund first checks the booking is within the person's scope. */
  private async inScope(p: Principal, table: 'payment' | 'payment_dispute' | 'refund', id: string): Promise<void> {
    const bookingId = await this.payments.bookingOf(table, id);
    if (!bookingId) throw new NotFoundException('Not found.');
    await this.refunds.staffBooking(p, bookingId);
  }

  @Get('admin/payments/exceptions')
  @Can('payments.read', 'bookings.read', 'refunds.approve', 'bookings.cancel.approve')
  exceptions(@CurrentUser() p: Principal) {
    return this.payments.exceptions(p);
  }

  @Post('admin/bookings/:id/payments/manual')
  @Can('payments.record')
  @HttpCode(200)
  async manual(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<Booking> {
    await this.refunds.staffBooking(p, id);
    await this.payments.recordManual(p, id, parseBody(ManualPaymentSchema, body), meta(req));
    return this.bookings.load(id, true);
  }

  @Post('admin/payments/:id/verify')
  @Can('payments.record')
  @HttpCode(200)
  async verifyManual(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest) {
    const input = parseBody(VerifyPaymentSchema, body);
    await this.inScope(p, 'payment', id);
    await this.payments.verifyManual(p, id, input.approve, input.note, meta(req));
    return { ok: true };
  }

  @Post('admin/payments/:id/review')
  @Can('payments.record')
  @HttpCode(200)
  async review(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest) {
    await this.inScope(p, 'payment', id);
    await this.payments.markReviewed(p, id, parseBody(ReviewPaymentSchema, body).note, meta(req));
    return { ok: true };
  }

  @Post('admin/payments/:id/sandbox-dispute')
  @Can('payments.record')
  @HttpCode(200)
  async sandboxDispute(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal) {
    await this.inScope(p, 'payment', id);
    return { outcome: await this.payments.sandboxDispute(p, id) };
  }

  @Post('admin/disputes/:id/close')
  @Can('payments.record')
  @HttpCode(200)
  async closeDispute(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest) {
    const input = parseBody(DisputeCloseSchema, body);
    await this.inScope(p, 'payment_dispute', id);
    await this.payments.closeDispute(p, id, input.outcome, input.note, meta(req));
    return { ok: true };
  }

  @Post('admin/payments/reconcile')
  @Can('payments.record')
  @HttpCode(200)
  reconcile(@Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest) {
    const input = parseBody(ReconcileSchema, body);
    return this.payments.reconcile(p, input.from, input.to, meta(req));
  }

  @Get('admin/payments/settlements')
  @Can('payments.read')
  settlements(@Query('from') from: string, @Query('to') to: string) {
    const input = parseBody(ReconcileSchema, { from, to });
    return this.payments.settlementLines(input.from, input.to);
  }

  @Get('admin/payments/runs')
  @Can('payments.read')
  runs() {
    return this.payments.runs();
  }

  /* ---------- Staff: cancellations and refunds ---------- */

  @Post('admin/bookings/:id/cancellation-estimate')
  @Can('bookings.read')
  @HttpCode(200)
  async staffEstimate(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() p: Principal) {
    const input = parseBody(StaffCancelSchema, { reason: 'estimate', cause: 'customer', ...(body as object) });
    await this.refunds.staffBooking(p, id);
    return (await this.refunds.estimate(this.db.pool, id, input)).calc;
  }

  @Post('admin/bookings/:id/cancellations')
  @Can('bookings.update')
  @HttpCode(200)
  async staffCancel(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<Booking> {
    await this.refunds.requestByStaff(p, id, parseBody(StaffCancelSchema, body), meta(req));
    return this.bookings.load(id, true);
  }

  @Post('admin/cancellations/:id/decision')
  @Can('bookings.cancel.approve')
  @HttpCode(200)
  async decideCancel(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest) {
    const input = parseBody(CancellationDecisionSchema, body);
    await this.refunds.decideCancellation(p, id, input.approve, input.note, meta(req));
    return { ok: true };
  }

  @Post('admin/bookings/:id/refunds')
  @Can('refunds.request')
  @HttpCode(200)
  async requestRefund(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest) {
    return { id: await this.refunds.requestRefund(p, id, parseBody(RefundRequestSchema, body), meta(req)) };
  }

  @Post('admin/refunds/:id/decision')
  @Can('refunds.approve')
  @HttpCode(200)
  async decideRefund(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest) {
    const input = parseBody(RefundDecisionSchema, body);
    await this.refunds.decideRefund(p, id, input.approve, input.note, meta(req));
    return { ok: true };
  }

  @Post('admin/refunds/:id/offline-paid')
  @Can('payments.record')
  @HttpCode(200)
  async offlinePaid(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest) {
    await this.inScope(p, 'refund', id);
    await this.refunds.markOffline(p, id, parseBody(OfflineRefundSchema, body).reference, meta(req));
    return { ok: true };
  }

  @Post('admin/bookings/:id/documents/:number')
  @Can('bookings.read', 'payments.read')
  @HttpCode(200)
  async staffDocument(@Param('id', ParseUUIDPipe) id: string, @Param('number') n: string, @CurrentUser() p: Principal) {
    await this.refunds.staffBooking(p, id);
    return this.docs.one(id, decodeURIComponent(String(n)).slice(0, 40));
  }
}
