/**
 * Creates one Developer account through the server command line (the only way to make the first top account),
 * then replaces its temporary password through the API, so the dashboard tests start from a ready account.
 * Needs DATABASE_URL pointing at the database the API under test uses, and the web app on E2E_BASE_URL.
 */
import { execFileSync } from 'node:child_process';

export default async function globalSetup(): Promise<void> {
  const login = `e2e.dev.${Date.now()}`;
  const out = execFileSync(process.execPath, ['apps/api/dist/cli/users.js', 'create', login, 'E2E Developer', 'developer'], { encoding: 'utf8' });
  const temporary = out.match(/Temporary password \(shown once\): (\S{20})\s*$/m)?.[1];
  if (!temporary) throw new Error(`Could not read the generated password from: ${out}`);
  const base = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3100';
  const signIn = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login, password: temporary }) });
  const cookie = signIn.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const password = `dev-${Date.now()}`;
  const changed = await fetch(`${base}/api/auth/password`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ currentPassword: temporary, newPassword: password }),
  });
  if (!changed.ok) throw new Error(`Could not set the Developer password: ${changed.status} ${await changed.text()}`);
  process.env.E2E_DEV_LOGIN = login;
  process.env.E2E_DEV_PASSWORD = password;
}
