"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var AppModule_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppModule = void 0;
/**
 * Root module. Each business area (catalog, booking, payments, attribution, ledger, commissions…) becomes its own
 * module imported here, so areas stay separable and testable.
 * Must never: hold business logic itself.
 */
const common_1 = require("@nestjs/common");
const config_1 = require("./config");
const request_context_middleware_1 = require("./common/request-context.middleware");
const database_service_1 = require("./db/database.service");
const health_controller_1 = require("./health/health.controller");
let AppModule = AppModule_1 = class AppModule {
    static register(cfg) {
        return {
            module: AppModule_1,
            controllers: [health_controller_1.HealthController],
            providers: [{ provide: config_1.CONFIG, useValue: cfg }, database_service_1.DatabaseService],
        };
    }
    configure(consumer) {
        consumer.apply(request_context_middleware_1.RequestContextMiddleware).forRoutes('{*path}');
    }
};
exports.AppModule = AppModule;
exports.AppModule = AppModule = AppModule_1 = __decorate([
    (0, common_1.Module)({})
], AppModule);
//# sourceMappingURL=app.module.js.map