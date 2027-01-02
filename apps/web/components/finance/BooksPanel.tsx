'use client';
/**
 * The books (0.29.0, DEC-40): balances and entries of the ledger, entries written by a person, supplier bills and payments,
 * and closing a month. Real and test money stand in separate columns.
 * Must never: add real and test money together, or let the person who wrote an entry approve it.
 * Consumers: FinanceDesk.
 */
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { MANUAL_ACCOUNTS, rupees, type BalanceRow, type LedgerDesk } from '@c369/contracts';
import { day, ist } from '../../lib/format';
import { monthName, todayIst } from '../../lib/my-space';
import { hundredths } from '../../lib/plan-draft';
import { NoteAction } from '../DeskTools';
import { API, type FinanceProps } from './props';

const KINDS: [BalanceRow['kind'], string][] = [['asset', 'What we have or are due'], ['liability', 'What we owe or hold'], ['income', 'Income'], ['expense', 'Costs']];
const ROWS = [0, 1, 2, 3];

function Decide({ url, busy, run, ok }: { url: string; ok: string } & Pick<FinanceProps, 'busy' | 'run'>) {
  return (
    <div className="cc-decide">
      <NoteAction label="Approve" placeholder="What you checked" busy={busy} onSend={(note) => void run('POST', url, { approve: true, note }, ok)} />
      <NoteAction label="Turn down" placeholder="Why" busy={busy} onSend={(note) => void run('POST', url, { approve: false, note }, 'Turned down.')} />
    </div>
  );
}

export function LedgerPanel({ books, me, can, run, busy }: FinanceProps & { books: LedgerDesk }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const names = new Map(books.balances.map((b) => [b.account, b.name]));
  const drafts = books.drafts.filter((d) => d.status === 'prepared');
  function write(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const lines = ROWS.map((i) => ({ account: String(f.get(`account${i}`)), debit: hundredths(String(f.get(`debit${i}`) || '0')), credit: hundredths(String(f.get(`credit${i}`) || '0')) })).filter((l) => l.account);
    if (lines.some((l) => l.debit === null || l.credit === null)) return setError('Enter amounts as numbers with at most two decimals.');
    if (lines.some((l) => l.debit! > 0 === l.credit! > 0)) return setError('Give each line either a debit or a credit.');
    if (lines.length < 2 || lines.reduce((n, l) => n + l.debit! - l.credit!, 0) !== 0) return setError('Debits and credits must be equal.');
    setError('');
    void run('POST', `${API}/journals`, { memo: f.get('memo'), test: f.get('test') === 'on', lines }, 'Written. Another person posts it.');
  }
  return (
    <>
      <section aria-label="Balances">
        <h2>Balances</h2>
        <div className="table-scroll">
          <table className="accounts" data-testid="balances">
            <thead>
              <tr>
                <th scope="col">Account</th>
                <th scope="col" className="num">Real money</th>
                <th scope="col" className="num">Test money</th>
              </tr>
            </thead>
            {KINDS.map(([kind, title]) => (
              <tbody key={kind}>
                <tr>
                  <th colSpan={3} scope="colgroup" className="fin-group">
                    {title}
                  </th>
                </tr>
                {books.balances.filter((b) => b.kind === kind).map((b) => (
                  <tr key={b.account}>
                    <th scope="row">{b.name}</th>
                    <td className="num">{rupees(b.balance)}</td>
                    <td className="num">{rupees(b.testBalance)}</td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
        <p className="hint">Money from customers stays under “Received from customers” until an entry below moves it to sales. How much counts as your sale depends on whether you sell the tour or only arrange it; your CA decides that.</p>
      </section>
      <section aria-label="Entries">
        <h2>Entries of {monthName(books.month)}</h2>
        <div className="row-actions">
          <label>
            Month{' '}
            <select value={books.month} onChange={(e) => router.push(`/admin/finance?tab=ledger&month=${e.target.value}`)}>
              {[...new Set([books.month, ...books.months.map((m) => m.month)])].map((m) => (
                <option key={m} value={m}>
                  {monthName(m)}
                </option>
              ))}
            </select>
          </label>
          <a href={`${API}/export/ledger?month=${books.month}`} download>
            Download as CSV
          </a>
        </div>
        {books.journals.length === 0 ? (
          <p className="empty">No entries in this month.</p>
        ) : (
          <div className="table-scroll">
            <table className="accounts" data-testid="journals">
              <thead>
                <tr>
                  <th scope="col">What</th>
                  <th scope="col">Account</th>
                  <th scope="col" className="num">Debit</th>
                  <th scope="col" className="num">Credit</th>
                </tr>
              </thead>
              {books.journals.map((j) => (
                <tbody key={j.id}>
                  {j.lines.map((l, i) => (
                    <tr key={i}>
                      {i === 0 && (
                        <th scope="rowgroup" rowSpan={j.lines.length}>
                          {j.memo}
                          {j.test && <span className="tag">Test</span>}
                          <br />
                          <small>{ist(j.at)}</small>
                        </th>
                      )}
                      <td>
                        {l.account}
                        {l.party && `, ${l.party}`}
                      </td>
                      <td className="num">{l.debit ? rupees(l.debit) : ''}</td>
                      <td className="num">{l.credit ? rupees(l.credit) : ''}</td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
        )}
        {books.journals.length === 300 && <p className="hint">The newest 300 entries are shown. The file has all of them.</p>}
      </section>
      {(drafts.length > 0 || can.includes('ledger.journal.prepare')) && (
        <section aria-label="Entries by a person">
          <h2>Entries by a person</h2>
          {drafts.map((d) => (
            <article key={d.id} className="cc-version" data-testid="draft">
              <p>
                <strong>{d.memo}</strong>, {rupees(d.total)}
                {d.test && ' (test money)'}, written by {d.preparedBy}
              </p>
              <ul className="plain">
                {d.lines.map((l, i) => (
                  <li key={i}>
                    {names.get(l.account)}: {l.debit ? `debit ${rupees(l.debit)}` : `credit ${rupees(l.credit)}`}
                  </li>
                ))}
              </ul>
              {can.includes('ledger.journal.post') && d.preparedById !== me ? <Decide url={`${API}/journals/${d.id}/decision`} ok="Posted." busy={busy} run={run} /> : <p className="hint">Another person posts it.</p>}
            </article>
          ))}
          {can.includes('ledger.journal.prepare') && (
            <details>
              <summary>Write an entry</summary>
              <form className="stack" onSubmit={write} aria-label="Write an entry">
                <label>
                  What it is for <input name="memo" required minLength={3} maxLength={500} />
                </label>
                {ROWS.map((i) => (
                  <div className="row-actions" key={i} role="group" aria-label={`Line ${i + 1}`}>
                    <select name={`account${i}`} aria-label="Account" defaultValue="">
                      <option value="">Account</option>
                      {MANUAL_ACCOUNTS.map((a) => (
                        <option key={a} value={a}>
                          {names.get(a)}
                        </option>
                      ))}
                    </select>
                    <input name={`debit${i}`} inputMode="decimal" placeholder="Debit ₹" aria-label="Debit in ₹" className="tiny" />
                    <input name={`credit${i}`} inputMode="decimal" placeholder="Credit ₹" aria-label="Credit in ₹" className="tiny" />
                  </div>
                ))}
                <label className="check">
                  <input type="checkbox" name="test" /> Test money
                </label>
                {error && (
                  <p className="error" role="alert">
                    {error}
                  </p>
                )}
                <p>
                  <button type="submit" className="small" disabled={busy}>
                    Send for posting
                  </button>
                </p>
              </form>
            </details>
          )}
        </section>
      )}
      {can.includes('audit.export') && (
        <section aria-label="Audit log">
          <h2>Audit log</h2>
          <form className="row-actions" action={`${API}/export/audit`} method="get">
            <label>
              From <input type="date" name="from" required defaultValue={`${todayIst().slice(0, 8)}01`} />
            </label>
            <label>
              To <input type="date" name="to" required defaultValue={todayIst()} />
            </label>
            <button type="submit" className="small secondary">
              Download as CSV
            </button>
          </form>
        </section>
      )}
    </>
  );
}

export function SuppliersPanel({ books, me, can, run, busy }: FinanceProps & { books: LedgerDesk }) {
  const [error, setError] = useState('');
  const open = books.supplierEntries.filter((s) => s.status === 'recorded');
  const rest = books.supplierEntries.filter((s) => s.status !== 'recorded');
  const owed = books.suppliers.filter((s) => s.owed || s.testOwed);
  const line = (s: (typeof rest)[number]) => `${s.kind === 'bill' ? 'Bill' : 'Payment'} ${s.reference} of ${day(s.dated)}, ${s.supplier}, ${rupees(s.amount)}${s.bookingReference ? `, for ${s.bookingReference}` : ''}${s.test ? ' (test money)' : ''}`;
  return (
    <>
      <section aria-label="Owed to suppliers">
        <h2>Owed to suppliers</h2>
        {owed.length === 0 ? (
          <p className="empty">Nothing is owed on verified bills.</p>
        ) : (
          <ul className="plain" data-testid="supplier-balances">
            {owed.map((s) => (
              <li key={s.id}>
                <strong>{s.name}</strong>: {rupees(s.owed)}
                {s.testOwed !== 0 && ` (and ${rupees(s.testOwed)} test money)`}
              </li>
            ))}
          </ul>
        )}
      </section>
      {open.length > 0 && (
        <section aria-label="Waiting to be verified">
          <h2>Waiting to be verified</h2>
          {open.map((s) => (
            <article key={s.id} className="cc-version" data-testid="supplier-entry">
              <p>
                {line(s)}. Recorded by {s.recordedBy}
                {s.note && `: “${s.note}”`}
              </p>
              {can.includes('ledger.journal.post') && s.recordedById !== me ? <Decide url={`${API}/supplier-entries/${s.id}/decision`} ok="Verified." busy={busy} run={run} /> : <p className="hint">Another person verifies it against the paper.</p>}
            </article>
          ))}
        </section>
      )}
      {can.includes('ledger.journal.prepare') && (
        <section aria-label="Record a bill or payment">
          <h2>Record a bill or payment</h2>
          {books.suppliers.length === 0 ? (
            <p className="empty">Add the supplier under Suppliers first.</p>
          ) : (
            <form
              className="form row2"
              onSubmit={(e: FormEvent<HTMLFormElement>) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                const amount = hundredths(String(f.get('amount') ?? ''));
                if (!amount) return setError('Enter the amount as a number.');
                setError('');
                void run('POST', `${API}/supplier-entries`, { supplierId: f.get('supplier'), kind: f.get('kind'), amount, reference: f.get('reference'), dated: f.get('dated'), bookingReference: f.get('booking'), note: f.get('note') }, 'Recorded. Another person verifies it.');
              }}
            >
              <label>
                Supplier
                <select name="supplier">
                  {books.suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                What
                <select name="kind">
                  <option value="bill">Bill from them</option>
                  <option value="payment">Payment we made</option>
                </select>
              </label>
              <label>
                Amount (₹)
                <input name="amount" required inputMode="decimal" />
              </label>
              <label>
                Bill number or bank reference
                <input name="reference" required minLength={2} maxLength={80} />
              </label>
              <label>
                Date
                <input name="dated" type="date" required defaultValue={todayIst()} />
              </label>
              <label>
                Booking reference (optional)
                <input name="booking" maxLength={20} placeholder="C369-100001" />
              </label>
              <label>
                Note (optional)
                <input name="note" maxLength={500} />
              </label>
              <p>
                <button type="submit" className="small" disabled={busy}>
                  Record
                </button>
              </p>
            </form>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <p className="hint">This records what happened at the bank. It sends no money.</p>
        </section>
      )}
      {rest.length > 0 && (
        <section aria-label="Earlier entries">
          <h2>Earlier entries</h2>
          <ul className="plain">
            {rest.map((s) => (
              <li key={s.id}>
                {line(s)}: {s.status === 'verified' ? 'verified' : 'turned down'}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

export function MonthsPanel({ books, me, can, run, busy }: FinanceProps & { books: LedgerDesk }) {
  const differences = books.checks.filter((c) => c.level === 'difference');
  return (
    <section aria-label="Finance months">
      <h2>Finance months</h2>
      <p className="hint">Close the commission month first, import the settlements and the bank statement, then close the month here. After that nothing can be added to it; later changes are recorded in the month they are found.</p>
      {books.months.length === 0 && <p className="empty">Nothing is recorded yet.</p>}
      {books.months.map((m) => (
        <article key={m.month} className="cc-version" data-testid="finance-month" aria-label={monthName(m.month)}>
          <h3>
            {monthName(m.month)}
            <span className="tag">{m.close?.status === 'closed' ? 'Closed' : m.close ? 'Waiting to be closed' : m.over ? 'Open' : 'Still running'}</span>
          </h3>
          <p>
            {m.journals} entries.
            {m.close?.status === 'closed' && ` Asked by ${m.close.requestedBy}, closed by ${m.close.decidedBy}.`}
          </p>
          {m.close && m.close.openItems.length > 0 && (
            <>
              <p>Carried forward: “{m.close.note}”</p>
              <ul className="plain">
                {m.close.openItems.map((o) => (
                  <li key={o.key}>{o.what}</li>
                ))}
              </ul>
            </>
          )}
          {m.close?.status === 'requested' &&
            (can.includes('ledger.period.close') && m.close.requestedById !== me ? <Decide url={`${API}/closes/${m.close.id}/decision`} ok="Recorded." busy={busy} run={run} /> : <p className="hint">Asked by {m.close.requestedBy}. Another person closes it.</p>)}
          {!m.close && m.over && can.includes('ledger.journal.prepare') &&
            (differences.length ? (
              <NoteAction label={`Ask to close with ${differences.length} open ${differences.length === 1 ? 'difference' : 'differences'}`} placeholder="Explain them" busy={busy} onSend={(note) => void run('POST', `${API}/months/${m.month}/close`, { note }, 'Asked. Another person closes the month.')} />
            ) : (
              <button type="button" className="small secondary" disabled={busy} onClick={() => void run('POST', `${API}/months/${m.month}/close`, {}, 'Asked. Another person closes the month.')}>
                Ask to close
              </button>
            ))}
        </article>
      ))}
    </section>
  );
}
