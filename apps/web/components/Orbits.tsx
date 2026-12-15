/**
 * The 369 orbits (0.16.0, DEC-26): three slow rings of fine gold outlines, a triangle, a hexagon and a nonagon, each
 * turning at its own pace with points of light on its corners. The brand idea of connection carried by shape alone,
 * with no words. Pure SVG and CSS; motion stops for reduced motion and the "still" setting.
 * Must never: catch clicks, take focus, or carry meaning a screen reader needs.
 * Consumers: home page (Private Travel tile, closing invitation), private travel page.
 */
const ring = (n: number, r: number) =>
  Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return [200 + r * Math.cos(a), 200 + r * Math.sin(a)] as const;
  });
const pts = (p: readonly (readonly [number, number])[]) => p.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');

export function Orbits({ className = '' }: { className?: string }) {
  return (
    <svg className={`orbits ${className}`.trim()} viewBox="0 0 400 400" aria-hidden="true" focusable="false">
      {(
        [
          [9, 186, 'o9'],
          [6, 128, 'o6'],
          [3, 70, 'o3'],
        ] as const
      ).map(([n, r, c]) => (
        <g key={c} className={`orbit ${c}`}>
          <circle cx="200" cy="200" r={r} className="track" />
          <polygon points={pts(ring(n, r))} className="shape" />
          {ring(n, r).map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={n === 3 ? 4 : 2.6} className="node" />
          ))}
        </g>
      ))}
      <circle cx="200" cy="200" r="5" className="node core" />
    </svg>
  );
}
