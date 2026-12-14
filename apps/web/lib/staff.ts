/**
 * Page guard for staff pages (0.8.0): signed in (staff sign-in page otherwise), own password set, and at least one of
 * the permissions the page needs; otherwise 404, so a page never shows a person an empty or refused section.
 * Must never: be the only protection for data (the API checks every request).
 */
import 'server-only';
import { notFound } from 'next/navigation';
import type { Account } from '@c369/contracts';
import { requireAccount } from './guard';

export async function requireStaff(here: string, anyOf: string[]): Promise<Account> {
  const account = await requireAccount(here, '/admin/sign-in');
  const can = account.permissions ?? [];
  if (!anyOf.some((p) => can.includes(p))) notFound();
  return account;
}
