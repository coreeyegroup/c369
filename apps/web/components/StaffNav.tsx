/**
 * Staff menu shown on every staff page (0.8.0, gap review item 16): one link per staff area the person can use,
 * chosen by permission (DEC-15), so nobody sees a link that leads to an empty or refused page.
 * 0.15.0: Enquiries (private consultation requests), with the same permission as complaints.
 * 0.17.0: Reviews (traveller reviews to publish), for people who publish tours (catalog.publish).
 * 0.23.0: Payments (payments.read, or the refund and cancellation approvers) and Suppliers (suppliers.read).
 * 0.24.0: Members (profiles, attribution, KYC, enrolment approval, holds) and Freelancers (work, fees).
 * 0.28.0: Commissions (plans.read or earnings.read).
 * 0.29.0: Finance (payouts.read, ledger.read, or checking bank details with members.kyc.approve).
 * Must never: decide access. The API and the page guards decide; this only chooses which links to show.
 */
import Link from 'next/link';
import type { Account } from '@c369/contracts';

export type StaffArea = 'overview' | 'accounts' | 'access' | 'audit' | 'tours' | 'bookings' | 'payments' | 'suppliers' | 'members' | 'freelancers' | 'commissions' | 'finance' | 'grievances' | 'enquiries' | 'reviews' | 'website' | 'pages' | 'system';

interface Item {
  id: StaffArea;
  label: string;
  href: string;
  show: (can: string[], roles: string[]) => boolean;
}

const has = (can: string[], ...codes: string[]) => codes.some((c) => can.includes(c));

/** The staff areas, in menu order, with the permission that opens each (the same the page guard checks). */
export const STAFF_AREAS: Item[] = [
  { id: 'overview', label: 'Overview', href: '/admin', show: () => true },
  { id: 'tours', label: 'Tours', href: '/admin/tours', show: (c) => has(c, 'catalog.read', 'catalog.tours.update', 'catalog.publish') },
  { id: 'bookings', label: 'Bookings', href: '/admin/bookings', show: (c) => has(c, 'bookings.read') },
  { id: 'payments', label: 'Payments', href: '/admin/payments', show: (c) => has(c, 'payments.read', 'refunds.approve', 'bookings.cancel.approve') },
  { id: 'suppliers', label: 'Suppliers', href: '/admin/suppliers', show: (c) => has(c, 'suppliers.read') },
  { id: 'members', label: 'Members', href: '/admin/members', show: (c) => has(c, 'members.profile.read', 'attribution.read', 'members.kyc.read', 'members.agreement.approve', 'holds.place') },
  { id: 'freelancers', label: 'Freelancers', href: '/admin/freelancers', show: (c) => has(c, 'freelancers.read', 'workorders.create', 'workfees.approve') },
  { id: 'commissions', label: 'Commissions', href: '/admin/commissions', show: (c) => has(c, 'plans.read', 'earnings.read') },
  { id: 'finance', label: 'Finance', href: '/admin/finance', show: (c) => has(c, 'payouts.read', 'ledger.read', 'members.kyc.approve') },
  { id: 'accounts', label: 'Accounts', href: '/admin/accounts', show: (c) => has(c, 'access.users.read') },
  { id: 'access', label: 'Access and approvals', href: '/admin/access', show: (c) => has(c, 'access.sets.read') },
  { id: 'grievances', label: 'Complaints', href: '/admin/grievances', show: (c) => has(c, 'cases.read') },
  { id: 'enquiries', label: 'Enquiries', href: '/admin/enquiries', show: (c) => has(c, 'cases.read') },
  { id: 'reviews', label: 'Reviews', href: '/admin/reviews', show: (c) => has(c, 'catalog.publish') },
  { id: 'website', label: 'Website', href: '/admin/website', show: (c) => has(c, 'system.settings.configure') },
  { id: 'pages', label: 'Legal and help pages', href: '/admin/pages', show: (c) => has(c, 'site.pages.edit', 'site.pages.publish') },
  { id: 'audit', label: 'Audit log', href: '/admin/audit', show: (c) => has(c, 'audit.read') },
  { id: 'system', label: 'System', href: '/developer', show: (_c, r) => r.includes('developer') },
];

export function staffAreas(account: Account): Item[] {
  return STAFF_AREAS.filter((a) => a.show(account.permissions ?? [], account.roles));
}

export function StaffNav({ account, current }: { account: Account; current: StaffArea }) {
  return (
    <nav className="tabs staff" aria-label="Staff menu">
      {staffAreas(account).map((a) => (
        <Link key={a.id} href={a.href} aria-current={a.id === current ? 'page' : undefined}>
          {a.label}
        </Link>
      ))}
    </nav>
  );
}
