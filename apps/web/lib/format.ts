/**
 * Display helpers shared by the tour and booking screens: dates and times in Asia/Kolkata, rupees from paise.
 * Must never: do money arithmetic for a price (the API prices everything); these only format.
 */
export { rupees } from '@c369/contracts';

/** "2027-01-22" → "22 Jan 2027" (a calendar date, no time zone shift). */
export function day(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
}

/** An instant shown in IST. */
export const ist = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });

export const nightsText = (n: number) => (n === 0 ? 'Day tour' : `${n} night${n === 1 ? '' : 's'} / ${n + 1} days`);
