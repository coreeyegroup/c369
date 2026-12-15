'use client';
/**
 * Departure and traveller selection → itemised quote (priced by the API) → seat and room hold → checkout page.
 * When a departure is sold out (or the last seats go while booking) it offers the waitlist.
 * Keyboard and screen-reader friendly: native radios, number inputs and checkboxes with labels; results announced.
 * 0.13.0 (DEC-23): numbered steps, minus and plus buttons beside each count, a live check that the rooms fit the adults
 * exactly (the API's own rule) before asking for a price, "Only N seats left" from the Website's low-seat alert, the
 * date chosen in the tour's dates table (the address follows the radio, so every "Choose" applies and clears an old
 * quote), and plain words on what holding seats means.
 * 0.17.0 (DEC-27): the price updates by itself as the traveller changes the date, travellers, rooms or extras (the
 * API still prices every line), rooms are chosen for them and folded into one line they can open to change, and a
 * date shows "Available" or "Only N left" instead of a seat count.
 * Must never: compute a price itself, or require an account or any programme to book.
 */
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { Quote, TourPublic } from '@c369/contracts';
import { api, message } from './api';
import { day, ist, rupees } from '../lib/format';

function suggestRooms(adults: number, v: TourPublic['version']) {
  const r = { single: 0, double: 0, triple: 0 };
  if (v.priceDouble !== null) {
    r.double = Math.floor(adults / 2);
    if (adults % 2) {
      if (v.priceSingle !== null) r.single = 1;
      else if (v.priceTriple !== null && r.double > 0) ((r.double -= 1), (r.triple = 1));
      else r.single = 1;
    }
  } else if (v.priceTriple !== null && adults % 3 === 0) r.triple = adults / 3;
  else r.single = adults;
  return r;
}

export function BookingForm({ tour, initialDeparture, lowSeats = 0 }: { tour: TourPublic; initialDeparture?: string; lowSeats?: number }) {
  const v = tour.version;
  const router = useRouter();
  const first = tour.departures.find((d) => d.availability === 'available') ?? tour.departures[0];
  const [departureId, setDeparture] = useState(initialDeparture ?? first?.id ?? '');
  const [adults, setAdults] = useState(2);
  const [childrenBed, setChildrenBed] = useState(0);
  const [childrenNoBed, setChildrenNoBed] = useState(0);
  const [infants, setInfants] = useState(0);
  const [rooms, setRooms] = useState(() => suggestRooms(2, v));
  const [addons, setAddons] = useState<string[]>([]);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [waitlist, setWaitlist] = useState<'offer' | 'done' | null>(null);
  // A "Choose" link in the dates table changes the address; follow it without losing the counts. Only a choice that
  // differs from the date shown applies, so the address catching up with the radio never clears a fresh quote.
  const current = useRef(departureId);
  current.current = departureId;
  useEffect(() => {
    if (initialDeparture && initialDeparture !== current.current) {
      setDeparture(initialDeparture);
      setQuote(null);
      setWaitlist(null);
    }
  }, [initialDeparture]);
  // Keep the address in step with the radio, so a later "Choose" in the dates table is always a change and applies.
  function pickDeparture(id: string) {
    setDeparture(id);
    setQuote(null);
    setError('');
    setWaitlist(null);
    router.replace(`?departure=${encodeURIComponent(id)}#book`, { scroll: false });
  }
  const dep = useMemo(() => tour.departures.find((d) => d.id === departureId), [tour, departureId]);

  const change =
    <T,>(set: (x: T) => void) =>
    (x: T) => {
      set(x);
      setQuote(null);
      setError('');
    };
  const num = (s: string) => Math.max(0, Math.min(100, Math.floor(Number(s) || 0)));

  const fitsNow = v.nights === 0 || rooms.single + rooms.double * 2 + rooms.triple * 3 === adults;
  const soldOutNow = dep?.availability === 'sold_out';
  const key = JSON.stringify([departureId, adults, childrenBed, childrenNoBed, infants, rooms, addons]);
  const asked = useRef('');
  useEffect(() => {
    if (!departureId || !fitsNow || soldOutNow || quote) return;
    const id = setTimeout(async () => {
      asked.current = key;
      setBusy(true);
      setError('');
      const r = await api('POST', '/api/quotes', { departureId, adults, childrenBed, childrenNoBed, infants, rooms, addons });
      if (asked.current !== key) return; // a newer change is being priced
      setBusy(false);
      if (r.ok) setQuote(r.data);
      else setError(message(r));
    }, 350);
    // Any change of selection (or leaving the page) voids a price still on its way, so an old price never shows
    // against new choices.
    return () => {
      clearTimeout(id);
      asked.current = '';
      setBusy(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key covers every input
  }, [key, fitsNow, soldOutNow, quote]);

  function getQuote(e: FormEvent) {
    e.preventDefault();
  }

  async function hold() {
    if (!quote) return;
    setBusy(true);
    setError('');
    const r = await api('POST', '/api/holds', { quoteId: quote.id });
    if (r.ok) {
      const t = r.data.guestToken as string | null;
      router.push(`/booking/${r.data.booking.reference}${t ? `?t=${encodeURIComponent(t)}` : ''}`, { scroll: false });
      window.scrollTo({ top: 0 });
      return;
    }
    setBusy(false);
    setError(message(r));
    if (r.data?.code === 'sold_out') {
      setQuote(null);
      if (r.data.waitlist) setWaitlist('offer');
      router.refresh();
    }
  }

  async function joinWaitlist(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    const r = await api('POST', '/api/waitlist', {
      departureId,
      seats: adults + childrenBed + childrenNoBed,
      contactName: f.get('name'),
      contactEmail: f.get('email'),
      contactMobile: f.get('mobile'),
    });
    setBusy(false);
    if (r.ok) setWaitlist('done');
    else setError(message(r));
  }

  if (tour.departures.length === 0) return <p className="empty">No departures are open for booking yet. Please check back soon.</p>;
  const soldOut = dep?.availability === 'sold_out';
  const counter = (label: string, value: number, set: (n: number) => void, min = 0, hint?: string) => (
    <div className="counter">
      <label htmlFor={`n-${label}`}>
        {label}
        {hint && <small>{hint}</small>}
      </label>
      <span className="stepper">
        <button type="button" className="step" onClick={() => set(Math.max(min, value - 1))} disabled={value <= min} aria-label={`One fewer: ${label}`}>
          −
        </button>
        <input id={`n-${label}`} type="number" inputMode="numeric" min={min} max={20} value={value} onChange={(e) => set(Math.max(min, num(e.target.value)))} />
        <button type="button" className="step" onClick={() => set(Math.min(20, value + 1))} disabled={value >= 20} aria-label={`One more: ${label}`}>
          +
        </button>
      </span>
    </div>
  );
  const fits = v.nights === 0 || rooms.single + rooms.double * 2 + rooms.triple * 3 === adults;
  const sleeps = rooms.single + rooms.double * 2 + rooms.triple * 3;
  const roomWords = [
    rooms.single && `${rooms.single} single`,
    rooms.double && `${rooms.double} double`,
    rooms.triple && `${rooms.triple} triple`,
  ]
    .filter(Boolean)
    .join(', ')
    .concat(rooms.single + rooms.double + rooms.triple === 1 ? ' room' : rooms.single + rooms.double + rooms.triple > 1 ? ' rooms' : '');

  return (
    <div className="booking-form">
      <form onSubmit={getQuote} className="form">
        <fieldset className="departures">
          <legend>
            <span className="step-no">1</span> Choose a date
          </legend>
          {tour.departures.map((d) => (
            <label key={d.id} className="check">
              <input
                type="radio"
                name="departure"
                value={d.id}
                checked={departureId === d.id}
                disabled={d.availability === 'closed'}
                onChange={() => pickDeparture(d.id)}
              />
              <span>
                {day(d.startDate)} – {day(d.endDate)}
                <small>
                  {d.availability === 'available'
                    ? lowSeats > 0 && d.seatsLeft <= lowSeats
                      ? `Only ${d.seatsLeft} left`
                      : 'Available'
                    : d.availability === 'sold_out'
                      ? 'Sold out: waitlist open'
                      : 'Closed for booking'}
                  {d.supplement > 0 ? ` · +${rupees(d.supplement)} per person` : d.supplement < 0 ? ` · ${rupees(-d.supplement)} off per person` : ''}
                  {d.allotment === 'on_request' ? ' · on request' : ''}
                </small>
              </span>
            </label>
          ))}
        </fieldset>
        <fieldset className="counts">
          <legend>
            <span className="step-no">2</span> Who is travelling
          </legend>
          {counter('Adults', adults, (n) => (change(setAdults)(n), setRooms(suggestRooms(n, v))), 1)}
          {v.priceChildBed !== null && counter('Children with bed', childrenBed, change(setChildrenBed), 0, `${v.infantMaxAge + 1}–${v.childMaxAge} yrs`)}
          {v.priceChildNoBed !== null && counter('Children without bed', childrenNoBed, change(setChildrenNoBed), 0, `${v.infantMaxAge + 1}–${v.childMaxAge} yrs`)}
          {v.priceInfant !== null && counter('Infants', infants, change(setInfants), 0, `under ${v.infantMaxAge + 1}`)}
        </fieldset>
        {v.nights > 0 && (
          <details className="rooms-box" open={!fits || undefined}>
            <summary>
              <span className="step-no">3</span> Rooms: <strong>{roomWords || 'choose rooms'}</strong> <span className="change">Change</span>
            </summary>
            <fieldset className="counts">
              <legend className="sr-only">Rooms for adults</legend>
              {v.priceSingle !== null && counter('Single', rooms.single, (n) => change(setRooms)({ ...rooms, single: n }))}
              {v.priceDouble !== null && counter('Double', rooms.double, (n) => change(setRooms)({ ...rooms, double: n }))}
              {v.priceTriple !== null && counter('Triple', rooms.triple, (n) => change(setRooms)({ ...rooms, triple: n }))}
              <p className={`full room-check${fits ? '' : ' warn'}`} role={fits ? undefined : 'alert'}>
                {fits
                  ? `These rooms sleep all ${adults} ${adults === 1 ? 'adult' : 'adults'}. Children share the adults' rooms.`
                  : `These rooms sleep ${sleeps} of ${adults} adults. Change the rooms so everyone has a bed.`}
              </p>
            </fieldset>
          </details>
        )}
        {v.addons.length > 0 && (
          <fieldset>
            <legend>
              <span className="step-no">{v.nights > 0 ? 4 : 3}</span> Optional extras
            </legend>
            {v.addons.map((a) => (
              <label key={a.code} className="check">
                <input type="checkbox" checked={addons.includes(a.code)} onChange={(e) => change(setAddons)(e.target.checked ? [...addons, a.code] : addons.filter((x) => x !== a.code))} />
                {a.name} · {rupees(a.price)} {a.per === 'person' ? 'per person' : 'per booking'}
              </label>
            ))}
          </fieldset>
        )}
        {!soldOut && !quote && (
          <p className="pricing" aria-live="polite">
            {!fits ? 'Choose rooms that fit everyone to see your price.' : busy ? 'Working out your price…' : error ? '' : 'Your price appears here.'}
          </p>
        )}
      </form>
      <div aria-live="polite">
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {quote && (
          <section className="quote" aria-label="Your price">
            <h3>Your price</h3>
            <table>
              <tbody>
                {quote.lines.map((l, i) => (
                  <tr key={i}>
                    <th scope="row">
                      {l.label}
                      <small>
                        {l.quantity} × {rupees(l.unit)}
                      </small>
                    </th>
                    <td className="num">{rupees(l.amount)}</td>
                  </tr>
                ))}
                <tr className="total">
                  <th scope="row">Total</th>
                  <td className="num">{rupees(quote.total)}</td>
                </tr>
              </tbody>
            </table>
            <button type="button" className="primary" onClick={hold} disabled={busy}>
              {busy ? 'Holding your seats…' : `Hold ${quote.seats} seat${quote.seats === 1 ? '' : 's'} and continue`}
            </button>
            <ul className="reassure">
              <li>Holding is free. No payment is taken now.</li>
              <li>Next you add who is travelling; then we confirm.</li>
              <li>This price is valid until {ist(quote.expiresAt)} IST.</li>
            </ul>
          </section>
        )}
        {(soldOut || waitlist) && (
          <section className="waitlist" aria-label="Waitlist">
            {waitlist === 'done' ? (
              <p role="status">You are on the waitlist. We will contact you if seats open up.</p>
            ) : (
              <form className="form" onSubmit={joinWaitlist}>
                <p>This departure is sold out. Join the waitlist and we will contact you if seats open up.</p>
                <label>
                  Your name
                  <input name="name" required minLength={2} autoComplete="name" />
                </label>
                <label>
                  Email
                  <input name="email" type="email" autoComplete="email" />
                </label>
                <label>
                  Mobile
                  <input name="mobile" type="tel" autoComplete="tel" />
                </label>
                <button type="submit" disabled={busy}>
                  Join the waitlist
                </button>
              </form>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
