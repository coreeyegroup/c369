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
 * 0.17.0 (DEC-27, audit fixes): trip facts (start and end, group size, guide, meals, fitness, season), where you
 * stay, travel documents and the TCS note for journeys abroad, questions about this tour, published reviews, ask
 * about this journey (always, even before contact numbers are set), share and shortlist, print or save trip notes,
 * plain availability ("Available", "Only N left"), cancellation as day ranges, and search and sharing data
 * (title with length and price, Open Graph photo, canonical address, TouristTrip, breadcrumb and FAQ structured data).
 * 0.18.0 (DEC-28): a photo gallery header (one large and four small, a swipe row on phones, a full-screen viewer);
 * a tour without photos shows its destination's photo from the site library, else a typographic tile.
 * Must never: show internal fields, or compute the price (the API quotes it; supplements are shown as given).
 */
import Link from 'next/link';
import { Gallery } from '../../../components/Gallery';
import { Photo, TypeTile } from '../../../components/Photo';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { FITNESS_WORDS, mediaUrl, photoForPlace, regionOf } from '@c369/contracts';
import { BookingForm } from '../../../components/BookingForm';
import { PrintButton } from '../../../components/PrintButton';
import { ShareTools } from '../../../components/ShareTools';
import { Stars } from '../../../components/Stars';
import { TripEnquiry } from '../../../components/TripEnquiry';
import { publicTour, publishedReviews, siteSettings, myShare } from '../../../lib/session';
import { day, nightsText, rupees } from '../../../lib/format';
import { publicUrl, slugOf, tel } from '../../../lib/site';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const [t, site] = await Promise.all([publicTour((await params).code), siteSettings()]);
  if (!t || t === 'missing') return { title: `Journey · ${site.brand_name}` };
  const v = t.version;
  const title = `${v.title}, ${nightsText(v.nights).toLowerCase()} from ${rupees(t.fromPrice)}`;
  const description = v.summary || `${v.destination}: ${nightsText(v.nights)}, from ${rupees(t.fromPrice)} per person.`;
  const url = `${publicUrl()}/tours/${t.code}`;
  const image = v.images[0] ? `${publicUrl()}${mediaUrl(v.images[0].id)}` : undefined;
  return {
    title: `${title} · ${site.brand_name}`,
    description,
    alternates: { canonical: url },
    openGraph: { type: 'website', url, title: v.title, description, siteName: site.brand_name, images: image ? [{ url: image, alt: v.images[0].alt }] : undefined },
    twitter: { card: image ? 'summary_large_image' : 'summary', title: v.title, description, images: image ? [image] : undefined },
  };
}

/** Cancellation tiers as day ranges: "30 days or more", "15 to 29 days", "Less than 15 days". */
function tierLabel(tiers: { daysBefore: number }[], i: number): string {
  const d = tiers[i].daysBefore;
  const prev = i > 0 ? tiers[i - 1].daysBefore : null;
  if (prev === null) return d === 0 ? 'Any time before departure' : `${d} days or more before departure`;
  if (d === 0) return `Less than ${prev} days before departure`;
  return prev - 1 === d ? `${d} days before departure` : `${d} to ${prev - 1} days before departure`;
}

export default async function Tour({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ departure?: string | string[] }> }) {
  const code = (await params).code;
  const [t, site, reviews, share] = await Promise.all([publicTour(code), siteSettings(), publishedReviews(code, 6), myShare()]);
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
  const dt = v.details;
  const abroad = v.category === 'international';
  const region = regionOf(v.destination, v.category);
  const anySupplement = t.departures.some((d) => d.supplement !== 0);
  const facts: [string, string][] = (
    [
      ['Starts', dt.startPoint],
      ['Ends', dt.endPoint],
      ['Group size', dt.groupSize],
      ['Your guide', dt.guide],
      ['Meals', dt.meals],
      ['Fitness', FITNESS_WORDS[dt.fitness]],
      ['Best time to go', dt.bestSeason],
    ] as [string, string][]
  ).filter(([, x]) => !!x);
  const documents = dt.documents || (abroad ? 'You need a passport valid for at least six months after your return date, and a visa where the country asks for one. We tell you what applies to your passport when we confirm your booking, and help with the visa where we can. Travel insurance is strongly advised.' : '');
  const base = publicUrl();
  const ld = [
    {
      '@context': 'https://schema.org',
      '@type': 'TouristTrip',
      name: v.title,
      description: v.summary || undefined,
      url: `${base}/tours/${t.code}`,
      image: v.images.map((im) => `${base}${mediaUrl(im.id)}`),
      touristType: v.styles.length ? v.styles : undefined,
      itinerary: v.itinerary.length ? { '@type': 'ItemList', itemListElement: v.itinerary.map((d, i) => ({ '@type': 'ListItem', position: i + 1, name: d.title, description: d.details || undefined })) } : undefined,
      provider: { '@type': 'TravelAgency', name: site.brand_name, url: base },
      offers: t.departures
        .filter((d) => d.availability !== 'closed')
        .map((d) => ({
          '@type': 'Offer',
          price: (t.fromPrice + Math.max(0, d.supplement)) / 100,
          priceCurrency: 'INR',
          availability: d.availability === 'available' ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut',
          validFrom: undefined,
          availabilityStarts: d.startDate,
          availabilityEnds: d.endDate,
          url: `${base}/tours/${t.code}?departure=${d.id}`,
        })),
      aggregateRating: reviews.count > 0 && reviews.average ? { '@type': 'AggregateRating', ratingValue: reviews.average, reviewCount: reviews.count } : undefined,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${base}/` },
        ...(region ? [{ '@type': 'ListItem', position: 2, name: region, item: `${base}/destinations/${slugOf(region)}` }] : []),
        { '@type': 'ListItem', position: region ? 3 : 2, name: v.title, item: `${base}/tours/${t.code}` },
      ],
    },
    ...(dt.faqs.length
      ? [{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: dt.faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }]
      : []),
  ];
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
    (facts.length > 0 || dt.stays.length > 0) && ['glance', 'At a glance'],
    (v.inclusions.length > 0 || v.exclusions.length > 0) && ['incl', 'What is included'],
    ['dates', 'Dates and prices'],
    ['policy', 'Cancellation'],
    reviews.count > 0 && ['reviews', 'Reviews'],
    ['book', 'Book'],
  ].filter((x): x is [string, string] => !!x);
  const few = (n: number) => site.low_seats_alert > 0 && n <= site.low_seats_alert;
  const placePhoto = photoForPlace(site.site_photos, v.destination);
  return (
    <main className="wide tour-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, '\\u003c') }} />
      <nav aria-label="Breadcrumb" className="crumbs">
        <Link href="/">Home</Link> <span aria-hidden="true">/</span>{' '}
        {region ? <Link href={`/destinations/${slugOf(region)}`}>{region}</Link> : <Link href={`/tours?category=${v.category}`}>{abroad ? 'International' : 'India'}</Link>}{' '}
        <span aria-hidden="true">/</span> <span aria-current="page">{v.title}</span>
      </nav>
      {v.images.length > 0 ? (
        <Gallery images={v.images} />
      ) : placePhoto ? (
        <div className="tour-banner">
          <Photo photo={placePhoto} priority sizes="100vw" />
        </div>
      ) : (
        <TypeTile name={v.destination} className="tour-banner" />
      )}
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
          {reviews.count > 0 && reviews.average && (
            <div>
              <dt>Travellers say</dt>
              <dd>
                <a href="#reviews" className="rating-link">
                  <Stars value={reviews.average} /> {reviews.average.toFixed(1)} · {reviews.count} review{reviews.count === 1 ? '' : 's'}
                </a>
              </dd>
            </div>
          )}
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
            <Link href="/about#the-people-on-the-ground">About our hosts</Link>
          </p>
        )}
        {abroad && site.tcs_note && <p className="note tcs-note">{site.tcs_note}</p>}
        <div className="tour-tools">
          {site.share_tools && <ShareTools code={t.code} title={v.title} price={rupees(t.fromPrice)} by={share?.code} />}
          <PrintButton />
        </div>
      </header>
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
          {(facts.length > 0 || dt.stays.length > 0) && (
            <section aria-labelledby="glance-h" id="glance">
              <h2 id="glance-h">At a glance</h2>
              {facts.length > 0 && (
                <dl className="glance">
                  {facts.map(([k, x]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{x}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {dt.stays.length > 0 && (
                <>
                  <h3>Where you stay</h3>
                  <table className="stays">
                    <thead>
                      <tr>
                        <th scope="col">Nights</th>
                        <th scope="col">Place</th>
                        <th scope="col">Stay</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dt.stays.map((x, i) => (
                        <tr key={i}>
                          <td>{x.nights}</td>
                          <th scope="row">{x.place}</th>
                          <td>{x.hotel || 'Confirmed with your booking'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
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
                New dates are coming soon. <a href="#ask">Ask us</a> about your dates.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="departures-table">
                  <caption className="sr-only">Departures</caption>
                  <thead>
                    <tr>
                      <th scope="col">Dates</th>
                      <th scope="col">Availability</th>
                      {anySupplement && <th scope="col">Price</th>}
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
                            <span className={few(d.seatsLeft) ? 'few' : 'ok'}>{few(d.seatsLeft) ? `Only ${d.seatsLeft} left` : 'Available'}</span>
                          ) : d.availability === 'sold_out' ? (
                            'Sold out: join the waitlist'
                          ) : (
                            'Closed for booking'
                          )}
                          {d.allotment === 'on_request' ? ' · on request' : ''}
                        </td>
                        {anySupplement && <td>{d.supplement > 0 ? `+${rupees(d.supplement)} per person` : d.supplement < 0 ? `${rupees(-d.supplement)} off per person` : 'Usual price'}</td>}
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
            <p className="note">Your total, with every line itemised, is shown before you hold seats.{abroad && site.tcs_note ? ' TCS is added by law when you pay for a journey abroad; see the note above.' : ''}</p>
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
                  {tiers.map((c, i) => (
                    <tr key={c.daysBefore}>
                      <th scope="row">{tierLabel(tiers, i)}</th>
                      <td className="num">{c.refundPercent === 0 ? 'No refund' : `${c.refundPercent}%`}</td>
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
          {documents && (
            <section aria-labelledby="docs-h" id="docs">
              <h2 id="docs-h">{abroad ? 'Passports, visas and insurance' : 'Before you travel'}</h2>
              {documents.split('\n').filter(Boolean).map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </section>
          )}
          {dt.faqs.length > 0 && (
            <section aria-labelledby="faq-h" id="faq">
              <h2 id="faq-h">Questions about this journey</h2>
              <div className="faq">
                {dt.faqs.map((f, i) => (
                  <details key={i}>
                    <summary>{f.q}</summary>
                    <p>{f.a}</p>
                  </details>
                ))}
              </div>
            </section>
          )}
          {reviews.count > 0 && (
            <section aria-labelledby="reviews-h" id="reviews">
              <h2 id="reviews-h">What travellers say</h2>
              {reviews.average && (
                <p className="rating-line">
                  <Stars value={reviews.average} size={20} /> <strong>{reviews.average.toFixed(1)} out of 5</strong> from {reviews.count} traveller{reviews.count === 1 ? '' : 's'} who booked
                  and travelled with us
                </p>
              )}
              <ul className="reviews">
                {reviews.items.map((r, i) => (
                  <li key={i}>
                    <Stars value={r.rating} />
                    <h3>{r.title}</h3>
                    <p>{r.body}</p>
                    <p className="note">
                      {r.displayName} · travelled {day(r.travelledOn)} · verified booking
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}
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
                <strong>We confirm.</strong> {site.reply_promise || 'You hear from us by email or phone.'}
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
          <div className="help-box">
            <h2>Talk to a travel specialist</h2>
            <p>Ask us anything about this journey, from rooms to the right season.</p>
            {(site.contact_phone || wa || site.contact_email) && (
              <ul className="reach-list">
                {site.contact_phone && (
                  <li>
                    <a className="button ghost small" href={tel(site.contact_phone)}>
                      Call {site.contact_phone}
                    </a>
                  </li>
                )}
                {wa && (
                  <li>
                    <a className="button ghost small" href={wa} rel="noopener">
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
            )}
            {site.office_hours && <p className="note">{site.office_hours}</p>}
            <details className="ask" id="ask">
              <summary>Ask about this journey</summary>
              <TripEnquiry service="journey_question" tourTitle={v.title} tourCode={t.code} replyPromise={site.reply_promise} />
            </details>
          </div>
        </aside>
      </div>
      <div className="book-bar">
        <span>
          From <strong className="price">{rupees(t.fromPrice)}</strong> <small>per person</small>
        </span>
        {(wa || site.contact_phone) && (
          <a className="button ghost bar-talk" href={wa || tel(site.contact_phone)} rel="noopener" aria-label={wa ? 'Chat with us on WhatsApp' : `Call us on ${site.contact_phone}`}>
            {wa ? 'WhatsApp' : 'Call'}
          </a>
        )}
        <a href="#book" className="button">
          Check dates
        </a>
      </div>
    </main>
  );
}
