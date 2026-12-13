/**
 * The signed-in person's account: name, email and roles. Signed-out visitors are sent to sign in.
 * Must never: show another person's account (the API decides; this page only asks for "me").
 */
import { redirect } from 'next/navigation';
import { SignOutButton } from '../../components/SignOutButton';
import { currentAccount, roleCatalog } from '../../lib/session';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Your account · Connect369' };

export default async function AccountPage() {
  const account = await currentAccount();
  if (!account) redirect('/sign-in?next=/account');
  const roles = await roleCatalog();
  const name = (code: string) => roles.find((r) => r.code === code)?.name ?? code;
  return (
    <main className="narrow">
      <h1>Your account</h1>
      <table>
        <tbody>
          <tr>
            <th scope="row">Name</th>
            <td>{account.displayName}</td>
          </tr>
          <tr>
            <th scope="row">Email</th>
            <td>{account.email}</td>
          </tr>
          <tr>
            <th scope="row">Roles</th>
            <td data-testid="roles">{account.roles.map(name).join(', ') || 'none'}</td>
          </tr>
          <tr>
            <th scope="row">Since</th>
            <td>{new Date(account.createdAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium' })}</td>
          </tr>
        </tbody>
      </table>
      <p className="actions">
        <SignOutButton />
      </p>
    </main>
  );
}
