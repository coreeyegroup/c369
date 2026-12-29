/**
 * Membership (0.27.0, DEC-38; data of 0.24.0, DEC-34): status, agreement and its acceptance, who introduced the Member, KYC
 * while the owner's switch is on, and leaving the programme (kept apart, behind a closed section).
 * Must never: show more of the PAN than its last four characters, or connect introducing people with earning.
 */
import Link from 'next/link';
import { ENROLMENT_STATUS_WORDS } from '@c369/contracts';
import { Block, LoadError, MyShell } from '../../../components/my/MyShell';
import { AcceptAgreement, KycForm, ResignForm } from '../../../components/ProgrammeForms';
import { openWorkspace } from '../../../lib/guard';
import { day, ist } from '../../../lib/format';
import { programmeMe } from '../../../lib/session';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Membership · LinkUp369' };

export default async function Membership() {
  const { account, preview } = await openWorkspace('member');
  const me = await programmeMe();
  const isMember = !preview;
  const enrolment = me?.member.enrolment ?? null;
  const agreement = me?.member.agreement;
  return (
    <MyShell account={account} area="membership" preview={preview} title="Membership">
      {!me && <LoadError what="Your membership" />}
      <Block title="Status">
        <p data-testid="member-status">
          {isMember && enrolment ? `${ENROLMENT_STATUS_WORDS[enrolment.status]}${account.memberId ? ` · Member ID ${account.memberId}` : ''}` : 'Not a Member.'}
        </p>
        {enrolment?.status === 'suspended' && (
          <p className="banner">
            Your membership is suspended. New bookings are not credited to you while it lasts. <Link href="/member/questions">Ask us why</Link>.
          </p>
        )}
        {me?.member.sponsor && (
          <p>
            Introduced by {me.member.sponsor.name} ({me.member.sponsor.memberId}). Introducing people never earns anything; it only records who helped you start.
          </p>
        )}
      </Block>
      {agreement && (
        <Block title="Agreement">
          <p>
            <Link href={`/${agreement.slug}`}>{agreement.title}</Link>, version {agreement.versionNo}
            {agreement.effectiveDate ? ` (from ${day(agreement.effectiveDate)})` : ''}.{' '}
            {agreement.current ? `Accepted on ${ist(agreement.acceptedAt!)}.` : agreement.acceptedVersionNo !== null ? `You accepted version ${agreement.acceptedVersionNo}; a newer version is published.` : 'Not yet accepted.'}
          </p>
          {isMember && !agreement.current && <AcceptAgreement programme="member" versionNo={agreement.versionNo} title={agreement.title} />}
        </Block>
      )}
      {isMember && me?.settings.kycCollection && (
        <Block title="KYC" id="kyc">
          {me.kyc ? (
            <p>
              PAN ending {me.kyc.panLast4}: {me.kyc.status === 'verified' ? 'verified' : me.kyc.status === 'submitted' ? 'waiting for our check' : `not accepted${me.kyc.note ? ` (${me.kyc.note})` : ''}; please send it again`}.
            </p>
          ) : (
            <p>Not given yet. We need your PAN before any payout.</p>
          )}
          {(!me.kyc || me.kyc.status === 'rejected') && <KycForm />}
        </Block>
      )}
      {isMember && (
        <Block title="Leaving">
          <p className="my-soft">You can leave at any time, free of charge. Your trips and your account stay.</p>
          <ResignForm programme="member" />
        </Block>
      )}
    </MyShell>
  );
}
