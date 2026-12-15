/**
 * Review routes (0.17.0, DEC-27).
 * Public: GET /api/reviews?tour=code (published reviews, empty while reviews are off), GET /api/bookings/:ref/review
 * and POST /api/bookings/:ref/review (the traveller, by account, booking link token or reference and checkout email).
 * Staff: GET /api/admin/reviews and POST /api/admin/reviews/:id/decision (catalog.publish, with a note).
 * Must never: publish without a person's decision, or return a review's booking details to the public.
 */
import { Body, Controller, Get, Inject, NotFoundException, Param, Post, Query, Req } from '@nestjs/common';
import { REVIEW_STATUSES, ReviewCreateSchema, ReviewDecisionSchema, type ReviewStaff, type ReviewState, type ReviewStatus, type ReviewSummary } from '@c369/contracts';
import { parseBody } from '../common/validate';
import { AuthedRequest, Can, CurrentUser, Public } from '../identity/access.guard';
import { meta } from '../identity/auth.controller';
import type { Principal } from '../identity/identity.service';
import { ReviewService } from './review.service';

const ref = (r: string) => String(r).trim().toUpperCase().slice(0, 20);
const UUID = /^[0-9a-f-]{36}$/;
const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);

@Controller()
export class ReviewController {
  constructor(@Inject(ReviewService) private readonly reviews: ReviewService) {}

  @Get('reviews')
  @Public()
  published(@Query('tour') tour?: string, @Query('limit') limit?: string): Promise<ReviewSummary> {
    const code = typeof tour === 'string' && /^[a-z0-9-]{3,60}$/.test(tour) ? tour : null;
    return this.reviews.published(code, Number(limit) || 20);
  }

  @Get('bookings/:ref/review')
  @Public()
  state(@Param('ref') r: string, @Query('t') token: unknown, @Query('email') email: unknown, @Req() req: AuthedRequest): Promise<ReviewState> {
    return this.reviews.state(ref(r), { user: req.principal, token: str(token), email: str(email) });
  }

  @Post('bookings/:ref/review')
  @Public()
  create(@Param('ref') r: string, @Body() body: unknown, @Req() req: AuthedRequest): Promise<ReviewState> {
    const input = parseBody(ReviewCreateSchema, body);
    return this.reviews.create(ref(r), input, { user: req.principal, token: input.token, email: input.email }, meta(req));
  }

  @Get('admin/reviews')
  @Can('catalog.publish')
  list(@CurrentUser() p: Principal, @Query('status') status?: string): Promise<ReviewStaff[]> {
    return this.reviews.list(p, (REVIEW_STATUSES as readonly string[]).includes(status ?? '') ? (status as ReviewStatus) : undefined);
  }

  @Post('admin/reviews/:id/decision')
  @Can('catalog.publish')
  decide(@Param('id') id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<ReviewStaff[]> {
    if (!UUID.test(id)) throw new NotFoundException('Review not found.');
    const d = parseBody(ReviewDecisionSchema, body);
    return this.reviews.decide(p, id, d.status, d.note, meta(req));
  }
}
