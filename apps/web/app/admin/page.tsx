/**
 * Admin dashboard (office staff). Admins manage Customer, Member, Freelancer and staff accounts; Developers can do
 * everything here too; auditors read accounts and the audit log; compliance reads the audit log.
 * Later-phase panels (operations, finance, commission controls) are listed with their phase.
 */
import { AdminConsole } from '../../components/AdminConsole';
import { DashboardHeader, PlannedPanels } from '../../components/Panels';
import { openWorkspace } from '../../lib/guard';
import { searchQuery } from '../../lib/search';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Admin dashboard · Connect369' };

export default async function AdminDashboard({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const q = searchQuery((await searchParams).q);
  const { account, ws, preview } = await openWorkspace('admin');
  return (
    <main className="dash">
      <DashboardHeader ws={ws} preview={preview} />
      <div className="grid">
        <AdminConsole account={account} search={q} />
        <PlannedPanels panels={ws.planned} />
      </div>
    </main>
  );
}
