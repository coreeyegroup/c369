/**
 * Reviews desk (0.17.0, DEC-27): reviews from travellers whose confirmed journey has ended, waiting first. People
 * with catalog.publish publish them or keep them off the site, with a note. Reviews show on the website only while
 * the Website setting "Reviews" is on.
 * Must never: be reachable without catalog.publish (the API checks every action again).
 */
import Link from 'next/link';
import { REVIEW_STATUSES, REVIEW_STATUS_WORDS } from '@c369/contracts';
import { ReviewDesk } from '../../../components/ReviewDesk';
import { StaffNav } from '../../../components/StaffNav';
import { adminReviews, siteSettings } from '../../../lib/session';
import { requireStaff } from '../../../lib/staff';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Reviews · Connect369' };

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const account = await requireStaff('/admin/reviews', ['catalog.publish']);
  const raw = (await searchParams).status;
  const status = (REVIEW_STATUSES as readonly string[]).includes(raw ?? '') ? raw : undefined;
  const [rows, site] = await Promise.all([adminReviews(status), siteSettings()]);
  return (
    <main className="dash">
      <StaffNav account={account} current="reviews" />
      <h1>Reviews</h1>
      <p>
        Reviews from travellers whose confirmed journey has ended. Publish a review as written or keep it off the site; the words are never edited.{' '}
        {site.reviews_enabled ? 'Published reviews show on tour pages and the home page.' : 'Reviews are switched off on the Website page, so nothing shows to the public yet.'}
      </p>
      <nav className="tabs" aria-label="Review status">
        <Link href="/admin/reviews" aria-current={!status ? 'page' : undefined}>
          All
        </Link>
        {REVIEW_STATUSES.map((s) => (
          <Link key={s} href={`/admin/reviews?status=${s}`} aria-current={status === s ? 'page' : undefined}>
            {REVIEW_STATUS_WORDS[s]}
          </Link>
        ))}
      </nav>
      {rows === null ? (
        <p className="error" role="alert">
          Reviews could not be loaded. Please try again.
        </p>
      ) : (
        <ReviewDesk rows={rows} />
      )}
    </main>
  );
}
