/**
 * Server-side calls to the API on behalf of the person viewing the page (their session cookie is forwarded).
 * Must never: run in the browser, or log the cookie.
 */
import 'server-only';
import { cookies } from 'next/headers';
import { AccountSchema, AccountSummarySchema, AssignmentSchema, AuditEventSchema, PermissionSetSchema, RoleCatalogSchema, type Account, type AccountSummary, type Assignment, type AuditEvent, type PermissionSet, type Role, type AccessSettings } from '@c369/contracts';

const API = process.env.API_INTERNAL_URL ?? `http://127.0.0.1:${process.env.API_PORT ?? 4100}`;

async function apiGet(path: string): Promise<Response> {
  const cookie = (await cookies()).toString();
  return fetch(`${API}${path}`, { cache: 'no-store', headers: cookie ? { cookie } : {}, signal: AbortSignal.timeout(5000) });
}

/** The signed-in account, or null when signed out (or the API is unreachable). */
export async function currentAccount(): Promise<Account | null> {
  try {
    const res = await apiGet('/api/auth/me');
    return res.ok ? AccountSchema.parse(await res.json()) : null;
  } catch {
    return null;
  }
}

export async function roleCatalog(): Promise<Role[]> {
  try {
    const res = await apiGet('/api/roles');
    return res.ok ? RoleCatalogSchema.parse(await res.json()) : [];
  } catch {
    return [];
  }
}

/** Accounts for the administration dashboard; null when this person may not list them. */
/** Up to ACCOUNT_PAGE accounts, newest first, optionally matching `search`; null when not allowed or the API failed. */
export const ACCOUNT_PAGE = 200;
export async function adminAccounts(search = ''): Promise<Account[] | null> {
  try {
    const qs = new URLSearchParams({ limit: String(ACCOUNT_PAGE), ...(search ? { q: search } : {}) });
    const res = await apiGet(`/api/admin/accounts?${qs}`);
    return res.ok ? AccountSchema.array().parse(await res.json()) : null;
  } catch {
    return null;
  }
}

export async function accountSummary(): Promise<AccountSummary | null> {
  try {
    const res = await apiGet('/api/admin/accounts/summary');
    return res.ok ? AccountSummarySchema.parse(await res.json()) : null;
  } catch {
    return null;
  }
}

/** Latest audit events; null when this person may not read them or the API failed. */
export async function auditLog(limit = 50): Promise<AuditEvent[] | null> {
  try {
    const res = await apiGet(`/api/admin/audit?limit=${limit}`);
    return res.ok ? AuditEventSchema.array().parse(await res.json()) : null;
  } catch {
    return null;
  }
}

/** Permission sets (built-in and custom); null when this person may not read them or the API failed. */
export async function permissionSets(): Promise<PermissionSet[] | null> {
  try {
    const res = await apiGet('/api/access/sets');
    return res.ok ? PermissionSetSchema.array().parse(await res.json()) : null;
  } catch {
    return null;
  }
}

/** Access requests and assignments, newest first; null when not allowed or the API failed. */
export async function accessAssignments(): Promise<Assignment[] | null> {
  try {
    const res = await apiGet('/api/access/assignments');
    return res.ok ? AssignmentSchema.array().parse(await res.json()) : null;
  } catch {
    return null;
  }
}

/** Access option settings (DEC-16); null when this person may not read them or the API failed. */
export async function accessSettings(): Promise<AccessSettings | null> {
  try {
    const res = await apiGet('/api/access/settings');
    return res.ok ? ((await res.json()).values as AccessSettings) : null;
  } catch {
    return null;
  }
}
