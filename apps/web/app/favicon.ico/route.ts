/**
 * /favicon.ico (0.17.0, DEC-27): browsers and link previews ask for it by this name; answer with the site's emblem
 * (app/icon.svg) instead of a 404 on every page.
 * Must never: serve anything but the bundled icon.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export const dynamic = 'force-static';

export async function GET(): Promise<Response> {
  const svg = await readFile(join(process.cwd(), 'app', 'icon.svg'));
  return new Response(svg, { headers: { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=86400' } });
}
