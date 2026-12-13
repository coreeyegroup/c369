/**
 * Root module. Each business area (catalog, booking, payments, attribution, ledger, commissions…) becomes its own
 * module imported here, so areas stay separable and testable. Every route passes AccessGuard (deny by default).
 * Must never: hold business logic itself.
 */
import { DynamicModule, MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { CONFIG, Config } from './config';
import { OriginCheckMiddleware } from './common/origin.middleware';
import { RequestContextMiddleware } from './common/request-context.middleware';
import { BookingController } from './catalog/booking.controller';
import { BookingService } from './catalog/booking.service';
import { CatalogController } from './catalog/catalog.controller';
import { CatalogService } from './catalog/catalog.service';
import { DatabaseService } from './db/database.service';
import { HealthController } from './health/health.controller';
import { AccessController } from './identity/access.controller';
import { AccessGuard } from './identity/access.guard';
import { AccessService } from './identity/access.service';
import { AccountsController } from './identity/accounts.controller';
import { AuthController } from './identity/auth.controller';
import { IdentityService } from './identity/identity.service';

@Module({})
export class AppModule implements NestModule {
  static register(cfg: Config): DynamicModule {
    return {
      module: AppModule,
      controllers: [HealthController, AuthController, AccountsController, AccessController, CatalogController, BookingController],
      providers: [{ provide: CONFIG, useValue: cfg }, DatabaseService, IdentityService, AccessService, CatalogService, BookingService, { provide: APP_GUARD, useClass: AccessGuard }],
    };
  }

  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestContextMiddleware, OriginCheckMiddleware).forRoutes('{*path}');
  }
}
