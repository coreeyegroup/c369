/**
 * Site frame for every page. 0.16.0 (DEC-26) traveller-first redesign: one clean header (brand with the 369 emblem,
 * where to go, private travel, plan a trip, the light, dark and device switch, and sign-in) and the footer. The colour
 * mode is resolved in <head> before the page paints, from the visitor's own choice or the Website setting color_mode
 * (default: follow the device), so nobody sees a flash of the wrong mode. Help, booking look-up and contact details
 * sit in the menu and footer rather than in a bar above the header.
 * History: 0.11.0 frame (DEC-21), 0.14.0 reveal and effect speed (DEC-24), 0.15.0 themes (DEC-25; site_theme retired).
 * On phones the browse links fold into a menu button that works without script. Fonts are served from this site.
 * Must never: show staff links to customers beyond "Staff sign-in", or put Member Program links in the header beyond
 * the menu (owner, 14 Dec 2026: "Partner with us" in the menu and footer only, once those pages exist).
 */
import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import '@fontsource-variable/inter';
import '@fontsource-variable/cormorant-garamond';
import { Reveal } from '../components/Reveal';
import { BrandName } from '../components/BrandName';
import { Emblem } from '../components/Emblem';
import { ModeToggle } from '../components/ModeToggle';
import { modeScript } from '../lib/mode';
import { SiteFooter } from '../components/SiteFooter';
import { currentAccount, siteSettings } from '../lib/session';
import './globals.css';

export const metadata: Metadata = {
  title: 'Connect369',
  description: 'Connect369: handpicked journeys across India and the world.',
  robots: { index: false, follow: false }, // not public until the pilot release is approved
};

export async function generateViewport(): Promise<Viewport> {
  return {
    width: 'device-width',
    initialScale: 1,
    themeColor: [
      { media: '(prefers-color-scheme: light)', color: '#fbfaf7' },
      { media: '(prefers-color-scheme: dark)', color: '#0b0e14' },
    ],
    colorScheme: 'light dark',
  };
}

/** The browse links, shown in the header on wide screens and in the menu on phones. */
const BROWSE = [
  { href: '/tours', label: 'Destinations' },
  { href: '/tours?category=domestic', label: 'India' },
  { href: '/tours?category=international', label: 'International' },
  { href: '/contact', label: 'Plan a trip' },
];

const tel = (n: string) => `tel:${n.replace(/[^\d+]/g, '')}`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [account, site] = await Promise.all([currentAccount(), siteSettings()]);
  const browse = site.private_enabled ? [...BROWSE.slice(0, 3), { href: '/private', label: site.private_menu_label }, ...BROWSE.slice(3)] : BROWSE;
  const first = site.color_mode === 'dark' ? 'dark' : 'light';
  return (
    <html lang="en-IN" data-theme={first} data-mode={site.color_mode} suppressHydrationWarning>
      <head>
        {/* Before paint: the visitor's saved mode, or the site's; "system" follows the device. */}
        <script dangerouslySetInnerHTML={{ __html: modeScript(site.color_mode) }} />
      </head>
      <body data-fx-speed={site.fx_speed}>
        <a className="skip" href="#content">
          Skip to content
        </a>
        <header className="site-header">
          <nav aria-label="Main" className="mainbar wrap">
            <Link href="/" className="brand" aria-label={`${site.brand_name} home`}>
              {site.fx_motif && <Emblem size={30} className="brand-emblem" />}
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
            {site.mode_toggle && <ModeToggle fallback={site.color_mode} />}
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
                <li className="menu-account">
                  <Link href={account ? '/account' : '/sign-in'}>{account ? account.displayName : 'Sign in'}</Link>
                </li>
                <li>
                  <Link href="/booking/lookup">Find your booking</Link>
                </li>
                <li>
                  <Link href="/help">Help</Link>
                </li>
                {site.contact_phone && (
                  <li>
                    <a href={tel(site.contact_phone)}>Call {site.contact_phone}</a>
                  </li>
                )}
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
