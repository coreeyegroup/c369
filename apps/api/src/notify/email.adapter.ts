/**
 * Email adapter (0.9.0, DEC-19). NotifyService only knows EmailSender. SMTP covers nearly every email service (Amazon
 * SES, Brevo, Zoho Mail, Google Workspace, SendGrid, Postmark, Mailgun, your own server), so the provider is a setting
 * (SMTP_URL), not code. An HTTP-API sender can implement the same interface later if a provider needs one.
 * Must never: log the SMTP password (it is inside SMTP_URL), or send when the provider is "sandbox" or "off".
 * Consumers: NotifyService.
 */
import nodemailer from 'nodemailer';
import type { Config } from '../config';

export interface OutgoingEmail {
  to: string;
  from: string;
  replyTo?: string;
  subject: string;
  text: string;
  html: string;
}
export interface EmailSender {
  readonly name: string;
  /** Sends one message; resolves with the provider's message id, or throws. */
  send(m: OutgoingEmail): Promise<string>;
}

export const EMAIL_SENDER = Symbol('EMAIL_SENDER');

/** Writes nothing anywhere: the outbox row itself is the record (status "sandboxed"). */
export class SandboxSender implements EmailSender {
  readonly name = 'sandbox';
  async send(): Promise<string> {
    return 'sandbox';
  }
}

export class SmtpSender implements EmailSender {
  readonly name = 'smtp';
  private readonly transport: { sendMail(m: OutgoingEmail): Promise<{ messageId?: string }> };
  constructor(url: string) {
    this.transport = nodemailer.createTransport({ url, connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 30_000 });
  }
  async send(m: OutgoingEmail): Promise<string> {
    const r = await this.transport.sendMail(m);
    return r.messageId ?? '';
  }
}

export function emailSender(cfg: Config): EmailSender {
  return cfg.email.provider === 'smtp' ? new SmtpSender(cfg.email.smtpUrl) : new SandboxSender();
}
