/**
 * Earth home page (0.26.0, DEC-36), shown while the Website setting home_layout is "earth" (the default). The owner
 * approved this design on 26 Dec 2026: a realistic globe whose famous places open inside the LinkUp369 logo pin, then the
 * same sections, words and facts as the quiet-trust page (0.22.0, DEC-32) in navy, ivory and the logo's gold.
 * Every price, count, seat and departure comes from the tours on sale; every name and number comes from the Website
 * settings; a part with nothing real to show is left out.
 * Must never: link a purchase to joining or earning, mention the Member Program or earnings in the page body (header, menu
 * and footer only), show reviews, ratings or numbers that are not real, or invent a person, price or promise.
 * Consumers: app/page.tsx. Styles: app/earth.css.
 */
import Link from 'next/link';
import { isStandIn, mediaUrl, photoForPlace, photoForStyle, photoSource } from '@c369/contracts';
import { FAMOUS_PLACES } from '../../lib/famous-places';
import { day, rupees } from '../../lib/format';
import { globePlaces } from '../../lib/globe';
import { bookable } from '../../lib/tour-filter';
import { homeContent, stock, type HomeProps } from '../../lib/home';
import { mapPins } from '../../lib/place-map';
import { tel, whatsapp } from '../../lib/site';
import { Photo } from '../Photo';
import { EarthHero } from './EarthHero';
import { EarthMotion } from './EarthMotion';
import { PinDefs, PinPhoto, Plane } from './LogoPin';

type Picture = React.ComponentProps<typeof Photo>['photo'];

/** Stock photographs also packaged at 1900 pixels, for the largest frames; which part of each stands well in a pin. */
const LARGE = ['group-himalaya', 'greece-caldera', 'greece-oia', 'thailand-krabi', 'maldives-pool', 'bali-family'];
const IN_PIN: Record<string, string> = { 'group-himalaya': '0% 50%', 'greece-oia': '100% 50%', 'maldives-pool': '100% 50%' };
const slugOfStock = (p: Picture) => {
  const s = photoSource(p);
  return s.kind === 'stock' ? s.slug : '';
};
const forPin = (p: Picture): Picture => ({ ...p, focal: IN_PIN[slugOfStock(p)] ?? p.focal });

/** The owner's own photograph where there is one; otherwise the stand-in chosen for this design rather than any other. */
const own = (p: Picture | null | undefined, slug: string, alt: string): Picture => (p && !isStandIn(p) ? p : stock(slug, alt));

/** A photograph that fills a large frame: the sharp file on large screens, the ordinary one on phones. */
function LargePhoto({ photo, focal }: { photo: Picture; focal?: string }) {
  const slug = slugOfStock(photo);
  const p = { ...photo, focal: LARGE.includes(slug) && focal ? focal : photo.focal };
  if (!LARGE.includes(slug)) return <Photo photo={p} sizes="100vw" />;
  return (
    <picture className="photo-pic">
      <source type="image/avif" media="(max-width: 700px)" srcSet={`/photos/stock/${slug}-1024.avif`} />
      {/* eslint-disable-next-line @next/next/no-img-element -- packaged file */}
      <img className="photo" src={`/photos/stock/${slug}-1900.webp`} alt={p.alt} loading="lazy" decoding="async" style={{ objectPosition: p.focal || '50% 50%' }} />
    </picture>
  );
}

const initials = (name: string) => name.split(' ').map((w) => w[0]).join('').slice(0, 2);

export function EarthHome({ site, tours, places, reviews, months }: HomeProps) {
  const { lib, phone, wa, email, hours, team, privateHref, occasions, departing, groupFrom, india, abroad, trust, privPhoto, quotes } = homeContent({ site, tours, places, reviews });
  // A sold-out trip stays in the lists below; the globe offers "See trips" only where the search finds a free place.
  const open = bookable(tours);
  const onGlobe = globePlaces(
    FAMOUS_PLACES,
    places.filter((p) => open.some((t) => t.version.destination.trim() === p.name)),
    open.map((t) => ({ title: t.version.title, destination: t.version.destination })),
    (name) => {
      const p = places.find((x) => x.name === name)?.photo;
      if (!p) return null;
      const s = photoSource(p);
      return s.kind === 'media' ? mediaUrl(s.id) : `/photos/stock/${s.slug}-1024.webp`;
    },
  );
  const listed = [...india, ...abroad];
  const pins = mapPins(listed);
  const occasionFocal = ['52% 60%', '70% 60%', '58% 100%'];

  return (
    <main className="earth">
      <PinDefs />
      <EarthHero
        tagline={site.tagline || `Group trips · Custom trips${privateHref ? ' · Privilege journeys' : ''}`}
        lead={`Group departures, trips made for your family or friends${privateHref ? ', and privilege journeys' : ''}, in India and abroad. One full price, and real people who answer for all of it.`}
        places={onGlobe}
        live={site.fx_globe}
        still={site.fx_speed === 'still'}
        finder={{
          places: places.map((p) => p.name.split(',')[0]),
          months,
          privateHref,
          customStyles: occasions.filter((o) => o.href !== '/contact#plan').map((o) => ({ label: o.name, href: o.href })),
        }}
      />

      {trust.length > 0 && (
        <section className="e-assure" aria-label="Our promises">
          <ul className="e-w">
            {trust.map((p) => (
              <li key={p.title}>
                <b>{p.title}</b>
                {p.text}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="e-day e-ways" id="ways" aria-labelledby="ways-title">
        <div className="e-w">
          <div className="e-top">
            <div>
              <p className="e-k">Ways to travel with us</p>
              <h2 id="ways-title">Choose how you want to travel. We look after the rest.</h2>
            </div>
            <p>Every way covers India and international destinations, with the same written undertakings.</p>
          </div>
          <div className="e-three">
            <article id="group">
              <PinPhoto big name="Group trips" photo={forPin(own(photoForStyle(lib, 'Group and corporate'), 'group-himalaya', ''))} sizes="(max-width: 819px) 90vw, 430px" />
              <p className="e-k">Group trips</p>
              <h3>Fixed dates, good company.</h3>
              <p>Set departures with shared transport, hotels named in advance and the best value per person.</p>
              <ul>
                <li>Departure dates and seats shown live</li>
                <li>Solo travellers welcome</li>
                <li>Who runs the trip, named before you pay</li>
              </ul>
              <div className="e-foot">
                <Link className="e-btn" href={departing.length ? '#departing' : '/tours'}>
                  See departures
                </Link>
                {groupFrom > 0 && (
                  <span className="e-from">
                    <small>From, per person</small>
                    {rupees(groupFrom)}
                  </span>
                )}
              </div>
            </article>
            <article id="custom-trips">
              <PinPhoto big name="Custom trips" photo={forPin(own(occasions[1].photo, occasions[1].slug, ''))} sizes="(max-width: 819px) 90vw, 430px" />
              <p className="e-k">Custom trips</p>
              <h3>Made for your people, on your budget.</h3>
              <p>Family holidays, honeymoons and trips with friends, planned around your dates, pace and spend.</p>
              <ul>
                <li>Your dates, your hotels, your pace</li>
                <li>Comfortable, sensible choices, not costly ones</li>
                <li>A written plan and one full price before you pay</li>
              </ul>
              <div className="e-foot">
                <Link className="e-btn" href="#custom">
                  Plan a custom trip
                </Link>
              </div>
            </article>
            {privateHref && (
              <article id="privilege">
                <PinPhoto big name="Privilege journeys" photo={forPin(own(photoForPlace(lib, 'Maldives'), 'maldives-pool', ''))} sizes="(max-width: 819px) 90vw, 430px" />
                <p className="e-k">Privilege journeys</p>
                <h3>Premium, private and quietly exceptional.</h3>
                <p>The finest stays, private guides and drivers, and one person who plans it all with you.</p>
                <ul>
                  <li>Luxury hotels and villas, chosen by name</li>
                  <li>Private car, guide and airport welcome</li>
                  <li>Discreet: your details stay with your planner</li>
                </ul>
                <div className="e-foot">
                  <Link className="e-btn" href={privateHref}>
                    Begin a privilege journey
                  </Link>
                </div>
              </article>
            )}
          </div>
        </div>
      </section>

      {departing.length > 0 && (
        <section className="e-day e-dep" id="departing" aria-labelledby="dep-title">
          <div className="e-w">
            <div className="e-top">
              <div>
                <p className="e-k">Group departures</p>
                <h2 id="dep-title">Departing soon</h2>
                <p className="e-sub">Fixed dates, seats left and one full price per person, stated up front.</p>
              </div>
              <Link className="e-more" href="/tours">
                All dates and trips
              </Link>
            </div>
            <div className={`e-board${site.show_operator ? '' : ' no-operator'}`}>
              <div className="e-head" aria-hidden="true">
                <span>Trip</span>
                {site.show_operator && <span className="op">Run by</span>}
                <span>Next departure</span>
                <span>Per person, from</span>
              </div>
              <ul>
                {departing.map(({ t, d }) => {
                  const cover = t.version.images[0] ? { src: t.version.images[0].id, alt: '', focal: '50% 50%' } : photoForPlace(lib, t.version.destination);
                  const few = site.low_seats_alert > 0 && d.seatsLeft <= site.low_seats_alert;
                  return (
                    <li key={t.code}>
                      <Link href={`/tours/${t.code}`}>
                        <PinPhoto photo={cover} name={t.version.destination} sizes="110px" />
                        <span className="nm">
                          <b>{t.version.title}</b>
                          <small>
                            {t.version.nights + 1} days · {t.version.destination}
                          </small>
                        </span>
                        {site.show_operator && <span className="op">{t.operator ? `Run by ${t.operator}` : ''}</span>}
                        <span className="dt">
                          <b>{day(d.startDate)}</b>
                          <small className={few ? 'few' : ''}>{few ? `${d.seatsLeft} ${d.seatsLeft === 1 ? 'seat' : 'seats'} left` : `${d.seatsLeft} seats open`}</small>
                        </span>
                        <span className="pr">
                          <b>{rupees(t.fromPrice)}</b>
                          <small>
                            <span className="narrow">Per person, from</span>
                            <span className="wide">{t.version.category === 'international' ? 'International' : 'India'}</span>
                          </small>
                        </span>
                        <span className="go">Details</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
            <p className="e-fine">Seats come from each trip&apos;s real seat count. Dates are in India time.</p>
          </div>
        </section>
      )}

      <section className="e-sand" id="custom" aria-labelledby="custom-title">
        <div className="e-w">
          <div className="e-top">
            <div>
              <p className="e-k">Custom trips</p>
              <h2 id="custom-title">Made for the people you travel with.</h2>
            </div>
            <p>Good hotels, sensible routes and honest prices. Tell us who is going and what you would like to spend.</p>
          </div>
          <div className="e-occ">
            {occasions.map((o, i) => (
              <Link key={o.name} href={o.href}>
                <LargePhoto photo={own(o.photo, o.slug, o.alt)} focal={occasionFocal[i]} />
                <span>
                  <b>{o.name}</b>
                  {o.text}
                </span>
              </Link>
            ))}
          </div>
          <div className="e-path">
            <svg viewBox="0 0 1500 150" preserveAspectRatio="none" aria-hidden="true" focusable="false">
              <path className="way" d="M14 118C180 20 300 30 400 92S640 160 780 84 1060 0 1170 70s210 52 316-34" fill="none" />
            </svg>
            <i className="fly" aria-hidden="true">
              <Plane />
            </i>
            <ol>
              <li>
                <i>i.</i>
                <b>Tell us the trip</b>
                Who is going, where, when and your budget. Online, by phone or on WhatsApp.
              </li>
              <li>
                <i>ii.</i>
                <b>Get a written plan</b>
                Day by day, hotels by name and one full price.
              </li>
              <li>
                <i>iii.</i>
                <b>Change it freely</b>
                Adjust it until it is right. You pay only when you approve.
              </li>
              <li>
                <i>iv.</i>
                <b>Travel looked after</b>
                Real people to call before and during the trip.
              </li>
            </ol>
          </div>
          <Link className="e-btn" href="/contact#plan">
            Plan a custom trip
          </Link>
        </div>
      </section>

      {privateHref && (
        <section className="e-priv" id="privilege-journeys" aria-labelledby="priv-title">
          <LargePhoto photo={own(privPhoto, 'greece-caldera', 'A private terrace above the Santorini caldera')} focal="0% 62%" />
          <div className="e-w">
            <div className="e-panel">
              <p className="e-k">Privilege journeys</p>
              <h2 id="priv-title">For the trips that must be perfect.</h2>
              <p>
                Milestone anniversaries, a first journey abroad with parents, a celebration with the people who matter. We plan it with you, privately, and put every detail and price in writing before you decide.
              </p>
              <dl>
                <div>
                  <dt>Stays</dt>
                  <dd>Luxury hotels, palaces and private villas, chosen by name</dd>
                </div>
                <div>
                  <dt>On the ground</dt>
                  <dd>Private car and driver, expert guides, airport welcome</dd>
                </div>
                <div>
                  <dt>Discretion</dt>
                  <dd>Your details are seen only by your planner and the partners who serve you</dd>
                </div>
              </dl>
              <Link className="e-btn gold" href={privateHref}>
                Begin a privilege journey
              </Link>
            </div>
          </div>
        </section>
      )}

      {listed.length > 0 && (
        <section className="e-places" id="places" aria-labelledby="places-title">
          <div className="e-map" aria-hidden="true">
            <div className="e-sheet">
              {/* eslint-disable-next-line @next/next/no-img-element -- packaged map picture */}
              <img src="/earth/map.webp" srcSet="/earth/map-1280.webp 1280w, /earth/map.webp 2880w" sizes="(max-width: 819px) 154vw, 100vw" alt="" loading="lazy" />
              {pins.map(({ place: p, left, top, size, side }) => (
                <Link key={p.name} href={`/tours?q=${encodeURIComponent(p.name)}`} tabIndex={-1} data-place={p.name} className={`${size}${side === 'left' ? ' label-left' : ''}`} style={{ left: `${left}%`, top: `${top}%` }}>
                  <PinPhoto photo={p.photo} name={p.name} sizes="110px" />
                  <span className="e-label">
                    <b>{p.name.split(',')[0]}</b>
                    {p.from ? <span>{rupees(p.from)}</span> : null}
                  </span>
                </Link>
              ))}
            </div>
          </div>
          <div className="e-w">
            <div className="e-lists">
              <p className="e-k">India and abroad</p>
              <h2 id="places-title">Where we travel.</h2>
              <p>Each place shows the trips on sale today and the lowest price. Any of them can also be planned as a custom trip.</p>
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
                    <ul>
                      {g.list.map((p) => (
                        <li key={p.name}>
                          <Link href={`/tours?q=${encodeURIComponent(p.name)}`} data-place={p.name}>
                            <b>{p.name.split(',')[0]}</b>
                            <span className="country">{p.country}</span>
                            <em>
                              {p.from ? <strong>{rupees(p.from)}</strong> : null}
                              {p.count} {p.count === 1 ? 'trip' : 'trips'}
                            </em>
                          </Link>
                        </li>
                      ))}
                    </ul>
                    <Link className="e-more" href={g.all}>
                      All {g.title === 'India' ? 'India' : 'international'} trips
                    </Link>
                  </div>
                ))}
            </div>
          </div>
        </section>
      )}

      <section className="e-day e-under" id="undertakings" aria-labelledby="under-title">
        <div className="e-w e-two">
          <div className="e-hold">
            <p className="e-k">Our undertakings</p>
            <h2 id="under-title">What we commit to on every booking.</h2>
            <p>
              They are part of your <Link href="/booking-conditions">booking conditions</Link>, for group, custom and privilege trips alike.
            </p>
            {site.memberships.length > 0 && (
              <ul className="e-marks" aria-label="Memberships and approvals">
                {site.memberships.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            )}
          </div>
          <ol>
            {[
              { title: 'The price shown is the price you pay.', text: 'Every charge is listed before you pay, line by line.' },
              ...(site.show_operator ? [{ title: 'You know who runs your trip.', text: 'The travel partner is named on the trip page and on your booking.' }] : []),
              { title: 'Everything in writing, before payment.', text: 'Day-by-day plan, inclusions and exclusions.' },
              { title: 'Cancellation terms shown up front.', text: 'What is refunded, by date, before you pay.' },
              { title: `Complaints acknowledged within ${site.grievance_ack_hours} hours.`, text: 'By our named Grievance Officer, as the Direct Selling Rules require.' },
            ].map((u, i) => (
              <li key={u.title}>
                <i>{['i.', 'ii.', 'iii.', 'iv.', 'v.'][i]}</i>
                <div>
                  <b>{u.title}</b>
                  {u.text}
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="e-sand" id="partners" aria-labelledby="partners-title">
        <div className="e-w">
          <div className="e-top">
            <div>
              <p className="e-k">Our travel partners</p>
              <h2 id="partners-title">We sell and stand behind your trip. Licensed partners run it.</h2>
            </div>
          </div>
          <div className="e-flow" role="group" aria-label="How a booking works">
            <div>
              <b>You</b>book and pay once
            </div>
            <i aria-hidden="true">
              <Plane />
            </i>
            <div className="us">
              <b>{site.brand_name}</b>sells, plans, answers
            </div>
            <i aria-hidden="true">
              <Plane />
            </i>
            <div>
              <b>Travel partners</b>run each part
            </div>
          </div>
          <div className="e-two">
            <p className="e-big">
              Each trip is run by one or more established travel companies: a local operator on the ground, flight and hotel partners where needed. You pay us once, we answer for all of them, and each partner is named on your booking.
            </p>
            <div>
              <h3>Before a partner runs any trip, we check</h3>
              <ul className="e-ticks">
                <li>Company registration, GST and the licences their work needs</li>
                <li>Insurance, vehicle permits and guide credentials</li>
                <li>References from past clients</li>
                <li>A written agreement on safety, refunds and response times</li>
                <li>Traveller feedback after every trip</li>
              </ul>
              {site.travel_partners_page && (
                <Link className="e-more" href="/travel-partners">
                  Are you a travel company? Partner with us
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>

      {(team.length > 0 || quotes.length > 0) && (
        <section className="e-day" id="people" aria-labelledby="people-title">
          <div className="e-w">
            <div className="e-top">
              <div>
                <p className="e-k">The people who look after you</p>
                <h2 id="people-title">Real names, direct lines.</h2>
              </div>
              {phone && (
                <p>
                  Call {phone}
                  {hours ? `, ${hours}` : ''}.
                </p>
              )}
            </div>
            {team.length > 0 && (
              <ul className="e-people">
                {team.slice(0, 6).map((p) => (
                  <li key={p.name}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- served by the API with its own caching */}
                    {p.photo ? <img src={mediaUrl(p.photo)} alt="" loading="lazy" /> : <span aria-hidden="true">{initials(p.name)}</span>}
                    <div>
                      <b>{p.name}</b>
                      {p.role}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {quotes.length > 0 && (
              <div className="e-quotes">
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
        <section className="e-share" aria-labelledby="share-title">
          <div className="e-w">
            <h2 id="share-title">Pass a trip on.</h2>
            <p>Send any trip to the people you would travel with. They see the same page and the same price, and never need to sign up for anything.</p>
            <Link className="e-btn" href="/tours">
              Find a trip to share
            </Link>
          </div>
        </section>
      )}

      <section className="e-talk" id="talk" aria-labelledby="talk-title">
        {/* eslint-disable-next-line @next/next/no-img-element -- packaged picture */}
        <img src="/earth/horizon.webp" alt="" loading="lazy" />
        <div className="e-w">
          <p className="e-k">Plan a trip</p>
          <h2 id="talk-title">Talk it through with us before you decide anything.</h2>
          <p className="e-acts">
            <Link className="e-btn gold" href="/contact#plan">
              Tell us about your trip
            </Link>
            <Link className="e-btn line" href="/booking/lookup">
              Find your booking
            </Link>
          </p>
          {(phone || wa || email || hours) && (
            <ul className="e-reach">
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
                  {hours}
                </li>
              )}
            </ul>
          )}
        </div>
      </section>
      <EarthMotion />
    </main>
  );
}
