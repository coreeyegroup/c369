/**
 * Customer home (0.27.0, DEC-38; before: one table and "arrives with Phase 3" panels for things that already worked).
 * A Member is sent to /member, which is the same page with "Business".
 * Must never: require or suggest joining any programme to buy.
 */
import { redirect } from 'next/navigation';
import { MyHome } from '../../components/my/MyHome';
import { openWorkspace } from '../../lib/guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Your trips and account · LinkUp369' };

export default async function CustomerHome() {
  const { account } = await openWorkspace('customer');
  if (account.roles.includes('member')) redirect('/member');
  return <MyHome account={account} preview={false} />;
}
