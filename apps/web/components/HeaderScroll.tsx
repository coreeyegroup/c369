'use client';
/**
 * Header over a full-bleed banner (0.18.0, DEC-28): while the top of the page is a photo banner (an element marked
 * data-under-header), the header is transparent with white text; once the visitor scrolls past it, the header turns
 * solid. Without script the header simply stays solid.
 * 0.26.0 (DEC-36): data-under-header="top" turns it solid as soon as the page moves, because the search panel of that
 * banner would otherwise pass under see-through links.
 * Must never: hide the header or change what it contains.
 */
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';

export function HeaderScroll() {
  const path = usePathname();
  useEffect(() => {
    const header = document.querySelector<HTMLElement>('.site-header');
    const banner = document.querySelector<HTMLElement>('[data-under-header]');
    if (!header) return;
    if (!banner) {
      header.removeAttribute('data-over');
      document.documentElement.removeAttribute('data-banner');
      return;
    }
    document.documentElement.setAttribute('data-banner', '');
    const update = () => header.toggleAttribute('data-over', window.scrollY < (banner.dataset.underHeader === 'top' ? 24 : banner.offsetHeight - header.offsetHeight - 8));
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [path]);
  return null;
}
