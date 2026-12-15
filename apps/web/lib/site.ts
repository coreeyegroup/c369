/**
 * Helpers for the public website texts (0.17.0, DEC-27): reading "Key | value" setting lines, keeping placeholder
 * values off public pages, contact links, the site's public address for search engines and shared links, and the
 * world-region and travel-style pages' web addresses.
 * Must never: change a setting (read only), or show a value marked [Placeholder] or an example.com address to the
 * public (staff still see them on the Website page, and `npm run launch:check` refuses them).
 * Consumers: layout, footer, contact, About, tour, destination and travel-style pages, sitemap and robots.
 */
import { PLACEHOLDER_MARK } from '@c369/contracts';

/** True for a value that must be replaced before launch: a [Placeholder] text or an example.com address. */
export const isPlaceholder = (v: string | null | undefined) => !!v && (v.includes(PLACEHOLDER_MARK) || /@example\.(com|test)$/i.test(v.trim()));
/** The value, or '' when it is still a placeholder. */
export const real = (v: string | null | undefined) => (v && !isPlaceholder(v) ? v : '');

/** "India | text" lines → a lookup by the first part (case-insensitive). */
export function pairs(lines: string[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const l of lines) {
    const i = l.indexOf('|');
    if (i > 0) m.set(l.slice(0, i).trim().toLowerCase(), l.slice(i + 1).trim());
  }
  return m;
}
export const pick = (lines: string[], key: string) => pairs(lines).get(key.toLowerCase()) ?? '';

/** "Name | Role | photo id" lines. */
export function teamOf(lines: string[]): { name: string; role: string; photo: string }[] {
  return lines
    .map((l) => l.split('|').map((x) => x.trim()))
    .filter((p) => p[0])
    .map(([name, role = '', photo = '']) => ({ name, role, photo: /^[0-9a-f-]{36}$/i.test(photo) ? photo.toLowerCase() : '' }));
}

export const tel = (n: string) => `tel:${n.replace(/[^\d+]/g, '')}`;
export const whatsapp = (n: string, text?: string) => `https://wa.me/${n.replace(/\D/g, '')}${text ? `?text=${encodeURIComponent(text)}` : ''}`;

/** The public address of the site (PUBLIC_URL), without a trailing slash; used for canonical links and sitemaps. */
export const publicUrl = () => (process.env.PUBLIC_URL ?? 'http://localhost:3100').replace(/\/+$/, '');

/** Web addresses of the destination and travel-style pages: "Middle East" ↔ "middle-east". */
export const slugOf = (name: string) => name.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const fromSlug = <T extends string>(slug: string, names: readonly T[]): T | null => names.find((n) => slugOf(n) === slug) ?? null;

/**
 * A page body as the public sees it: paragraphs holding a placeholder are left out, and so is a heading left with
 * nothing under it. Returns '' when nothing real is left, so the page can say it is being finalised.
 */
export function withoutPlaceholders(body: string): string {
  const blocks = body.replace(/\r\n/g, '\n').split(/\n\s*\n/).map((b) => b.trim()).filter((b) => b && !isPlaceholder(b));
  const level = (b: string) => (b.startsWith('### ') ? 3 : b.startsWith('## ') ? 2 : 0);
  const kept = blocks.filter((b, i) => !level(b) || (i < blocks.length - 1 && (level(blocks[i + 1]) === 0 || level(blocks[i + 1]) > level(b))));
  return kept.some((b) => !b.startsWith('#')) ? kept.join('\n\n') : '';
}
