/**
 * Contact and plan a trip (0.10.0, DEC-20; 0.17.0, DEC-27). The ways to reach us (call, WhatsApp, email, office
 * hours) as buttons, a custom-trip request that always works (even before phone numbers are set), when we reply,
 * finding a booking, the registered office and the complaint route, from the Website settings.
 * Must never: show an empty contact method or a value still marked [Placeholder] (each shows only when it is real).
 */
import type { Metadata } from 'next';
import Link from 'next/link';
import { TripEnquiry } from '../../components/TripEnquiry';
import { siteSettings } from '../../lib/session';
import { real, tel, whatsapp } from '../../lib/site';

export const dynamic = 'force-dynamic';
export async function generateMetadata(): Promise<Metadata> {
  const site = await siteSettings();
  return { title: `Talk to us and plan a trip · ${site.brand_name}`, description: `Call, WhatsApp or write to ${site.brand_name}, or tell us about the trip you have in mind.` };
}

export default async function Contact() {
  const site = await siteSettings();
  const phone = real(site.contact_phone);
  const wa = real(site.contact_whatsapp);
  const email = real(site.contact_email);
  const legalName = real(site.legal_name);
  const office = real(site.registered_office);
  return (
    <main className="wide contact-page">
      <header className="page-head">
        <p className="label">We are here to help</p>
        <h1>Talk to us</h1>
        <p className="lead">Questions about a journey, a trip you are dreaming of, or a booking you have made: a real person reads every message.</p>
      </header>
      <div className="contact-grid">
        <section aria-labelledby="ways-h" className="ways">
          <h2 id="ways-h">Reach us directly</h2>
          {phone || wa || email ? (
            <ul className="reach-list big">
              {phone && (
                <li>
                  <a className="button" href={tel(phone)}>
                    Call {phone}
                  </a>
                </li>
              )}
              {wa && (
                <li>
                  <a className="button ghost" href={whatsapp(wa, `Hello ${site.brand_name}, I would like some help with a trip.`)} rel="noopener">
                    WhatsApp {wa}
                  </a>
                </li>
              )}
              {email && (
                <li>
                  <a href={`mailto:${email}`}>{email}</a>
                </li>
              )}
            </ul>
          ) : (
            <p>Send us a message with the form and we will reply by email, phone or WhatsApp, whichever you choose.</p>
          )}
          {site.office_hours && <p className="note">{site.office_hours}</p>}
          {site.reply_promise && <p className="note">{site.reply_promise}</p>}
          <h3>Already booked?</h3>
          <p>
            <Link href="/booking/lookup">Find your booking</Link> with your reference and email, or open the link in your booking email.
          </p>
          <h3>Not happy with something?</h3>
          <p>
            <Link href="/grievance">Write to our Grievance Officer</Link>. You get a reference at once.
          </p>
          {(legalName || office || site.address) && (
            <>
              <h3>Our office</h3>
              <p>
                {legalName && <strong>{legalName}</strong>}
                {office && (
                  <>
                    <br />
                    Registered office: {office}
                  </>
                )}
                {site.address && site.address !== office && (
                  <>
                    <br />
                    Office: {site.address}
                  </>
                )}
              </p>
              {site.branch_offices && (
                <ul>
                  {site.branch_offices
                    .split('\n')
                    .filter(Boolean)
                    .map((b) => (
                      <li key={b}>{b}</li>
                    ))}
                </ul>
              )}
            </>
          )}
        </section>
        <section aria-labelledby="plan-h" id="plan" className="plan-box">
          <h2 id="plan-h">Plan a trip with us</h2>
          <p>{site.custom_trip_text || 'Tell us where you would like to go and we will shape a journey around you.'}</p>
          <TripEnquiry service="custom_trip" replyPromise={site.reply_promise} />
        </section>
      </div>
    </main>
  );
}
