/**
 * Tour catalogue routes (Phase 2, DEC-17).
 * - Public: published tours with open departures (GET /api/tours, GET /api/tours/:code).
 * - Staff: drafts, submit for review, second-person publish, departures and the booking options.
 * Must never: show a draft, a supplier name or an internal note on a public route, or let one person publish a version
 * they submitted (CatalogService and the database check both refuse).
 * Consumers: the website's /tours pages and the staff catalogue screens.
 */
import { Body, Controller, Get, Inject, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req } from '@nestjs/common';
import { DecideSchema, TourNoteSchema, NewDepartureSchema, NewTourSchema, TourDraftSchema, UpdateBookingSettingSchema, UpdateDepartureSchema, TOUR_CATEGORIES, type TourAdmin, type TourPublic } from '@c369/contracts';
import { parseBody } from '../common/validate';
import { AuthedRequest, Can, CurrentUser, Public } from '../identity/access.guard';
import { meta } from '../identity/auth.controller';
import type { Principal } from '../identity/identity.service';
import { CatalogService } from './catalog.service';


@Controller()
export class CatalogController {
  constructor(@Inject(CatalogService) private readonly catalog: CatalogService) {}

  @Get('tours')
  @Public()
  list(@Query('category') category?: string): Promise<TourPublic[]> {
    const c = (TOUR_CATEGORIES as readonly string[]).includes(category ?? '') ? category : undefined;
    return this.catalog.publicList(c);
  }

  @Get('tours/:code')
  @Public()
  one(@Param('code') code: string): Promise<TourPublic> {
    return this.catalog.publicOne(String(code).toLowerCase());
  }

  @Get('admin/tours')
  @Can('catalog.read', 'catalog.tours.update', 'catalog.publish')
  adminList(): Promise<TourAdmin[]> {
    return this.catalog.adminList();
  }

  @Get('admin/tours/:id')
  @Can('catalog.read', 'catalog.tours.update', 'catalog.publish')
  adminOne(@Param('id', ParseUUIDPipe) id: string): Promise<TourAdmin> {
    return this.catalog.adminOne(id);
  }

  @Post('admin/tours')
  @Can('catalog.tours.update')
  create(@Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<TourAdmin> {
    const input = parseBody(NewTourSchema, body);
    return this.catalog.create(p, input.code, input.draft, meta(req));
  }

  @Put('admin/tours/:id/draft')
  @Can('catalog.tours.update')
  saveDraft(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<TourAdmin> {
    return this.catalog.saveDraft(p, id, parseBody(TourDraftSchema, body), meta(req));
  }

  @Post('admin/tours/:id/submit')
  @Can('catalog.tours.update')
  submit(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<TourAdmin> {
    return this.catalog.submit(p, id, parseBody(TourNoteSchema, body ?? {}).note, meta(req));
  }

  @Post('admin/tours/:id/versions/:versionId/decision')
  @Can('catalog.publish')
  decide(
    @Param('id', ParseUUIDPipe) id: string, @Param('versionId', ParseUUIDPipe) versionId: string,
    @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest,
  ): Promise<TourAdmin> {
    const input = parseBody(DecideSchema, body);
    return this.catalog.decide(p, id, versionId, input.approve, input.note, meta(req));
  }

  @Post('admin/tours/:id/departures')
  @Can('catalog.departures.update')
  addDeparture(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<TourAdmin> {
    return this.catalog.addDeparture(p, id, parseBody(NewDepartureSchema, body), meta(req));
  }

  @Patch('admin/departures/:id')
  @Can('catalog.departures.update')
  updateDeparture(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<TourAdmin> {
    return this.catalog.updateDeparture(p, id, parseBody(UpdateDepartureSchema, body), meta(req));
  }

  @Get('admin/booking-settings')
  @Can('catalog.read', 'bookings.read', 'system.settings.configure')
  settings() {
    return this.catalog.settings();
  }

  @Put('admin/booking-settings')
  @Can('system.settings.configure')
  updateSetting(@Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest) {
    const input = parseBody(UpdateBookingSettingSchema, body);
    return this.catalog.updateSetting(p, input.key, input.value, input.reason, meta(req));
  }
}
