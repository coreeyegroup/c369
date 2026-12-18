/**
 * The dashboards and their panels, taken from the blueprint's "Screens and controls" table (§3) and the build plan.
 * A panel is "live" when it works today; otherwise it names the build-plan phase that brings its data. Panels are
 * never dropped because their data is not there yet (AGENTS.md §5: keep every agreed capability in scope).
 * Must never: decide access. The API decides; these lists only choose what to show.
 */
import type { RoleCode } from '@c369/contracts';

export type WorkspaceId = 'customer' | 'member' | 'freelancer' | 'admin' | 'developer';

export interface Panel {
  title: string;
  phase?: number | string; // build-plan phase that brings it; absent = live
  contents: string;
}

export interface Workspace {
  id: WorkspaceId;
  title: string;
  path: string;
  /** This dashboard's own sign-in page. */
  signIn: string;
  summary: string;
  /** Roles that open it. Empty = every signed-in account (anyone may buy). */
  roles: RoleCode[];
  /** Permissions that also open it (custom permission sets, DEC-15). */
  permissions?: string[];
  note?: string;
  planned: Panel[];
}

export const WORKSPACES: Workspace[] = [
  {
    id: 'customer',
    title: 'Customer',
    path: '/customer',
    signIn: '/sign-in',
    summary: 'Find tours, book, pay and manage your trips.',
    roles: [],
    note: 'Buying a tour never requires joining any programme.',
    planned: [
      { title: 'Payments and receipts', phase: 3, contents: 'Payments, balances due, invoices and credit notes.' },
      { title: 'Travel documents', phase: 3, contents: 'Itinerary, vouchers and confirmations once the supplier confirms.' },
      { title: 'Changes, cancellations and refunds', phase: 3, contents: 'Traveller changes, add-ons, partial or full cancellation and refund status.' },
      { title: 'Support', phase: 3, contents: 'Open a case and follow its progress.' },
    ],
  },
  {
    id: 'member',
    title: 'Member',
    path: '/member',
    signIn: '/member/sign-in',
    summary: 'Share approved tours and follow earnings from verified retail sales.',
    roles: ['member'],
    note: 'Earnings come only from verified retail sales of real tours, products or services. Joining, recruiting or placement earns nothing.',
    // 0.24.0 (DEC-34): enrolment, agreement, link and code, credited bookings, eligibility, statements and questions
    // are live; commission amounts and payouts follow with the approved plans.
    planned: [
      { title: 'Approved offers and commission terms', phase: 5, contents: 'Tours you may promote, with their approved and published commission terms.' },
      { title: 'Earning amounts', phase: 5, contents: 'Amounts for eligible sales worked out by the approved plan, each traced to the order line and the rule applied.' },
      { title: 'Adjustments', phase: 5, contents: 'Changes from refunds, cancellations and chargebacks, against the original award.' },
      { title: 'Payouts', phase: 6, contents: 'Payout statements per period and payment status, after KYC.' },
    ],
  },
  {
    id: 'freelancer',
    title: 'Freelancer',
    path: '/freelancer',
    signIn: '/sign-in',
    summary: 'Take assigned work and follow approved work fees.',
    roles: ['freelancer'],
    note: 'Work fees are approved per assignment and kept separate from Member commissions.',
    // 0.24.0 (DEC-34): onboarding, assignments, submissions, review, fee approval, fee statements and questions are live.
    planned: [{ title: 'Fee payments', phase: 6, contents: 'Approved fees paid in payout batches, with payment status and remittance.' }],
  },
  {
    id: 'admin',
    title: 'Admin',
    path: '/admin',
    signIn: '/admin/sign-in',
    summary: 'Office staff controls: accounts, roles and the audit trail; later operations, finance and commission controls.',
    roles: ['admin', 'developer', 'owner', 'auditor', 'compliance', 'booking_operator', 'independent_approver', 'support'],
    permissions: ['access.users.read', 'access.sets.read', 'audit.read', 'catalog.read', 'catalog.tours.update', 'catalog.publish', 'bookings.read', 'cases.read', 'site.pages.edit', 'site.pages.publish', 'members.profile.read', 'attribution.read', 'freelancers.read', 'workfees.approve'],
    planned: [
      { title: 'Travel fulfilment', phase: 3, contents: 'Manifests, supplier vouchers, fulfilment evidence and exceptions.' },
      { title: 'Commission Control Center', phase: 5, contents: 'Plan library, depth editor, offer assignments, preview, maker/checker approval.' },
      { title: 'Approval queue', phase: '5–6', contents: 'Plans and payout batches waiting for an independent approver.' },
      { title: 'Finance', phase: 6, contents: 'Payment and refund ledger, run previews, holds, payout approvals, bank reconciliation, period close, exports.' },
      { title: 'Compliance cases', phase: '5–6', contents: 'Fraud review and evidence downloads (programme holds are live under Members; customer complaints under Complaints).' },
    ],
  },
  {
    id: 'developer',
    title: 'Developer',
    path: '/developer',
    signIn: '/developer/sign-in',
    summary: 'Super administrator for the software team: every account and role, every dashboard, system status.',
    roles: ['developer'],
    note: 'Developers can change Admin and Developer accounts; nobody can change their own roles. Every change is audited.',
    planned: [
      { title: 'Background jobs and outbox', phase: '3–6', contents: 'Queued provider events, retries and failures.' },
      { title: 'Backups and restore checks', phase: 6, contents: 'Latest off-server backup, restore rehearsal results.' },
    ],
  },
];

export const workspace = (id: WorkspaceId): Workspace => WORKSPACES.find((w) => w.id === id)!;

export function canOpen(w: Workspace, roles: RoleCode[], permissions: string[] = []): boolean {
  return w.roles.length === 0 || w.roles.some((r) => roles.includes(r)) || (w.permissions ?? []).some((p) => permissions.includes(p));
}

/** Developers may open every dashboard; office admins and the Owner every one except Developer. Without the role it is a preview. */
export function canPreview(w: Workspace, roles: RoleCode[]): boolean {
  if (roles.includes('developer')) return true;
  return (roles.includes('admin') || roles.includes('owner')) && w.id !== 'developer';
}
