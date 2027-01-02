/**
 * Admin dashboard overview (office staff). From 0.8.0 the sections live on their own pages (gap review item 2):
 * this page shows the staff menu, what needs the person's attention (two-step sign-in, activations), the account
 * summary, one card per area they can open, and the later-phase panels with their phase.
 * Must never: show a card for an area the person cannot open, or decide access (the API decides).
 */
import Link from 'next/link';
import { AccessStatus } from '../../components/AccessStatus';
import { AccountSummaryStats } from '../../components/AdminConsole';
import { DashboardHeader, PlannedPanels } from '../../components/Panels';
import { StaffNav, staffAreas, type StaffArea } from '../../components/StaffNav';
import { openWorkspace } from '../../lib/guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Admin dashboard · LinkUp369' };

const ABOUT: Partial<Record<StaffArea, string>> = {
  tours: 'Draft tours with photos and departures, submit them, and publish what someone else submitted.',
  bookings: 'Confirm booking requests, see the emails sent to customers, follow holds and the waitlist, and set booking options.',
  commissions: 'Write, preview and approve commission plans, choose where they apply, record costs, and follow what each sale earned.',
  finance: 'Pay Members and Freelancers with three people, check bank details, read the ledger, record supplier money and close months.',
  accounts: 'Create accounts, give and remove roles, reset passwords and two-step sign-in.',
  access: 'Custom permission sets, access requests waiting for approval, and access settings.',
  website: 'Business name, introduction, contact details and featured tours on the public website.',
  audit: 'Every change with who, when and why, and the list of roles.',
  system: 'Versions, database and every dashboard (software team).',
};

export default async function AdminDashboard() {
  const { account, ws, preview } = await openWorkspace('admin');
  const areas = staffAreas(account).filter((a) => a.id !== 'overview');
  const can = account.permissions ?? [];
  return (
    <main className="dash">
      <DashboardHeader ws={ws} preview={preview} />
      <StaffNav account={account} current="overview" />
      <div className="grid">
        <AccessStatus account={account} />
        {can.includes('access.users.read') && <AccountSummaryStats />}
        <ul className="cards wide-row" aria-label="Staff areas">
          {areas.map((a) => (
            <li key={a.id}>
              <Link href={a.href} className="card">
                <strong>{a.label}</strong>
                <span>{ABOUT[a.id]}</span>
              </Link>
            </li>
          ))}
        </ul>
        {areas.length === 0 && <p className="empty wide-row">Your roles do not include any staff area yet. Ask an administrator.</p>}
        <PlannedPanels panels={ws.planned} />
      </div>
    </main>
  );
}
