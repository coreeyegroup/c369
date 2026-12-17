'use client';
/**
 * Supplier records, departure manifests and recoveries (0.23.0, DEC-33). Edits need suppliers.update; the API checks.
 * Must never: show supplier records outside staff pages.
 */
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { SUPPLIER_KINDS } from '@c369/contracts';
import { api, message } from './api';
import { day, ist, rupees } from '../lib/format';
import type { ManifestDeparture, RecoveryRow, SupplierRow } from '../lib/session';

type Manifest = {
  departure: { tourTitle: string; startDate: string; endDate: string; seatsTotal: number; seatsBooked: number; roomsBooked: number };
  bookings: { id: string; reference: string; status: string; rooms: number; contactName: string; contactMobile: string | null; fulfillment: string; travellers: { name: string; kind: string; age: number | null; status: string }[]; services: { supplier: string; service: string; status: string; ref: string }[] }[];
  travellerCount: number;
};

export function SupplierDesk({ suppliers, departures, recoveries, can }: { suppliers: SupplierRow[]; departures: ManifestDeparture[]; recoveries: RecoveryRow[]; can: string[] }) {
  const router = useRouter();
  const edit = can.includes('suppliers.update');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [editing, setEditing] = useState<SupplierRow | null>(null);
  const [manifest, setManifest] = useState<Manifest | null>(null);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body = Object.fromEntries(['name', 'kind', 'contactName', 'email', 'phone', 'gstin', 'address', 'notes', 'status'].map((k) => [k, String(f.get(k) ?? '')]));
    const r = await api(editing ? 'PUT' : 'POST', editing ? `/api/admin/suppliers/${editing.id}` : '/api/admin/suppliers', body);
    if (!r.ok) return setError(message(r));
    setError('');
    setDone('Supplier saved.');
    setEditing(null);
    e.currentTarget.reset();
    router.refresh();
  }
  async function open(id: string) {
    const r = await api('GET', `/api/admin/manifests/${id}`);
    if (r.ok) setManifest(r.data);
    else setError(message(r));
  }
  async function recovery(e: FormEvent<HTMLFormElement>, row: RecoveryRow) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const r = await api('PUT', `/api/admin/bookings/${row.bookingId}/recoveries/${row.id}`, { supplierId: row.supplierId, expected: row.expected, recovered: Math.round(Number(f.get('recovered')) * 100), status: f.get('status'), note: f.get('note') ?? '' });
    if (!r.ok) return setError(message(r));
    setDone('Recovery updated.');
    router.refresh();
  }

  return (
    <div className="manager">
      <div aria-live="polite">
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {done && (
          <p role="status" className="banner success">
            {done}
          </p>
        )}
      </div>
      <h2>Suppliers ({suppliers.length})</h2>
      {suppliers.length === 0 ? (
        <p className="empty">No suppliers yet.</p>
      ) : (
        <div className="table-scroll">
          <table className="accounts">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Kind</th>
                <th scope="col">Contact</th>
                <th scope="col">Status</th>
                {edit && <th scope="col" />}
              </tr>
            </thead>
            <tbody>
              {suppliers.map((s) => (
                <tr key={s.id}>
                  <td>
                    {s.name}
                    {s.gstin ? <div className="note">GSTIN {s.gstin}</div> : null}
                  </td>
                  <td>{s.kind}</td>
                  <td>{[s.contactName, s.phone, s.email].filter(Boolean).join(' · ')}</td>
                  <td>{s.status}</td>
                  {edit && (
                    <td>
                      <button type="button" className="small secondary" onClick={() => setEditing(s)}>
                        Edit
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {edit && (
        <form key={editing?.id ?? 'new'} className="form" onSubmit={save}>
          <h3>{editing ? `Edit ${editing.name}` : 'Add a supplier'}</h3>
          <label>
            Name <input name="name" required minLength={2} defaultValue={editing?.name} />
          </label>
          <label>
            Kind
            <select name="kind" defaultValue={editing?.kind ?? 'hotel'}>
              {SUPPLIER_KINDS.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </label>
          <label>
            Contact person <input name="contactName" defaultValue={editing?.contactName} />
          </label>
          <label>
            Email <input name="email" type="email" defaultValue={editing?.email} />
          </label>
          <label>
            Phone <input name="phone" defaultValue={editing?.phone} />
          </label>
          <label>
            GSTIN <input name="gstin" defaultValue={editing?.gstin} />
          </label>
          <label>
            Address <input name="address" defaultValue={editing?.address} />
          </label>
          <label>
            Notes <input name="notes" defaultValue={editing?.notes} />
          </label>
          <label>
            Status
            <select name="status" defaultValue={editing?.status ?? 'active'}>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </label>
          <button type="submit">Save</button>{' '}
          {editing && (
            <button type="button" className="secondary" onClick={() => setEditing(null)}>
              Cancel
            </button>
          )}
        </form>
      )}

      <h2>Manifests</h2>
      {departures.length === 0 ? (
        <p className="empty">No departure has live bookings.</p>
      ) : (
        <ul className="plain">
          {departures.map((d) => (
            <li key={d.id}>
              <button type="button" className="link-button" onClick={() => void open(d.id)}>
                {d.tourTitle} · {day(d.startDate)}
              </button>{' '}
              · {d.bookings} booking{d.bookings === 1 ? '' : 's'}
            </li>
          ))}
        </ul>
      )}
      {manifest && (
        <section className="panel">
          <div className="panel-head">
            <h3>
              {manifest.departure.tourTitle} · {day(manifest.departure.startDate)} – {day(manifest.departure.endDate)}
            </h3>
            <button type="button" className="small secondary" onClick={() => window.print()}>
              Print
            </button>
          </div>
          <p>
            {manifest.travellerCount} travellers · {manifest.departure.seatsBooked} of {manifest.departure.seatsTotal} seats · {manifest.departure.roomsBooked} rooms
          </p>
          <div className="table-scroll">
            <table className="accounts">
              <thead>
                <tr>
                  <th scope="col">Booking</th>
                  <th scope="col">Travellers</th>
                  <th scope="col">Rooms</th>
                  <th scope="col">Contact</th>
                  <th scope="col">Services</th>
                </tr>
              </thead>
              <tbody>
                {manifest.bookings.map((b) => (
                  <tr key={b.id}>
                    <td>
                      {b.reference}
                      {b.status !== 'confirmed' ? ' (to confirm)' : ''}
                    </td>
                    <td>{b.travellers.map((t) => `${t.name}${t.age !== null ? ` (${t.age})` : ''}${t.status === 'no_show' ? ' no-show' : ''}`).join(', ')}</td>
                    <td>{b.rooms}</td>
                    <td>{[b.contactName, b.contactMobile].filter(Boolean).join(' · ')}</td>
                    <td>{b.services.map((s) => `${s.supplier}: ${s.service} (${s.status}${s.ref ? ` ${s.ref}` : ''})`).join('; ') || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <h2>Recoveries from suppliers</h2>
      {recoveries.length === 0 ? (
        <p className="empty">None recorded. Add one from a cancelled booking.</p>
      ) : (
        <ul className="queue">
          {recoveries.map((r) => (
            <li key={r.id} className="panel">
              <p>
                {r.reference} · {r.supplierName} · expected {rupees(r.expected)} · recovered {rupees(r.recovered)} · {r.status} · {ist(r.updatedAt)}
              </p>
              {edit && r.status === 'open' && (
                <form className="row-actions" onSubmit={(e) => void recovery(e, r)}>
                  <input name="recovered" type="number" min="0" step="0.01" defaultValue={r.recovered / 100} className="tiny" aria-label="Recovered ₹" />
                  <select name="status" defaultValue={r.status} aria-label="Status">
                    <option value="open">Open</option>
                    <option value="recovered">Recovered</option>
                    <option value="written_off">Written off</option>
                  </select>
                  <input name="note" placeholder="Note" aria-label="Note" />
                  <button className="small">Save</button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
