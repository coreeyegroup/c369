/**
 * /api/auth: register (Customer only), sign in (Member ID, mobile, email or user ID; then the authenticator code when
 * two-step sign-in is on), sign out, who am I, change password, change your own name, mobile and email, set up or turn off two-step sign-in.
 * The session cookie is HttpOnly, SameSite=Lax, Secure in production, and lives at most 7 days. Between the password
 * and the code a 5-minute challenge cookie (HttpOnly, path /api/auth) is used instead.
 * Must never: put a token in a response body, or tell whether an identifier is registered on a failed sign-in.
 */
import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import {
  ChangeOwnDetailsSchema, ChangePasswordSchema, LoginCodeSchema, LoginSchema, MfaConfirmSchema, MfaDisableSchema, RegisterSchema,
  type Account, type MfaSetup,
} from '@c369/contracts';
import { CONFIG, Config } from '../config';
import { parseBody } from '../common/validate';
import { AllowTemporaryPassword, AuthedRequest, CurrentUser, Public, SESSION_COOKIE, SignedIn, readCookie } from './access.guard';
import { CHALLENGE_MS, IdentityService, Principal, RequestMeta, SESSION_MAX_MS } from './identity.service';

export const CHALLENGE_COOKIE = 'c369_mfa';

export const meta = (req: AuthedRequest): RequestMeta => ({ requestId: req.id, ip: req.ip, userAgent: req.header('user-agent') });

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(CONFIG) private readonly cfg: Config,
  ) {}

  private setCookie(res: Response, token: string): void {
    res.cookie(SESSION_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: this.cfg.secureCookies, path: '/', maxAge: SESSION_MAX_MS });
  }

  private challengeCookie(res: Response, token: string | null): void {
    const opts = { httpOnly: true, sameSite: 'strict' as const, secure: this.cfg.secureCookies, path: '/api/auth' };
    if (token) res.cookie(CHALLENGE_COOKIE, token, { ...opts, maxAge: CHALLENGE_MS });
    else res.clearCookie(CHALLENGE_COOKIE, opts);
  }

  @Public()
  @Post('register')
  async register(@Body() body: unknown, @Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response): Promise<Account> {
    const input = parseBody(RegisterSchema, body);
    await this.identity.createAccount(input, ['customer'], null, meta(req), 'self-registration');
    const out = await this.identity.login((input.email ?? input.mobile)!, input.password, meta(req));
    this.setCookie(res, out.token!);
    res.status(201);
    return out.account!;
  }

  /** 200 with the account, or 200 with { mfaRequired: true } when the authenticator code is needed next. */
  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: unknown, @Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response): Promise<Account | { mfaRequired: true }> {
    const input = parseBody(LoginSchema, body);
    const out = await this.identity.login(input.login, input.password, meta(req));
    if (out.mfa) {
      this.challengeCookie(res, out.mfa);
      return { mfaRequired: true };
    }
    this.setCookie(res, out.token!);
    return out.account!;
  }

  @Public()
  @Post('login/code')
  @HttpCode(200)
  async loginCode(@Body() body: unknown, @Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response): Promise<Account> {
    const input = parseBody(LoginCodeSchema, body);
    const out = await this.identity.verifyLoginCode(readCookie(req, CHALLENGE_COOKIE), input.code, meta(req));
    this.challengeCookie(res, null);
    this.setCookie(res, out.token);
    return out.account;
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response): Promise<void> {
    if (req.principal) await this.identity.logout(req.principal, meta(req));
    res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: 'lax', secure: this.cfg.secureCookies, path: '/' });
  }

  @Get('me')
  @SignedIn()
  @AllowTemporaryPassword()
  async me(@CurrentUser() p: Principal): Promise<Account> {
    return { ...(await this.identity.account(p.id))!, permissions: p.permissions, withheld: p.withheld, activeUntil: p.activeUntil?.toISOString() ?? null };
  }

  @Post('password')
  @HttpCode(200)
  @SignedIn()
  @AllowTemporaryPassword()
  changePassword(@Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<Account> {
    const input = parseBody(ChangePasswordSchema, body);
    return this.identity.changePassword(p, input.currentPassword, input.newPassword, meta(req));
  }

  /** Your own name, mobile and email, confirmed with your password. */
  @Post('details')
  @HttpCode(200)
  @SignedIn()
  changeDetails(@Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<Account> {
    const { currentPassword, ...details } = parseBody(ChangeOwnDetailsSchema, body);
    return this.identity.changeOwnDetails(p, currentPassword, details, meta(req));
  }

  @Post('mfa/setup')
  @HttpCode(200)
  @SignedIn()
  mfaSetup(@CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<MfaSetup> {
    return this.identity.mfaSetup(p, meta(req));
  }

  @Post('mfa/confirm')
  @HttpCode(200)
  @SignedIn()
  async mfaConfirm(@Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<{ recoveryCodes: string[] }> {
    const input = parseBody(MfaConfirmSchema, body);
    return { recoveryCodes: await this.identity.mfaConfirm(p, input.code, meta(req)) };
  }

  @Post('mfa/disable')
  @HttpCode(200)
  @SignedIn()
  mfaDisable(@Body() body: unknown, @CurrentUser() p: Principal, @Req() req: AuthedRequest): Promise<Account> {
    const input = parseBody(MfaDisableSchema, body);
    return this.identity.mfaDisable(p, input.password, input.code, meta(req));
  }
}
