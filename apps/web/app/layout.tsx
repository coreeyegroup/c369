/**
 * Site frame for every page: main navigation with the business name from the Website settings, and a footer for
 * signed-out visitors with the contact line (0.9.0). Must never: show staff links to customers beyond "Staff sign-in".
 */
import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { currentAccount, siteSettings } from '../lib/session';
import './globals.css';

export const metadata: Metadata = {
  title: 'Connect369',
  description: 'Connect369: domestic and international tour packages.',
  robots: { index: false, follow: false }, // not public until the pilot release is approved
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [account, site] = await Promise.all([currentAccount(), siteSettings()]);
  return (
    <html lang="en-IN">
      <body>
        <nav aria-label="Main">
          <Link href="/" className="brand">
            {site.brand_name}
          </Link>
          <Link href="/tours">Tours</Link>
          <span className="spacer" />
          {account ? (
            <>
              <Link href="/dashboard">Dashboards</Link>
              <Link href="/account">{account.displayName}</Link>
            </>
          ) : (
            <Link href="/member/sign-in">Member login</Link>
          )}
        </nav>
        {children}
        {!account && (
          <footer className="site">
            <Link href="/tours">Tours</Link> · <Link href="/booking/lookup">Find your booking</Link> · <Link href="/sign-in">Customer account</Link> · <Link href="/member/sign-in">Member login</Link>{' '}
            · <Link href="/admin/sign-in">Staff sign-in</Link>
            {(site.contact_phone || site.contact_email) && (
              <span className="contact-line">
                {' · '}
                {[site.contact_phone, site.contact_email].filter(Boolean).join(' · ')}
              </span>
            )}
          </footer>
        )}
      </body>
    </html>
  );
}
