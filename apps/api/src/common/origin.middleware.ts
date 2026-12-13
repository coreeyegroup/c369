/**
 * Cross-site request check for state-changing requests (POST, PUT, PATCH, DELETE).
 * Why: the session is a cookie, so another site must not be able to make the browser send a request with it.
 *      SameSite=Lax already blocks most of this; checking Origin against the requested host closes the rest.
 * Must never: block requests without an Origin header (server-to-server calls, curl); those carry no cookie from a browser.
 */
import { ForbiddenException, Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

@Injectable()
export class OriginCheckMiddleware implements NestMiddleware {
  use(req: Request, _res: Response, next: NextFunction): void {
    const origin = req.header('origin');
    if (SAFE.has(req.method) || !origin) return next();
    let host = '';
    try {
      host = new URL(origin).host;
    } catch {
      throw new ForbiddenException('Cross-site request refused.');
    }
    const allowed = [req.header('x-forwarded-host'), req.header('host')].filter(Boolean);
    if (!allowed.includes(host)) throw new ForbiddenException('Cross-site request refused.');
    next();
  }
}
