/**
 * Members desk (0.24.0, DEC-34, build plan Phase 4): enrolments and Members, credited bookings, corrections, holds,
 * KYC, questions and the programme options, each shown to people with the matching permission.
 * Must never: be the only check on access (the API decides).
 */
import { MembersDesk } from '../../../components/ProgrammeDesk';
import { StaffNav } from '../../../components/StaffNav';
import { requireStaff } from '../../../lib/staff';
import { attributions, kycList, programmeDisputes, programmeHolds, programmePeople, programmeSettings } from '../../../lib/session';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Members · LinkUp369' };

const FILTERS = ['conflict', 'unattributed', 'corrections', 'estimated', 'eligible', 'held', 'not_eligible'];

export default async function MembersAdmin({ searchParams }: { searchParams: Promise<{ filter?: string }> }) {
  const account = await requireStaff('/admin/members', ['members.profile.read', 'attribution.read', 'members.kyc.read', 'members.agreement.approve', 'holds.place']);
  const can = account.permissions ?? [];
  const { filter: raw } = await searchParams;
  const filter = FILTERS.includes(String(raw)) ? String(raw) : '';
  const [people, credits, holds, kyc, disputes, settings] = await Promise.all([
    can.includes('members.profile.read') ? programmePeople('member') : null,
    can.includes('attribution.read') ? attributions(filter) : null,
    can.includes('holds.place') || can.includes('compliance.read') || can.includes('attribution.read') ? programmeHolds() : null,
    can.includes('members.kyc.read') ? kycList() : null,
    can.includes('members.profile.read') || can.includes('attribution.read') ? programmeDisputes() : null,
    programmeSettings(),
  ]);
  return (
    <main className="dash">
      <StaffNav account={account} current="members" />
      <h1>Members</h1>
      <p>Member enrolments and agreements, who introduced whom, which Member each booking is credited to and why, holds, KYC and Members&apos; questions. Nothing here pays money: plans and earnings are under Commissions, and payouts under Finance.</p>
      <MembersDesk me={account.id} can={can} people={people ?? []} credits={credits ?? []} filter={filter} holds={holds ?? []} kyc={kyc ?? []} disputes={disputes ?? []} settings={settings} />
    </main>
  );
}
