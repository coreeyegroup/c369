/**
 * Website text routes (0.9.0, DEC-19): GET /api/site (public), PUT /api/admin/site-settings (system.settings.configure).
 * Must never: change a setting without a reason (the schema requires one) or return anything but the public texts.
 */
import { Body, Controller, Get, Inject, Put, Req } from '@nestjs/common';
import { UpdateSiteSettingSchema, type SiteSettings } from '@c369/contracts';
import { parseBody } from '../common/validate';
import { AuthedRequest, Can, CurrentUser, Public } from '../identity/access.guard';
import { meta } from '../identity/auth.controller';
import type { Principal } from '../identity/identity.service';
import { SiteService } from './site.service';

@Controller()
export class SiteController {
  constructor(@Inject(SiteService) private readonly site: SiteService) {}

  @Get('site')
  @Public()
  settings(): Promise<SiteSettings> {
    return this.site.settings();
  }

  @Put('admin/site-settings')
  @Can('system.settings.configure')
  update(@Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<SiteSettings> {
    const input = parseBody(UpdateSiteSettingSchema, body);
    return this.site.update(p, input.key, input.value, input.reason, meta(req));
  }
}
