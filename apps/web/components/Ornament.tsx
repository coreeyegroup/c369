/**
 * Gold ornaments of the noir and gold look (0.15.0, DEC-25):
 * - Crest: the centred title block of the references (two rules with a short gap above, a letter-spaced small line,
 *   a short rule, the title, an italic line and a closing short rule).
 * - Arcs: fine gold arcs sweeping across two corners of a section, in groups of 3 and 6 with a light travelling
 *   along one of them ("energy" moving through the connected universe). Drawn in SVG; the light is CSS motion that
 *   obeys reduced motion and the fx_speed setting.
 * - SideHead: a section heading with the short vertical gold bar.
 * Must never: carry meaning a screen reader needs (rules and arcs are hidden from assistive technology), or use a
 * heading level the page outline does not need (the caller picks the level).
 * Consumers: home page, Private Travel page.
 */
import type { ReactNode } from 'react';

export function Crest({ eyebrow, title, line, id, as = 'h1', top = true }: { eyebrow?: string; title: ReactNode; line?: string; id?: string; as?: 'h1' | 'h2'; top?: boolean }) {
  const H = as;
  return (
    <div className="crest">
      {top && (
        <span className="crest-top" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      )}
      {eyebrow && <p className="crest-eyebrow">{eyebrow}</p>}
      <span className="crest-rule" aria-hidden="true" />
      <H id={id} className="crest-title">
        {title}
      </H>
      {line && <p className="crest-line">{line}</p>}
      <span className="crest-rule" aria-hidden="true" />
    </div>
  );
}

export function SideHead({ id, children, as = 'h2' }: { id?: string; children: ReactNode; as?: 'h2' | 'h3' }) {
  const H = as;
  return (
    <H id={id} className="side-head">
      {children}
    </H>
  );
}

/** A centred italic statement between two rules, with an optional letter-spaced line under it. */
export function Tagline({ text, sub }: { text: string; sub?: string }) {
  if (!text) return null;
  return (
    <div className="tagline">
      <p className="tagline-text">{text}</p>
      {sub && (
        <p className="tagline-sub">
          <span aria-hidden="true" className="tl-rule" />
          <span>{sub}</span>
          <span aria-hidden="true" className="tl-rule" />
        </p>
      )}
    </div>
  );
}

// Segments of large circles sweeping across the corner, like the fine arcs of the owner's reference designs.
const ARC_A = ['M-10 300 A 520 520 0 0 1 300 -10', 'M-10 250 A 600 600 0 0 1 250 -10', 'M-10 370 A 460 460 0 0 1 370 -10'];
const ARC_B = [
  'M570 120 A 640 640 0 0 0 190 470',
  'M570 180 A 560 560 0 0 0 250 470',
  'M570 50 A 720 720 0 0 0 120 470',
  'M570 250 A 480 480 0 0 0 320 470',
  'M570 -20 A 820 820 0 0 0 40 470',
  'M570 320 A 400 400 0 0 0 400 470',
];

/** Gold arcs in two corners: three at the top left, six at the bottom right, one carrying a moving light. */
export function Arcs({ className = '' }: { className?: string }) {
  return (
    <span className={`arcs ${className}`.trim()} aria-hidden="true">
      <svg className="arcs-tl" viewBox="0 0 420 420" preserveAspectRatio="xMinYMin meet" focusable="false">
        {ARC_A.map((d, i) => (
          <path key={d} d={d} className={`arc a${i}`} />
        ))}
        <path d={ARC_A[0]} className="arc-light" pathLength={100} />
      </svg>
      <svg className="arcs-br" viewBox="0 0 560 460" preserveAspectRatio="xMaxYMax meet" focusable="false">
        {ARC_B.map((d, i) => (
          <path key={d} d={d} className={`arc b${i}`} />
        ))}
        <path d={ARC_B[0]} className="arc-light late" pathLength={100} />
      </svg>
    </span>
  );
}
