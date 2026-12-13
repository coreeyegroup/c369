/**
 * /api/access: permission catalogue, permission sets (draft → second-person approval → published), access requests
 * (request → second-person approval, optional last day), removal, and effective access per person (DEC-15).
 * Must never: decide access itself (AccessService and the database checks do), or return anything secret.
 */
import { BadRequestException, Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query, Req } from '@nestjs/common';
import { ActivateSchema, CONFLICTS, DecideSchema, UpdateSettingSchema, isPermissionCode, DraftSetSchema, PERMISSION_CATALOGUE, RequestAssignmentSchema, ReviseSetSchema, SetStatusSchema, type Assignment, type EffectiveAccess, type PermissionSet } from '@c369/contracts';
import { parseBody } from '../common/validate';
import { AuthedRequest, Can, CurrentUser, SignedIn } from './access.guard';
import { AccessService } from './access.service';
import { meta } from './auth.controller';
import type { Principal } from './identity.service';

@Controller('access')
export class AccessController {
  constructor(@Inject(AccessService) private readonly access: AccessService) {}

  @Get('catalogue')
  @Can('access.sets.read')
  catalogue() {
    return { permissions: PERMISSION_CATALOGUE, conflicts: CONFLICTS.map(([a, b, why]) => ({ a, b, why })) };
  }

  @Get('sets')
  @Can('access.sets.read')
  sets(): Promise<PermissionSet[]> {
    return this.access.sets();
  }

  @Post('sets')
  @Can('access.sets.draft')
  create(@Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<PermissionSet> {
    return this.access.createSet(p, parseBody(DraftSetSchema, body), meta(req));
  }

  @Post('sets/:id/versions')
  @Can('access.sets.draft')
  revise(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<PermissionSet> {
    const input = parseBody(ReviseSetSchema, body);
    return this.access.reviseSet(p, id, input.permissions, input.note, meta(req), input.limits);
  }

  @Post('sets/:id/versions/:versionId/decision')
  @Can('access.sets.approve')
  decideSet(
    @Param('id', ParseUUIDPipe) id: string, @Param('versionId', ParseUUIDPipe) versionId: string,
    @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest,
  ): Promise<PermissionSet> {
    const input = parseBody(DecideSchema, body);
    return this.access.decideVersion(p, id, versionId, input.approve, input.note, meta(req));
  }

  @Get('assignments')
  @Can('access.sets.read')
  assignments(@Query('status') status?: string): Promise<Assignment[]> {
    return this.access.assignments(typeof status === 'string' ? status : undefined);
  }

  @Post('assignments')
  @Can('access.assignments.request')
  request(@Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<Assignment> {
    return this.access.request(p, parseBody(RequestAssignmentSchema, body), meta(req));
  }

  @Post('assignments/:id/decision')
  @Can('access.assignments.approve')
  decide(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<Assignment> {
    const input = parseBody(DecideSchema, body);
    return this.access.decideAssignment(p, id, input.approve, input.note, meta(req));
  }

  @Post('assignments/:id/revoke')
  @Can('access.assignments.revoke')
  revoke(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<Assignment> {
    return this.access.revoke(p, id, parseBody(SetStatusSchema.pick({ reason: true }), body).reason, meta(req));
  }

  @Get('effective/:userId')
  @Can('access.sets.read')
  effective(@Param('userId', ParseUUIDPipe) userId: string): Promise<EffectiveAccess> {
    return this.access.effective(userId);
  }

  /* Options (DEC-16) */

  @Get('settings')
  @Can('access.sets.read')
  settings() {
    return this.access.settings();
  }

  @Put('settings')
  @Can('system.settings.configure')
  updateSetting(@Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest) {
    const input = parseBody(UpdateSettingSchema, body);
    return this.access.updateSetting(p, input.key, input.value, input.reason, meta(req));
  }

  /** Whether a person may act on an amount with a money permission now (set limits, the Owner threshold). */
  @Get('amount-check')
  @Can('access.sets.read')
  amountCheck(@Query('userId', ParseUUIDPipe) userId: string, @Query('code') code: string, @Query('paise') paise: string) {
    const amount = Number(paise);
    if (!isPermissionCode(String(code)) || !Number.isSafeInteger(amount) || amount <= 0) throw new BadRequestException('Give userId, a permission code and a whole amount in paise.');
    return this.access.checkAmount(userId, code, amount);
  }

  /** Turn on your eligible permissions for a while: two-step code and a reason. */
  @Post('activation')
  @SignedIn()
  @HttpCode(200)
  activate(@Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<EffectiveAccess> {
    const input = parseBody(ActivateSchema, body);
    return this.access.activate(p, input.hours, input.reason, input.code, meta(req));
  }

  @Post('activation/end')
  @SignedIn()
  @HttpCode(200)
  deactivate(@CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<EffectiveAccess> {
    return this.access.deactivate(p, meta(req));
  }
}
