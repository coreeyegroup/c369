/**
 * Fine-line icons (0.15.0, DEC-25): thin single-stroke drawings in the text colour (gold in the noir theme), for the
 * Private Travel scope list, the values row and the home page reasons to book. Owners pick one by name at the start of
 * a list line ("lock | Discretion"); a line without a known name gets one by position.
 * Must never: carry meaning a screen reader needs (decorative, hidden from assistive technology), or load from a CDN.
 * Consumers: home page, Private Travel page.
 */
import { LINE_ICONS, type LineIcon as Name } from '@c369/contracts';

const PATHS: Record<Name, string> = {
  suitcase: 'M4 8h16v11H4zM9 8V5.5h6V8M4 13h16',
  people: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5M16 11a2.5 2.5 0 1 0 0-5M17.5 14.3c1.7.6 2.8 2.2 3 4.7',
  car: 'M3 15.5v-3l2-4.5h14l2 4.5v3H3zM3 15.5V18h3v-2.5M18 15.5V18h3v-2.5M3 12.5h18M7 13.8h.01M17 13.8h.01',
  mountain: 'M2.5 19 9 8l4 6.5 2.5-3.5 6 8H2.5zM9 8l1.6 2.6',
  plane: 'M2.5 13.5 21 7.2c.8-.3 1.2.6.6 1.1L9 16.5l-1.5 3.8-1.6-.6.6-3.9-4-2.3zM9.5 10.6 6 6.8l1.6-.7 5.4 3.2',
  home: 'M3.5 11 12 4l8.5 7M5.5 9.5V20h13V9.5M10 20v-5.5h4V20',
  columns: 'M3 9.5 12 4l9 5.5H3zM5 9.5v8M9.7 9.5v8M14.3 9.5v8M19 9.5v8M3 20h18M4 17.5h16',
  bell: 'M4 17h16M5.5 17a6.5 6.5 0 0 1 13 0M12 8.5V7M10.5 7h3M3 19.5h18',
  shield: 'M12 3.5 19 6v5.5c0 4.3-2.9 7.6-7 9-4.1-1.4-7-4.7-7-9V6l7-2.5zM8.8 12l2.2 2.2 4.4-4.4',
  layers: 'M12 4 21 8.5 12 13 3 8.5 12 4zM3 12.5 12 17l9-4.5M3 16.5 12 21l9-4.5',
  lock: 'M6 10.5h12V20H6zM8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3M12 14v2.5',
  target: 'M12 19.5a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15zM12 2.5v4.5M12 17v4.5M2.5 12H7M17 12h4.5M12 12.8a.8.8 0 1 0 0-1.6.8.8 0 0 0 0 1.6z',
  scales: 'M12 4v16M8 20h8M5 7h14M10.5 5.5 12 4l1.5 1.5M5 7l-2.5 6a2.5 2.5 0 0 0 5 0L5 7zM19 7l-2.5 6a2.5 2.5 0 0 0 5 0L19 7z',
  infinity: 'M12 12c-2-2.6-3.5-4-5.3-4a4 4 0 1 0 0 8c1.8 0 3.3-1.4 5.3-4zm0 0c2 2.6 3.5 4 5.3 4a4 4 0 1 0 0-8c-1.8 0-3.3 1.4-5.3 4z',
  compass: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM15.5 8.5l-2 5-5 2 2-5 5-2z',
  globe: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM3.5 12h17M12 3.5c2.4 2.4 3.5 5.2 3.5 8.5s-1.1 6.1-3.5 8.5M12 3.5C9.6 5.9 8.5 8.7 8.5 12s1.1 6.1 3.5 8.5',
  ship: 'M3 15.5h18l-2.5 4h-13L3 15.5zM6 15.5V10h12v5.5M9 10V7h6v3M12 4v3',
  star: 'M12 3.8l2.4 5 5.4.6-4 3.7 1.1 5.4L12 15.8l-4.9 2.7 1.1-5.4-4-3.7 5.4-.6L12 3.8z',
  key: 'M8 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM11.5 12H21M17.5 12v3M20 12v2.5',
  leaf: 'M5 19c0-8 5-13.5 14.5-14 .3 9.6-5.5 14.5-14.5 14zM5 19l7-7',
};

/** The icon for a line: its named icon, else one by position so neighbours differ. */
export const iconFor = (icon: Name | null, i: number): Name => icon ?? LINE_ICONS[i % LINE_ICONS.length];

export function LineIcon({ name, size = 28, className = '' }: { name: Name; size?: number; className?: string }) {
  return (
    <svg className={`line-icon ${className}`.trim()} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={PATHS[name]} fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
