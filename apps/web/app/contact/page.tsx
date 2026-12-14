/**
 * Contact page (0.10.0, DEC-20): how to reach the tour desk, the registered office and the complaint route, from the
 * Website settings.
 * Must never: show an empty contact method (each line shows only when its setting is filled in).
 */
import Link from 'next/link';
import { siteSettings } from '../../lib/session';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Contact · Connect369' };

export default async function Contact() {
  const site = await siteSettings();
  const ways = [
    site.contact_phone && { label: 'Phone', value: site.contact_phone, href: `tel:${site.contact_phone.replace(/[^\d+]/g, '')}` },
    site.contact_whatsapp && { label: 'WhatsApp', value: site.contact_whatsapp, href: `https://wa.me/${site.contact_whatsapp.replace(/\D/g, '')}` },
    site.contact_email && { label: 'Email', value: site.contact_email, href: `mailto:${site.contact_email}` },
  ].filter((x): x is { label: string; value: string; href: string } => !!x);
  return (
    <main className="narrow">
      <h1>Contact us</h1>
      <h2>Tour desk</h2>
      {ways.length > 0 ? (
        <ul className="contact">
          {ways.map((c) => (
            <li key={c.label}>
              {c.label}: <a href={c.href}>{c.value}</a>
            </li>
          ))}
        </ul>
      ) : (
        <p>Contact details will appear here soon.</p>
      )}
      {site.office_hours && <p className="note">{site.office_hours}</p>}
      <p>
        Already booked? <Link href="/booking/lookup">Find your booking</Link> with your reference and email.
      </p>
      <h2>Office</h2>
      <p>
        <strong>{site.legal_name}</strong>
        {site.registered_office && (
          <>
            <br />
            Registered office: {site.registered_office}
          </>
        )}
        {site.address && site.address !== site.registered_office && (
          <>
            <br />
            Office: {site.address}
          </>
        )}
      </p>
      {site.branch_offices && (
        <>
          <h3>Branch offices</h3>
          <ul>
            {site.branch_offices
              .split('\n')
              .filter(Boolean)
              .map((b) => (
                <li key={b}>{b}</li>
              ))}
          </ul>
        </>
      )}
      <h2>Complaints</h2>
      <p>
        Not happy with something? <Link href="/grievance">Write to our Grievance Officer</Link>. You get a ticket number at once.
      </p>
    </main>
  );
}
