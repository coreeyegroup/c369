'use client';
/**
 * A Member's or Freelancer's own payouts (0.29.0, DEC-40): what comes next and why not yet, their bank details, and each
 * payout with what it covers and its tax. Test payouts say so and are never counted as money.
 * Must never: show a full account number, a customer or another person, or call something paid before the bank confirms it.
 * Consumers: /member/payouts, /freelancer.
 */
import { useState, type FormEvent } from 'react';
import { PAYOUT_STATUS_WORDS, rupees, type MyPayouts, type PayoutProgramme } from '@c369/contracts';
import { ist } from '../../lib/format';
import { useRun } from '../DeskTools';
import '../my/my.css';

const istDay = (iso: string) => ist(iso).split(',')[0]!;
/** The team's wording, said to the person themselves. */
const OWN: [RegExp, string][] = [
  [/^KYC/, 'We need your verified PAN first.'],
  [/^No verified bank/, 'We need your bank details first.'],
  [/^New bank details wait/, 'We are checking your new bank details.'],
  [/^New bank details can/, 'Your new bank details have a short safety wait.'],
  [/^The last payout/, 'The last payout did not reach your account. Please check your bank details and enter them again.'],
  [/^(On hold|A line|The account)/, 'Our team is looking into something first. Ask us under Questions.'],
  [/^Less than/, 'This is below the smallest payout, so it is added to the next one.'],
];
const own = (why: string) => OWN.find(([r]) => r.test(why))?.[1] ?? '';

export function NextPayout({ data, programme }: { data: MyPayouts; programme: PayoutProgramme }) {
  const b = data.balances.find((x) => x.programme === programme);
  if (!b) return null;
  return (
    <>
      <dl className="my-figures" data-testid="next-payout">
        <div>
          <dt>{b.ready < 0 ? 'To take back' : 'In the next payout'}</dt>
          <dd>{rupees(Math.abs(b.ready))}</dd>
        </div>
        {programme === 'member' && (
          <div>
            <dt>After the month closes</dt>
            <dd>{rupees(b.later)}</dd>
          </div>
        )}
        {b.held > 0 && (
          <div>
            <dt>On hold</dt>
            <dd>{rupees(b.held)}</dd>
          </div>
        )}
      </dl>
      {b.ready < 0 && <p>A sale you were already paid for went back. The amount is taken from your next commissions.</p>}
      {b.ready > 0 && b.blocked && <p>{own(b.blocked)}</p>}
    </>
  );
}

export function BankDetails({ data }: { data: MyPayouts }) {
  const { busy, run, status } = useRun();
  const [edit, setEdit] = useState(false);
  const [wrong, setWrong] = useState('');
  const has = data.account || data.waiting;
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (f.get('accountNumber') !== f.get('again')) {
      (e.currentTarget.elements.namedItem('again') as HTMLInputElement).focus();
      return setWrong('The two account numbers are not the same.');
    }
    setWrong('');
    void run('POST', '/api/me/payout-account', { holderName: f.get('holderName'), accountNumber: f.get('accountNumber'), ifsc: f.get('ifsc'), currentPassword: f.get('currentPassword') }, 'Thank you. A member of our team checks it before it is used.').then((r) => r && setEdit(false));
  }
  return (
    <div data-testid="bank-details">
      {data.account && (
        <p>
          We pay to the account ending <strong>{data.account.last4}</strong> ({data.account.ifsc}), {data.account.holderName}.
          {data.account.usableFrom && Date.parse(data.account.usableFrom) > Date.now() && ` It can be used from ${istDay(data.account.usableFrom)}.`}
        </p>
      )}
      {data.waiting && <p>The account ending {data.waiting.last4} waits for our check. No payout goes out until then.</p>}
      {data.refused && (
        <p className="error" role="alert">
          We could not accept your last bank details: {data.refused}
        </p>
      )}
      {status}
      {!data.collecting ? (
        !has && <p>We do not take bank details yet. We will tell you when this opens.</p>
      ) : has && !edit ? (
        <button type="button" className="small secondary" onClick={() => setEdit(true)}>
          Change bank details
        </button>
      ) : (
        <form className="stack" onSubmit={submit} aria-label="Bank details">
          <label>
            Name on the account <input name="holderName" required minLength={2} maxLength={120} autoComplete="off" />
          </label>
          <label>
            Account number <input name="accountNumber" required inputMode="numeric" pattern="[0-9]{6,18}" title="6 to 18 digits" autoComplete="off" />
          </label>
          <label>
            Account number again <input name="again" required inputMode="numeric" pattern="[0-9]{6,18}" title="6 to 18 digits" autoComplete="off" />
          </label>
          <label>
            IFSC <input name="ifsc" required maxLength={11} autoCapitalize="characters" pattern="[A-Za-z]{4}0[A-Za-z0-9]{6}" placeholder="HDFC0001234" title="11 characters, like HDFC0001234" autoComplete="off" />
          </label>
          <label>
            Your LinkUp369 password <input name="currentPassword" type="password" required autoComplete="current-password" />
          </label>
          <small>The account must be in your own name, as on your PAN. We keep the number encrypted and show only its last four digits. We email you whenever it changes.</small>
          {wrong && (
            <p className="error" role="alert">
              {wrong}
            </p>
          )}
          <button type="submit" className="small" disabled={busy}>
            Send for checking
          </button>
        </form>
      )}
    </div>
  );
}

export function PayoutList({ data, programme }: { data: MyPayouts; programme: PayoutProgramme }) {
  const list = data.payouts.filter((p) => p.programme === programme);
  if (!list.length) return <p className="my-empty empty">No payout yet.</p>;
  return (
    <div className="my-months" data-testid="my-payouts">
      {list.map((p, i) => (
        <details key={p.id} open={i === 0}>
          <summary>
            <span>
              {istDay(p.date)} <small>{PAYOUT_STATUS_WORDS[p.status]}</small>
              {p.test && <span className="my-tag wait tag">Test, not real money</span>}
            </span>
            <strong>{rupees(p.net)}</strong>
          </summary>
          <ul className="plain">
            {p.covers.map((c, k) => (
              <li key={k}>
                {c.what}: {rupees(c.amount)}
              </li>
            ))}
          </ul>
          <p className="my-soft hint">
            {rupees(p.gross)} earned{p.withheld > 0 && `, ${rupees(p.withheld)} tax withheld`}. {p.number}, account ending {p.last4}
            {p.bankRef && `, bank reference ${p.bankRef}`}.{p.reason && ` ${p.reason}.`}
            {(p.status === 'failed' || p.status === 'returned') && ' The amount is free again for a later payout.'}
          </p>
        </details>
      ))}
    </div>
  );
}
