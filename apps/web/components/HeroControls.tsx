'use client';
/**
 * The banner's slow rotation and optional film (0.18.0, DEC-28). Every banner photo is already in the page; this
 * shows one at a time every 8 seconds, with a pause button and dots to choose one, and stops for good when the
 * visitor prefers reduced motion. A film loop (Website setting hero_film) plays only when motion is welcome and
 * the visitor is not saving data; its first frame is the first banner photo.
 * Must never: move faster than every 7 seconds, run without a pause control, or download the film on data saver.
 */
import { useEffect, useRef, useState } from 'react';

export function HeroControls({ count, rotate, film, captions }: { count: number; rotate: boolean; film: string; captions: string[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [calm, setCalm] = useState(true);
  const [showFilm, setShowFilm] = useState(false);

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const save = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
    setCalm(reduced);
    setShowFilm(!!film && !reduced && !save);
  }, [film]);

  useEffect(() => {
    const hero = ref.current?.closest('.hero2');
    hero?.querySelectorAll<HTMLElement>('.hero2-slide').forEach((s, i) => s.toggleAttribute('data-active', i === active));
  }, [active]);

  useEffect(() => {
    if (!rotate || calm || paused || count < 2 || showFilm) return;
    const t = window.setInterval(() => setActive((a) => (a + 1) % count), 8000);
    return () => window.clearInterval(t);
  }, [rotate, calm, paused, count, showFilm]);

  return (
    <>
    {/* The film covers the banner photo (a sibling of the photo layer, not inside the zero-height controls). */}
    {showFilm && <video className="hero2-film" src={film} autoPlay muted loop playsInline preload="none" aria-hidden="true" />}
    <div ref={ref} className="hero2-controls">
      {count > 1 && !showFilm && (
        <div className="hero2-dots" role="group" aria-label="Banner photos">
          {rotate && !calm && (
            <button type="button" className="hero2-pause" onClick={() => setPaused((p) => !p)} aria-pressed={paused} aria-label={paused ? 'Play banner photos' : 'Pause banner photos'}>
              {paused ? (
                <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 1.5v9l7-4.5z" fill="currentColor" /></svg>
              ) : (
                <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 1.5h2v9H3zM7 1.5h2v9H7z" fill="currentColor" /></svg>
              )}
            </button>
          )}
          {Array.from({ length: count }, (_, i) => (
            <button key={i} type="button" className="hero2-dot" aria-current={i === active} aria-label={`Show photo ${i + 1} of ${count}${captions[i] ? `: ${captions[i]}` : ''}`} onClick={() => { setActive(i); setPaused(true); }} />
          ))}
        </div>
      )}
    </div>
    </>
  );
}
