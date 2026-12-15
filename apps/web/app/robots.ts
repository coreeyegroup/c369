/**
 * robots.txt (0.17.0, DEC-27): closed to search engines until the owner switches on search_indexing at the public
 * launch; then open, except staff, account and booking pages, with the sitemap's address.
 * Must never: open the site to indexing while search_indexing is off.
 */
import type { MetadataRoute } from 'next';
import { siteSettings } from '../lib/session';
import { publicUrl } from '../lib/site';

export const dynamic = 'force-dynamic';

export default async function robots(): Promise<MetadataRoute.Robots> {
  const site = await siteSettings();
  if (!site.search_indexing) return { rules: { userAgent: '*', disallow: '/' } };
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/admin', '/developer', '/dashboard', '/account', '/booking', '/member', '/customer', '/freelancer', '/sign-in', '/register', '/shortlist'] },
    sitemap: `${publicUrl()}/sitemap.xml`,
  };
}
