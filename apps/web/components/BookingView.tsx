'use client';
/**
 * The booking page body: hold countdown and checkout form, then status, itemised price, the policy agreed at booking,
 * travellers and history. Also the guest lookup form.
 * Must never: keep the guest token anywhere but the page address, or let checkout differ from the quoted travellers
 * (the API checks too).
 */
import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { BOOKING_STATUS_WORDS, type Booking } from '@c369/contracts';
import { api, message } from './api';
import { day, ist, rupees } from '../lib/format';

const KIND_LABEL = { adult: 'Adult', child_bed: 'Child with bed', child_no_bed: 'Child without bed', infant: 'Infant' } as const;
type Kind = keyof typeof KIND_LABEL;

function useCountdown(until: string | null): string {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!until) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [until]);
  if (!until) return '';
  const left = Math.max(0, Math.floor((new Date(until).getTime() - now) / 1000));
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
}

export function BookingView({ reference, token, initial, readOnly = false }: { reference: string; token?: string; initial?: Booking; readOnly?: boolean }) {
  const [b, setB] = useState<Booking | null>(initial ?? null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(!initial);
  const [confirming, setConfirming] = useState(false);
  const qs = token ? `?t=${encodeURIComponent(token)}` : '';

  const load = useCallback(async () => {
    const r = await api('GET', `/api/bookings/${encodeURIComponent(reference)}${qs}`);
    setLoading(false);
    if (r.ok) setB(r.data);
    else setError(r.status === 404 ? 'We could not find this booking with this link. Use the full link from your booking, sign in, or find it with your email.' : message(r));
  }, [reference, qs]);
  useEffect(() => {
    if (!initial) void load();
  }, [initial, load]);

  const countdown = useCountdown(b?.status === 'held' ? b.holdExpiresAt : null);
  useEffect(() => {
    if (b?.status === 'held' && countdown === '0:00') void load();
  }, [b?.status, countdown, load]);

  if (loading) return <p role="status">Loading your booking…</p>;
  if (!b)
    return (
      <>
        <h1>Booking {reference}</h1>
        <p className="error" role="alert">
          {error}
        </p>
        <p>
          <Link href="/booking/lookup">Find your booking</Link> · <Link href="/sign-in">Sign in</Link>
        </p>
      </>
    );

  async function cancel() {
    setConfirming(false);
    const r = await api('POST', `/api/bookings/${b!.reference}/cancel`, token ? { token } : {});
    if (r.ok) setB(r.data);
    else setError(message(r));
  }

  return (
    <>
      <h1>Booking {b.reference}</h1>
      <p className="lead">
        <Link href={`/tours/${b.tourCode}`}>{b.tourTitle}</Link> · {day(b.startDate)} – {day(b.endDate)}
      </p>
      <p className={`status status-${b.status}`} role="status">
        {BOOKING_STATUS_WORDS[b.status]}
        {b.status === 'held' && countdown && (
          <>
            {' '}
            · <strong aria-label={`Time left ${countdown}`}>{countdown}</strong> left
          </>
        )}
      </p>
      {token && b.status !== 'held' && <p className="note">Keep this page&apos;s link: it opens your booking without an account. You can also find it with your reference and email.</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {b.status === 'held' && !readOnly && <Checkout booking={b} token={token} onDone={setB} />}
      <section aria-labelledby="price">
        <h2 id="price">Price agreed</h2>
        <table>
          <tbody>
            {b.lines.map((l, i) => (
              <tr key={i}>
                <th scope="row">{l.label}</th>
                <td>
                  {l.quantity} × {rupees(l.unit)}
                </td>
                <td className="num">{rupees(l.amount)}</td>
              </tr>
            ))}
            <tr className="total">
              <th scope="row">Total</th>
              <td />
              <td className="num">{rupees(b.total)}</td>
            </tr>
          </tbody>
        </table>
        <p className="note">Payment opens when the tour desk confirms your booking. Nothing has been charged.</p>
      </section>
      <section aria-labelledby="pol">
        <h2 id="pol">Cancellation policy agreed</h2>
        {b.policy.cancellation.length > 0 && (
          <ul>
            {b.policy.cancellation.map((c) => (
              <li key={c.daysBefore}>
                {c.daysBefore} or more days before departure: {c.refundPercent}% refund
              </li>
            ))}
          </ul>
        )}
        {b.policy.policyText && <p>{b.policy.policyText}</p>}
      </section>
      {b.travellers.length > 0 && (
        <section aria-labelledby="trav">
          <h2 id="trav">Travellers</h2>
          <ul>
            {b.travellers.map((t, i) => (
              <li key={i}>
                {t.fullName} · {KIND_LABEL[t.kind as Kind]}
                {t.age !== null ? ` · ${t.age} yrs` : ''}
              </li>
            ))}
          </ul>
        </section>
      )}
      <section aria-labelledby="hist">
        <h2 id="hist">History</h2>
        <ol className="history">
          {b.events.map((e, i) => (
            <li key={i}>
              {ist(e.at)} IST · {BOOKING_STATUS_WORDS[e.to as Booking['status']] ?? e.to}
              {e.reason ? ` · ${e.reason}` : ''}
            </li>
          ))}
        </ol>
      </section>
      {readOnly && (b.status === 'held' || b.status === 'pending_confirmation') && (
        <p className="note">To change or cancel, open the link from your booking, sign in to the account you booked with, or contact the tour desk with your reference.</p>
      )}
      {!readOnly && (b.status === 'held' || b.status === 'pending_confirmation') && (
        <p className="actions">
          {confirming ? (
            <>
              <span>Cancel this booking? The seats go back on sale. </span>
              <button type="button" onClick={cancel}>
                Yes, cancel it
              </button>{' '}
              <button type="button" className="secondary" onClick={() => setConfirming(false)}>
                Keep it
              </button>
            </>
          ) : (
            <button type="button" className="secondary" onClick={() => setConfirming(true)}>
              Cancel booking
            </button>
          )}
        </p>
      )}
    </>
  );
}

function Checkout({ booking, token, onDone }: { booking: Booking; token?: string; onDone: (b: Booking) => void }) {
  const p = booking.party;
  const slots: Kind[] = [...Array(p.adults).fill('adult'), ...Array(p.childrenBed).fill('child_bed'), ...Array(p.childrenNoBed).fill('child_no_bed'), ...Array(p.infants).fill('infant')];
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const travellers = slots.map((kind, i) => {
      const age = String(f.get(`age${i}`) ?? '').trim();
      return { fullName: String(f.get(`name${i}`) ?? ''), kind, age: age === '' ? null : Number(age) };
    });
    setBusy(true);
    setError('');
    const r = await api('POST', `/api/bookings/${booking.reference}/checkout`, {
      token,
      contactName: f.get('contactName'),
      contactEmail: f.get('contactEmail'),
      contactMobile: f.get('contactMobile'),
      travellers,
    });
    setBusy(false);
    if (r.ok) onDone(r.data);
    else setError(message(r));
  }

  return (
    <form className="form checkout" onSubmit={submit} aria-labelledby="co">
      <h2 id="co">Traveller and contact details</h2>
      {slots.map((kind, i) => (
        <fieldset key={i} className="traveller">
          <legend>
            Traveller {i + 1}: {KIND_LABEL[kind]}
          </legend>
          <label>
            Full name (as on ID)
            <input name={`name${i}`} required minLength={2} maxLength={120} autoComplete={i === 0 ? 'name' : 'off'} />
          </label>
          <label>
            Age {kind === 'adult' ? '(optional)' : ''}
            <input name={`age${i}`} type="number" inputMode="numeric" min={0} max={120} required={kind !== 'adult'} />
          </label>
        </fieldset>
      ))}
      <label>
        Contact name
        <input name="contactName" required minLength={2} autoComplete="name" />
      </label>
      <label>
        Email
        <input name="contactEmail" type="email" autoComplete="email" />
        <small>Give an email or a mobile number (or both). With an email you can find this booking later.</small>
      </label>
      <label>
        Mobile
        <input name="contactMobile" type="tel" autoComplete="tel" />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy}>
        {busy ? 'Sending…' : 'Send booking request'}
      </button>
      <p className="note">No payment is taken now. The tour desk confirms availability with the hotel or operator first.</p>
    </form>
  );
}

export function BookingLookup() {
  const [b, setB] = useState<Booking | null>(null);
  const [error, setError] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const r = await api('POST', '/api/bookings/lookup', { reference: f.get('reference'), email: f.get('email') });
    if (r.ok) setB(r.data);
    else setError(message(r));
  }
  if (b) return <BookingView reference={b.reference} initial={b} readOnly />;
  return (
    <form className="form" onSubmit={submit}>
      <label>
        Booking reference
        <input name="reference" required placeholder="C369-100001" autoCapitalize="characters" />
      </label>
      <label>
        Email
        <input name="email" type="email" required autoComplete="email" />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit">Find booking</button>
    </form>
  );
}
