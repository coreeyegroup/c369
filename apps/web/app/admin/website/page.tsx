/**
 * Website settings (0.9.0, DEC-19): the texts customers see (business name, tagline, introduction, contact details,
 * office hours, address) and which tours the home page features. Each has a standard default; changes need a reason
 * and are audited.
 * Must never: hold secrets (everything here is public) or be reachable without system.settings.configure.
 */
import Link from 'next/link';
import { StaffNav } from '../../../components/StaffNav';
import { WebsiteSettings } from '../../../components/WebsiteSettings';
import { publicTours, siteSettings } from '../../../lib/session';
import { requireStaff } from '../../../lib/staff';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Website · Connect369' };

export default async function WebsitePage() {
  const account = await requireStaff('/admin/website', ['system.settings.configure']);
  const [site, tours] = await Promise.all([siteSettings(), publicTours()]);
  return (
    <main className="dash">
      <StaffNav account={account} current="website" />
      <h1>Website</h1>
      <p>
        What customers read on the <Link href="/">home page</Link>, in the site footer and at the end of booking emails. Each text starts with a standard value; change one at a
        time and give a reason (it goes into the audit log). Tour photos are added in each tour’s draft under <Link href="/admin/tours">Tours</Link>.
      </p>
      <WebsiteSettings site={site} onSale={(tours ?? []).map((t) => ({ code: t.code, title: t.version.title }))} />
    </main>
  );
}
