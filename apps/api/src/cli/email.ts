/**
 * Email check from the server command line (0.9.0, DEC-19):
 *   node apps/api/dist/cli/email.js test you@example.com
 * Sends one short test message through the configured provider (EMAIL_PROVIDER, EMAIL_FROM, SMTP_URL), so the owner
 * can confirm the settings before customers depend on them. With the sandbox provider it says so and sends nothing.
 * Must never: print SMTP_URL or its password, or touch the database.
 * Consumers: scripts/server-email-test.sh.
 */
import { loadConfig } from '../config';
import { emailSender } from '../notify/email.adapter';
import { toHtml } from '../notify/templates';

async function main(): Promise<void> {
  const [cmd, to] = process.argv.slice(2);
  if (cmd !== 'test' || !to || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) {
    console.error('Usage: email.js test you@example.com');
    process.exit(2);
  }
  const cfg = loadConfig();
  console.log(`Provider: ${cfg.email.provider} · From: ${cfg.email.from}${cfg.email.replyTo ? ` · Reply-to: ${cfg.email.replyTo}` : ''}`);
  if (cfg.email.provider !== 'smtp') {
    console.log('Nothing sent: EMAIL_PROVIDER is not "smtp". Booking emails are written to the booking desk only (see docs/OPERATOR-GUIDE.md, section 8.9).');
    return;
  }
  const text = `This is a test from ${cfg.publicUrl}.\n\nIf you can read this, booking emails will reach customers.`;
  const id = await emailSender(cfg).send({ to, from: cfg.email.from, replyTo: cfg.email.replyTo || undefined, subject: 'Connect369 test email', text, html: toHtml(text) });
  console.log(`Sent. Provider message id: ${id || '(none given)'}. Check the inbox (and the spam folder) of ${to}.`);
}

main().catch((e) => {
  console.error(`Not sent: ${(e as Error).message}`);
  process.exit(1);
});
