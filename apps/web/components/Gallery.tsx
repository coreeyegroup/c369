'use client';
/**
 * Tour photo gallery (0.18.0, DEC-28): one large photo and up to four smaller ones on wide screens, a swipe row on
 * phones, and a full-screen viewer (arrow keys, Escape, buttons; focus returns to the photo that opened it).
 * Without script each photo is a link to the full-size file.
 * Must never: trap focus after closing, or show a photo without its description.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { mediaUrl, type TourImage } from '@c369/contracts';
import { Photo } from './Photo';

export function Gallery({ images }: { images: TourImage[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const n = images.length;

  const show = useCallback((i: number, from?: HTMLElement) => {
    opener.current = from ?? opener.current;
    setOpen(i);
  }, []);
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open !== null && !d.open) d.showModal();
    if (open === null && d.open) d.close();
  }, [open]);
  useEffect(() => {
    if (open === null) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setOpen((i) => (i === null ? i : (i + 1) % n));
      if (e.key === 'ArrowLeft') setOpen((i) => (i === null ? i : (i - 1 + n) % n));
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [open, n]);

  return (
    <>
      <ul className={`gallery2 n${Math.min(n, 5)}`} aria-label="Photos">
        {images.map((im, i) => (
          <li key={im.id} className={i >= 5 ? 'extra' : undefined}>
            <a
              href={mediaUrl(im.id)}
              onClick={(e) => {
                e.preventDefault();
                show(i, e.currentTarget);
              }}
              aria-label={`${im.alt || 'Photo'} (open photo ${i + 1} of ${n})`}
            >
              <Photo photo={{ src: im.id, alt: im.alt, focal: '50% 50%' }} priority={i === 0} sizes={i === 0 ? '(max-width: 640px) 90vw, 60vw' : '(max-width: 640px) 90vw, 20vw'} />
            </a>
            {i === 4 && n > 5 && <span className="more" aria-hidden="true">+{n - 5}</span>}
          </li>
        ))}
      </ul>
      <dialog
        ref={dialog}
        className="viewer"
        aria-label="Photo viewer"
        onClose={() => {
          setOpen(null);
          opener.current?.focus();
        }}
      >
        {open !== null && (
          <figure>
            {/* eslint-disable-next-line @next/next/no-img-element -- full-size file from the API */}
            <img src={mediaUrl(images[open].id)} alt={images[open].alt} />
            <figcaption>
              {images[open].alt} <span>
                {open + 1} / {n}
              </span>
            </figcaption>
          </figure>
        )}
        <div className="viewer-bar">
          {n > 1 && (
            <button type="button" onClick={() => setOpen((i) => (i === null ? i : (i - 1 + n) % n))} aria-label="Previous photo">
              ‹
            </button>
          )}
          {n > 1 && (
            <button type="button" onClick={() => setOpen((i) => (i === null ? i : (i + 1) % n))} aria-label="Next photo">
              ›
            </button>
          )}
          <button type="button" onClick={() => setOpen(null)} aria-label="Close photos" autoFocus>
            ✕
          </button>
        </div>
      </dialog>
    </>
  );
}
