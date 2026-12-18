/**
 * Freelancers desk (0.24.0, DEC-34, build plan Phase 4): applications and Freelancers, work offered with scope and
 * fee, review of submitted work, fee approval by a second person, and Freelancers' questions.
 * Must never: be the only check on access (the API decides); approved fees are not paid here (Phase 6).
 */
import { FreelancersDesk } from '../../../components/ProgrammeDesk';
import { StaffNav } from '../../../components/StaffNav';
import { requireStaff } from '../../../lib/staff';
import { programmeDisputes, programmePeople, programmeSettings, workFreelancers, workList } from '../../../lib/session';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Freelancers · Connect369' };

export default async function FreelancersAdmin() {
  const account = await requireStaff('/admin/freelancers', ['freelancers.read', 'workorders.create', 'workfees.approve']);
  const can = account.permissions ?? [];
  const [people, work, freelancers, disputes, settings] = await Promise.all([
    can.includes('freelancers.read') ? programmePeople('freelancer') : null,
    workList(),
    can.includes('workorders.create') || can.includes('freelancers.read') ? workFreelancers() : null,
    can.includes('freelancers.read') ? programmeDisputes() : null,
    programmeSettings(),
  ]);
  return (
    <main className="dash">
      <StaffNav account={account} current="freelancers" />
      <h1>Freelancers</h1>
      <p>Freelancer applications, work offered with its scope and fee, review of what was delivered, and fee approval by someone other than the person who offered the work. Fees are paid when payouts open.</p>
      <FreelancersDesk me={account.id} can={can} people={people ?? []} work={work ?? []} freelancers={freelancers ?? []} disputes={disputes ?? []} settings={settings} />
    </main>
  );
}
