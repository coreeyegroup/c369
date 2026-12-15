/**
 * Grievance page (0.10.0, DEC-20): the Grievance Officer's name, designation and contacts, the Nodal Officer, the
 * timelines, and the complaint form, as the Consumer Protection (Direct Selling) Rules, 2021 ask.
 * 0.17.0 (DEC-27): a detail still marked [Placeholder] is not shown; an officer with no real details yet reads
 * "Write to us with the form below" so the complaint route always works.
 * Must never: hide the officer's details behind a form, or promise timelines other than the Website settings.
 */
import Link from 'next/link';
import { GrievanceForm } from '../../components/Grievance';
import { siteSettings } from '../../lib/session';
import { real } from '../../lib/site';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Complaints · Connect369' };

function Officer(props: { title: string; name: string; designation: string; email: string; phone: string }) {
  const { title } = props;
  const [name, designation, email, phone] = [real(props.name), real(props.designation), real(props.email), real(props.phone)];
  if (!name && !email && !phone)
    return (
      <div className="panel">
        <h3>{title}</h3>
        <p>Write to us with the form below. Every complaint reaches our {title} and gets a reference at once.</p>
      </div>
    );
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
