/**
 * Aftercare, supplier and phone-booking routes for staff (0.23.0, DEC-33). Each route declares its permission;
 * record scope is checked in AftercareService.
 * Must never: be reachable without a permission, or show supplier records to the public.
 * Consumers: the booking desk, the Suppliers page, the phone booking form.
 */
import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Req } from '@nestjs/common';
import { AddonChangeSchema, BookingSupplierInputSchema, FulfillmentSchema, ItineraryChangeSchema, PhoneBookingSchema, RecoveryInputSchema, SubstitutionSchema, SupplierInputSchema, type Booking } from '@c369/contracts';
import { parseBody } from '../common/validate';
import { AuthedRequest, Can, CurrentUser } from '../identity/access.guard';
import type { Principal } from '../identity/identity.service';
import { meta } from '../identity/auth.controller';
import { BookingService } from '../catalog/booking.service';
import { AftercareService } from './aftercare.service';

@Controller()
export class AftercareController {
  constructor(
    @Inject(AftercareService) private readonly care: AftercareService,
    @Inject(BookingService) private readonly bookings: BookingService,
  ) {}

  @Post('admin/bookings/:id/substitution')
  @Can('bookings.update')
  @HttpCode(200)
  async substitute(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<Booking> {
    const i = parseBody(SubstitutionSchema, body);
    await this.care.substitute(p, id, i.position, i.traveller, i.reason, meta(req));
    return this.bookings.load(id, true);
  }

  @Post('admin/bookings/:id/addons')
  @Can('bookings.update')
  @HttpCode(200)
  async addon(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<Booking> {
    const i = parseBody(AddonChangeSchema, body);
    await this.care.addon(p, id, i.code, i.action, i.reason, meta(req));
    return this.bookings.load(id, true);
  }

  @Post('admin/bookings/:id/itinerary')
  @Can('bookings.update')
  @HttpCode(200)
  async itinerary(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<Booking> {
    const i = parseBody(ItineraryChangeSchema, body);
    await this.care.itinerary(p, id, i.change, i.priceDelta, i.reason, meta(req));
    return this.bookings.load(id, true);
  }

  @Post('admin/bookings/:id/fulfillment')
  @Can('bookings.update')
  @HttpCode(200)
  async fulfil(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<Booking> {
    const i = parseBody(FulfillmentSchema, body);
    await this.care.fulfil(p, id, i.outcome, i.evidence, i.noShowPositions, meta(req));
    return this.bookings.load(id, true);
  }

  @Post('admin/bookings/:id/voucher')
  @Can('bookings.update')
  @HttpCode(200)
  async voucher(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal, @Req() req: AuthedRequest) {
    return { number: await this.care.issueVoucher(p, id, meta(req)) };
  }

  @Post('admin/bookings/:id/suppliers')
  @Can('bookings.update', 'suppliers.update')
  @HttpCode(200)
  async bookingSupplier(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<Booking> {
    await this.care.bookingSupplier(p, id, parseBody(BookingSupplierInputSchema, body), meta(req));
    return this.bookings.load(id, true);
  }

  @Post('admin/bookings/:id/recoveries')
  @Can('suppliers.update')
  @HttpCode(200)
  async addRecovery(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest) {
    await this.care.saveRecovery(p, id, null, parseBody(RecoveryInputSchema, body), meta(req));
    return { ok: true };
  }

  @Put('admin/bookings/:id/recoveries/:rid')
  @Can('suppliers.update')
  async updateRecovery(@Param('id', ParseUUIDPipe) id: string, @Param('rid', ParseUUIDPipe) rid: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest) {
    await this.care.saveRecovery(p, id, rid, parseBody(RecoveryInputSchema, body), meta(req));
    return { ok: true };
  }

  @Get('admin/recoveries')
  @Can('suppliers.read', 'payments.read')
  recoveries() {
    return this.care.recoveries();
  }

  @Post('admin/phone-bookings')
  @Can('bookings.create')
  @HttpCode(200)
  phone(@Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<Booking> {
    return this.care.phoneBooking(p, parseBody(PhoneBookingSchema, body), meta(req));
  }

  @Get('admin/suppliers')
  @Can('suppliers.read', 'bookings.update')
  suppliers() {
    return this.care.suppliers();
  }

  @Post('admin/suppliers')
  @Can('suppliers.update')
  @HttpCode(200)
  async create(@Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest) {
    return { id: await this.care.saveSupplier(p, null, parseBody(SupplierInputSchema, body), meta(req)) };
  }

  @Put('admin/suppliers/:id')
  @Can('suppliers.update')
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest) {
    return { id: await this.care.saveSupplier(p, id, parseBody(SupplierInputSchema, body), meta(req)) };
  }

  @Get('admin/manifests')
  @Can('suppliers.read', 'bookings.read')
  departures() {
    return this.care.departures();
  }

  @Get('admin/manifests/:departureId')
  @Can('suppliers.read', 'bookings.read')
  manifest(@Param('departureId', ParseUUIDPipe) id: string, @CurrentUser() p: Principal) {
    return this.care.manifest(p, id);
  }
}
