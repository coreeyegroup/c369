/**
 * /api/accounts/:id (record access) and /api/admin/* (account and role management).
 * Record rule: you can read your own account; holders of accounts.record.read (support, compliance, auditors,
 * administrators) can read any.
 * Anyone else gets 404, the same answer as a missing account, so ids cannot be probed.
 * Admin rules (permissions, DEC-15): access.users.* for accounts, access.roles.grant for built-in roles; only
 * Developers touch Admin/Developer roles and accounts; nobody changes their own; every change needs a reason.
 * Must never: return password hashes or session tokens.
 */
import { BadRequestException, Body, Controller, Delete, Get, Inject, NotFoundException, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { ChangeDetailsSchema, CreateAccountSchema, GrantRoleSchema, RoleCodeSchema, SetStatusSchema, type Account, type AccountSummary, type AuditEvent, type CreatedAccount, type Role, type RoleCode } from '@c369/contracts';
import { parseBody } from '../common/validate';
import { AuthedRequest, Can, CurrentUser, SignedIn } from './access.guard';
import { meta } from './auth.controller';
import { IdentityService, Principal } from './identity.service';


@Controller()
export class AccountsController {
  constructor(@Inject(IdentityService) private readonly identity: IdentityService) {}

  @Get('roles')
  @SignedIn()
  roles(): Promise<Role[]> {
    return this.identity.roles();
  }

  @Get('accounts/:id')
  @SignedIn()
  async account(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal): Promise<Account> {
    const allowed = p.id === id || p.permissions.includes('accounts.record.read');
    const account = allowed ? await this.identity.account(id) : null;
    if (!account) throw new NotFoundException('Account not found.');
    return account;
  }

  /** Newest first; `q` searches every account (email, name or role code), `limit` 1 to 500 (default 200). */
  @Get('admin/accounts')
  @Can('access.users.read')
  list(@Query('q') q?: string, @Query('limit') limit?: string): Promise<Account[]> {
    const n = limit === undefined ? 200 : Number(limit);
    if (!Number.isInteger(n) || n < 1 || n > 500) throw new BadRequestException('limit: 1 to 500');
    if (q !== undefined && (typeof q !== 'string' || q.length > 254)) throw new BadRequestException('q: up to 254 characters');
    return this.identity.listAccounts(n, q);
  }

  @Get('admin/accounts/summary')
  @Can('access.users.read')
  summary(): Promise<AccountSummary> {
    return this.identity.accountSummary();
  }

  /** An administrator creates an account (e.g. staff) and hands over the one-time password shown here once. */
  @Post('admin/accounts')
  @Can('access.users.create')
  async create(@Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<CreatedAccount> {
    const input = parseBody(CreateAccountSchema, body);
    const oneTimePassword = randomBytes(15).toString('base64url');
    const account = await this.identity.createAccount(
      { email: input.email, username: input.username, mobile: input.mobile, displayName: input.displayName, password: oneTimePassword },
      [...new Set(input.roles)], p.id, meta(req), input.reason, p, true,
    );
    return { account, oneTimePassword };
  }

  /** A new temporary password for someone who forgot theirs (shown once; they must change it at sign-in). */
  @Post('admin/accounts/:id/password-reset')
  @Can('access.users.update')
  async resetPassword(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<CreatedAccount> {
    const reason = parseBody(SetStatusSchema.pick({ reason: true }), body).reason;
    const oneTimePassword = randomBytes(15).toString('base64url');
    await this.identity.resetPassword(id, oneTimePassword, reason, p, meta(req));
    return { account: (await this.identity.account(id))!, oneTimePassword };
  }

  /** Corrects someone's name, email, mobile number or user ID (0.27.0). */
  @Post('admin/accounts/:id/details')
  @Can('access.users.update')
  changeDetails(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<Account> {
    const { reason, ...details } = parseBody(ChangeDetailsSchema, body);
    return this.identity.changeDetails(p, id, details, reason, meta(req));
  }

  /** Turns two-step sign-in off for someone who lost their phone and recovery codes. */
  @Post('admin/accounts/:id/mfa-reset')
  @Can('access.users.update')
  resetMfa(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<Account> {
    const reason = parseBody(SetStatusSchema.pick({ reason: true }), body).reason;
    return this.identity.mfaReset(p, id, reason, meta(req));
  }

  @Get('admin/audit')
  @Can('audit.read')
  audit(@Query('limit') limit?: string, @Query('before') before?: string): Promise<AuditEvent[]> {
    const n = limit === undefined ? 50 : Number(limit);
    if (!Number.isInteger(n) || n < 1 || n > 500) throw new BadRequestException('limit: 1 to 500');
    if (before !== undefined && !/^\d{1,19}$/.test(before)) throw new BadRequestException('before: an event id');
    return this.identity.auditLog(n, before);
  }

  @Post('admin/accounts/:id/roles')
  @Can('access.roles.grant')
  grant(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<Account> {
    const input = parseBody(GrantRoleSchema, body);
    return this.identity.grantRole(p, id, input.role, input.reason, meta(req));
  }

  @Delete('admin/accounts/:id/roles/:role')
  @Can('access.roles.grant')
  revoke(@Param('id', ParseUUIDPipe) id: string, @Param('role') role: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<Account> {
    const code = RoleCodeSchema.safeParse(role);
    if (!code.success) throw new NotFoundException('Unknown role.');
    const reason = parseBody(SetStatusSchema.pick({ reason: true }), body).reason;
    return this.identity.revokeRole(p, id, code.data, reason, meta(req));
  }

  @Post('admin/accounts/:id/status')
  @Can('access.users.update')
  status(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<Account> {
    const input = parseBody(SetStatusSchema, body);
    return this.identity.setStatus(p, id, input.status, input.reason, meta(req));
  }
}
