'use client';

/**
 * Wide Open homepage for travellers. It carries destination choices into the existing tour search.
 * It must never infer live availability from editorial photographs or change booking or Member routes.
 */
import { useEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import type { SitePhoto } from '@c369/contracts';
import { Photo, TypeTile } from './Photo';

type Chapter = { place: string; title: string; body: string; photo: SitePhoto | null };

type Props = {
  title: string;
  tagline: string;
  intro: string;
  featuredPhoto?: SitePhoto;
  chapters: Chapter[];
  animate: boolean;
  assurance?: ReactNode;
  desktopSearch: ReactNode;
  mobileSearch: ReactNode;
  dialogSearch: ReactNode;
};

export function WideOpen({ title, tagline, intro, featuredPhoto, chapters, animate, assurance, desktopSearch, mobileSearch, dialogSearch }: Props) {
  const [active, setActive] = useState(0);
  const [scrollEnabled, setScrollEnabled] = useState(false);
  const track = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const finder = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLAnchorElement>(null);
  const artwork = useRef<HTMLElement>(null);
  const [first, second] = title === 'The world, wide open.' ? ['The world,', 'wide open.'] : [title, undefined];

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const wide = window.matchMedia('(min-width: 811px) and (min-height: 730px)');
    const update = () => setScrollEnabled(animate && chapters.length > 1 && wide.matches && !reduce.matches);
    update();
    reduce.addEventListener('change', update);
    wide.addEventListener('change', update);
    return () => {
      reduce.removeEventListener('change', update);
      wide.removeEventListener('change', update);
    };
  }, [animate, chapters.length]);

  useEffect(() => {
    const rail = track.current;
    const panel = stage.current;
    if (!scrollEnabled || !rail || !panel) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      if (finder.current?.open) return;
      const offset = parseFloat(getComputedStyle(panel).top) || 0;
      const range = Math.max(1, rail.offsetHeight - panel.offsetHeight);
      const fraction = Math.min(1, Math.max(0, (offset - rail.getBoundingClientRect().top) / range));
      const next = Math.min(chapters.length - 1, Math.floor(fraction * chapters.length));
      const focus = panel.querySelector<HTMLElement>('.wide-scene:focus-within');
      // Keep keyboard focus in the controls when scrolling would hide the focused chapter.
      if (focus && Number(focus.dataset.chapter) !== next) {
        panel.querySelector<HTMLButtonElement>(`button[data-chapter-choice="${next}"]`)?.focus({ preventScroll: true });
      }
      setActive(next);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    schedule();
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      cancelAnimationFrame(frame);
    };
  }, [scrollEnabled, chapters.length]);

  function choose(index: number) {
    const rail = track.current;
    const panel = stage.current;
    if (scrollEnabled && rail && panel) {
      const offset = parseFloat(getComputedStyle(panel).top) || 0;
      const range = Math.max(0, rail.offsetHeight - panel.offsetHeight);
      window.scrollTo({ top: window.scrollY + rail.getBoundingClientRect().top - offset + (index + 0.5) * range / chapters.length, behavior: 'instant' });
    }
    setActive(index);
  }

  function openFinder(event: MouseEvent<HTMLAnchorElement>, place = '') {
    const dialog = finder.current;
    const input = dialog?.querySelector<HTMLInputElement>('input[name="q"]');
    if (!dialog?.showModal || !input || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    opener.current = event.currentTarget;
    input.value = place;
    dialog.showModal();
    input.focus();
  }

  function movePhoto(event: PointerEvent<HTMLElement>) {
    const art = artwork.current;
    if (!art || !animate || event.pointerType !== 'mouse' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    art.style.setProperty('--wide-x', `${((event.clientX - bounds.left) / bounds.width - 0.5) * 21}px`);
    art.style.setProperty('--wide-y', `${((event.clientY - bounds.top) / bounds.height - 0.5) * 17}px`);
  }

  return (
    <>
      <section className="wide-hero" aria-labelledby="hero-title" data-motion={animate ? 'on' : 'off'} onPointerMove={movePhoto} onPointerLeave={() => {
        artwork.current?.style.removeProperty('--wide-x');
        artwork.current?.style.removeProperty('--wide-y');
      }}>
        <div className="wide-copy">
          {tagline && <p className="wide-label">{tagline}</p>}
          <h1 id="hero-title">{first}{second && <span>{second}</span>}</h1>
          {intro && <p className="wide-intro">{intro}</p>}
          <div className="wide-actions">
            <a className="wide-button" href={chapters.length ? '#wide-destinations' : '/destinations'}>Explore destinations <span aria-hidden="true">↓</span></a>
            <a className="wide-button wide-outline" href="/tours#finder" onClick={openFinder}>Find a journey <span aria-hidden="true">→</span></a>
          </div>
        </div>
        <figure className="wide-art" ref={artwork}>
          <div className="wide-photo">
            {featuredPhoto ? <Photo photo={featuredPhoto} priority sizes="(max-width: 810px) 90vw, 48vw" /> : (
              <picture>
                <source media="(max-width: 810px)" srcSet="/photos/home/faroe-mobile.webp" />
                <img src="/photos/home/faroe.webp" alt="A waterfall drops from the green cliffs at Gásadalur into the sea" fetchPriority="high" />
              </picture>
            )}
          </div>
          <a className="wide-stamp" href={chapters.length ? '#wide-destinations' : '/destinations'} aria-label="Explore destinations"><span aria-hidden="true">↘</span></a>
          {featuredPhoto?.caption ? (
            <figcaption>{featuredPhoto.link ? <a href={featuredPhoto.link}>{featuredPhoto.caption}</a> : featuredPhoto.caption}</figcaption>
          ) : !featuredPhoto && <figcaption>Gásadalur · Faroe Islands</figcaption>}
        </figure>
      </section>
      <div className="wide-search wrap">
        <form className="search hero-search" action="/tours" method="get" role="search" aria-label="Search tours">{desktopSearch}</form>
        <details className="search-sheet">
          <summary><span>Where to?</span></summary>
          <div className="sheet">
            <p className="sheet-title">Find your journey</p>
            <form className="search" action="/tours" method="get" role="search" aria-label="Search tours">{mobileSearch}</form>
          </div>
        </details>
      </div>
      {assurance}
      {chapters.length > 0 && (
        <section className="wide-explore" id="wide-destinations" aria-labelledby="wide-explore-title" data-scroll={scrollEnabled ? 'on' : 'off'} data-motion={animate ? 'on' : 'off'}>
          <div className="wide-heading"><div><p className="wide-label">Destination inspiration</p><h2 id="wide-explore-title">Follow your curiosity.</h2></div><p>Choose a place, then search journeys for your dates.</p></div>
          <div className="wide-track" ref={track}><div className="wide-stage" ref={stage}>
            {chapters.map((chapter, i) => (
              <article className="wide-scene" key={chapter.place} data-chapter={i} hidden={i !== active}>
                <div className="wide-scene-photo">{chapter.photo ? <Photo photo={chapter.photo} sizes="(max-width: 810px) 90vw, 63vw" /> : <TypeTile name={chapter.place} />}</div>
                <div className="wide-scene-copy"><p className="wide-label">{chapter.place}</p><h3>{chapter.title}</h3><p>{chapter.body}</p>
                  <a className="wide-button wide-lime" href={`/tours?q=${encodeURIComponent(chapter.place)}`} onClick={(event) => openFinder(event, chapter.place)}>Find {chapter.place} journeys <span aria-hidden="true">→</span></a>
                </div>
              </article>
            ))}
            <div className="wide-jump" role="group" aria-label="Choose a destination">
              {chapters.map((chapter, i) => <button type="button" key={chapter.place} data-chapter-choice={i} aria-pressed={i === active} onClick={() => choose(i)}>{chapter.place}</button>)}
            </div>
            <div className="wide-progress" aria-hidden="true"><span style={{ width: `${(active + 1) / chapters.length * 100}%` }} /></div>
            <noscript><p>{chapters.slice(1).map((chapter) => <a key={chapter.place} href={`/tours?q=${encodeURIComponent(chapter.place)}`}>Search {chapter.place} journeys </a>)}</p></noscript>
          </div></div>
        </section>
      )}
      <dialog ref={finder} className="wide-dialog" aria-labelledby="wide-finder-title" onClose={() => opener.current?.focus({ preventScroll: true })} onKeyDown={(event) => {
        if (event.key === 'Escape') { event.preventDefault(); finder.current?.close(); }
      }}>
        <form method="dialog"><button className="wide-close" aria-label="Close journey finder">×</button></form>
        <h2 id="wide-finder-title">Find a journey.</h2>
        <form className="wide-fields" action="/tours" method="get" role="search" aria-label="Search the catalogue">{dialogSearch}</form>
      </dialog>
    </>
  );
}
