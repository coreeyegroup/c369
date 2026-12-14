/**
 * Home page (0.9.0, DEC-19): the business name and introduction, featured tours with photos, how booking works, and
 * how to reach the tour desk. Every text comes from the Website settings (staff change them without a release).
 * The technical system status moved to the Developer dashboard; /healthz still answers for monitoring.
 * Must never: imply that buying a tour is linked to joining, recruiting or earning (customers buy without joining).
 */
import Link from 'next/link';
import { pickFeatured, TourCard } from '../components/TourCard';
import { publicTours, siteSettings } from '../lib/session';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const [site, tours] = await Promise.all([siteSettings(), publicTours()]);
  const featured = tours ? pickFeatured(tours, site.featured_tours, site.featured_count) : [];
  const contact = [
    site.contact_phone && { label: 'Phone', value: site.contact_phone, href: `tel:${site.contact_phone.replace(/[^\d+]/g, '')}` },
    site.contact_whatsapp && { label: 'WhatsApp', value: site.contact_whatsapp, href: `https://wa.me/${site.contact_whatsapp.replace(/\D/g, '')}` },
    site.contact_email && { label: 'Email', value: site.contact_email, href: `mailto:${site.contact_email}` },
  ].filter((x): x is { label: string; value: string; href: string } => !!x);
  return (
    <main className="wide home">
      <header className="hero">
        <h1>{site.brand_name}</h1>
        {site.tagline && <p className="tagline">{site.tagline}</p>}
        {site.intro && <p className="lead">{site.intro}</p>}
        <p className="actions">
          <Link href="/tours" className="button">
            Browse tours
          </Link>{' '}
          <Link href="/tours?category=domestic">Domestic</Link> · <Link href="/tours?category=international">International</Link> · <Link href="/booking/lookup">Find your booking</Link>
        </p>
      </header>

      {site.featured_count > 0 && (
        <section aria-labelledby="featured">
          <h2 id="featured">Tours on sale</h2>
          {tours === null ? (
            <p className="error" role="alert">
              Tours could not be loaded. Please try again in a minute.
            </p>
          ) : featured.length === 0 ? (
            <p className="empty">New tours are coming soon.</p>
          ) : (
            <>
              <ul className="cards tours">
                {featured.map((t) => (
                  <li key={t.code}>
                    <TourCard t={t} />
                  </li>
                ))}
              </ul>
              {tours.length > featured.length && (
                <p>
                  <Link href="/tours">See all {tours.length} tours →</Link>
                </p>
              )}
            </>
          )}
        </section>
      )}

      <section aria-labelledby="how">
        <h2 id="how">How booking works</h2>
        <p>You never need an account to look around. Book as a guest, or keep an optional account.</p>
        <ol className="steps">
          <li>
            <strong>Choose a tour and a date.</strong> Prices are per person and shown before you book.
          </li>
          <li>
            <strong>Hold your seats and name the travellers.</strong> Your seats are held for a short time while you finish.
          </li>
          <li>
            <strong>Our tour desk confirms.</strong> We confirm with the tour operator and let you know. Check the status any time with your booking reference.
          </li>
        </ol>
      </section>

      <section aria-labelledby="contact">
        <h2 id="contact">Talk to our tour desk</h2>
        {contact.length > 0 ? (
          <ul className="contact">
            {contact.map((c) => (
              <li key={c.label}>
                {c.label}: <a href={c.href}>{c.value}</a>
              </li>
            ))}
          </ul>
        ) : (
          <p>
            Already booked? <Link href="/booking/lookup">Find your booking</Link> with your reference and email.
          </p>
        )}
        {site.office_hours && <p className="note">{site.office_hours}</p>}
        {site.address && <p className="note address">{site.address}</p>}
      </section>
    </main>
  );
}
