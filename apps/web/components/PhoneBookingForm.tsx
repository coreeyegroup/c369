'use client';
/**
 * The phone booking form (0.23.0, DEC-33): departure, party and rooms, add-ons, the caller's contact and every
 * traveller's name. The API prices, holds and checks out in one step, or refuses with the reason.
 * Must never: send a price.
 */
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { api, message } from './api';
import { rupees } from '../lib/format';

type Option = { id: string; label: string; addons: { code: string; name: string }[]; nights: number };

export function PhoneBookingForm({ departures }: { departures: Option[] }) {
  const [dep, setDep] = useState(departures[0]?.id ?? '');
  const [party, setParty] = useState({ adults: 2, childrenBed: 0, childrenNoBed: 0, infants: 0 });
  const [error, setError] = useState('');
  const [made, setMade] = useState<{ reference: string; id: string; total: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const chosen = departures.find((d) => d.id === dep);
  const kinds = [
    ...Array.from({ length: party.adults }, () => 'adult'),
    ...Array.from({ length: party.childrenBed }, () => 'child_bed'),
    ...Array.from({ length: party.childrenNoBed }, () => 'child_no_bed'),
    ...Array.from({ length: party.infants }, () => 'infant'),
  ];

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    const r = await api('POST', '/api/admin/phone-bookings', {
      quote: { departureId: dep, ...party, rooms: { single: Number(f.get('single') || 0), double: Number(f.get('double') || 0), triple: Number(f.get('triple') || 0) }, addons: f.getAll('addon') },
      checkout: {
        contactName: f.get('contactName'), contactEmail: f.get('contactEmail') || '', contactMobile: f.get('contactMobile') || '', gstin: f.get('gstin') || '', memberCode: f.get('memberCode') || '',
        travellers: kinds.map((k, i) => ({ fullName: f.get(`name${i}`), kind: k, age: f.get(`age${i}`) ? Number(f.get(`age${i}`)) : null })),
      },
      note: f.get('note'),
    });
    setBusy(false);
    if (!r.ok) return setError(message(r));
    setMade({ reference: r.data.reference, id: r.data.id, total: r.data.total });
  }

  if (departures.length === 0) return <p className="empty">No departure is open for booking.</p>;
  if (made)
    return (
      <div className="banner success" role="status">
        <p>
          Booked {made.reference} for {rupees(made.total)}. The caller has the booking email; the desk confirms it as usual.
        </p>
        <p>
          <Link href={`/admin/bookings?ref=${made.reference}`}>Open it on the booking desk</Link> ·{' '}
          <button type="button" className="link-button" onClick={() => setMade(null)}>
            Book another
          </button>
        </p>
      </div>
    );
  const count = (k: keyof typeof party, label: string, min = 0) => (
    <label>
      {label}
      <input type="number" min={min} max={20} value={party[k]} onChange={(e) => setParty({ ...party, [k]: Math.max(min, Number(e.target.value)) })} className="tiny" />
    </label>
  );
  return (
    <form className="form" onSubmit={submit}>
      <label>
        Departure
        <select value={dep} onChange={(e) => setDep(e.target.value)}>
          {departures.map((d) => (
            <option key={d.id} value={d.id}>
              {d.label}
            </option>
          ))}
        </select>
      </label>
      <div className="grid-form">
        {count('adults', 'Adults', 1)}
        {count('childrenBed', 'Children with a bed')}
        {count('childrenNoBed', 'Children without a bed')}
        {count('infants', 'Infants')}
      </div>
      {chosen && chosen.nights > 0 && (
        <div className="grid-form">
          <label>
            Single rooms <input name="single" type="number" min={0} defaultValue={0} className="tiny" />
          </label>
          <label>
            Double rooms <input name="double" type="number" min={0} defaultValue={1} className="tiny" />
          </label>
          <label>
            Triple rooms <input name="triple" type="number" min={0} defaultValue={0} className="tiny" />
          </label>
        </div>
      )}
      {chosen && chosen.addons.length > 0 && (
        <fieldset>
          <legend>Add-ons</legend>
          {chosen.addons.map((a) => (
            <label key={a.code} className="check">
              <input type="checkbox" name="addon" value={a.code} /> {a.name}
            </label>
          ))}
        </fieldset>
      )}
      <fieldset>
        <legend>Caller</legend>
        <label>
          Full name <input name="contactName" required minLength={2} />
        </label>
        <label>
          Email <input name="contactEmail" type="email" />
        </label>
        <label>
          Mobile <input name="contactMobile" type="tel" />
        </label>
        <label>
          GSTIN (optional) <input name="gstin" />
        </label>
        <label>
          Member ID who recommended the trip (optional) <input name="memberCode" maxLength={20} placeholder="M000123" />
        </label>
      </fieldset>
      <fieldset>
        <legend>Travellers</legend>
        {kinds.map((k, i) => (
          <div key={i} className="grid-form">
            <label>
              {k === 'adult' ? 'Adult' : k === 'infant' ? 'Infant' : 'Child'} {i + 1} full name <input name={`name${i}`} required minLength={2} />
            </label>
            {k !== 'adult' && (
              <label>
                Age <input name={`age${i}`} type="number" min={0} max={17} required className="tiny" />
              </label>
            )}
          </div>
        ))}
      </fieldset>
      <label>
        Note for the record
        <input name="note" required minLength={3} placeholder="Called on …, wants …" />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy}>
        {busy ? 'Booking…' : 'Price and book'}
      </button>
    </form>
  );
}
