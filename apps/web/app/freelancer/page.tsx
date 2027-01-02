/**
 * Freelancer dashboard (0.24.0, DEC-34, build plan Phase 4): onboarding (status, agreement, profile, KYC), the
 * Freelancer's own assignments with scope, fee and due date (accept or decline, submit work, see review notes), fee
 * statements by month, and questions. Fees are approved by a person who did not create the assignment and are kept
 * apart from Member commissions. 0.29.0: bank details and payouts of approved fees.
 * Must never: show another Freelancer's work, traveller contacts, or call a fee paid before the payout says so.
 * Consumers: Freelancers (role freelancer).
 */
import Link from 'next/link';
import { DISPUTE_SUBJECT_WORDS, ENROLMENT_STATUS_WORDS, WORK_STATUS_WORDS, rupees } from '@c369/contracts';
import { DashboardHeader, LivePanel, PlannedPanels } from '../../components/Panels';
import { AcceptAgreement, DisputeForm, FreelancerApplyForm, KycForm, ResignForm, WorkActions } from '../../components/ProgrammeForms';
import { BankDetails, NextPayout, PayoutList } from '../../components/finance/MyPayouts';
import { openWorkspace } from '../../lib/guard';
import { myDisputes, myPayouts, myWork, programmeMe } from '../../lib/session';
import { day, ist } from '../../lib/format';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Freelancer dashboard · LinkUp369' };

const month = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export default async function FreelancerDashboard() {
  const { account, ws, preview } = await openWorkspace('freelancer');
  const isFreelancer = account.roles.includes('freelancer');
  const [me, work, disputes, pay] = await Promise.all([programmeMe(), isFreelancer ? myWork() : null, isFreelancer ? myDisputes() : null, isFreelancer ? myPayouts() : null]);
  const e = me?.freelancer.enrolment ?? null;
  const a = me?.freelancer.agreement;
  const list = work?.assignments ?? [];
  const open = list.filter((w) => ['offered', 'in_progress', 'submitted', 'revision'].includes(w.status));
  const closed = list.filter((w) => !open.includes(w));
  return (
    <main className="dash">
      <DashboardHeader ws={ws} preview={preview} />
      <div className="grid">
        <LivePanel title="Onboarding">
          <p data-testid="freelancer-status">{isFreelancer && e ? ENROLMENT_STATUS_WORDS[e.status] : 'Not a Freelancer.'}</p>
          {a && (
            <>
              <p>
                <Link href={`/${a.slug}`}>{a.title}</Link>, version {a.versionNo}. {a.current ? `Accepted on ${ist(a.acceptedAt!)}.` : 'Not yet accepted.'}
              </p>
              {isFreelancer && !a.current && <AcceptAgreement programme="freelancer" versionNo={a.versionNo} title={a.title} />}
            </>
          )}
          {isFreelancer && (
            <details>
              <summary>Your profile</summary>
              <FreelancerApplyForm versionNo={a?.versionNo ?? 0} profile={e?.profile} edit />
            </details>
          )}
          {me?.settings.kycCollection && isFreelancer && (
            <>
              <h3>KYC</h3>
              {me.kyc ? <p>PAN ending {me.kyc.panLast4}: {me.kyc.status === 'verified' ? 'verified' : me.kyc.status === 'submitted' ? 'waiting for our check' : 'not accepted; please send it again'}.</p> : <p>Not given yet. We need your PAN before any fee is paid.</p>}
              {(!me.kyc || me.kyc.status === 'rejected') && <KycForm />}
            </>
          )}
          {isFreelancer && <ResignForm programme="freelancer" />}
        </LivePanel>
        <LivePanel title="Assignments" wide>
          {open.length === 0 ? (
            <p className="empty">No open assignments. When we offer you work, it appears here with its scope, fee and due date.</p>
          ) : (
            open.map((w) => (
              <article className="m-trip" key={w.id} data-testid="assignment">
                <div>
                  <h3>
                    {w.number} · {w.title}
                  </h3>
                  <p style={{ whiteSpace: 'pre-wrap' }}>{w.scope}</p>
                  <p>
                    Fee {rupees(w.fee)}
                    {w.test ? ' (a trial: test money, never paid)' : ''}
                    {w.dueDate ? ` · due ${day(w.dueDate)}` : ''}
                    {w.tourTitle ? ` · for ${w.tourTitle}` : ''}
                  </p>
                  {w.events
                    .filter((x) => x.kind === 'revision' || x.kind === 'scope_changed')
                    .slice(-1)
                    .map((x) => (
                      <p key={x.at}>
                        <em>
                          {x.kind === 'revision' ? 'Changes asked' : 'Scope changed'}: {x.note}
                        </em>
                      </p>
                    ))}
                  <WorkActions w={w} />
                </div>
                <div className="r">
                  <span className={`tag${w.status === 'submitted' ? ' wait' : ''}`}>{WORK_STATUS_WORDS[w.status]}</span>
                </div>
              </article>
            ))
          )}
        </LivePanel>
        <LivePanel title="Fee statements" wide>
          {(work?.statements ?? []).length === 0 ? (
            <p className="empty">No accepted work yet.</p>
          ) : (
            <div className="table-scroll">
              <table className="accounts" data-testid="fee-statements">
                <thead>
                  <tr>
                    <th scope="col">Month</th>
                    <th scope="col">Fees approved</th>
                    <th scope="col">Waiting for approval</th>
                  </tr>
                </thead>
                <tbody>
                  {work!.statements.map((s) => (
                    <tr key={s.month}>
                      <td>{month(s.month)}</td>
                      <td>
                        {s.approved} · {rupees(s.total)}
                      </td>
                      <td>
                        {s.waiting} · {rupees(s.waitingTotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="hint">Approved fees are paid in payout batches; see Payouts below. Work fees are separate from any Member commission.</p>
          {closed.length > 0 && (
            <details>
              <summary>Earlier assignments ({closed.length})</summary>
              <ul className="plain">
                {closed.map((w) => (
                  <li key={w.id}>
                    {w.number} · {w.title} · {rupees(w.fee)} · {WORK_STATUS_WORDS[w.status]}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </LivePanel>
        {pay && (
          <LivePanel title="Payouts" wide>
            <NextPayout data={pay} programme="freelancer" />
            <h3>Your bank details</h3>
            <BankDetails data={pay} />
            <h3>Payouts so far</h3>
            <PayoutList data={pay} programme="freelancer" />
          </LivePanel>
        )}
        {isFreelancer && (
          <LivePanel title="Questions and disputes" wide>
            {(disputes ?? []).length > 0 && (
              <ul className="plain">
                {disputes!.map((d) => (
                  <li key={d.id}>
                    <strong>
                      {d.number} · {DISPUTE_SUBJECT_WORDS[d.subject]}
                      {d.assignmentNumber ? ` (${d.assignmentNumber})` : ''}
                    </strong>{' '}
                    ({d.status === 'open' ? 'waiting for an answer' : d.status})
                    <br />
                    {d.message}
                    {d.answer && (
                      <>
                        <br />
                        <em>Answer: {d.answer}</em>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <DisputeForm programme="freelancer" assignments={list.map((w) => ({ id: w.id, label: `${w.number} · ${w.title}` }))} />
          </LivePanel>
        )}
        <PlannedPanels panels={ws.planned} />
      </div>
    </main>
  );
}
