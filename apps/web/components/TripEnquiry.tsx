'use client';
/**
 * Ask about a journey, or plan a custom trip (0.17.0, DEC-27). Name, email and a few lines are enough; the request
 * reaches the staff Enquiries desk with a reference, and the traveller sees when we reply (Website: reply_promise).
 * Used on every tour page ("Ask about this journey", with the tour named) and on the Contact page (custom trip).
 * Must never: send without the traveller's consent to be contacted, keep their details in the page after sending, or
 * promise a reply time the business has not set.
 */
import { useId, useState, type FormEvent } from 'react';
import { ENQUIRY_CONTACT_WAYS, ENQUIRY_CONTACT_WORDS } from '@c369/contracts';
import { api, message } from './api';

type Props = { service: 'journey_question' | 'custom_trip'; tourTitle?: string; tourCode?: string; replyPromise?: string; heading?: string };

export function TripEnquiry({ service, tourTitle, tourCode, replyPromise, heading }: Props) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reference, setReference] = useState('');
  const custom = service === 'custom_trip';

  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const s = (k: string) => String(f.get(k) ?? '').trim();
    const travellers = s('travellers');
    setBusy(true);
    setError('');
    const r = await api('POST', '/api/enquiries', {
      service,
      name: s('name'),
      email: s('email'),
      phone: s('phone'),
      contactWay: s('contactWay') || 'email',
      interest: custom ? s('budget') : `${tourTitle ?? ''}${tourCode ? ` (${tourCode})` : ''}`.slice(0, 120),
      destinations: custom ? s('destinations') : tourTitle ?? '',
      timing: s('timing'),
      travellers: travellers ? Number(travellers) : null,
      message: s('message'),
      consent: f.get('consent') === 'yes',
      website: s('website'),
    });
    setBusy(false);
    if (!r.ok) return setError(message(r));
    setReference(r.data.reference);
  }

  if (reference)
    return (
      <div className="enquiry-done" role="status">
        <p>
          <strong>Thank you. Your request is with us.</strong>
        </p>
        <p>
          Your reference is <strong>{reference}</strong>. {replyPromise || 'We will be in touch soon.'}
        </p>
      </div>
    );

  return (
    <form className="form trip-enquiry" onSubmit={send} aria-labelledby={heading ? `${id}-h` : undefined}>
      {heading && <h2 id={`${id}-h`}>{heading}</h2>}
      <div className="cf-grid">
        <label>
          <span>Your name</span>
          <input name="name" required minLength={2} maxLength={120} autoComplete="name" />
        </label>
        <label>
          <span>Email</span>
          <input name="email" type="email" required maxLength={254} autoComplete="email" />
        </label>
        <label>
          <span>Phone or WhatsApp (optional)</span>
          <input name="phone" type="tel" maxLength={30} autoComplete="tel" />
        </label>
        <label>
          <span>How should we reach you?</span>
          <select name="contactWay" defaultValue="email">
            {ENQUIRY_CONTACT_WAYS.map((w) => (
              <option key={w} value={w}>
                {ENQUIRY_CONTACT_WORDS[w]}
              </option>
            ))}
          </select>
        </label>
        {custom && (
          <>
            <label>
              <span>Where would you like to go?</span>
              <input name="destinations" maxLength={300} placeholder="Japan, the Alps, somewhere warm…" />
            </label>
            <label>
              <span>Budget per person (optional)</span>
              <input name="budget" maxLength={120} placeholder="₹1,00,000" />
            </label>
          </>
        )}
        <label>
          <span>When (optional)</span>
          <input name="timing" maxLength={120} placeholder={custom ? 'March, about 10 days' : 'Your dates'} />
        </label>
        <label>
          <span>Travellers (optional)</span>
          <input name="travellers" type="number" min={1} max={500} inputMode="numeric" />
        </label>
        <label className="full">
          <span>{custom ? 'Tell us about your trip' : 'Your question'}</span>
          <textarea name="message" required minLength={10} maxLength={3000} rows={4} />
        </label>
        <label className="hp" aria-hidden="true">
          <span>Leave this empty</span>
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
        <label className="check full">
          <input type="checkbox" name="consent" value="yes" required /> You may contact me about this request. My details are used only for it, as the{' '}
          <a href="/privacy">Privacy notice</a> explains.
        </label>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="primary" disabled={busy}>
        {busy ? 'Sending…' : custom ? 'Send my trip request' : 'Send my question'}
      </button>
      {replyPromise && <p className="note">{replyPromise}</p>}
    </form>
  );
}
