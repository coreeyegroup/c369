/**
 * Browser-side calls to the API (same origin; Caddy routes /api/* in production). Returns the parsed body and status;
 * a network failure becomes a readable message.
 * Must never: run on the server for a signed-in person (use lib/session.ts there), or swallow an error silently.
 */
export type ApiResult = { ok: boolean; status: number; data: any };

export async function api(method: string, url: string, body?: unknown): Promise<ApiResult> {
  try {
    const res = await fetch(url, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store' });
    const data = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: { message: 'Cannot reach the server. Check your connection and try again.' } };
  }
}

export const message = (r: ApiResult) => (typeof r.data?.message === 'string' ? r.data.message : Array.isArray(r.data?.message) ? r.data.message.join(' ') : 'Something went wrong. Please try again.');
