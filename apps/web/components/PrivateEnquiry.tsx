'use client';
/**
 * Private consultation request (0.15.0, DEC-25), on the Private Travel & Experiences page. Name, email and a few
 * lines are enough; everything else is optional. The visitor gets a reference at once and the request reaches the
 * staff desk (Enquiries). The interest list is the scope of arrangements from the Website settings.
 * Must never: keep the visitor's details in the page after sending, send without their consent to be contacted, or
 * promise a reply time the business has not set.
 */
import { useRef, useState, type FormEvent } from 'react';
import { ENQUIRY_CONTACT_WAYS, ENQUIRY_CONTACT_WORDS } from '@c369/contracts';
import { api, message } from './api';

export function PrivateEnquiry({ interests, intro }: { interests: string[]; intro: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reference, setReference] = useState('');
  const done = useRef<HTMLDivElement>(null);

  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const s = (k: string) => String(f.get(k) ?? '').trim();
    const travellers = s('travellers');
    setBusy(true);
    setError('');
    const r = await api('POST', '/api/enquiries', {
      service: 'private_travel', name: s('name'), email: s('email'), phone: s('phone'), contactWay: s('contactWay') || 'email', interest: s('interest'),
      destinations: s('destinations'), timing: s('timing'), travellers: travellers ? Number(travellers) : null, message: s('message'),
      consent: f.get('consent') === 'yes', website: s('website'),
    });
    setBusy(false);
    if (!r.ok) return setError(message(r));
    setReference(r.data.reference);
    setTimeout(() => done.current?.focus(), 0);
  }

  if (reference)
    return (
      <div className="consult-done" ref={done} tabIndex={-1} role="status" data-testid="enquiry-done">
        <p className="crest-eyebrow">Received in confidence</p>
        <p className="consult-ref">
          Your reference <strong>{reference}</strong>
        </p>
        <p>Thank you. A senior member of our desk will contact you in the way you asked. Please quote this reference if you write to us again.</p>
      </div>
    );

  return (
    <form className="consult-form" onSubmit={send} aria-describedby="consult-intro">
      {intro && <p id="consult-intro" className="consult-intro">{intro}</p>}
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
          <span>Phone or WhatsApp <small>(optional)</small></span>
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
        <label className="full">
          <span>Nature of the arrangement <small>(optional)</small></span>
          <select name="interest" defaultValue="">
            <option value="">I would rather explain</option>
            {interests.map((i) => (
              <option key={i} value={i}>
                {i}
              </option>
            ))}
            <option value="Something else">Something else</option>
          </select>
        </label>
        <label className="full">
          <span>Destinations or regions <small>(optional)</small></span>
          <input name="destinations" maxLength={300} />
        </label>
        <label>
          <span>Approximate timing <small>(optional)</small></span>
          <input name="timing" maxLength={120} placeholder="For example, late February" />
        </label>
        <label>
          <span>Travellers <small>(optional)</small></span>
          <input name="travellers" type="number" min={1} max={500} inputMode="numeric" />
        </label>
        <label className="full">
          <span>Your requirements</span>
          <textarea name="message" required minLength={10} maxLength={3000} rows={5} />
        </label>
        <label className="hp" aria-hidden="true">
          <span>Leave this empty</span>
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
        <label className="check full">
          <input type="checkbox" name="consent" value="yes" required />
          <span>You may contact me about this request. My details are used only for it, as the Privacy notice explains.</span>
        </label>
      </div>
      <div aria-live="polite">
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
      <button type="submit" className="primary" disabled={busy}>
        {busy ? 'Sending…' : 'Request a private consultation'}
      </button>
    </form>
  );
}
