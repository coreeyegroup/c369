'use client';
/**
 * Checking bank details (0.29.0, DEC-40): the name on the account beside the name on the PAN, a warning when several people
 * share an account, and the full number only on request with a reason that is kept.
 * Must never: keep a revealed number on screen after the page changes, or let a person check their own details.
 * Consumers: FinanceDesk.
 */
import { useState } from 'react';
import type { PayeeAccountRow } from '@c369/contracts';
import { ist } from '../../lib/format';
import { api, message } from '../api';
import { NoteAction } from '../DeskTools';
import { API, type FinanceProps } from './props';

const same = (a: string, b: string) => a.trim().toLowerCase().replace(/[^a-z]+/g, ' ') === b.trim().toLowerCase().replace(/[^a-z]+/g, ' ');

export function AccountsPanel({ accounts, collecting, me, can, run, busy }: FinanceProps & { accounts: PayeeAccountRow[]; collecting: boolean }) {
  const [shown, setShown] = useState<Record<string, string>>({});
  const waiting = accounts.filter((a) => a.status === 'submitted');
  const verified = accounts.filter((a) => a.status === 'verified');
  async function reveal(id: string, note: string) {
    const r = await api('POST', `${API}/accounts/${id}/reveal`, { note });
    setShown((s) => ({ ...s, [id]: r.ok ? r.data.accountNumber : message(r) }));
  }
  const row = (a: PayeeAccountRow) => (
    <article key={a.id} className="cc-version" data-testid="payee" aria-label={a.name}>
      <h3>
        {a.name}
        {a.memberCode && <span className="tag">{a.memberCode}</span>}
      </h3>
      <p>
        Account ending <strong>{a.last4}</strong>, {a.ifsc}, in the name “{a.holderName}”. PAN name: {a.panName ? `“${a.panName}”` : 'no PAN given yet'}. Entered {ist(a.submittedAt)}
        {a.usableFrom && `; can be used from ${ist(a.usableFrom)}`}.
      </p>
      {a.panName && !same(a.panName, a.holderName) && <p className="cc-need">The two names are not the same.</p>}
      {a.sharedWith > 0 && <p className="cc-need">{a.sharedWith === 1 ? 'Another person uses' : `${a.sharedWith} other people use`} the same account. Ask why before you accept it.</p>}
      {shown[a.id] && <p data-testid="revealed">Full number: {shown[a.id]}</p>}
      <div className="cc-decide">
        {can.includes('members.bank.reveal') && !shown[a.id] && <NoteAction label="Show full number" placeholder="Why you need it" busy={busy} onSend={(note) => void reveal(a.id, note)} />}
        {a.status === 'submitted' &&
          (a.userId === me ? (
            <p className="hint">Someone else checks your own details.</p>
          ) : (
            <>
              <NoteAction label="Accept" placeholder="What you checked, e.g. cancelled cheque" busy={busy} onSend={(note) => void run('POST', `${API}/accounts/${a.id}/decision`, { approve: true, note }, 'Accepted. The person is told by email.')} />
              <NoteAction label="Turn down" placeholder="Why (the person sees this)" busy={busy} onSend={(note) => void run('POST', `${API}/accounts/${a.id}/decision`, { approve: false, note }, 'Turned down. The person is asked to enter it again.')} />
            </>
          ))}
      </div>
    </article>
  );
  return (
    <>
      {!collecting && <p className="banner">Members and Freelancers cannot enter bank details yet. The Owner turns this on under Settings, once the privacy notice covers it.</p>}
      <section aria-label="Waiting to be checked">
        <h2>Waiting to be checked</h2>
        {waiting.length ? waiting.map(row) : <p className="empty">Nothing waits.</p>}
      </section>
      {verified.length > 0 && (
        <section aria-label="Accepted">
          <h2>Accepted</h2>
          <details>
            <summary>
              {verified.length} {verified.length === 1 ? 'account' : 'accounts'}
            </summary>
            {verified.map(row)}
          </details>
        </section>
      )}
    </>
  );
}
