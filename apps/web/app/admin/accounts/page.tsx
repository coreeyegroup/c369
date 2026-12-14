/**
 * Accounts (0.8.0, split from the Admin dashboard): find, create and change accounts and roles. Opens for anyone
 * with access.users.read; each control follows its own permission and the API decides every change.
 * Must never: be the only check on who may change accounts.
 */
import { AccountsSection } from '../../../components/AdminConsole';
import { StaffNav } from '../../../components/StaffNav';
import { requireStaff } from '../../../lib/staff';
import { searchQuery } from '../../../lib/search';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Accounts · Connect369' };

export default async function AccountsPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const q = searchQuery((await searchParams).q);
  const account = await requireStaff('/admin/accounts', ['access.users.read']);
  return (
    <main className="dash">
      <StaffNav account={account} current="accounts" />
      <h1>Accounts</h1>
      <p>Create accounts for staff, Members and Customers, give and remove roles, and help people who are locked out. Every change needs a reason and goes into the audit log.</p>
      <div className="grid">
        <AccountsSection account={account} search={q} />
      </div>
    </main>
  );
}
