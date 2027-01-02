/**
 * Runtime configuration and release identity.
 * Why: one place reads the environment, so every module sees the same values and tests can override them.
 * Must never: log or return secrets (DATABASE_URL holds a password).
 * Dependencies: process.env, the VERSION and RELEASE files at the repository (or release) root.
 * Consumers: main.ts, health controller, database service, migration CLI.
 */
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/** The repository or release root: the nearest parent folder holding VERSION. */
export function findRoot(start: string = __dirname): string {
  let dir = resolve(start);
  for (;;) {
    if (existsSync(join(dir, 'VERSION'))) return dir;
    const parent = dirname(dir);
    if (parent === dir) throw new Error(`VERSION file not found above ${start}`);
    dir = parent;
  }
}

export interface Config {
  env: string;
  host: string;
  port: number;
  databaseUrl: string;
  migrationsDir: string;
  version: string;
  commit: string;
  /** Session cookies only over HTTPS: on unless COOKIE_SECURE=false (local http development). */
  secureCookies: boolean;
  /**
   * 32-byte key (DATA_KEY, base64) that encrypts stored authenticator secrets. On the server it is generated once into
   * /etc/c369/secrets.env. Outside production a fixed development key is used when it is not set; in production
   * without it, turning on two-step sign-in is refused (sign-in itself keeps working).
   */
  dataKey: Buffer | null;
  /** The public address of the website (links in customer emails). */
  publicUrl: string;
  /** Where the local-disk storage adapter keeps uploaded photos (MEDIA_DIR; systemd StateDirectory on the server). */
  mediaDir: string;
  /** Largest accepted upload in bytes (MEDIA_MAX_MB, default 5). */
  mediaMaxBytes: number;
  /**
   * Customer email (0.9.0, DEC-19). provider "sandbox" (default) writes each message to the outbox and the booking
   * desk but sends nothing; "smtp" sends through any SMTP service (Amazon SES, Brevo, Zoho, Gmail, SendGrid, Postmark,
   * your own server) set by SMTP_URL in secrets.env. "off" writes nothing.
   */
  email: { provider: 'sandbox' | 'smtp' | 'off'; from: string; replyTo: string; smtpUrl: string; pollSeconds: number };
  /**
   * Online payments (0.23.0, DEC-33). "sandbox": our own test payment company (a page on this site plays the bank; no
   * money exists); "off": no online payment (staff record bank transfers, which a second person verifies). Default:
   * sandbox outside production, off in production unless PAYMENT_PROVIDER=sandbox is set on purpose. No live
   * provider is wired: a real one needs the owner's approval and its own adapter (AGENTS.md §4 rule 7).
   * webhookSecret signs provider events (PAYMENT_WEBHOOK_SECRET in secrets.env; a development value otherwise).
   */
  payments: { provider: 'sandbox' | 'off'; webhookSecret: string; sweepSeconds: number };
  /**
   * Payouts to Members and Freelancers (0.29.0, DEC-40). "sandbox" pays test earnings with test money; "off" pays nothing.
   * Default: sandbox wherever payments are sandbox, else off. No live payout company is wired, so money earned for real is
   * shown as owed and cannot be sent: a live one needs the owner's approval and its own adapter (AGENTS.md §4 rule 7).
   */
  payouts: { provider: 'sandbox' | 'off' };
  /** Customer text messages (0.23.0): "sandbox" writes them to the outbox and the desk without sending; "off" writes none. */
  sms: { provider: 'sandbox' | 'off' };
}

function paymentsConfig(env: string): Config['payments'] {
  const provider = (process.env.PAYMENT_PROVIDER ?? (env === 'production' ? 'off' : 'sandbox')).trim().toLowerCase();
  if (!['sandbox', 'off'].includes(provider)) throw new Error(`PAYMENT_PROVIDER must be sandbox or off (got "${provider}"). A live provider needs the owner's approval and its own adapter.`);
  // Production without a set secret gets a random one per start: the sandbox signs its own events in this process, so
  // nobody outside can predict it. Elsewhere a fixed development value keeps local runs repeatable.
  const secret =
    process.env.PAYMENT_WEBHOOK_SECRET ||
    (env === 'production' ? randomBytes(32).toString('base64url') : createHash('sha256').update(`c369 payment webhook ${env}`).digest('base64url'));
  const sweep = Number(process.env.PAYMENT_SWEEP_SECONDS ?? 60);
  return { provider: provider as Config['payments']['provider'], webhookSecret: secret, sweepSeconds: Number.isFinite(sweep) && sweep >= 1 ? sweep : 60 };
}

function payoutsConfig(payments: string): Config['payouts'] {
  const provider = (process.env.PAYOUT_PROVIDER || payments).trim().toLowerCase();
  if (!['sandbox', 'off'].includes(provider)) throw new Error(`PAYOUT_PROVIDER must be sandbox or off (got "${provider}"). A live payout company needs the owner's approval and its own adapter.`);
  return { provider: provider as Config['payouts']['provider'] };
}

function smsConfig(): Config['sms'] {
  const provider = (process.env.SMS_PROVIDER ?? 'sandbox').trim().toLowerCase();
  if (!['sandbox', 'off'].includes(provider)) throw new Error(`SMS_PROVIDER must be sandbox or off (got "${provider}").`);
  return { provider: provider as Config['sms']['provider'] };
}

function dataKey(env: string): Buffer | null {
  const raw = process.env.DATA_KEY;
  if (raw) {
    const key = Buffer.from(raw, 'base64');
    if (key.length !== 32) throw new Error('DATA_KEY must be 32 bytes, base64 encoded (openssl rand -base64 32).');
    return key;
  }
  return env === 'production' ? null : createHash('sha256').update('c369 development-only data key').digest();
}

function readTrimmed(path: string): string | undefined {
  return existsSync(path) ? readFileSync(path, 'utf8').trim() : undefined;
}

/** RELEASE is written by scripts/server-deploy.sh: "commit=<sha>" lines. Absent in development. */
function releaseCommit(root: string): string {
  const text = readTrimmed(join(root, 'RELEASE'));
  const match = text?.match(/^commit=(\S+)$/m);
  return process.env.GIT_COMMIT || match?.[1] || 'development';
}

function publicHost(): string {
  try {
    return new URL(process.env.PUBLIC_URL ?? '').hostname || 'localhost';
  } catch {
    return 'localhost';
  }
}

function emailConfig(): Config['email'] {
  const provider = (process.env.EMAIL_PROVIDER ?? 'sandbox').trim().toLowerCase();
  if (!['sandbox', 'smtp', 'off'].includes(provider)) throw new Error(`EMAIL_PROVIDER must be sandbox, smtp or off (got "${provider}").`);
  const smtpUrl = process.env.SMTP_URL ?? '';
  if (provider === 'smtp' && !/^smtps?:\/\//.test(smtpUrl)) throw new Error('EMAIL_PROVIDER=smtp needs SMTP_URL (smtps://user:password@host:465 or smtp://user:password@host:587) in secrets.env.');
  const poll = Number(process.env.EMAIL_POLL_SECONDS ?? 15);
  return {
    provider: provider as Config['email']['provider'],
    from: process.env.EMAIL_FROM || `LinkUp369 <no-reply@${publicHost()}>`,
    replyTo: process.env.EMAIL_REPLY_TO ?? '',
    smtpUrl,
    pollSeconds: Number.isFinite(poll) && poll >= 1 ? poll : 15,
  };
}

export function loadConfig(overrides: Partial<Config> = {}): Config {
  const root = findRoot();
  const port = Number(process.env.API_PORT ?? 4100);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) throw new Error(`API_PORT is not a valid port: ${process.env.API_PORT}`);
  const env = process.env.APP_ENV ?? 'development';
  const payments = paymentsConfig(env);
  return {
    env,
    host: process.env.API_HOST ?? '127.0.0.1',
    port,
    databaseUrl: process.env.DATABASE_URL ?? '',
    migrationsDir: process.env.MIGRATIONS_DIR ?? join(root, 'db', 'migrations'),
    version: readTrimmed(join(root, 'VERSION')) ?? '0.0.0',
    commit: releaseCommit(root),
    secureCookies: (process.env.COOKIE_SECURE ?? (process.env.APP_ENV === 'production' ? 'true' : 'false')) === 'true',
    dataKey: dataKey(env),
    publicUrl: (process.env.PUBLIC_URL ?? 'http://localhost:3100').replace(/\/+$/, ''),
    mediaDir: process.env.MEDIA_DIR || (process.env.STATE_DIRECTORY ? join(process.env.STATE_DIRECTORY.split(':')[0], 'media') : join(root, 'var', 'media')),
    mediaMaxBytes: Math.round((Number(process.env.MEDIA_MAX_MB ?? 5) || 5) * 1024 * 1024),
    email: emailConfig(),
    payments,
    payouts: payoutsConfig(payments.provider),
    sms: smsConfig(),
    ...overrides,
  };
}

export const CONFIG = Symbol('CONFIG');
