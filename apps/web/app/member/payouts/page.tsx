/**
 * The Member's payouts (0.29.0, DEC-40): what comes next, bank details, and each payout with the trips it covers.
 * Must never: show a customer or another Member, or a test payout as money.
 */
import Link from 'next/link';
import { BankDetails, NextPayout, PayoutList } from '../../../components/finance/MyPayouts';
import { Block, LoadError, MyShell } from '../../../components/my/MyShell';
import { openWorkspace } from '../../../lib/guard';
import { myPayouts } from '../../../lib/session';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Payouts · LinkUp369' };

export default async function MemberPayouts() {
  const { account, preview } = await openWorkspace('member');
  const data = preview ? null : await myPayouts();
  return (
    <MyShell account={account} area="payouts" preview={preview} title="Payouts" lead="What is paid to your bank, and what comes next.">
      {!data ? (
        !preview && <LoadError what="Your payouts" />
      ) : (
        <>
          <Block title="Next payout">
            <NextPayout data={data} programme="member" />
            <p className="my-soft">
              Commissions of a month are paid after the month is closed and your PAN and bank details are checked. <Link href="/member/statements">See each amount</Link>.
            </p>
          </Block>
          <Block title="Bank details" id="bank">
            <BankDetails data={data} />
          </Block>
          <Block title="Payouts so far">
            <PayoutList data={data} programme="member" />
          </Block>
        </>
      )}
    </MyShell>
  );
}
