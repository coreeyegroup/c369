/**
 * The signed-in person's account: name, sign-in identifiers, Member ID, roles; change password; optional two-step
 * sign-in. Signed-out visitors are sent to sign in; a temporary password is changed first.
 * 0.27.0 (DEC-38): change your own name, mobile and email; inside the signed-in area's menu.
 * Must never: show another person's account (the API decides; this page only asks for "me").
 */
import Link from 'next/link';
import { DetailsForm } from '../../components/my/DetailsForm';
import { Block, MyShell } from '../../components/my/MyShell';
import { SignOutButton } from '../../components/SignOutButton';
import { TwoStepPanel } from '../../components/TwoStepPanel';
import { requireAccount } from '../../lib/guard';
import { roleCatalog } from '../../lib/session';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Your account · LinkUp369' };

export default async function AccountPage() {
  const account = await requireAccount('/account');
  const roles = await roleCatalog();
  const name = (code: string) => roles.find((r) => r.code === code)?.name ?? code;
  const rows: [string, string | null, string?][] = [
    ['Name', account.displayName],
    ['Member ID', account.memberId, 'member-id'],
    ['User ID', account.username],
    ['Mobile', account.mobile],
    ['Email', account.email],
  ];
  return (
    <MyShell account={account} area="account" title="Your account">
      <Block title="Your details">
      <table className="my-details">
        <tbody>
          {rows
            .filter(([, v]) => v)
            .map(([label, value, testId]) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td data-testid={testId}>{value}</td>
              </tr>
            ))}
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
      <p className="my-soft">
        You can sign in with your Member ID, user ID, mobile or email shown here.{account.username && ' Our team can change your user ID.'}
      </p>
      <DetailsForm name={account.displayName} email={account.email} mobile={account.mobile} />
      </Block>
      <Block title="Sign-in">
      <p className="actions">
        <Link href="/account/password">Change password</Link> <SignOutButton />
      </p>
      <TwoStepPanel enabled={account.mfaEnabled} />
      </Block>
    </MyShell>
  );
}
