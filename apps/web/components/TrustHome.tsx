/**
 * Quiet-trust home page (0.22.0, DEC-32), shown while the Website setting home_layout is "trust" (the default). The
 * owner chose this direction on 16 Dec 2026 and approved the reworked preview on 17 Dec 2026. It is built around the
 * three ways to travel (group trips on fixed dates, custom trips for families, couples and friends, and privilege
 * journeys), in India and abroad, with the travel partners who run each trip named, and written undertakings.
 * Every price, count, seat and departure comes from the tours on sale; every name and number comes from the Website
 * settings; a part with nothing real to show is left out.
 * Must never: link a purchase to joining or earning, mention the Member Program or earnings in the page body (top bar
 * and footer only), show reviews, ratings or numbers that are not real, or invent a person, price or promise.
 * Consumers: app/page.tsx.
 */
import Link from 'next/link';
import { photoForPlace, photoForStyle, photosFor, isStandIn, type SitePhoto, type SiteSettings, type TourPublic, type ReviewSummary } from '@c369/contracts';
import { Photo, TypeTile } from './Photo';
import { TripFinder } from './TripFinder';
import type { Place } from '../lib/places';
import { day, rupees } from '../lib/format';
import { mediaUrl } from '@c369/contracts';
import { real, slugOf, teamOf, tel, whatsapp } from '../lib/site';

type Props = {
  site: SiteSettings;
  tours: TourPublic[];
  places: Place[];
  reviews: ReviewSummary | null;
  months: { value: string; label: string }[];
};

const stock = (slug: string, alt: string): Pick<SitePhoto, 'src' | 'alt' | 'focal'> => ({ src: `stock:${slug}`, alt, focal: '50% 50%' });

function Pic({ photo, alt, name, sizes = '50vw' }: { photo: Pick<SitePhoto, 'src' | 'alt' | 'focal'> | null; alt?: string; name: string; sizes?: string }) {
  return <div className="pic">{photo ? <Photo photo={alt === undefined ? photo : { ...photo, alt }} sizes={sizes} /> : <TypeTile name={name} />}</div>;
}

/** The next open departure of a tour, or null. */
function nextOpen(t: TourPublic) {
  const today = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
  return t.departures.filter((d) => d.availability === 'available' && d.startDate >= today && d.seatsLeft > 0).sort((a, b) => a.startDate.localeCompare(b.startDate))[0] ?? null;
}

export function TrustHome({ site, tours, places, reviews, months }: Props) {
  const lib = site.site_photos;
  const heroPhoto = photosFor(lib, 'hero').find((h) => !isStandIn(h)) ?? stock('group-himalaya', 'A small group resting on a Himalayan ridge at sunrise');
  const heroCaption = 'caption' in heroPhoto && typeof heroPhoto.caption === 'string' ? heroPhoto.caption : '';
  const phone = real(site.contact_phone);
  const wa = real(site.contact_whatsapp);
  const email = real(site.contact_email);
  const hours = real(site.office_hours);
  const team = teamOf(site.team);
  const host = team[0];
  const privateHref = site.private_enabled ? '/private' : null;
  const styleHref = (name: string) => (site.holiday_styles.some((s) => s.toLowerCase() === name.toLowerCase()) ? `/travel-styles/${slugOf(name)}` : '/contact#plan');
  const occasions = [
    { name: 'Family holidays', text: 'Connecting rooms, short drives and an easy pace.', slug: 'bali-family', alt: 'A family walking on a beach at sunset' },
    { name: 'Honeymoon', text: 'Quiet hotels, a few special evenings, nothing rushed.', slug: 'greece-oia', alt: 'Whitewashed houses above the sea in Oia' },
    { name: 'Trips with friends', text: 'Beaches, treks and cities, planned so sharing the cost is easy.', slug: 'thailand-krabi', alt: 'Clear water below limestone cliffs in Krabi' },
  ].map((o) => ({ ...o, href: styleHref(o.name), photo: photoForStyle(lib, o.name) ?? stock(o.slug, o.alt) }));

  // Group departures: the tours with an open departure, soonest first.
  // The Owner's featured tours (Website setting featured_tours) come first, in their order; featured_count 0 hides it.
  const featuredRank = (code: string) => {
    const i = site.featured_tours.indexOf(code);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  const departing = tours
    .map((t) => ({ t, d: nextOpen(t) }))
    .filter((x): x is { t: TourPublic; d: NonNullable<ReturnType<typeof nextOpen>> } => !!x.d)
    .sort((a, b) => featuredRank(a.t.code) - featuredRank(b.t.code) || a.d.startDate.localeCompare(b.d.startDate))
    .slice(0, site.featured_count);
  const groupFrom = tours.length ? Math.min(...tours.map((t) => t.fromPrice)) : 0;
  const india = places.filter((p) => p.country === 'india').slice(0, 6);
  const abroad = places.filter((p) => p.country !== 'india').slice(0, 6);
  const trust = site.trust_points.slice(0, 4).map((l) => {
    const [title, ...rest] = l.replace(/^[a-z-]+\s*\|\s*(?=.*\|)/i, '').split('|');
    return { title: title.trim(), text: rest.join('|').trim() };
  });
  const privPhoto: Pick<SitePhoto, 'src' | 'alt' | 'focal'> = site.private_photo
    ? { src: site.private_photo, alt: 'A private journey', focal: '50% 50%' }
    : (photosFor(lib, 'private')[0] ?? stock('greece-caldera', 'A private terrace above the Santorini caldera'));
  const quotes = site.reviews_enabled ? (reviews?.items ?? []).slice(0, 3) : [];

  return (
    <main className="th home-trust">
      <section className="th-hero" aria-labelledby="hero-title">
        <div className="th-hero-text">
          {/* The Owner's tagline (Website settings) is the small line above the headline. */}
          <p className="k">{site.tagline || `Group trips · Custom trips${privateHref ? ' · Privilege journeys' : ''}`}</p>
          <h1 id="hero-title">
            Travel arranged by people you can name. <em>Promised in writing.</em>
          </h1>
          <p className="lead">
            Group departures, trips made for your family or friends{privateHref ? ', and privilege journeys' : ''}, in India and abroad. One full price, and real people who answer for all of it.
          </p>
          <TripFinder
            places={places.map((p) => p.name.split(',')[0])}
            months={months}
            privateHref={privateHref}
            customStyles={occasions.filter((o) => o.href !== '/contact#plan').map((o) => ({ label: o.name, href: o.href }))}
          />
        </div>
        <div className="th-hero-photo">
          <Photo photo={heroPhoto} priority sizes="(max-width: 980px) 100vw, 50vw" />
          <div className="cap">
            {host ? (
              <div className="th-host">
                <div className="row">
                  <div className="mono">{host.photo ? <img src={mediaUrl(host.photo)} alt="" /> : host.name.split(' ').map((w) => w[0]).join('').slice(0, 2)}</div>
                  <div>
                    <b>{host.name}</b>
                    <small>{host.role}</small>
                  </div>
                </div>
                {(phone || hours) && (
                  <p>
                    {hours && <strong>{hours}. </strong>}
                    {phone ? `Call ${phone}.` : ''}
                  </p>
                )}
              </div>
            ) : (
              <span />
            )}
            {heroCaption ? <span className="where">{heroCaption}</span> : null}
          </div>
        </div>
      </section>

      {trust.length > 0 && (
        <div className="th-assure" aria-label="Our promises">
          <ul className="wrap">
            {trust.map((p) => (
              <li key={p.title}>
                <b>{p.title}</b>
                {p.text}
              </li>
            ))}
          </ul>
        </div>
      )}

      <section className="sec" aria-labelledby="ways-title">
        <div className="wrap">
          <div className="sec-top">
            <div>
              <p className="k">Ways to travel with us</p>
              <h2 id="ways-title">Choose how you want to travel. We look after the rest.</h2>
            </div>
            <p>Every way covers India and international destinations, with the same written undertakings.</p>
          </div>
          <div className="th-ways">
            <article className="th-way" id="group">
              <Pic photo={photoForStyle(lib, 'Group and corporate') ?? stock('group-himalaya', '')} alt="" name="Group trips" sizes="(max-width: 980px) 84vw, 33vw" />
              <div className="body">
                <p className="k">Group trips</p>
                <h3>Fixed dates, good company.</h3>
                <p>Set departures with shared transport, hotels named in advance and the best value per person.</p>
                <ul>
                  <li>Departure dates and seats shown live</li>
                  <li>Solo travellers welcome</li>
                  <li>Who runs the trip, named before you pay</li>
                </ul>
                <div className="foot">
                  {groupFrom > 0 ? (
                    <span className="from">
                      <small>From, per person</small>
                      {rupees(groupFrom)}
                    </span>
                  ) : (
                    <span />
                  )}
                  <Link className="btn" href="#departing">
                    See departures
                  </Link>
                </div>
              </div>
            </article>
            <article className="th-way" id="custom-trips">
              <Pic photo={occasions[1].photo} alt="" name="Custom trips" sizes="(max-width: 980px) 84vw, 33vw" />
              <div className="body">
                <p className="k">Custom trips</p>
                <h3>Made for your people, on your budget.</h3>
                <p>Family holidays, honeymoons and trips with friends, planned around your dates, pace and spend.</p>
                <ul>
                  <li>Your dates, your hotels, your pace</li>
                  <li>Comfortable, sensible choices, not costly ones</li>
                  <li>A written plan and one full price before you pay</li>
                </ul>
                <div className="foot">
                  <span />
                  <Link className="btn" href="#custom">
                    Plan a custom trip
                  </Link>
                </div>
              </div>
            </article>
            {privateHref && (
              <article className="th-way priv" id="privilege">
                <Pic photo={photoForPlace(lib, 'Maldives') ?? stock('maldives-pool', '')} alt="" name="Privilege journeys" sizes="(max-width: 980px) 84vw, 33vw" />
                <div className="body">
                  <p className="k">Privilege journeys</p>
                  <h3>Premium, private and quietly exceptional.</h3>
                  <p>The finest stays, private guides and drivers, and one person who plans it all with you.</p>
                  <ul>
                    <li>Luxury hotels and villas, chosen by name</li>
                    <li>Private car, guide and airport welcome</li>
                    <li>Discreet: your details stay with your planner</li>
                  </ul>
                  <div className="foot">
                    <span />
                    <Link className="btn" href={privateHref}>
                      Begin a privilege journey
                    </Link>
                  </div>
                </div>
              </article>
            )}
          </div>
        </div>
      </section>

      {departing.length > 0 && (
        <section className="sec" id="departing" aria-labelledby="dep-title" style={{ paddingTop: 0 }}>
          <div className="wrap">
            <div className="sec-top">
              <div>
                <p className="k">Group departures</p>
                <h2 id="dep-title">Departing soon</h2>
                <p style={{ marginTop: 10 }}>Fixed dates, seats left and one full price per person, stated up front.</p>
              </div>
              <Link className="more" href="/tours">
                All dates and trips
              </Link>
            </div>
            <table className="th-dep">
              <thead>
                <tr>
                  <th>Trip</th>
                  {site.show_operator && <th>Run by</th>}
                  <th>Next departure</th>
                  <th className="num">Per person, from</th>
                  <th>
                    <span className="sr-only">Details</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {departing.map(({ t, d }) => {
                  const cover = t.version.images[0] ? { src: t.version.images[0].id, alt: '', focal: '50% 50%' } : photoForPlace(lib, t.version.destination);
                  const few = site.low_seats_alert > 0 && d.seatsLeft <= site.low_seats_alert;
                  return (
                    <tr key={t.code}>
                      <td className="j">
                        <Link href={`/tours/${t.code}`}>
                          <Pic photo={cover} alt="" name={t.version.destination} sizes="88px" />
                          <span>
                            <b>{t.version.title}</b>
                            <small>
                              {t.version.nights + 1} days · {t.version.destination}
                            </small>
                          </span>
                        </Link>
                      </td>
                      {site.show_operator && <td className="op">{t.operator ? `Run by ${t.operator}` : ''}</td>}
                      <td className="date">
                        {day(d.startDate)}
                        <small className={few ? 'low' : ''}>{few ? `${d.seatsLeft} ${d.seatsLeft === 1 ? 'seat' : 'seats'} left` : `${d.seatsLeft} seats open`}</small>
                      </td>
                      <td className="num">
                        {rupees(t.fromPrice)}
                        <small>{t.version.category === 'international' ? 'International' : 'India'}</small>
                      </td>
                      <td className="go num">
                        <Link className="more" href={`/tours/${t.code}`} aria-label={`Details of ${t.version.title}`}>
                          Details
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="note">Seats come from each trip&apos;s real seat count. Dates are in India time.</p>
          </div>
        </section>
      )}

      <section className="sec stone" id="custom" aria-labelledby="custom-title">
        <div className="wrap">
          <div className="sec-top">
            <div>
              <p className="k">Custom trips</p>
              <h2 id="custom-title">Made for the people you travel with.</h2>
            </div>
            <p>Good hotels, sensible routes and honest prices. Tell us who is going and what you would like to spend.</p>
          </div>
          <div className="th-occ">
            {occasions.map((o) => (
              <Link key={o.name} href={o.href}>
                <Pic photo={o.photo} name={o.name} sizes="(max-width: 980px) 84vw, 33vw" />
                <h3>{o.name}</h3>
                <p>{o.text}</p>
              </Link>
            ))}
          </div>
          <ol className="th-steps">
            <li>
              <span className="n">i.</span>
              <b>Tell us the trip</b>
              <span>Who is going, where, when and your budget. Online, by phone or on WhatsApp.</span>
            </li>
            <li>
              <span className="n">ii.</span>
              <b>Get a written plan</b>
              <span>Day by day, hotels by name and one full price.</span>
            </li>
            <li>
              <span className="n">iii.</span>
              <b>Change it freely</b>
              <span>Adjust it until it is right. You pay only when you approve.</span>
            </li>
            <li>
              <span className="n">iv.</span>
              <b>Travel looked after</b>
              <span>Real people to call before and during the trip.</span>
            </li>
          </ol>
          <p className="th-actions">
            <Link className="btn solid" href="/contact#plan">
              Plan a custom trip
            </Link>
          </p>
        </div>
      </section>

      {privateHref && (
        <section className="sec band" id="privilege-journeys" aria-labelledby="priv-title">
          <div className="wrap th-priv">
            <Pic photo={privPhoto} name="Privilege journeys" sizes="(max-width: 980px) 100vw, 55vw" />
            <div>
              <p className="k">Privilege journeys</p>
              <h2 id="priv-title" className="h2">
                For the trips that must be perfect.
              </h2>
              <p style={{ marginTop: 16, maxWidth: '46ch' }}>
                Milestone anniversaries, a first journey abroad with parents, a celebration with the people who matter. We plan it with you, privately, and put every detail and price in writing before
                you decide.
              </p>
              <ul className="th-priv-list">
                <li>
                  <b>Stays</b>
                  <span>Luxury hotels, palaces and private villas, chosen by name</span>
                </li>
                <li>
                  <b>On the ground</b>
                  <span>Private car and driver, expert guides, airport welcome</span>
                </li>
                <li>
                  <b>Discretion</b>
                  <span>Your details are seen only by your planner and the partners who serve you</span>
                </li>
              </ul>
              <Link className="btn solid" href={privateHref}>
                Begin a privilege journey
              </Link>
            </div>
          </div>
        </section>
      )}

      {(india.length > 0 || abroad.length > 0) && (
        <section className="sec" id="places" aria-labelledby="places-title">
          <div className="wrap">
            <div className="sec-top">
              <div>
                <p className="k">India and abroad</p>
                <h2 id="places-title">Where we travel.</h2>
              </div>
              <p>Each place shows the trips on sale today and the lowest price. Any of them can also be planned as a custom trip.</p>
            </div>
            <div className="th-places">
              {[
                { title: 'India', sub: 'Domestic', list: india, all: '/tours?category=domestic' },
                { title: 'International', sub: 'Abroad', list: abroad, all: '/tours?category=international' },
              ]
                .filter((g) => g.list.length)
                .map((g) => (
                  <div key={g.title}>
                    <h3>
                      {g.title} <small>{g.sub}</small>
                    </h3>
                    <ul className="th-plist">
                      {g.list.map((p) => (
                        <li key={p.name}>
                          <Link href={`/tours?q=${encodeURIComponent(p.name)}`}>
                            <Pic photo={p.photo} alt="" name={p.name} sizes="64px" />
                            <span>
                              <b>{p.name.split(',')[0]}</b>
                              <span>{p.country}</span>
                            </span>
                            <em>
                              {p.from ? <strong>{rupees(p.from)}</strong> : null}
                              {p.count} {p.count === 1 ? 'trip' : 'trips'}
                            </em>
                          </Link>
                        </li>
                      ))}
                    </ul>
                    <p className="note">
                      <Link className="more" href={g.all}>
                        All {g.title === 'India' ? 'India' : 'international'} trips
                      </Link>
                    </p>
                  </div>
                ))}
            </div>
          </div>
        </section>
      )}

      <section className="sec band" id="undertakings" aria-labelledby="under-title">
        <div className="wrap two">
          <div>
            <p className="k">Our undertakings</p>
            <h2 id="under-title" className="h2">
              What we commit to on every booking.
            </h2>
            <p style={{ marginTop: 18, maxWidth: '36ch' }}>
              They are part of your <Link href="/booking-conditions">booking conditions</Link>, for group, custom and privilege trips alike.
            </p>
          </div>
          <div>
            <ol className="th-under">
              <li>
                <span className="n">i.</span>
                <div>
                  <b>The price shown is the price you pay.</b>
                  <span>Every charge is listed before you pay, line by line.</span>
                </div>
              </li>
              {site.show_operator && (
                <li>
                  <span className="n">ii.</span>
                  <div>
                    <b>You know who runs your trip.</b>
                    <span>The travel partner is named on the trip page and on your booking.</span>
                  </div>
                </li>
              )}
              <li>
                <span className="n">iii.</span>
                <div>
                  <b>Everything in writing, before payment.</b>
                  <span>Day-by-day plan, inclusions and exclusions.</span>
                </div>
              </li>
              <li>
                <span className="n">iv.</span>
                <div>
                  <b>Cancellation terms shown up front.</b>
                  <span>What is refunded, by date, before you pay.</span>
                </div>
              </li>
              <li>
                <span className="n">v.</span>
                <div>
                  <b>Complaints acknowledged within {site.grievance_ack_hours} hours.</b>
                  <span>By our named Grievance Officer, as the Direct Selling Rules require.</span>
                </div>
              </li>
            </ol>
            {site.memberships.length > 0 && (
              <ul className="th-marks" aria-label="Memberships and approvals">
                {site.memberships.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      <section className="sec" id="partners" aria-labelledby="partners-title">
        <div className="wrap th-priv th-split">
          <div>
            <p className="k">Our travel partners</p>
            <h2 id="partners-title" className="h2">
              We sell and stand behind your trip. Licensed partners run it.
            </h2>
            <p className="soft" style={{ marginTop: 16, maxWidth: '48ch' }}>
              Each trip is run by one or more established travel companies: a local operator on the ground, flight and hotel partners where needed. You pay us once, we answer for all of them, and each partner is named on your booking.
            </p>
            <div className="th-flow" aria-label="How a booking works">
              <div>
                <b>You</b>book and pay once
              </div>
              <i aria-hidden="true">→</i>
              <div>
                <b>{site.brand_name}</b>sells, plans, answers
              </div>
              <i aria-hidden="true">→</i>
              <div>
                <b>Travel partners</b>run each part
              </div>
            </div>
          </div>
          <div>
            <p className="k">Before a partner runs any trip, we check</p>
            <ul className="th-checks">
              <li>Company registration, GST and the licences their work needs</li>
              <li>Insurance, vehicle permits and guide credentials</li>
              <li>References from past clients</li>
              <li>A written agreement on safety, refunds and response times</li>
              <li>Traveller feedback after every trip</li>
            </ul>
            {site.travel_partners_page && (
              <p style={{ marginTop: 22 }}>
                <Link className="more" href="/travel-partners">
                  Are you a travel company? Partner with us
                </Link>
              </p>
            )}
          </div>
        </div>
      </section>

      {(team.length > 0 || quotes.length > 0) && (
        <section className="sec" aria-labelledby="people-title" style={{ paddingTop: 0 }}>
          <div className="wrap">
            <div className="sec-top">
              <div>
                <p className="k">The people who look after you</p>
                <h2 id="people-title">Real names, direct lines.</h2>
              </div>
              {phone && <p>Call {phone}{hours ? `, ${hours}` : ''}.</p>}
            </div>
            {team.length > 0 && (
              <div className="th-people">
                {team.slice(0, 6).map((m) => (
                  <div className="th-person" key={m.name}>
                    <div className="row">
                      <div className="mono">{m.photo ? <img src={mediaUrl(m.photo)} alt="" /> : m.name.split(' ').map((w) => w[0]).join('').slice(0, 2)}</div>
                      <div>
                        <b>{m.name}</b>
                        <small>{m.role}</small>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {quotes.length > 0 && (
              <div className="th-quotes">
                {quotes.map((r) => (
                  <blockquote key={`${r.tourCode}-${r.displayName}-${r.travelledOn}`}>
                    {r.body}
                    <cite>
                      {r.displayName}, {r.tourTitle}
                    </cite>
                  </blockquote>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {site.share_tools && (
        <div className="wrap">
          <section className="th-share" aria-labelledby="share-title">
            <h2 id="share-title">Pass a trip on.</h2>
            <p>Send any trip to the people you would travel with. They see the same page and the same price, and never need to sign up for anything.</p>
            <Link className="more" href="/tours">
              Find a trip to share
            </Link>
          </section>
        </div>
      )}

      <section className="sec band" id="talk" aria-labelledby="talk-title">
        <div className="wrap th-priv th-split">
          <div>
            <p className="k">Plan a trip</p>
            <h2 id="talk-title" className="h2">
              Talk it through with us before you decide anything.
            </h2>
            <div className="th-actions">
              <Link className="btn solid" href="/contact#plan">
                Tell us about your trip
              </Link>
              <Link className="btn" href="/booking/lookup">
                Find your booking
              </Link>
            </div>
          </div>
          {(phone || wa || email || hours) && (
            <ul className="th-contact">
              {phone && (
                <li>
                  <span>Call</span>
                  <a href={tel(phone)}>{phone}</a>
                </li>
              )}
              {wa && (
                <li>
                  <span>WhatsApp</span>
                  <a href={whatsapp(wa, `Hello ${site.brand_name}, I would like help planning a trip.`)}>{wa}</a>
                </li>
              )}
              {email && (
                <li>
                  <span>Email</span>
                  <a href={`mailto:${email}`}>{email}</a>
                </li>
              )}
              {hours && (
                <li>
                  <span>Hours</span>
                  <b>{hours}</b>
                </li>
              )}
            </ul>
          )}
        </div>
      </section>
    </main>
  );
}
