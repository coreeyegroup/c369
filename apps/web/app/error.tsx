'use client';
/**
 * Something went wrong (0.13.0, DEC-23): a calm message with "Try again" and the ways on, inside the site's frame,
 * instead of a blank page. The error's own text is never shown (it may hold internal detail).
 * Must never: show stack traces, internal messages or anything private.
 */
import Link from 'next/link';

export default function Failed({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="narrow state-page">
      <p className="label">Something went wrong</p>
      <h1>This page did not load</h1>
      <p>It is on our side, not yours. Please try again; if it keeps happening, the tour desk can help.</p>
      <p className="actions">
        <button type="button" onClick={reset}>
          Try again
        </button>
      </p>
      <ul className="ways">
        <li>
          <Link href="/tours">See all tours</Link>
        </li>
        <li>
          <Link href="/contact">Contact the tour desk</Link>
        </li>
        <li>
          <Link href="/">Home page</Link>
        </li>
      </ul>
    </main>
  );
}
