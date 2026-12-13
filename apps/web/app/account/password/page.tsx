/**
 * Change password. Anyone signed in can use it; someone with a temporary password is sent here before anything else.
 * Must never: be reachable signed out (it redirects to sign-in).
 */
import { redirect } from 'next/navigation';
import { ChangePasswordForm } from '../../../components/ChangePasswordForm';
import { safeNext } from '../../../lib/safe-next';
import { currentAccount } from '../../../lib/session';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Change password · Connect369' };

export default async function ChangePassword({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const raw = (await searchParams).next;
  const next = safeNext(Array.isArray(raw) ? raw[0] : raw, '/account');
  const account = await currentAccount();
  if (!account) redirect(`/sign-in?next=${encodeURIComponent('/account/password')}`);
  return (
    <main className="narrow">
      <h1>{account.mustChangePassword ? 'Set your own password' : 'Change password'}</h1>
      {account.mustChangePassword && (
        <p className="banner" role="status" data-testid="temporary-password">
          You signed in with a temporary password. Choose your own to continue.
        </p>
      )}
      <ChangePasswordForm next={next} />
    </main>
  );
}
