/**
 * The frame of the signed-in area for Customers and Members (0.27.0, DEC-38): one menu (at the side on wide screens, two
 * short rows on phones), the page title and the page. Members see "Business" with its pages; Customers see no Member
 * Program links at all, because buying never asks anyone to join. People with staff or Freelancer access also get a
 * link to those dashboards.
 * Must never: decide access (guard.ts and the API do), or show the business menu to someone who is not a Member, except in
 * a staff preview.
 * Consumers: /customer, /customer/trips, /customer/payments, /member and its pages, /account.
 */
import Link from 'next/link';
import type { Account } from '@c369/contracts';
import { SignOutButton } from '../SignOutButton';
import { WORKSPACES, canOpen } from '../../lib/workspaces';
import './my.css';

export type MyArea = 'home' | 'trips' | 'payments' | 'sales' | 'share' | 'statements' | 'payouts' | 'membership' | 'questions' | 'account';

const BUSINESS: { id: MyArea; label: string; href: string }[] = [
  { id: 'sales', label: 'Sales', href: '/member/sales' },
  { id: 'share', label: 'Share', href: '/member/share' },
  { id: 'statements', label: 'Statements', href: '/member/statements' },
  { id: 'payouts', label: 'Payouts', href: '/member/payouts' },
  { id: 'membership', label: 'Membership', href: '/member/membership' },
  { id: 'questions', label: 'Questions', href: '/member/questions' },
];

export const homeOf = (account: Account) => (account.roles.includes('member') ? '/member' : '/customer');

export function MyShell({ account, area, title, lead, preview = false, children }: { account: Account; area: MyArea; title: string; lead?: string; preview?: boolean; children: React.ReactNode }) {
  const business = account.roles.includes('member') || preview;
  const inBusiness = BUSINESS.some((b) => b.id === area);
  const more = WORKSPACES.some((w) => w.id !== 'customer' && w.id !== 'member' && canOpen(w, account.roles, account.permissions));
  const link = (id: MyArea, label: string, href: string) => (
    <Link href={href} aria-current={id === area ? 'page' : undefined}>
      {label}
    </Link>
  );
  return (
    <main className="dash my">
      <div className="my-side">
        <p className="my-who">
          <strong>{account.displayName}</strong>
          {account.memberId && <span>Member ID {account.memberId}</span>}
        </p>
        <nav aria-label="Your area">
          <ul className="my-nav">
            <li>{link('home', 'Home', preview ? '/member' : homeOf(account))}</li>
            <li>{link('trips', 'Trips', '/customer/trips')}</li>
            <li>{link('payments', 'Payments', '/customer/payments')}</li>
            {business && (
              <li className={`my-group${inBusiness ? ' on' : ''}`}>
                <Link href="/member/sales" className="my-parent" data-on={inBusiness || undefined}>
                  Business
                </Link>
                <ul>
                  {BUSINESS.map((b) => (
                    <li key={b.id}>{link(b.id, b.label, b.href)}</li>
                  ))}
                </ul>
              </li>
            )}
            <li>{link('account', 'Profile', '/account')}</li>
          </ul>
        </nav>
        <div className="my-foot">
          {more && <Link href="/dashboard">All dashboards</Link>}
          {area !== 'account' && <SignOutButton />}
        </div>
      </div>
      <div className="my-page">
        <header className="my-head">
          <h1>{title}</h1>
          {lead && <p>{lead}</p>}
          {preview && (
            <p className="banner" role="status">
              Preview: you don&apos;t hold the Member role. The pages show their layout only.
            </p>
          )}
        </header>
        {children}
      </div>
    </main>
  );
}

/** One titled block of a page. */
export function Block({ title, action, children, id }: { title: string; action?: React.ReactNode; children: React.ReactNode; id?: string }) {
  return (
    <section className="my-block" aria-label={title} id={id}>
      <div className="my-block-head">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function LoadError({ what }: { what: string }) {
  return (
    <p className="error" role="alert">
      {what} could not be loaded. Reload the page to try again.
    </p>
  );
}
