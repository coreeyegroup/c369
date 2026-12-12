/**
 * Request id and one JSON access-log line per request.
 * Why: every log line and error can be traced to one request across Caddy, API and (later) workers.
 * Must never: log request bodies, cookies, authorization headers or query strings (they may hold personal data).
 * Consumers: AppModule applies it to every route.
 */
import { Injectable, NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const VALID_ID = /^[A-Za-z0-9._:-]{1,100}$/;

@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    const incoming = req.header('x-request-id');
    const id = incoming && VALID_ID.test(incoming) ? incoming : randomUUID();
    res.setHeader('x-request-id', id);
    (req as Request & { id?: string }).id = id;
    const t0 = performance.now();
    res.on('finish', () => {
      console.log(JSON.stringify({
        level: res.statusCode >= 500 ? 'error' : 'info',
        msg: 'request',
        requestId: id,
        method: req.method,
        path: req.originalUrl.split('?')[0],
        status: res.statusCode,
        ms: Math.round(performance.now() - t0),
      }));
    });
    next();
  }
}
