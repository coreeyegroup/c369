/**
 * Grievance page (0.10.0, DEC-20): the Grievance Officer's name, designation and contacts, the Nodal Officer, the
 * timelines, and the complaint form, as the Consumer Protection (Direct Selling) Rules, 2021 ask.
 * Must never: hide the officer's details behind a form, or promise timelines other than the Website settings.
 */
import Link from 'next/link';
import { GrievanceForm } from '../../components/Grievance';
import { siteSettings } from '../../lib/session';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Complaints · Connect369' };

function Officer({ title, name, designation, email, phone }: { title: string; name: string; designation: string; email: string; phone: string }) {
  return (
    <div className="panel">
      <h3>{title}</h3>
      <p>
        {name}
        {designation && `, ${designation}`}
        {email && (
          <>
            <br />
            Email: <a href={`mailto:${email}`}>{email}</a>
          </>
        )}
        {phone && (
          <>
            <br />
            Phone: {phone}
          </>
        )}
      </p>
    </div>
  );
}

export default async function Grievance() {
  const site = await siteSettings();
  const days = site.grievance_resolve_days;
  return (
    <main className="narrow">
      <h1>Complaints</h1>
      <p>
        Tell us what went wrong. You get a ticket number at once. We acknowledge every complaint within {site.grievance_ack_hours} hours and aim to resolve it within {days} day{days === 1 ? '' : 's'}.
        Already wrote to us? <Link href="/grievance/track">Track a complaint</Link>.
      </p>
      <div className="officers" data-testid="officers">
        <Officer title="Grievance Officer" name={site.grievance_officer_name} designation={site.grievance_officer_designation} email={site.grievance_officer_email} phone={site.grievance_officer_phone} />
        <Officer title="Nodal Officer" name={site.nodal_officer_name} designation={site.nodal_officer_designation} email={site.nodal_officer_email} phone={site.nodal_officer_phone} />
      </div>
      <h2>Write a complaint</h2>
      <GrievanceForm />
    </main>
  );
}
