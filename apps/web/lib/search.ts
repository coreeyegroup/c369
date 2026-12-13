/**
 * Reads the account search box value from the page address.
 * Must never: pass more than one value or an over-long string on to the API.
 */
export function searchQuery(q: string | string[] | undefined): string {
  const v = Array.isArray(q) ? q[0] : q;
  return (v ?? '').trim().slice(0, 254);
}
