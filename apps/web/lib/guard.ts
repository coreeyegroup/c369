/**
 * Page-level checks. requireAccount: signed out → the given sign-in page; a temporary password → the change-password
 * page first. openWorkspace: as requireAccount, then without the role → 404; an administrator without the role may
 * open it as a read-only preview (Developers: every dashboard; Admins: all but Developer).
 * Data access is always decided by the API. Must never: be the only protection for data.
 */
import 'server-only';
import { notFound, redirect } from 'next/navigation';
import type { Account } from '@c369/contracts';
import { currentAccount } from './session';
import { canOpen, canPreview, workspace, type Workspace, type WorkspaceId } from './workspaces';

export async function requireAccount(here: string, signIn = '/sign-in'): Promise<Account> {
  const account = await currentAccount();
  if (!account) redirect(`${signIn}?next=${encodeURIComponent(here)}`);
  if (account.mustChangePassword) redirect(`/account/password?next=${encodeURIComponent(here)}`);
  return account;
}

export async function openWorkspace(id: WorkspaceId): Promise<{ account: Account; ws: Workspace; preview: boolean }> {
  const ws = workspace(id);
  const account = await requireAccount(ws.path, ws.signIn);
  if (canOpen(ws, account.roles, account.permissions)) return { account, ws, preview: false };
  if (canPreview(ws, account.roles)) return { account, ws, preview: true };
  notFound();
}
