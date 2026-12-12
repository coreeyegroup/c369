"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RequestContextMiddleware = void 0;
/**
 * Request id and one JSON access-log line per request.
 * Why: every log line and error can be traced to one request across Caddy, API and (later) workers.
 * Must never: log request bodies, cookies, authorization headers or query strings (they may hold personal data).
 * Consumers: AppModule applies it to every route.
 */
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const VALID_ID = /^[A-Za-z0-9._:-]{1,100}$/;
let RequestContextMiddleware = class RequestContextMiddleware {
    use(req, res, next) {
        const incoming = req.header('x-request-id');
        const id = incoming && VALID_ID.test(incoming) ? incoming : (0, node_crypto_1.randomUUID)();
        res.setHeader('x-request-id', id);
        req.id = id;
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
};
exports.RequestContextMiddleware = RequestContextMiddleware;
exports.RequestContextMiddleware = RequestContextMiddleware = __decorate([
    (0, common_1.Injectable)()
], RequestContextMiddleware);
//# sourceMappingURL=request-context.middleware.js.map