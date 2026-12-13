/**
 * Account administration from the server's command line (run as the c369 user by scripts/server-admin.sh).
 * Why: the first administrator has to come from somewhere, and a locked-out administrator needs a way back in.
 * Every change is audited as actor "system" with the reason given. <login> is an email, mobile number, user ID or
 * Member ID; a new account's <login> is an email, a mobile number or a user ID (e.g. admin.c369).
 * Usage:
 *   users.js list
 *   users.js create <login> "<display name>" <role> [<role> …] [--set-password]
 *        without --set-password: prints a generated password once; with it: asks for one (typed twice, not shown).
 *        Either way it must be changed at the first sign-in, unless --set-password is combined with --no-forced-change.
 *   users.js grant <login> <role> | revoke <login> <role>
 *   users.js reset-password <login> [--set-password]   temporary password; ends sessions
 *   users.js reset-2fa <login>                         turns two-step sign-in off (lost phone)
 *   users.js disable <login> | enable <login>
 *   users.js seed-demo                                  one demo account per role (refused in production)
 * Must never: accept a password as a command-line argument (it would sit in shell history and the process list).
 */
import { randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline';
import { PASSWORD_MIN, RoleCodeSchema, classifyLogin, loginLabel, type RoleCode } from '@c369/contracts';
import { loadConfig } from '../config';
import { DatabaseService } from '../db/database.service';
import { IdentityService, type NewAccount } from '../identity/identity.service';

const usage =
  'Usage: users <list | seed-demo | create <login> "<name>" <role…> [--set-password [--no-forced-change]] | grant <login> <role> | revoke <login> <role> |' +
  ' reset-password <login> [--set-password] | reset-2fa <login> | disable <login> | enable <login>>';
const generated = () => randomBytes(15).toString('base64url'); // 20 characters, about 120 bits
const role = (r: string): RoleCode => {
  const parsed = RoleCodeSchema.safeParse(r);
  if (!parsed.success) throw new Error(`Unknown role "${r}". Roles: ${RoleCodeSchema.options.join(', ')}`);
  return parsed.data;
};

/** Reads a line without echoing it when on a terminal (falls back to a plain line from a pipe). */
function askHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
    const out = rl as unknown as { _writeToOutput?: (s: string) => void; output: NodeJS.WriteStream };
    process.stdout.write(question);
    if (process.stdin.isTTY) out._writeToOutput = () => undefined;
    rl.question('', (answer) => {
      rl.close();
      if (process.stdin.isTTY) process.stdout.write('\n');
      resolve(answer);
    });
  });
}

async function chosenPassword(): Promise<string> {
  const first = await askHidden(`New password (at least ${PASSWORD_MIN} characters): `);
  if (first.length < PASSWORD_MIN || first.length > 200) throw new Error(`The password needs ${PASSWORD_MIN} to 200 characters.`);
  if (process.stdin.isTTY && (await askHidden('Type it again: ')) !== first) throw new Error('The two passwords differ.');
  return first;
}

function newLogin(login: string): Pick<NewAccount, 'email' | 'mobile' | 'username'> {
  const id = classifyLogin(login);
  if (!id || id.kind === 'memberId') throw new Error(`"${login}" is not an email, mobile number or user ID (user IDs: a-z first, then a-z 0-9 . _ -, 3–40 long).`);
  return id.kind === 'email' ? { email: id.value } : id.kind === 'mobile' ? { mobile: id.value } : { username: id.value };
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const setPassword = argv.includes('--set-password');
  const keep = argv.includes('--no-forced-change');
  const [cmd, ...args] = argv.filter((a) => a !== '--set-password' && a !== '--no-forced-change');
  const cfg = loadConfig();
  const db = new DatabaseService(cfg);
  const ids = new IdentityService(db, cfg);
  const reason = `server command line: ${cmd}`;
  const find = async (login: string) => {
    const a = await ids.accountByLogin(login ?? '');
    if (!a) throw new Error(`No account ${login}`);
    return a;
  };
  try {
    switch (cmd) {
      case 'list':
        for (const a of await ids.listAccounts(1000)) {
          console.log(`${loginLabel(a).padEnd(40)} ${(a.memberId ?? '').padEnd(8)} ${a.status.padEnd(9)} ${a.mfaEnabled ? '2-step ' : '       '}${a.roles.join(',')}`);
        }
        break;
      case 'create': {
        const [login, name, ...roles] = args;
        if (!login || !name || !roles.length) throw new Error(usage);
        const ident = newLogin(login);
        const password = setPassword ? await chosenPassword() : generated();
        const temporary = !(setPassword && keep);
        const a = await ids.createAccount({ ...ident, displayName: name, password }, roles.map(role), null, {}, reason, undefined, temporary);
        console.log(`Created ${loginLabel(a)}${a.memberId ? ` (Member ID ${a.memberId})` : ''} with roles ${a.roles.join(', ')}.`);
        if (!setPassword) console.log(`Temporary password (shown once): ${password}`);
        console.log(temporary ? 'The password must be changed at the first sign-in.' : 'No change is forced; change it from the account page soon.');
        break;
      }
      case 'grant':
      case 'revoke': {
        const a = await find(args[0]);
        const out = cmd === 'grant' ? await ids.grantRole(null, a.id, role(args[1]), reason, {}) : await ids.revokeRole(null, a.id, role(args[1]), reason, {});
        console.log(`${loginLabel(out)}: ${out.roles.join(', ') || 'no roles'}${out.memberId ? ` (Member ID ${out.memberId})` : ''}`);
        break;
      }
      case 'reset-password': {
        const a = await find(args[0]);
        const password = setPassword ? await chosenPassword() : generated();
        await ids.resetPassword(a.id, password, reason);
        console.log(`${loginLabel(a)}: password reset, all sessions ended; it must be changed at the next sign-in.`);
        if (!setPassword) console.log(`Temporary password (shown once): ${password}`);
        break;
      }
      case 'reset-2fa': {
        const a = await find(args[0]);
        await ids.mfaReset(null, a.id, reason, {});
        console.log(`${loginLabel(a)}: two-step sign-in turned off, all sessions ended.`);
        break;
      }
      case 'disable':
      case 'enable': {
        const a = await find(args[0]);
        await ids.setStatus(null, a.id, cmd === 'disable' ? 'disabled' : 'active', reason, {});
        console.log(`${loginLabel(a)}: ${cmd}d`);
        break;
      }
      case 'seed-demo': {
        if (cfg.env === 'production') throw new Error('Demo accounts are not created when APP_ENV=production.');
        const password = generated();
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
