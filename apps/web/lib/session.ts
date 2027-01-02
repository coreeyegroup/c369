/**
 * Server-side calls to the API on behalf of the person viewing the page (their session cookie is forwarded).
 * Must never: run in the browser, or log the cookie.
 */
import 'server-only';
import { cookies } from 'next/headers';
import {
  BookingSchema,
  TourAdminSchema,
  TourPublicSchema,
  type Booking,
  type BookingSettings,
  DEFAULT_SITE_SETTINGS,
  type SiteSettings,
  type TourAdmin,
  type TourPublic,
  AccountSchema,
  AccountSummarySchema,
  AssignmentSchema,
  AuditEventSchema,
  PermissionSetSchema,
  RoleCatalogSchema,
  type Account,
  type AccountSummary,
  type Assignment,
  type AuditEvent,
  type PermissionSet,
  type Role,
  type AccessSettings,
  GrievanceStaffSchema,
  EnquiryStaffSchema,
  SitePageAdminSchema,
  SitePagePublicSchema,
  ReviewStaffSchema,
  ReviewSummarySchema,
  type ReviewSummary,
  ShareMineSchema,
  SharedBySchema,
  type ShareMine,
  ProgrammeMeSchema,
  MemberSalesSchema,
  DisputeSchema,
  type ProgrammeMe,
  type MemberSales,
  type Dispute,
  type WorkAssignment,
  type FeeStatement,
  type ProgrammeSettings,
  type StaffMember,
  type AttributionRow,
  type HoldRow,
  MemberEarningsSchema,
  MemberTermsSchema,
  MyPayoutsSchema,
  type MyPayouts,
  type PayoutDesk,
  type LedgerDesk,
  type OpsView,
  type CommissionDesk,
  type EarningsDesk,
  type MemberEarnings,
  type MemberTerms,
} from '@c369/contracts';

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

/* Tours and bookings (0.7.0, DEC-17). null = not allowed or the API failed; the page shows its error state. */

async function getJson<T>(path: string, parse: (x: unknown) => T): Promise<T | null> {
  try {
    const res = await apiGet(path);
    return res.ok ? parse(await res.json()) : null;
  } catch {
    return null;
  }
}

export const publicTours = (category?: string) => getJson(`/api/tours${category ? `?category=${encodeURIComponent(category)}` : ''}`, (x) => TourPublicSchema.array().parse(x));

/** One published tour; 'missing' when there is no such tour on sale. */
export async function publicTour(code: string): Promise<TourPublic | 'missing' | null> {
  try {
    const res = await apiGet(`/api/tours/${encodeURIComponent(code)}`);
    if (res.status === 404) return 'missing';
    return res.ok ? TourPublicSchema.parse(await res.json()) : null;
  } catch {
    return null;
  }
}

export const myBookings = () => getJson('/api/me/bookings', (x) => BookingSchema.array().parse(x) as Booking[]);
export const adminTours = () => getJson('/api/admin/tours', (x) => TourAdminSchema.array().parse(x) as TourAdmin[]);
export const bookingCounts = () => getJson('/api/admin/booking-counts', (x) => x as Record<string, number>);
export const bookingQueue = (status?: string) => getJson(`/api/admin/bookings${status ? `?status=${encodeURIComponent(status)}` : ''}`, (x) => BookingSchema.array().parse(x) as Booking[]);
/** Public website texts with their defaults when the API is unreachable, so the home page always renders (0.9.0). */
export async function siteSettings(): Promise<SiteSettings> {
  return (await getJson('/api/site', (x) => ({ ...DEFAULT_SITE_SETTINGS, ...(x as Partial<SiteSettings>) }))) ?? DEFAULT_SITE_SETTINGS;
}

export const bookingSettings = () => getJson('/api/admin/booking-settings', (x) => x as BookingSettings);
export type WaitlistRow = {
  id: string;
  departureId: string;
  tourTitle: string;
  startDate: string;
  seats: number;
  contactName: string;
  contactEmail: string | null;
  contactMobile: string | null;
  status: string;
  createdAt: string;
};
export const waitlist = () => getJson('/api/admin/waitlist', (x) => x as WaitlistRow[]);

/* ---------- Website pages and complaints (0.10.0, DEC-20) ---------- */

/** A website page as the public sees it today; null when the API is unreachable or the page does not exist. */
export const sitePage = (slug: string) => getJson(`/api/site/pages/${encodeURIComponent(slug)}`, (x) => SitePagePublicSchema.parse(x));
export const adminPages = () => getJson('/api/admin/pages', (x) => SitePageAdminSchema.array().parse(x));
/** Private consultation enquiries for the staff desk (0.15.0, DEC-25). */
export const adminEnquiries = (status?: string) => getJson(`/api/admin/enquiries${status ? `?status=${encodeURIComponent(status)}` : ''}`, (x) => EnquiryStaffSchema.array().parse(x));
export const adminGrievances = (status?: string) => getJson(`/api/admin/grievances${status ? `?status=${encodeURIComponent(status)}` : ''}`, (x) => GrievanceStaffSchema.array().parse(x));

/** The tour desk's public contacts and the steps after a booking request, for the booking pages (0.13.0, DEC-23). */
export const deskOf = (s: SiteSettings) => ({
  phone: s.contact_phone, whatsapp: s.contact_whatsapp, email: s.contact_email, hours: s.office_hours, nextSteps: s.next_steps,
  replyPromise: s.reply_promise, tcsNote: s.tcs_note, international: s.international_details, reviews: s.reviews_enabled,
});

/* ---------- Reviews (0.17.0, DEC-27) ---------- */

const NO_REVIEWS: ReviewSummary = { count: 0, average: null, items: [] };
/** Published reviews of one tour, or of all tours; empty while reviews are off or the API is unreachable. */
export const publishedReviews = async (code?: string, limit = 20): Promise<ReviewSummary> =>
  (await getJson(`/api/reviews?limit=${limit}${code ? `&tour=${encodeURIComponent(code)}` : ''}`, (x) => ReviewSummarySchema.parse(x))) ?? NO_REVIEWS;
export const adminReviews = (status?: string) => getJson(`/api/admin/reviews${status ? `?status=${encodeURIComponent(status)}` : ''}`, (x) => ReviewStaffSchema.array().parse(x));

/** 0.21.0 (DEC-31): a Member's own share link and counts (null when not a Member or signed out). */
export const myShare = () => getJson('/api/me/share', (x) => ShareMineSchema.parse(x) as ShareMine);
/** The first name behind the Member link this visitor opened, or '' (the API applies the window). */
export async function sharedByName(): Promise<string> {
  const r = await getJson('/api/share/by', (x) => SharedBySchema.parse(x));
  return r?.name ?? '';
}

/* ---------- Payments, suppliers and aftercare (0.23.0, DEC-33) ---------- */

export type SupplierRow = { id: string; name: string; kind: 'hotel' | 'transport' | 'dmc' | 'activity' | 'guide' | 'airline' | 'other'; contactName: string; email: string; phone: string; gstin: string; address: string; notes: string; status: string; updatedAt: string };
export type ExceptionRow = { kind: string; id: string; bookingId: string; reference: string; amount: number | null; reason: string; action: string; at: string };
export type PaymentRow = { id: string; bookingId: string; reference: string; purpose: string; method: string; amount: number; capturedAmount: number | null; status: string; provider: string; providerPaymentId: string | null; evidenceRef: string | null; review: string | null; reviewed: boolean; createdAt: string; capturedAt: string | null };
export type RunRow = { id: string; from: string; to: string; counts: Record<string, number>; by: string | null; at: string };
export type ManifestDeparture = { id: string; startDate: string; tourTitle: string; bookings: number };
export type RecoveryRow = { id: string; bookingId: string; reference: string; supplierId: string; supplierName: string; expected: number; recovered: number; status: string; note: string; updatedAt: string };
export const suppliersList = () => getJson('/api/admin/suppliers', (x) => x as SupplierRow[]);
export const paymentExceptions = () => getJson('/api/admin/payments/exceptions', (x) => x as ExceptionRow[]);
export const recentPayments = () => getJson('/api/admin/payments', (x) => x as PaymentRow[]);
export const reconciliationRuns = () => getJson('/api/admin/payments/runs', (x) => x as RunRow[]);
export const manifestDepartures = () => getJson('/api/admin/manifests', (x) => x as ManifestDeparture[]);
export const recoveries = () => getJson('/api/admin/recoveries', (x) => x as RecoveryRow[]);

/* ---------- Member and Freelancer workspaces (0.24.0, DEC-34) ---------- */

export type KycRow = { userId: string; displayName: string; memberId: string | null; status: string; panLast4: string; nameOnPan: string; submittedAt: string; note: string | null; submittedById: string | null };
export type FreelancerPick = { id: string; name: string; skills: unknown };
export const programmeMe = () => getJson('/api/me/programme', (x) => ProgrammeMeSchema.parse(x) as ProgrammeMe);
export const memberSales = () => getJson('/api/me/member/sales', (x) => MemberSalesSchema.parse(x) as MemberSales);
export const myDisputes = () => getJson('/api/me/disputes', (x) => DisputeSchema.array().parse(x) as Dispute[]);
export const myWork = () => getJson('/api/me/work', (x) => x as { assignments: WorkAssignment[]; statements: FeeStatement });
export const programmeSettings = () => getJson('/api/admin/programme-settings', (x) => x as ProgrammeSettings);
export const programmePeople = (programme: 'member' | 'freelancer', status = '', q = '') =>
  getJson(`/api/admin/programme/${programme}/people?${new URLSearchParams({ status, q })}`, (x) => x as StaffMember[]);
export const attributions = (filter = '', q = '') => getJson(`/api/admin/attributions?${new URLSearchParams({ filter, q })}`, (x) => x as AttributionRow[]);
export const programmeHolds = () => getJson('/api/admin/programme-holds', (x) => x as HoldRow[]);
export const programmeDisputes = () => getJson('/api/admin/programme-disputes', (x) => x as Dispute[]);
export const kycList = () => getJson('/api/admin/kyc', (x) => x as KycRow[]);
export const workList = (status = '') => getJson(`/api/admin/work${status ? `?status=${encodeURIComponent(status)}` : ''}`, (x) => x as WorkAssignment[]);
export const workFreelancers = () => getJson('/api/admin/work/freelancers', (x) => x as FreelancerPick[]);
/* ---------- Commissions (0.28.0, DEC-39) ---------- */

export const commissionDesk = () => getJson('/api/admin/commission', (x) => x as CommissionDesk);
export const commissionEarnings = (month = '') => getJson(`/api/admin/commission/earnings?${new URLSearchParams({ month })}`, (x) => x as EarningsDesk);
/* ---------- Finance and payouts (0.29.0, DEC-40) ---------- */
export const payoutDesk = () => getJson('/api/admin/finance/payouts', (x) => x as PayoutDesk);
export const ledgerDesk = (month: string) => getJson(`/api/admin/finance/ledger?month=${encodeURIComponent(month)}`, (x) => x as LedgerDesk);
export const opsView = () => getJson('/api/admin/finance/ops', (x) => x as OpsView);
export const myPayouts = () => getJson('/api/me/payouts', (x) => MyPayoutsSchema.parse(x) as MyPayouts);

export const memberEarnings = () => getJson('/api/me/member/earnings', (x) => MemberEarningsSchema.parse(x) as MemberEarnings);
export const memberTerms = () => getJson('/api/me/member/terms', (x) => MemberTermsSchema.parse(x) as MemberTerms);
/** Public programme options (whether checkout offers a Member ID box, whether online enrolment is open). */
export async function programmeOptions(): Promise<{ memberCode: boolean; memberEnrolment: boolean; freelancerApplications: boolean }> {
  return (await getJson('/api/programme/checkout-options', (x) => x as { memberCode: boolean; memberEnrolment: boolean; freelancerApplications: boolean })) ?? { memberCode: false, memberEnrolment: false, freelancerApplications: false };
}
