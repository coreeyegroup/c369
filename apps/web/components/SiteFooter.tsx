/**
 * Footer of every page (0.10.0, DEC-20): help and legal links, the registered company name, office and registration
 * numbers, and the contact line, as the Consumer Protection (Direct Selling) Rules, 2021 ask a website to show.
 * Sign-in links show only to signed-out visitors. 0.11.0 (DEC-21): restyled with the word mark, and a line saying that
 * the named operators run the tours, while the Website shows operators. 0.14.0 (DEC-24): the 3-6-9 emblem by the
 * word mark while fx_motif is on.
 * Must never: link to the Member Program from customer pages beyond the footer (owner, 14 Dec 2026: "Partner with
 * us" in the menu and footer only, once those pages exist), or show staff links beyond "Staff sign-in".
 */
import Link from 'next/link';
import type { SiteSettings } from '@c369/contracts';
import { BrandName } from './BrandName';
import { Emblem } from './Emblem';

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

export function SiteFooter({ site, signedIn }: { site: SiteSettings; signedIn: boolean }) {
  const contact = [site.contact_phone, site.contact_email].filter(Boolean).join(' · ');
  return (
    <footer className="site">
      <div className="footer-cols">
        <div className="footer-brand">
          {site.fx_motif && <Emblem size={44} className="footer-emblem" turning />}
          <BrandName name={site.brand_name} />
          {site.tagline && <p>{site.tagline}</p>}
        </div>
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
        {!signedIn && (
          <nav aria-label="Sign in">
            <h2>Sign in</h2>
            <ul>
              <li>
                <Link href="/sign-in">Customer account</Link>
              </li>
              <li>
                <Link href="/member/sign-in">Member login</Link>
              </li>
              <li>
                <Link href="/admin/sign-in">Staff sign-in</Link>
              </li>
            </ul>
          </nav>
        )}
      </div>
      <div className="legal-identity" data-testid="legal-identity">
        <p>
          <strong>{site.legal_name}</strong>
          {site.brand_name && site.brand_name !== site.legal_name && <> (trading as {site.brand_name})</>}
        </p>
        {site.registered_office && <p>Registered office: {site.registered_office}</p>}
        {site.branch_offices && <p>Branch offices: {site.branch_offices.split('\n').filter(Boolean).join(' · ')}</p>}
        {site.registration_numbers && <p>{site.registration_numbers}</p>}
        {contact && <p className="contact-line">{contact}</p>}
        {site.show_operator && <p>Tours are run by the independent operators named on each tour page. {site.brand_name} sells them and handles payment, support and complaints.</p>}
      </div>
    </footer>
  );
}
