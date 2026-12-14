/**
 * Page not found (0.13.0, DEC-23; the status stays 404, so no loading screen may sit above a page that can 404): says so plainly and offers the ways on (search, all tours, find a booking, help),
 * inside the site's header and footer, instead of a bare error.
 * Must never: guess where the visitor meant to go or show anything private.
 */
import Link from 'next/link';

export const metadata = { title: 'Page not found · Connect369' };

export default function NotFound() {
  return (
    <main className="narrow state-page">
      <p className="label">Error 404 · Page not found</p>
      <h1>We could not find that page</h1>
      <p>The link may be old, or the tour may no longer be on sale.</p>
      <form className="finder single" action="/tours" method="get" role="search" aria-label="Search tours">
        <label className="where">
          <span>Where to</span>
          <input name="q" type="search" placeholder="Destination or tour" autoComplete="off" />
        </label>
        <button type="submit">Search</button>
      </form>
      <ul className="ways">
        <li>
          <Link href="/tours">See all tours</Link>
        </li>
        <li>
          <Link href="/booking/lookup">Find your booking</Link>
        </li>
        <li>
          <Link href="/help">Help and FAQs</Link>
        </li>
        <li>
          <Link href="/">Home page</Link>
        </li>
      </ul>
    </main>
  );
}
