/**
 * /api/auth: register (Customer only), sign in, sign out, who am I.
 * The session cookie is HttpOnly, SameSite=Lax, Secure in production, and lives at most 7 days.
 * Must never: put the token in a response body, or tell whether an email is registered on a failed sign-in.
 */
import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import { LoginSchema, RegisterSchema, type Account } from '@c369/contracts';
import { CONFIG, Config } from '../config';
import { parseBody } from '../common/validate';
import { AuthedRequest, CurrentUser, Public, SESSION_COOKIE } from './access.guard';
import { IdentityService, Principal, RequestMeta, SESSION_MAX_MS } from './identity.service';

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

  @Public()
  @Post('register')
  async register(@Body() body: unknown, @Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response): Promise<Account> {
    const input = parseBody(RegisterSchema, body);
    await this.identity.createAccount(input, ['customer'], null, meta(req), 'self-registration');
    const { token, account } = await this.identity.login(input.email, input.password, meta(req));
    this.setCookie(res, token);
    res.status(201);
    return account;
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: unknown, @Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response): Promise<Account> {
    const input = parseBody(LoginSchema, body);
    const { token, account } = await this.identity.login(input.email, input.password, meta(req));
    this.setCookie(res, token);
    return account;
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response): Promise<void> {
    if (req.principal) await this.identity.logout(req.principal, meta(req));
    res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: 'lax', secure: this.cfg.secureCookies, path: '/' });
  }

  @Get('me')
  async me(@CurrentUser() p: Principal): Promise<Account> {
    return (await this.identity.account(p.id))!;
  }
}
