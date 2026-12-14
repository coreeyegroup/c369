/**
 * Website pages (0.10.0, DEC-20): About, help and legal pages, versioned, with a second person publishing.
 * Must never: be reachable without site.pages.edit or site.pages.publish (the API checks every action again).
 */
import { StaffNav } from '../../../components/StaffNav';
import { PagesManager } from '../../../components/PagesManager';
import { adminPages } from '../../../lib/session';
import { requireStaff } from '../../../lib/staff';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Website pages · Connect369' };

export default async function PagesPage() {
  const account = await requireStaff('/admin/pages', ['site.pages.edit', 'site.pages.publish']);
  const pages = await adminPages();
  const can = account.permissions ?? [];
  return (
    <main className="dash">
      <StaffNav account={account} current="pages" />
      <h1>Website pages</h1>
      <p>
        The About, help and legal pages. Until a version is published, the public sees the standard text of this release; legal texts there are marked as placeholders. Write a
        version, choose the date it takes effect and submit it; a different person publishes it. Published versions are kept and never changed.
      </p>
      {pages === null ? (
        <p className="error" role="alert">
          Pages could not be loaded. Please try again.
        </p>
      ) : (
        <PagesManager pages={pages} canEdit={can.includes('site.pages.edit')} canPublish={can.includes('site.pages.publish')} me={account.id} />
      )}
    </main>
  );
}
