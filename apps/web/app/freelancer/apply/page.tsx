/**
 * Apply as a Freelancer online (0.24.0, DEC-34, build plan Phase 4): read the published Freelancer agreement, give a
 * short profile and apply; a second person approves. Closed with a plain message while the option is off.
 * Must never: ask for a fee, a deposit, Aadhaar or bank numbers.
 * Consumers: anyone with an account.
 */
import Link from 'next/link';
import { ENROLMENT_STATUS_WORDS } from '@c369/contracts';
import { FreelancerApplyForm } from '../../../components/ProgrammeForms';
import { PageBody } from '../../../components/PageBody';
import { requireAccount } from '../../../lib/guard';
import { programmeMe, sitePage } from '../../../lib/session';
import { withoutPlaceholders } from '../../../lib/site';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Work with us as a Freelancer · Connect369' };

export default async function ApplyFreelancer() {
  await requireAccount('/freelancer/apply', '/sign-in');
  const [me, page] = await Promise.all([programmeMe(), sitePage('freelancer-agreement')]);
  if (!me || !page) {
    return (
      <main className="narrow">
        <p className="error" role="alert">
          This page could not be loaded. Please try again in a minute.
        </p>
      </main>
    );
  }
  const e = me.freelancer.enrolment;
  const body = withoutPlaceholders(page.body);
  return (
    <main className="narrow">
      <h1>Work with us as a Freelancer</h1>
      <p>Freelancers take on specific pieces of work, such as itinerary preparation or supplier follow-up, each with its scope and fee agreed before you start.</p>
      {e && ['applied', 'active', 'suspended'].includes(e.status) ? (
        <p className="banner" role="status">
          {ENROLMENT_STATUS_WORDS[e.status]}. {e.status === 'active' ? <Link href="/freelancer">Open your Freelancer area</Link> : null}
        </p>
      ) : !me.settings.freelancerApplications ? (
        <p className="banner" role="status">
          Applications open soon. If you would like to work with us now, please <Link href="/contact">contact us</Link>.
        </p>
      ) : (
        <>
          <section aria-label="Freelancer agreement" className="agreement">
            <h2>
              {page.title} (version {page.versionNo})
            </h2>
            {body ? <PageBody body={body} /> : <p>The agreement is being finalised. Please contact us before applying.</p>}
          </section>
          {body && <FreelancerApplyForm versionNo={me.freelancer.agreement.versionNo} />}
        </>
      )}
    </main>
  );
}
