/**
 * Private consultation enquiry routes (0.15.0, DEC-25).
 * Public: POST /api/enquiries (answers with a reference only).
 * Staff: GET /api/admin/enquiries (cases.read), POST /api/admin/enquiries/:id/status (cases.update, with a note).
 * Must never: let the public read an enquiry back, or change one without a note.
 */
import { Body, Controller, Get, Inject, NotFoundException, Param, Post, Query, Req } from '@nestjs/common';
import { ENQUIRY_STATUSES, EnquiryActionSchema, EnquiryCreateSchema, type EnquiryStaff, type EnquiryStatus } from '@c369/contracts';
import { parseBody } from '../common/validate';
import { AuthedRequest, Can, CurrentUser, Public } from '../identity/access.guard';
import { meta } from '../identity/auth.controller';
import type { Principal } from '../identity/identity.service';
import { EnquiryService } from './enquiry.service';

const UUID = /^[0-9a-f-]{36}$/;

@Controller()
export class EnquiryController {
  constructor(@Inject(EnquiryService) private readonly enquiries: EnquiryService) {}

  @Post('enquiries')
  @Public()
  create(@Body() body: unknown, @Req() req: AuthedRequest): Promise<{ reference: string }> {
    return this.enquiries.create(parseBody(EnquiryCreateSchema, body), meta(req));
  }

  @Get('admin/enquiries')
  @Can('cases.read')
  list(@CurrentUser() p: Principal, @Query('status') status?: string): Promise<EnquiryStaff[]> {
    const s = (ENQUIRY_STATUSES as readonly string[]).includes(status ?? '') ? (status as EnquiryStatus) : undefined;
    return this.enquiries.list(p, s);
  }

  @Post('admin/enquiries/:id/status')
  @Can('cases.update')
  move(@Param('id') id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<EnquiryStaff> {
    if (!UUID.test(id)) throw new NotFoundException('Enquiry not found.');
    const a = parseBody(EnquiryActionSchema, body);
    return this.enquiries.move(p, id, a.status, a.note, meta(req));
  }
}
