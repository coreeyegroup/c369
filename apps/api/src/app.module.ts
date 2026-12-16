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
import { MediaController } from './media/media.controller';
import { MediaService } from './media/media.service';
import { LocalDiskStore, MEDIA_STORE } from './media/media.store';
import { EMAIL_SENDER, emailSender } from './notify/email.adapter';
import { NotifyService } from './notify/notify.service';
import { EnquiryController } from './site/enquiry.controller';
import { EnquiryService } from './site/enquiry.service';
import { ReviewController } from './catalog/review.controller';
import { ReviewService } from './catalog/review.service';
import { GrievanceService } from './site/grievance.service';
import { PagesController } from './site/pages.controller';
import { PagesService } from './site/pages.service';
import { SiteController } from './site/site.controller';
import { SiteService } from './site/site.service';
import { ShareController } from './catalog/share.controller';
import { ShareService } from './catalog/share.service';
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
      controllers: [HealthController, AuthController, AccountsController, AccessController, CatalogController, BookingController, MediaController, SiteController, PagesController, EnquiryController, ReviewController, ShareController],
      providers: [
        { provide: CONFIG, useValue: cfg },
        { provide: MEDIA_STORE, useValue: new LocalDiskStore(cfg.mediaDir) },
        { provide: EMAIL_SENDER, useValue: emailSender(cfg) },
        DatabaseService, IdentityService, AccessService, CatalogService, BookingService, MediaService, SiteService, NotifyService, PagesService, GrievanceService, EnquiryService, ReviewService, ShareService,
        { provide: APP_GUARD, useClass: AccessGuard },
      ],
    };
  }

  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestContextMiddleware, OriginCheckMiddleware).forRoutes('{*path}');
  }
}
