/**
 * The 3-6-9 emblem (0.14.0, DEC-24): three rings, joined by a triangle (3 points), a hexagon (6) and a nonagon (9),
 * with a centre point; the brand's "connected universe" in one quiet line drawing. Pure SVG, no script; it inherits
 * the text colour unless a gold stroke is asked for. A slow turn is optional and stops for reduced motion (CSS).
 * Must never: carry meaning a screen reader needs (it is decorative and hidden from assistive technology).
 * Consumers: home page (section headings, the meaning section), footer.
 */
const ring = (n: number, r: number, turn = -Math.PI / 2) =>
  Array.from({ length: n }, (_, i) => {
    const a = turn + (i * 2 * Math.PI) / n;
    return [50 + r * Math.cos(a), 50 + r * Math.sin(a)] as const;
  });
const poly = (pts: readonly (readonly [number, number])[]) => pts.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');

export function Emblem({ size = 28, className = '', turning = false, glow = false }: { size?: number; className?: string; turning?: boolean; glow?: boolean }) {
  const three = ring(3, 18);
  const six = ring(6, 31);
  const nine = ring(9, 44);
  return (
    <svg
      className={`emblem${turning ? ' turning' : ''}${glow ? ' glow' : ''} ${className}`.trim()}
      width={size}
      height={size}
      viewBox="0 0 100 100"
      aria-hidden="true"
      focusable="false"
    >
      <g fill="none" stroke="currentColor" strokeWidth={size > 80 ? 0.6 : 1.4} strokeLinejoin="round">
        <circle cx="50" cy="50" r="18" opacity="0.35" />
        <circle cx="50" cy="50" r="31" opacity="0.35" />
        <circle cx="50" cy="50" r="44" opacity="0.35" />
        <g className="r9">
          <polygon points={poly(nine)} />
        </g>
        <g className="r6">
          <polygon points={poly(six)} />
        </g>
        <g className="r3">
          <polygon points={poly(three)} />
        </g>
      </g>
      <g fill="currentColor">
        {[...three, ...six, ...nine].map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={size > 80 ? 1.1 : 2.2} />
        ))}
        <circle cx="50" cy="50" r={size > 80 ? 1.8 : 3} />
      </g>
    </svg>
  );
}
