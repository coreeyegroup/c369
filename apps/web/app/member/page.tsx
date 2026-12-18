/**
 * Member dashboard. 0.21.0 (DEC-31): a welcome and the Member's own share link. 0.22.0 (DEC-32): "My trips" and
 * "My business". 0.24.0 (DEC-34, build plan Phase 4): membership and agreement, the link and Member ID (and an invite
 * link while switched on), credited bookings with masked customers and their eligibility, an earnings summary in
 * states (estimated, eligible, on hold, not eligible), monthly statements, payouts (not open yet), KYC and questions.
 * Must never: show a customer's name, contact or booking reference to a Member, promise or estimate income, show an
 * amount as payable, or treat recruiting or introducing Members as a sale.
 * Consumers: Members (role member).
 */
import Link from 'next/link';
import { BOOKING_STATUS_WORDS, ELIGIBILITY_WORDS, ATTRIBUTION_SOURCE_WORDS, ENROLMENT_STATUS_WORDS, DISPUTE_SUBJECT_WORDS, rupees, type BookingStatus } from '@c369/contracts';
import { DashboardHeader, LivePanel, PlannedPanels } from '../../components/Panels';
import { ShareLink } from '../../components/ShareLink';
import { AcceptAgreement, DisputeForm, KycForm, ResignForm } from '../../components/ProgrammeForms';
import { openWorkspace } from '../../lib/guard';
import { memberSales, myBookings, myDisputes, myShare, programmeMe } from '../../lib/session';
import { day, ist } from '../../lib/format';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Member dashboard · Connect369' };

const month = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export default async function MemberDashboard() {
  const { account, ws, preview } = await openWorkspace('member');
  const isMember = account.roles.includes('member');
  const [share, bookings, me, sales, disputes] = await Promise.all([
    isMember ? myShare() : null, myBookings(), programmeMe(), isMember ? memberSales() : null, isMember ? myDisputes() : null,
  ]);
  const trips = (bookings ?? []).slice().sort((a, b) => b.startDate.localeCompare(a.startDate));
  const enrolment = me?.member.enrolment ?? null;
  const agreement = me?.member.agreement;
  const sum = sales?.summary;
  return (
    <main className="dash th">
      <DashboardHeader ws={ws} preview={preview} />
      <nav className="member-tabs" aria-label="Member area">
        <a href="#trips">My trips</a>
        <a href="#business">My business</a>
        <a href="#questions">Questions</a>
      </nav>
      <section id="trips" aria-labelledby="trips-title">
        <h2 id="trips-title">My trips</h2>
        {trips.length ? (
          trips.map((b) => (
            <article className="m-trip" key={b.id}>
              <div>
                <h3>{b.tourTitle}</h3>
                <p>
                  {day(b.startDate)} to {day(b.endDate)} · {b.seats} {b.seats === 1 ? 'traveller' : 'travellers'} · {b.category === 'international' ? 'International' : 'India'} · Booking {b.reference}
                </p>
              </div>
              <div className="r">
                <span className={`tag${b.status === 'confirmed' ? ' ok' : b.status === 'pending_confirmation' || b.status === 'held' ? ' wait' : ''}`}>{BOOKING_STATUS_WORDS[b.status]}</span>
                <Link className="more" href={`/booking/${b.reference}`}>
                  Booking details
                </Link>
              </div>
            </article>
          ))
        ) : (
          <p className="soft">
            No trips booked with this account yet. <Link href="/tours">Find a trip</Link>
          </p>
        )}
      </section>
      <h2 id="business">My business</h2>
      <div className="grid">
        <LivePanel title="Membership and agreement">
          <p data-testid="member-status">
            {isMember && enrolment ? `${ENROLMENT_STATUS_WORDS[enrolment.status]}${account.memberId ? ` · Member ID ${account.memberId}` : ''}` : 'Not a Member.'}
          </p>
          {enrolment?.status === 'suspended' && <p className="banner">Your membership is suspended. New bookings are not credited to you while it lasts. Ask us below why.</p>}
          {agreement && (
            <>
              <p>
                <Link href={`/${agreement.slug}`}>{agreement.title}</Link>, version {agreement.versionNo}
                {agreement.effectiveDate ? ` (from ${day(agreement.effectiveDate)})` : ''}.{' '}
                {agreement.current ? `Accepted on ${ist(agreement.acceptedAt!)}.` : agreement.acceptedVersionNo !== null ? `You accepted version ${agreement.acceptedVersionNo}; a newer version is published.` : 'Not yet accepted.'}
              </p>
              {isMember && !agreement.current && <AcceptAgreement programme="member" versionNo={agreement.versionNo} title={agreement.title} />}
            </>
          )}
          {me?.member.sponsor && (
            <p>
              Introduced by {me.member.sponsor.name} ({me.member.sponsor.memberId}). Introducing people never earns anything; it only records who helped you start.
            </p>
          )}
          {isMember && <ResignForm programme="member" />}
        </LivePanel>
        {share && (
          <LivePanel title="Your link and Member ID" wide>
            <p className="welcome">
              Welcome, {account.displayName.split(' ')[0]}. Connect369 grows the way good journeys always have: one person tells another. Send your link to people
              you would travel with, or use the share buttons on any journey while you are signed in.
            </p>
            <ShareLink path={share.path} />
            <ul className="share-facts">
              <li>The people you share with pay the same price as everyone else and get the same care. They never need to join anything.</li>
              <li>
                A traveller can also give your Member ID <strong>{account.memberId}</strong> when booking. A Member ID given at checkout comes first; otherwise the latest link they opened within {share.windowDays} days counts. Each booking is credited to one Member only.
              </li>
              <li>A booking you make for yourself is recorded, but never counts for you.</li>
              <li>Any earning follows the published Member Program rules and only ever comes from a verified sale. Nothing is paid for signing anyone up.</li>
            </ul>
            <p data-testid="share-counts">
              Bookings that followed your link: <strong>{share.bookings}</strong> ({share.confirmed} confirmed).
            </p>
            {me?.member.inviteCode && (
              <p>
                Someone wants to become a Member themselves? They can join free at <code>/member/join?by={me.member.inviteCode}</code>. Introducing a Member earns you nothing.
              </p>
            )}
            <p>
              <Link href="/tours">Find a journey to share</Link>
            </p>
          </LivePanel>
        )}
        {sales && sum && (
          <>
            <LivePanel title="Earnings" wide>
              <p>
                Each credited booking moves through these states. <strong>Estimated</strong>: booked, not yet complete. <strong>Eligible</strong>: paid in full, travelled and {sales.holdDays} days past the trip&apos;s end.
                Amounts are worked out by the approved commission plan, which is not published yet, so nothing here is payable.
              </p>
              <dl className="facts" data-testid="earnings-summary">
                {(['estimated', 'eligible', 'held', 'not_eligible'] as const).map((k) => (
                  <div key={k}>
                    <dt>{ELIGIBILITY_WORDS[k]}</dt>
                    <dd>
                      {sum[k].count} {sum[k].count === 1 ? 'booking' : 'bookings'} · sale value {rupees(sum[k].basis)}
                    </dd>
                  </div>
                ))}
              </dl>
            </LivePanel>
            <LivePanel title="Credited bookings" wide>
              {sales.sales.length === 0 ? (
                <p className="empty">No bookings are credited to you yet. When a traveller books after opening your link, or gives your Member ID, it appears here.</p>
              ) : (
                <div className="table-scroll">
                  <table className="accounts" data-testid="credited-bookings">
                    <thead>
                      <tr>
                        <th scope="col">Journey</th>
                        <th scope="col">Dates</th>
                        <th scope="col">Traveller</th>
                        <th scope="col">How</th>
                        <th scope="col">Booking</th>
                        <th scope="col">State</th>
                        <th scope="col">Sale value</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sales.sales.map((s) => (
                        <tr key={s.id}>
                          <td>{s.tourTitle}</td>
                          <td>
                            {day(s.startDate)} to {day(s.endDate)}
                          </td>
                          <td>
                            {s.customer} · {s.travellers} {s.travellers === 1 ? 'person' : 'people'}
                          </td>
                          <td>{s.selfPurchase ? 'Your own booking' : ATTRIBUTION_SOURCE_WORDS[s.source]}</td>
                          <td>{BOOKING_STATUS_WORDS[s.bookingStatus as BookingStatus] ?? s.bookingStatus}</td>
                          <td>
                            <span className={`tag${s.state === 'eligible' ? ' ok' : s.state === 'estimated' ? ' wait' : ''}`}>{ELIGIBILITY_WORDS[s.state]}</span>
                            <br />
                            <small>{s.reason}</small>
                          </td>
                          <td>{rupees(s.basis)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="hint">Traveller names, contacts and booking references stay private; you see initials only.</p>
            </LivePanel>
            <LivePanel title="Statements and payouts" wide>
              {sales.statements.length === 0 ? (
                <p className="empty">Your first monthly statement appears when a booking is credited to you.</p>
              ) : (
                <div className="table-scroll">
                  <table className="accounts">
                    <thead>
                      <tr>
                        <th scope="col">Month credited</th>
                        <th scope="col">Bookings</th>
                        <th scope="col">Estimated</th>
                        <th scope="col">Eligible</th>
                        <th scope="col">On hold</th>
                        <th scope="col">Not eligible</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sales.statements.map((m) => (
                        <tr key={m.month}>
                          <td>{month(m.month)}</td>
                          <td>{m.credited}</td>
                          <td>{rupees(m.estimated.basis)}</td>
                          <td>{rupees(m.eligible.basis)}</td>
                          <td>{rupees(m.held.basis)}</td>
                          <td>{rupees(m.notEligible.basis)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p>
                <strong>Payouts:</strong> none yet. Payouts open once a commission plan is approved and published, and need verified KYC.
              </p>
              {me?.settings.kycCollection && (
                <>
                  <h3>KYC</h3>
                  {me.kyc ? (
                    <p>
                      PAN ending {me.kyc.panLast4}: {me.kyc.status === 'verified' ? 'verified' : me.kyc.status === 'submitted' ? 'waiting for our check' : `not accepted${me.kyc.note ? ` (${me.kyc.note})` : ''}; please send it again`}.
                    </p>
                  ) : (
                    <p>Not given yet. We need your PAN before any payout.</p>
                  )}
                  {(!me.kyc || me.kyc.status === 'rejected') && <KycForm />}
                </>
              )}
            </LivePanel>
          </>
        )}
        <PlannedPanels panels={ws.planned} />
      </div>
      {isMember && (
        <section id="questions" aria-label="Questions and disputes" className="panel live wide">
          <h2>Questions and disputes</h2>
          <p>Ask about a credit, a booking you think is missing, or why a sale is not eligible. A person other than the one who decided answers you here.</p>
          {(disputes ?? []).length > 0 && (
            <ul className="plain">
              {disputes!.map((d) => (
                <li key={d.id}>
                  <strong>
                    {d.number} · {DISPUTE_SUBJECT_WORDS[d.subject]}
                  </strong>{' '}
                  ({d.status === 'open' ? 'waiting for an answer' : d.status}) · {ist(d.createdAt)}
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
          <DisputeForm programme="member" sales={(sales?.sales ?? []).map((s) => ({ id: s.id, label: `${s.tourTitle}, ${day(s.startDate)}, ${s.customer}` }))} />
        </section>
      )}
    </main>
  );
}
