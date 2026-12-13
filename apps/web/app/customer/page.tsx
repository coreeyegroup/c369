/**
 * Customer dashboard: bookings, documents and support arrive in Phase 2–4 (listed with their phase).
 * Must never: require or suggest joining any programme to buy.
 */
import { loginLabel } from '@c369/contracts';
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
            {loginLabel(account)}
          </p>
          <Link href="/account">Account details</Link>
        </LivePanel>
        <PlannedPanels panels={ws.planned} />
      </div>
    </main>
  );
}
