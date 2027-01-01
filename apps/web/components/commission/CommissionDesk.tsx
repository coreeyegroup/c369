'use client';
/**
 * The Commission Control Center (0.28.0, DEC-39, build plan Phase 5): plans, where they apply, costs and earnings in four
 * tabs, with what waits for this person on top. Buttons follow permissions; the API decides every action.
 * Must never: decide access, or pay anything.
 * Consumers: /admin/commissions.
 */
import Link from 'next/link';
import type { CommissionDesk as Desk, EarningsDesk } from '@c369/contracts';
import { useRun } from '../DeskTools';
import { AssignPanel, CostsPanel } from './ApplyPanel';
import { EarningsPanel } from './EarningsPanel';
import { PlansPanel } from './PlansPanel';
import './commission.css';

export type Tab = 'plans' | 'assign' | 'costs' | 'earnings';

export function CommissionDesk({ me, can, tab, desk, earnings, month }: { me: string; can: string[]; tab: Tab; desk: Desk | null; earnings: EarningsDesk | null; month: string }) {
  const { busy, run, status } = useRun();
  const p = { me, can, run, busy };
  const approve = can.includes('plans.approve');
  const waiting: Record<Tab, number> = {
    plans: approve ? (desk?.plans ?? []).flatMap((x) => x.versions).filter((v) => v.status === 'submitted' && v.createdById !== me && v.submittedById !== me).length : 0,
    assign: approve ? (desk?.assignments ?? []).filter((a) => a.phase === 'waiting' && a.requestedById !== me && a.planAuthorId !== me).length : 0,
    costs: approve ? (desk?.margins ?? []).filter((m) => m.status === 'proposed' && m.requestedById !== me).length : 0,
    earnings: (earnings?.attention.length ?? 0) + (can.includes('adjustments.approve') ? (earnings?.adjustments ?? []).filter((a) => a.status === 'requested' && a.requestedById !== me).length + (earnings?.months ?? []).filter((m) => m.close?.status === 'requested' && m.close.requestedById !== me).length : 0),
  };
  const tabs: { id: Tab; label: string; show: boolean }[] = [
    { id: 'plans', label: 'Plans', show: !!desk },
    { id: 'assign', label: 'Where plans apply', show: !!desk },
    { id: 'costs', label: 'Costs', show: !!desk?.margins },
    { id: 'earnings', label: 'Earnings', show: !!earnings },
  ];
  return (
    <div className="manager cc">
      <nav className="tabs" aria-label="Commission pages">
        {tabs.filter((t) => t.show).map((t) => (
          <Link key={t.id} href={`/admin/commissions?tab=${t.id}`} aria-current={t.id === tab ? 'page' : undefined}>
            {t.label}
            {waiting[t.id] > 0 && (
              <span className="count" aria-label={`${waiting[t.id]} waiting for you`}>
                {waiting[t.id]}
              </span>
            )}
          </Link>
        ))}
      </nav>
      {status}
      {tab === 'plans' && desk && <PlansPanel plans={desk.plans} {...p} />}
      {tab === 'assign' && desk && <AssignPanel desk={desk} {...p} />}
      {tab === 'costs' && desk?.margins && <CostsPanel desk={desk} {...p} />}
      {tab === 'earnings' && earnings && <EarningsPanel data={earnings} month={month} {...p} />}
    </div>
  );
}
