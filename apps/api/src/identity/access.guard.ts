/**
 * Access control for every route: deny by default.
 * - @Public(): anyone (health checks, sign-in, registration).
 * - no decorator: any signed-in account.
 * - @Roles('admin', …): signed in and holding at least one of these roles.
 * - a temporary password (set by staff or the server) blocks everything except routes marked @AllowTemporaryPassword().
 * Record-level rules (whose record is this?) live in the services and controllers that load the record.
 * Must never: let a route through without a decision, or trust a role claim from the client.
 */
import { CanActivate, ExecutionContext, ForbiddenException, Inject, Injectable, SetMetadata, UnauthorizedException, createParamDecorator } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { RoleCode } from '@c369/contracts';
import { IdentityService, Principal } from './identity.service';

export const SESSION_COOKIE = 'c369_session';
const PUBLIC = 'c369:public';
const ROLES = 'c369:roles';
const TEMP_OK = 'c369:temporary-password-ok';

export const Public = () => SetMetadata(PUBLIC, true);
export const Roles = (...roles: RoleCode[]) => SetMetadata(ROLES, roles);
/** Routes someone with a temporary password may still use (who am I, change password). Everything else waits. */
export const AllowTemporaryPassword = () => SetMetadata(TEMP_OK, true);

export type AuthedRequest = Request & { principal?: Principal; id?: string };

export function readCookie(req: Request, name: string): string | undefined {
  for (const part of (req.header('cookie') ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

/** The signed-in person (the guard has already required one unless the route is public). */
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<AuthedRequest>().principal);

@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(IdentityService) private readonly identity: IdentityService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC, targets);
    req.principal = (await this.identity.principal(readCookie(req, SESSION_COOKIE)).catch(() => null)) ?? undefined;
    if (isPublic) return true;
    if (!req.principal) throw new UnauthorizedException('Please sign in.');
    if (req.principal.mustChangePassword && !this.reflector.getAllAndOverride<boolean>(TEMP_OK, targets)) {
      throw new ForbiddenException('Change your temporary password first.');
    }
    const roles = this.reflector.getAllAndOverride<RoleCode[] | undefined>(ROLES, targets);
    if (roles?.length && !roles.some((r) => req.principal!.roles.includes(r))) {
      throw new ForbiddenException('Your account does not have access to this.');
    }
    return true;
  }
}
