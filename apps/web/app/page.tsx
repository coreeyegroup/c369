/**
 * Home page. 0.16.0 (DEC-26) traveller-first redesign, in order: a night-sky banner with the turning globe and one
 * search; four promises; browse by world region (destinations drawn from the tours on sale); journeys departing soon;
 * ways to travel, led by Private Travel with the 369 orbits; and a closing invitation to plan a trip. The 369 idea is
 * carried by shapes (emblem, globe arcs, orbits), not by text. The older sections (the meaning of 369, who does what,
 * how booking works) stay available as Website settings, off by default. Every text is a Website setting with a
 * standard default; an emptied list hides its section.
 * History: 0.11.0 (DEC-21), 0.12.0 (DEC-22), 0.14.0 effects (DEC-24), 0.15.0 private travel (DEC-25).
 * 0.17.0 (DEC-27): region tabs and holiday styles open their own destination and travel-style pages; memberships
 * and approvals as a strip under the promises, and published reviews from travellers who booked, once there are any.
 * Must never: imply that buying a tour is linked to joining, recruiting or earning (customers buy without joining),
 * show reviews, ratings or numbers that are not real, or link to the Member Program (menu and footer only).
 */
import Link from 'next/link';
import { WORLD_REGIONS, iconLine, mediaUrl, regionOf, type LineIcon as IconName, type SiteSettings, type TourPublic } from '@c369/contracts';
import { pickFeatured, TourCard } from '../components/TourCard';
import { Emblem } from '../components/Emblem';
import { Universe } from '../components/Universe';
import { LineIcon, iconFor } from '../components/LineIcon';
import { Arcs } from '../components/Ornament';
import { Orbits } from '../components/Orbits';
import { Scene } from '../components/Scene';
import { Stars } from '../components/Stars';
import { publicTours, publishedReviews, siteSettings } from '../lib/session';
import { slugOf } from '../lib/site';

export const dynamic = 'force-dynamic';

/** The next twelve months as YYYY-MM with a label, counted in India time. */
function months(): { value: string; label: string }[] {
  const now = new Date(Date.now() + 5.5 * 3_600_000);
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + i, 1));
    return { value: d.toISOString().slice(0, 7), label: d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }) };
  });
}

/** Destinations with their tour count, region and the first cover photo found, most tours first. */
function destinations(tours: TourPublic[]) {
  const by = new Map<string, { name: string; count: number; region: string | null; photo: { id: string; alt: string } | null }>();
  for (const t of tours) {
    const name = t.version.destination.trim();
    const d = by.get(name.toLowerCase()) ?? { name, count: 0, region: regionOf(name, t.version.category), photo: null };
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
  const [site, tours, reviews] = await Promise.all([siteSettings(), publicTours(), publishedReviews(undefined, 3)]);
  const list = tours ?? [];
  const featured = pickFeatured(list, site.featured_tours, site.featured_count);
  const hero = heroPhoto(site, list, featured);
  const places = destinations(list);
  const regions = WORLD_REGIONS.map((r) => ({ name: r, count: list.filter((t) => regionOf(t.version.destination, t.version.category) === r).length })).filter((r) => r.count > 0);
  const styleCount = (s: string) => list.filter((t) => t.version.styles.includes(s)).length;
  const wa = site.contact_whatsapp ? `https://wa.me/${site.contact_whatsapp.replace(/\D/g, '')}` : '';
  const privateTile = site.private_enabled && site.private_home;
  return (
    <main className="home">
      <section className={`hero${hero ? ' has-photo' : ''}`} aria-labelledby="hero-title">
        {hero && (
          // eslint-disable-next-line @next/next/no-img-element -- served by the API with its own caching
          <img className="hero-photo" src={mediaUrl(hero.id)} alt="" fetchPriority="high" decoding="async" />
        )}
        <span className="sky" aria-hidden="true" />
        {site.fx_globe && <Universe mode="globe" layout="side" speed={site.fx_speed} className="hero-universe" />}
        {site.fx_arcs && <Arcs className="hero-arcs" />}
        <div className="hero-inner wrap">
          {site.tagline && (
            <p className="eyebrow">
              <span aria-hidden="true" className="eyebrow-rule" />
              {site.tagline}
            </p>
          )}
          <h1 id="hero-title">{site.hero_title}</h1>
          {site.intro && <p className="hero-text">{site.intro}</p>}
          <form className="search" action="/tours" method="get" role="search" aria-label="Search tours">
            <label className="where">
              <span>Where to</span>
              <input name="q" type="search" placeholder={places.length ? `${places.slice(0, 3).map((p) => p.name.split(',')[0]).join(', ')}…` : 'A country, a city, a dream'} autoComplete="off" />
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
            <button type="submit">Find journeys</button>
          </form>
          {places.length > 1 && (
            <p className="popular">
              <span>Loved right now</span>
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
        <section className="trust" aria-label="Why travel with us">
          <ul className="wrap">
            {site.trust_points.map((line, i) => {
              const { icon, text } = iconLine(line);
              const p = point(text);
              return (
                <li key={p.title}>
                  <LineIcon name={icon ?? TRUST_ICONS[i] ?? iconFor(null, i)} size={26} />
                  <span>
                    <strong>{p.title}</strong>
                    {p.text && <span>{p.text}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {site.memberships.length > 0 && (
        <ul className="memberships home-memberships wrap" aria-label="Memberships and approvals">
          {site.memberships.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}

      <div className="wrap">
        {site.home_regions && places.length > 0 && (
          <section aria-labelledby="places" id="regions">
            <div className="section-head left">
              <p className="label">Destinations</p>
              <h2 id="places">Where in the world?</h2>
            </div>
            {regions.length > 1 && (
              <nav className="region-tabs" aria-label="Browse by region">
                <Link href="/destinations" className="on">
                  All
                </Link>
                {regions.map((r) => (
                  <Link key={r.name} href={`/destinations/${slugOf(r.name)}`}>
                    {r.name} <small>{r.count}</small>
                  </Link>
                ))}
              </nav>
            )}
            <ul className="places">
              {places.slice(0, 8).map((p) => (
                <li key={p.name}>
                  <Link href={`/tours?q=${encodeURIComponent(p.name)}`}>
                    {p.photo ? (
                      // eslint-disable-next-line @next/next/no-img-element -- served by the API with its own caching
                      <img src={mediaUrl(p.photo.id)} alt="" loading="lazy" decoding="async" />
                    ) : (
                      <Scene seed={p.name} />
                    )}
                    <span>
                      {p.region && <small>{p.region}</small>}
                      <strong>{p.name.split(',')[0]}</strong>
                      {p.count} {p.count === 1 ? 'journey' : 'journeys'}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {site.featured_count > 0 && (
          <section aria-labelledby="featured" id="soon">
            <div className="section-head left split-head">
              <div>
                <p className="label">Journeys</p>
                <h2 id="featured">Departing soon</h2>
              </div>
              {list.length > featured.length && (
                <Link className="link-arrow" href="/tours">
                  See all {list.length} journeys
                </Link>
              )}
            </div>
            {tours === null ? (
              <p className="error" role="alert">
                Journeys could not be loaded. Please try again in a minute.
              </p>
            ) : featured.length === 0 ? (
              <p className="empty">New journeys are on their way.</p>
            ) : (
              <ul className="cards tours">
                {featured.map((t) => (
                  <li key={t.code}>
                    <TourCard t={t} lowSeats={site.low_seats_alert} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {(privateTile || site.holiday_styles.length > 0) && (
          <section aria-labelledby="styles-title" id="styles">
            <div className="section-head left">
              <p className="label">Ways to travel</p>
              <h2 id="styles-title">Travel your way</h2>
            </div>
            <div className="ways">
              {privateTile && (
                <section className={`private-feature${site.private_photo ? ' has-photo' : ''}`} aria-labelledby="pf-title">
                  {site.private_photo && (
                    // eslint-disable-next-line @next/next/no-img-element -- served by the API with its own caching
                    <img className="pf-photo" src={mediaUrl(site.private_photo)} alt="" loading="lazy" decoding="async" />
                  )}
                  {site.fx_motif && <Orbits className="pf-orbits" />}
                  <div className="pf-inner">
                    {site.private_eyebrow && <p className="label">{site.private_eyebrow}</p>}
                    <h2 id="pf-title" className="crest-title">
                      {site.private_title}
                    </h2>
                    {site.private_motto && <p className="pf-motto">{site.private_motto}</p>}
                    {site.private_values.length > 0 && (
                      <ul className="values-row" aria-label="Our values">
                        {site.private_values.map(iconLine).map((v, i) => (
                          <li key={v.text}>
                            <LineIcon name={iconFor(v.icon, i)} size={22} />
                            <span>{v.text}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {site.private_tagline && <p className="pf-tagline">{site.private_tagline}</p>}
                    <p className="custom-actions">
                      <Link href="/private" className="button">
                        Discover private travel
                      </Link>
                      <Link href="/private#consult" className="button ghost">
                        Start a conversation
                      </Link>
                    </p>
                  </div>
                </section>
              )}
              {site.holiday_styles.length > 0 && (
                <ul className="style-tiles">
                  {site.holiday_styles.map((s) => {
                    const n = styleCount(s);
                    return (
                      <li key={s}>
                        <Link href={`/travel-styles/${slugOf(s)}`}>
                          <Scene seed={s} />
                          <span className="name">{s}</span>
                          <span className="count">{n > 0 ? `${n} ${n === 1 ? 'journey' : 'journeys'}` : 'Made to order'}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>
        )}

        {reviews.count > 0 && (
          <section aria-labelledby="said" className="said">
            <div className="section-head left">
              <p className="label">From travellers who booked with us</p>
              <h2 id="said">What travellers say</h2>
              {reviews.average && (
                <p className="rating-line">
                  <Stars value={reviews.average} size={20} /> <strong>{reviews.average.toFixed(1)} out of 5</strong> from {reviews.count} review{reviews.count === 1 ? '' : 's'}
                </p>
              )}
            </div>
            <ul className="reviews cols">
              {reviews.items.map((r, i) => (
                <li key={i}>
                  <Stars value={r.rating} />
                  <h3>{r.title}</h3>
                  <p>{r.body.length > 280 ? `${r.body.slice(0, 277)}…` : r.body}</p>
                  <p className="note">
                    {r.displayName} · <Link href={`/tours/${r.tourCode}#reviews`}>{r.tourTitle}</Link>
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}

        {site.home_meaning && site.brand_meaning.length > 0 && (
          <section className="meaning" aria-labelledby="meaning-title">
            <div className="meaning-inner">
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

        {site.home_roles && site.role_company.length > 0 && site.role_operator.length > 0 && (
          <section className="roles-band" aria-labelledby="roles">
            {site.fx_field && <Universe mode="field" speed={site.fx_speed} className="band-universe" />}
            <p className="label">Our promise</p>
            <h2 id="roles">Who looks after your trip</h2>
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
                <h3>Your local partner</h3>
                <ul>
                  {site.role_operator.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        )}

        {site.home_how && (
          <section aria-labelledby="how" className="how">
            <div className="section-head">
              <p className="label">Booking</p>
              <h2 id="how">Three easy steps</h2>
            </div>
            <ol className="steps">
              <li>
                <strong>Choose your journey and date.</strong> The full price is shown upfront.
              </li>
              <li>
                <strong>Tell us who is travelling.</strong> Your seats are held while you finish.
              </li>
              <li>
                <strong>We confirm, then you pay.</strong> Nothing is charged before your trip is confirmed.
              </li>
            </ol>
          </section>
        )}
      </div>

      {(site.closing_title || site.custom_trip_text) && (
        <section className="closing" aria-labelledby="closing-title">
          {site.fx_motif && <Orbits className="closing-orbits" />}
          <div className="wrap closing-inner">
            {site.closing_title && <h2 id="closing-title">{site.closing_title}</h2>}
            {site.custom_trip_text && <p>{site.custom_trip_text}</p>}
            <p className="custom-actions">
              <Link href="/contact#plan" className="button">
                Plan a custom trip
              </Link>
              {wa && (
                <a href={wa} className="button ghost">
                  Chat on WhatsApp
                </a>
              )}
            </p>
          </div>
        </section>
      )}
    </main>
  );
}
