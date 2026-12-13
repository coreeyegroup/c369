/**
 * Access control for every route: deny by default. Each route declares exactly one rule:
 * - @Public(): anyone (health checks, sign-in, registration).
 * - @SignedIn(): any signed-in account (its own data; record rules in the service).
 * - @Can('module.resource.action', …): signed in and holding at least one of these permissions (DEC-15).
 * A route with no rule is refused. Permissions come from the database on each request (built-in sets carried by
 * roles plus active, unexpired permission-set assignments), never from the client.
 * A temporary password blocks everything except routes marked @AllowTemporaryPassword().
 * Must never: let a route through without a decision, check a role name, or trust an access claim from the client.
 */
import { CanActivate, ExecutionContext, ForbiddenException, Inject, Injectable, SetMetadata, UnauthorizedException, createParamDecorator } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { PermissionCode } from '@c369/contracts';
import { IdentityService, Principal } from './identity.service';

export const SESSION_COOKIE = 'c369_session';
const PUBLIC = 'c369:public';
const SIGNED_IN = 'c369:signed-in';
const CAN = 'c369:can';
const TEMP_OK = 'c369:temporary-password-ok';

export const Public = () => SetMetadata(PUBLIC, true);
export const SignedIn = () => SetMetadata(SIGNED_IN, true);
export const Can = (...permissions: PermissionCode[]) => SetMetadata(CAN, permissions);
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
    const signedIn = this.reflector.getAllAndOverride<boolean>(SIGNED_IN, targets);
    const can = this.reflector.getAllAndOverride<PermissionCode[] | undefined>(CAN, targets);
    if (!isPublic && !signedIn && !can?.length) throw new ForbiddenException('This route declares no access rule.');
    req.principal = (await this.identity.principal(readCookie(req, SESSION_COOKIE)).catch(() => null)) ?? undefined;
    if (isPublic) return true;
    if (!req.principal) throw new UnauthorizedException('Please sign in.');
    if (req.principal.mustChangePassword && !this.reflector.getAllAndOverride<boolean>(TEMP_OK, targets)) {
      throw new ForbiddenException('Change your temporary password first.');
    }
    if (can?.length && !can.some((p) => req.principal!.permissions.includes(p))) {
      throw new ForbiddenException('Your account does not have access to this.');
    }
    return true;
  }
}
