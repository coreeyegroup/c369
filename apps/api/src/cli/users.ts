/**
 * Account administration from the server's command line (run as the c369 user by scripts/server-admin.sh).
 * Why: the first administrator has to come from somewhere, and a locked-out administrator needs a way back in.
 * Every change is audited as actor "system" with the reason given.
 * Usage:
 *   users.js list
 *   users.js create <email> "<display name>" <role> [<role> …]   prints a generated password once
 *   users.js grant <email> <role> | revoke <email> <role>
 *   users.js reset-password <email>                               prints a generated password once, ends sessions
 *   users.js disable <email> | enable <email>
 *   users.js seed-demo                                            one demo account per role (refused in production)
 * Must never: accept a password on the command line (it would sit in shell history and the process list).
 */
import { randomBytes } from 'node:crypto';
import { RoleCodeSchema, type RoleCode } from '@c369/contracts';
import { loadConfig } from '../config';
import { DatabaseService } from '../db/database.service';
import { IdentityService } from '../identity/identity.service';

const usage = 'Usage: users <list | seed-demo | create <email> "<name>" <role…> | grant <email> <role> | revoke <email> <role> | reset-password <email> | disable <email> | enable <email>>';
const newPassword = () => randomBytes(15).toString('base64url'); // 20 characters, about 120 bits
const role = (r: string): RoleCode => {
  const parsed = RoleCodeSchema.safeParse(r);
  if (!parsed.success) throw new Error(`Unknown role "${r}". Roles: ${RoleCodeSchema.options.join(', ')}`);
  return parsed.data;
};

async function main(): Promise<void> {
  const [cmd, ...args] = process.argv.slice(2);
  const cfg = loadConfig();
  const db = new DatabaseService(cfg);
  const ids = new IdentityService(db);
  const reason = `server command line: ${cmd}`;
  const find = async (email: string) => {
    const a = await ids.accountByEmail(email ?? '');
    if (!a) throw new Error(`No account ${email}`);
    return a;
  };
  try {
    switch (cmd) {
      case 'list':
        for (const a of await ids.listAccounts(1000)) console.log(`${a.email.padEnd(40)} ${a.status.padEnd(9)} ${a.roles.join(',')}`);
        break;
      case 'create': {
        const [email, name, ...roles] = args;
        if (!email || !name || !roles.length) throw new Error(usage);
        const password = newPassword();
        const a = await ids.createAccount({ email: email.toLowerCase(), displayName: name, password }, roles.map(role), null, {}, reason);
        console.log(`Created ${a.email} with roles ${a.roles.join(', ')}.\nPassword (shown once; keep it in a password manager): ${password}`);
        break;
      }
      case 'grant':
      case 'revoke': {
        const a = await find(args[0]);
        const out = cmd === 'grant' ? await ids.grantRole(null, a.id, role(args[1]), reason, {}) : await ids.revokeRole(null, a.id, role(args[1]), reason, {});
        console.log(`${out.email}: ${out.roles.join(', ') || 'no roles'}`);
        break;
      }
      case 'reset-password': {
        const a = await find(args[0]);
        const password = newPassword();
        await ids.resetPassword(a.id, password, reason);
        console.log(`New password for ${a.email} (shown once; all sessions ended): ${password}`);
        break;
      }
      case 'disable':
      case 'enable': {
        const a = await find(args[0]);
        await ids.setStatus(null, a.id, cmd === 'disable' ? 'disabled' : 'active', reason, {});
        console.log(`${a.email}: ${cmd}d`);
        break;
      }
      case 'seed-demo': {
        if (cfg.env === 'production') throw new Error('Demo accounts are not created when APP_ENV=production.');
        const password = newPassword();
        for (const r of RoleCodeSchema.options) {
          const email = `demo.${r.replace(/_/g, '-')}@example.test`;
          if (await ids.accountByEmail(email)) continue;
          await ids.createAccount({ email, displayName: `Demo ${r.replace(/_/g, ' ')}`, password }, [r], null, {}, reason);
          console.log(`created ${email}`);
        }
        console.log(`Password for new demo accounts (shown once): ${password}`);
        break;
      }
      default:
        throw new Error(usage);
    }
  } finally {
    await db.onModuleDestroy();
  }
}

main().catch((err) => {
  console.error(`ERROR: ${(err as Error).message}`);
  process.exit(1);
});
