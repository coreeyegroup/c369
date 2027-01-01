'use client';
/**
 * Where plans apply, and what each tour costs the company (0.28.0, DEC-39): the plan each tour has today, asking for an
 * assignment, the second person's decision, ending one, and costs entered by one person and approved by another.
 * Must never: show costs to someone without the permission (the API leaves them out), or offer a start date in the past.
 * Consumers: CommissionDesk.
 */
import { useState } from 'react';
import { ASSIGNMENT_SCOPE_WORDS, rupees, type AssignmentRow, type AssignmentScope, type CommissionDesk } from '@c369/contracts';
import { NoteAction } from '../DeskTools';
import { day, ist } from '../../lib/format';
import { coverage, hundredths, plain } from '../../lib/plan-draft';
import type { PanelProps } from './PlansPanel';

const API = '/api/admin/commission';
const PHASE: Record<AssignmentRow['phase'], string> = { waiting: 'Waiting for approval', scheduled: 'Starts later', live: 'In use', ended: 'Ended', rejected: 'Turned down' };

function Target({ scope, desk }: { scope: AssignmentScope | 'offer' | 'departure'; desk: CommissionDesk }) {
  if (scope === 'company') return null;
  return (
    <label>
      {scope === 'category' ? 'Which tours' : scope === 'offer' ? 'Tour' : 'Departure'}
      <select name="target" required defaultValue="">
        <option value="" disabled>
          Choose
        </option>
        {scope === 'category' ? (
          <>
            <option value="domestic">All domestic tours</option>
            <option value="international">All international tours</option>
          </>
        ) : scope === 'offer' ? (
          desk.offers.tours.map((t) => (
            <option key={t.id} value={t.id}>{t.title}</option>
          ))
        ) : (
          desk.offers.departures.map((d) => (
            <option key={d.id} value={d.id}>
              {d.title}, {day(d.startDate)}
            </option>
          ))
        )}
      </select>
    </label>
  );
}

export function AssignPanel({ desk, me, can, run, busy }: PanelProps & { desk: CommissionDesk }) {
  const [scope, setScope] = useState<AssignmentScope>('offer');
  const ready = desk.plans.flatMap((p) => p.versions.filter((v) => v.status === 'approved').map((v) => ({ id: v.id, label: `${p.name}, version ${v.versionNo}` })));
  const now = desk.assignments.filter((a) => a.phase === 'waiting' || a.phase === 'live' || a.phase === 'scheduled');
  const past = desk.assignments.filter((a) => !now.includes(a));
  const costed = new Set((desk.margins ?? []).filter((m) => m.current && m.scope === 'offer').map((m) => m.label));
  const approve = can.includes('plans.approve');
  return (
    <>
      <section aria-label="Plan of each tour">
        <h2>Plan of each tour today</h2>
        <p className="hint">The most specific choice decides: one departure, then one tour, then all domestic or international tours, then the company default. “No commission” stops the search. A booking keeps the plan it was made under.</p>
        {desk.offers.tours.length === 0 ? (
          <p className="empty">No tours yet.</p>
        ) : (
          <div className="table-scroll">
            <table className="accounts" data-testid="coverage">
              <thead>
                <tr>
                  <th scope="col">Tour</th>
                  <th scope="col">Plan</th>
                  <th scope="col">Decided by</th>
                  {desk.margins && <th scope="col">Costs</th>}
                </tr>
              </thead>
              <tbody>
                {coverage(desk.offers, desk.assignments).map((t) => (
                  <tr key={t.id}>
                    <th scope="row">{t.title}</th>
                    <td>{t.plan ?? 'None: pays no commission'}</td>
                    <td>
                      {t.by}
                      {t.departures > 0 && <small> · {t.departures} departure{t.departures === 1 ? ' has' : 's have'} their own</small>}
                    </td>
                    {desk.margins && <td>{costed.has(t.title) ? 'Approved' : t.plan && t.plan !== 'No commission' ? <strong className="cc-need">Missing: awards wait</strong> : 'Not entered'}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section aria-label="Assignments">
        <h2>Assignments</h2>
        {now.length === 0 && <p className="empty">Nothing is assigned. No booking is on a plan.</p>}
        <ul className="queue">
          {now.map((a) => (
            <li key={a.id} className="panel" data-testid="assignment">
              <h3>
                {a.label}: {a.planLabel} <span className={`tag${a.phase === 'live' ? ' live' : ''}`}>{PHASE[a.phase]}</span>
              </h3>
              <p className="hint">
                Asked by {a.requestedBy}: “{a.reason}”.{a.phase === 'waiting' ? ` Starts ${a.startsOn ? day(a.startsOn) : 'as soon as it is approved'}.` : ` Approved by ${a.decidedBy}. From ${ist(a.validFrom!)}${a.validTo ? ` until ${ist(a.validTo)}` : ''}.`}
              </p>
              {a.phase === 'waiting' &&
                (approve && a.requestedById !== me && a.planAuthorId !== me ? (
                  <div className="cc-decide">
                    <NoteAction label="Approve" placeholder="What you checked" busy={busy} onSend={(note) => void run('POST', `${API}/assignments/${a.id}/decision`, { approve: true, note }, 'Approved. New bookings follow it from its start.')} />
                    <NoteAction label="Turn down" placeholder="Why" busy={busy} onSend={(note) => void run('POST', `${API}/assignments/${a.id}/decision`, { approve: false, note }, 'Turned down.')} />
                  </div>
                ) : (
                  <p className="hint">Waiting for another person with the right to approve plans.</p>
                ))}
              {approve && (a.phase === 'scheduled' || (a.phase === 'live' && a.versionId)) && (
                <details>
                  <summary>End it</summary>
                  <NoteAction label="End now" danger busy={busy} onSend={(reason) => void run('POST', `${API}/assignments/${a.id}/end`, { reason }, 'Ended. Bookings already made keep their plan.')} />
                </details>
              )}
            </li>
          ))}
        </ul>
        {past.length > 0 && (
          <details>
            <summary>History ({past.length})</summary>
            <ul className="plain">
              {past.map((a) => (
                <li key={a.id}>
                  {a.label}: {a.planLabel} · {PHASE[a.phase]}
                  {a.validFrom && ` · ${ist(a.validFrom)} to ${a.validTo ? ist(a.validTo) : 'now'}`}
                  {a.decisionNote && ` · “${a.decisionNote}”`}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
      {can.includes('plans.draft') && (
        <section aria-label="Ask for an assignment">
          <h2>Ask for an assignment</h2>
          <form
            className="form row2"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void run('POST', `${API}/assignments`, { scope, target: String(f.get('target') ?? ''), versionId: f.get('version') === 'none' ? null : f.get('version'), startsOn: String(f.get('startsOn') ?? ''), reason: f.get('reason') }, 'Asked. Another person approves it.');
            }}
          >
            <label>
              Applies to
              <select value={scope} onChange={(e) => setScope(e.target.value as AssignmentScope)}>
                {Object.entries(ASSIGNMENT_SCOPE_WORDS).map(([k, w]) => (
                  <option key={k} value={k}>{w}</option>
                ))}
              </select>
            </label>
            <Target key={scope} scope={scope} desk={desk} />
            <label>
              Plan
              <select name="version" required defaultValue="">
                <option value="" disabled>
                  Choose
                </option>
                {ready.map((v) => (
                  <option key={v.id} value={v.id}>{v.label}</option>
                ))}
                <option value="none">No commission</option>
              </select>
            </label>
            <label>
              Starts on (empty: as soon as approved)
              <input name="startsOn" type="date" />
            </label>
            <label>
              Reason
              <input name="reason" required minLength={3} maxLength={500} />
            </label>
            <p>
              <button type="submit" className="small" disabled={busy}>
                Ask for approval
              </button>
            </p>
          </form>
        </section>
      )}
    </>
  );
}

export function CostsPanel({ desk, me, can, run, busy }: PanelProps & { desk: CommissionDesk }) {
  const [scope, setScope] = useState<'offer' | 'departure'>('offer');
  const [error, setError] = useState('');
  const rows = desk.margins ?? [];
  const shown = rows.filter((m) => m.current || m.status === 'proposed');
  const old = rows.filter((m) => !shown.includes(m));
  const words = (m: (typeof rows)[number]) => `${rupees(m.costPerTraveller)} per traveller, ${rupees(m.costPerBooking)} per booking, ${plain(m.percentBps)}% of the sale value`;
  return (
    <>
      <section aria-label="Costs">
        <h2>What each tour costs the company</h2>
        <p className="hint">
          Contribution is the sale value less these costs, and every award is paid from it. A sale on a tour without approved costs waits, and awards nothing. A departure&apos;s own costs come before the tour&apos;s. Infants are not counted. A booking keeps the costs it was made under.
        </p>
        {shown.length === 0 && <p className="empty">No costs entered yet.</p>}
        <ul className="queue">
          {shown.map((m) => (
            <li key={m.id} className="panel" data-testid="margin">
              <h3>
                {m.label} <span className={`tag${m.current ? ' live' : ''}`}>{m.status === 'proposed' ? 'Waiting for approval' : 'In use'}</span>
              </h3>
              <p>{words(m)}</p>
              <p className="hint">
                Entered by {m.requestedBy}, {ist(m.requestedAt)}. Source: {m.source}.{m.decidedBy && ` Approved by ${m.decidedBy}.`}
              </p>
              {m.status === 'proposed' &&
                (can.includes('plans.approve') && m.requestedById !== me ? (
                  <div className="cc-decide">
                    <NoteAction label="Approve" placeholder="What you checked" busy={busy} onSend={(note) => void run('POST', `${API}/margins/${m.id}/decision`, { approve: true, note }, 'Costs approved.')} />
                    <NoteAction label="Turn down" placeholder="Why" busy={busy} onSend={(note) => void run('POST', `${API}/margins/${m.id}/decision`, { approve: false, note }, 'Turned down.')} />
                  </div>
                ) : (
                  <p className="hint">Waiting for another person with the right to approve plans.</p>
                ))}
            </li>
          ))}
        </ul>
        {old.length > 0 && (
          <details>
            <summary>History ({old.length})</summary>
            <ul className="plain">
              {old.map((m) => (
                <li key={m.id}>
                  {m.label}: {words(m)} · {m.status === 'rejected' ? 'turned down' : 'replaced'} · {ist(m.requestedAt)}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
      {can.includes('plans.draft') && (
        <section aria-label="Enter costs">
          <h2>Enter costs</h2>
          <form
            className="form row2"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const [a, b, c] = ['traveller', 'booking', 'percent'].map((k) => hundredths(String(f.get(k) ?? '')));
              if (a === null || b === null || c === null) return setError('Enter each cost as a number, with 0 where there is none.');
              setError('');
              void run('POST', `${API}/margins`, { scope, target: f.get('target'), costPerTraveller: a, costPerBooking: b, percentBps: c, source: f.get('source') }, 'Costs entered. Another person approves them.');
            }}
          >
            <label>
              For
              <select value={scope} onChange={(e) => setScope(e.target.value as 'offer' | 'departure')}>
                <option value="offer">{ASSIGNMENT_SCOPE_WORDS.offer}</option>
                <option value="departure">{ASSIGNMENT_SCOPE_WORDS.departure}</option>
              </select>
            </label>
            <Target key={scope} scope={scope} desk={desk} />
            <label>
              Per traveller (₹)
              <input name="traveller" inputMode="decimal" required placeholder="12000" />
            </label>
            <label>
              Per booking (₹)
              <input name="booking" inputMode="decimal" required placeholder="0" />
            </label>
            <label>
              Share of the sale value (%), such as payment fees and taxes
              <input name="percent" inputMode="decimal" required placeholder="2" />
            </label>
            <label>
              Where the figures come from
              <input name="source" required minLength={3} maxLength={500} placeholder="Supplier quote and date" />
            </label>
            <p>
              <button type="submit" className="small" disabled={busy}>
                Ask for approval
              </button>
            </p>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
          </form>
        </section>
      )}
    </>
  );
}
