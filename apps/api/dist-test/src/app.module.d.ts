/**
 * Root module. Each business area (catalog, booking, payments, attribution, ledger, commissions…) becomes its own
 * module imported here, so areas stay separable and testable.
 * Must never: hold business logic itself.
 */
import { DynamicModule, MiddlewareConsumer, NestModule } from '@nestjs/common';
import { Config } from './config';
export declare class AppModule implements NestModule {
    static register(cfg: Config): DynamicModule;
    configure(consumer: MiddlewareConsumer): void;
}
