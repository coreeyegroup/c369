# Finance and payouts: what leading systems do (Phase 6, DEC-40)

Read on 2 Jan 2027 from public documentation; nothing was tried in a real account. "Claim" means the vendor says so.

| Reference | What it does exceptionally well | How it achieves that | Evidence | Adopt, adapt or leave out, and why |
|---|---|---|---|---|
| RazorpayX Payouts | Never pays twice after a lost answer | An idempotency key is mandatory on every payout; the same key returns the latest state; "processed" can become "reversed" for about three working days | razorpay.com/docs/x/payouts (best practices, life cycle); claim | **Adopt:** the payout's own id is the key; ask before sending again; only the bank statement makes a payout settled; a later return makes the money owed again |
| Stripe Connect | Handles refunds after payment without chasing people | Pending and available balances; a negative balance is set off against later payments | docs.stripe.com/connect/account-balances; claim | **Adapt:** a refund after payment is taken from the next commissions, and shown to the Member. **Leave out:** debiting a bank account, which needs a mandate and counsel |
| Income-tax Act 2025, section 393(1), commission | Sets when tax is withheld | 2% above a yearly threshold, 20% without PAN, at credit or payment, whichever is earlier | tdsman.com article, 2026; secondary source | **Adapt:** the percentage is a setting without a default. We withhold at payout; the law may want it earlier. **The CA must decide before real payouts** |

## What they leave open, and what we do

| Gap | Who is affected | What we built | How it was checked |
|---|---|---|---|
| A payout system knows amounts, not why they are owed | Members, auditors, regulator | Each payout names its commission entries, each of which names a verified sale | `finance.test.ts`; the CSV exports |
| A reconciled total can hide two errors that cancel out | Finance | Differences are worked out per person and per payout, never only in total | `LedgerService.checks`; 50,000-line load check |
| Backups exist but nobody knows if they restore | Everyone | The rehearsal restores the newest outside copy, compares counts and the ledger balance, and its age is an alert | `scripts/tests/backup.test.mjs` |
| A single bank detail change can redirect money | Members | Password, second person, waiting days, shared-account flag, a batch held while a change waits | `finance.test.ts` |

## Open, for people to decide

- **CA:** how customer money becomes revenue per selling model; the tax percentage and time; GST on commissions.
- **Counsel:** the set-off of refunds in the Member agreement; the privacy notice before bank details are collected; how long to keep backups.
- **Owner:** the live payout company. Until then, real amounts owed are shown but cannot be sent. A possible next step without a
  payout company: a bank upload file, paid in net banking and confirmed through the statement import (proposal, not built).
