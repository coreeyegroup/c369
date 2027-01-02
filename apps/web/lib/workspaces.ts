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
    summary: 'Your trips, payments and documents.',
    roles: [],
    note: 'Buying a tour never requires joining any programme.',
    // 0.27.0 (DEC-38): payments, documents, cancellation and complaints have been live since 0.23.0 (Phase 3).
    planned: [],
  },
  {
    id: 'member',
    title: 'Member',
    path: '/member',
    signIn: '/member/sign-in',
    summary: 'Your trips, your link and the bookings credited to you.',
    roles: ['member'],
    note: 'Earnings come only from verified retail sales of real tours, products or services. Joining, recruiting or placement earns nothing.',
    // 0.24.0 (DEC-34): enrolment, agreement, link and code, credited bookings, eligibility, statements and questions
    // are live. 0.28.0 (DEC-39): commission terms, earning amounts and adjustments are live. 0.29.0 (DEC-40): payouts and bank details are live.
    planned: [],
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
    // 0.29.0 (DEC-40): fee payments are live.
    planned: [],
  },
  {
    id: 'admin',
    title: 'Admin',
    path: '/admin',
    signIn: '/admin/sign-in',
    summary: 'Office staff controls: accounts, tours, bookings, Members, commissions, finance and the audit trail.',
    roles: ['admin', 'developer', 'owner', 'auditor', 'compliance', 'booking_operator', 'independent_approver', 'support', 'finance_preparer', 'payout_releaser'],
    permissions: ['access.users.read', 'access.sets.read', 'audit.read', 'catalog.read', 'catalog.tours.update', 'catalog.publish', 'bookings.read', 'cases.read', 'site.pages.edit', 'site.pages.publish', 'members.profile.read', 'attribution.read', 'freelancers.read', 'workfees.approve', 'plans.read', 'earnings.read', 'payouts.read', 'ledger.read'],
    planned: [
      { title: 'Travel fulfilment', phase: 3, contents: 'Manifests, supplier vouchers, fulfilment evidence and exceptions.' },
      { title: 'Compliance cases', phase: 7, contents: 'Fraud review and evidence downloads (programme holds are live under Members; customer complaints under Complaints).' },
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
      { title: 'Outbox details', phase: 7, contents: 'Queued provider events and messages one by one, with retries.' },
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
