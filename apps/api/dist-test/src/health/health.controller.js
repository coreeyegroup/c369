"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.HealthController = void 0;
/**
 * GET /api/health (liveness) and GET /api/ready (readiness).
 * Why: deploy, Caddy checks and monitoring need a cheap "process is up" answer and a separate
 *      "can serve traffic" answer (database reachable, no pending or edited migrations).
 * Must never: leak connection strings or stack traces; readiness answers 503 when not ready.
 * Dependencies: DatabaseService, migrator. Consumers: scripts/server-deploy.sh, scripts/smoke.mjs, web home page.
 */
const common_1 = require("@nestjs/common");
const config_1 = require("../config");
const database_service_1 = require("../db/database.service");
const migrator_1 = require("../db/migrator");
let HealthController = class HealthController {
    cfg;
    db;
    started = Date.now();
    constructor(cfg, db) {
        this.cfg = cfg;
        this.db = db;
    }
    health() {
        return {
            status: 'ok',
            service: 'c369-api',
            version: this.cfg.version,
            commit: this.cfg.commit,
            environment: this.cfg.env,
            time: new Date().toISOString(),
            uptimeSeconds: Math.floor((Date.now() - this.started) / 1000),
        };
    }
    async ready(res) {
        const database = { ok: false };
        const migrations = { ok: false, applied: 0, pending: [], latest: null };
        const t0 = performance.now();
        try {
            await this.db.pool.query('SELECT 1');
            database.ok = true;
            database.latencyMs = Math.round((performance.now() - t0) * 10) / 10;
            const st = await (0, migrator_1.status)(this.db.pool, this.cfg.migrationsDir);
            migrations.applied = st.applied.length;
            migrations.pending = st.pending;
            migrations.latest = st.applied.at(-1)?.id ?? null;
            migrations.ok = st.pending.length === 0 && st.edited.length === 0;
        }
        catch (err) {
            if (!database.ok)
                database.error = 'database unreachable';
            else
                migrations.pending = [`error: ${err.message.slice(0, 200)}`];
        }
        const ready = database.ok && migrations.ok;
        res.status(ready ? 200 : 503);
        return { status: ready ? 'ready' : 'not_ready', version: this.cfg.version, commit: this.cfg.commit, checks: { database, migrations } };
    }
};
exports.HealthController = HealthController;
__decorate([
    (0, common_1.Get)('health'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Object)
], HealthController.prototype, "health", null);
__decorate([
    (0, common_1.Get)('ready'),
    __param(0, (0, common_1.Res)({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], HealthController.prototype, "ready", null);
exports.HealthController = HealthController = __decorate([
    (0, common_1.Controller)(),
    __param(0, (0, common_1.Inject)(config_1.CONFIG)),
    __param(1, (0, common_1.Inject)(database_service_1.DatabaseService)),
    __metadata("design:paramtypes", [Object, database_service_1.DatabaseService])
], HealthController);
//# sourceMappingURL=health.controller.js.map