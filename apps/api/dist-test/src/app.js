"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createApp = createApp;
/**
 * Builds the Nest application (shared by main.ts and the tests).
 * Must never: start listening by itself; the caller decides host and port.
 */
require("reflect-metadata");
const core_1 = require("@nestjs/core");
const app_module_1 = require("./app.module");
async function createApp(cfg) {
    const app = await core_1.NestFactory.create(app_module_1.AppModule.register(cfg), { logger: ['error', 'warn', 'log'] });
    app.setGlobalPrefix('api');
    app.enableShutdownHooks();
    const http = app.getHttpAdapter().getInstance();
    http.disable('x-powered-by');
    http.set('trust proxy', 'loopback'); // Caddy runs on the same host
    return app;
}
//# sourceMappingURL=app.js.map