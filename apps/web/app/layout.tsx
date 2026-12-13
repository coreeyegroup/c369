import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { currentAccount } from '../lib/session';
import './globals.css';

export const metadata: Metadata = {
  title: 'Connect369',
  description: 'Connect369: domestic and international tour packages.',
  robots: { index: false, follow: false }, // not public until the pilot release is approved
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const account = await currentAccount();
  return (
    <html lang="en-IN">
      <body>
        <nav aria-label="Main">
          <Link href="/" className="brand">
            Connect369
          </Link>
          <span className="spacer" />
          {account ? (
            <>
              <Link href="/dashboard">Dashboards</Link>
              <Link href="/account">{account.displayName}</Link>
            </>
          ) : (
            <Link href="/sign-in">Sign in</Link>
          )}
        </nav>
        {children}
      </body>
    </html>
  );
}
