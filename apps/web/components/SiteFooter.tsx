/**
 * Footer of every page (0.10.0, DEC-20): help and legal links, the registered company name, office and registration
 * numbers, and the contact line, as the Consumer Protection (Direct Selling) Rules, 2021 ask a website to show.
 * Sign-in links show only to signed-out visitors. 0.11.0 (DEC-21): restyled with the word mark, and a line saying that
 * the named operators run the tours, while the Website shows operators. 0.14.0 (DEC-24): the 3-6-9 emblem by the
 * word mark while fx_motif is on. 0.16.0 (DEC-26): an Explore column, the ways to reach us (phone, WhatsApp, email,
 * hours) beside the brand, and the operator line in travellers' words.
 * 0.17.0 (DEC-27): values still marked [Placeholder] stay off the public footer; memberships and approvals as a
 * strip once set; the light, dark and device switch; one quiet "Your account" link instead of a Sign in column (the
 * sign-in page itself offers Member and staff sign-in).
 * 0.22.0 (DEC-32): a "Work with us" column: Member Program and Member area (while member_program_page is on) and
 * "Become a travel partner" (while travel_partners_page is on).
 * 0.26.0 (DEC-36): the LinkUp369 logo stands in the footer; a renamed site keeps the emblem and word mark.
 * Must never: link to the Member Program from customer pages beyond the footer (owner, 14 Dec 2026: "Partner with
 * us" in the menu and footer only, once those pages exist), or show staff links beyond "Staff sign-in".
 */
import Link from 'next/link';
import type { SiteSettings } from '@c369/contracts';
import { BrandName } from './BrandName';
import { hasLogo } from './Logo';
import { Emblem } from './Emblem';
import { ModeToggle } from './ModeToggle';
import { real } from '../lib/site';

export const FOOTER_HELP = [
  { href: '/about', label: 'About us' },
  { href: '/how-it-works', label: 'How booking works' },
  { href: '/help', label: 'Help and FAQs' },
  { href: '/contact', label: 'Contact' },
  { href: '/booking/lookup', label: 'Find your booking' },
  { href: '/grievance', label: 'Complaints (Grievance Officer)' },
];
export const FOOTER_LEGAL = [
  { href: '/terms', label: 'Terms of use' },
  { href: '/booking-conditions', label: 'Booking conditions' },
  { href: '/cancellation-refund', label: 'Cancellation and refund' },
  { href: '/privacy', label: 'Privacy notice' },
  { href: '/direct-selling', label: 'Direct selling disclosures' },
  { href: '/accessibility', label: 'Accessibility' },
];

const tel = (n: string) => `tel:${n.replace(/[^\d+]/g, '')}`;
const wa = (n: string) => `https://wa.me/${n.replace(/\D/g, '')}`;

export function SiteFooter({ site, signedIn }: { site: SiteSettings; signedIn: boolean }) {
  const contact = [site.contact_phone, site.contact_email].filter(Boolean).join(' · ');
  const explore = [
    { href: '/tours', label: 'All journeys' },
    { href: '/tours?category=domestic', label: 'India' },
    { href: '/tours?category=international', label: 'International' },
    ...(site.private_enabled ? [{ href: '/private', label: site.private_menu_label }] : []),
    { href: '/contact#plan', label: 'Plan a trip' },
    { href: '/shortlist', label: 'Your shortlist' },
    ...(site.partner_page ? [{ href: '/partner', label: 'Partner with us' }] : []),
  ];
  const legalName = real(site.legal_name);
  const office = real(site.registered_office);
  const numbers = real(site.registration_numbers);
  return (
    <footer className="site">
      <div className="footer-cols">
        <div className="footer-brand">
          {hasLogo(site.brand_name) ? (
            // eslint-disable-next-line @next/next/no-img-element -- small packaged vector file
            <img src="/brand/logo-stacked-dark.svg" alt={site.brand_name} className="footer-logo" width={176} height={170} loading="lazy" />
          ) : (
            <>
              {site.fx_motif && <Emblem size={64} className="footer-emblem" turning />}
              <BrandName name={site.brand_name} />
            </>
          )}
          {site.tagline && <p>{site.tagline}</p>}
          <ul className="reach">
            {site.contact_phone && (
              <li>
                <a href={tel(site.contact_phone)}>{site.contact_phone}</a>
              </li>
            )}
            {site.contact_whatsapp && (
              <li>
                <a href={wa(site.contact_whatsapp)}>WhatsApp {site.contact_whatsapp}</a>
              </li>
            )}
            {site.contact_email && (
              <li>
                <a href={`mailto:${site.contact_email}`}>{site.contact_email}</a>
              </li>
            )}
            {site.office_hours && <li className="hours">{site.office_hours}</li>}
          </ul>
        </div>
        <nav aria-label="Explore">
          <h2>Explore</h2>
          <ul>
            {explore.map((l) => (
              <li key={l.href}>
                <Link href={l.href}>{l.label}</Link>
              </li>
            ))}
          </ul>
        </nav>
        {(site.member_program_page || site.travel_partners_page) && (
          <nav aria-label="Work with us">
            <h2>Work with us</h2>
            <ul>
              {site.member_program_page && (
                <li>
                  <Link href="/member-program">Member Program</Link>
                </li>
              )}
              {site.member_program_page && (
                <li>
                  <Link href="/member/sign-in">Member area</Link>
                </li>
              )}
              {site.travel_partners_page && (
                <li>
                  <Link href="/travel-partners">Become a travel partner</Link>
                </li>
              )}
            </ul>
          </nav>
        )}
        <nav aria-label="Help">
          <h2>Help</h2>
          <ul>
            {FOOTER_HELP.map((l) => (
              <li key={l.href}>
                <Link href={l.href}>{l.label}</Link>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-label="Legal">
          <h2>Legal</h2>
          <ul>
            {FOOTER_LEGAL.map((l) => (
              <li key={l.href}>
                <Link href={l.href}>{l.label}</Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      {site.memberships.length > 0 && (
        <ul className="memberships footer-memberships" aria-label="Memberships and approvals">
          {site.memberships.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
      <div className="footer-bar">
        {site.mode_toggle && (
          <div className="footer-mode">
            <span>Appearance</span>
            <ModeToggle fallback={site.color_mode} />
          </div>
        )}
        <p className="account-line">
          {signedIn ? <Link href="/account">Your account</Link> : <Link href="/sign-in">Sign in to your account</Link>}
        </p>
      </div>
      <div className="legal-identity" data-testid="legal-identity">
        {legalName && (
          <p>
            <strong>{legalName}</strong>
            {site.brand_name && site.brand_name !== legalName && <> (trading as {site.brand_name})</>}
          </p>
        )}
        {office && <p>Registered office: {office}</p>}
        {site.branch_offices && <p>Branch offices: {site.branch_offices.split('\n').filter(Boolean).join(' · ')}</p>}
        {numbers && <p>{numbers}</p>}
        {contact && <p className="contact-line">{contact}</p>}
        <p>
          <Link href="/photo-credits">Photo credits</Link>
        </p>
        {site.show_operator && <p>Each journey is run by the local partner named on its page. {site.brand_name} looks after your booking, payment and support.</p>}
      </div>
    </footer>
  );
}
