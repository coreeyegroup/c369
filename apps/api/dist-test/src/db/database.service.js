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
exports.DatabaseService = void 0;
/**
 * One PostgreSQL connection pool for the API process.
 * Why: every module shares the pool; it closes cleanly on shutdown so restarts never leak connections.
 * Must never: expose the connection string, or swallow a query error silently.
 * Dependencies: pg, Config. Consumers: health controller, future domain modules.
 */
const common_1 = require("@nestjs/common");
const pg_1 = require("pg");
const config_1 = require("../config");
let DatabaseService = class DatabaseService {
    pool;
    constructor(cfg) {
        this.pool = new pg_1.Pool({
            connectionString: cfg.databaseUrl || undefined,
            max: 10,
            connectionTimeoutMillis: 3000,
            idleTimeoutMillis: 30000,
            application_name: 'c369-api',
        });
        // An idle client error (e.g. database restart) must not crash the process; the next query reconnects.
        this.pool.on('error', (err) => console.error(JSON.stringify({ level: 'error', msg: 'pg pool error', error: err.message })));
    }
    async onModuleDestroy() {
        await this.pool.end();
    }
};
exports.DatabaseService = DatabaseService;
exports.DatabaseService = DatabaseService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Inject)(config_1.CONFIG)),
    __metadata("design:paramtypes", [Object])
], DatabaseService);
//# sourceMappingURL=database.service.js.map