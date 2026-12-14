/**
 * Complaints (0.10.0, DEC-20): the grievance queue, open first and soonest due first, with overdue flags.
 * Must never: be reachable without cases.read (the API checks every action again).
 */
import Link from 'next/link';
import { GRIEVANCE_STATUSES, GRIEVANCE_STATUS_WORDS } from '@c369/contracts';
import { GrievanceDesk } from '../../../components/GrievanceDesk';
import { StaffNav } from '../../../components/StaffNav';
import { adminGrievances } from '../../../lib/session';
import { requireStaff } from '../../../lib/staff';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Complaints · Connect369' };

export default async function GrievancesPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const account = await requireStaff('/admin/grievances', ['cases.read']);
  const raw = (await searchParams).status;
  const status = (GRIEVANCE_STATUSES as readonly string[]).includes(raw ?? '') ? raw : undefined;
  const rows = await adminGrievances(status);
  const can = account.permissions ?? [];
  return (
    <main className="dash">
      <StaffNav account={account} current="grievances" />
      <h1>Complaints</h1>
      <p>Complaints from the Grievance page. Acknowledge each within the time shown and resolve it by its date; every note is emailed to the customer.</p>
      <nav className="tabs" aria-label="Complaint status">
        <Link href="/admin/grievances" aria-current={!status ? 'page' : undefined}>
          All
        </Link>
        {GRIEVANCE_STATUSES.map((s) => (
          <Link key={s} href={`/admin/grievances?status=${s}`} aria-current={status === s ? 'page' : undefined}>
            {GRIEVANCE_STATUS_WORDS[s]}
          </Link>
        ))}
      </nav>
      {rows === null ? (
        <p className="error" role="alert">
          Complaints could not be loaded. Please try again.
        </p>
      ) : (
        <GrievanceDesk rows={rows} canAck={can.includes('cases.update')} canResolve={can.includes('cases.close')} />
      )}
    </main>
  );
}
