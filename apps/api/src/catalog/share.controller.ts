/**
 * Share link routes (0.21.0, DEC-31): a Member's own link and its counts; the first name behind the link this visitor
 * opened (for the "Shared with you by" line, which the website shows only while its switch is on).
 * Must never: show anything about a Member but their first name, or any customer detail to a Member.
 * Consumers: the Member dashboard, the share buttons on tour pages, the site header.
 */
import { Controller, Get, Inject, Req } from '@nestjs/common';
import { SHARE_COOKIE, type ShareMine } from '@c369/contracts';
import { AuthedRequest, CurrentUser, Public, SignedIn, readCookie } from '../identity/access.guard';
import type { Principal } from '../identity/identity.service';
import { ShareService } from './share.service';

@Controller()
export class ShareController {
  constructor(@Inject(ShareService) private readonly shares: ShareService) {}

  @Get('me/share')
  @SignedIn()
  mine(@CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<ShareMine> {
    return this.shares.mine(p, req.id);
  }

  @Get('share/by')
  @Public()
  async by(@Req() req: AuthedRequest): Promise<{ name: string }> {
    return (await this.shares.sharedBy(readCookie(req, SHARE_COOKIE))) ?? { name: '' };
  }
}
