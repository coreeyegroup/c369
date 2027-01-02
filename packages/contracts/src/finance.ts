/**
 * Finance and payouts (0.29.0, DEC-40, build plan Phase 6): settings, requests and views shared by the API and the web app.
 * Money is integer paise. "test" always means sandbox money that does not exist; it never mixes with real money.
 * Must never: carry a full bank account number except in the Member's own submission and the audited reveal, or name a payout
 * reason other than a verified sale or an approved work fee.
 * Consumers: apps/api/src/finance, /admin/finance, /member/payouts, /freelancer.
 */
import { z } from 'zod';

const Note = z.string().trim().min(3).max(500);
const Money = z.number().int().positive().max(100_000_000_000);
const DateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
export const MonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Name a month like 2027-01.');

/* ---------- Settings ---------- */

export const FINANCE_SETTING_SCHEMAS = {
  bank_details_collection: z.boolean(),
  payout_needs_kyc: z.boolean(),
  payout_min_paise: z.number().int().min(100).max(10_000_000),
  bank_change_wait_days: z.number().int().min(0).max(30),
  withholding_member_bps: z.number().int().min(0).max(5000).nullable(),
  withholding_freelancer_bps: z.number().int().min(0).max(5000).nullable(),
  alert_email: z.union([z.literal(''), z.string().trim().email().max(254)]),
  backup_max_age_hours: z.number().int().min(1).max(720),
} as const;
export type FinanceSettingKey = keyof typeof FINANCE_SETTING_SCHEMAS;
export const FINANCE_SETTING_KEYS = Object.keys(FINANCE_SETTING_SCHEMAS) as FinanceSettingKey[];
export type FinanceSettings = { [K in FinanceSettingKey]: z.infer<(typeof FINANCE_SETTING_SCHEMAS)[K]> };
export const DEFAULT_FINANCE_SETTINGS: FinanceSettings = {
  bank_details_collection: false, payout_needs_kyc: true, payout_min_paise: 10_000, bank_change_wait_days: 3,
  withholding_member_bps: null, withholding_freelancer_bps: null, alert_email: '', backup_max_age_hours: 36,
};
export const FINANCE_SETTING_LABELS: Record<FinanceSettingKey, string> = {
  bank_details_collection: 'Members and Freelancers can give their bank details (privacy notice first)',
  payout_needs_kyc: 'Pay only people whose KYC is verified',
  payout_min_paise: 'Smallest payout (₹); less is carried forward',
  bank_change_wait_days: 'Days to wait after new bank details are verified',
  withholding_member_bps: 'Tax withheld from Member commissions (%), as your CA decides',
  withholding_freelancer_bps: 'Tax withheld from Freelancer fees (%), as your CA decides',
  alert_email: 'Email address for finance and backup alerts',
  backup_max_age_hours: 'Warn when the last off-server backup is older than (hours)',
};
export const UpdateFinanceSettingSchema = z.object({ key: z.enum(FINANCE_SETTING_KEYS as [FinanceSettingKey, ...FinanceSettingKey[]]), value: z.unknown(), reason: Note });

/* ---------- Requests ---------- */

export const PAYOUT_PROGRAMMES = ['member', 'freelancer'] as const;
export type PayoutProgramme = (typeof PAYOUT_PROGRAMMES)[number];
export const FinanceDecisionSchema = z.object({ approve: z.boolean(), note: Note });
export const FinanceNoteSchema = z.object({ note: Note });
export const BatchPrepareSchema = z.object({ programme: z.enum(PAYOUT_PROGRAMMES), test: z.boolean(), note: Note });
export const DateRangeSchema = z.object({ from: DateStr, to: DateStr }).refine((r) => r.from <= r.to, '“From” must be on or before “to”.');
export const PayeeAccountSchema = z.object({
  holderName: z.string().trim().min(2).max(120),
  accountNumber: z.string().trim().regex(/^[0-9]{6,18}$/, 'An account number has 6 to 18 digits.'),
  ifsc: z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'An IFSC has 11 characters, like HDFC0001234.'),
  currentPassword: z.string().min(1, 'Enter your password.').max(200),
});
export const SupplierEntrySchema = z.object({
  supplierId: z.string().uuid(), kind: z.enum(['bill', 'payment']), amount: Money, reference: z.string().trim().min(2).max(80), dated: DateStr,
  bookingReference: z.string().trim().toUpperCase().max(20).default(''), note: z.string().trim().max(500).default(''),
});

/** Accounts a person's journal may use; the others move only from evidence (migration 0021, ledger_account.manual). */
export const MANUAL_ACCOUNTS = ['bank', 'provider_clearing', 'gst_on_fees', 'customer_receipts', 'tax_withheld', 'sales', 'other_income', 'supplier_cost', 'payment_fees', 'other_expense'] as const;
export const JournalDraftSchema = z
  .object({
    memo: Note, test: z.boolean().default(false),
    lines: z.array(z.object({ account: z.enum(MANUAL_ACCOUNTS), debit: z.number().int().min(0).max(100_000_000_000), credit: z.number().int().min(0).max(100_000_000_000) })
      .refine((l) => l.debit > 0 !== l.credit > 0, 'Each line is either a debit or a credit.')).min(2).max(20),
  })
  .refine((d) => d.lines.reduce((n, l) => n + l.debit - l.credit, 0) === 0, 'Debits and credits must be equal.');
export const PeriodRequestSchema = z.object({ note: z.string().trim().max(500).default('') });

/* ---------- Views ---------- */

export const PAYOUT_STATUSES = ['waiting', 'submitted', 'processed', 'settled', 'failed', 'returned', 'skipped'] as const;
export type PayoutStatus = (typeof PAYOUT_STATUSES)[number];
export const PAYOUT_STATUS_WORDS: Record<PayoutStatus, string> = {
  waiting: 'Waiting for release', submitted: 'Sent, no answer yet', processed: 'Paid, not on the bank statement yet', settled: 'Paid', failed: 'Not paid', returned: 'Came back from the bank', skipped: 'Left out at release',
};
export const BATCH_STATUS_WORDS = { prepared: 'Waiting for approval', approved: 'Approved, waiting for release', rejected: 'Turned down', cancelled: 'Withdrawn', released: 'Released', closed: 'Finished' } as const;
export type BatchStatus = keyof typeof BATCH_STATUS_WORDS;

export type PayoutItemRow = {
  id: string; userId: string; name: string; memberCode: string | null; accountLast4: string; ifsc: string; gross: number; withheld: number; net: number; status: PayoutStatus; reason: string | null;
  bankRef: string | null; lastError: string | null; submittedAt: string | null; settledAt: string | null; retryAllowed: boolean;
};
export type PayoutBatchRow = {
  id: string; number: string; programme: PayoutProgramme; test: boolean; status: BatchStatus; note: string; preparedBy: string; preparedById: string; preparedAt: string;
  approvedBy: string | null; approvedById: string | null; approvalNote: string | null; releasedBy: string | null; releasedAt: string | null; gross: number; withheld: number; net: number; items: PayoutItemRow[];
};
export type PayableRow = { userId: string; name: string; memberCode: string | null; programme: PayoutProgramme; test: boolean; amount: number; held: number; later: number; blocked: string | null };
export type PayeeAccountRow = {
  id: string; userId: string; name: string; memberCode: string | null; holderName: string; last4: string; ifsc: string; status: 'submitted' | 'verified' | 'rejected' | 'replaced'; submittedAt: string; usableFrom: string | null;
  note: string | null; panName: string | null; sharedWith: number;
};
export type BankLineRow = { id: string; of: 'payout' | 'settlement'; kind: string; bankRef: string; amount: number; bookedOn: string; note: string; payee: string | null };
export type PayoutDesk = { provider: string; live: boolean; payables: PayableRow[]; batches: PayoutBatchRow[]; problems: BankLineRow[]; accounts: PayeeAccountRow[] | null; settings: FinanceSettings };

export type BalanceRow = { account: string; no: number; name: string; kind: 'asset' | 'liability' | 'income' | 'expense'; balance: number; testBalance: number };
export type JournalRow = { id: string; at: string; month: string; source: string; memo: string; test: boolean; lines: { account: string; party: string | null; debit: number; credit: number }[] };
/** difference: our records disagree; alert: something is broken or late; waiting: normal, but a person should follow it. */
export type FinanceCheck = { key: string; level: 'difference' | 'alert' | 'waiting'; what: string; action: string; amount: number | null };
export type DraftRow = { id: string; memo: string; total: number; test: boolean; status: string; preparedBy: string; preparedById: string; lines: { account: string; debit: number; credit: number }[] };
export type SupplierEntryRow = { id: string; supplier: string; kind: 'bill' | 'payment'; amount: number; reference: string; dated: string; bookingReference: string | null; test: boolean; status: string; recordedBy: string; recordedById: string; note: string };
export type PeriodRow = { month: string; journals: number; over: boolean; close: { id: string; status: 'requested' | 'closed'; requestedBy: string; requestedById: string; decidedBy: string | null; openItems: FinanceCheck[]; note: string } | null };
export type OpsView = { jobs: { name: string; lastOk: string | null; lastError: string | null; errorAt: string | null }[]; backup: { at: string; offServer: boolean; bytes: number } | null; restoreTest: { at: string; ok: boolean; detail: string } | null };
export type LedgerDesk = {
  checks: FinanceCheck[]; balances: BalanceRow[]; journals: JournalRow[]; month: string; months: PeriodRow[]; drafts: DraftRow[]; supplierEntries: SupplierEntryRow[]; suppliers: { id: string; name: string; owed: number; testOwed: number }[]; ops: OpsView;
};

/* ---------- The Member or Freelancer ---------- */

export const MyPayoutsSchema = z.object({
  /** Whether we take bank details now. */
  collecting: z.boolean(),
  account: z.object({ holderName: z.string(), last4: z.string(), ifsc: z.string(), usableFrom: z.string().nullable() }).nullable(),
  waiting: z.object({ last4: z.string(), submittedAt: z.string() }).nullable(),
  refused: z.string().nullable(),
  /** Real money only, per programme. ready: in the next payout unless blocked; later: recorded, month not closed yet; held: under review. */
  balances: z.array(z.object({ programme: z.enum(PAYOUT_PROGRAMMES), ready: z.number(), later: z.number(), held: z.number(), blocked: z.string().nullable() })),
  payouts: z.array(z.object({
    id: z.string(), programme: z.enum(PAYOUT_PROGRAMMES), number: z.string(), date: z.string(), gross: z.number(), withheld: z.number(), net: z.number(), status: z.enum(PAYOUT_STATUSES), reason: z.string().nullable(),
    bankRef: z.string().nullable(), last4: z.string(), test: z.boolean(), covers: z.array(z.object({ what: z.string(), amount: z.number() })),
  })),
});
export type MyPayouts = z.infer<typeof MyPayoutsSchema>;
