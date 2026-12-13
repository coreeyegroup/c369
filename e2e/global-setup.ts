/**
 * Creates one Developer account through the server command line (the only way to make the first top account),
 * so the dashboard tests can start from it. Needs DATABASE_URL pointing at the database the API under test uses.
 */
import { execFileSync } from 'node:child_process';

export default function globalSetup(): void {
  const email = `e2e.dev.${Date.now()}@example.test`;
  const out = execFileSync(process.execPath, ['apps/api/dist/cli/users.js', 'create', email, 'E2E Developer', 'developer'], { encoding: 'utf8' });
  const password = out.match(/: (\S{20})\s*$/m)?.[1];
  if (!password) throw new Error(`Could not read the generated password from: ${out}`);
  process.env.E2E_DEV_EMAIL = email;
  process.env.E2E_DEV_PASSWORD = password;
}
