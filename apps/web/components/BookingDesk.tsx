'use client';
/**
 * Booking desk (Phase 2, DEC-17): the queue (pending confirmations first), confirm / not confirm / cancel with a
 * reason, the waitlist, and the booking options with their defaults. Each control follows its own permission.
 * 0.23.0 (DEC-33): each booking carries its payments and aftercare panel (BookingAftercare); a confirmed booking is
 * cancelled there, with the policy refund and a second person's approval.
 * Must never: cancel a confirmed booking without that approval (the API refuses), or change an option without a reason.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { BOOKING_SETTING_KEYS, BOOKING_SETTING_LABELS, BOOKING_STATUSES, BOOKING_STATUS_SHORT, BOOKING_STATUS_WORDS, NOTICE_STATUS_WORDS, type Booking, type BookingSettingKey, type BookingSettings, type BookingStatus } from '@c369/contracts';
import { api, message } from './api';
import { BookingAftercare, type SupplierOption } from './BookingAftercare';
import { day, ist, rupees } from '../lib/format';

type WaitRow = { id: string; tourTitle: string; startDate: string; seats: number; contactName: string; contactEmail: string | null; contactMobile: string | null; status: string; createdAt: string };

export function BookingDesk({ bookings, status, waitlist, settings, can, counts = {}, suppliers = [] }: { bookings: Booking[]; status: string; waitlist: WaitRow[] | null; settings: BookingSettings | null; can: string[]; counts?: Record<string, number>; suppliers?: SupplierOption[] }) {
  const router = useRouter();
  const canDecide = can.includes('bookings.update');
  const canConfigure = can.includes('system.settings.configure');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);

  async function run(method: string, url: string, body: unknown, ok: string) {
    setBusy(true);
    setError('');
    setDone('');
    const r = await api(method, url, body);
    setBusy(false);
    if (!r.ok) return setError(message(r));
    setDone(ok);
    router.refresh();
  }

  function decide(b: Booking) {
    return (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const action = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value ?? 'confirm';
      const reason = new FormData(e.currentTarget).get('reason');
      void run('POST', `/api/admin/bookings/${b.id}/decision`, { action, reason }, `${b.reference}: ${action === 'confirm' ? 'confirmed' : action === 'reject' ? 'not confirmed' : 'cancelled'}.`);
    };
  }

  function setOption(key: BookingSettingKey) {
    return (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      const raw = f.get('value');
      const value = typeof settings?.[key] === 'boolean' ? raw === 'true' : Number(raw);
      void run('PUT', '/api/admin/booking-settings', { key, value, reason: f.get('reason') }, 'Option saved.');
    };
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
      <nav className="tabs" aria-label="Booking status">
        {['', ...BOOKING_STATUSES].map((s) => {
          const n = s ? (counts[s] ?? 0) : Object.values(counts).reduce((a, b) => a + b, 0);
          return (
            <Link key={s} href={s ? `/admin/bookings?status=${s}` : '/admin/bookings'} aria-current={s === status ? 'page' : undefined}>
              {s ? BOOKING_STATUS_SHORT[s as BookingStatus] : 'All'} <span className="count">{n}</span>
            </Link>
          );
        })}
      </nav>
      {bookings.length === 0 ? (
        <p className="empty">No bookings{status ? ` with status “${BOOKING_STATUS_SHORT[status as BookingStatus]}”` : ''}.</p>
      ) : (
        <ul className="queue">
          {bookings.map((b) => (
            <li key={b.id} className="panel">
              <div className="panel-head">
                <h3>
                  {b.reference} · {b.tourTitle} (v{b.versionNo})
                </h3>
                <span className={`tag status-${b.status}`}>{BOOKING_STATUS_SHORT[b.status]}</span>
              </div>
              <p>
                {day(b.startDate)} – {day(b.endDate)} · {b.seats} seat{b.seats === 1 ? '' : 's'}, {b.rooms} room{b.rooms === 1 ? '' : 's'} · <strong>{rupees(b.total)}</strong>
                {b.allotment === 'on_request' ? ' · on request: check with the supplier' : ''}
              </p>
              <p className="note">
                {b.contactName ?? 'Checkout not finished'}
                {b.contactEmail ? ` · ${b.contactEmail}` : ''}
                {b.contactMobile ? ` · ${b.contactMobile}` : ''} · created {ist(b.createdAt)} IST
                {b.status === 'held' && b.holdExpiresAt ? ` · hold ends ${ist(b.holdExpiresAt)}` : ''}
              </p>
              {b.travellers.length > 0 && <p className="note">Travellers: {b.travellers.map((t) => `${t.fullName} (${t.kind.replace(/_/g, ' ')}${t.age !== null ? `, ${t.age}` : ''})`).join('; ')}</p>}
              {b.operatorNote && <p className="note">Desk note: {b.operatorNote}</p>}
              <p className="note">{BOOKING_STATUS_WORDS[b.status]}</p>
              {b.notices.length > 0 && (
                <details className="notices">
                  <summary>
                    Emails to the customer ({b.notices.length}){b.notices.some((n) => n.status === 'failed') ? ' · one failed' : ''}
                  </summary>
                  <ul>
                    {b.notices.map((n) => (
                      <li key={n.id}>
                        <strong>{n.subject}</strong> to {n.recipient} · {ist(n.createdAt)} · <span className={`notice-${n.status}`}>{NOTICE_STATUS_WORDS[n.status]}</span>
                        {n.lastError ? ` (${n.lastError})` : ''}
                        {canDecide && (n.status === 'failed' || n.status === 'sandboxed') && (
                          <button type="button" className="small secondary" disabled={busy} onClick={() => void run('POST', `/api/admin/notices/${n.id}/retry`, undefined, 'The email is queued to send again.')}>
                            Send again
                          </button>
                        )}
                        <details>
                          <summary>Show the text</summary>
                          <pre className="mail">{n.bodyText}</pre>
                        </details>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {b.status !== 'held' && b.status !== 'hold_expired' && <BookingAftercare b={b} can={can} suppliers={suppliers} />}
              {canDecide && (b.status === 'pending_confirmation' || b.status === 'held') && (
                <form className="row-actions" onSubmit={decide(b)}>
                  <input name="reason" required minLength={3} placeholder="Reason (saved with the booking)" aria-label={`Reason for ${b.reference}`} />
                  {b.status === 'pending_confirmation' && (
                    <>
                      <button type="submit" value="confirm" className="small" disabled={busy}>
                        Confirm
                      </button>
                      <button type="submit" value="reject" className="small secondary" disabled={busy}>
                        Not available
                      </button>
                    </>
                  )}
                  <button type="submit" value="cancel" className="small secondary" disabled={busy}>
                    Cancel
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
      <h2>Waitlist</h2>
      {waitlist === null ? (
        <p className="empty">The waitlist could not be loaded.</p>
      ) : waitlist.length === 0 ? (
        <p className="empty">Nobody is waiting.</p>
      ) : (
        <div className="table-scroll">
          <table className="accounts">
            <thead>
              <tr>
                <th scope="col">Tour</th>
                <th scope="col">Departure</th>
                <th scope="col">Seats</th>
                <th scope="col">Contact</th>
                <th scope="col">Since</th>
                <th scope="col">Offer</th>
              </tr>
            </thead>
            <tbody>
              {waitlist.map((w) => (
                <tr key={w.id}>
                  <td>{w.tourTitle}</td>
                  <td>{day(w.startDate)}</td>
                  <td>{w.seats}</td>
                  <td>
                    {w.contactName}
                    {w.contactEmail ? ` · ${w.contactEmail}` : ''}
                    {w.contactMobile ? ` · ${w.contactMobile}` : ''}
                  </td>
                  <td>{ist(w.createdAt)}</td>
                  <td>{w.status === 'offered' ? 'Seats offered' : w.status === 'closed' ? 'Closed' : 'Waiting'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {settings && (
        <section aria-label="Booking options">
          <h2>Booking options</h2>
          <p className="hint">Standard values are set; each can be changed{canConfigure ? '' : ' by someone with the “configure settings” permission'}. Changes are audited.</p>
          <div className="table-scroll">
            <table className="accounts">
              <tbody>
                {BOOKING_SETTING_KEYS.map((k) => (
                  <tr key={k}>
                    <th scope="row">{BOOKING_SETTING_LABELS[k]}</th>
                    <td>{typeof settings[k] === 'boolean' ? (settings[k] ? 'Yes' : 'No') : String(settings[k])}</td>
                    {canConfigure && (
                      <td>
                        <form className="row-actions" onSubmit={setOption(k)}>
                          {typeof settings[k] === 'boolean' ? (
                            <select name="value" defaultValue={String(settings[k])} aria-label={BOOKING_SETTING_LABELS[k]}>
                              <option value="true">Yes</option>
                              <option value="false">No</option>
                            </select>
                          ) : (
                            <input name="value" type="number" defaultValue={Number(settings[k])} className="tiny" aria-label={BOOKING_SETTING_LABELS[k]} />
                          )}
                          <input name="reason" required minLength={3} placeholder="Reason" aria-label={`Reason for ${BOOKING_SETTING_LABELS[k]}`} />
                          <button type="submit" className="small" disabled={busy}>
                            Save
                          </button>
                        </form>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
