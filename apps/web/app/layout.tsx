/**
 * Site frame for every page. 0.16.0 (DEC-26) traveller-first redesign: one clean header (brand with the 369 emblem,
 * where to go, private travel, plan a trip, the light, dark and device switch, and sign-in) and the footer. The colour
 * mode is resolved in <head> before the page paints, from the visitor's own choice or the Website setting color_mode
 * (default: follow the device), so nobody sees a flash of the wrong mode. Help, booking look-up and contact details
 * sit in the menu and footer rather than in a bar above the header.
 * History: 0.11.0 frame (DEC-21), 0.14.0 reveal and effect speed (DEC-24), 0.15.0 themes (DEC-25; site_theme retired).
 * On phones the browse links fold into a menu button that works without script. Fonts are served from this site.
 * 0.17.0 (DEC-27): the light, dark and device switch moves from the header to the menu and the footer; the header
 * keeps the browse links, a "Talk to us" link (WhatsApp or phone, once set) and a quiet sign-in link. The site's
 * title, description, Open Graph defaults and search-engine permission come from the Website settings
 * (search_indexing stays off until the public launch).
 * 0.18.0 (DEC-28): the header lies transparent over a photo banner and turns solid on scroll; Destinations opens a
 * mega menu of world regions with small photos and the destinations on sale (hover or keyboard focus, no script);
 * the light, dark and device switch returns to the header on wide screens; on phones the menu is a full-screen sheet
 * with large links and WhatsApp and call buttons at the foot; "Partner with us" joins the menu only while
 * partner_page is on.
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
import { HeaderScroll } from '../components/HeaderScroll';
import { Photo, TypeTile } from '../components/Photo';
import { WORLD_REGIONS, photoForPlace } from '@c369/contracts';
import { currentAccount, publicTours, sharedByName, siteSettings } from '../lib/session';
import { placesOf } from '../lib/places';
import { publicUrl, real, slugOf, tel, whatsapp } from '../lib/site';
import './globals.css';

export async function generateMetadata(): Promise<Metadata> {
  const site = await siteSettings();
  const description = site.intro || `${site.brand_name}: ${site.tagline}`;
  return {
    metadataBase: new URL(publicUrl()),
    title: `${site.brand_name} · ${site.tagline || 'Journeys across India and the world'}`,
    description,
    applicationName: site.brand_name,
    openGraph: { type: 'website', siteName: site.brand_name, title: site.brand_name, description, locale: 'en_IN' },
    twitter: { card: 'summary', title: site.brand_name, description },
    // Not public until the owner switches search_indexing on at the launch (Website settings).
    robots: site.search_indexing ? { index: true, follow: true } : { index: false, follow: false },
  };
}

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
  { href: '/destinations', label: 'Destinations' },
  { href: '/tours', label: 'Journeys' },
  { href: '/contact#plan', label: 'Plan a trip' },
];

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [account, site, tours] = await Promise.all([currentAccount(), siteSettings(), publicTours()]);
  // 0.21.0 (DEC-31): who shared this visit, only while the switch is on (counsel to approve the line first).
  const sharedBy = site.shared_by_line ? await sharedByName() : '';
  const browse = site.private_enabled ? [...BROWSE.slice(0, 2), { href: '/private', label: site.private_menu_label }, ...BROWSE.slice(2)] : BROWSE;
  const first = site.color_mode === 'dark' ? 'dark' : 'light';
  const waNumber = real(site.contact_whatsapp);
  const phone = real(site.contact_phone);
  const talk = waNumber ? whatsapp(waNumber, `Hello ${site.brand_name}, I would like help planning a trip.`) : phone ? tel(phone) : '';
  // Mega menu: each world region with its destinations on sale (most journeys first) and a small photo.
  const places = placesOf(tours ?? [], site);
  const mega = WORLD_REGIONS.map((r) => ({ region: r, photo: photoForPlace(site.site_photos, r), places: places.filter((p) => p.region === r).slice(0, 5) })).filter((c) => c.places.length > 0);
  const org = {
    '@context': 'https://schema.org',
    '@type': 'TravelAgency',
    name: site.brand_name,
    url: publicUrl(),
    description: site.intro || undefined,
    telephone: site.contact_phone || undefined,
    email: site.contact_email || undefined,
    openingHours: undefined,
  };
  return (
    <html lang="en-IN" data-theme={first} data-mode={site.color_mode} suppressHydrationWarning>
      <head>
        {/* Before paint: the visitor's saved mode, or the site's; "system" follows the device. */}
        <script dangerouslySetInnerHTML={{ __html: modeScript(site.color_mode) }} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(org).replace(/</g, '\\u003c') }} />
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
              {browse.map((l) =>
                l.href === '/destinations' && mega.length > 0 ? (
                  <li key={l.href} className="has-mega">
                    <Link href={l.href} aria-haspopup="true">
                      {l.label}
                    </Link>
                    <div className="mega-panel">
                      <div className="mega-cols">
                        {mega.map((c) => (
                          <div key={c.region} className="mega-col">
                            <Link href={`/destinations/${slugOf(c.region)}`} className="mega-region">
                              {c.photo ? <Photo photo={c.photo} decorative sizes="160px" /> : <TypeTile name={c.region} />}
                              <strong>{c.region}</strong>
                            </Link>
                            <ul>
                              {c.places.map((p) => (
                                <li key={p.name}>
                                  <Link href={`/tours?q=${encodeURIComponent(p.name)}`}>{p.name.split(',')[0]}</Link>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                      <Link href="/destinations" className="link-arrow">
                        All destinations
                      </Link>
                    </div>
                  </li>
                ) : (
                  <li key={l.href}>
                    <Link href={l.href}>{l.label}</Link>
                  </li>
                ),
              )}
            </ul>
            <span className="spacer" />
            <Link href="/tours#finder" className="icon-link search-link" aria-label="Search journeys">
              <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-4-4" />
              </svg>
            </Link>
            {talk && (
              <a href={talk} className="pill-link talk" rel="noopener">
                Talk to us
              </a>
            )}
            {site.mode_toggle && (
              <span className="wide-only header-mode">
                <ModeToggle fallback={site.color_mode} />
              </span>
            )}
            {account ? (
              <>
                <Link href="/dashboard" className="quiet wide-only">
                  Dashboards
                </Link>
                <Link href="/account" className="quiet wide-only">
                  {account.displayName}
                </Link>
              </>
            ) : (
              <Link href="/sign-in" className="quiet wide-only">
                Sign in
              </Link>
            )}
            <details className="menu">
              <summary aria-label="Menu">
                <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                  <path d="M4 7h16M4 12h16M4 17h16" />
                </svg>
              </summary>
              <div className="menu-sheet">
                <ul>
                  {browse.map((l) => (
                    <li key={l.href} className="menu-big">
                      <Link href={l.href}>{l.label}</Link>
                    </li>
                  ))}
                  <li>
                    <Link href="/tours?category=domestic">India</Link>
                  </li>
                  <li>
                    <Link href="/tours?category=international">International</Link>
                  </li>
                  <li>
                    <Link href="/booking/lookup">Find your booking</Link>
                  </li>
                  <li>
                    <Link href="/shortlist">Your shortlist</Link>
                  </li>
                  <li>
                    <Link href="/help">Help</Link>
                  </li>
                  {site.partner_page && (
                    <li>
                      <Link href="/partner">Partner with us</Link>
                    </li>
                  )}
                  <li className="menu-account">
                    <Link href={account ? '/account' : '/sign-in'}>{account ? account.displayName : 'Sign in'}</Link>
                  </li>
                  {site.mode_toggle && (
                    <li className="menu-mode">
                      <span>Appearance</span>
                      <ModeToggle fallback={site.color_mode} />
                    </li>
                  )}
                </ul>
                {(waNumber || phone) && (
                  <p className="menu-reach">
                    {waNumber && (
                      <a href={whatsapp(waNumber, `Hello ${site.brand_name}, I would like help planning a trip.`)} className="button" rel="noopener">
                        WhatsApp us
                      </a>
                    )}
                    {phone && (
                      <a href={tel(phone)} className="button ghost">
                        Call {phone}
                      </a>
                    )}
                  </p>
                )}
              </div>
            </details>
          </nav>
          {sharedBy && (
            <p className="shared-by" data-testid="shared-by">
              <span aria-hidden="true">✦</span> Shared with you by {sharedBy}. Same prices, same care.
            </p>
          )}
        </header>
        <div id="content">{children}</div>
        <SiteFooter site={site} signedIn={!!account} />
        {site.fx_reveal && <Reveal />}
        <HeaderScroll />
      </body>
    </html>
  );
}
