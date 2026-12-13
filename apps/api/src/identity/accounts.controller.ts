/**
 * /api/accounts/:id (record access) and /api/admin/* (account and role management).
 * Record rule: you can read your own account; support, compliance, auditors and administrators can read any.
 * Anyone else gets 404, the same answer as a missing account, so ids cannot be probed.
 * Admin rules: only administrators change roles or status; nobody changes their own; every change needs a reason.
 * Must never: return password hashes or session tokens.
 */
import { Body, Controller, Delete, Get, Inject, NotFoundException, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { GrantRoleSchema, RoleCodeSchema, SetStatusSchema, type Account, type Role, type RoleCode } from '@c369/contracts';
import { parseBody } from '../common/validate';
import { AuthedRequest, CurrentUser, Roles } from './access.guard';
import { meta } from './auth.controller';
import { IdentityService, Principal } from './identity.service';

const READ_ANY: RoleCode[] = ['admin', 'support', 'compliance', 'auditor'];

@Controller()
export class AccountsController {
  constructor(@Inject(IdentityService) private readonly identity: IdentityService) {}

  @Get('roles')
  roles(): Promise<Role[]> {
    return this.identity.roles();
  }

  @Get('accounts/:id')
  async account(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() p: Principal): Promise<Account> {
    const allowed = p.id === id || p.roles.some((r) => READ_ANY.includes(r));
    const account = allowed ? await this.identity.account(id) : null;
    if (!account) throw new NotFoundException('Account not found.');
    return account;
  }

  @Get('admin/accounts')
  @Roles('admin', 'auditor')
  list(): Promise<Account[]> {
    return this.identity.listAccounts();
  }

  @Post('admin/accounts/:id/roles')
  @Roles('admin')
  grant(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<Account> {
    const input = parseBody(GrantRoleSchema, body);
    return this.identity.grantRole(p, id, input.role, input.reason, meta(req));
  }

  @Delete('admin/accounts/:id/roles/:role')
  @Roles('admin')
  revoke(@Param('id', ParseUUIDPipe) id: string, @Param('role') role: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<Account> {
    const code = RoleCodeSchema.safeParse(role);
    if (!code.success) throw new NotFoundException('Unknown role.');
    const reason = parseBody(SetStatusSchema.pick({ reason: true }), body).reason;
    return this.identity.revokeRole(p, id, code.data, reason, meta(req));
  }

  @Post('admin/accounts/:id/status')
  @Roles('admin')
  status(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<Account> {
    const input = parseBody(SetStatusSchema, body);
    return this.identity.setStatus(p, id, input.status, input.reason, meta(req));
  }
}
