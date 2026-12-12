/**
 * Root module. Each business area (catalog, booking, payments, attribution, ledger, commissions…) becomes its own
 * module imported here, so areas stay separable and testable.
 * Must never: hold business logic itself.
 */
import { DynamicModule, MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { CONFIG, Config } from './config';
import { RequestContextMiddleware } from './common/request-context.middleware';
import { DatabaseService } from './db/database.service';
import { HealthController } from './health/health.controller';

@Module({})
export class AppModule implements NestModule {
  static register(cfg: Config): DynamicModule {
    return {
      module: AppModule,
      controllers: [HealthController],
      providers: [{ provide: CONFIG, useValue: cfg }, DatabaseService],
    };
  }

  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestContextMiddleware).forRoutes('{*path}');
  }
}
