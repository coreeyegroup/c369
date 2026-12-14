/**
 * Home page (0.11.0 redesign, DEC-21; classic look 0.12.0, DEC-22; connected-universe effects 0.14.0, DEC-24:
 * turning globe in the banner, 3-6-9 emblem, "The meaning of 369", energy field behind the promise band, each a
 * Website setting). In order: a photo banner with the
 * headline and a tour search, reasons to book, tours departing soon, destinations, holiday styles, who does what
 * (Connect369 sells, takes payment and answers for the trip; the named operator runs it), how booking works, and an
 * invitation to plan a custom trip. Every text is a Website setting with a standard default; an emptied list hides its
 * section. Destinations and counts come from the tours on sale, so nothing is typed twice.
 * 0.15.0 (DEC-25) noir and gold redesign: crest-style banner with gold arcs, reasons to book as a fine-line values
 * row with gold dividers, and the Private Travel & Experiences feature (private_home) after the meaning of 369.
 * Must never: imply that buying a tour is linked to joining, recruiting or earning (customers buy without joining),
 * show reviews, ratings or numbers that are not real, or link to the Member Program (menu and footer only).
 */
import Link from 'next/link';
import { iconLine, mediaUrl, type LineIcon as IconName, type SiteSettings, type TourPublic } from '@c369/contracts';
import { pickFeatured, TourCard } from '../components/TourCard';
import { Emblem } from '../components/Emblem';
import { Universe } from '../components/Universe';
import { LineIcon, iconFor } from '../components/LineIcon';
import { Arcs, Tagline } from '../components/Ornament';
import { publicTours, siteSettings } from '../lib/session';

export const dynamic = 'force-dynamic';

/** The next twelve months as YYYY-MM with a label, counted in India time. */
function months(): { value: string; label: string }[] {
  const now = new Date(Date.now() + 5.5 * 3_600_000);
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + i, 1));
    return { value: d.toISOString().slice(0, 7), label: d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }) };
  });
}

/** Destinations with their tour count and the first cover photo found, most tours first. */
function destinations(tours: TourPublic[]) {
  const by = new Map<string, { name: string; count: number; photo: { id: string; alt: string } | null }>();
  for (const t of tours) {
    const name = t.version.destination.trim();
    const d = by.get(name.toLowerCase()) ?? { name, count: 0, photo: null };
    d.count += 1;
    d.photo ??= t.version.images[0] ?? null;
    by.set(name.toLowerCase(), d);
  }
  return [...by.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** The banner photo: the chosen tour's cover, else the first featured tour that has a photo. */
function heroPhoto(site: SiteSettings, tours: TourPublic[], featured: TourPublic[]) {
  const chosen = site.hero_tour ? tours.find((t) => t.code === site.hero_tour) : undefined;
  return (chosen ?? featured.find((t) => t.version.images.length) ?? tours.find((t) => t.version.images.length))?.version.images[0] ?? null;
}

const point = (line: string) => {
  const [title, ...rest] = line.split('|');
  return { title: title.trim(), text: rest.join('|').trim() };
};
/** Icons for the reasons to book when a line names none: checked, prices, one desk, terms, then any. */
const TRUST_ICONS: IconName[] = ['shield', 'scales', 'bell', 'layers', 'compass', 'key'];

export default async function Home() {
  const [site, tours] = await Promise.all([siteSettings(), publicTours()]);
  const list = tours ?? [];
  const featured = pickFeatured(list, site.featured_tours, site.featured_count);
  const hero = heroPhoto(site, list, featured);
  const places = destinations(list);
  const styleCount = (s: string) => list.filter((t) => t.version.styles.includes(s)).length;
  const wa = site.contact_whatsapp ? `https://wa.me/${site.contact_whatsapp.replace(/\D/g, '')}` : '';
  return (
    <main className="home">
      <section className={`hero${hero ? ' has-photo' : ''}`} aria-labelledby="hero-title">
        {hero && (
          // eslint-disable-next-line @next/next/no-img-element -- served by the API with its own caching
          <img className="hero-photo" src={mediaUrl(hero.id)} alt="" fetchPriority="high" decoding="async" />
        )}
        {site.fx_globe && <Universe mode="globe" speed={site.fx_speed} className="hero-universe" />}
        {site.fx_arcs && <Arcs className="hero-arcs" />}
        <div className="hero-inner wrap">
          <span className="crest-top" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          {site.fx_motif && <Emblem size={56} className="hero-emblem" turning glow />}
          {site.tagline && <p className="eyebrow">{site.tagline}</p>}
          <span className="crest-rule" aria-hidden="true" />
          <h1 id="hero-title" className="gold-text">{site.hero_title}</h1>
          {site.intro && <p className="hero-text">{site.intro}</p>}
          <form className="search" action="/tours" method="get" role="search" aria-label="Search tours">
            <label className="where">
              <span>Where to</span>
              <input name="q" type="search" placeholder={places.length ? `${places.slice(0, 3).map((p) => p.name).join(', ')}…` : 'Destination or tour'} autoComplete="off" />
            </label>
            <label>
              <span>When</span>
              <select name="month" defaultValue="">
                <option value="">Any month</option>
                {months().map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Travellers</span>
              <select name="travellers" defaultValue="2">
                {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? 'traveller' : 'travellers'}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit">Find tours</button>
          </form>
          {places.length > 1 && (
            <p className="popular">
              <span>Popular</span>
              {places.slice(0, 5).map((p) => (
                <Link key={p.name} href={`/tours?q=${encodeURIComponent(p.name)}`}>
                  {p.name.split(',')[0]}
                </Link>
              ))}
            </p>
          )}
        </div>
      </section>

      {site.trust_points.length > 0 && (
        <section className="trust" aria-label="Why book with us">
          <ul className="wrap">
            {site.trust_points.map((line, i) => {
              const { icon, text } = iconLine(line);
              const p = point(text);
              return (
                <li key={p.title}>
                  <LineIcon name={icon ?? TRUST_ICONS[i] ?? iconFor(null, i)} size={30} />
                  <strong>{p.title}</strong>
                  {p.text && <span>{p.text}</span>}
                </li>
              );
            })}
          </ul>
        </section>
      )}


      {site.brand_meaning.length > 0 && (
        <section className="meaning" aria-labelledby="meaning-title">
          <div className="wrap meaning-inner">
            {site.fx_motif && (
              <div className="meaning-art">
                <Emblem size={300} turning glow />
              </div>
            )}
            <div>
              <p className="label">Our name</p>
              <h2 id="meaning-title">The meaning of 369</h2>
              <ol className="meaning-list">
                {site.brand_meaning.map(point).map((p, i) => (
                  <li key={p.title} className={`m${i + 1}`}>
                    <strong>{p.title}</strong>
                    {p.text && <span>{p.text}</span>}
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>
      )}

      {site.private_enabled && site.private_home && (
        <section className={`private-feature${site.private_photo ? ' has-photo' : ''}`} aria-labelledby="pf-title">
          {site.private_photo && (
            // eslint-disable-next-line @next/next/no-img-element -- served by the API with its own caching
            <img className="pf-photo" src={mediaUrl(site.private_photo)} alt="" loading="lazy" decoding="async" />
          )}
          <span className="p-glow" aria-hidden="true" />
          {site.fx_arcs && <Arcs />}
          <div className="wrap pf-inner">
            <div className="crest">
              <span className="crest-top" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              {site.private_eyebrow && <p className="crest-eyebrow">{site.private_eyebrow}</p>}
              <span className="crest-rule" aria-hidden="true" />
              <h2 id="pf-title" className="crest-title">
                {site.private_title}
              </h2>
              {site.private_motto && <p className="crest-line">{site.private_motto}</p>}
              <span className="crest-rule" aria-hidden="true" />
            </div>
            {site.private_overview[0] && <p className="pf-text">{site.private_overview[0]}</p>}
            {site.private_capabilities.length > 0 && (
              <ul className="scope-list pf-scope">
                {site.private_capabilities.map(iconLine).map((c, i) => (
                  <li key={c.text}>
                    <LineIcon name={iconFor(c.icon, i)} size={28} />
                    <span>{c.text}</span>
                  </li>
                ))}
              </ul>
            )}
            {site.private_values.length > 0 && (
              <ul className="values-row" aria-label="Our values">
                {site.private_values.map(iconLine).map((v, i) => (
                  <li key={v.text}>
                    <LineIcon name={iconFor(v.icon, i)} size={30} />
                    <span>{v.text}</span>
                  </li>
                ))}
              </ul>
            )}
            <Tagline text={site.private_tagline} sub={site.private_tagline_sub} />
            <p className="custom-actions">
              <Link href="/private" className="button">
                Discover private travel
              </Link>
              <Link href="/private#consult" className="button ghost">
                Request a consultation
              </Link>
            </p>
          </div>
        </section>
      )}

      <div className="wrap">
        {site.featured_count > 0 && (
          <section aria-labelledby="featured">
            <div className="section-head">
              {site.fx_motif && <Emblem size={26} className="mark" />}
              <p className="label">Journeys</p>
              <h2 id="featured">Departing soon</h2>
              <p className="head-line">Fixed dates with seats still open</p>
            </div>
            {tours === null ? (
              <p className="error" role="alert">
                Tours could not be loaded. Please try again in a minute.
              </p>
            ) : featured.length === 0 ? (
              <p className="empty">New tours are coming soon.</p>
            ) : (
              <ul className="cards tours">
                {featured.map((t) => (
                  <li key={t.code}>
                    <TourCard t={t} lowSeats={site.low_seats_alert} />
                  </li>
                ))}
              </ul>
            )}
            {list.length > featured.length && (
              <p className="more">
                <Link href="/tours">View all {list.length} journeys</Link>
              </p>
            )}
          </section>
        )}

        {places.length > 1 && (
          <section aria-labelledby="places">
            <div className="section-head">
              {site.fx_motif && <Emblem size={26} className="mark" />}
              <p className="label">Destinations</p>
              <h2 id="places">Where would you like to go?</h2>
            </div>
            <ul className="places">
              {places.slice(0, 8).map((p) => (
                <li key={p.name}>
                  <Link href={`/tours?q=${encodeURIComponent(p.name)}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- served by the API with its own caching */}
                    {p.photo && <img src={mediaUrl(p.photo.id)} alt="" loading="lazy" decoding="async" />}
                    <span>
                      <strong>{p.name}</strong>
                      {p.count} {p.count === 1 ? 'tour' : 'tours'}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {site.holiday_styles.length > 0 && (
          <section aria-labelledby="styles-title" id="styles">
            <div className="section-head">
              {site.fx_motif && <Emblem size={26} className="mark" />}
              <p className="label">Ways to travel</p>
              <h2 id="styles-title">Travel your way</h2>
            </div>
            <ul className="style-chips">
              {site.holiday_styles.map((s) => {
                const n = styleCount(s);
                return (
                  <li key={s}>
                    <Link href={`/tours?style=${encodeURIComponent(s)}`}>
                      <span className="name">{s}</span>
                      <span className="count">{n > 0 ? `${n} ${n === 1 ? 'journey' : 'journeys'}` : 'On request'}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {site.role_company.length > 0 && site.role_operator.length > 0 && (
          <section className="roles-band" aria-labelledby="roles">
            {site.fx_field && <Universe mode="field" speed={site.fx_speed} className="band-universe" />}
            <p className="label">Our promise</p>
            <h2 id="roles">Who does what on your trip</h2>
            <p>Local experts run each tour. We choose them, sell the trip, hold your payment and answer for the whole journey, so you always know who to call.</p>
            <div className="roles-cols">
              <div>
                <h3>{site.brand_name}</h3>
                <ul>
                  {site.role_company.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h3>Your tour operator</h3>
                <ul>
                  {site.role_operator.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        )}

        <section aria-labelledby="how" className="how">
          <div className="section-head">
            {site.fx_motif && <Emblem size={26} className="mark" />}
            <p className="label">How it works</p>
            <h2 id="how">How booking works</h2>
          </div>
          <p>You never need an account to look around. Book as a guest, or keep an optional account.</p>
          <ol className="steps">
            <li>
              <strong>Choose a tour and a date.</strong> Prices are per person and shown in full before you book.
            </li>
            <li>
              <strong>Hold your seats and name the travellers.</strong> Your seats are held for a short time while you finish.
            </li>
            <li>
              <strong>Our tour desk confirms.</strong> We confirm with the tour operator and let you know. Check the status any time with your booking reference.
            </li>
          </ol>
        </section>

        {site.custom_trip_text && (
          <section className="custom" aria-labelledby="custom">
            <div>
              <p className="label">Bespoke</p>
              <h2 id="custom">Want something made for you?</h2>
              <p>{site.custom_trip_text}</p>
            </div>
            <p className="custom-actions">
              <Link href="/contact" className="button">
                Plan a custom trip
              </Link>
              {wa && (
                <a href={wa} className="button ghost">
                  WhatsApp the tour desk
                </a>
              )}
            </p>
          </section>
        )}
      </div>
    </main>
  );
}
