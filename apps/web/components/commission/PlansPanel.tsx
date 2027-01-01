'use client';
/**
 * The plan library (0.28.0, DEC-39): plans with their versions, writing and previewing a draft, submitting it, the second
 * person's decision, counsel's review, what changed since the version before, and a replay over past bookings.
 * Must never: offer a decision to the person who wrote the version (the API refuses it too), or edit a submitted one.
 * Consumers: CommissionDesk.
 */
import { useState } from 'react';
import { LATER_FAMILIES, PLAN_FAMILY_WORDS, PLAN_TEMPLATES, PLAN_VERSION_STATUS_WORDS, rupees, type CommissionPlan, type PlanFamily, type PlanVersion, type ReplayResult } from '@c369/contracts';
import { api, message } from '../api';
import { NoteAction, type Run } from '../DeskTools';
import { day, ist } from '../../lib/format';
import { planChanges, planFacts } from '../../lib/plan-draft';
import { PlanEditor, PlanWords, Preview } from './PlanEditor';

const API = '/api/admin/commission';
export interface PanelProps { me: string; can: string[]; run: Run; busy: boolean }

export function PlansPanel({ plans, ...p }: PanelProps & { plans: CommissionPlan[] }) {
  const [family, setFamily] = useState<PlanFamily>('sunflower');
  const [name, setName] = useState('');
  const write = p.can.includes('plans.draft');
  return (
    <>
      <section aria-label="Plans">
        <h2>Plans ({plans.length})</h2>
        {plans.length === 0 && <p className="empty">No plan yet, so no sale earns anyone a commission.{write ? ' Write the first one below.' : ''}</p>}
        {plans.map((x) => (
          <PlanCard key={x.id} plan={x} only={plans.length === 1} {...p} />
        ))}
      </section>
      {write && (
        <section aria-label="Write a plan">
          <h2>Write a plan</h2>
          <details className="tour">
            <summary>New plan</summary>
            <p className="hint">The figures below are examples to replace. They are not approved rates.</p>
            <div className="row2">
              <label>
                Name
                <input value={name} onChange={(e) => setName(e.target.value)} minLength={3} maxLength={80} placeholder="Tours 2027" />
              </label>
              <label>
                Family
                <select value={family} onChange={(e) => setFamily(e.target.value as PlanFamily)}>
                  {Object.entries(PLAN_FAMILY_WORDS).map(([k, w]) => (
                    <option key={k} value={k}>{w}</option>
                  ))}
                </select>
              </label>
            </div>
            <PlanEditor key={family} start={PLAN_TEMPLATES[family]} button="Save as draft" busy={p.busy || name.trim().length < 3} onSave={(config, note) => void p.run('POST', `${API}/plans`, { name, config, note }, 'Draft saved. Submit it for approval from the plan above.')} />
          </details>
          <p className="hint">Planned for Phase 8, each behind its own legal review: {LATER_FAMILIES.join(', ')}.</p>
        </section>
      )}
    </>
  );
}

function PlanCard({ plan, only, ...p }: PanelProps & { plan: CommissionPlan; only: boolean }) {
  const [fresh, setFresh] = useState(false);
  const top = plan.versions[0];
  const open = plan.versions.some((v) => v.status === 'draft' || v.status === 'submitted');
  return (
    <details className="tour" open={open || only || (top?.status === 'approved' && top.counselNeeded && !top.counsel)} data-testid="plan">
      <summary>
        <strong>{plan.name}</strong> · {PLAN_FAMILY_WORDS[plan.family]} · version {top?.versionNo}: {top && PLAN_VERSION_STATUS_WORDS[top.status]}
      </summary>
      {plan.versions.map((v, i) => (
        <Version key={v.id} v={v} before={plan.versions[i + 1] ?? null} first={i === 0} {...p} />
      ))}
      {p.can.includes('plans.draft') && !open && top && (
        <>
          <button type="button" className="small secondary" aria-expanded={fresh} onClick={() => setFresh(!fresh)}>
            {fresh ? 'Close' : 'Make a new version'}
          </button>
          {fresh && (
            <PlanEditor
              start={top.config}
              button="Save as draft"
              busy={p.busy}
              onSave={async (config, note) => {
                if (await p.run('POST', `${API}/plans/${plan.id}/versions`, { config, note }, 'New version saved as a draft.')) setFresh(false);
              }}
            />
          )}
        </>
      )}
    </details>
  );
}

function Version({ v, before, first, me, can, run, busy }: PanelProps & { v: PlanVersion; before: PlanVersion | null; first: boolean }) {
  const [edit, setEdit] = useState(false);
  const [try_, setTry] = useState(false);
  const write = can.includes('plans.draft');
  const approve = can.includes('plans.approve');
  const mine = v.createdById === me || v.submittedById === me;
  const changes = before ? planChanges(before.config, v.config) : [];
  const post = (path: string, body: unknown, ok: string) => void run('POST', `${API}/versions/${v.id}/${path}`, body, ok);
  const body = (
    <>
      <p className="hint">
        Written by {v.createdBy}, {ist(v.createdAt)}.{v.note && ` “${v.note}”`}
        {v.decidedBy && ` ${v.status === 'rejected' ? 'Turned down' : 'Approved'} by ${v.decidedBy}, ${ist(v.decidedAt!)}: “${v.decisionNote}”.`}
        {v.sales > 0 && ` ${v.sales} booking${v.sales === 1 ? ' is' : 's are'} on this version.`}
      </p>
      <PlanWords config={v.config} />
      {v.counselNeeded && <p className={v.counsel ? 'hint' : 'cc-need'}>{v.counsel ? `Counsel’s review: ${v.counsel.reference}, dated ${day(v.counsel.reviewedOn)}, recorded by ${v.counsel.recordedBy}.` : 'Counsel’s review is not recorded yet. This version cannot be used until it is.'}</p>}
      {changes.length > 0 && (
        <details>
          <summary>Changed since version {before!.versionNo} ({changes.length})</summary>
          <dl className="summary">
            {changes.map((c) => (
              <div key={c.label} className="cc-change">
                <dt>{c.label}</dt>
                <dd>
                  <del>{c.from}</del> <ins>{c.to}</ins>
                </dd>
              </div>
            ))}
          </dl>
        </details>
      )}
      <details>
        <summary>All settings</summary>
        <dl className="summary">
          {planFacts(v.config).map(([k, w]) => (
            <div key={k} className="cc-change">
              <dt>{k}</dt>
              <dd>{w}</dd>
            </div>
          ))}
        </dl>
      </details>
      {(write || approve) && (
        <p className="row-actions">
          {v.status === 'draft' && write && (
            <button type="button" className="small secondary" aria-expanded={edit} onClick={() => setEdit(!edit)}>
              {edit ? 'Close the editor' : 'Edit'}
            </button>
          )}
          <button type="button" className="small secondary" aria-expanded={try_} onClick={() => setTry(!try_)}>
            {try_ ? 'Close the preview' : 'Preview'}
          </button>
          {v.status === 'draft' && write && (
            <button type="button" className="small" disabled={busy || !v.simulated} onClick={() => post('submit', {}, 'Submitted. Another person decides it.')}>
              Submit for approval
            </button>
          )}
          {v.status === 'draft' && write && !v.simulated && <small>Run a preview of these settings first.</small>}
        </p>
      )}
      {edit && v.status === 'draft' && (
        <PlanEditor
          start={v.config}
          button="Save the draft"
          busy={busy}
          onSave={async (config, note) => {
            if (await run('PUT', `${API}/versions/${v.id}`, { config, note }, 'Draft saved.')) setEdit(false);
          }}
        />
      )}
      {try_ && <Tried v={v} run={run} />}
      {v.status === 'submitted' &&
        (approve && !mine ? (
          <div className="cc-decide">
            <NoteAction label="Approve" placeholder="What you checked" busy={busy} onSend={(note) => post('decision', { approve: true, note }, 'Approved. It pays nobody until it is assigned.')} />
            <NoteAction label="Turn down" placeholder="Why" busy={busy} onSend={(note) => post('decision', { approve: false, note }, 'Turned down.')} />
          </div>
        ) : (
          <p className="hint">Waiting for another person with the right to approve plans.</p>
        ))}
      {approve && !mine && v.counselNeeded && !v.counsel && (v.status === 'submitted' || v.status === 'approved') && (
        <details>
          <summary>Record counsel&apos;s review</summary>
          <form
            className="row-actions"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              post('counsel', { reference: f.get('reference'), reviewedOn: f.get('reviewedOn') }, 'Counsel’s review recorded.');
            }}
          >
            <input name="reference" required minLength={5} maxLength={500} placeholder="Who reviewed it, and the letter or file" aria-label="Counsel's review: who and which letter" />
            <input name="reviewedOn" type="date" required aria-label="Date of counsel's review" />
            <button type="submit" className="small" disabled={busy}>
              Record
            </button>
          </form>
          <p className="hint">Record only a written review of these exact settings. Your name and the time are kept with it.</p>
        </details>
      )}
      {approve && v.status === 'approved' && (
        <details>
          <summary>Retire this version</summary>
          <NoteAction label="Retire" danger busy={busy} onSend={(reason) => post('retire', { reason }, 'Retired. Bookings already made keep it.')} />
        </details>
      )}
    </>
  );
  const head = (
    <>
      Version {v.versionNo} <span className={`tag${v.status === 'approved' ? ' live' : ''}`}>{PLAN_VERSION_STATUS_WORDS[v.status]}</span>
    </>
  );
  return first ? (
    <article className="cc-version" data-testid="version">
      <h3>{head}</h3>
      {body}
    </article>
  ) : (
    <details className="cc-version">
      <summary>{head}</summary>
      {body}
    </details>
  );
}

/** The preview of a saved version, and the same version over the bookings of the last months. */
function Tried({ v, run }: { v: PlanVersion; run: Run }) {
  const [days, setDays] = useState('90');
  const [r, setR] = useState<ReplayResult | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Preview config={v.config} versionId={v.id} onDone={() => void run('GET', API, undefined, 'Preview done. Nothing was awarded.')} />
      <section className="cc-preview" aria-label="Over past bookings">
        <h4>Over past bookings</h4>
        <p className="hint">What this version would cost on every credited booking of the last days, as if each is paid and travelled. A sale counts in the month its trip ends. Nothing is awarded.</p>
        <div className="row-actions">
          <label>
            Days
            <input className="tiny" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} />
          </label>
          <button
            type="button"
            className="small secondary"
            disabled={busy || !/^\d{1,3}$/.test(days)}
            onClick={async () => {
              setBusy(true);
              const x = await api('POST', `${API}/replay`, { versionId: v.id, days: Number(days) });
              setBusy(false);
              setError(x.ok ? '' : message(x));
              if (x.ok) setR(x.data);
            }}
          >
            Work it out
          </button>
        </div>
        <div aria-live="polite">
          {error && <p className="error">{error}</p>}
          {r && (
            <dl className="summary">
              <dt>Bookings</dt>
              <dd>
                {r.bookings}
                {r.withoutCosts > 0 && ` (${r.withoutCosts} more have no recorded costs and are left out)`}
              </dd>
              <dt>Sale value</dt>
              <dd>{rupees(r.saleValue)}</dd>
              <dt>Contribution</dt>
              <dd>
                {rupees(r.contribution)}
                {r.negative > 0 && ` (${r.negative} booking${r.negative === 1 ? '' : 's'} at or below zero)`}
              </dd>
              <dt>Awards</dt>
              <dd>{rupees(r.awards)}</dd>
              <dt>Company keeps</dt>
              <dd>{rupees(r.companyKeeps)}</dd>
              <dt>Members</dt>
              <dd>{r.members.length ? r.members.map((m) => `${m.name}${m.memberId ? ` (${m.memberId})` : ''}: ${rupees(m.amount)}`).join('; ') : 'None'}</dd>
            </dl>
          )}
        </div>
      </section>
    </>
  );
}
