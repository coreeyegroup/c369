/**
 * Member Program information page (0.22.0, DEC-32), shown while the Website setting member_program_page is on and
 * reached only from the top bar and the footer. It explains, for people thinking of becoming Members, how the programme
 * works: free to join, no purchase, and published commissions only on verified, completed retail sales.
 * Must never: state a rate, an amount or an income example before the plan sheet is approved by counsel and published
 * (the rates live in the plan sheet), promise or estimate income, pay or suggest pay for recruiting, joining,
 * placement or purchases, or link a customer's purchase to joining. Consumers: visitors; the top bar and footer link here.
 */
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { programmeOptions, siteSettings } from '../../lib/session';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const site = await siteSettings();
  return { title: `Member Program · ${site.brand_name}`, description: `How the ${site.brand_name} Member Program works: free to join, and published commissions only on completed trips.` };
}

const FACTS = [
  ['Joining fee', 'None'],
  ['Purchase required', 'None'],
  ['Earnings come from', 'Completed retail trips only'],
  ['Paid for recruiting', 'Never'],
  ['Every amount shows', 'The sale, the rule and the reason'],
];

const RULES: [string, boolean][] = [
  ['Every commission traces to a paid, completed trip', true],
  ['No joining fee, starter kit or subscription', false],
  ['Your statement shows the sale, the rule version and the reason', true],
  ['No money for recruiting, sign-ups or positions', false],
  ['Customers pay the same price whether or not they used a link', true],
  ['No buying trips to stay active or to qualify', false],
  ['A refund reverses only the commission on that sale, shown clearly', true],
  ['No promise that anyone can earn back the price of a trip', false],
];

export default async function MemberProgram() {
  const [site, options] = await Promise.all([siteSettings(), programmeOptions()]);
  if (!site.member_program_page) notFound();
  return (
    <main className="th">
      <section className="wrap th-page-hero" aria-labelledby="mp-title">
        <div>
          <p className="k">{site.brand_name} Member Program</p>
          <h1 id="mp-title">
            Recommend trips you believe in. Earn when they <em>travel.</em>
          </h1>
          <p className="lead">
            Members share {site.brand_name} trips with people they know. When someone books through a Member&apos;s link and completes the trip, the Member earns a published commission on that sale.
            Joining is free, and nothing has to be bought.
          </p>
          <p className="th-actions" style={{ marginTop: 0 }}>
            {/* 0.24.0 (DEC-34): online enrolment while the owner has it switched on; otherwise ask us. */}
            <Link className="btn solid" href={options.memberEnrolment ? '/member/join' : '/contact'}>
              {options.memberEnrolment ? 'Join free' : 'Ask about joining'}
            </Link>
            <Link className="btn" href="/member/sign-in">
              Member sign-in
            </Link>
          </p>
        </div>
        <dl className="th-facts" aria-label="Programme facts">
          {FACTS.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="sec stone" aria-labelledby="mp-how">
        <div className="wrap">
          <div className="sec-top">
            <div>
              <p className="k">How it works</p>
              <h2 id="mp-how">Four steps, all online.</h2>
            </div>
            <p>No meetings, no stock, no targets you must buy into.</p>
          </div>
          <ol className="th-steps">
            <li>
              <span className="n">i.</span>
              <b>Join free</b>
              <span>Sign up online, accept the Member agreement and complete KYC for payouts.</span>
            </li>
            <li>
              <span className="n">ii.</span>
              <b>Share trips</b>
              <span>Send your personal link for any trip. Everyone sees the same page and the same price.</span>
            </li>
            <li>
              <span className="n">iii.</span>
              <b>They book and travel</b>
              <span>The customer books on their own and never joins anything.</span>
            </li>
            <li>
              <span className="n">iv.</span>
              <b>You are paid</b>
              <span>After the trip is completed and the refund window closes, the commission is paid to your bank.</span>
            </li>
          </ol>
        </div>
      </section>

      <section className="sec band" aria-labelledby="mp-earn">
        <div className="wrap">
          <div className="sec-top">
            <div>
              <p className="k">What Members can earn</p>
              <h2 id="mp-earn">Published commissions, all from real sales.</h2>
            </div>
            <p>The rates for each trip are set in the published plan sheet. Nothing is paid on a sale that is cancelled or refunded.</p>
          </div>
          <div className="th-earn">
            <article>
              <p className="k">Personal Sales Commission</p>
              <h3>On trips booked through your link.</h3>
              <p>A published percentage or fixed amount on each completed trip you introduced.</p>
            </article>
            <article>
              <p className="k">Repeat Customer Bonus</p>
              <h3>When your customer travels again.</h3>
              <p>A bonus when someone you introduced books and completes another trip.</p>
            </article>
            <article>
              <p className="k">Mentor Commission</p>
              <h3>When Members you guide make sales.</h3>
              <p>A small share of completed sales made by Members you mentor. Never for signing them up.</p>
            </article>
          </div>
          <p className="note" style={{ color: 'var(--band-soft)' }}>
            Earnings depend only on verified sales, and no income is promised. A commission type is offered only once it is approved and published in the plan sheet.
          </p>
        </div>
      </section>

      <section className="sec" aria-labelledby="mp-when">
        <div className="wrap">
          <div className="sec-top">
            <div>
              <p className="k">When you are paid</p>
              <h2 id="mp-when">Every commission moves through five clear stages.</h2>
            </div>
            <p>You see each stage, with dates, in your Member area.</p>
          </div>
          <ol className="th-stages">
            <li>
              <b>Booked</b>A customer books through your link
            </li>
            <li>
              <b>Paid in full</b>The customer pays the full trip price
            </li>
            <li>
              <b>Travelled</b>The travel partner confirms the trip was completed
            </li>
            <li>
              <b>On hold</b>The published refund window
            </li>
            <li>
              <b>Payable</b>Paid to your bank in the next payout cycle
            </li>
          </ol>
          <div className="th-plan">
            <div>
              <b>Read the plan and disclosures before you join</b>
              <span>The plan sheet, the Member agreement and the direct selling disclosures, each with the date it took effect.</span>
            </div>
            <Link className="btn" href="/direct-selling">
              Plan and disclosures
            </Link>
          </div>
        </div>
      </section>

      <section className="sec stone" aria-labelledby="mp-rules">
        <div className="wrap">
          <div className="sec-top">
            <div>
              <p className="k">Rules that protect Members and customers</p>
              <h2 id="mp-rules">What we promise, and what we never do.</h2>
            </div>
          </div>
          <ul className="th-checks th-rules">
            {RULES.map(([r, yes]) => (
              <li key={r} className={yes ? '' : 'no'}>
                {r}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="sec" aria-labelledby="mp-tools">
        <div className="wrap">
          <div className="sec-top">
            <div>
              <p className="k">Your Member area</p>
              <h2 id="mp-tools">Your trips and your business, in one place.</h2>
            </div>
            <Link className="more" href="/member/sign-in">
              Member sign-in
            </Link>
          </div>
          <div className="th-tools">
            <div>
              <b>My trips</b>
              <span>Your own bookings and their details.</span>
            </div>
            <div>
              <b>Share links</b>
              <span>Your personal link, and how many bookings followed it.</span>
            </div>
            <div>
              <b>Earnings</b>
              <span>Every commission, its stage and the reason, line by line.</span>
            </div>
            <div>
              <b>Payouts</b>
              <span>Bank payouts after KYC, with statements.</span>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
