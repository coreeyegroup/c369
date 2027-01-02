# When something goes wrong

Who decides: the Owner. Who acts: the person named in each row. Write down the time, what you saw and what you did; a short note
in the ledger or batch is enough. Never delete or edit a record to make a difference go away: a correction is a new entry.

## First five minutes

1. Is money moving wrongly, or is someone in who should not be? **Stop it first** (next table), then look.
2. `cd ~/c369 && bash scripts/server-status.sh` and the **Checks** tab on `/admin/finance`.
3. Started right after an update? `bash scripts/server-rollback.sh`. The database stays; the older release works with it.

| To stop | Do this |
|---|---|
| All payouts | `PAYOUT_PROVIDER=off` in `/etc/c369/c369.env`, then `sudo systemctl restart c369-api`. Nothing more is sent; sent payouts keep their record |
| One batch not yet released | Payouts, **Turn down** or **Withdraw**; its earnings are free again |
| One person's money | Members or Freelancers, put on hold (compliance). They are left out of every batch |
| Online payments | `PAYMENT_PROVIDER=off`, then restart as above |
| A staff account | Accounts, **Disable**; its sessions end at once |
| New bank details | Finance settings, **Turn off** "Members and Freelancers can give their bank details" |

## What the page says, and what to do

| You see | It means | Do |
|---|---|---|
| A payout has had no answer for a day | We do not know if it was paid | Ask the payout company with the payout's key. **Never pay it again by hand.** If it was paid, the next answer or the bank statement settles it |
| A payout failed or came back | The money is owed again | Ask the person to give correct bank details; they are checked again. Only then is it in the next batch. If the details were right, **Allow another try** on the payout |
| A bank line does not fit | The bank shows a payout we call failed, another amount, or one we do not know | The person is not paid again until it is resolved. If the bank really paid a payout we call failed: prepare a journal (owed to the person against Bank), have it approved, lower their open earnings with a correction by two people, then press **Dealt with** on the line and write that reference |
| Members or Freelancers differ from the ledger | Earnings, payouts and ledger do not agree | Stop payouts. Export the ledger and the person's statement, find the first entry that differs, tell the developer |
| Some records could not be written | A record has no posting rule or the database refused it | Nothing is lost and it is tried every minute. Send the developer the log: `sudo journalctl -u c369-api -n 100` |
| Entries do not balance | The database was changed from outside | Treat as a break-in: stop payouts, keep the server as it is, call the developer |
| A background job is late | Holds, emails, payments or payouts stand still | `sudo systemctl restart c369-api`; if it returns, send the log |
| No backup outside the server, or a late one | A lost server would lose data | `bash scripts/server-backup.sh run`, read the message, then `status` |
| The restore rehearsal failed | The copies may be useless | Keep all older copies, run `test-restore` again, then tell the developer. Until it works, take one by hand |

## Money sent wrongly

1. Stop payouts. Note the batch and payout numbers.
2. Real money that left cannot be pulled back by software: ask the bank or payout company the same day.
3. Record the loss or the claim with a journal prepared by one person and approved by another.
4. Find out which of the three people could have seen it, and change the step, not only the record.

## Someone got in, or personal data leaked

1. Disable the accounts concerned. Change `DATABASE_URL` (docs/DEPLOY.md, "Change a setting") and any provider keys.
   Do not delete `DATA_KEY`: bank details and PANs could not be read any more.
2. Keep the evidence: make a backup now, and export the audit trail from Finance, **Ledger**.
3. Tell counsel the same day. Counsel decides whom to inform (customers, the Data Protection Board, CERT-In) and the deadlines.

## Afterwards

Within a week, on one page: what happened, when it was noticed, what it cost, why, and the one change that would have prevented or
shown it sooner. Put open points into `docs/progress.md`.

Practise twice a year in the sandbox: a payout without an answer, a payout that comes back, a refund after payment, and a
rollback. `apps/api/test/finance.test.ts` runs the first three on every change.
