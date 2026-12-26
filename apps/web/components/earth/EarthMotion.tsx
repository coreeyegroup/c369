'use client';
/**
 * Two small movements below the globe (0.26.0, DEC-36): the logo's plane follows the four steps of a custom trip as the
 * page scrolls, and a place in the list lifts its pin on the map.
 * Must never: be needed to read or use the page; without script, or for a visitor who asks for less motion, the plane simply
 * stands at the end of its way.
 * Consumers: EarthHome.
 */
import { useEffect } from 'react';

export function EarthMotion() {
  useEffect(() => {
    const listeners = new AbortController();
    const signal = listeners.signal;
    const box = document.querySelector<HTMLElement>('.e-path');
    const way = box?.querySelector<SVGPathElement>('.way');
    const plane = box?.querySelector<HTMLElement>('.fly');
    if (box && way && plane) {
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.body.dataset.fxSpeed === 'still';
      const move = () => {
        const r = box.getBoundingClientRect();
        const t = still ? 1 : Math.min(1, Math.max(0, (window.innerHeight * 0.92 - r.top) / (window.innerHeight * 0.62)));
        if (window.innerWidth < 820) {
          plane.style.transform = `translateY(${10 + t * (r.height - 40)}px) rotate(90deg)`;
          return;
        }
        const length = way.getTotalLength();
        const k = r.width / 1500;
        const a = way.getPointAtLength(length * t * 0.995);
        const b = way.getPointAtLength(length * Math.min(1, t * 0.995 + 0.005));
        plane.style.transform = `translate(${a.x * k}px, ${a.y}px) rotate(${(Math.atan2(b.y - a.y, (b.x - a.x) * k) * 180) / Math.PI}deg)`;
      };
      window.addEventListener('scroll', move, { passive: true, signal });
      window.addEventListener('resize', move, { signal });
      move();
    }
    for (const row of document.querySelectorAll<HTMLElement>('.e-lists [data-place]')) {
      const pin = document.querySelector(`.e-sheet [data-place="${CSS.escape(row.dataset.place ?? '')}"]`);
      if (!pin) continue;
      for (const [event, on] of [['pointerenter', true], ['focus', true], ['pointerleave', false], ['blur', false]] as const) row.addEventListener(event, () => pin.classList.toggle('on', on), { signal });
    }
    return () => listeners.abort();
  }, []);
  return null;
}
