/**
 * Booking emails in plain words (0.9.0, DEC-19). Text first (it reaches every inbox); the HTML is the same text with
 * paragraphs and links. Times and dates are shown for India.
 * Must never: include the guest access token, a supplier name, an internal desk note or anything about joining,
 * earning or recruiting (AGENTS.md §4: customer purchases stay independent of Member enrollment).
 * Grievance emails (0.10.0, DEC-20) confirm the ticket, the acknowledgement and the resolution in the same plain style.
 * Consumers: NotifyService.
 */
import { rupees, type SiteSettings } from '@c369/contracts';

export const BOOKING_TEMPLATES = ['received', 'confirmed', 'not_available', 'cancelled', 'hold_expired'] as const;
export type BookingTemplate = (typeof BOOKING_TEMPLATES)[number];

export interface BookingFacts {
  reference: string;
  name: string;
  tourTitle: string;
  tourCode: string;
  startDate: string;
  endDate: string;
  seats: number;
  total: number;
}

const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export function renderBooking(t: BookingTemplate, b: BookingFacts, site: SiteSettings, publicUrl: string): { subject: string; text: string } {
  const when = `${day(b.startDate)} to ${day(b.endDate)}`;
  const trip = `${b.tourTitle} (${when})`;
  const look = `${publicUrl}/booking/lookup?reference=${encodeURIComponent(b.reference)}`;
  const summary = `Booking reference: ${b.reference}\nTour: ${trip}\nTravellers (seats): ${b.seats}\nTotal: ${rupees(b.total)}`;
  const see = `See your booking at any time: ${look}\n(use the email address you booked with)`;
  const body: Record<BookingTemplate, [string, string[]]> = {
    received: [
      `We have received your booking ${b.reference}`,
      [`Thank you. We have received your booking for ${trip}.`, summary, `We are now confirming your rooms and seats with your hosts. ${site.reply_promise ? `${site.reply_promise} ` : ''}You will get another email as soon as it is confirmed. Nothing is charged before that.`, see],
    ],
    confirmed: [`Your booking ${b.reference} is confirmed`, [`Good news: your booking for ${trip} is confirmed.`, summary, 'We will send your travel details before departure. For a journey outside India we will also ask for passport details at that point.', see]],
    not_available: [
      `Your booking ${b.reference} could not be confirmed`,
      [`We are sorry: we could not confirm your booking for ${trip}. The seats were released and nothing was charged.`, summary, `Please choose another date or tour: ${publicUrl}/tours/${b.tourCode}`, 'If you have questions, reply to this email or contact us below.'],
    ],
    cancelled: [`Your booking ${b.reference} was cancelled`, [`Your booking for ${trip} was cancelled.`, summary, 'If you did not ask for this, please contact us below.', see]],
    hold_expired: [
      `Your held seats for ${b.tourTitle} were released`,
      [`The seats held for you on ${trip} were released because checkout was not finished in time.`, `You can book again here: ${publicUrl}/tours/${b.tourCode}`],
    ],
  };
  const [subject, paras] = body[t];
  const contact = [site.contact_email, site.contact_phone && `Phone ${site.contact_phone}`, site.contact_whatsapp && `WhatsApp ${site.contact_whatsapp}`, site.office_hours].filter(Boolean).join(' · ');
  const text = [`Hello ${b.name},`, ...paras, `${site.brand_name}${contact ? `\n${contact}` : ''}`].join('\n\n');
  return { subject: `${subject} · ${site.brand_name}`, text };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** The same words as HTML: one paragraph per block, line breaks kept, addresses as links. */
export function toHtml(text: string): string {
  const paras = text.split('\n\n').map((p) => `<p>${esc(p).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}">${u}</a>`).replace(/\n/g, '<br>')}</p>`);
  return `<!doctype html><html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#1b1b1b;max-width:600px">${paras.join('')}</body></html>`;
}

export const GRIEVANCE_TEMPLATES = ['grievance_received', 'grievance_acknowledged', 'grievance_resolved'] as const;
export type GrievanceTemplate = (typeof GRIEVANCE_TEMPLATES)[number];

export interface GrievanceFacts {
  ticket: string;
  name: string;
  note: string;
  ackDueAt: Date;
  resolveDueAt: Date;
}

const when = (d: Date) => d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) + ' IST';

export function renderGrievance(t: GrievanceTemplate, g: GrievanceFacts, site: SiteSettings, publicUrl: string): { subject: string; text: string } {
  const track = `Follow your complaint at any time: ${publicUrl}/grievance/track?ticket=${encodeURIComponent(g.ticket)}\n(use the email address you wrote from)`;
  const officer = [site.grievance_officer_name, site.grievance_officer_designation].filter(Boolean).join(', ');
  const body: Record<GrievanceTemplate, [string, string[]]> = {
    grievance_received: [
      `We have received your complaint ${g.ticket}`,
      [`Thank you for telling us. Your complaint has the ticket number ${g.ticket}.`, `We will acknowledge it by ${when(g.ackDueAt)} and aim to resolve it by ${when(g.resolveDueAt)}.`, track],
    ],
    grievance_acknowledged: [`Your complaint ${g.ticket} is being looked into`, [`We are looking into your complaint ${g.ticket}.`, g.note, `We aim to resolve it by ${when(g.resolveDueAt)}.`, track]],
    grievance_resolved: [`Your complaint ${g.ticket} is resolved`, [`Your complaint ${g.ticket} is resolved.`, g.note, 'If you are not satisfied, reply to this email or write to our Grievance Officer.', track]],
  };
  const [subject, paras] = body[t];
  const sign = [site.brand_name, officer && `Grievance Officer: ${officer}`, site.grievance_officer_email].filter(Boolean).join('\n');
  return { subject: `${subject} · ${site.brand_name}`, text: [`Hello ${g.name},`, ...paras.filter(Boolean), sign].join('\n\n') };
}
