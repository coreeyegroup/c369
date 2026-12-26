/**
 * Home page. 0.26.0 (DEC-36): while the Website setting home_layout is "earth" (the default) the globe page
 * (components/earth/EarthHome) shows; 0.22.0 (DEC-32): while it is "trust" the quiet-trust page (components/TrustHome) shows; everything below is the classic layout, kept behind that setting.
 * 0.18.0 (DEC-28) photographic redesign, phone first. The owner's verdict on 0.17.0 was "very very poor
 * visually"; the cause was drawn scenes where photographs belong and one repeated rhythm. Now, in the order of the
 * Website setting home_order (a section left out is hidden): a full-bleed banner of rotating photographs with one
 * search (a single "Where to?" sheet on phones); a bold promise band; travel by feeling (style photo mosaic, a swipe
 * row on phones); a featured destination story; journeys departing soon; the world, connected (a globe whose points
 * are the destinations on sale); a destinations mosaic; Private Travel on a dark full-bleed photograph; the people who
 * look after you (once real people are listed); what travellers say (only published reviews); seasonal collections
 * (off by default); and a full-bleed closing invitation.
 * Photos come from the site photo library (Website settings); a place or style without one shows a typographic tile.
 * History: 0.11.0 (DEC-21), 0.12.0 (DEC-22), 0.14.0 effects (DEC-24), 0.15.0 private travel (DEC-25), 0.16.0 (DEC-26),
 * 0.17.0 regions, memberships and reviews (DEC-27). The older meaning, roles and how-it-works sections stay behind
 * their switches.
 * Must never: imply that buying a tour is linked to joining, recruiting or earning (customers buy without joining),
 * show reviews, ratings or numbers that are not real, link to the Member Program (menu and footer only), or show a
 * sentence written to staff.
 */
import Link from 'next/link';
import { Fragment, type ReactNode } from 'react';
import { WORLD_REGIONS, iconLine, mediaUrl, photoSource, pointOf, photoForPlace, photoForStyle, photosFor, regionOf, type HomeSection, type LineIcon as IconName, type SitePhoto, type TourPublic, isStandIn } from '@c369/contracts';
import { pickFeatured, TourCard } from '../components/TourCard';
import { Emblem } from '../components/Emblem';
import { LineIcon, iconFor } from '../components/LineIcon';
import { Orbits } from '../components/Orbits';
import { Photo, TypeTile } from '../components/Photo';
import { HeroControls } from '../components/HeroControls';
import { ConnectedGlobe } from '../components/ConnectedGlobe';
import { WorldGlobe, type GlobePlace } from '../components/WorldGlobe';
import { Stars } from '../components/Stars';
import { WideOpen } from '../components/WideOpen';
import { PassedOn } from '../components/PassedOn';
import './wide-open.css';
import { Universe } from '../components/Universe';
import { TrustHome } from '../components/TrustHome';
import { EarthHome } from '../components/earth/EarthHome';
import { publicTours, publishedReviews, siteSettings } from '../lib/session';
import { coordsOf, fill, placesOf } from '../lib/places';
import { nightsText, rupees } from '../lib/format';
import { real, slugOf, teamOf, tel, whatsapp } from '../lib/site';

export const dynamic = 'force-dynamic';

/** The next twelve months as YYYY-MM with a label, counted in India time. */
function months(): { value: string; label: string }[] {
  const now = new Date(Date.now() + 5.5 * 3_600_000);
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + i, 1));
    return { value: d.toISOString().slice(0, 7), label: d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }) };
  });
}

const point = (line: string) => {
  const [title, ...rest] = line.split('|');
  return { title: title.trim(), text: rest.join('|').trim() };
};
/** Icons for the promises when a line names none. */
const TRUST_ICONS: IconName[] = ['compass', 'scales', 'bell', 'shield', 'key', 'leaf'];

function SearchFields({ places, idp }: { places: string[]; idp: string }) {
  return (
    <>
      <label className="where">
        <span>Where to</span>
        <input id={`${idp}-q`} name="q" type="search" placeholder={places.length ? `${places.slice(0, 3).join(', ')}…` : 'A country, a city, a dream'} autoComplete="off" />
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
    </>
  );
}

export default async function Home() {
  const [site, tours, reviews] = await Promise.all([siteSettings(), publicTours(), publishedReviews(undefined, 3)]);
  const list = tours ?? [];
  // 0.26.0 (DEC-36): the globe of famous places, then the quiet-trust content in navy, ivory and gold (the default).
  if (site.home_layout === 'earth') return <EarthHome site={site} tours={list} places={placesOf(list, site)} reviews={reviews} months={months()} />;
  // 0.22.0 (DEC-32): the quiet-trust page, built around group, custom and privilege trips (Website setting home_layout).
  if (site.home_layout === 'trust') return <TrustHome site={site} tours={list} places={placesOf(list, site)} reviews={reviews} months={months()} />;
  const lib = site.site_photos;
  const featured = pickFeatured(list, site.featured_tours, site.featured_count, lib);
  const places = placesOf(list, site);
  const placeNames = places.map((p) => p.name.split(',')[0]);
  const regions = WORLD_REGIONS.map((r) => ({ name: r, count: list.filter((t) => regionOf(t.version.destination, t.version.category) === r).length })).filter((r) => r.count > 0);
  const styleCount = (s: string) => list.filter((t) => t.version.styles.includes(s)).length;
  const wa = real(site.contact_whatsapp) ? whatsapp(site.contact_whatsapp, `Hello ${site.brand_name}, I would like help planning a trip.`) : '';

  // Banner: the library's banner photos; else a tour cover chosen in settings (0.11.0) or the first featured photo.
  let heroes: SitePhoto[] = photosFor(lib, 'hero').slice(0, 5);
  if (!heroes.length) {
    const chosen = site.hero_tour ? list.find((t) => t.code === site.hero_tour) : undefined;
    const img = (chosen ?? featured.find((t) => t.version.images.length))?.version.images[0];
    if (img) heroes = [{ slot: 'hero', src: img.id, alt: img.alt, focal: '50% 50%', credit: '', licence: '', caption: '', link: '' }];
  }

  // Featured destination story: its photo, and up to three journeys there.
  const storyPhoto = photosFor(lib, 'story')[0] ?? (site.story_place ? photoForPlace(lib, site.story_place) : null);
  const storyKey = site.story_place.trim().toLowerCase();
  const storyTours = storyKey ? list.filter((t) => `${t.version.destination} ${t.version.title}`.toLowerCase().includes(storyKey)).slice(0, 3) : [];

  // The world, connected: real destinations on sale, with real counts.
  const globePoints = places.filter((p) => p.point).map((p) => ({ name: p.name, lat: p.point![0], lon: p.point![1], href: `/tours?q=${encodeURIComponent(p.name)}` }));
  const countries = new Set(places.map((p) => p.country)).size;
  // 0.19.0 (DEC-29): the banner globe: each place on sale at its real position, in its own photograph.
  const globeMode = site.hero_style === 'globe';
  const worldPlaces: GlobePlace[] = places
    .filter((p) => p.point)
    .slice(0, 14)
    .map((p) => {
      const src = p.photo ? photoSource(p.photo) : null;
      return {
        name: p.name,
        lat: p.point![0],
        lon: p.point![1],
        href: `/tours?q=${encodeURIComponent(p.name)}`,
        img: src ? (src.kind === 'stock' ? `/photos/stock/${src.slug}-640.avif` : mediaUrl(src.id)) : null,
        imgFallback: src?.kind === 'stock' ? `/photos/stock/${src.slug}-1024.webp` : null,
        count: p.count,
        from: p.from ? rupees(p.from) : null,
        coords: coordsOf(p.point),
      };
    });

  const privatePhoto: Pick<SitePhoto, 'src' | 'alt' | 'focal'> | null = site.private_photo ? { src: site.private_photo, alt: '', focal: '50% 50%' } : (photosFor(lib, 'private')[0] ?? null);
  const closingPhoto = photosFor(lib, 'closing')[0] ?? null;
  const team = teamOf(site.team).map((m, i) => ({ ...m, extra: site.team[i].split('|').slice(3).map((x) => x.trim()).filter(Boolean) }));
  const collections = site.collections
    .map((l) => l.split('|').map((x) => x.trim()))
    .filter(([title, href]) => title && href?.startsWith('/'))
    .map(([title, href, ph = '']) => ({ title, href, photo: ph.startsWith('style:') ? photoForStyle(lib, ph.slice(6)) : photoForPlace(lib, ph.replace(/^place:/, '')) }));

  const sections: Record<HomeSection, ReactNode> = {
    promises: site.trust_points.length > 0 && (
      <section className="promise-band" aria-label="Our promises">
        {site.fx_field && <Universe mode="field" speed={site.fx_speed} className="band-universe" />}
        <ul className="wrap">
          {site.trust_points.map((line, i) => {
            const { icon, text } = iconLine(line);
            const p = point(text);
            return (
              <li key={p.title}>
                <LineIcon name={icon ?? TRUST_ICONS[i] ?? iconFor(null, i)} size={34} />
                <strong>{p.title}</strong>
                {p.text && <span>{p.text}</span>}
              </li>
            );
          })}
        </ul>
        {site.memberships.length > 0 && (
          <ul className="memberships wrap" aria-label="Memberships and approvals">
            {site.memberships.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        )}
      </section>
    ),

    feelings: site.holiday_styles.length > 0 && (
      <section className="h-section wrap" aria-labelledby="feel-title" id="styles">
        <header className="h-head">
          <h2 id="feel-title">Travel by feeling</h2>
          <p>Start with the kind of journey you want. We will find the place.</p>
        </header>
        <ul className="feel-grid swipe" aria-label="Travel styles">
          {site.holiday_styles.map((s, i) => {
            const n = styleCount(s);
            const ph = photoForStyle(lib, s);
            return (
              <li key={s} className={i === 0 ? 'big' : undefined}>
                <Link href={`/travel-styles/${slugOf(s)}`} className="photo-tile">
                  {ph ? <Photo photo={ph} decorative sizes={i === 0 ? '(max-width: 640px) 75vw, 50vw' : '(max-width: 640px) 60vw, 25vw'} /> : <TypeTile name={s} />}
                  <span className="pt-text">
                    <strong>{s}</strong>
                    <small>{n > 0 ? `${n} ${n === 1 ? 'journey' : 'journeys'}` : 'Made to order'}</small>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    ),

    story: site.story_place && site.story_title && (
      <section className="story-band" aria-labelledby="story-title">
        <div className="story-photo">{storyPhoto ? <Photo photo={storyPhoto} sizes="(max-width: 900px) 100vw, 60vw" /> : <TypeTile name={site.story_place} />}</div>
        <div className="story-text">
          <p className="label">
            {site.story_place}
            {pointOf(site.story_place) && <span className="story-coords"> · {coordsOf(pointOf(site.story_place))}</span>}
          </p>
          <h2 id="story-title">{site.story_title}</h2>
          {site.story_text && <p className="story-lede">{site.story_text}</p>}
          {site.story_season && (
            <p className="story-season">
              <LineIcon name="leaf" size={18} /> {site.story_season}
            </p>
          )}
          {storyTours.length > 0 ? (
            <ul className="story-trips">
              {storyTours.map((t) => (
                <li key={t.code}>
                  <Link href={`/tours/${t.code}`}>
                    <strong>{t.version.title}</strong>
                    <span>
                      {nightsText(t.version.nights)} · from {rupees(t.fromPrice)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
          <p className="custom-actions">
            <Link href={storyTours.length ? `/tours?q=${encodeURIComponent(site.story_place)}` : '/contact#plan'} className="button">
              {storyTours.length ? `Journeys in ${site.story_place}` : `Plan a journey to ${site.story_place}`}
            </Link>
          </p>
        </div>
      </section>
    ),

    journeys: site.featured_count > 0 && (
      <section className="h-section wrap" aria-labelledby="featured" id="soon">
        <header className="h-head split">
          <div>
            <h2 id="featured">Departing soon</h2>
            <p>Dates you can still make, priced in full.</p>
          </div>
          {list.length > featured.length && (
            <Link className="link-arrow" href="/tours">
              See all {list.length} journeys
            </Link>
          )}
        </header>
        {tours === null ? (
          <p className="error" role="alert">
            Journeys could not be loaded. Please try again in a minute.
          </p>
        ) : featured.length === 0 ? (
          <p className="empty">New journeys are on their way. Tell us where you would like to go and we will plan it with you.</p>
        ) : (
          <ul className={`cards tours swipe journeys-row${featured.length % 4 !== 0 && featured.length % 3 === 0 ? ' n3' : ''}`}>
            {featured.map((t) => (
              <li key={t.code}>
                <TourCard t={t} lowSeats={site.low_seats_alert} photos={lib} />
              </li>
            ))}
            {list.length > featured.length && (
              <li className="see-all">
                <Link href="/tours">
                  <strong>See all {list.length} journeys</strong>
                  <span aria-hidden="true">→</span>
                </Link>
              </li>
            )}
          </ul>
        )}
      </section>
    ),

    globe: places.length > 0 && (
      <section className="world-band" aria-labelledby="world-title">
        <div className="wrap world-inner">
          <div className="world-text">
            {site.fx_motif && <Emblem size={64} className="world-emblem" />}
            <h2 id="world-title">From India to the world</h2>
            {site.globe_line && <p className="world-line">{fill(site.globe_line, { places: places.length, countries })}</p>}
{!globeMode && (
            <ul className="world-list" aria-label="Places with journeys on sale">
              {places.slice(0, 18).map((p) => (
                <li key={p.name}>
                  <Link href={`/tours?q=${encodeURIComponent(p.name)}`}>{p.name.split(',')[0]}</Link>
                </li>
              ))}
            </ul>
            )}
          </div>
          {globeMode ? (
            // The banner already holds the globe; here the same places read like a departures board (0.19.0).
            <ol className="world-board" aria-label="Where our journeys go">
              {places.slice(0, 10).map((p) => (
                <li key={p.name}>
                  <Link href={`/tours?q=${encodeURIComponent(p.name)}`}>
                    <span className="wb-coords">{coordsOf(p.point) || p.region || ''}</span>
                    <strong>{p.name.split(',')[0]}</strong>
                    <span className="wb-count">
                      {p.count} journey{p.count === 1 ? '' : 's'}
                    </span>
                    <span className="wb-from">{p.from ? `from ${rupees(p.from)}` : ''}</span>
                  </Link>
                </li>
              ))}
            </ol>
          ) : (
            <div className="world-globe">
              <ConnectedGlobe points={globePoints} arcs={site.fx_arcs} speed={site.fx_globe ? site.fx_speed : 'still'} label={`A globe with ${globePoints.length} places joined to India`} />
            </div>
          )}
        </div>
      </section>
    ),

    // 0.21.0 (DEC-31): journeys travel from person to person; no numbers, no earning words.
    passed: <PassedOn partner={site.partner_page} />,

    destinations: site.home_regions && places.length > 0 && (
      <section className="h-section wrap" aria-labelledby="places" id="regions">
        <header className="h-head split">
          <div>
            <h2 id="places">Where in the world?</h2>
            <p>From the backwaters at home to islands across the ocean.</p>
          </div>
          <Link className="link-arrow" href="/destinations">
            All destinations
          </Link>
        </header>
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
        <ul className="bento">
          {places.slice(0, 7).map((p, i) => (
            <li key={p.name} className={i === 0 ? 'wide' : undefined}>
              <Link href={`/tours?q=${encodeURIComponent(p.name)}`} className="photo-tile">
                {p.photo ? <Photo photo={p.photo} decorative sizes={i === 0 ? '(max-width: 640px) 100vw, 50vw' : '(max-width: 640px) 50vw, 25vw'} /> : <TypeTile name={p.name} />}
                <span className="pt-text">
                  {p.region && <small className="pt-kicker">{p.region}</small>}
                  <strong>{p.name.split(',')[0]}</strong>
                  <small>
                    {p.count} {p.count === 1 ? 'journey' : 'journeys'}
                  </small>
                  {p.point && <small className="pt-coords">{coordsOf(p.point)}</small>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    ),

    private: site.private_enabled && site.private_home && (
      <section className={`private-band private-feature${privatePhoto ? ' has-photo' : ''}`} aria-labelledby="pf-title">
        {privatePhoto ? <Photo photo={privatePhoto} decorative className="band-photo" /> : site.fx_motif && <Orbits className="pf-orbits" />}
        <div className="wrap private-inner">
          {site.private_eyebrow && <p className="label">{site.private_eyebrow}</p>}
          <h2 id="pf-title">{site.private_title}</h2>
          {site.private_motto && <p className="pf-motto">{site.private_motto}</p>}
          {site.private_values.length > 0 && (
            <ul className="pf-values" aria-label="Our values">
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
            <Link href="/private" className="button light">
              Discover private travel
            </Link>
            <Link href="/private#consult" className="button ghost light">
              Start a conversation
            </Link>
          </p>
        </div>
      </section>
    ),

    specialists: team.length > 0 && (
      <section className="h-section wrap" aria-labelledby="people-title">
        <header className="h-head">
          <h2 id="people-title">People who look after you</h2>
          <p>{site.office_hours ? `Here for you ${site.office_hours.replace(/^./, (c) => c.toLowerCase())}.` : 'Real people, one conversation away.'}</p>
        </header>
        <ul className="people swipe">
          {team.map((m) => (
            <li key={m.name}>
              {m.photo ? (
                // eslint-disable-next-line @next/next/no-img-element -- served by the API with its own caching
                <img src={mediaUrl(m.photo)} alt="" loading="lazy" decoding="async" />
              ) : (
                <span className="initials" aria-hidden="true">
                  {m.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('')}
                </span>
              )}
              <strong>{m.name}</strong>
              {m.role && <span>{m.role}</span>}
              {m.extra.map((x) => (
                <small key={x}>{x}</small>
              ))}
            </li>
          ))}
        </ul>
        <p className="custom-actions">
          {wa && (
            <a href={wa} className="button" rel="noopener">
              Chat on WhatsApp
            </a>
          )}
          {real(site.contact_phone) && (
            <a href={tel(site.contact_phone)} className="button ghost">
              Call {site.contact_phone}
            </a>
          )}
          <Link href="/contact#plan" className="button ghost">
            Ask for a call back
          </Link>
        </p>
      </section>
    ),

    reviews: reviews.count > 0 && (
      <section aria-labelledby="said" className="h-section wrap said">
        <header className="h-head">
          <h2 id="said">What travellers say</h2>
          {reviews.average && (
            <p className="rating-line">
              <Stars value={reviews.average} size={20} /> <strong>{reviews.average.toFixed(1)} out of 5</strong> from {reviews.count} review{reviews.count === 1 ? '' : 's'} by travellers who booked with us
            </p>
          )}
        </header>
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
    ),

    inspiration: collections.length > 0 && (
      <section className="h-section wrap" aria-labelledby="ideas-title">
        <header className="h-head">
          <h2 id="ideas-title">Ideas for the season</h2>
        </header>
        <ul className="ideas swipe">
          {collections.map((c) => (
            <li key={c.title}>
              <Link href={c.href} className="photo-tile">
                {c.photo ? <Photo photo={c.photo} decorative sizes="(max-width: 640px) 75vw, 33vw" /> : <TypeTile name={c.title} />}
                <span className="pt-text">
                  <strong>{c.title}</strong>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    ),

    closing: (site.closing_title || site.custom_trip_text) && (
      <section className={`closing-band${closingPhoto ? ' has-photo' : ''}`} aria-labelledby="closing-title">
        {closingPhoto ? <Photo photo={closingPhoto} decorative className="band-photo" /> : site.fx_motif && <Orbits className="closing-orbits" />}
        <div className="wrap closing-inner">
          {site.closing_title && <h2 id="closing-title">{site.closing_title}</h2>}
          {site.custom_trip_text && <p>{site.custom_trip_text}</p>}
          <p className="custom-actions">
            <Link href="/contact#plan" className="button light">
              Plan a custom trip
            </Link>
            {wa && (
              <a href={wa} className="button ghost light" rel="noopener">
                Chat on WhatsApp
              </a>
            )}
          </p>
        </div>
      </section>
    ),
  };

  const legacy = (
    <>
      {site.home_meaning && site.brand_meaning.length > 0 && (
        <section className="h-section wrap meaning" aria-labelledby="meaning-title">
          <div className="meaning-inner">
            {site.fx_motif && (
              <div className="meaning-art">
                <Emblem size={300} turning glow />
              </div>
            )}
            <div>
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
        <section className="h-section wrap roles-band" aria-labelledby="roles">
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
        <section aria-labelledby="how" className="h-section wrap how">
          <h2 id="how">Three easy steps</h2>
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
    </>
  );

  const heroText = (
    <>
          {site.tagline && <p className="hero2-kicker">{site.tagline}</p>}
          <h1 id="hero-title">{site.hero_title}</h1>
          {site.intro && <p className="hero2-text">{site.intro}</p>}
          <form className="search hero-search" action="/tours" method="get" role="search" aria-label="Search tours">
            <SearchFields places={placeNames} idp="hs" />
          </form>
          <details className="search-sheet">
            <summary>
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-4-4" />
              </svg>
              <span>Where to?</span>
            </summary>
            <div className="sheet">
              <p className="sheet-title">Find your journey</p>
              <form className="search" action="/tours" method="get" role="search" aria-label="Search tours">
                <SearchFields places={placeNames} idp="ps" />
              </form>
              {placeNames.length > 0 && (
                <p className="popular">
                  {placeNames.slice(0, 6).map((p) => (
                    <Link key={p} href={`/tours?q=${encodeURIComponent(p)}`}>
                      {p}
                    </Link>
                  ))}
                </p>
              )}
            </div>
          </details>
          {placeNames.length > 1 && (
            <p className="popular hero-chips">
              <span>Loved right now</span>
              {placeNames.slice(0, 5).map((p) => (
                <Link key={p} href={`/tours?q=${encodeURIComponent(p)}`}>
                  {p}
                </Link>
              ))}
            </p>
          )}
    </>
  );

  const order = site.home_order.filter((k, i, a) => a.indexOf(k) === i && (k !== 'passed' || site.home_passed));
  // A saved order from before 0.21.0 does not list 'passed': place it after Destinations (or before the closing band).
  if (site.home_passed && !order.includes('passed')) {
    const after = order.indexOf('destinations');
    const at = after >= 0 ? after + 1 : order.includes('closing') ? order.indexOf('closing') : order.length;
    order.splice(at, 0, 'passed');
  }
  const closingAt = order.indexOf('closing');
  const showcase = site.home_wide_open && site.home_regions && order.includes('destinations');
  const photo = heroes.find((h) => !isStandIn(h));
  const chapters = [
    { place: 'Kerala', title: 'Follow the backwaters.', body: 'Wake up by the water, watch life along the banks, then head inland to the tea country of Munnar.' },
    { place: 'Italy', title: 'Take the scenic route.', body: 'Watch life along a Venetian canal, find a quiet spot for lunch and make time to explore on foot.' },
    { place: 'Japan', title: 'See the seasons change.', body: 'Take your time in Kyoto’s temple gardens and see how the light changes on the water.' },
  ].map((chapter) => ({ ...chapter, photo: photoForPlace(lib, chapter.place) }));
  const wide = site.home_wide_open && (
    <WideOpen
      title={site.hero_title === 'The world, connected.' ? 'The world, wide open.' : site.hero_title}
      tagline={site.tagline}
      intro={site.intro}
      featuredPhoto={photo}
      chapters={showcase ? chapters : []}
      animate={site.fx_reveal && site.fx_speed !== 'still'}
      assurance={order[0] === 'promises' ? sections.promises : undefined}
      desktopSearch={<SearchFields places={placeNames} idp="hs" />}
      mobileSearch={<SearchFields places={placeNames} idp="ps" />}
      dialogSearch={<SearchFields places={placeNames} idp="wide-dialog" />}
    />
  );

  return (
    <main className={`home home2${wide ? ' wide-home' : ''}`}>
      {wide || (globeMode ? (
        <section className="hero3" aria-labelledby="hero-title" data-under-header="">
          <div className="hero3-sky" aria-hidden="true" />
          <div className="hero3-globe">
            <WorldGlobe
              places={worldPlaces}
              arcs={site.fx_arcs}
              speed={site.fx_globe ? site.fx_speed : 'still'}
              label={worldPlaces.length ? `A globe of the world with ${worldPlaces.length} places we travel to, each joined to India` : 'A globe of the world, centred on India'}
            />
          </div>
          <div className="hero3-inner wrap">{heroText}</div>
        </section>
      ) : (
        <section className={`hero2${heroes.length ? ' has-photo' : ''}`} aria-labelledby="hero-title" data-under-header="">
          <div className="hero2-media">
            {heroes.map((h, i) => (
              <figure key={`${h.src}-${i}`} className="hero2-slide" data-active={i === 0 ? '' : undefined}>
                <Photo photo={h} priority={i === 0} sizes="100vw" />
                {h.caption &&
                  (h.link ? (
                    <figcaption>
                      <Link href={h.link} tabIndex={i === 0 ? 0 : -1}>
                        {h.caption}
                      </Link>
                    </figcaption>
                  ) : (
                    <figcaption>{h.caption}</figcaption>
                  ))}
              </figure>
            ))}
          </div>
          <div className="hero2-inner wrap">{heroText}</div>
          <HeroControls count={heroes.length} rotate={site.hero_rotate} film={site.hero_film} captions={heroes.map((h) => h.caption)} />
        </section>
      ))}

      {order.map((k, i) => (
        <Fragment key={k}>
          {i === closingAt && legacy}
          {!(wide && i === 0 && k === 'promises') && (sections[k] || null)}
        </Fragment>
      ))}
      {closingAt < 0 && legacy}
    </main>
  );
}
