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
import { AftercareController } from './aftercare/aftercare.controller';
import { AftercareService } from './aftercare/aftercare.service';
import { WaitlistOffers } from './aftercare/waitlist.offers';
import { SMS_SENDER, smsSender } from './notify/sms.adapter';
import { DocumentService } from './payments/document.service';
import { PaymentController } from './payments/payment.controller';
import { PaymentService } from './payments/payment.service';
import { offProvider } from './payments/off.provider';
import { PAYMENT_PROVIDER } from './payments/provider';
import { RefundService } from './payments/refund.service';
import { SandboxProvider } from './payments/sandbox.provider';
import { AccessController } from './identity/access.controller';
import { AccessGuard } from './identity/access.guard';
import { AccessService } from './identity/access.service';
import { AccountsController } from './identity/accounts.controller';
import { AuthController } from './identity/auth.controller';
import { IdentityService } from './identity/identity.service';
import { CommissionController } from './commission/commission.controller';
import { CommissionService } from './commission/commission.service';
import { PlanService } from './commission/plan.service';
import { FinanceController } from './finance/finance.controller';
import { LedgerService } from './finance/ledger.service';
import { OpsService } from './finance/ops.service';
import { PayeeService } from './finance/payee.service';
import { PAYOUT_PROVIDER, SandboxPayouts, offPayouts } from './finance/payout.provider';
import { PayoutService } from './finance/payout.service';
import { AttributionService } from './programme/attribution.service';
import { ProgrammeController } from './programme/programme.controller';
import { ProgrammeService } from './programme/programme.service';
import { WorkService } from './programme/work.service';

@Module({})
export class AppModule implements NestModule {
  static register(cfg: Config): DynamicModule {
    return {
      module: AppModule,
      controllers: [HealthController, AuthController, AccountsController, AccessController, CatalogController, BookingController, MediaController, SiteController, PagesController, EnquiryController, ReviewController, ShareController, PaymentController, AftercareController, ProgrammeController, CommissionController, FinanceController],
      providers: [
        { provide: CONFIG, useValue: cfg },
        { provide: MEDIA_STORE, useValue: new LocalDiskStore(cfg.mediaDir) },
        { provide: EMAIL_SENDER, useValue: emailSender(cfg) },
        { provide: SMS_SENDER, useValue: smsSender(cfg) },
        {
          // 0.23.0 (DEC-33): sandbox or off. No live provider exists; adding one is a new adapter and the owner's approval.
          provide: PAYMENT_PROVIDER,
          useFactory: (db: DatabaseService) => (cfg.payments.provider === 'sandbox' ? new SandboxProvider(db.pool, cfg.payments.webhookSecret, cfg.publicUrl) : offProvider),
          inject: [DatabaseService],
        },
        {
          // 0.29.0 (DEC-40): sandbox or off. A live payout company is a new adapter and the owner's approval.
          provide: PAYOUT_PROVIDER,
          useFactory: (db: DatabaseService) => (cfg.payouts.provider === 'sandbox' ? new SandboxPayouts(db.pool) : offPayouts),
          inject: [DatabaseService],
        },
        LedgerService, PayeeService, PayoutService, OpsService,
        DocumentService, RefundService, PaymentService, WaitlistOffers, AftercareService, AttributionService, ProgrammeService, WorkService, PlanService, CommissionService,
        DatabaseService, IdentityService, AccessService, CatalogService, BookingService, MediaService, SiteService, NotifyService, PagesService, GrievanceService, EnquiryService, ReviewService, ShareService,
        { provide: APP_GUARD, useClass: AccessGuard },
      ],
    };
  }

  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestContextMiddleware, OriginCheckMiddleware).forRoutes('{*path}');
  }
}
