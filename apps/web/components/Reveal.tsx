'use client';
/**
 * Scroll reveal (0.14.0, DEC-24): marks the page as able to reveal, then lets each matching block rise gently into
 * view once, the first time it reaches the screen. Without script, or for a visitor who asks for reduced motion,
 * nothing is hidden at any time.
 * Must never: hide content from search engines or assistive technology (content is in the page from the start, only
 * its opacity moves), or re-hide something already shown.
 * Consumers: app/layout.tsx when the Website setting fx_reveal is on.
 */
import { useEffect } from 'react';

const TARGETS = '.home .wrap > section, .home .trust li, .home .meaning, .tour-body > section, .tours-page .cards > li, .home .cards > li';

export function Reveal() {
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
    const root = document.documentElement;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add('is-in');
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
    );
    const watch = () => {
      document.querySelectorAll(TARGETS).forEach((el, i) => {
        if (el.classList.contains('is-in') || el.hasAttribute('data-reveal')) return;
        el.setAttribute('data-reveal', '');
        (el as HTMLElement).style.setProperty('--reveal-delay', `${(i % 3) * 90}ms`);
        // Anything already on screen shows at once, so the first view never waits.
        const r = el.getBoundingClientRect();
        if (r.top < window.innerHeight && r.bottom > 0) el.classList.add('is-in');
        else io.observe(el);
      });
    };
    root.classList.add('reveal-on');
    watch();
    const mo = new MutationObserver(watch);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      io.disconnect();
      mo.disconnect();
      root.classList.remove('reveal-on');
    };
  }, []);
  return null;
}
