/**
 * A Member's share link (0.21.0, DEC-31): /s/<code>?to=/tours/kerala-… remembers, in this browser only, that a Member
 * shared the page, then opens it. The latest link opened replaces any earlier one; the API decides at booking time
 * whether it still counts (Website setting share_window_days) and freezes it on the booking.
 * Must never: send the visitor to another site (only same-site paths), change a price, or store anything about the
 * visitor. An unknown or badly formed code simply opens the page.
 * Consumers: links Members copy from their dashboard and the share buttons on tour pages.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { SHARE_CODE_RE, SHARE_COOKIE } from '@c369/contracts';
import { safeNext } from '../../../lib/safe-next';

const MAX_AGE_DAYS = 90; // the cookie lives up to the longest window the setting allows; the API applies the setting

export async function GET(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  let target = new URL(safeNext(req.nextUrl.searchParams.get('to'), '/'), req.nextUrl.origin);
  if (target.origin !== req.nextUrl.origin) target = new URL('/', req.nextUrl.origin); // belt and braces: same site only
  const res = NextResponse.redirect(target, 302);
  const c = code.toLowerCase();
  if (SHARE_CODE_RE.test(c)) {
    const secure = req.nextUrl.protocol === 'https:' || req.headers.get('x-forwarded-proto') === 'https';
    res.cookies.set(SHARE_COOKIE, `${c}.${Math.floor(Date.now() / 1000)}`, { httpOnly: true, sameSite: 'lax', secure, path: '/', maxAge: MAX_AGE_DAYS * 86400 });
  }
  res.headers.set('cache-control', 'no-store');
  res.headers.set('referrer-policy', 'no-referrer');
  return res;
}
