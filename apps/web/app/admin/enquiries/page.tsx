/**
 * Enquiries desk (0.15.0, DEC-25): private consultation requests from the Private Travel & Experiences page, new
 * first. Staff with cases.update move each from New to In conversation to Closed, with an internal note.
 * Must never: be reachable without cases.read (the API checks every action again).
 */
import Link from 'next/link';
import { ENQUIRY_STATUSES, ENQUIRY_STATUS_WORDS } from '@c369/contracts';
import { EnquiryDesk } from '../../../components/EnquiryDesk';
import { StaffNav } from '../../../components/StaffNav';
import { adminEnquiries } from '../../../lib/session';
import { requireStaff } from '../../../lib/staff';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Enquiries · Connect369' };

export default async function EnquiriesPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const account = await requireStaff('/admin/enquiries', ['cases.read']);
  const raw = (await searchParams).status;
  const status = (ENQUIRY_STATUSES as readonly string[]).includes(raw ?? '') ? raw : undefined;
  const rows = await adminEnquiries(status);
  return (
    <main className="dash">
      <StaffNav account={account} current="enquiries" />
      <h1>Enquiries</h1>
      <p>Private consultation requests from the Private Travel page. Contact each person in the way they asked, discreetly; notes here are internal and never sent.</p>
      <nav className="tabs" aria-label="Enquiry status">
        <Link href="/admin/enquiries" aria-current={!status ? 'page' : undefined}>
          All
        </Link>
        {ENQUIRY_STATUSES.map((s) => (
          <Link key={s} href={`/admin/enquiries?status=${s}`} aria-current={status === s ? 'page' : undefined}>
            {ENQUIRY_STATUS_WORDS[s]}
          </Link>
        ))}
      </nav>
      {rows === null ? (
        <p className="error" role="alert">
          Enquiries could not be loaded. Please try again.
        </p>
      ) : (
        <EnquiryDesk rows={rows} canUpdate={(account.permissions ?? []).includes('cases.update')} />
      )}
    </main>
  );
}
