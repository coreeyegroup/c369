/**
 * Finance page (0.29.0, DEC-40, build plan Phase 6): loads what this person may see and opens the tab in the address.
 * Must never: be the only check on access (the API decides).
 */
import { FinanceDesk, type FinanceTab } from '../../../components/finance/FinanceDesk';
import { StaffNav } from '../../../components/StaffNav';
import { ledgerDesk, payoutDesk } from '../../../lib/session';
import { requireStaff } from '../../../lib/staff';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Finance · LinkUp369' };

export default async function FinanceAdmin({ searchParams }: { searchParams: Promise<{ tab?: string | string[]; month?: string | string[] }> }) {
  const account = await requireStaff('/admin/finance', ['payouts.read', 'ledger.read', 'members.kyc.approve']);
  const can = account.permissions ?? [];
  const q = await searchParams;
  const month = typeof q.month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(q.month) ? q.month : '';
  const [pay, books] = await Promise.all([can.includes('payouts.read') || can.includes('members.kyc.approve') ? payoutDesk() : null, can.includes('ledger.read') ? ledgerDesk(month) : null]);
  const tabs: FinanceTab[] = [
    ...(books ? (['checks'] as const) : []), ...(pay && can.includes('payouts.read') ? (['payouts'] as const) : []), ...(pay?.accounts ? (['accounts'] as const) : []),
    ...(books ? (['ledger', 'suppliers', 'months'] as const) : []), ...(pay ? (['settings'] as const) : []),
  ];
  const tab = tabs.find((t) => t === q.tab) ?? tabs[0];
  return (
    <main className="dash">
      <StaffNav account={account} current="finance" />
      <h1>Finance</h1>
      <p>One person prepares a payout, a second approves it and a third releases it. Every amount in the ledger points to the sale, fee or payment it came from.</p>
      {tab ? (
        <FinanceDesk me={account.id} can={can} withheld={(account.withheld ?? []).map((w) => w.code)} tab={tab} pay={pay} books={books} />
      ) : (
        <p className="error" role="alert">
          Finance could not be loaded. Reload the page to try again.
        </p>
      )}
    </main>
  );
}
