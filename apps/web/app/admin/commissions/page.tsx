/**
 * Commission Control Center page (0.28.0, DEC-39, build plan Phase 5): loads what this person may see and opens the tab in
 * the address.
 * Must never: be the only check on access (the API decides).
 */
import { CommissionDesk, type Tab } from '../../../components/commission/CommissionDesk';
import { StaffNav } from '../../../components/StaffNav';
import { commissionDesk, commissionEarnings } from '../../../lib/session';
import { requireStaff } from '../../../lib/staff';
import { todayIst } from '../../../lib/my-space';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Commissions · LinkUp369' };

export default async function CommissionsAdmin({ searchParams }: { searchParams: Promise<{ tab?: string | string[]; month?: string | string[] }> }) {
  const account = await requireStaff('/admin/commissions', ['plans.read', 'earnings.read']);
  const can = account.permissions ?? [];
  const q = await searchParams;
  const asked = typeof q.month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(q.month) ? q.month : '';
  const [desk, earnings] = await Promise.all([can.includes('plans.read') ? commissionDesk() : null, can.includes('earnings.read') ? commissionEarnings(asked) : null]);
  const tabs: Tab[] = [...(desk ? (['plans', 'assign', ...(desk.margins ? ['costs'] : [])] as Tab[]) : []), ...(earnings ? (['earnings'] as Tab[]) : [])];
  const tab = tabs.find((t) => t === q.tab) ?? tabs[0];
  return (
    <main className="dash">
      <StaffNav account={account} current="commissions" />
      <h1>Commissions</h1>
      <p>Commissions come only from real, completed tour sales. One person writes a plan, its use and the costs; another approves each. Nothing here pays money: that happens under Finance, once a month is closed.</p>
      {tab ? (
        <CommissionDesk me={account.id} can={can} tab={tab} desk={desk} earnings={earnings} month={asked || (earnings?.entries[0]?.month ?? earnings?.months[0]?.month ?? todayIst().slice(0, 7))} />
      ) : (
        <p className="error" role="alert">
          Commissions could not be loaded. Reload the page to try again.
        </p>
      )}
    </main>
  );
}
