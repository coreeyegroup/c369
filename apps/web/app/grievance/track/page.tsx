/**
 * Track a complaint (0.10.0, DEC-20) with its ticket number and the email it was sent from.
 * Must never: say whether a ticket exists when the email does not match.
 */
import { GrievanceTrack } from '../../../components/Grievance';

export const metadata = { title: 'Track a complaint · Connect369' };

export default async function Track({ searchParams }: { searchParams: Promise<{ ticket?: string }> }) {
  const t = (await searchParams).ticket;
  return (
    <main className="narrow">
      <h1>Track a complaint</h1>
      <p>Enter your ticket number and the email address you wrote from.</p>
      <GrievanceTrack ticket={typeof t === 'string' ? t.slice(0, 20) : ''} />
    </main>
  );
}
