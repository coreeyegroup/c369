/**
 * Travel partners page (0.22.0, DEC-32), shown while the Website setting travel_partners_page is on. The company sells
 * and answers for each trip and outsources the running of it to one or several travel companies; this page tells
 * travel companies how that works, what is checked, and how to get in touch.
 * Must never: promise volumes, rates or payment terms that are not in a signed agreement, or collect a partner's
 * documents here (they are exchanged under the agreement). Consumers: travel companies; the footer and home link here.
 */
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Photo } from '../../components/Photo';
import { siteSettings } from '../../lib/session';
import { real, tel } from '../../lib/site';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const site = await siteSettings();
  return { title: `Travel partners · ${site.brand_name}`, description: `For travel companies: run trips that ${site.brand_name} sells and stands behind.` };
}

const CHECKS = [
  ['Registration and licences', 'Company registration, GST and the tourism and transport licences the work needs.'],
  ['Insurance and safety', 'Liability cover, vehicle fitness and guide credentials.'],
  ['References', 'Past clients, and a first departure we review closely.'],
  ['A written agreement', 'Service levels, refunds, response times and data protection.'],
  ['Ongoing review', 'Traveller feedback after every trip, reviewed regularly.'],
];

export default async function TravelPartners() {
  const site = await siteSettings();
  if (!site.travel_partners_page) notFound();
  const contact = real(site.partners_contact) || real(site.contact_email) || real(site.contact_phone);
  const isEmail = contact.includes('@');
  return (
    <main className="th">
      <section className="wrap th-page-hero" aria-labelledby="tp-title">
        <div>
          <p className="k">For travel companies</p>
          <h1 id="tp-title">Run trips that we sell and stand behind.</h1>
          <p className="lead">
            {site.brand_name} sells group, custom and privilege trips across India and abroad. Each trip is run by one or several established travel companies, and we name every one of them to the
            traveller. If you run good trips, we would like to talk.
          </p>
          <Link className="btn solid" href="#apply">
            Partner with us
          </Link>
        </div>
        <div className="pic">
          <Photo photo={{ src: 'stock:trek-sunrise', alt: 'Travellers at a hilltop watchtower at sunrise', focal: '50% 50%' }} sizes="(max-width: 980px) 100vw, 45vw" priority />
        </div>
      </section>

      <section className="sec stone" aria-labelledby="tp-roles">
        <div className="wrap">
          <div className="sec-top">
            <div>
              <p className="k">How the arrangement works</p>
              <h2 id="tp-roles">Clear roles, written down.</h2>
            </div>
          </div>
          <div className="th-roles">
            <div>
              <h3>{site.brand_name} handles</h3>
              <ul>
                <li>Selling, marketing and customer payments</li>
                <li>Trip pages, prices and booking records</li>
                <li>The traveller&apos;s questions before and during the trip</li>
                <li>Complaints, refunds and the Grievance Officer</li>
              </ul>
            </div>
            <div>
              <h3>You handle</h3>
              <ul>
                <li>Running your part of the trip to the agreed plan</li>
                <li>Licensed guides, vehicles, stays and permits</li>
                <li>A local contact reachable during every departure</li>
                <li>Confirming each trip was completed</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section className="sec band" aria-labelledby="tp-kinds">
        <div className="wrap">
          <div className="sec-top">
            <div>
              <p className="k">Who we work with</p>
              <h2 id="tp-kinds">One partner or several on each trip.</h2>
            </div>
          </div>
          <div className="th-kinds">
            <div>
              <b>Destination operators</b>
              <span>Ground handling, guides and transport in one region.</span>
            </div>
            <div>
              <b>Group tour companies</b>
              <span>Fixed departures that we sell and you operate.</span>
            </div>
            <div>
              <b>Flight and visa partners</b>
              <span>Consolidators and agents for international trips.</span>
            </div>
            <div>
              <b>Hotels and luxury stays</b>
              <span>For custom and privilege journeys, named to the traveller.</span>
            </div>
          </div>
        </div>
      </section>

      <section className="sec" aria-labelledby="tp-checks">
        <div className="wrap two">
          <div>
            <p className="k">Before your first departure</p>
            <h2 id="tp-checks" className="h2">
              What every partner is checked for.
            </h2>
            <p className="soft" style={{ marginTop: 16, maxWidth: '38ch' }}>
              Payment for each booking follows the schedule in your agreement, with a statement for every payment.
            </p>
          </div>
          <ol className="th-numbered">
            {CHECKS.map(([t, d], i) => (
              <li key={t}>
                <span className="n">{['i.', 'ii.', 'iii.', 'iv.', 'v.'][i]}</span>
                <div>
                  <b>{t}</b>
                  <span>{d}</span>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="sec stone" id="apply" aria-labelledby="tp-apply">
        <div className="wrap two">
          <div>
            <p className="k">Get in touch</p>
            <h2 id="tp-apply" className="h2">
              Tell us about your company.
            </h2>
          </div>
          <div>
            <p>Tell us your company name, city, the regions you cover, what you run, and who we should speak to.</p>
            <p className="th-actions">
              {contact ? (
                <a className="btn solid" href={isEmail ? `mailto:${contact}?subject=${encodeURIComponent('Travel partner enquiry')}` : tel(contact)}>
                  {isEmail ? `Write to ${contact}` : `Call ${contact}`}
                </a>
              ) : null}
              <Link className="btn" href="/contact">
                Contact us
              </Link>
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
