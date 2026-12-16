'use client';
/**
 * The shortlist's journeys (0.17.0, DEC-27): reads the saved tour addresses from this browser and shows the ones
 * still on sale, with a way to remove each.
 * Must never: send the list anywhere but the public tour list request.
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { TourPublic } from '@c369/contracts';
import { api } from './api';
import { readShortlist, writeShortlist } from './ShareTools';
import { TourCard } from './TourCard';

export function ShortlistView() {
  const [tours, setTours] = useState<TourPublic[] | null>(null);
  const [codes, setCodes] = useState<string[]>([]);
  useEffect(() => {
    const sync = () => setCodes(readShortlist());
    sync();
    window.addEventListener('c369-shortlist', sync);
    void api('GET', '/api/tours').then((r) => setTours(r.ok ? (r.data as TourPublic[]) : []));
    return () => window.removeEventListener('c369-shortlist', sync);
  }, []);
  if (tours === null) return <p role="status">Loading your shortlist…</p>;
  const saved = codes.map((c) => tours.find((t) => t.code === c)).filter((t): t is TourPublic => !!t);
  if (!saved.length)
    return (
      <p className="empty">
        Nothing saved yet. Tap <strong>Save</strong> on any journey to keep it here. <Link href="/tours">Browse journeys</Link>
      </p>
    );
  return (
    <ul className="cards tours">
      {saved.map((t) => (
        <li key={t.code} className="saved">
          <TourCard t={t} save={false} />
          <button type="button" className="link-button" onClick={() => writeShortlist(readShortlist().filter((c) => c !== t.code))}>
            Remove {t.version.title}
          </button>
        </li>
      ))}
    </ul>
  );
}
