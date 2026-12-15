'use client';
/**
 * Light, dark or device colour mode (0.16.0, DEC-26): three small buttons in the header. The choice is kept in this
 * browser only (localStorage), applied at once and before the next page paints (see lib/mode.ts, run in the layout's head).
 * "Device" follows the visitor's system setting and changes with it.
 * Must never: send the choice anywhere, set a cookie, or hide content when script is off (the site default applies).
 * Consumers: app/layout.tsx header.
 */
import { useEffect, useState } from 'react';
import type { ColorMode } from '@c369/contracts';
import { MODE_KEY } from '../lib/mode';

const ICONS: Record<ColorMode, string> = {
  light: 'M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  dark: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z',
  system: 'M3 5h18v11H3zM8 20h8M12 16v4',
};
const LABELS: Record<ColorMode, string> = { light: 'Light mode', dark: 'Dark mode', system: 'Match my device' };

function apply(mode: ColorMode) {
  const d = document.documentElement;
  const dark = mode === 'dark' || (mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  d.setAttribute('data-theme', dark ? 'dark' : 'light');
  d.setAttribute('data-mode', mode);
  d.style.colorScheme = dark ? 'dark' : 'light';
}

export function ModeToggle({ fallback }: { fallback: ColorMode }) {
  const [mode, setMode] = useState<ColorMode>(fallback);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(MODE_KEY);
      if (saved === 'light' || saved === 'dark' || saved === 'system') setMode(saved);
    } catch {
      /* storage blocked by the browser: keep the site's mode */
    }
  }, []);

  useEffect(() => {
    if (mode !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const on = () => apply('system');
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [mode]);

  const pick = (m: ColorMode) => {
    setMode(m);
    try {
      localStorage.setItem(MODE_KEY, m);
    } catch {
      /* private browsing: the choice lasts for this page only */
    }
    apply(m);
  };

  return (
    <div className="mode-toggle" role="group" aria-label="Colour mode">
      {(['light', 'dark', 'system'] as const).map((m) => (
        <button key={m} type="button" aria-pressed={mode === m} aria-label={LABELS[m]} title={LABELS[m]} onClick={() => pick(m)}>
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={ICONS[m]} />
          </svg>
        </button>
      ))}
    </div>
  );
}
