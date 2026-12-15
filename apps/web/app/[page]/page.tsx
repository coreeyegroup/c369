/**
 * Website pages (0.10.0, DEC-20): About, How booking works, Help, the legal pages and Accessibility, at /about,
 * /terms and so on. Each shows the newest published version whose effective date has come, or the standard text of
 * this release; staff draft and a second person publishes under Website pages.
 * 0.16.0 (DEC-26): the built-in text no longer carries a "Standard text" label for visitors.
 * Must never: show a draft, or answer for an address that is not one of SITE_PAGES (404).
 */
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isSitePageSlug } from '@c369/contracts';
import { PageBody } from '../../components/PageBody';
import { sitePage } from '../../lib/session';

export const dynamic = 'force-dynamic';

const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export async function generateMetadata({ params }: { params: Promise<{ page: string }> }): Promise<Metadata> {
  const { page } = await params;
  if (!isSitePageSlug(page)) return {};
  const p = await sitePage(page);
  return { title: `${p?.title ?? 'Page'} · Connect369` };
}

export default async function SitePage({ params }: { params: Promise<{ page: string }> }) {
  const { page } = await params;
  if (!isSitePageSlug(page)) notFound();
  const p = await sitePage(page);
  if (!p) {
    return (
      <main className="narrow">
        <p className="error" role="alert">
          This page could not be loaded. Please try again in a minute.
        </p>
      </main>
    );
  }
  return (
    <main className="narrow site-page">
      <h1>{p.title}</h1>
      <PageBody body={p.body} />
      {(p.versionNo > 0 || p.effectiveDate) && (
        <p className="note" data-testid="page-version">
          {p.versionNo > 0 && `Version ${p.versionNo}`}
          {p.effectiveDate && `${p.versionNo > 0 ? ' · effective' : 'Effective'} from ${day(p.effectiveDate)}`}
        </p>
      )}
    </main>
  );
}
