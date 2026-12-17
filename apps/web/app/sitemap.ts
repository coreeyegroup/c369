/**
 * sitemap.xml (0.17.0, DEC-27): the home page, every journey on sale, the destination and travel-style pages, and
 * the help and legal pages, at the public address (PUBLIC_URL). 0.22.0 (DEC-32): the Member Program and travel partner
 * pages while their Website settings are on.
 * Must never: list staff, account or booking pages, or a hidden tour (the public API leaves those out).
 */
import type { MetadataRoute } from 'next';
import { SITE_PAGES, WORLD_REGIONS } from '@c369/contracts';
import { publicTours, siteSettings } from '../lib/session';
import { publicUrl, slugOf } from '../lib/site';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = publicUrl();
  const [site, tours] = await Promise.all([siteSettings(), publicTours()]);
  const now = new Date();
  return [
    { url: `${base}/`, lastModified: now, changeFrequency: 'daily', priority: 1 },
    { url: `${base}/tours`, lastModified: now, changeFrequency: 'daily', priority: 0.9 },
    { url: `${base}/destinations`, lastModified: now, changeFrequency: 'weekly', priority: 0.7 },
    ...(tours ?? []).map((t) => ({ url: `${base}/tours/${t.code}`, lastModified: now, changeFrequency: 'weekly' as const, priority: 0.8 })),
    ...WORLD_REGIONS.map((r) => ({ url: `${base}/destinations/${slugOf(r)}`, lastModified: now, changeFrequency: 'weekly' as const, priority: 0.6 })),
    ...site.holiday_styles.map((s) => ({ url: `${base}/travel-styles/${slugOf(s)}`, lastModified: now, changeFrequency: 'weekly' as const, priority: 0.6 })),
    ...(site.private_enabled ? [{ url: `${base}/private`, lastModified: now, changeFrequency: 'monthly' as const, priority: 0.6 }] : []),
    ...(site.member_program_page ? [{ url: `${base}/member-program`, lastModified: now, changeFrequency: 'monthly' as const, priority: 0.4 }] : []),
    ...(site.travel_partners_page ? [{ url: `${base}/travel-partners`, lastModified: now, changeFrequency: 'monthly' as const, priority: 0.4 }] : []),
    { url: `${base}/contact`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    ...SITE_PAGES.filter((p) => p.slug !== 'partner' || site.partner_page).map((p) => ({ url: `${base}/${p.slug}`, lastModified: now, changeFrequency: 'monthly' as const, priority: 0.3 })),
  ];
}
