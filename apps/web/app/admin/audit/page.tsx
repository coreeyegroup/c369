/**
 * Audit log and role catalogue (0.8.0, split from the Admin dashboard). Read-only.
 * Must never: offer a way to change or delete audit events (the log is append-only).
 */
import { AuditSection, RolesSection } from '../../../components/AdminConsole';
import { StaffNav } from '../../../components/StaffNav';
import { requireStaff } from '../../../lib/staff';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Audit log · Connect369' };

export default async function AuditPage() {
  const account = await requireStaff('/admin/audit', ['audit.read']);
  return (
    <main className="dash">
      <StaffNav account={account} current="audit" />
      <h1>Audit log</h1>
      <p>Every change made by people and by the server command line, newest first, with the reason given. Times are India time.</p>
      <div className="grid">
        <AuditSection limit={100} />
        <RolesSection />
      </div>
    </main>
  );
}
