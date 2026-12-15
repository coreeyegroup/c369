'use client';
/**
 * "Print or save trip notes" (0.17.0, DEC-27): the browser's print dialog, where "Save as PDF" gives a traveller the
 * tour's notes to keep. The print style sheet shows the itinerary, facts, stays, documents and prices only.
 * Must never: print the booking form or anything personal.
 */
export function PrintButton({ label = 'Print or save trip notes' }: { label?: string }) {
  return (
    <button type="button" className="icon-btn" onClick={() => window.print()}>
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
        <path d="M7 9V3h10v6M7 17H4v-6h16v6h-3M7 14h10v7H7z" />
      </svg>
      <span>{label}</span>
    </button>
  );
}
