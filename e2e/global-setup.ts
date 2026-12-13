/**
 * Creates one Developer account through the server command line (the only way to make the first top account),
 * then replaces its temporary password and turns on two-step sign-in through the API (approvals need it by default),
 * so the dashboard tests start from a ready account. Each Developer sign-in in the specs uses one recovery code.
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
  // Approvals need two-step sign-in by default (DEC-16): turn it on and keep the recovery codes, one per sign-in.
  const after = changed.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ') || cookie;
  const setup = await fetch(`${base}/api/auth/mfa/setup`, { method: 'POST', headers: { cookie: after } });
  const { secret } = (await setup.json()) as { secret: string };
  const { currentStep, totpAt } = require(`${process.cwd()}/apps/api/dist/identity/mfa.js`) as { currentStep: () => number; totpAt: (s: string, step: number) => string };
  const confirm = await fetch(`${base}/api/auth/mfa/confirm`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: after }, body: JSON.stringify({ code: totpAt(secret, currentStep()) }) });
  if (!confirm.ok) throw new Error(`Could not turn on two-step sign-in for the Developer: ${confirm.status} ${await confirm.text()}`);
  const { recoveryCodes } = (await confirm.json()) as { recoveryCodes: string[] };
  process.env.E2E_DEV_LOGIN = login;
  process.env.E2E_DEV_PASSWORD = password;
  process.env.E2E_DEV_RECOVERY = recoveryCodes.join(',');
}
