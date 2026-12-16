/**
 * Website pages (0.10.0, DEC-20): About, How booking works, Help, the legal pages and Accessibility, at /about,
 * /terms and so on. Each shows the newest published version whose effective date has come, or the standard text of
 * this release; staff draft and a second person publishes under Website pages.
 * 0.16.0 (DEC-26): the built-in text no longer carries a "Standard text" label for visitors.
 * 0.17.0 (DEC-27): paragraphs still marked [Placeholder] are kept off the public page (staff see them in the editor
 * and the launch check lists them); a legal page with nothing real yet says it is being finalised and how to reach
 * us. About adds the team and the memberships from the Website settings once they are filled in.
 * Must never: show a draft, or answer for an address that is not one of SITE_PAGES (404).
 */
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isSitePageSlug } from '@c369/contracts';
import { mediaUrl } from '@c369/contracts';
import { PageBody } from '../../components/PageBody';
import { sitePage, siteSettings } from '../../lib/session';
import { real, teamOf, withoutPlaceholders } from '../../lib/site';

export const dynamic = 'force-dynamic';

const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export async function generateMetadata({ params }: { params: Promise<{ page: string }> }): Promise<Metadata> {
  const { page } = await params;
  if (!isSitePageSlug(page)) return {};
  const [p, site] = await Promise.all([sitePage(page), siteSettings()]);
  return { title: `${p?.title ?? 'Page'} · ${site.brand_name}` };
}

export default async function SitePage({ params }: { params: Promise<{ page: string }> }) {
  const { page } = await params;
  if (!isSitePageSlug(page)) notFound();
  const [p, site] = await Promise.all([sitePage(page), siteSettings()]);
  // 0.18.0 (DEC-28): "Partner with us" is public only once the owner switches it on (counsel approves its words first).
  if (page === 'partner' && !site.partner_page) notFound();
  if (!p) {
    return (
      <main className="narrow">
        <p className="error" role="alert">
          This page could not be loaded. Please try again in a minute.
        </p>
      </main>
    );
  }
  const body = withoutPlaceholders(p.body);
  const team = teamOf(site.team);
  return (
    <main className="narrow site-page">
      <h1>{p.title}</h1>
      {body ? (
        <PageBody body={body} />
      ) : (
        <p>
          We are finalising this page. If you have a question about it, please <a href="/contact">contact us</a>
          {real(site.contact_email) ? <> at <a href={`mailto:${site.contact_email}`}>{site.contact_email}</a></> : null}.
        </p>
      )}
      {page === 'about' && team.length > 0 && (
        <section aria-labelledby="team-h" className="team">
          <h2 id="team-h">The people who look after you</h2>
          <ul>
            {team.map((m) => (
              <li key={m.name}>
                {m.photo ? (
                  // eslint-disable-next-line @next/next/no-img-element -- served by the API with its own caching
                  <img src={mediaUrl(m.photo)} alt={m.name} loading="lazy" />
                ) : (
                  <span className="initials" aria-hidden="true">
                    {m.name
                      .split(/\s+/)
                      .map((w) => w[0])
                      .slice(0, 2)
                      .join('')}
                  </span>
                )}
                <strong>{m.name}</strong>
                {m.role && <span>{m.role}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {page === 'about' && site.memberships.length > 0 && (
        <section aria-labelledby="mem-h">
          <h2 id="mem-h">Memberships and approvals</h2>
          <ul className="memberships">
            {site.memberships.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </section>
      )}
      {(p.versionNo > 0 || p.effectiveDate) && (
        <p className="note" data-testid="page-version">
          {p.versionNo > 0 && `Version ${p.versionNo}`}
          {p.effectiveDate && `${p.versionNo > 0 ? ' · effective' : 'Effective'} from ${day(p.effectiveDate)}`}
        </p>
      )}
    </main>
  );
}
