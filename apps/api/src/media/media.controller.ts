/**
 * Photo routes (0.9.0, DEC-19).
 * - POST /api/admin/tours/:id/media   body = the image bytes (Content-Type image/jpeg, image/png or image/webp),
 *   optional X-File-Name header (URI-encoded). Read by the raw-body middleware in app.ts, up to MEDIA_MAX_MB.
 * - GET  /api/admin/tours/:id/media   the tour's photo library.
 * - POST /api/admin/site-media      0.18.0 (DEC-28): a photo for the site photo library (system.settings.configure).
 * - GET  /api/admin/site-media      the site photo library's uploads.
 * - GET  /api/media/:id               the file: public once a published version shows it, otherwise catalogue staff.
 * Must never: send a stored file with a type other than the one checked at upload, or let a browser guess the type.
 */
import { Controller, Get, Headers, Inject, Param, ParseUUIDPipe, Post, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { MediaAsset } from '@c369/contracts';
import { AuthedRequest, Can, CurrentUser, Public } from '../identity/access.guard';
import { meta } from '../identity/auth.controller';
import type { Principal } from '../identity/identity.service';
import { MediaService } from './media.service';

@Controller()
export class MediaController {
  constructor(@Inject(MediaService) private readonly media: MediaService) {}

  @Post('admin/tours/:id/media')
  @Can('catalog.tours.update')
  upload(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest, @CurrentUser() p: Principal, @Headers('x-file-name') name?: string): Promise<MediaAsset> {
    let original = '';
    try {
      original = decodeURIComponent(name ?? '');
    } catch {
      original = '';
    }
    return this.media.upload(p, id, req.body, original, meta(req));
  }

  @Post('admin/site-media')
  @Can('system.settings.configure')
  uploadSite(@Req() req: AuthedRequest, @CurrentUser() p: Principal, @Headers('x-file-name') name?: string): Promise<MediaAsset> {
    let original = '';
    try {
      original = decodeURIComponent(name ?? '');
    } catch {
      original = '';
    }
    return this.media.uploadSite(p, req.body, original, meta(req));
  }

  @Get('admin/site-media')
  @Can('system.settings.configure')
  listSite(): Promise<MediaAsset[]> {
    return this.media.listSite();
  }

  @Get('admin/tours/:id/media')
  @Can('catalog.read', 'catalog.tours.update', 'catalog.publish')
  list(@Param('id', ParseUUIDPipe) id: string): Promise<MediaAsset[]> {
    return this.media.list(id);
  }

  @Get('media/:id')
  @Public()
  async file(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() who: Principal | undefined, @Req() req: AuthedRequest, @Res() res: Response): Promise<void> {
    const f = await this.media.read(id, who);
    res.set({
      'content-type': f.contentType,
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'",
      'cache-control': f.isPublic ? 'public, max-age=86400' : 'private, no-store',
      etag: f.etag,
    });
    if (req.headers['if-none-match'] === f.etag) {
      res.status(304).end();
      return;
    }
    res.status(200).send(f.data);
  }
}
