'use client';
/**
 * The Finance desk (0.29.0, DEC-40, build plan Phase 6): what needs attention, payouts, bank details, the ledger, supplier
 * money, month closing and settings, one tab each, with what waits for this person counted. Buttons follow permissions; the API
 * decides every action.
 * Must never: decide access, show test money as real money, or offer an action that one person could finish alone.
 * Consumers: /admin/finance.
 */
import Link from 'next/link';
import type { LedgerDesk, PayoutDesk } from '@c369/contracts';
import { useRun } from '../DeskTools';
import { AccountsPanel } from './AccountsPanel';
import { LedgerPanel, MonthsPanel, SuppliersPanel } from './BooksPanel';
import { ChecksPanel } from './ChecksPanel';
import { PayoutsPanel } from './PayoutsPanel';
import type { FinanceProps } from './props';
import { SettingsPanel } from './SettingsPanel';
import '../commission/commission.css';
import './finance.css';

export type FinanceTab = 'checks' | 'payouts' | 'accounts' | 'ledger' | 'suppliers' | 'months' | 'settings';

export function FinanceDesk({ me, can, withheld, tab, pay, books }: { me: string; can: string[]; withheld: string[]; tab: FinanceTab; pay: PayoutDesk | null; books: LedgerDesk | null }) {
  const { busy, run, status } = useRun();
  const p: FinanceProps = { me, can, run, busy };
  const has = (code: string) => can.includes(code);
  const batches = pay?.batches ?? [];
  const waiting: Partial<Record<FinanceTab, number>> = {
    checks: (books?.checks ?? []).filter((c) => c.level !== 'waiting').length,
    payouts:
      (has('payouts.batch.approve') ? batches.filter((b) => b.status === 'prepared' && b.preparedById !== me).length : 0) +
      (has('payouts.batch.release') ? batches.filter((b) => b.status === 'approved' && b.preparedById !== me && b.approvedById !== me).length : 0),
    accounts: (pay?.accounts ?? []).filter((a) => a.status === 'submitted' && a.userId !== me).length,
    ledger: has('ledger.journal.post') ? (books?.drafts ?? []).filter((d) => d.status === 'prepared' && d.preparedById !== me).length : 0,
    suppliers: has('ledger.journal.post') ? (books?.supplierEntries ?? []).filter((s) => s.status === 'recorded' && s.recordedById !== me).length : 0,
    months: has('ledger.period.close') ? (books?.months ?? []).filter((m) => m.close?.status === 'requested' && m.close.requestedById !== me).length : 0,
  };
  const tabs: { id: FinanceTab; label: string; show: boolean }[] = [
    { id: 'checks', label: 'Checks', show: !!books },
    { id: 'payouts', label: 'Payouts', show: !!pay && has('payouts.read') },
    { id: 'accounts', label: 'Bank details', show: !!pay?.accounts },
    { id: 'ledger', label: 'Ledger', show: !!books },
    { id: 'suppliers', label: 'Suppliers', show: !!books },
    { id: 'months', label: 'Months', show: !!books },
    { id: 'settings', label: 'Settings', show: !!pay },
  ];
  return (
    <div className="manager cc fin">
      <nav className="tabs" aria-label="Finance pages">
        {tabs.filter((t) => t.show).map((t) => (
          <Link key={t.id} href={`/admin/finance?tab=${t.id}`} aria-current={t.id === tab ? 'page' : undefined}>
            {t.label}
            {(waiting[t.id] ?? 0) > 0 && (
              <span className="count" aria-label={`${waiting[t.id]} need attention`}>
                {waiting[t.id]}
              </span>
            )}
          </Link>
        ))}
      </nav>
      {status}
      {tab === 'checks' && books && <ChecksPanel books={books} />}
      {tab === 'payouts' && pay && <PayoutsPanel pay={pay} canTurnOnRelease={withheld.includes('payouts.batch.release')} {...p} />}
      {tab === 'accounts' && pay?.accounts && <AccountsPanel accounts={pay.accounts} collecting={pay.settings.bank_details_collection} {...p} />}
      {tab === 'ledger' && books && <LedgerPanel books={books} {...p} />}
      {tab === 'suppliers' && books && <SuppliersPanel books={books} {...p} />}
      {tab === 'months' && books && <MonthsPanel books={books} {...p} />}
      {tab === 'settings' && pay && <SettingsPanel settings={pay.settings} {...p} />}
    </div>
  );
}
