'use client';
/**
 * The trip finder on the quiet-trust home page (0.22.0, DEC-32): three tabs for the three ways to travel. "Group trip"
 * searches the tours on sale (same address as every other tour search); "Custom trip" and "Privilege" lead to the
 * planning forms, because those trips are made to order. Without script the group search still works.
 * Must never: send a search anywhere but /tours, or hide the search from keyboard users. Consumers: TrustHome.
 */
import Link from 'next/link';
import { useState } from 'react';

type Props = {
  places: string[];
  months: { value: string; label: string }[];
  privateHref: string | null;
  customStyles: { label: string; href: string }[];
};

const TABS = [
  { k: 'group', label: 'Group trip', sub: 'Fixed dates, shared' },
  { k: 'custom', label: 'Custom trip', sub: 'Family, couples, friends' },
  { k: 'privilege', label: 'Privilege', sub: 'Premium, private' },
] as const;

export function TripFinder({ places, months, privateHref, customStyles }: Props) {
  const tabs = privateHref ? TABS : TABS.filter((t) => t.k !== 'privilege');
  const [tab, setTab] = useState<(typeof TABS)[number]['k']>('group');
  return (
    <div className="finder">
      <div className="finder-tabs" role="tablist" aria-label="How would you like to travel?">
        {tabs.map((t) => (
          <button key={t.k} type="button" role="tab" id={`tab-${t.k}`} aria-controls={`panel-${t.k}`} aria-selected={tab === t.k} onClick={() => setTab(t.k)}>
            {t.label}
            <small>{t.sub}</small>
          </button>
        ))}
      </div>
      <div className="finder-panel" role="tabpanel" id="panel-group" aria-labelledby="tab-group" hidden={tab !== 'group'}>
        <p>Join a small group on fixed dates. Seats, hotels and who runs the trip are shown before you book.</p>
        <form className="finder-fields" action="/tours" method="get" role="search" aria-label="Search tours">
          <label>
            <span>Where to</span>
            <input name="q" type="search" placeholder={places.length ? `${places.slice(0, 3).join(', ')}…` : 'Kashmir, Kerala, Bali'} autoComplete="off" />
          </label>
          <label>
            <span>India or abroad</span>
            <select name="category" defaultValue="">
              <option value="">Both</option>
              <option value="domestic">India</option>
              <option value="international">International</option>
            </select>
          </label>
          <label>
            <span>When</span>
            <select name="month" defaultValue="">
              <option value="">Any month</option>
              {months.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Travellers</span>
            <select name="travellers" defaultValue="2">
              {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? 'traveller' : 'travellers'}
                </option>
              ))}
            </select>
          </label>
          <button type="submit">Find journeys</button>
        </form>
      </div>
      <div className="finder-panel" role="tabpanel" id="panel-custom" aria-labelledby="tab-custom" hidden={tab !== 'custom'}>
        <p>A family holiday, a honeymoon or a trip with friends, planned for your dates and budget. You get a written plan and one full price before you decide.</p>
        <div className="finder-links">
          <Link className="btn solid" href="/contact#plan">
            Plan a custom trip
          </Link>
          {customStyles.map((s) => (
            <Link key={s.label} className="btn" href={s.href}>
              {s.label}
            </Link>
          ))}
        </div>
      </div>
      {privateHref && (
        <div className="finder-panel" role="tabpanel" id="panel-privilege" aria-labelledby="tab-privilege" hidden={tab !== 'privilege'}>
          <p>The finest stays, private guides and drivers, planned quietly with you. Every detail and price in writing before you decide.</p>
          <div className="finder-links">
            <Link className="btn solid" href={privateHref}>
              Begin a privilege journey
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
