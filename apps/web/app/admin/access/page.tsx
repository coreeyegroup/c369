/**
 * Access and approvals (0.8.0, split from the Admin dashboard): permission sets, access requests waiting for a second
 * person, current custom access, effective access and the access settings (DEC-15, DEC-16).
 * Must never: approve on the viewer's behalf (the API refuses self-approval and checks every permission).
 */
import { AccessStatus } from '../../../components/AccessStatus';
import { AccessSection } from '../../../components/AdminConsole';
import { StaffNav } from '../../../components/StaffNav';
import { requireStaff } from '../../../lib/staff';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Access and approvals · Connect369' };

export default async function AccessPage() {
  const account = await requireStaff('/admin/access', ['access.sets.read']);
  return (
    <main className="dash">
      <StaffNav account={account} current="access" />
      <h1>Access and approvals</h1>
      <p>Roles come with built-in permission sets. Custom sets and access for a person each need a second person to approve. Approving needs two-step sign-in.</p>
      <div className="grid">
        <AccessStatus account={account} />
        <AccessSection account={account} />
      </div>
    </main>
  );
}
