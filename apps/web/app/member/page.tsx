/**
 * Member home (0.27.0, DEC-38): the next trip, what needs attention and a short view of the Member's credited sales. The
 * long single page of 0.24.0 (DEC-34) is now one page per task: /member/sales, /share, /statements, /membership and
 * /questions.
 * Must never: show an amount as payable, or treat recruiting or introducing Members as a sale.
 * Consumers: Members (role member); staff who may preview it.
 */
import { MyHome } from '../../components/my/MyHome';
import { openWorkspace } from '../../lib/guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Member home · LinkUp369' };

export default async function MemberHome() {
  const { account, preview } = await openWorkspace('member');
  return <MyHome account={account} preview={preview} />;
}
