/**
 * The sandbox payment page (0.23.0, DEC-33): it stands in for a payment company's hosted page so every payment path
 * can be tried without money. It asks for no card or bank details. The choice goes to the API, which signs it as a
 * provider event and processes it like a real one.
 * Must never: appear when PAYMENT_PROVIDER is not sandbox (the API answers 404), or ask for card details.
 */
import { SandboxPay } from '../../../../components/SandboxPay';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Test payment · Connect369', robots: { index: false, follow: false }, referrer: 'no-referrer' as const };

export default async function SandboxPage({ params }: { params: Promise<{ order: string }> }) {
  const { order } = await params;
  return (
    <main className="narrow">
      <SandboxPay order={order} />
    </main>
  );
}
