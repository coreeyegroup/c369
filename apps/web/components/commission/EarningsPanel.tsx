'use client';
/**
 * What plans have awarded (0.28.0, DEC-39): sales waiting for a person, each month with its entries and how each sale was
 * worked out, corrections (asked by one person, decided by another) and closing a finished month.
 * Must never: call an amount paid (payouts are Phase 6), or hide that an entry came from a test payment.
 * Consumers: CommissionDesk.
 */
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { rupees, type CalculationTrace, type EarningsDesk } from '@c369/contracts';
import { api, message } from '../api';
import { NoteAction } from '../DeskTools';
import { ist } from '../../lib/format';
import { hundredths } from '../../lib/plan-draft';
import { monthName } from '../../lib/my-space';
import { ResultTable } from './PlanEditor';
import type { PanelProps } from './PlansPanel';

const API = '/api/admin/commission';
const KIND = { award: 'Award', adjustment: 'Change', manual: 'Correction' } as const;

export function EarningsPanel({ data, month, me, can, run, busy }: PanelProps & { data: EarningsDesk; month: string }) {
  const router = useRouter();
  const [trace, setTrace] = useState<{ reference: string; rows: CalculationTrace[] } | null>(null);
  const [error, setError] = useState('');
  const ask = can.includes('adjustments.request');
  const decide = can.includes('adjustments.approve');
  const open = data.adjustments.filter((a) => a.status === 'requested');
  async function how(bookingId: string, reference: string) {
    const r = await api('GET', `${API}/bookings/${bookingId}`);
    setError(r.ok ? '' : message(r));
    setTrace(r.ok ? { reference, rows: r.data } : null);
  }
  return (
    <>
      {data.attention.length > 0 && (
        <section aria-label="Sales waiting for a person">
          <h2>Sales waiting for a person ({data.attention.length})</h2>
          <ul className="plain" data-testid="attention">
            {data.attention.map((a) => (
              <li key={a.bookingId}>
                <strong>{a.reference}</strong> · {a.tourTitle}: {a.why}
              </li>
            ))}
          </ul>
        </section>
      )}
      <section aria-label="Months">
        <h2>Months</h2>
        <p className="hint">Amounts awarded under approved plans, after changes. None of this is paid yet: payouts come in Phase 6 and need verified KYC.</p>
        {data.months.length === 0 ? (
          <p className="empty">Nothing awarded yet. An award appears once a sale on a plan is paid in full, travelled and past its waiting period.</p>
        ) : (
          <div className="table-scroll">
            <table className="accounts" data-testid="months">
              <thead>
                <tr>
                  <th scope="col">Month</th>
                  <th scope="col" className="num">Awards</th>
                  <th scope="col" className="num">Changes</th>
                  <th scope="col" className="num">Total</th>
                  <th scope="col" className="num">Members</th>
                  <th scope="col">Closing</th>
                </tr>
              </thead>
              <tbody>
                {data.months.map((m) => (
                  <tr key={m.month} className={m.month === month ? 'on' : undefined}>
                    <th scope="row">
                      <button type="button" className="link-button" aria-pressed={m.month === month} onClick={() => router.push(`/admin/commissions?tab=earnings&month=${m.month}`)}>
                        {monthName(m.month)}
                      </button>
                    </th>
                    <td className="num">{rupees(m.awards)}</td>
                    <td className="num">{rupees(m.adjustments)}</td>
                    <td className="num">
                      {rupees(m.total)}
                      {m.test !== 0 && (
                        <>
                          <br />
                          <small>{rupees(m.test)} from test payments, not real money</small>
                        </>
                      )}
                    </td>
                    <td className="num">{m.members}</td>
                    <td>
                      {m.close?.status === 'closed' ? (
                        `Closed by ${m.close.decidedBy}`
                      ) : m.close ? (
                        decide && m.close.requestedById !== me ? (
                          <>
                            <NoteAction label="Close" placeholder="What you checked" busy={busy} onSend={(note) => void run('POST', `${API}/closes/${m.close!.id}/decision`, { approve: true, note }, 'Month closed. Later changes land in the current month.')} />
                            <NoteAction label="Turn down" placeholder="Why" busy={busy} onSend={(note) => void run('POST', `${API}/closes/${m.close!.id}/decision`, { approve: false, note }, 'Turned down.')} />
                          </>
                        ) : (
                          `Asked by ${m.close.requestedBy}; another person closes it`
                        )
                      ) : !m.over ? (
                        'Still running'
                      ) : ask ? (
                        <button type="button" className="small secondary" disabled={busy} onClick={() => void run('POST', `${API}/months/${m.month}/close`, {}, 'Asked. Another person closes the month.')}>
                          Ask to close
                        </button>
                      ) : (
                        'Open'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {data.entries.length > 0 && (
        <section aria-label="Entries">
          <h2>Entries of {monthName(month)}</h2>
          <div className="table-scroll">
            <table className="accounts" data-testid="entries">
              <thead>
                <tr>
                  <th scope="col">Member</th>
                  <th scope="col">Sale</th>
                  <th scope="col">What</th>
                  <th scope="col" className="num">Amount</th>
                  <th scope="col">
                    <span className="sr-only">Details</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.entries.map((e) => (
                  <tr key={e.id}>
                    <td>
                      {e.member}
                      <br />
                      <small>{e.memberCode}</small>
                    </td>
                    <td>
                      {e.reference}
                      <br />
                      <small>{e.tourTitle}</small>
                    </td>
                    <td>
                      {KIND[e.kind]}
                      {e.component === 'depth' && ` · depth ${e.slot}`}
                      {e.component === 'repeat' && ' · repeat booking'}
                      {e.test && <span className="tag">Test payment</span>}
                      <br />
                      <small>
                        {e.reason} · {ist(e.at)}
                      </small>
                    </td>
                    <td className="num">{rupees(e.amount)}</td>
                    <td>
                      <button type="button" className="link-button" aria-label={`How ${e.reference} was worked out`} onClick={() => void how(e.bookingId, e.reference)}>
                        How
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <div aria-live="polite">
        {error && <p className="error">{error}</p>}
        {trace && (
          <section className="panel" aria-label={`How ${trace.reference} was worked out`}>
            <h3>How {trace.reference} was worked out</h3>
            {trace.rows.map((t, i) => (
              <ResultTable key={i} r={t.result} title={`${ist(t.at)} · ${t.planLabel}${t.test ? ' · test payment' : ''}`} />
            ))}
            <button type="button" className="small secondary" onClick={() => setTrace(null)}>
              Close
            </button>
          </section>
        )}
      </div>
      {(open.length > 0 || ask) && (
        <section aria-label="Corrections">
          <h2>Corrections ({open.length} waiting)</h2>
          <ul className="plain">
            {open.map((a) => (
              <li key={a.id} data-testid="adjustment">
                <strong>{rupees(a.amount)}</strong> for {a.member} ({a.memberCode}) on {a.reference}, asked by {a.requestedBy}: “{a.reason}”
                {decide && a.requestedById !== me ? (
                  <div className="cc-decide">
                    <NoteAction label="Approve" placeholder="What you checked" busy={busy} onSend={(note) => void run('POST', `${API}/adjustments/${a.id}/decision`, { approve: true, note }, 'Correction recorded.')} />
                    <NoteAction label="Turn down" placeholder="Why" busy={busy} onSend={(note) => void run('POST', `${API}/adjustments/${a.id}/decision`, { approve: false, note }, 'Turned down.')} />
                  </div>
                ) : (
                  <p className="hint">Waiting for another person.</p>
                )}
              </li>
            ))}
          </ul>
          {ask && (
            <form
              className="form row2"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                const amount = hundredths(String(f.get('amount') ?? ''), true);
                if (!amount) return setError('Give an amount, with a minus sign to take back.');
                setError('');
                void run('POST', `${API}/adjustments`, { bookingReference: f.get('reference'), memberCode: f.get('member'), amount, reason: f.get('reason') }, 'Asked. Another person decides.');
              }}
            >
              <label>
                Booking reference
                <input name="reference" required maxLength={20} placeholder="C369-100001" />
              </label>
              <label>
                Member ID
                <input name="member" required maxLength={20} placeholder="M100001" />
              </label>
              <label>
                Amount (₹, minus to take back)
                <input name="amount" required inputMode="text" placeholder="-250" />
              </label>
              <label>
                Reason
                <input name="reason" required minLength={3} maxLength={500} />
              </label>
              <p>
                <button type="submit" className="small" disabled={busy}>
                  Ask for a correction
                </button>
              </p>
            </form>
          )}
          <p className="hint">A correction stays within the award budget of the booking, and goes back with the sale if the booking is refunded.</p>
        </section>
      )}
    </>
  );
}
