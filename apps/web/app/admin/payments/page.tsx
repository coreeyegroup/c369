/**
 * Payments page (0.23.0, DEC-33): what needs a person (exceptions with reason and action, approvals inline),
 * recent payments, and reconciliation against the provider's settlement report.
 * Must never: be the only check on who may see or approve money (the API decides).
 */
import { StaffNav } from '../../../components/StaffNav';
import { PaymentsDesk } from '../../../components/PaymentsDesk';
import { requireStaff } from '../../../lib/staff';
import { paymentExceptions, recentPayments, reconciliationRuns } from '../../../lib/session';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Payments · Connect369' };

export default async function PaymentsAdmin() {
  const account = await requireStaff('/admin/payments', ['payments.read', 'refunds.approve', 'bookings.cancel.approve']);
  const can = account.permissions ?? [];
  const [ex, recent, runs] = await Promise.all([paymentExceptions(), can.includes('payments.read') ? recentPayments() : Promise.resolve([]), can.includes('payments.read') ? reconciliationRuns() : Promise.resolve([])]);
  return (
    <main className="dash">
      <StaffNav account={account} current="payments" />
      <h1>Payments</h1>
      <p>
        Everything that needs a person comes first, each with why and what to do. Refunds and cancellations are decided by someone other than the person who asked. Reconcile
        compares our payments and refunds with the payment company&apos;s settlement report.
      </p>
      <PaymentsDesk exceptions={ex} recent={recent} runs={runs} can={can} />
    </main>
  );
}
