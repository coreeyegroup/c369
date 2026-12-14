/**
 * Staff tour catalogue page (Phase 2). Opens for anyone whose permissions include the catalogue; the API decides
 * every action. Must never: be the only check on who may publish.
 */
import { notFound } from 'next/navigation';
import { TourManager } from '../../../components/TourManager';
import { StaffNav } from '../../../components/StaffNav';
import { requireAccount } from '../../../lib/guard';
import { adminTours, siteSettings } from '../../../lib/session';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Tour catalogue · Connect369' };

export default async function ToursAdmin() {
  const account = await requireAccount('/admin/tours', '/admin/sign-in');
  const can = account.permissions ?? [];
  if (!['catalog.read', 'catalog.tours.update', 'catalog.publish'].some((p) => can.includes(p))) notFound();
  const [tours, site] = await Promise.all([adminTours(), siteSettings()]);
  return (
    <main className="dash">
      <StaffNav account={account} current="tours" />
      <h1>Tour catalogue</h1>
      <p>Draft a tour, submit it, and a second person with the publish permission puts it on sale. Prices and policies are versioned: bookings keep the version they were made on.</p>
      {tours === null ? (
        <p className="error" role="alert">
          Tours could not be loaded. Try again.
        </p>
      ) : (
        <TourManager tours={tours} can={can} me={account.id} styles={site.holiday_styles} defaultModel={site.default_selling_model} />
      )}
    </main>
  );
}
