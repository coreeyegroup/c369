'use client';
/**
 * The booking page body: hold countdown and checkout form, then status, itemised price, the policy agreed at booking,
 * travellers and history. Also the guest lookup form.
 * 0.13.0 (DEC-23): a progress line (choose, your details, request sent, confirmed, payment), the booking summary beside
 * the form, checkout that checks every field before sending and lists what to fix with links to each field, the lead
 * traveller as the contact by default, a warning in the last five minutes of a hold, "what happens next" from the
 * Website settings, a way back after a hold ends or a booking is cancelled or not confirmed, save and print, and the
 * tour desk's contacts with the booking reference.
 * 0.17.0 (DEC-27): when we reply (Website: reply_promise), nationality, date of birth and a passport-validity check
 * for journeys abroad with the TCS note, an optional GSTIN for a business invoice, "Updates on your booking" in plain
 * words instead of an event log, and the review invitation once a confirmed journey has ended.
 * Must never: keep the guest token anywhere but the page address, or let checkout differ from the quoted travellers
 * (the API checks too).
 */
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { BOOKING_STATUS_WORDS, type Booking, type ReviewState } from '@c369/contracts';
import { Stars } from './Stars';
import { api, message } from './api';
import { BookingMoney } from './BookingMoney';
import { day, ist, rupees } from '../lib/format';

const KIND_LABEL = { adult: 'Adult', child_bed: 'Child with bed', child_no_bed: 'Child without bed', infant: 'Infant' } as const;
type Kind = keyof typeof KIND_LABEL;

/** The tour desk's public contacts and the steps after a request (Website settings), passed by the server page. */
export type Desk = { phone: string; whatsapp: string; email: string; hours: string; nextSteps: string[]; replyPromise?: string; tcsNote?: string; international?: boolean; reviews?: boolean };

function useCountdown(until: string | null): { text: string; seconds: number } {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!until) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [until]);
  if (!until) return { text: '', seconds: 0 };
  const left = Math.max(0, Math.floor((new Date(until).getTime() - now) / 1000));
  return { text: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, seconds: left };
}

/** Booking updates in a traveller's words (internal reasons stay with the team). */
const UPDATE_WORDS: Record<string, string> = {
  pending_confirmation: 'Your request reached us',
  confirmed: 'Your booking was confirmed',
  rejected: 'We could not confirm the booking',
  cancelled: 'The booking was cancelled',
  hold_expired: 'The hold ended and the seats were released',
};
const STEPS = ['Choose', 'Your details', 'Request sent', 'Confirmed', 'Payment'] as const;
/** How far the booking is along the steps: the index of the current step, or null when it left the normal path. */
const STEP_AT: Partial<Record<Booking['status'], number>> = { held: 1, pending_confirmation: 3, confirmed: 4 };

function Progress({ status }: { status: Booking['status'] }) {
  const at = STEP_AT[status];
  if (at === undefined) return null;
  return (
    <ol className="progress" aria-label="Booking progress">
      {STEPS.map((s, i) => (
        <li key={s} className={i < at ? 'done' : i === at ? 'current' : undefined} aria-current={i === at ? 'step' : undefined}>
          <span className="sr-only">{i < at ? 'Done: ' : i === at ? 'Now: ' : 'Next: '}</span>
          {s}
        </li>
      ))}
    </ol>
  );
}

function DeskHelp({ desk, reference }: { desk?: Desk; reference: string }) {
  if (!desk || !(desk.phone || desk.whatsapp || desk.email)) return null;
  const wa = desk.whatsapp ? `https://wa.me/${desk.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(`Hello, this is about booking ${reference}.`)}` : '';
  return (
    <div className="help-box">
      <h2>Need help with this booking?</h2>
      <p>Quote your reference {reference}.</p>
      <ul>
        {desk.phone && (
          <li>
            Call <a href={`tel:${desk.phone.replace(/[^\d+]/g, '')}`}>{desk.phone}</a>
          </li>
        )}
        {wa && (
          <li>
            <a href={wa} rel="noopener noreferrer">
              WhatsApp us
            </a>
          </li>
        )}
        {desk.email && (
          <li>
            <a href={`mailto:${desk.email}?subject=${encodeURIComponent(`Booking ${reference}`)}`}>{desk.email}</a>
          </li>
        )}
      </ul>
      {desk.hours && <p className="note">{desk.hours}</p>}
      <p className="note">
        Not happy with how we handled something? <Link href="/grievance">Raise a complaint</Link>
      </p>
    </div>
  );
}

export function BookingView({ reference, token, initial, readOnly = false, desk, email }: { reference: string; token?: string; initial?: Booking; readOnly?: boolean; desk?: Desk; email?: string }) {
  const [b, setB] = useState<Booking | null>(initial ?? null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(!initial);
  const [confirming, setConfirming] = useState(false);
  const [copied, setCopied] = useState(false);
  const qs = token ? `?t=${encodeURIComponent(token)}` : '';

  const load = useCallback(async () => {
    // A guest who found the booking with reference and email reloads the same way (0.23.0, after a payment).
    const r = email && !token ? await api('POST', '/api/bookings/lookup', { reference, email }) : await api('GET', `/api/bookings/${encodeURIComponent(reference)}${qs}`);
    setLoading(false);
    if (r.ok) setB(r.data);
    else setError(r.status === 404 ? 'We could not find this booking with this link. Use the full link from your booking, sign in, or find it with your email.' : message(r));
  }, [reference, qs, email, token]);
  useEffect(() => {
    if (!initial) void load();
  }, [initial, load]);

  const countdown = useCountdown(b?.status === 'held' ? b.holdExpiresAt : null);
  useEffect(() => {
    if (b?.status === 'held' && countdown.text === '0:00') void load();
  }, [b?.status, countdown.text, load]);

  if (loading)
    return (
      <div className="skeleton" role="status" aria-live="polite">
        <span className="sr-only">Loading your booking…</span>
        <span className="bar w60" />
        <span className="bar w40" />
        <span className="bar w80" />
      </div>
    );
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

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  const ended = b.status === 'hold_expired' || b.status === 'cancelled' || b.status === 'rejected';
  const urgent = b.status === 'held' && countdown.seconds > 0 && countdown.seconds <= 300;

  return (
    <div className="booking-page">
      <Progress status={b.status} />
      <p className="label">Booking {b.reference}</p>
      <h1>
        {b.status === 'held'
          ? 'Add traveller details'
          : b.status === 'pending_confirmation'
            ? 'Request received'
            : b.status === 'confirmed'
              ? 'Your booking is confirmed'
              : `Booking ${b.reference}`}
      </h1>
      <p className={`status status-${b.status}${urgent ? ' urgent' : ''}`} role="status">
        {BOOKING_STATUS_WORDS[b.status]}
        {b.status === 'held' && countdown.text && (
          <>
            {' '}
            · <strong aria-label={`Time left ${countdown.text}`}>{countdown.text}</strong> left
          </>
        )}
      </p>
      <p className="trip-line">
        {b.tourTitle} · {day(b.startDate)} – {day(b.endDate)} · <strong>{rupees(b.total)}</strong>
      </p>
      {urgent && <p className="note warn">Less than five minutes left. If the hold ends the seats go back on sale, and you can choose again.</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="booking-grid">
        <div className="booking-main">
          {b.status === 'held' && !readOnly && <Checkout booking={b} token={token} onDone={setB} desk={desk} />}
          {ended && (
            <div className="next-box">
              <h2>{b.status === 'hold_expired' ? 'Your hold ended' : b.status === 'cancelled' ? 'This booking is cancelled' : 'We could not confirm this booking'}</h2>
              <p>
                {b.status === 'hold_expired' ? 'The seats were released. Prices and seats may have changed, so start again from the tour.' : 'You can choose another date or another tour.'}
              </p>
              <p className="actions">
                <Link className="button" href={`/tours/${b.tourCode}#dates`}>
                  {b.status === 'hold_expired' ? 'Choose again' : 'Find another date'}
                </Link>{' '}
                <Link href="/tours">See all tours</Link>
              </p>
            </div>
          )}
          {b.status === 'pending_confirmation' && desk && desk.nextSteps.length > 0 && (
            <section className="next-box" aria-labelledby="next-h">
              <h2 id="next-h">What happens next</h2>
              <ol className="next-steps">
                {desk.nextSteps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
              {desk.replyPromise && <p className="reply-promise">{desk.replyPromise}</p>}
            </section>
          )}
          {b.status === 'confirmed' && <ReviewBox reference={b.reference} token={token} email={email} enabled={!!desk?.reviews} />}
          {b.status !== 'held' && b.status !== 'hold_expired' && b.money && <BookingMoney booking={b} token={token} email={email} onChange={setB} reload={load} />}
          {token && b.status !== 'held' && (
            <div className="save-box">
              <p>
                <strong>Keep this page&apos;s link.</strong> It opens your booking without an account. You can also find it with your reference and email.
              </p>
              <p className="actions">
                <button type="button" className="secondary" onClick={copyLink}>
                  {copied ? 'Link copied' : 'Copy link'}
                </button>{' '}
                <button type="button" className="secondary" onClick={() => window.print()}>
                  Print
                </button>
              </p>
            </div>
          )}
          {b.travellers.length > 0 && (
            <section aria-labelledby="trav">
              <h2 id="trav">Travellers</h2>
              <ul className="plain">
                {b.travellers.map((t, i) => (
                  <li key={i}>
                    {t.fullName} · {KIND_LABEL[t.kind as Kind]}
                    {t.age !== null ? ` · ${t.age} yrs` : ''}
                    {t.nationality ? ` · ${t.nationality}` : ''}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {b.events.length > 1 && (
            <details className="history-box">
              <summary>Updates on your booking</summary>
              <ol className="history">
                {b.events
                  .filter((e) => e.to !== 'held')
                  .map((e, i) => (
                    <li key={i}>
                      {ist(e.at)} IST · {UPDATE_WORDS[e.to] ?? BOOKING_STATUS_WORDS[e.to as Booking['status']] ?? e.to}
                    </li>
                  ))}
              </ol>
            </details>
          )}
          {readOnly && (b.status === 'held' || b.status === 'pending_confirmation') && (
            <p className="note">To change or cancel, open the link from your booking, sign in to the account you booked with, or contact us with your reference.</p>
          )}
          {!readOnly && (b.status === 'held' || b.status === 'pending_confirmation') && (
            <p className="actions cancel-row">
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
                <button type="button" className="link-button" onClick={() => setConfirming(true)}>
                  Cancel booking
                </button>
              )}
            </p>
          )}
        </div>
        <aside className="booking-aside">
          <div className="summary-card">
            <h2 className="sr-only">Summary</h2>
            <p className="trip">
              <Link href={`/tours/${b.tourCode}`}>{b.tourTitle}</Link>
            </p>
            <p className="when">
              {day(b.startDate)} – {day(b.endDate)}
            </p>
            <section aria-labelledby="price">
              <h3 id="price">Your price</h3>
              <table>
                <tbody>
                  {b.lines.map((l, i) => (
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
                    <td className="num">{rupees(b.total)}</td>
                  </tr>
                </tbody>
              </table>
              <p className="note">You pay once we confirm. Nothing has been charged.</p>
              {b.category === 'international' && desk?.tcsNote && <p className="note">{desk.tcsNote}</p>}
            </section>
            <section aria-labelledby="pol">
              <h3 id="pol">Your cancellation terms</h3>
              {b.policy.cancellation.length > 0 && (
                <ul className="plain">
                  {[...b.policy.cancellation]
                    .sort((x, y) => y.daysBefore - x.daysBefore)
                    .map((c) => (
                      <li key={c.daysBefore}>
                        {c.daysBefore} or more days before departure: {c.refundPercent}% refund
                      </li>
                    ))}
                </ul>
              )}
              {b.policy.policyText && <p>{b.policy.policyText}</p>}
            </section>
          </div>
          <DeskHelp desk={desk} reference={b.reference} />
        </aside>
      </div>
    </div>
  );
}

type FieldError = { id: string; text: string };

function Checkout({ booking, token, onDone, desk }: { booking: Booking; token?: string; onDone: (b: Booking) => void; desk?: Desk }) {
  const abroad = booking.category === 'international' && desk?.international !== false;
  const p = booking.party;
  const slots: Kind[] = [...Array(p.adults).fill('adult'), ...Array(p.childrenBed).fill('child_bed'), ...Array(p.childrenNoBed).fill('child_no_bed'), ...Array(p.infants).fill('infant')];
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [leadIsContact, setLeadIsContact] = useState(true);
  const [problems, setProblems] = useState<FieldError[]>([]);
  // 0.24.0 (DEC-34): an optional Member ID, shown while the programme option allows it.
  const [memberBox, setMemberBox] = useState(false);
  useEffect(() => {
    void api('GET', '/api/programme/checkout-options').then((r) => setMemberBox(r.ok && r.data?.memberCode === true));
  }, []);
  const summary = useRef<HTMLDivElement>(null);
  const bad = (id: string) => problems.find((x) => x.id === id);

  function check(f: FormData): FieldError[] {
    const out: FieldError[] = [];
    slots.forEach((kind, i) => {
      if (String(f.get(`name${i}`) ?? '').trim().length < 2) out.push({ id: `name${i}`, text: `Enter the full name of traveller ${i + 1}, as on their ID` });
      const age = String(f.get(`age${i}`) ?? '').trim();
      if (kind !== 'adult' && age === '') out.push({ id: `age${i}`, text: `Enter the age of traveller ${i + 1} (${KIND_LABEL[kind].toLowerCase()})` });
      else if (age !== '' && !(Number(age) >= 0 && Number(age) <= 120 && Number.isInteger(Number(age)))) out.push({ id: `age${i}`, text: `Enter traveller ${i + 1}'s age as a whole number` });
    });
    if (abroad) {
      slots.forEach((_k, i) => {
        if (String(f.get(`nat${i}`) ?? '').trim().length < 2) out.push({ id: `nat${i}`, text: `Enter traveller ${i + 1}'s nationality, as on the passport` });
        const dob = String(f.get(`dob${i}`) ?? '');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || dob > new Date().toISOString().slice(0, 10)) out.push({ id: `dob${i}`, text: `Enter traveller ${i + 1}'s date of birth, as on the passport` });
      });
      if (f.get('passportsValid') !== 'yes') out.push({ id: 'passportsValid', text: 'Confirm that every passport is valid for six months after your return' });
    }
    const gst = String(f.get('gstin') ?? '').trim().toUpperCase();
    if (gst && !/^[0-9]{2}[A-Z0-9]{13}$/.test(gst)) out.push({ id: 'gstin', text: 'A GSTIN has 15 letters and digits, starting with two digits' });
    if (!leadIsContact && String(f.get('contactName') ?? '').trim().length < 2) out.push({ id: 'contactName', text: 'Enter the contact name' });
    const email = String(f.get('contactEmail') ?? '').trim();
    const mobile = String(f.get('contactMobile') ?? '').trim();
    if (!email && !mobile) out.push({ id: 'contactEmail', text: 'Give an email or a mobile number so we can reach you' });
    else if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) out.push({ id: 'contactEmail', text: 'Enter the email in the form name@example.com' });
    if (mobile && mobile.replace(/\D/g, '').length < 7) out.push({ id: 'contactMobile', text: 'Enter the mobile number with at least 7 digits' });
    return out;
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const found = check(f);
    setProblems(found);
    if (found.length) {
      requestAnimationFrame(() => summary.current?.focus());
      return;
    }
    const travellers = slots.map((kind, i) => {
      const age = String(f.get(`age${i}`) ?? '').trim();
      return {
        fullName: String(f.get(`name${i}`) ?? ''),
        kind,
        age: age === '' ? null : Number(age),
        nationality: abroad ? String(f.get(`nat${i}`) ?? '').trim() : null,
        dateOfBirth: abroad ? String(f.get(`dob${i}`) ?? '') || null : null,
      };
    });
    setBusy(true);
    setError('');
    const r = await api('POST', `/api/bookings/${booking.reference}/checkout`, {
      token,
      contactName: leadIsContact ? travellers[0]?.fullName : f.get('contactName'),
      contactEmail: f.get('contactEmail'),
      contactMobile: f.get('contactMobile'),
      travellers,
      passportsValid: abroad ? f.get('passportsValid') === 'yes' : false,
      gstin: String(f.get('gstin') ?? '').trim().toUpperCase(),
      memberCode: String(f.get('memberCode') ?? '').trim(),
    });
    setBusy(false);
    if (r.ok) {
      onDone(r.data);
      window.scrollTo({ top: 0 });
    } else setError(message(r));
  }

  const field = (id: string) => ({ id, name: id, 'aria-invalid': bad(id) ? true : undefined, 'aria-describedby': bad(id) ? `${id}-err` : undefined });
  const err = (id: string) =>
    bad(id) && (
      <span className="field-error" id={`${id}-err`}>
        {bad(id)!.text}
      </span>
    );

  return (
    <form className="form checkout" onSubmit={submit} aria-labelledby="co" noValidate>
      <h2 id="co">Traveller and contact details</h2>
      {problems.length > 0 && (
        <div className="error-summary" role="alert" tabIndex={-1} ref={summary}>
          <h3>
            Please fix {problems.length === 1 ? 'this' : `these ${problems.length} things`} before sending
          </h3>
          <ul>
            {problems.map((x) => (
              <li key={x.id + x.text}>
                <a href={`#${x.id}`}>{x.text}</a>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="note">{abroad ? 'Names exactly as on each passport.' : 'Names exactly as on the photo ID each traveller will carry.'}</p>
      {slots.map((kind, i) => (
        <fieldset key={i} className="traveller">
          <legend>
            Traveller {i + 1}: {KIND_LABEL[kind]}
            {i === 0 ? ' (lead traveller)' : ''}
          </legend>
          <label htmlFor={`name${i}`}>
            Full name (as on ID)
            {err(`name${i}`)}
            <input {...field(`name${i}`)} required minLength={2} maxLength={120} autoComplete={i === 0 ? 'name' : 'off'} />
          </label>
          <label htmlFor={`age${i}`}>
            Age {kind === 'adult' ? '(optional)' : ''}
            {err(`age${i}`)}
            <input {...field(`age${i}`)} type="number" inputMode="numeric" min={0} max={120} required={kind !== 'adult'} className="age" />
          </label>
          {abroad && (
            <div className="row2">
              <label htmlFor={`nat${i}`}>
                Nationality
                {err(`nat${i}`)}
                <input {...field(`nat${i}`)} required maxLength={60} defaultValue="Indian" autoComplete={i === 0 ? 'country-name' : 'off'} />
              </label>
              <label htmlFor={`dob${i}`}>
                Date of birth
                {err(`dob${i}`)}
                <input {...field(`dob${i}`)} type="date" required max={new Date().toISOString().slice(0, 10)} autoComplete={i === 0 ? 'bday' : 'off'} />
              </label>
            </div>
          )}
        </fieldset>
      ))}
      {abroad && (
        <fieldset className="passports">
          <legend>Passports</legend>
          <label className="check" htmlFor="passportsValid">
            <input {...field('passportsValid')} type="checkbox" value="yes" />
            Every traveller has a passport valid for at least six months after the return date.
          </label>
          {err('passportsValid')}
          <p className="note">We ask for passport numbers securely after we confirm, only for the hotels, airlines and visas that need them.</p>
          {desk?.tcsNote && <p className="note">{desk.tcsNote}</p>}
        </fieldset>
      )}
      <fieldset className="contact">
        <legend>How should we reach you?</legend>
        <label className="check">
          <input type="checkbox" checked={leadIsContact} onChange={(e) => setLeadIsContact(e.target.checked)} />
          The lead traveller is the contact
        </label>
        {!leadIsContact && (
          <label htmlFor="contactName">
            Contact name
            {err('contactName')}
            <input {...field('contactName')} required minLength={2} autoComplete="name" />
          </label>
        )}
        <label htmlFor="contactEmail">
          Email
          {err('contactEmail')}
          <input {...field('contactEmail')} type="email" autoComplete="email" />
          <small>Give an email or a mobile number (or both). With an email you can find this booking later.</small>
        </label>
        <label htmlFor="contactMobile">
          Mobile
          {err('contactMobile')}
          <input {...field('contactMobile')} type="tel" autoComplete="tel" />
        </label>
      </fieldset>
      <details className="gst-box">
        <summary>Need a GST invoice for a business?</summary>
        <label htmlFor="gstin">
          GSTIN (optional)
          {err('gstin')}
          <input {...field('gstin')} maxLength={15} autoCapitalize="characters" placeholder="29ABCDE1234F1Z5" />
        </label>
      </details>
      {memberBox && (
        <details className="gst-box">
          <summary>Did a Connect369 Member recommend this trip?</summary>
          <label htmlFor="memberCode">
            Their Member ID (optional)
            <input id="memberCode" name="memberCode" maxLength={20} autoCapitalize="characters" placeholder="M000123" />
            <small>It does not change your price or anything about your booking.</small>
          </label>
        </details>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="primary" disabled={busy}>
        {busy ? 'Sending…' : 'Send booking request'}
      </button>
      <p className="note">Nothing is charged now. We check your rooms and seats with your hosts and confirm. {desk?.replyPromise ?? ''}</p>
    </form>
  );
}

export function BookingLookup({ desk }: { desk?: Desk }) {
  const [b, setB] = useState<Booking | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setEmail(String(f.get('email') ?? ''));
    setBusy(true);
    setError('');
    const r = await api('POST', '/api/bookings/lookup', { reference: f.get('reference'), email: f.get('email') });
    setBusy(false);
    if (r.ok) setB(r.data);
    else setError(message(r));
  }
  if (b) return <BookingView reference={b.reference} initial={b} readOnly desk={desk} email={email} />;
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
      <button type="submit" disabled={busy}>
        {busy ? 'Finding…' : 'Find booking'}
      </button>
    </form>
  );
}

/** The review invitation on a confirmed booking (0.17.0, DEC-27): open once the journey has ended. */
function ReviewBox({ reference, token, email, enabled }: { reference: string; token?: string; email?: string; enabled: boolean }) {
  const [state, setState] = useState<ReviewState | null>(null);
  const [rating, setRating] = useState(5);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!enabled) return;
    const q = token ? `?t=${encodeURIComponent(token)}` : email ? `?email=${encodeURIComponent(email)}` : '';
    void api('GET', `/api/bookings/${encodeURIComponent(reference)}/review${q}`).then((r) => r.ok && setState(r.data));
  }, [enabled, reference, token, email]);
  if (!enabled || !state) return null;
  if (state.review)
    return (
      <section className="next-box review-box" aria-labelledby="rev-h">
        <h2 id="rev-h">Thank you for your review</h2>
        <p>
          <Stars value={state.review.rating} /> <strong>{state.review.title}</strong>
        </p>
        <p className="note">{state.review.status === 'published' ? 'It is on the tour page now.' : 'We read every review before it goes on the tour page.'}</p>
      </section>
    );
  if (!state.canReview) return null;
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    const r = await api('POST', `/api/bookings/${encodeURIComponent(reference)}/review`, { token, email: token ? undefined : email, rating, title: f.get('title'), body: f.get('body'), displayName: f.get('displayName') });
    setBusy(false);
    if (r.ok) setState(r.data);
    else setError(message(r));
  }
  return (
    <section className="next-box review-box" aria-labelledby="rev-h">
      <h2 id="rev-h">How was your journey?</h2>
      <p>Your review helps other travellers choose. Only travellers who booked and travelled with us can write one.</p>
      <form className="form" onSubmit={send}>
        <fieldset className="rating-pick">
          <legend>Your rating</legend>
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="check">
              <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} /> {n} {n === 1 ? 'star' : 'stars'}
            </label>
          ))}
        </fieldset>
        <label>
          A short title
          <input name="title" required minLength={3} maxLength={120} />
        </label>
        <label>
          Your review
          <textarea name="body" required minLength={20} maxLength={3000} rows={4} />
        </label>
        <label>
          Show my name as
          <input name="displayName" required minLength={2} maxLength={80} placeholder="Asha R., Bengaluru" />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="primary" disabled={busy}>
          {busy ? 'Sending…' : 'Send my review'}
        </button>
      </form>
    </section>
  );
}
