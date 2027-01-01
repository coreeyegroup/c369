/**
 * What the signed-in area shows, worked out from data the API already decided (0.27.0, DEC-38): which trips are coming,
 * what needs the person's attention, short status words, the month a sale belongs to, a month's statement or earnings as a file, and commission terms grouped by rule. Pure functions, tested in
 * my-space.test.mjs.
 * Must never: price anything, decide a permission, or describe an estimate as money that is payable.
 * Consumers: the /customer, /member and /account pages (components/my).
 */
import type { Booking, Dispute, EligibilityState, MemberEarnings, MemberSale, MemberTerms, ProgrammeMe } from '@c369/contracts';
import { day, rupees } from './format.ts';

/** Today's calendar date in India, as "2027-01-22". */
export const todayIst = (now = new Date()) => new Date(now.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);
const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

type Trip = Pick<Booking, 'status' | 'startDate' | 'endDate' | 'holdExpiresAt' | 'fulfillment' | 'reference' | 'tourTitle' | 'money' | 'cancellation'>;

const stillHeld = (b: Trip, now: Date) => b.status === 'held' && !!b.holdExpiresAt && Date.parse(b.holdExpiresAt) > now.getTime();

/** Coming trips soonest first, travelled ones latest first, and bookings that ended without a trip. */
export function groupTrips<T extends Trip>(list: T[], now = new Date()): { coming: T[]; past: T[]; ended: T[] } {
  const today = todayIst(now);
  const live = (b: T) => b.status === 'confirmed' || b.status === 'pending_confirmation' || b.status === 'waitlisted' || stillHeld(b, now);
  return {
    coming: list.filter((b) => live(b) && b.endDate >= today).sort((a, b) => a.startDate.localeCompare(b.startDate)),
    past: list.filter((b) => b.status === 'confirmed' && b.endDate < today).sort((a, b) => b.startDate.localeCompare(a.startDate)),
    ended: list.filter((b) => !(live(b) && b.endDate >= today) && !(b.status === 'confirmed' && b.endDate < today)).sort((a, b) => b.startDate.localeCompare(a.startDate)),
  };
}

/** The trip the home page leads with: the next confirmed one, else the next one still being arranged. */
export const nextTrip = <T extends Trip>(coming: T[]): T | null => coming.find((b) => b.status === 'confirmed') ?? coming[0] ?? null;

/** A short status, and its tone: ok (settled), wait (something is still open) or off (nothing more will happen). */
export function tripStatus(b: Trip, now = new Date()): { word: string; tone: 'ok' | 'wait' | 'off' } {
  if (b.cancellation?.status === 'requested') return { word: 'Cancellation requested', tone: 'wait' };
  switch (b.status) {
    case 'held':
      return stillHeld(b, now) ? { word: 'Seats on hold', tone: 'wait' } : { word: 'Hold ended', tone: 'off' };
    case 'hold_expired':
      return { word: 'Hold ended', tone: 'off' };
    case 'pending_confirmation':
      return { word: 'Being confirmed', tone: 'wait' };
    case 'waitlisted':
      return { word: 'On the waitlist', tone: 'wait' };
    case 'cancelled':
      return { word: 'Cancelled', tone: 'off' };
    case 'rejected':
      return { word: 'Not confirmed', tone: 'off' };
    default:
      if (b.fulfillment === 'no_show') return { word: 'Did not travel', tone: 'off' };
      return b.endDate < todayIst(now) ? { word: 'Travelled', tone: 'ok' } : { word: 'Confirmed', tone: 'ok' };
  }
}

/** "In 38 days", "Tomorrow", "Today", "On this trip now". */
export function countdown(b: Pick<Trip, 'startDate' | 'endDate'>, now = new Date()): string {
  const today = todayIst(now);
  const n = days(today, b.startDate);
  if (n > 1) return `In ${n} days`;
  if (n === 1) return 'Tomorrow';
  if (n === 0) return 'Today';
  return b.endDate >= today ? 'On this trip now' : '';
}

export interface Todo {
  id: string;
  title: string;
  detail: string;
  href: string;
  action: string;
  urgent: boolean;
}

/** What the person should do next, most urgent first. Each line comes from a fact the API returned. */
export function attention(p: { bookings: Trip[]; me: ProgrammeMe | null; isMember: boolean; disputes: Dispute[] }, now = new Date()): Todo[] {
  const today = todayIst(now);
  const out: Todo[] = [];
  for (const b of p.bookings) {
    const href = `/booking/${b.reference}`;
    if (stillHeld(b, now)) {
      const until = new Date(b.holdExpiresAt!).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' });
      out.push({ id: `hold-${b.reference}`, title: `Finish booking ${b.tourTitle}`, detail: `Your seats are held until ${until}. Add the travellers to keep them.`, href, action: 'Add travellers', urgent: true });
      continue;
    }
    const m = b.money;
    if (!m || m.due <= 0 || b.cancellation?.status === 'requested' || (b.status !== 'confirmed' && b.status !== 'pending_confirmation')) continue;
    if (m.options.length === 0) {
      // Not payable online: say why in the API's own words, but only once the booking is confirmed (before that, nothing is asked of them).
      if (b.status === 'confirmed' && m.closedReason) out.push({ id: `pay-${b.reference}`, title: `${rupees(m.due)} to pay for ${b.tourTitle}`, detail: m.closedReason, href, action: 'See the booking', urgent: false });
      continue;
    }
    const deposit = m.options.find((o) => o.option === 'deposit');
    if (deposit) {
      out.push({ id: `pay-${b.reference}`, title: `Pay the deposit for ${b.tourTitle}`, detail: `${rupees(deposit.amount)} now, or ${rupees(m.due)} in full.`, href, action: 'Pay', urgent: b.status === 'confirmed' });
      continue;
    }
    const left = m.balanceDueDate ? days(today, m.balanceDueDate) : null;
    const when = m.balanceDueDate && left !== null ? (left < 0 ? `This was due on ${day(m.balanceDueDate)}.` : left === 0 ? 'Due today.' : `Due by ${day(m.balanceDueDate)}.`) : '';
    out.push({
      id: `pay-${b.reference}`, title: `${m.paid > 0 ? 'Pay the balance' : 'Pay'} for ${b.tourTitle}`, detail: `${rupees(m.due)} left to pay. ${when}`.trim(), href, action: 'Pay',
      urgent: b.status === 'confirmed' && (left === null || left <= 7),
    });
  }
  const member = p.me?.member;
  if (member?.enrolment?.status === 'applied') out.push({ id: 'applied', title: 'Your Member application is with our team', detail: 'There is nothing for you to do. We tell you as soon as it is reviewed.', href: '/member/join', action: 'See it', urgent: false });
  if (p.isMember && member) {
    if (member.enrolment?.status === 'suspended') out.push({ id: 'suspended', title: 'Your membership is suspended', detail: 'New bookings are not credited to you while it lasts.', href: '/member/questions', action: 'Ask why', urgent: true });
    if (!member.agreement.current)
      out.push({ id: 'agreement', title: 'Read and accept the Member agreement', detail: member.agreement.acceptedVersionNo === null ? 'You have not accepted it yet.' : 'A newer version is published.', href: '/member/membership', action: 'Open', urgent: false });
    if (p.me!.settings.kycCollection && (!p.me!.kyc || p.me!.kyc.status === 'rejected'))
      out.push({ id: 'kyc', title: 'Give your PAN', detail: 'We need it before any payout can open.', href: '/member/membership#kyc', action: 'Open', urgent: false });
    for (const d of p.disputes)
      if (d.programme === 'member' && d.status !== 'open' && d.answeredAt && now.getTime() - Date.parse(d.answeredAt) < 14 * 86_400_000)
        out.push({ id: `answer-${d.id}`, title: `We answered your question ${d.number}`, detail: `Answered on ${day(todayIst(new Date(d.answeredAt)))}.`, href: '/member/questions', action: 'Read', urgent: false });
  }
  return out.sort((a, b) => Number(b.urgent) - Number(a.urgent));
}

/** The statement month of a credited booking: its date in India, the same way the API groups statements. */
export const saleMonth = (creditedAt: string) => todayIst(new Date(creditedAt)).slice(0, 7);
export const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
/** The API's reason with calendar dates as people read them ("until 2027-01-07" becomes "until 7 Jan 2027"), and
 *  "hold period" as "waiting period", so it is not mistaken for the state On hold. */
export const readableReason = (r: string) => r.replace(/hold period/g, 'waiting period').replace(/\b\d{4}-\d{2}-\d{2}\b/g, day);

/** Quoted for spreadsheets; text that starts like a formula gets an apostrophe, so a spreadsheet never runs it. */
const cell = (v: string | number) => (typeof v === 'number' ? String(v) : `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`);
const STATE: Record<EligibilityState, string> = { estimated: 'Estimated', eligible: 'Eligible', held: 'On hold', not_eligible: 'Not eligible' };

const value = (paise: number) => `${paise < 0 ? '-' : ''}${Math.floor(Math.abs(paise) / 100)}.${String(Math.abs(paise) % 100).padStart(2, '0')}`;

/** One month's credited bookings as CSV, or null when there are none. Sale values in rupees, from integer paise. */
export function statementCsv(sales: MemberSale[], month: string): string | null {
  const list = sales.filter((s) => saleMonth(s.creditedAt) === month);
  if (!list.length) return null;
  const rows = list.map((s) =>
    [
      cell(todayIst(new Date(s.creditedAt))), cell(s.tourTitle), cell(s.startDate), cell(s.endDate), cell(s.customer), cell(s.travellers),
      cell(s.selfPurchase ? 'Yes' : 'No'), cell(STATE[s.state]), cell(readableReason(s.reason)), value(s.basis),
    ].join(','),
  );
  const head = ['Credited on', 'Trip', 'From', 'To', 'Customer', 'Travellers', 'Own booking', 'State', 'Why', 'Sale value in INR (not an earning)'].map(cell).join(',');
  return `\uFEFF${[head, ...rows].join('\r\n')}\r\n`; // the mark at the start makes Excel read rupee signs and names correctly
}

/** One month's earnings as CSV with its total, or null when there are none (0.28.0). */
export function earningsCsv(months: MemberEarnings['months'], month: string): string | null {
  const m = months.find((x) => x.month === month);
  if (!m) return null;
  const rows = m.entries.map((e) => [cell(e.date), cell(e.tourTitle), cell(e.what), cell(e.reason), cell(e.test ? 'Yes' : 'No'), value(e.amount)].join(','));
  const head = ['Date', 'Trip', 'What', 'Why', 'Test payment (not real money)', 'Amount in INR'].map(cell).join(',');
  return `\uFEFF${[head, ...rows, [cell('Total'), '', '', '', '', value(m.total)].join(',')].join('\r\n')}\r\n`;
}

/** Commission terms with the tours they apply to, each set of rules once, and the tours that pay none (0.28.0). */
export function groupTerms(list: MemberTerms): { terms: { tours: string[]; rules: string[] }[]; none: string[] } {
  const by = new Map<string, { tours: string[]; rules: string[] }>();
  for (const t of list.filter((x) => x.rules.length)) {
    const key = t.rules.join('\n');
    by.set(key, { tours: [...(by.get(key)?.tours ?? []), t.tourTitle], rules: t.rules });
  }
  return { terms: [...by.values()], none: list.filter((x) => !x.rules.length).map((x) => x.tourTitle) };
}
