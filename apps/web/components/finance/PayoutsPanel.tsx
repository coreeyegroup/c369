'use client';
/**
 * Payout batches (0.29.0, DEC-40): who can be paid and why not, preparing a batch, and each batch with its three people, its
 * payouts and the bank statement.
 * Must never: hide why someone is not paid, call a payout paid before the bank statement shows it, or offer real money while no
 * live payout company is connected.
 * Consumers: FinanceDesk.
 */
import Link from 'next/link';
import type { FormEvent } from 'react';
import { BATCH_STATUS_WORDS, PAYOUT_STATUS_WORDS, rupees, type PayableRow, type PayoutBatchRow, type PayoutDesk } from '@c369/contracts';
import { day, ist } from '../../lib/format';
import { todayIst } from '../../lib/my-space';
import { NoteAction } from '../DeskTools';
import { API, type FinanceProps } from './props';

const PROGRAMME = { member: 'Member commissions', freelancer: 'Freelancer fees' } as const;
const ago = (days: number) => new Date(Date.parse(`${todayIst()}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);

export function PayoutsPanel({ pay, canTurnOnRelease, ...p }: FinanceProps & { pay: PayoutDesk; canTurnOnRelease: boolean }) {
  const { me, can, run, busy } = p;
  const prepare = can.includes('payouts.batch.prepare');
  const open = pay.batches.filter((b) => ['prepared', 'approved', 'released'].includes(b.status));
  const done = pay.batches.filter((b) => !open.includes(b));
  return (
    <>
      <p className={pay.live ? 'hint' : 'banner'}>
        {pay.live
          ? 'Real payouts are on.'
          : pay.provider === 'sandbox'
            ? 'Real payouts are off. You can practise the whole process with earnings from test payments; no money moves.'
            : 'Payouts are off on this server. What is owed is shown, and nothing can be sent.'}
      </p>
      {canTurnOnRelease && (
        <p className="banner">
          You may release payouts after turning that on for a few hours. <Link href="/admin">Turn it on</Link>
        </p>
      )}
      {open.length > 0 && (
        <section aria-label="Open batches">
          <h2>Open batches</h2>
          {open.map((b) => (
            <Batch key={b.id} b={b} {...p} />
          ))}
        </section>
      )}
      <section aria-label="Who is owed">
        <h2>Who is owed</h2>
        <Payables title="Real money" rows={pay.payables.filter((x) => !x.test)} />
        <Payables title="Test money" rows={pay.payables.filter((x) => x.test)} />
        {prepare && pay.provider !== 'off' && (
          <form
            className="form row2"
            aria-label="Prepare a batch"
            onSubmit={(e: FormEvent<HTMLFormElement>) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void run('POST', `${API}/batches`, { programme: f.get('programme'), test: f.get('money') !== 'real', note: f.get('note') }, 'Batch prepared. Another person approves it.');
            }}
          >
            <label>
              Pay
              <select name="programme">
                <option value="member">{PROGRAMME.member}</option>
                <option value="freelancer">{PROGRAMME.freelancer}</option>
              </select>
            </label>
            <label>
              Money
              <select name="money">{pay.live ? <option value="real">Real money</option> : <option value="test">Test money</option>}</select>
            </label>
            <label>
              Note
              <input name="note" required minLength={3} maxLength={500} placeholder="December payout" />
            </label>
            <p>
              <button type="submit" className="small" disabled={busy}>
                Prepare a batch
              </button>
            </p>
          </form>
        )}
        <p className="hint">A batch takes everyone who can be paid now. Commissions count once their month is closed under Commissions.</p>
      </section>
      {prepare && pay.provider !== 'off' && (
        <section aria-label="Bank statement">
          <h2>Bank statement</h2>
          <p className="hint">A payout counts as paid when the bank statement shows it. Import it after each release and once more three working days later, because a bank can still send money back.</p>
          <form
            className="row-actions"
            onSubmit={(e: FormEvent<HTMLFormElement>) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void run('POST', `${API}/statement`, { from: f.get('from'), to: f.get('to') }, 'Statement imported.');
            }}
          >
            <label>
              From <input type="date" name="from" required defaultValue={ago(7)} />
            </label>
            <label>
              To <input type="date" name="to" required defaultValue={ago(0)} />
            </label>
            <button type="submit" className="small" disabled={busy}>
              Import
            </button>
          </form>
        </section>
      )}
      {pay.problems.length > 0 && (
        <section aria-label="Lines that do not fit">
          <h2>Lines that do not fit</h2>
          <ul className="plain">
            {pay.problems.map((l) => (
              <li key={l.id}>
                <strong>{rupees(l.amount)}</strong> on {day(l.bookedOn)}, {l.of === 'payout' ? 'bank' : 'payment company'} reference {l.bankRef || 'none'}
                {l.payee && `, ${l.payee}`}: {l.note}
                {prepare && <NoteAction label="Dealt with" placeholder="What happened and what you did" busy={busy} onSend={(note) => void run('POST', `${API}/lines/${l.of}/${l.id}/resolve`, { note }, 'Recorded.')} />}
              </li>
            ))}
          </ul>
        </section>
      )}
      {done.length > 0 && (
        <section aria-label="Earlier batches">
          <h2>Earlier batches</h2>
          {done.map((b) => (
            <Batch key={b.id} b={b} {...p} />
          ))}
        </section>
      )}
    </>
  );
}

function Payables({ title, rows }: { title: string; rows: PayableRow[] }) {
  if (!rows.length) return <p className="empty">{title}: nothing is owed.</p>;
  return (
    <div className="table-scroll">
      <table className="accounts" aria-label={title}>
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col">Who</th>
            <th scope="col">For</th>
            <th scope="col" className="num">To pay now</th>
            <th scope="col" className="num">Later or on hold</th>
            <th scope="col">State</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={`${r.userId}${r.programme}`}>
              <th scope="row">
                {r.name}
                {r.memberCode && (
                  <>
                    <br />
                    <small>{r.memberCode}</small>
                  </>
                )}
              </th>
              <td>{PROGRAMME[r.programme]}</td>
              <td className="num">{rupees(r.amount)}</td>
              <td className="num">{rupees(r.later + r.held)}</td>
              <td>{r.blocked ?? 'Can be paid'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Batch({ b, me, can, run, busy }: FinanceProps & { b: PayoutBatchRow }) {
  const url = `${API}/batches/${b.id}`;
  const approver = can.includes('payouts.batch.approve') && b.preparedById !== me;
  const releaser = can.includes('payouts.batch.release') && b.preparedById !== me && b.approvedById !== me;
  const sent = b.items.filter((i) => i.status !== 'skipped');
  return (
    <article className="cc-version" data-testid="batch" aria-label={b.number}>
      <h3>
        {b.number} · {PROGRAMME[b.programme]} · {rupees(b.net)}
        {b.test && <span className="tag">Test money</span>}
        <span className="tag">{BATCH_STATUS_WORDS[b.status]}</span>
      </h3>
      <p>
        {b.items.length} {b.items.length === 1 ? 'person' : 'people'}, {rupees(b.gross)} earned{b.withheld > 0 && `, ${rupees(b.withheld)} tax withheld`}. “{b.note}” Prepared by {b.preparedBy}, {ist(b.preparedAt)}
        {b.approvedBy && `; ${b.status === 'rejected' ? 'turned down' : 'approved'} by ${b.approvedBy}: “${b.approvalNote}”`}
        {b.releasedBy && `; released by ${b.releasedBy}, ${ist(b.releasedAt!)}`}.
      </p>
      <details open={b.status === 'prepared' || b.status === 'approved' || b.status === 'released'}>
        <summary>Payouts ({sent.length})</summary>
        <div className="table-scroll">
          <table className="accounts" aria-label={`Payouts of ${b.number}`}>
            <thead>
              <tr>
                <th scope="col">Who</th>
                <th scope="col">Account</th>
                <th scope="col" className="num">Earned</th>
                <th scope="col" className="num">Tax</th>
                <th scope="col" className="num">Paid out</th>
                <th scope="col">State</th>
              </tr>
            </thead>
            <tbody>
              {b.items.map((i) => (
                <tr key={i.id}>
                  <th scope="row">
                    {i.name}
                    {i.memberCode && (
                      <>
                        <br />
                        <small>{i.memberCode}</small>
                      </>
                    )}
                  </th>
                  <td>
                    ···{i.accountLast4}
                    <br />
                    <small>{i.ifsc}</small>
                  </td>
                  <td className="num">{rupees(i.gross)}</td>
                  <td className="num">{rupees(i.withheld)}</td>
                  <td className="num">{rupees(i.net)}</td>
                  <td>
                    {PAYOUT_STATUS_WORDS[i.status]}
                    {(i.reason ?? i.lastError ?? i.bankRef) && (
                      <>
                        <br />
                        <small>{i.reason ?? i.lastError ?? `Bank reference ${i.bankRef}`}</small>
                      </>
                    )}
                    {(i.status === 'failed' || i.status === 'returned') &&
                      (i.retryAllowed ? (
                        <small> Another try is allowed.</small>
                      ) : (
                        can.includes('payouts.batch.prepare') && <NoteAction label="Allow another try" placeholder="Why it will work now" busy={busy} onSend={(note) => void run('POST', `${API}/payouts/${i.id}/retry`, { note }, 'The next batch may pay this account again.')} />
                      ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <div className="cc-decide">
        {b.status === 'prepared' &&
          (approver ? (
            <>
              <NoteAction label="Approve" placeholder="What you checked" busy={busy} onSend={(note) => void run('POST', `${url}/decision`, { approve: true, note }, 'Approved. A third person releases it.')} />
              <NoteAction label="Turn down" placeholder="Why" busy={busy} onSend={(note) => void run('POST', `${url}/decision`, { approve: false, note }, 'Turned down. The amounts are free again.')} />
            </>
          ) : (
            <p className="hint">Another person approves it.</p>
          ))}
        {b.status === 'approved' &&
          (releaser ? <NoteAction label={`Release ${rupees(b.net)}`} placeholder="Note" busy={busy} onSend={(note) => void run('POST', `${url}/release`, { note }, 'Released. Import the bank statement when the bank has paid.')} /> : <p className="hint">A third person releases it: not who prepared or approved it.</p>)}
        {(b.status === 'prepared' || b.status === 'approved') && can.includes('payouts.batch.prepare') && (
          <NoteAction label="Withdraw" placeholder="Why" danger busy={busy} onSend={(note) => void run('POST', `${url}/withdraw`, { note }, 'Withdrawn. The amounts are free again.')} />
        )}
      </div>
    </article>
  );
}
