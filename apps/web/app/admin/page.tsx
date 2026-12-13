/**
 * Admin dashboard (office staff). Admins manage Customer, Member, Freelancer and staff accounts; Developers can do
 * everything here too; auditors read accounts and the audit log; compliance reads the audit log.
 * Travel operations (tours and the booking desk) are live from 0.7.0; later-phase panels are listed with their phase.
 */
import { AdminConsole } from '../../components/AdminConsole';
import Link from 'next/link';
import { DashboardHeader, LivePanel, PlannedPanels } from '../../components/Panels';
import { openWorkspace } from '../../lib/guard';
import { searchQuery } from '../../lib/search';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Admin dashboard · Connect369' };

export default async function AdminDashboard({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const q = searchQuery((await searchParams).q);
  const { account, ws, preview } = await openWorkspace('admin');
  const can = account.permissions ?? [];
  return (
    <main className="dash">
      <DashboardHeader ws={ws} preview={preview} />
      <div className="grid">
        {(can.some((p) => p.startsWith('catalog.')) || can.includes('bookings.read')) && (
          <LivePanel title="Travel operations">
            <p>Tours, departures and seats; quotes become holds and booking requests for the desk to confirm.</p>
            <p>
              {can.some((p) => p.startsWith('catalog.')) && <Link href="/admin/tours">Tour catalogue</Link>}
              {can.some((p) => p.startsWith('catalog.')) && can.includes('bookings.read') && ' · '}
              {can.includes('bookings.read') && <Link href="/admin/bookings">Booking desk</Link>}
            </p>
          </LivePanel>
        )}
        <AdminConsole account={account} search={q} />
        <PlannedPanels panels={ws.planned} />
      </div>
    </main>
  );
}
