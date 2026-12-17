'use client';
/**
 * Staff desks for the Member and Freelancer programmes (0.24.0, DEC-34, build plan Phase 4).
 * MembersDesk: enrolments to approve, Members (status, sponsor, agreement, KYC), entering an enrolment for an existing
 * account, credited bookings with their candidates, conflicts and eligibility, corrections (asked by one person,
 * decided by another), compliance holds, KYC checks, questions and the programme options.
 * FreelancersDesk: applications, Freelancers, assignments (offer, change scope or fee, review work, approve the fee,
 * cancel) and Freelancer questions.
 * Buttons show only for people with the permission; the API checks every action and every separation-of-duties rule.
 * Must never: decide access, show a full PAN without the audited reveal, or offer to pay anything.
 * Consumers: /admin/members, /admin/freelancers.
 */
import { useRouter } from 'next/navigation';
import { useState, type FormEvent, type ReactNode } from 'react';
import {
  ATTRIBUTION_SOURCE_WORDS, DISPUTE_SUBJECT_WORDS, ELIGIBILITY_WORDS, ENROLMENT_STATUS_WORDS, PROGRAMME_SETTING_KEYS, PROGRAMME_SETTING_LABELS, WORK_STATUS_WORDS, rupees,
  type AttributionRow, type Dispute, type HoldRow, type ProgrammeSettingKey, type ProgrammeSettings, type StaffMember, type WorkAssignment,
} from '@c369/contracts';
import { api, message } from './api';
import { day, ist } from '../lib/format';
import type { FreelancerPick, KycRow } from '../lib/session';

function useRun() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  async function run(method: string, url: string, body: unknown, ok: string): Promise<any> {
    setBusy(true);
    setError('');
    setDone('');
    const r = await api(method, url, body);
    setBusy(false);
    if (!r.ok) {
      setError(message(r));
      return null;
    }
    setDone(ok);
    router.refresh();
    return r.data ?? {};
  }
  const status = (
    <div aria-live="polite" className="desk-status">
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
  );
  return { busy, run, status };
}

/** One small form: a text box (reason or note) and a button. */
function NoteAction({ label, placeholder = 'Reason', onSend, busy, extra, danger }: { label: string; placeholder?: string; onSend: (note: string, f: FormData) => void; busy: boolean; extra?: ReactNode; danger?: boolean }) {
  return (
    <form
      className="row-actions"
      onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        onSend(String(f.get('note') ?? ''), f);
      }}
    >
      {extra}
      <input name="note" required minLength={3} maxLength={500} placeholder={placeholder} aria-label={`${label}: ${placeholder}`} />
      <button type="submit" className={`small${danger ? ' danger' : ''}`} disabled={busy}>
        {label}
      </button>
    </form>
  );
}

function Settings({ settings, can, run, busy }: { settings: ProgrammeSettings; can: boolean; run: ReturnType<typeof useRun>['run']; busy: boolean }) {
  return (
    <section aria-label="Programme options">
      <h2>Programme options</h2>
      <p className="hint">Standard values are set; options that wait on counsel or a privacy notice start switched off. Changes are audited{can ? '' : ' and need the “configure settings” permission'}.</p>
      <div className="table-scroll">
        <table className="accounts">
          <tbody>
            {PROGRAMME_SETTING_KEYS.map((k: ProgrammeSettingKey) => (
              <tr key={k}>
                <th scope="row">{PROGRAMME_SETTING_LABELS[k]}</th>
                <td>{typeof settings[k] === 'boolean' ? (settings[k] ? 'Yes' : 'No') : String(settings[k])}</td>
                {can && (
                  <td>
                    <form
                      className="row-actions"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const f = new FormData(e.currentTarget);
                        const raw = String(f.get('value'));
                        void run('PUT', '/api/admin/programme-settings', { key: k, value: typeof settings[k] === 'boolean' ? raw === 'true' : Number(raw), reason: f.get('reason') }, 'Option saved.');
                      }}
                    >
                      {typeof settings[k] === 'boolean' ? (
                        <select name="value" defaultValue={String(settings[k])} aria-label={PROGRAMME_SETTING_LABELS[k]}>
                          <option value="true">Yes</option>
                          <option value="false">No</option>
                        </select>
                      ) : (
                        <input name="value" type="number" defaultValue={Number(settings[k])} className="tiny" aria-label={PROGRAMME_SETTING_LABELS[k]} />
                      )}
                      <input name="reason" required minLength={3} placeholder="Reason" aria-label={`Reason for ${PROGRAMME_SETTING_LABELS[k]}`} />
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
  );
}

function People({ people, programme, me, can, run, busy }: { people: StaffMember[]; programme: 'member' | 'freelancer'; me: string; can: string[]; run: ReturnType<typeof useRun>['run']; busy: boolean }) {
  const [filter, setFilter] = useState<string>('applied');
  const [history, setHistory] = useState<{ who: string; rows: { validFrom: string; source: string; reason: string; sponsor: string | null; sponsorMemberId: string | null; setBy: string | null }[] } | null>(null);
  const approve = can.includes(programme === 'member' ? 'members.agreement.approve' : 'freelancers.manage');
  const suspend = can.includes(programme === 'member' ? 'members.status.suspend' : 'freelancers.manage');
  const sponsor = programme === 'member' && can.includes('members.profile.update');
  const shown = people.filter((p) => !filter || p.status === filter);
  const word = programme === 'member' ? 'Members' : 'Freelancers';
  return (
    <section aria-label={`${word} and applications`}>
      <h2>
        {word} and applications ({people.length})
      </h2>
      <div className="tabs" role="group" aria-label="Show">
        {['applied', 'active', 'suspended', 'rejected', 'resigned', ''].map((s) => (
          <button key={s || 'all'} type="button" className={`small${filter === s ? '' : ' secondary'}`} aria-pressed={filter === s} onClick={() => setFilter(s)}>
            {s ? `${ENROLMENT_STATUS_WORDS[s as StaffMember['status']].split(',')[0]} (${people.filter((p) => p.status === s).length})` : 'All'}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="empty">Nobody here.</p>
      ) : (
        <div className="table-scroll">
          <table className="accounts" data-testid={`${programme}-people`}>
            <thead>
              <tr>
                <th scope="col">Person</th>
                <th scope="col">Status</th>
                <th scope="col">Details</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.enrolmentId}>
                  <td>
                    <strong>{p.displayName}</strong>
                    <br />
                    <small>
                      {p.memberId ? `${p.memberId} · ` : ''}
                      {p.login}
                    </small>
                  </td>
                  <td>
                    {ENROLMENT_STATUS_WORDS[p.status]}
                    <br />
                    <small>
                      {p.via === 'online' ? 'Online' : p.via === 'staff' ? `Entered by ${p.appliedBy ?? 'staff'}` : 'Before online enrolment'} · {ist(p.createdAt)}
                    </small>
                    {p.decisionNote && (
                      <>
                        <br />
                        <small>Note: {p.decisionNote}</small>
                      </>
                    )}
                  </td>
                  <td>
                    <small>
                      Agreement: {p.agreementVersion === null ? 'not accepted' : `version ${p.agreementVersion}`} · KYC: {p.kyc ? `${p.kyc}${p.kycLast4 ? ` (…${p.kycLast4})` : ''}` : 'none'}
                      {programme === 'member' && (
                        <>
                          <br />
                          Sponsor: {p.sponsor ? `${p.sponsor.name} (${p.sponsor.memberId})` : 'none'} · introduced {p.introduced} · credited bookings {p.credited}
                        </>
                      )}
                      {Object.entries(p.profile)
                        .filter(([k, v]) => !['sponsorId', 'sponsorSource'].includes(k) && v !== '' && !(Array.isArray(v) && !v.length))
                        .map(([k, v]) => (
                          <span key={k}>
                            <br />
                            {k}: {Array.isArray(v) ? v.join(', ') : String(v)}
                          </span>
                        ))}
                    </small>
                  </td>
                  <td>
                    {p.status === 'applied' && approve && p.userId !== me && p.appliedById !== me && (
                      <>
                        <NoteAction label="Approve" placeholder="What you checked" busy={busy} onSend={(note) => void run('POST', `/api/admin/enrolments/${p.enrolmentId}/decision`, { approve: true, note }, 'Approved; the role is given.')} />
                        <NoteAction label="Turn down" placeholder="Why" busy={busy} onSend={(note) => void run('POST', `/api/admin/enrolments/${p.enrolmentId}/decision`, { approve: false, note }, 'Turned down.')} />
                      </>
                    )}
                    {p.status === 'applied' && approve && (p.userId === me || p.appliedById === me) && <small>Another person decides this.</small>}
                    {suspend && p.userId !== me && (p.status === 'active' || p.status === 'suspended') && (
                      <NoteAction
                        label={p.status === 'active' ? 'Suspend' : 'Reinstate'}
                        danger={p.status === 'active'}
                        busy={busy}
                        onSend={(reason) => void run('POST', `/api/admin/programme/${programme}/people/${p.userId}/status`, { action: p.status === 'active' ? 'suspend' : 'reinstate', reason }, 'Status changed.')}
                      />
                    )}
                    {sponsor && p.userId !== me && p.status !== 'applied' && (
                      <details>
                        <summary>Sponsor</summary>
                        <NoteAction
                          label="Change sponsor"
                          busy={busy}
                          extra={<input name="sponsorCode" maxLength={20} placeholder="Member ID, empty = none" aria-label="New sponsor Member ID" />}
                          onSend={(reason, f) => void run('POST', `/api/admin/members/${p.userId}/sponsor`, { sponsorCode: String(f.get('sponsorCode') ?? ''), reason }, 'Sponsor recorded from now.')}
                        />
                        <button
                          type="button"
                          className="link"
                          onClick={async () => {
                            const r = await api('GET', `/api/admin/members/${p.userId}/sponsors`);
                            if (r.ok) setHistory({ who: p.displayName, rows: r.data });
                          }}
                        >
                          Sponsor history
                        </button>
                      </details>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {history && (
        <div className="panel" role="dialog" aria-label={`Sponsor history of ${history.who}`}>
          <h3>Sponsor history of {history.who}</h3>
          {history.rows.length === 0 ? (
            <p>No sponsor recorded.</p>
          ) : (
            <ul className="plain">
              {history.rows.map((h, i) => (
                <li key={i}>
                  From {ist(h.validFrom)}: {h.sponsor ? `${h.sponsor} (${h.sponsorMemberId})` : 'no sponsor'} · {h.source}
                  {h.setBy ? ` by ${h.setBy}` : ''} · {h.reason}
                </li>
              ))}
            </ul>
          )}
          <button type="button" className="small secondary" onClick={() => setHistory(null)}>
            Close
          </button>
        </div>
      )}
    </section>
  );
}

function Enrol({ programme, run, busy }: { programme: 'member' | 'freelancer'; run: ReturnType<typeof useRun>['run']; busy: boolean }) {
  return (
    <section aria-label="Enter an enrolment">
      <h2>Enter an enrolment for an existing account</h2>
      <p className="hint">For someone who signed the agreement on paper or with our help. A second person approves it; the person accepts the agreement online at their next sign-in.</p>
      <NoteAction
        label="Enter"
        placeholder="How the agreement was signed"
        busy={busy}
        extra={<input name="login" required minLength={3} placeholder="Email, mobile, Member ID or user ID" aria-label="Their account" />}
        onSend={(note, f) => void run('POST', '/api/admin/enrolments', { login: f.get('login'), programme, note }, 'Enrolment entered; another person approves it.')}
      />
    </section>
  );
}

function Disputes({ disputes, programme, me, canAnswer, run, busy }: { disputes: Dispute[]; programme: 'member' | 'freelancer'; me: string; canAnswer: boolean; run: ReturnType<typeof useRun>['run']; busy: boolean }) {
  const list = disputes.filter((d) => d.programme === programme);
  return (
    <section aria-label="Questions and disputes">
      <h2>Questions and disputes ({list.filter((d) => d.status === 'open').length} open)</h2>
      {list.length === 0 ? (
        <p className="empty">No questions yet.</p>
      ) : (
        <ul className="plain">
          {list.map((d) => (
            <li key={d.id}>
              <strong>
                {d.number} · {DISPUTE_SUBJECT_WORDS[d.subject]}
              </strong>{' '}
              from {d.raisedBy} · {ist(d.createdAt)} · {d.status}
              {d.bookingReference && ` · booking ${d.bookingReference}`}
              {d.assignmentNumber && ` · ${d.assignmentNumber}`}
              <br />
              {d.message}
              {d.answer && (
                <>
                  <br />
                  <em>Answer: {d.answer}</em>
                </>
              )}
              {canAnswer && d.status !== 'closed' && d.raisedById !== me && (
                <NoteAction label="Answer and close" placeholder="Your answer" busy={busy} onSend={(answer) => void run('POST', `/api/admin/programme-disputes/${d.id}/answer`, { answer, close: true }, 'Answered.')} />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function MembersDesk(p: {
  me: string; can: string[]; people: StaffMember[]; credits: AttributionRow[]; filter: string; holds: HoldRow[]; kyc: KycRow[]; disputes: Dispute[]; settings: ProgrammeSettings | null;
}) {
  const router = useRouter();
  const { busy, run, status } = useRun();
  const [pan, setPan] = useState<{ who: string; pan: string } | null>(null);
  const has = (c: string) => p.can.includes(c);
  return (
    <div className="manager">
      {status}
      {has('members.profile.read') && <People people={p.people} programme="member" me={p.me} can={p.can} run={run} busy={busy} />}
      {has('members.enrolment.create') && <Enrol programme="member" run={run} busy={busy} />}
      {has('attribution.read') && (
        <section aria-label="Credited bookings">
          <h2>Credited bookings</h2>
          <p className="hint">Each booking is credited to at most one Member at checkout: a Member ID given by the customer, then the latest shared link, then (if switched on) a repeat booking. Corrections need a second person.</p>
          <div className="tabs" role="group" aria-label="Show">
            {[['', 'All'], ['conflict', 'Conflicts'], ['unattributed', 'Not credited'], ['corrections', 'Corrections waiting'], ['estimated', 'Estimated'], ['eligible', 'Eligible'], ['held', 'On hold'], ['not_eligible', 'Not eligible']].map(([k, label]) => (
              <button key={k || 'all'} type="button" className={`small${p.filter === k ? '' : ' secondary'}`} aria-pressed={p.filter === k} onClick={() => router.push(`/admin/members${k ? `?filter=${k}` : ''}`)}>
                {label}
              </button>
            ))}
          </div>
          {p.credits.length === 0 ? (
            <p className="empty">Nothing here.</p>
          ) : (
            <div className="table-scroll">
              <table className="accounts" data-testid="credits">
                <thead>
                  <tr>
                    <th scope="col">Booking</th>
                    <th scope="col">Credited to</th>
                    <th scope="col">Eligibility</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {p.credits.map((c) => (
                    <tr key={c.bookingId}>
                      <td>
                        <strong>{c.reference}</strong> · {c.tourTitle}
                        <br />
                        <small>
                          {day(c.startDate)} · {c.bookingStatus} · {rupees(c.value)}
                        </small>
                      </td>
                      <td>
                        {c.member ? `${c.member.name} (${c.member.memberId})` : 'Nobody'}
                        <br />
                        <small>
                          {ATTRIBUTION_SOURCE_WORDS[c.source]} · version {c.versionNo}
                          {c.conflict && ' · conflict'}
                          {c.selfPurchase && ' · own purchase'}
                        </small>
                        {c.candidates.length > 0 && (
                          <details>
                            <summary>Candidates</summary>
                            <ul className="plain">
                              {c.candidates.map((x, i) => (
                                <li key={i}>
                                  {x.source}: {x.outcome}
                                  {x.note ? ` (${x.note})` : ''}
                                </li>
                              ))}
                            </ul>
                            {c.history.length > 1 && <p>History: {c.history.map((h) => `v${h.versionNo} ${h.memberName ?? 'nobody'} (${h.source})`).join(' → ')}</p>}
                          </details>
                        )}
                      </td>
                      <td>
                        {c.state ? (
                          <>
                            {ELIGIBILITY_WORDS[c.state]} · {rupees(c.basis ?? 0)}
                            <br />
                            <small>{c.reason}</small>
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>
                        {c.correction ? (
                          <>
                            <small>
                              Correction to {c.correction.toName ?? 'nobody'} asked by {c.correction.requestedBy}: {c.correction.reason}
                            </small>
                            {has('attribution.override.approve') && c.correction.requestedById !== p.me && (
                              <>
                                <NoteAction label="Approve" placeholder="What you checked" busy={busy} onSend={(note) => void run('POST', `/api/admin/attribution-corrections/${c.correction!.id}/decision`, { approve: true, note }, 'Correction approved.')} />
                                <NoteAction label="Refuse" placeholder="Why" busy={busy} onSend={(note) => void run('POST', `/api/admin/attribution-corrections/${c.correction!.id}/decision`, { approve: false, note }, 'Correction refused.')} />
                              </>
                            )}
                          </>
                        ) : (
                          has('attribution.links.manage') && (
                            <details>
                              <summary>Ask for a correction</summary>
                              <NoteAction
                                label="Ask"
                                busy={busy}
                                extra={<input name="to" maxLength={20} placeholder="Member ID, empty = nobody" aria-label="Credit to Member ID" />}
                                onSend={(reason, f) => void run('POST', `/api/admin/attributions/${c.bookingId}/corrections`, { toMemberCode: String(f.get('to') ?? ''), reason }, 'Correction asked; another person decides.')}
                              />
                            </details>
                          )
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
      {(has('holds.place') || has('compliance.read')) && (
        <section aria-label="Holds">
          <h2>Holds on credits ({p.holds.length})</h2>
          <p className="hint">A hold keeps a Member&apos;s credits, or one booking&apos;s, from becoming eligible while you check something (related parties, fake bookings, a complaint).</p>
          <ul className="plain">
            {p.holds.map((h) => (
              <li key={h.id}>
                {h.memberName ? `${h.memberName} (${h.memberId})` : ''}
                {h.bookingReference ? ` booking ${h.bookingReference}` : ''} · {h.reason} · by {h.placedBy}, {ist(h.placedAt)}
                {has('holds.release') && <NoteAction label="Release" placeholder="What you found" busy={busy} onSend={(note) => void run('POST', `/api/admin/programme-holds/${h.id}/release`, { note }, 'Hold released.')} />}
              </li>
            ))}
          </ul>
          {has('holds.place') && (
            <NoteAction
              label="Place hold"
              busy={busy}
              extra={
                <>
                  <input name="memberCode" maxLength={20} placeholder="Member ID" aria-label="Member ID to hold" />
                  <input name="bookingReference" maxLength={20} placeholder="or booking reference" aria-label="Booking reference to hold" />
                </>
              }
              onSend={(reason, f) => void run('POST', '/api/admin/programme-holds', { memberCode: String(f.get('memberCode') ?? ''), bookingReference: String(f.get('bookingReference') ?? ''), reason }, 'Hold placed.')}
            />
          )}
        </section>
      )}
      {has('members.kyc.read') && (
        <section aria-label="KYC">
          <h2>KYC ({p.kyc.filter((k) => k.status === 'submitted').length} to check)</h2>
          {p.kyc.length === 0 ? (
            <p className="empty">No KYC details yet{p.settings && !p.settings.kyc_collection ? ' (collection is switched off)' : ''}.</p>
          ) : (
            <ul className="plain">
              {p.kyc.map((k) => (
                <li key={k.userId}>
                  {k.displayName} {k.memberId ? `(${k.memberId})` : ''} · PAN …{k.panLast4} · {k.nameOnPan} · {k.status} · {ist(k.submittedAt)}
                  {has('members.kyc.approve') && k.status === 'submitted' && k.userId !== p.me && k.submittedById !== p.me && (
                    <>
                      <NoteAction label="Verify" placeholder="What you checked" busy={busy} onSend={(note) => void run('POST', `/api/admin/kyc/${k.userId}/decision`, { approve: true, note }, 'KYC verified.')} />
                      <NoteAction label="Not accepted" placeholder="Why" busy={busy} onSend={(note) => void run('POST', `/api/admin/kyc/${k.userId}/decision`, { approve: false, note }, 'KYC not accepted.')} />
                    </>
                  )}
                  {has('members.kyc.reveal') && (
                    <NoteAction
                      label="Show full PAN"
                      placeholder="Why you need it (audited)"
                      busy={busy}
                      onSend={async (reason) => {
                        const r = await run('POST', `/api/admin/kyc/${k.userId}/reveal`, { reason }, 'Shown; this is in the audit log.');
                        if (r?.pan) setPan({ who: k.displayName, pan: r.pan });
                      }}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
          {pan && (
            <p className="banner" role="status">
              PAN of {pan.who}: <strong>{pan.pan}</strong>{' '}
              <button type="button" className="small secondary" onClick={() => setPan(null)}>
                Hide
              </button>
            </p>
          )}
        </section>
      )}
      {(has('members.profile.read') || has('attribution.read')) && (
        <Disputes disputes={p.disputes} programme="member" me={p.me} canAnswer={['members.profile.update', 'attribution.links.manage', 'attribution.override.approve'].some(has)} run={run} busy={busy} />
      )}
      {p.settings && <Settings settings={p.settings} can={has('system.settings.configure')} run={run} busy={busy} />}
    </div>
  );
}

export function FreelancersDesk(p: { me: string; can: string[]; people: StaffMember[]; work: WorkAssignment[]; freelancers: FreelancerPick[]; disputes: Dispute[]; settings: ProgrammeSettings | null }) {
  const { busy, run, status } = useRun();
  const has = (c: string) => p.can.includes(c);
  const [show, setShow] = useState<'open' | 'all'>('open');
  const list = show === 'open' ? p.work.filter((w) => ['offered', 'in_progress', 'submitted', 'revision', 'completed'].includes(w.status)) : p.work;
  return (
    <div className="manager">
      {status}
      {has('freelancers.read') && <People people={p.people} programme="freelancer" me={p.me} can={p.can} run={run} busy={busy} />}
      {has('freelancers.manage') && <Enrol programme="freelancer" run={run} busy={busy} />}
      {has('workorders.create') && (
        <section aria-label="Offer work">
          <h2>Offer work</h2>
          {p.freelancers.length === 0 ? (
            <p className="empty">No active Freelancers yet.</p>
          ) : (
            <form
              className="stack"
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const f = new FormData(form);
                const ok = await run(
                  'POST',
                  '/api/admin/work',
                  { freelancerId: f.get('freelancerId'), title: f.get('title'), scope: f.get('scope'), fee: Math.round(Number(f.get('fee')) * 100), dueDate: String(f.get('dueDate') ?? ''), bookingReference: String(f.get('bookingReference') ?? '') },
                  'Work offered; the Freelancer accepts or declines it.',
                );
                if (ok) form.reset();
              }}
            >
              <label>
                Freelancer
                <select name="freelancerId" required>
                  {p.freelancers
                    .filter((x) => x.id !== p.me)
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                        {Array.isArray(x.skills) && x.skills.length ? ` · ${(x.skills as string[]).join(', ')}` : ''}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Title <input name="title" required minLength={3} maxLength={120} />
              </label>
              <label>
                Scope (what is to be delivered) <textarea name="scope" required minLength={5} maxLength={4000} rows={3} />
              </label>
              <label>
                Fee (₹) <input name="fee" type="number" min={0} step="0.01" required className="tiny" />
              </label>
              <label>
                Due date (optional) <input name="dueDate" type="date" />
              </label>
              <label>
                Booking reference, if the work is for a booking (optional) <input name="bookingReference" maxLength={20} />
              </label>
              <button type="submit" className="small" disabled={busy}>
                Offer work
              </button>
            </form>
          )}
        </section>
      )}
      <section aria-label="Assignments">
        <h2>Assignments</h2>
        <div className="tabs" role="group" aria-label="Show">
          <button type="button" className={`small${show === 'open' ? '' : ' secondary'}`} aria-pressed={show === 'open'} onClick={() => setShow('open')}>
            Open
          </button>
          <button type="button" className={`small${show === 'all' ? '' : ' secondary'}`} aria-pressed={show === 'all'} onClick={() => setShow('all')}>
            All ({p.work.length})
          </button>
        </div>
        {list.length === 0 ? (
          <p className="empty">Nothing here.</p>
        ) : (
          list.map((w) => (
            <article className="panel" key={w.id} data-testid="work-row">
              <h3>
                {w.number} · {w.title} · {w.freelancerName}
              </h3>
              <p style={{ whiteSpace: 'pre-wrap' }}>{w.scope}</p>
              <p>
                Fee {rupees(w.fee)}
                {w.dueDate ? ` · due ${day(w.dueDate)}` : ''}
                {w.bookingReference ? ` · booking ${w.bookingReference}` : ''} · created by {w.createdBy} · <strong>{WORK_STATUS_WORDS[w.status]}</strong>
              </p>
              <details>
                <summary>History ({w.events.length})</summary>
                <ul className="plain">
                  {w.events.map((e, i) => (
                    <li key={i}>
                      {ist(e.at)} · {e.kind}
                      {e.actor ? ` by ${e.actor}` : ''}
                      {e.note ? `: ${e.note}` : ''}
                      {e.evidence ? ` (evidence: ${e.evidence})` : ''}
                    </li>
                  ))}
                </ul>
              </details>
              {has('freelancers.manage') && w.status === 'submitted' && w.freelancerId !== p.me && (
                <>
                  <NoteAction label="Accept the work" placeholder="What you checked" busy={busy} onSend={(note) => void run('POST', `/api/admin/work/${w.id}/review`, { action: 'complete', note }, 'Work accepted; the fee waits for approval.')} />
                  <NoteAction label="Ask for changes" placeholder="What to change" busy={busy} onSend={(note) => void run('POST', `/api/admin/work/${w.id}/review`, { action: 'revision', note }, 'Changes asked.')} />
                </>
              )}
              {has('workfees.approve') && w.status === 'completed' && (w.createdById === p.me ? <small>Someone other than the creator approves the fee.</small> : (
                <>
                  <NoteAction label={`Approve fee ${rupees(w.fee)}`} placeholder="Note" busy={busy} onSend={(note) => void run('POST', `/api/admin/work/${w.id}/fee`, { approve: true, note }, 'Fee approved (paid when payouts open).')} />
                  <NoteAction label="Refuse fee" placeholder="Why" busy={busy} onSend={(note) => void run('POST', `/api/admin/work/${w.id}/fee`, { approve: false, note }, 'Fee refused.')} />
                </>
              ))}
              {has('workorders.create') && ['offered', 'in_progress', 'revision', 'submitted'].includes(w.status) && (
                <details>
                  <summary>Change scope or fee, or cancel</summary>
                  <form
                    className="stack"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      void run('PUT', `/api/admin/work/${w.id}`, { title: f.get('title'), scope: f.get('scope'), fee: Math.round(Number(f.get('fee')) * 100), dueDate: String(f.get('dueDate') ?? ''), reason: f.get('reason') }, 'Changed; the Freelancer accepts the new terms.');
                    }}
                  >
                    <label>
                      Title <input name="title" required minLength={3} defaultValue={w.title} />
                    </label>
                    <label>
                      Scope <textarea name="scope" required minLength={5} rows={3} defaultValue={w.scope} />
                    </label>
                    <label>
                      Fee (₹) <input name="fee" type="number" min={0} step="0.01" required defaultValue={w.fee / 100} className="tiny" />
                    </label>
                    <label>
                      Due date <input name="dueDate" type="date" defaultValue={w.dueDate ?? ''} />
                    </label>
                    <label>
                      Reason <input name="reason" required minLength={3} />
                    </label>
                    <button type="submit" className="small" disabled={busy}>
                      Save change
                    </button>
                  </form>
                  <NoteAction label="Cancel assignment" danger busy={busy} onSend={(reason) => void run('POST', `/api/admin/work/${w.id}/cancel`, { reason }, 'Cancelled.')} />
                </details>
              )}
            </article>
          ))
        )}
      </section>
      {has('freelancers.read') && <Disputes disputes={p.disputes} programme="freelancer" me={p.me} canAnswer={has('freelancers.manage')} run={run} busy={busy} />}
      {p.settings && <Settings settings={p.settings} can={has('system.settings.configure')} run={run} busy={busy} />}
    </div>
  );
}
