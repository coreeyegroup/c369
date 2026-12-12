/**
 * Request id and one JSON access-log line per request.
 * Why: every log line and error can be traced to one request across Caddy, API and (later) workers.
 * Must never: log request bodies, cookies, authorization headers or query strings (they may hold personal data).
 * Consumers: AppModule applies it to every route.
 */
import { NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
export declare class RequestContextMiddleware implements NestMiddleware {
    use(req: Request, res: Response, next: NextFunction): void;
}
