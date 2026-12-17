/**
 * SMS adapter (0.23.0, DEC-33). NotifyService only knows SmsSender, so an Indian SMS gateway (with DLT-registered
 * templates) or WhatsApp Business is one new class. Only the sandbox exists: it writes nothing anywhere, and the
 * outbox row (status "sandboxed") is the record shown on the booking desk.
 * Must never: send in sandbox, or log a mobile number with an error. A real gateway needs the owner's approval
 * (paid service, AGENTS.md §4 rule 7) and DLT template registration.
 * Consumers: NotifyService.
 */
import type { Config } from '../config';

export interface SmsSender {
  readonly name: string;
  send(m: { to: string; text: string }): Promise<string>;
}
export const SMS_SENDER = Symbol('SMS_SENDER');

export class SandboxSms implements SmsSender {
  readonly name = 'sandbox';
  async send(): Promise<string> {
    return 'sandbox';
  }
}

export function smsSender(_cfg: Config): SmsSender {
  return new SandboxSms();
}
