/**
 * Share links (0.21.0, DEC-31): a Member's own link (/s/<code>), the first name shown as "Shared with you by", and the
 * frozen record that a booking followed a shared link.
 * Rule latest-link-v1: the latest Member link a visitor opened counts, if it was opened within the Website setting
 * share_window_days before the hold; it is recorded once, in the hold's own transaction, and never changed.
 * Must never: change a price or the booking, create money, points or an award, reveal anything about a Member but
 * their first name, or record a share for a link that is not an active Member's. A Member booking through their own
 * link is recorded as self_share (never eligible for anything).
 * Consumers: BookingService.hold (record), ShareController (member link, shared-by name), Member dashboard.
 */
import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import type { PoolClient } from 'pg';
import { SHARE_CODE_RE, SHARE_RULE, type ShareMine } from '@c369/contracts';
import { audit } from '../common/audit';
import { DatabaseService } from '../db/database.service';
import type { Principal } from '../identity/identity.service';
import { loadSiteSettings } from '../site/site.service';

const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'; // no 0/o, 1/l/i: easy to read aloud
const MEMBER_SQL = `SELECT s.user_id, u.display_name FROM share_code s JOIN app_user u ON u.id = s.user_id
  WHERE s.code = $1 AND u.status = 'active' AND EXISTS (SELECT 1 FROM user_role r WHERE r.user_id = u.id AND r.role_code = 'member')
    AND NOT EXISTS (SELECT 1 FROM programme_enrolment e WHERE e.user_id = u.id AND e.programme = 'member' AND e.status = 'suspended')`; // 0.24.0: suspended Members' links record nothing

/** "abcd2345.1765871234" → the code and when the link was opened; anything else → null. */
export function parseShareCookie(raw: string | undefined, now = Date.now(), windowDays = 30): { code: string; openedAt: Date } | null {
  const m = /^([a-z0-9]{8})\.(\d{9,11})$/.exec(raw ?? '');
  if (!m || !SHARE_CODE_RE.test(m[1])) return null;
  const opened = Number(m[2]) * 1000;
  if (opened > now + 5 * 60_000 || now - opened > windowDays * 86_400_000) return null;
  return { code: m[1], openedAt: new Date(opened) };
}

export const firstName = (displayName: string) => displayName.trim().split(/\s+/)[0] ?? '';

@Injectable()
export class ShareService {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  /** A Member's link and how many bookings followed it (counts only; no customer details). */
  async mine(user: Principal, requestId?: string): Promise<ShareMine> {
    if (!user.roles.includes('member')) throw new ForbiddenException('Share links are for Members.');
    const code = await this.codeFor(user, requestId);
    const { rows } = await this.db.pool.query(
      `SELECT count(*)::int AS bookings, count(*) FILTER (WHERE b.status = 'confirmed')::int AS confirmed
         FROM booking_share s JOIN booking b ON b.id = s.booking_id WHERE s.member_id = $1 AND NOT s.self_share`,
      [user.id],
    );
    const windowDays = (await loadSiteSettings(this.db.pool)).share_window_days;
    return { code, path: `/s/${code}`, bookings: rows[0].bookings, confirmed: rows[0].confirmed, windowDays };
  }

  private async codeFor(user: Principal, requestId?: string): Promise<string> {
    const have = await this.db.pool.query('SELECT code FROM share_code WHERE user_id = $1', [user.id]);
    if (have.rows[0]) return have.rows[0].code;
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
      const made = await this.db.tx(async (c) => {
        const r = await c.query('INSERT INTO share_code (user_id, code) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING code', [user.id, code]);
        if (r.rowCount) await audit(c, { actorType: 'user', actorId: user.id, action: 'share.code_created', entityType: 'app_user', entityId: user.id, requestId });
        return r.rows[0]?.code as string | undefined;
      });
      if (made) return made;
      const again = await this.db.pool.query('SELECT code FROM share_code WHERE user_id = $1', [user.id]);
      if (again.rows[0]) return again.rows[0].code; // made by a parallel request
    }
    throw new Error('Could not make a share code.');
  }

  /** The first name of the Member whose link this visitor opened, while the window lasts; else null. */
  async sharedBy(cookie: string | undefined): Promise<{ name: string } | null> {
    const s = await loadSiteSettings(this.db.pool);
    const parsed = parseShareCookie(cookie, Date.now(), s.share_window_days);
    if (!parsed) return null;
    const { rows } = await this.db.pool.query(MEMBER_SQL, [parsed.code]);
    return rows[0] ? { name: firstName(rows[0].display_name) } : null;
  }

  /** Inside the hold's transaction: freeze which Member's link the booking followed (at most once per booking). */
  static async record(c: PoolClient, bookingId: string, customerId: string | null, cookie: string | undefined, windowDays: number): Promise<void> {
    const parsed = parseShareCookie(cookie, Date.now(), windowDays);
    if (!parsed) return;
    const { rows } = await c.query(MEMBER_SQL, [parsed.code]);
    if (!rows[0]) return;
    await c.query(
      `INSERT INTO booking_share (booking_id, member_id, code, opened_at, self_share, rule) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
      [bookingId, rows[0].user_id, parsed.code, parsed.openedAt, rows[0].user_id === customerId, `${SHARE_RULE} (${windowDays} days)`],
    );
  }
}
