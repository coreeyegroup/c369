/**
 * Tour detail (Phase 2): itinerary, inclusions, policy, departures with live availability, and the quote/hold form.
 * Photos (0.9.0) are those of the published version, in the order staff chose, each with its alt text.
 * 0.11.0 (DEC-21): names the operator who runs the trip and, by the tour's selling model (principal, agent or
 * marketplace), who sells it and who answers for what, when the Website shows operators.
 * Must never: show internal fields, or compute the price (the API quotes it).
 */
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { mediaUrl } from '@c369/contracts';
import { BookingForm } from '../../../components/BookingForm';
import { publicTour, siteSettings } from '../../../lib/session';
import { nightsText, rupees } from '../../../lib/format';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }) {
  const t = await publicTour((await params).code);
  return { title: `${t && t !== 'missing' ? t.version.title : 'Tour'} · Connect369` };
}

export default async function Tour({ params }: { params: Promise<{ code: string }> }) {
  const [t, site] = await Promise.all([publicTour((await params).code), siteSettings()]);
  if (t === 'missing') notFound();
  if (t === null)
    return (
      <main>
        <p className="error" role="alert">
          This tour could not be loaded. Please try again in a minute.
        </p>
      </main>
    );
  const v = t.version;
  const prices: [string, number | null][] = [
    ['Adult, single room', v.priceSingle],
    ['Adult, double room', v.priceDouble],
    ['Adult, triple room', v.priceTriple],
    [`Child with bed (${v.infantMaxAge + 1}–${v.childMaxAge} yrs)`, v.priceChildBed],
    [`Child without bed (${v.infantMaxAge + 1}–${v.childMaxAge} yrs)`, v.priceChildNoBed],
    [`Infant (under ${v.infantMaxAge + 1})`, v.priceInfant],
  ];
  return (
    <main className="wide">
      <p>
        <Link href="/tours">← All tours</Link>
      </p>
      <h1>{v.title}</h1>
      <p>
        {v.destination} · {nightsText(v.nights)} · {v.category === 'domestic' ? 'Domestic' : 'International'}
      </p>
      {t.operator && (
        <p className="operator-line">
          {t.sellingModel === 'marketplace' ? (
            <>
              Sold and run by <strong>{t.operator}</strong> through {site.brand_name}. We take your payment and handle support and complaints.
            </>
          ) : t.sellingModel === 'agent' ? (
            <>
              Operated by <strong>{t.operator}</strong>. We sell this tour on their behalf, take your payment and are your contact for the whole trip.
            </>
          ) : (
            <>
              A {site.brand_name} package, operated by <strong>{t.operator}</strong>. We answer for the whole trip.
            </>
          )}{' '}
          <Link href="/how-it-works">How this works</Link>
        </p>
      )}
      {v.summary && <p className="lead">{v.summary}</p>}
      {v.images.length > 0 && (
        <ul className={`gallery n${Math.min(v.images.length, 5)}`} aria-label="Photos">
          {v.images.map((im, i) => (
            <li key={im.id}>
              <a href={mediaUrl(im.id)} target="_blank" rel="noopener">
                {/* eslint-disable-next-line @next/next/no-img-element -- served by the API with its own caching */}
                <img src={mediaUrl(im.id)} alt={im.alt} loading={i === 0 ? 'eager' : 'lazy'} decoding="async" />
              </a>
            </li>
          ))}
        </ul>
      )}
      <div className="split">
        <div>
          {v.itinerary.length > 0 && (
            <section aria-labelledby="itin">
              <h2 id="itin">Itinerary</h2>
              <ol className="itinerary">
                {v.itinerary.map((d) => (
                  <li key={d.day}>
                    <strong>
                      Day {d.day}: {d.title}
                    </strong>
                    {d.details && <p>{d.details}</p>}
                  </li>
                ))}
              </ol>
            </section>
          )}
          {(v.inclusions.length > 0 || v.exclusions.length > 0) && (
            <section aria-labelledby="incl">
              <h2 id="incl">What is included</h2>
              <ul>
                {v.inclusions.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
              {v.exclusions.length > 0 && (
                <>
                  <h3>Not included</h3>
                  <ul>
                    {v.exclusions.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          )}
          <section aria-labelledby="prices">
            <h2 id="prices">Prices per person</h2>
            <table>
              <tbody>
                {prices
                  .filter(([, p]) => p !== null)
                  .map(([label, p]) => (
                    <tr key={label}>
                      <th scope="row">{label}</th>
                      <td>{p === 0 ? 'Free' : rupees(p!)}</td>
                    </tr>
                  ))}
                {v.addons.map((a) => (
                  <tr key={a.code}>
                    <th scope="row">{a.name} (optional)</th>
                    <td>
                      {rupees(a.price)} {a.per === 'person' ? 'per person' : 'per booking'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <section aria-labelledby="policy">
            <h2 id="policy">Cancellation policy</h2>
            {v.cancellation.length > 0 ? (
              <ul>
                {v.cancellation.map((c) => (
                  <li key={c.daysBefore}>
                    {c.daysBefore} or more days before departure: {c.refundPercent}% refund
                  </li>
                ))}
              </ul>
            ) : null}
            {v.policyText ? <p>{v.policyText}</p> : v.cancellation.length === 0 && <p>Ask the tour desk about cancellation terms before you book.</p>}
            <p className="note">The policy and price at the time you book stay with your booking.</p>
          </section>
        </div>
        <aside aria-labelledby="book">
          <h2 id="book">Book this tour</h2>
          <BookingForm tour={t} />
        </aside>
      </div>
    </main>
  );
}
