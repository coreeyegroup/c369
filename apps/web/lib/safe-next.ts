/**
 * Where to go after signing in: only a path on this same site. Anything else (other sites, "//host", "/\host",
 * "javascript:") falls back to the dashboards.
 * Why: a sign-in link with ?next=<attacker site> must not send a freshly signed-in person away (open redirect).
 * Must never: return an absolute URL.
 */
export function safeNext(next: string | null | undefined, fallback = '/dashboard'): string {
  if (!next || !next.startsWith('/')) return fallback;
  const base = 'https://c369.invalid';
  let url: URL;
  try {
    url = new URL(next, base);
  } catch {
    return fallback;
  }
  if (url.origin !== base) return fallback;
  return `${url.pathname}${url.search}${url.hash}`;
}
