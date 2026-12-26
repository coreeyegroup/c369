'use client';
/**
 * First screen of the Earth home page (0.26.0, DEC-36): the headline, the buttons for kinds of places, the globe with its
 * name card and controls, and the trip finder. The globe's code loads after the page, in the browser only. Where a
 * browser cannot draw it, or has no script, a still picture of the same globe stands in its place and all else works.
 * "See trips" fills the search when a trip there is on sale; for any other place the button leads to planning a trip.
 * Must never: offer trips where none is on sale, announce every stop of the automatic tour to a screen reader, or need the
 * globe for anything.
 * Consumers: EarthHome.
 */
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { TripFinder } from '../TripFinder';
import { KINDS, KIND_LABELS, type Kind } from '../../lib/famous-places';
import type { GlobePlace } from '../../lib/globe';
import type { GlobeHandle } from './globe-scene';

type Props = {
  tagline: string;
  lead: string;
  places: GlobePlace[];
  /** False shows the still picture only (Website setting fx_globe). */
  live: boolean;
  /** True keeps the globe from moving by itself (Website setting fx_speed "still"). */
  still: boolean;
  finder: React.ComponentProps<typeof TripFinder>;
};

const arrow = { width: 20, height: 20, fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;

/** The same globe as a picture, for a browser that cannot draw it. */
function StillGlobe() {
  return (
    <picture>
      <source media="(max-width: 819px)" srcSet="/earth/still-phone.webp" />
      {/* eslint-disable-next-line @next/next/no-img-element -- packaged picture */}
      <img className="e-still" src="/earth/still.webp" alt="The Earth with the Taj Mahal in the logo's pin" />
    </picture>
  );
}

export function EarthHero({ tagline, lead, places, live, still, finder }: Props) {
  const hero = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const earth = useRef<HTMLCanvasElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const globe = useRef<GlobeHandle | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(!live);
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<GlobePlace | null>(null);
  const [playing, setPlaying] = useState(false);
  const [touched, setTouched] = useState(false);
  const [calm, setCalm] = useState(still);
  const [kind, setKind] = useState<Kind | ''>('');

  useEffect(() => {
    if (!live) return;
    let off = false;
    const slow = still || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setCalm(slow);
    import('./globe-scene')
      .then(({ startGlobe }) => {
        const root = hero.current;
        const panel = root?.querySelector<HTMLElement>('.finder');
        if (off || !root || !panel || !stage.current || !earth.current || !overlay.current || !card.current || !ring.current) return;
        const handle = startGlobe(
          {
            stage: stage.current,
            earth: earth.current,
            overlay: overlay.current,
            card: card.current,
            ring: ring.current,
            finder: panel,
            keepClear: () => [...['h1', '.e-lead', '.e-kinds', '.finder', '.e-turn'].map((q) => root.querySelector(q)), document.querySelector('.site-header')],
          },
          places,
          slow,
          {
            onReady: () => setReady(true),
            onStill: () => setCalm(true),
            onFail: () => setFailed(true),
            onOpen: (p) => {
              if (p) setPlace(p);
              setOpen(!!p);
            },
            onPlaying: setPlaying,
            onTouched: () => setTouched(true),
          },
        );
        globe.current = handle;
        // The browser tests read the pins' positions from here.
        (stage.current as HTMLDivElement & { globe?: GlobeHandle }).globe = handle;
      })
      .catch(() => !off && setFailed(true)); // no WebGL here
    return () => {
      off = true;
      globe.current?.dispose();
      globe.current = null;
      setReady(false);
      setOpen(false);
    };
  }, [live, still, places]);

  function choose(k: Kind | '') {
    setKind(k);
    globe.current?.show(k);
  }
  function seeTrips(words: string) {
    const panel = hero.current?.querySelector<HTMLElement>('.finder');
    const input = panel?.querySelector<HTMLInputElement>('input[name="q"]');
    if (!panel || !input) return;
    panel.querySelector<HTMLButtonElement>('#tab-group')?.click();
    input.value = words;
    panel.classList.remove('lit');
    void panel.offsetWidth; // restarts the glow
    panel.classList.add('lit');
    if (window.innerWidth < 820) panel.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'center' });
    panel.querySelector<HTMLButtonElement>('button[type="submit"]')?.focus({ preventScroll: true });
    globe.current?.rest();
  }

  return (
    <section ref={hero} className={`e-hero${ready ? ' ready' : ''}${open ? ' open' : ''}`} aria-labelledby="hero-title" data-under-header="top">
      <div className="e-words">
        <p className="e-tagline">{tagline}</p>
        <h1 id="hero-title">
          Travel arranged by people you can name. <em>Promised in writing.</em>
        </h1>
        <p className="e-lead">{lead}</p>
        {live && (
          <div className="e-kinds" role="group" aria-label="Kinds of places on the globe">
            {(['', ...KINDS] as const).map((k) => (
              <button key={k} type="button" aria-pressed={kind === k} onClick={() => choose(k)}>
                {k ? KIND_LABELS[k] : 'All places'}
              </button>
            ))}
          </div>
        )}
      </div>
      <div ref={stage} className="e-stage" data-place={open ? place?.key : undefined}>
        {failed ? (
          <StillGlobe />
        ) : (
          <noscript>
            <StillGlobe />
          </noscript>
        )}
        <canvas ref={earth} className="e-earth" tabIndex={ready ? 0 : -1} role="img" aria-hidden={!ready} aria-label="A globe of famous places. Use the arrow keys or drag it to change the place under the pin." />
        <div ref={ring} className="e-ring" aria-hidden="true">
          <b />
          <i />
          <i />
        </div>
        <canvas ref={overlay} className="e-overlay" aria-hidden="true" />
        <div ref={card} className="e-card">
          <div aria-live={playing ? 'off' : 'polite'}>
            <strong>{place?.name}</strong>
            <span>{place?.area}</span>
          </div>
          {!place ? null : place.find ? (
            <button type="button" onClick={() => seeTrips(place.find)}>
              See trips
            </button>
          ) : (
            <Link href="/contact#plan">Plan a trip here</Link>
          )}
        </div>
      </div>
      <div className="e-turn">
        <button type="button" aria-label="Previous place" onClick={() => globe.current?.move(-1)}>
          <svg {...arrow}>
            <path d="m12.500 4-6 6 6 6" />
          </svg>
        </button>
        {!calm && (
          <button type="button" aria-label={playing ? 'Pause the tour' : 'Continue the tour'} onClick={() => globe.current?.toggle()}>
            <svg width="20" height="20" fill="currentColor" aria-hidden="true">
              <path d={playing ? 'M5 4h3.500v12H5zM11.500 4H15v12h-3.500z' : 'M6.500 3.500v13l10-6.500z'} />
            </svg>
          </button>
        )}
        <button type="button" aria-label="Next place" onClick={() => globe.current?.move(1)}>
          <svg {...arrow}>
            <path d="m7.500 4 6 6-6 6" />
          </svg>
        </button>
        <span className={`e-hint${touched ? ' gone' : ''}`}>Drag the globe or tap a pin</span>
      </div>
      <TripFinder {...finder} />
    </section>
  );
}
