/**
 * Suppliers page (0.23.0, DEC-33): supplier records, departure manifests (who travels, rooms, confirmations) and
 * supplier recoveries after cancellations.
 * Must never: be the only check on access (the API decides); supplier records never reach Customers.
 */
import { StaffNav } from '../../../components/StaffNav';
import { SupplierDesk } from '../../../components/SupplierDesk';
import { requireStaff } from '../../../lib/staff';
import { manifestDepartures, recoveries, suppliersList } from '../../../lib/session';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Suppliers · Connect369' };

export default async function SuppliersAdmin() {
  const account = await requireStaff('/admin/suppliers', ['suppliers.read']);
  const [list, deps, rec] = await Promise.all([suppliersList(), manifestDepartures(), recoveries()]);
  return (
    <main className="dash">
      <StaffNav account={account} current="suppliers" />
      <h1>Suppliers</h1>
      <p>Hotels, transport, local operators and guides; the manifest for each departure; and money to recover from suppliers after cancellations.</p>
      <SupplierDesk suppliers={list ?? []} departures={deps ?? []} recoveries={rec ?? []} can={account.permissions ?? []} />
    </main>
  );
}
