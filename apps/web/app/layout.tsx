/**
 * Site frame for every page (0.11.0 redesign, DEC-21): a slim bar with the tour desk's hours and numbers and the help
 * links, the main header (brand, browse links, sign-in or account), and the footer with help and legal links and the
 * registered company details (0.10.0). On phones the browse links fold into a menu button that works without script.
 * Fonts are served from this site (packaged with the app), never from a third-party font service. 0.14.0 (DEC-24):
 * the scroll reveal joins every page while the Website setting fx_reveal is on; the body carries fx_speed so CSS
 * motion (the emblem) obeys "still" and "lively" too.
 * 0.15.0 (DEC-25): the html element carries the colour theme (site_theme: noir and gold by default, or ivory and
 * navy), the phone browser bar follows it, and the Private Travel link joins the browse links while it is switched on.
 * Must never: show staff links to customers beyond "Staff sign-in", or put Member Program links in the header beyond
 * the menu (owner, 14 Dec 2026: "Partner with us" in the menu and footer only, once those pages exist).
 */
import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import '@fontsource-variable/inter';
import '@fontsource-variable/cormorant-garamond';
import { Reveal } from '../components/Reveal';
import { BrandName } from '../components/BrandName';
import { SiteFooter } from '../components/SiteFooter';
import { currentAccount, siteSettings } from '../lib/session';
import './globals.css';

export const metadata: Metadata = {
  title: 'Connect369',
  description: 'Connect369: handpicked domestic and international holidays, run by operators we have checked.',
  robots: { index: false, follow: false }, // not public until the pilot release is approved
};

export async function generateViewport(): Promise<Viewport> {
  const site = await siteSettings();
  return { width: 'device-width', initialScale: 1, themeColor: site.site_theme === 'noir' ? '#0b0a08' : '#142233', colorScheme: site.site_theme === 'noir' ? 'dark' : 'light' };
}

/** The browse links, shown in the header on wide screens and in the menu on phones. */
const BROWSE = [
  { href: '/tours?category=domestic', label: 'India' },
  { href: '/tours?category=international', label: 'International' },
  { href: '/#styles', label: 'Holiday styles' },
  { href: '/tours', label: 'All tours' },
  { href: '/contact', label: 'Plan a custom trip' },
];

const tel = (n: string) => `tel:${n.replace(/[^\d+]/g, '')}`;
const wa = (n: string) => `https://wa.me/${n.replace(/\D/g, '')}`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [account, site] = await Promise.all([currentAccount(), siteSettings()]);
  const browse = site.private_enabled ? [...BROWSE.slice(0, 3), { href: '/private', label: site.private_menu_label }, ...BROWSE.slice(3)] : BROWSE;
  return (
    <html lang="en-IN" data-theme={site.site_theme}>
      <body data-fx-speed={site.fx_speed}>
        <a className="skip" href="#content">
          Skip to content
        </a>
        <header className="site-header">
          <div className="topbar">
            <div className="wrap">
              <span className="desk">
                {site.office_hours && <span>{site.office_hours}</span>}
                {site.contact_phone && (
                  <span>
                    Call <a href={tel(site.contact_phone)}>{site.contact_phone}</a>
                  </span>
                )}
                {site.contact_whatsapp && (
                  <span>
                    WhatsApp <a href={wa(site.contact_whatsapp)}>{site.contact_whatsapp}</a>
                  </span>
                )}
              </span>
              <span className="help">
                <Link href="/booking/lookup">Find your booking</Link>
                <Link href="/help">Help</Link>
                <Link href="/grievance">Complaints</Link>
              </span>
            </div>
          </div>
          <nav aria-label="Main" className="mainbar wrap">
            <Link href="/" className="brand" aria-label={`${site.brand_name} home`}>
              <BrandName name={site.brand_name} />
            </Link>
            <ul className="browse">
              {browse.map((l) => (
                <li key={l.href}>
                  <Link href={l.href}>{l.label}</Link>
                </li>
              ))}
            </ul>
            <span className="spacer" />
            {account ? (
              <>
                <Link href="/dashboard" className="quiet">
                  Dashboards
                </Link>
                <Link href="/account" className="pill-link">
                  {account.displayName}
                </Link>
              </>
            ) : (
              <Link href="/sign-in" className="pill-link">
                Sign in
              </Link>
            )}
            <details className="menu">
              <summary aria-label="Menu">
                <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                  <path d="M4 7h16M4 12h16M4 17h16" />
                </svg>
              </summary>
              <ul>
                {browse.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href}>{l.label}</Link>
                  </li>
                ))}
                <li>
                  <Link href="/booking/lookup">Find your booking</Link>
                </li>
                <li>
                  <Link href="/help">Help</Link>
                </li>
              </ul>
            </details>
          </nav>
        </header>
        <div id="content">{children}</div>
        <SiteFooter site={site} signedIn={!!account} />
        {site.fx_reveal && <Reveal />}
      </body>
    </html>
  );
}
