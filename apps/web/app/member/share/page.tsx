/**
 * Share (0.27.0, DEC-38; the link of 0.21.0, DEC-31): the Member's link and ID, trips on sale with ready share buttons, and
 * the rules of credit in plain words. 0.28.0 (DEC-39): the approved commission terms of each tour. The invite line shows only while the owner's switch for it is on.
 * Must never: promise an earning, or suggest that introducing Members earns anything.
 */
import Link from 'next/link';
import { Block, LoadError, MyShell } from '../../../components/my/MyShell';
import { ShareLink } from '../../../components/ShareLink';
import { ShareTools } from '../../../components/ShareTools';
import { openWorkspace } from '../../../lib/guard';
import { day, rupees } from '../../../lib/format';
import { groupTerms } from '../../../lib/my-space';
import { memberTerms, myShare, programmeMe, publicTours } from '../../../lib/session';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Share · LinkUp369' };

const SHOWN = 8;

export default async function MemberShare() {
  const { account, preview } = await openWorkspace('member');
  const [share, me, tours, terms] = await Promise.all([preview ? null : myShare(), programmeMe(), publicTours(), preview ? null : memberTerms()]);
  const paid = terms && groupTerms(terms);
  const open = (tours ?? []).flatMap((t) => {
    const next = t.departures.find((d) => d.availability === 'available');
    return next ? [{ t, next }] : [];
  });
  open.sort((a, b) => a.next.startDate.localeCompare(b.next.startDate));
  return (
    <MyShell account={account} area="share" preview={preview} title="Share" lead="Send your link to people you would travel with.">
      {!share && !preview && <LoadError what="Your link" />}
      {share && (
        <Block title="Your link and Member ID">
          <ShareLink path={share.path} />
          <p>
            Or ask the traveller to give your Member ID <strong>{account.memberId}</strong> when they book.
          </p>
          <p data-testid="share-counts">
            Bookings that followed your link: <strong>{share.bookings}</strong> ({share.confirmed} confirmed).
          </p>
        </Block>
      )}
      {share && open.length > 0 && (
        <Block title="Trips to share" action={<Link href="/tours">All trips</Link>}>
          <ul className="my-shares">
            {open.slice(0, SHOWN).map(({ t, next }) => (
              <li key={t.code}>
                <div>
                  <Link href={`/tours/${t.code}`}>
                    <strong>{t.version.title}</strong>
                  </Link>
                  <span>
                    Next on {day(next.startDate)} · from {rupees(t.fromPrice)} per person
                  </span>
                </div>
                <ShareTools code={t.code} title={t.version.title} price={rupees(t.fromPrice)} by={share.code} shareOnly />
              </li>
            ))}
          </ul>
        </Block>
      )}
      {paid && (
        <Block title="What you can earn">
          {paid.terms.length === 0 ? (
            <p className="my-empty">No tour is on a commission plan yet, so bookings earn nothing for now.</p>
          ) : (
            <div data-testid="terms">
              {paid.terms.map((t) => (
                <div key={t.tours.join()} className="my-plan">
                  <h3>{t.tours.join(', ')}</h3>
                  <ul className="my-rules">
                    {t.rules.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                </div>
              ))}
              {paid.none.length > 0 && <p className="my-soft">No commission: {paid.none.join(', ')}.</p>}
              <p className="my-soft">One departure can have its own terms. A booking keeps the terms of the day it was made. You earn only after the trip is paid, travelled and past its waiting period.</p>
            </div>
          )}
        </Block>
      )}
      <Block title="How credit works">
        <ul className="my-rules">
          <li>Travellers you share with pay the same price as everyone else and never need to join anything.</li>
          <li>A Member ID given at checkout comes first. Otherwise the latest link opened{share ? ` within ${share.windowDays} days` : ''} counts. One booking is credited to one Member.</li>
          <li>A booking you make for yourself is recorded, but never counts for you.</li>
          <li>Only verified sales can earn, under the published Member Program rules. Nothing is paid for signing anyone up.</li>
        </ul>
        {me?.member.inviteCode && (
          <p>
            Someone wants to become a Member? They can join free at <code>/member/join?by={me.member.inviteCode}</code>. Introducing a Member earns you nothing.
          </p>
        )}
      </Block>
    </MyShell>
  );
}
