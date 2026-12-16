/**
 * Booking routes (Phase 2, DEC-17): quote → hold → checkout → tour desk confirmation, plus lookup and waitlist.
 * Customers buy without joining anything: quotes, holds and checkout work signed in or as a guest. A guest proves
 * ownership with the one-time token returned at hold time, or later with reference + checkout email.
 * Must never: accept a price from the client, or show a booking to anyone but its Customer, its token holder or staff.
 * Consumers: the website's tour, booking and dashboard pages; the staff booking desk.
 */
import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { SHARE_COOKIE, BOOKING_STATUSES, BookingLookupSchema, BookingTokenSchema, BookingDecisionSchema, CheckoutSchema, HoldSchema, QuoteRequestSchema, WaitlistSchema, type Booking, type Notice, type Quote } from '@c369/contracts';
import { parseBody } from '../common/validate';
import { AuthedRequest, Can, CurrentUser, Public, SignedIn, readCookie } from '../identity/access.guard';
import type { Principal } from '../identity/identity.service';
import { meta } from '../identity/auth.controller';
import { NotifyService } from '../notify/notify.service';
import { BookingService } from './booking.service';

const ref = (r: string) => String(r).trim().toUpperCase().slice(0, 20);

@Controller()
export class BookingController {
  constructor(
    @Inject(BookingService) private readonly bookings: BookingService,
    @Inject(NotifyService) private readonly notify: NotifyService,
  ) {}

  @Post('quotes')
  @Public()
  quote(@Body() body: unknown, @Req() req: AuthedRequest): Promise<Quote> {
    return this.bookings.quote(parseBody(QuoteRequestSchema, body), req.principal);
  }

  @Post('holds')
  @Public()
  hold(@Body() body: unknown, @Req() req: AuthedRequest) {
    return this.bookings.hold(parseBody(HoldSchema, body).quoteId, req.principal, readCookie(req, SHARE_COOKIE));
  }

  @Get('bookings/:ref')
  @Public()
  get(@Param('ref') r: string, @Query('t') token: string | undefined, @Req() req: AuthedRequest): Promise<Booking> {
    return this.bookings.byReference(ref(r), { user: req.principal, token: typeof token === 'string' ? token : undefined });
  }

  @Post('bookings/lookup')
  @Public()
  @HttpCode(200)
  lookup(@Body() body: unknown): Promise<Booking> {
    const input = parseBody(BookingLookupSchema, body);
    return this.bookings.lookup(input.reference, input.email);
  }

  @Post('bookings/:ref/checkout')
  @Public()
  @HttpCode(200)
  checkout(@Param('ref') r: string, @Body() body: unknown, @Req() req: AuthedRequest): Promise<Booking> {
    const token = parseBody(BookingTokenSchema, { token: (body as { token?: unknown } | null)?.token }).token;
    return this.bookings.checkout(ref(r), { user: req.principal, token }, parseBody(CheckoutSchema, body));
  }

  @Post('bookings/:ref/cancel')
  @Public()
  @HttpCode(200)
  cancel(@Param('ref') r: string, @Body() body: unknown, @Req() req: AuthedRequest): Promise<Booking> {
    return this.bookings.cancelByCustomer(ref(r), { user: req.principal, token: parseBody(BookingTokenSchema, body ?? {}).token });
  }

  @Get('me/bookings')
  @SignedIn()
  mine(@CurrentUser() p: Principal): Promise<Booking[]> {
    return this.bookings.mine(p);
  }

  @Post('waitlist')
  @Public()
  @HttpCode(200)
  waitlist(@Body() body: unknown, @Req() req: AuthedRequest) {
    return this.bookings.joinWaitlist(parseBody(WaitlistSchema, body), req.principal);
  }

  @Get('admin/bookings')
  @Can('bookings.read')
  queue(@CurrentUser() p: Principal, @Query('status') status?: string): Promise<Booking[]> {
    const s = (BOOKING_STATUSES as readonly string[]).includes(status ?? '') ? status : undefined;
    return this.bookings.queue(p, s);
  }

  @Get('admin/booking-counts')
  @Can('bookings.read')
  counts(@CurrentUser() p: Principal): Promise<Record<string, number>> {
    return this.bookings.counts(p);
  }

  @Get('admin/bookings/:id')
  @Can('bookings.read')
  one(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal): Promise<Booking> {
    return this.bookings.staffOne(p, id);
  }

  @Post('admin/bookings/:id/decision')
  @Can('bookings.update')
  @HttpCode(200)
  decide(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() p: Principal): Promise<Booking> {
    const input = parseBody(BookingDecisionSchema, body);
    return this.bookings.decide(p, id, input.action, input.reason);
  }

  /** Send a failed or sandboxed customer message again (0.9.0). */
  @Post('admin/notices/:id/retry')
  @Can('bookings.update')
  @HttpCode(200)
  retryNotice(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<Notice> {
    return this.notify.retry(p, id, meta(req));
  }

  @Get('admin/waitlist')
  @Can('bookings.read')
  waitlistQueue(@CurrentUser() p: Principal) {
    return this.bookings.waitlist(p);
  }
}
