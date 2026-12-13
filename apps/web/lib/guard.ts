/**
 * Page-level check for a dashboard: signed out → sign-in page; without the role → 404; an administrator without the
 * role may open it as a read-only preview (Developers: every dashboard; Admins: all but Developer). Data access is always decided by the API.
 * Must never: be the only protection for data.
 */
import 'server-only';
import { notFound, redirect } from 'next/navigation';
import type { Account } from '@c369/contracts';
import { currentAccount } from './session';
import { canOpen, canPreview, workspace, type Workspace, type WorkspaceId } from './workspaces';

export async function openWorkspace(id: WorkspaceId): Promise<{ account: Account; ws: Workspace; preview: boolean }> {
  const account = await currentAccount();
  const ws = workspace(id);
  if (!account) redirect(`${ws.signIn}?next=${encodeURIComponent(ws.path)}`);
  if (canOpen(ws, account.roles)) return { account, ws, preview: false };
  if (canPreview(ws, account.roles)) return { account, ws, preview: true };
  notFound();
}
