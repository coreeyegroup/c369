/**
 * Website pages and complaints routes (0.10.0, DEC-20).
 * Public: GET /api/site/pages/:slug, POST /api/grievances, POST /api/grievances/lookup.
 * Staff: /api/admin/pages (site.pages.edit to draft and submit, site.pages.publish to decide),
 *        /api/admin/grievances (cases.read to list, cases.update to acknowledge, cases.close to resolve).
 * Must never: serve a draft page publicly, or reveal whether a complaint ticket exists without its email.
 */
import { Body, Controller, Get, HttpCode, Inject, NotFoundException, Param, Post, Put, Query, Req } from '@nestjs/common';
import {
  GRIEVANCE_STATUSES,
  GrievanceActionSchema,
  GrievanceCreateSchema,
  GrievanceLookupSchema,
  PageDecisionSchema,
  PageDraftSchema,
  PageSubmitSchema,
  isSitePageSlug,
  type GrievancePublic,
  type GrievanceStaff,
  type GrievanceStatus,
  type SitePageAdmin,
  type SitePagePublic,
  type SitePageSlug,
} from '@c369/contracts';
import { parseBody } from '../common/validate';
import { AuthedRequest, Can, CurrentUser, Public } from '../identity/access.guard';
import { meta } from '../identity/auth.controller';
import type { Principal } from '../identity/identity.service';
import { GrievanceService } from './grievance.service';
import { PagesService } from './pages.service';

const slugOf = (s: string): SitePageSlug => {
  if (!isSitePageSlug(s)) throw new NotFoundException('Page not found.');
  return s;
};
const UUID = /^[0-9a-f-]{36}$/;
const idOf = (s: string) => {
  if (!UUID.test(s)) throw new NotFoundException('Not found.');
  return s;
};

@Controller()
export class PagesController {
  constructor(
    @Inject(PagesService) private readonly pages: PagesService,
    @Inject(GrievanceService) private readonly grievances: GrievanceService,
  ) {}

  @Get('site/pages/:slug')
  @Public()
  page(@Param('slug') slug: string): Promise<SitePagePublic> {
    return this.pages.live(slugOf(slug));
  }

  @Get('admin/pages')
  @Can('site.pages.edit', 'site.pages.publish')
  all(): Promise<SitePageAdmin[]> {
    return this.pages.adminAll();
  }

  @Put('admin/pages/:slug/draft')
  @Can('site.pages.edit')
  draft(@Param('slug') slug: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<SitePageAdmin> {
    return this.pages.saveDraft(p, slugOf(slug), parseBody(PageDraftSchema, body), meta(req));
  }

  @Post('admin/pages/:slug/submit')
  @Can('site.pages.edit')
  submit(@Param('slug') slug: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<SitePageAdmin> {
    return this.pages.submit(p, slugOf(slug), parseBody(PageSubmitSchema, body).note, meta(req));
  }

  @Post('admin/pages/:slug/versions/:id/decision')
  @Can('site.pages.publish')
  decide(@Param('slug') slug: string, @Param('id') id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<SitePageAdmin> {
    const d = parseBody(PageDecisionSchema, body);
    return this.pages.decide(p, slugOf(slug), idOf(id), d.approve, d.note, meta(req));
  }

  @Post('grievances')
  @Public()
  file(@Body() body: unknown, @Req() req: AuthedRequest): Promise<GrievancePublic> {
    return this.grievances.create(parseBody(GrievanceCreateSchema, body), meta(req));
  }

  @Post('grievances/lookup')
  @Public()
  @HttpCode(200)
  lookup(@Body() body: unknown): Promise<GrievancePublic> {
    const input = parseBody(GrievanceLookupSchema, body);
    return this.grievances.lookup(input.ticket, input.email);
  }

  @Get('admin/grievances')
  @Can('cases.read')
  list(@CurrentUser() p: Principal, @Query('status') status?: string): Promise<GrievanceStaff[]> {
    const s = (GRIEVANCE_STATUSES as readonly string[]).includes(status ?? '') ? (status as GrievanceStatus) : undefined;
    return this.grievances.list(p, s);
  }

  @Post('admin/grievances/:id/acknowledge')
  @Can('cases.update')
  acknowledge(@Param('id') id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<GrievanceStaff> {
    return this.grievances.acknowledge(p, idOf(id), parseBody(GrievanceActionSchema, body).note, meta(req));
  }

  @Post('admin/grievances/:id/resolve')
  @Can('cases.close')
  resolve(@Param('id') id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<GrievanceStaff> {
    return this.grievances.resolve(p, idOf(id), parseBody(GrievanceActionSchema, body).note, meta(req));
  }
}
