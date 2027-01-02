/**
 * Automatic waitlist offers (0.23.0, DEC-33; DEC-17 proposal). When seats free up on a departure (cancellation, not
 * available, an ended hold, a partial cancellation or more capacity), the people waiting are told in the order they
 * joined, as far as the free seats go, by email and/or SMS. An offer holds no seat: whoever books first gets it. An
 * offer stands for waitlist_offer_hours; then it closes and the next person is offered.
 * Switches: waitlist_enabled and waitlist_auto_offer (booking options).
 * Must never: hold or sell a seat, offer more seats than are free, or tell the same person twice for one offer.
 * Consumers: RefundService, BookingService, the sweep below.
 */
import { Inject, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { CONFIG, type Config } from '../config';
import { every } from '../common/jobs';
import { DatabaseService } from '../db/database.service';
import { NotifyService } from '../notify/notify.service';
import { loadBookingSettings } from '../catalog/catalog.service';

@Injectable()
export class WaitlistOffers implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(NotifyService) private readonly notify: NotifyService,
    @Inject(CONFIG) private readonly cfg: Config,
  ) {}

  onModuleInit(): void {
    this.timer = every(this.db.pool, 'waitlist', this.cfg.payments.sweepSeconds, () => this.offer());
  }
  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** Closes lapsed offers and makes new ones (for one departure, or all). Returns how many people were told. */
  async offer(departureId?: string): Promise<number> {
    const s = await loadBookingSettings(this.db.pool);
    if (!s.waitlist_enabled || !s.waitlist_auto_offer) return 0;
    return this.db.tx(async (c) => {
      await c.query(`UPDATE waitlist_entry SET status = 'closed' WHERE status = 'offered' AND offer_expires_at <= now() AND ($1::uuid IS NULL OR departure_id = $1)`, [departureId ?? null]);
      const deps = await c.query(
        `SELECT d.id, d.seats_total - d.seats_held - d.seats_booked AS free,
                coalesce((SELECT sum(seats) FROM waitlist_entry o WHERE o.departure_id = d.id AND o.status = 'offered'), 0) AS promised
           FROM departure d
          WHERE d.status = 'open' AND d.start_date >= (now() AT TIME ZONE 'Asia/Kolkata')::date + $2::int AND ($1::uuid IS NULL OR d.id = $1)
            AND EXISTS (SELECT 1 FROM waitlist_entry w WHERE w.departure_id = d.id AND w.status = 'waiting')
          FOR UPDATE OF d`,
        [departureId ?? null, s.booking_cutoff_days],
      );
      let told = 0;
      for (const d of deps.rows) {
        let left = Number(d.free) - Number(d.promised);
        if (left <= 0) continue;
        const waiting = await c.query(`SELECT id, seats FROM waitlist_entry WHERE departure_id = $1 AND status = 'waiting' ORDER BY created_at FOR UPDATE`, [d.id]);
        for (const w of waiting.rows) {
          if (w.seats > left) continue;
          await c.query(`UPDATE waitlist_entry SET status = 'offered', offered_at = now(), offer_expires_at = now() + make_interval(hours => $2) WHERE id = $1`, [w.id, s.waitlist_offer_hours]);
          await this.notify.enqueueWaitlistOffer(c, w.id);
          left -= w.seats;
          told++;
          if (left <= 0) break;
        }
      }
      return told;
    });
  }
}
