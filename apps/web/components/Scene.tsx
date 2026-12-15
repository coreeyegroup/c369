/**
 * Drawn travel scene (0.16.0, DEC-26): a sky, a sun and layered hills in one small SVG, chosen from a seed (the tour
 * code or destination) so each place keeps its own colours on every visit. Shown wherever a tour or destination has
 * no photo yet, so a new catalogue still looks finished; a real photo always wins.
 * Must never: carry meaning a screen reader needs (decorative, hidden), load anything from the network, or use script.
 * Consumers: TourCard, the home page destinations and ways to travel, the tour page banner.
 */

/** Palettes: sky top, sky bottom, sun, far hills, near hills. Dusk, coast, alpine, desert, forest, lagoon, plum, ember. */
const PALETTES = [
  ['#f6b9a3', '#6d4a7e', '#ffe3c2', '#8b5a7d', '#2a1a31'],
  ['#a8d8f2', '#2d77b3', '#fff3d1', '#5d9ccc', '#1d4f7a'],
  ['#dbeaf7', '#6d93be', '#ffffff', '#9db7d6', '#2f4f73'],
  ['#fbd38d', '#d0693f', '#fff0c9', '#e7a15d', '#5a2d1d'],
  ['#c9e4d0', '#4e7a6a', '#fffbe6', '#86ad98', '#23413a'],
  ['#9fe0ef', '#1f6f99', '#fff6d8', '#5fb6cf', '#0f4562'],
  ['#e9c6e6', '#5b3f86', '#fff0f6', '#9a79b8', '#2c1f45'],
  ['#ffc47e', '#a6441f', '#ffe2a8', '#c06a35', '#2d1608'],
] as const;

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** A smooth ridge across the 400-wide frame, from its seed. */
function ridge(seed: number, base: number, amp: number) {
  const pts = Array.from({ length: 7 }, (_, i) => {
    const r = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
    return [i * (400 / 6), base - amp * (r - Math.floor(r))] as const;
  });
  let d = `M0 500 L0 ${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const mx = (x0 + x1) / 2;
    d += ` C${mx.toFixed(1)} ${y0.toFixed(1)} ${mx.toFixed(1)} ${y1.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  }
  return `${d} L400 500 Z`;
}

export function Scene({ seed, className = '' }: { seed: string; className?: string }) {
  const h = hash(seed || 'connect369');
  const [s1, s2, sun, far, near] = PALETTES[h % PALETTES.length];
  const id = `sc${h.toString(36)}`;
  const sunX = 130 + (h % 140);
  return (
    <svg className={`scene ${className}`.trim()} viewBox="0 0 400 500" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={s1} />
          <stop offset="1" stopColor={s2} />
        </linearGradient>
      </defs>
      <rect width="400" height="500" fill={`url(#${id})`} />
      <circle cx={sunX} cy={150 + (h % 60)} r="38" fill={sun} opacity="0.9" />
      <path d={ridge(h % 97, 340, 80)} fill={far} opacity="0.85" />
      <path d={ridge((h >> 8) % 89, 420, 50)} fill={near} />
    </svg>
  );
}
