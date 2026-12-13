import Link from 'next/link';
import { DashboardHeader, LivePanel, PlannedPanels } from '../../components/Panels';
import { openWorkspace } from '../../lib/guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Customer dashboard · Connect369' };

export default async function CustomerDashboard() {
  const { account, ws, preview } = await openWorkspace('customer');
  return (
    <main className="dash">
      <DashboardHeader ws={ws} preview={preview} />
      <div className="grid">
        <LivePanel title="Your profile">
          <p>
            {account.displayName}
            <br />
            {account.email}
          </p>
          <Link href="/account">Account details</Link>
        </LivePanel>
        <PlannedPanels panels={ws.planned} />
      </div>
    </main>
  );
}
