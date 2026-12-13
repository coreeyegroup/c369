/**
 * Dashboard home: the dashboards this account can open. Everyone signed in has the Customer dashboard.
 */
import Link from 'next/link';
import { AccessStatus } from '../../components/AccessStatus';
import { requireAccount } from '../../lib/guard';
import { WORKSPACES, canOpen, canPreview } from '../../lib/workspaces';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Dashboards · Connect369' };

const STAFF_LATER: Record<string, string> = {
  booking_operator: 'Travel operations (Phase 2–3)',
  supplier_operator: 'Travel operations (Phase 2–3)',
  support: 'Support cases (Phase 3)',
  plan_author: 'Commission Control Center (Phase 5)',
  finance_preparer: 'Finance (Phase 6)',
  independent_approver: 'Approval queue (Phase 5–6)',
  payout_releaser: 'Finance (Phase 6)',
};

export default async function Dashboards() {
  const account = await requireAccount('/dashboard');
  const mine = WORKSPACES.filter((w) => canOpen(w, account.roles, account.permissions));
  const others = WORKSPACES.filter((w) => !canOpen(w, account.roles, account.permissions) && canPreview(w, account.roles));
  const later = [...new Set(account.roles.map((r) => STAFF_LATER[r]).filter(Boolean))];
  return (
    <main>
      <h1>Hello, {account.displayName}</h1>
      <p>Choose a dashboard.</p>
      <AccessStatus account={account} />
      <ul className="cards">
        {mine.map((w) => (
          <li key={w.id}>
            <Link href={w.path} className="card">
              <strong>{w.title}</strong>
              <span>{w.summary}</span>
            </Link>
          </li>
        ))}
        {others.map((w) => (
          <li key={w.id}>
            <Link href={w.path} className="card preview">
              <strong>{w.title} (preview)</strong>
              <span>You don&apos;t hold this role; you can review its layout.</span>
            </Link>
          </li>
        ))}
      </ul>
      {later.length > 0 && <p className="note">Your staff workspaces arrive later: {later.join(' · ')}.</p>}
    </main>
  );
}
