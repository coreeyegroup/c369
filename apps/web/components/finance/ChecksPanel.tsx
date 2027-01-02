/**
 * What needs attention in finance (0.29.0, DEC-40): differences between the ledger and its records, alerts, normal waiting
 * items, and when backups and background jobs last worked.
 * Must never: say "all match" when a check could not run.
 * Consumers: FinanceDesk.
 */
import { rupees, type FinanceCheck, type LedgerDesk } from '@c369/contracts';
import { ist } from '../../lib/format';

const LEVELS: { level: FinanceCheck['level']; title: string }[] = [
  { level: 'difference', title: 'Differences' },
  { level: 'alert', title: 'Needs action' },
  { level: 'waiting', title: 'On its way' },
];

export function ChecksPanel({ books }: { books: LedgerDesk }) {
  const { checks, ops } = books;
  return (
    <>
      {!checks.some((c) => c.level === 'difference') && (
        <p className="banner success" data-testid="no-differences">
          The ledger matches every payment, commission, fee and payout.
        </p>
      )}
      {LEVELS.map(({ level, title }) => {
        const list = checks.filter((c) => c.level === level);
        return list.length === 0 ? null : (
          <section key={level} aria-label={title}>
            <h2>{title}</h2>
            <ul className="plain fin-checks">
              {list.map((c) => (
                <li key={c.key} data-level={level}>
                  <strong>{c.what}</strong>
                  {c.amount !== null && ` (${rupees(c.amount)})`}
                  <br />
                  {c.action}.
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <section aria-label="Backups and jobs">
        <h2>Backups and jobs</h2>
        <p>Last backup outside the server: {ops.backup?.offServer ? ist(ops.backup.at) : 'none yet'}.</p>
        <p>Last restore rehearsal: {ops.restoreTest ? `${ist(ops.restoreTest.at)}, ${ops.restoreTest.ok ? 'passed' : `failed: ${ops.restoreTest.detail}`}` : 'none yet'}.</p>
        <details>
          <summary>Background jobs</summary>
          <ul className="plain">
            {ops.jobs.map((j) => (
              <li key={j.name}>
                {j.name}: {j.lastOk ? `last worked ${ist(j.lastOk)}` : 'has not worked yet'}
                {j.errorAt && (!j.lastOk || j.errorAt > j.lastOk) && `, failing: ${j.lastError}`}
              </li>
            ))}
          </ul>
        </details>
      </section>
    </>
  );
}
