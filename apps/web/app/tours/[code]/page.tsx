/**
 * Tour detail (Phase 2): itinerary, inclusions, policy, departures with live availability, and the quote/hold form.
 * Photos (0.9.0) are those of the published version, in the order staff chose, each with its alt text.
 * 0.11.0 (DEC-21): names the operator who runs the trip and, by the tour's selling model (principal, agent or
 * marketplace), who sells it and who answers for what, when the Website shows operators.
 * 0.13.0 (DEC-23): a decision page. Key facts first (length, from price, next date, styles), a section menu, a dates
 * and prices table whose "Choose" link selects that date in the booking panel (?departure=), cancellation as a clear
 * table, how booking works, and a help box with the tour desk (call, WhatsApp with the tour named, email). The booking
 * panel is one click away from anywhere on the page: in the section menu on wide screens, a bottom bar on phones.
 * 0.16.0 (DEC-26): traveller wording throughout, and a drawn scene as the banner while a tour has no photo.
 * Must never: show internal fields, or compute the price (the API quotes it; supplements are shown as given).
 */
import Link from 'next/link';
import { Scene } from '../../../components/Scene';
import { notFound } from 'next/navigation';
import { mediaUrl } from '@c369/contracts';
import { BookingForm } from '../../../components/BookingForm';
import { publicTour, siteSettings } from '../../../lib/session';
import { day, nightsText, rupees } from '../../../lib/format';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }) {
  const t = await publicTour((await params).code);
  if (!t || t === 'missing') return { title: 'Tour · Connect369' };
  return { title: `${t.version.title} · Connect369`, description: t.version.summary || `${t.version.destination}, ${nightsText(t.version.nights)}` };
}

const tel = (n: string) => `tel:${n.replace(/[^\d+]/g, '')}`;

export default async function Tour({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ departure?: string | string[] }> }) {
  const [t, site] = await Promise.all([publicTour((await params).code), siteSettings()]);
  if (t === 'missing') notFound();
  if (t === null)
    return (
      <main>
        <div className="empty-state" role="alert">
          <p>This tour could not be loaded. Please try again in a minute.</p>
          <p>
            <Link href="/tours">See all tours</Link>
            {site.contact_phone && <> · or call us on {site.contact_phone}</>}
          </p>
        </div>
      </main>
    );
  const v = t.version;
  const asked = (await searchParams).departure;
  const chosen = typeof asked === 'string' && t.departures.some((d) => d.id === asked && d.availability !== 'closed') ? asked : undefined;
  const open = t.departures.filter((d) => d.availability === 'available');
  const next = open[0];
  const prices: [string, number | null][] = [
    ['Adult, single room', v.priceSingle],
    ['Adult, double room', v.priceDouble],
    ['Adult, triple room', v.priceTriple],
    [`Child with bed (${v.infantMaxAge + 1}–${v.childMaxAge} yrs)`, v.priceChildBed],
    [`Child without bed (${v.infantMaxAge + 1}–${v.childMaxAge} yrs)`, v.priceChildNoBed],
    [`Infant (under ${v.infantMaxAge + 1})`, v.priceInfant],
  ];
  const tiers = [...v.cancellation].sort((a, b) => b.daysBefore - a.daysBefore);
  const wa = site.contact_whatsapp ? `https://wa.me/${site.contact_whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(`Hello, I have a question about ${v.title} (${t.code}).`)}` : '';
  const sections = [
    v.itinerary.length > 0 && ['itin', 'Itinerary'],
    (v.inclusions.length > 0 || v.exclusions.length > 0) && ['incl', 'What is included'],
    ['dates', 'Dates and prices'],
    ['policy', 'Cancellation'],
    ['book', 'Book'],
  ].filter((x): x is [string, string] => !!x);
  const few = (n: number) => site.low_seats_alert > 0 && n <= site.low_seats_alert;
  return (
    <main className="wide tour-page">
      <nav aria-label="Breadcrumb" className="crumbs">
        <Link href="/">Home</Link> <span aria-hidden="true">/</span> <Link href={`/tours?category=${v.category}`}>{v.category === 'domestic' ? 'India' : 'International'}</Link>{' '}
        <span aria-hidden="true">/</span> <span aria-current="page">{v.title}</span>
      </nav>
      <header className="tour-head">
        <p className="label">{v.destination}</p>
        <h1>{v.title}</h1>
        {v.summary && <p className="lead">{v.summary}</p>}
        <dl className="facts">
          <div>
            <dt>Length</dt>
            <dd>{nightsText(v.nights)}</dd>
          </div>
          <div>
            <dt>From</dt>
            <dd>
              <strong className="price">{rupees(t.fromPrice)}</strong> per person
            </dd>
          </div>
          <div>
            <dt>Next departure</dt>
            <dd>{next ? `${day(next.startDate)}${few(next.seatsLeft) ? ` · only ${next.seatsLeft} left` : ''}` : 'New dates coming soon'}</dd>
          </div>
          {v.styles.length > 0 && (
            <div>
              <dt>Good for</dt>
              <dd>{v.styles.join(', ')}</dd>
            </div>
          )}
        </dl>
        {t.operator && (
          <p className="operator-line">
            {t.sellingModel === 'marketplace' ? (
              <>
                Hosted by <strong>{t.operator}</strong> and booked securely through {site.brand_name}, who look after your payment and support.
              </>
            ) : t.sellingModel === 'agent' ? (
              <>
                Hosted on the ground by <strong>{t.operator}</strong>. You book with {site.brand_name}, and we stay with you for the whole journey.
              </>
            ) : (
              <>
                A {site.brand_name} journey, hosted on the ground by <strong>{t.operator}</strong>.
              </>
            )}{' '}
            <Link href="/how-it-works">Learn more</Link>
          </p>
        )}
      </header>
      {v.images.length === 0 && <Scene seed={t.code} className="tour-scene" />}
      {v.images.length > 0 && (
        <ul className={`gallery n${Math.min(v.images.length, 5)}`} aria-label="Photos">
          {v.images.map((im, i) => (
            <li key={im.id}>
              <a href={mediaUrl(im.id)} target="_blank" rel="noopener">
                {/* eslint-disable-next-line @next/next/no-img-element -- served by the API with its own caching */}
                <img src={mediaUrl(im.id)} alt={im.alt} loading={i === 0 ? 'eager' : 'lazy'} decoding="async" fetchPriority={i === 0 ? 'high' : undefined} />
              </a>
            </li>
          ))}
        </ul>
      )}
      <nav className="on-page" aria-label="On this page">
        <ul>
          {sections.map(([id, label]) => (
            <li key={id}>
              <a href={`#${id}`}>{label}</a>
            </li>
          ))}
        </ul>
        <span className="nav-cta">
          <span>
            From <strong className="price">{rupees(t.fromPrice)}</strong>
          </span>
          <a href="#book" className="button">
            Check dates
          </a>
        </span>
      </nav>
      <div className="split">
        <div className="tour-body">
          {v.itinerary.length > 0 && (
            <section aria-labelledby="itin-h" id="itin">
              <h2 id="itin-h">Itinerary</h2>
              <ol className="itinerary">
                {v.itinerary.map((d) => (
                  <li key={d.day}>
                    <span className="day-no" aria-hidden="true">
                      {String(d.day).padStart(2, '0')}
                    </span>
                    <div>
                      <h3>
                        <span className="sr-only">Day {d.day}: </span>
                        {d.title}
                      </h3>
                      {d.details && <p>{d.details}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          )}
          {(v.inclusions.length > 0 || v.exclusions.length > 0) && (
            <section aria-labelledby="incl-h" id="incl">
              <h2 id="incl-h">What is included</h2>
              <div className="incl-grid">
                {v.inclusions.length > 0 && (
                  <div>
                    <h3>Included</h3>
                    <ul className="ticks">
                      {v.inclusions.map((x) => (
                        <li key={x}>{x}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {v.exclusions.length > 0 && (
                  <div>
                    <h3>Not included</h3>
                    <ul className="crosses">
                      {v.exclusions.map((x) => (
                        <li key={x}>{x}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </section>
          )}
          <section aria-labelledby="dates-h" id="dates">
            <h2 id="dates-h">Dates and prices</h2>
            {t.departures.length === 0 ? (
              <p>
                New dates are coming soon. <Link href="/contact">Ask us</Link> about your dates.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="departures-table">
                  <caption className="sr-only">Departures</caption>
                  <thead>
                    <tr>
                      <th scope="col">Dates</th>
                      <th scope="col">Availability</th>
                      <th scope="col">Price note</th>
                      <th scope="col">
                        <span className="sr-only">Choose</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {t.departures.map((d) => (
                      <tr key={d.id} aria-current={d.id === chosen ? 'true' : undefined}>
                        <th scope="row">
                          {day(d.startDate)} – {day(d.endDate)}
                        </th>
                        <td>
                          {d.availability === 'available' ? (
                            <span className={few(d.seatsLeft) ? 'few' : undefined}>
                              {few(d.seatsLeft) ? 'Only ' : ''}
                              {d.seatsLeft} seat{d.seatsLeft === 1 ? '' : 's'} left
                            </span>
                          ) : d.availability === 'sold_out' ? (
                            'Sold out: join the waitlist'
                          ) : (
                            'Closed for booking'
                          )}
                          {d.allotment === 'on_request' ? ' · on request' : ''}
                        </td>
                        <td>{d.supplement > 0 ? `+${rupees(d.supplement)} per person` : d.supplement < 0 ? `${rupees(-d.supplement)} off per person` : 'Standard price'}</td>
                        <td>
                          {d.availability !== 'closed' && (
                            <Link href={`?departure=${d.id}#book`} scroll={false} aria-label={`Choose ${day(d.startDate)}`}>
                              Choose
                            </Link>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <h3>Prices per person</h3>
            <table className="prices">
              <tbody>
                {prices
                  .filter(([, p]) => p !== null)
                  .map(([label, p]) => (
                    <tr key={label}>
                      <th scope="row">{label}</th>
                      <td className="num">{p === 0 ? 'Free' : rupees(p!)}</td>
                    </tr>
                  ))}
                {v.addons.map((a) => (
                  <tr key={a.code}>
                    <th scope="row">{a.name} (optional)</th>
                    <td className="num">
                      {rupees(a.price)} {a.per === 'person' ? 'per person' : 'per booking'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="note">Your total, with every line itemised, is shown before you hold seats.</p>
          </section>
          <section aria-labelledby="policy-h" id="policy">
            <h2 id="policy-h">Cancellation</h2>
            {tiers.length > 0 && (
              <table className="tiers">
                <thead>
                  <tr>
                    <th scope="col">If you cancel</th>
                    <th scope="col" className="num">
                      You get back
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {tiers.map((c) => (
                    <tr key={c.daysBefore}>
                      <th scope="row">{c.daysBefore} or more days before departure</th>
                      <td className="num">{c.refundPercent}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {v.policyText ? <p>{v.policyText}</p> : tiers.length === 0 && <p>Ask us about cancellation terms before you book.</p>}
            <p className="note">
              The policy and price at the time you book stay with your booking. <Link href="/cancellation-refund">Cancellation and refund rules</Link>
            </p>
          </section>
          <section aria-labelledby="how-h" className="how-book">
            <h2 id="how-h">Booking is simple</h2>
            <ol>
              <li>
                <strong>Pick your date.</strong> See the full price, taxes included.
              </li>
              <li>
                <strong>Hold your seats.</strong> Free while you add who is travelling.
              </li>
              <li>
                <strong>We confirm.</strong> You hear from us by email or phone.
              </li>
              <li>
                <strong>Then you pay.</strong> Nothing is charged before that.
              </li>
            </ol>
          </section>
        </div>
        <aside className="book-panel" aria-labelledby="book-h" id="book">
          <div className="book-card">
            <h2 id="book-h">Book this journey</h2>
            <p className="from-line">
              From <strong className="price">{rupees(t.fromPrice)}</strong> per person
            </p>
            <BookingForm tour={t} initialDeparture={chosen} lowSeats={site.low_seats_alert} />
          </div>
          {(site.contact_phone || wa || site.contact_email) && (
            <div className="help-box">
              <h2>Talk to a travel specialist</h2>
              <p>Ask us anything about this journey, from rooms to the right season.</p>
              <ul>
                {site.contact_phone && (
                  <li>
                    Call <a href={tel(site.contact_phone)}>{site.contact_phone}</a>
                  </li>
                )}
                {wa && (
                  <li>
                    <a href={wa} rel="noopener">
                      Chat on WhatsApp
                    </a>
                  </li>
                )}
                {site.contact_email && (
                  <li>
                    <a href={`mailto:${site.contact_email}?subject=${encodeURIComponent(`${v.title} (${t.code})`)}`}>{site.contact_email}</a>
                  </li>
                )}
              </ul>
              {site.office_hours && <p className="note">{site.office_hours}</p>}
            </div>
          )}
        </aside>
      </div>
      <div className="book-bar">
        <span>
          From <strong className="price">{rupees(t.fromPrice)}</strong> <small>per person</small>
        </span>
        <a href="#book" className="button">
          Check dates
        </a>
      </div>
    </main>
  );
}
