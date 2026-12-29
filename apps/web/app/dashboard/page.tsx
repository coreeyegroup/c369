/**
 * Where sign-in lands (0.27.0, DEC-38): someone with only their own area goes straight to it; people with staff or
 * Freelancer access choose a dashboard. Everyone signed in has the Customer area.
 * Must never: send a person past a permission they still have to turn on (AccessStatus shows it here).
 */
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AccessStatus } from '../../components/AccessStatus';
import { requireAccount } from '../../lib/guard';
import { WORKSPACES, canOpen, canPreview } from '../../lib/workspaces';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Dashboards · LinkUp369' };

const STAFF_LATER: Record<string, string> = {
  supplier_operator: 'Supplier desk (Phase 3)',
  support: 'Support cases (Phase 3)',
  plan_author: 'Commission Control Center (Phase 5)',
  finance_preparer: 'Finance (Phase 6)',
  independent_approver: 'Approval queue for plans, refunds and payouts (Phase 5–6)',
  payout_releaser: 'Finance (Phase 6)',
};

export default async function Dashboards() {
  const account = await requireAccount('/dashboard');
  const mine = WORKSPACES.filter((w) => canOpen(w, account.roles, account.permissions));
  const others = WORKSPACES.filter((w) => !canOpen(w, account.roles, account.permissions) && canPreview(w, account.roles));
  const later = [...new Set(account.roles.map((r) => STAFF_LATER[r]).filter(Boolean))];
  const own = mine.every((w) => w.id === 'customer' || w.id === 'member');
  if (own && !others.length && !later.length && !(account.withheld ?? []).length) redirect(account.roles.includes('member') ? '/member' : '/customer');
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
      <p>
        <Link href="/account">Your profile and sign-in</Link>
      </p>
      {later.length > 0 && <p className="note">Your staff workspaces arrive later: {later.join(' · ')}.</p>}
    </main>
  );
}
