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
      { title: 'Browse tours', phase: 2, contents: 'Domestic and international packages, itineraries, departure dates and seats.' },
      { title: 'Quotes and holds', phase: 2, contents: 'Itemised quote per traveller, seat and room hold with its expiry.' },
      { title: 'My bookings', phase: 2, contents: 'Every booking with its status, price and the policy agreed at booking.' },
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
    planned: [
      { title: 'Enrolment and agreement', phase: 4, contents: 'Your agreement version, published earning rules, status and eligibility.' },
      { title: 'Approved offers', phase: 4, contents: 'Tours you may promote, with their published commission terms.' },
      { title: 'Your link and code', phase: 4, contents: 'Personal referral link and code; at most one Member is credited per booking line.' },
      { title: 'Attributed bookings', phase: 4, contents: 'Bookings credited to you, with customer and traveller details masked.' },
      { title: 'Earnings', phase: '4–6', contents: 'Estimated, eligible and payable amounts, each traced to the order line and the rule applied.' },
      { title: 'Adjustments', phase: 5, contents: 'Changes from refunds, cancellations and chargebacks, against the original award.' },
      { title: 'Payout statements', phase: 6, contents: 'Statements per period and payout status.' },
      { title: 'Disputes', phase: 4, contents: 'Raise a question about a credit or an earning and follow it.' },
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
    planned: [
      { title: 'Onboarding', phase: 4, contents: 'Profile, agreement and payment details for fees.' },
      { title: 'Assignments', phase: 4, contents: 'Work assigned to you, with scope, fee and due date. You see only your assignments.' },
      { title: 'Submissions', phase: 4, contents: 'Submit work and evidence for each assignment.' },
      { title: 'Acceptance and approval', phase: 4, contents: 'Review outcome and fee approval by someone other than the requester.' },
      { title: 'Fee statements', phase: '4–6', contents: 'Approved fees per period and payment status.' },
      { title: 'Disputes', phase: 4, contents: 'Raise a question about an assignment or a fee.' },
    ],
  },
  {
    id: 'admin',
    title: 'Admin',
    path: '/admin',
    signIn: '/admin/sign-in',
    summary: 'Office staff controls: accounts, roles and the audit trail; later operations, finance and commission controls.',
    roles: ['admin', 'developer', 'owner', 'auditor', 'compliance'],
    permissions: ['access.users.read', 'access.sets.read', 'audit.read'],
    planned: [
      { title: 'Travel operations', phase: '2–3', contents: 'Departures calendar, inventory, quotes, pending confirmations, manifests, fulfilment evidence, exceptions.' },
      { title: 'Commission Control Center', phase: 5, contents: 'Plan library, depth editor, offer assignments, preview, maker/checker approval.' },
      { title: 'Approval queue', phase: '5–6', contents: 'Plans and payout batches waiting for an independent approver.' },
      { title: 'Finance', phase: 6, contents: 'Payment and refund ledger, run previews, holds, payout approvals, bank reconciliation, period close, exports.' },
      { title: 'Grievance and compliance cases', phase: '4–6', contents: 'Cases, holds, fraud review and evidence downloads.' },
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
      { title: 'Two-step sign-in (MFA) for staff', phase: 1, contents: 'Authenticator-app codes required for every staff role before production use.' },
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
