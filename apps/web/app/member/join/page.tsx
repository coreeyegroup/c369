/**
 * Join the Member Program online (0.24.0, DEC-34, build plan Phase 4). A signed-in person reads the published Member
 * agreement, confirms that joining is free and needs no purchase, names who introduced them (optional) and applies;
 * a second person approves while that option is on. Closed with a plain message while the owner keeps online
 * enrolment off (counsel approves the agreement first).
 * Must never: ask for a fee, a purchase, Aadhaar or bank numbers, or promise or estimate income.
 * Consumers: anyone with an account (customers), linked from the Member Program page.
 */
import Link from 'next/link';
import { ENROLMENT_STATUS_WORDS } from '@c369/contracts';
import { JoinForm } from '../../../components/ProgrammeForms';
import { PageBody } from '../../../components/PageBody';
import { requireAccount } from '../../../lib/guard';
import { programmeMe, sitePage } from '../../../lib/session';
import { withoutPlaceholders } from '../../../lib/site';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Join the Member Program · Connect369' };

export default async function JoinMembers({ searchParams }: { searchParams: Promise<{ by?: string }> }) {
  const { by } = await searchParams;
  const invite = /^[a-z0-9]{8}$/.test(String(by ?? '')) ? String(by) : '';
  await requireAccount(`/member/join${invite ? `?by=${invite}` : ''}`, '/sign-in');
  const [me, page] = await Promise.all([programmeMe(), sitePage('member-agreement')]);
  if (!me || !page) {
    return (
      <main className="narrow">
        <p className="error" role="alert">
          This page could not be loaded. Please try again in a minute.
        </p>
      </main>
    );
  }
  const e = me.member.enrolment;
  const body = withoutPlaceholders(page.body);
  return (
    <main className="narrow">
      <h1>Join the Member Program</h1>
      <p>
        Members recommend Connect369 journeys to people they know. Joining is free, there is nothing to buy, and you can leave at any time. Read how it works on the{' '}
        <Link href="/member-program">Member Program page</Link>.
      </p>
      {e && ['applied', 'active', 'suspended'].includes(e.status) ? (
        <p className="banner" role="status" data-testid="join-status">
          {ENROLMENT_STATUS_WORDS[e.status]}. {e.status === 'active' ? <Link href="/member">Open your Member area</Link> : null}
        </p>
      ) : !me.settings.memberEnrolment ? (
        <p className="banner" role="status" data-testid="join-closed">
          Online enrolment opens soon. If you would like to join now, please <Link href="/contact">contact us</Link>.
        </p>
      ) : (
        <>
          {e?.status === 'rejected' && <p className="banner">Your earlier application was not approved{e.decisionNote ? `: ${e.decisionNote}` : ''}. You may apply again.</p>}
          <section aria-label="Member agreement" className="agreement">
            <h2>
              {page.title} (version {page.versionNo})
            </h2>
            {body ? <PageBody body={body} /> : <p>The agreement is being finalised. Please contact us before joining.</p>}
          </section>
          {body && <JoinForm versionNo={me.member.agreement.versionNo} sponsorAllowed={me.settings.sponsorAtEnrolment} invite={me.settings.inviteLinks ? invite : ''} />}
        </>
      )}
    </main>
  );
}
