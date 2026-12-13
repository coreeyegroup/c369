/**
 * Admin dashboard (office staff). Admins manage Customer, Member, Freelancer and staff accounts; Developers can do
 * everything here too; auditors read accounts and the audit log; compliance reads the audit log.
 * Later-phase panels (operations, finance, commission controls) are listed with their phase.
 */
import { AdminConsole } from '../../components/AdminConsole';
import { DashboardHeader, PlannedPanels } from '../../components/Panels';
import { openWorkspace } from '../../lib/guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Admin dashboard · Connect369' };

export default async function AdminDashboard() {
  const { account, ws, preview } = await openWorkspace('admin');
  return (
    <main className="dash">
      <DashboardHeader ws={ws} preview={preview} />
      <div className="grid">
        <AdminConsole account={account} />
        <PlannedPanels panels={ws.planned} />
      </div>
    </main>
  );
}
