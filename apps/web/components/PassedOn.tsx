/**
 * "Passed from person to person" (0.21.0, DEC-31): the home page shows how journeys really travel, from one person
 * to the next. A drawing of people joined by lines, with a point of light carried along them (still with reduced
 * motion), and an invitation to share a journey.
 * Must never: show numbers, names or faces (it is a drawing, not a claim), use earning words on this customer page,
 * or ask anyone to join anything.
 * Consumers: app/page.tsx (home section "passed").
 */
import Link from 'next/link';

const PEOPLE: [number, number, boolean][] = [
  [70, 250, true], [170, 150, false], [250, 270, true], [330, 120, false], [400, 230, true], [480, 90, false], [540, 210, true], [120, 70, false], [300, 330, false], [460, 320, false],
];
const LINKS: [number, number][] = [[0, 1], [0, 2], [1, 3], [1, 7], [2, 4], [2, 8], [3, 4], [3, 5], [4, 6], [4, 9], [5, 6], [8, 9]];
const ROUTE = 'M70 250 L250 270 L400 230 L330 120 L480 90 L540 210';

function Person({ x, y, on }: { x: number; y: number; on: boolean }) {
  return (
    <g className={`pp-person${on ? ' on' : ''}`} transform={`translate(${x} ${y})`}>
      <circle r="22" className="pp-ring" />
      <circle cy="-6" r="6.5" className="pp-head" />
      <path d="M-11 12 a11 9 0 0 1 22 0" className="pp-body" />
    </g>
  );
}

export function PassedOn({ partner }: { partner: boolean }) {
  return (
    <section className="passed-band" aria-labelledby="passed-title">
      <div className="wrap passed-inner">
        <div className="passed-text">
          <p className="label">Passed from person to person</p>
          <h2 id="passed-title">The best journeys are passed on.</h2>
          <p>
            Someone goes, comes home and tells a friend. That is how most journeys begin, and how we hope to grow: one traveller to the next. Share any journey with the
            people you would travel with. They see the same price, get the same care, and never need to sign up for anything.
          </p>
          <p className="custom-actions">
            <Link href="/tours" className="button">
              Find a journey to share
            </Link>
            {partner && (
              <Link href="/partner" className="button ghost">
                Partner with us
              </Link>
            )}
          </p>
        </div>
        <svg className="passed-art" viewBox="0 0 600 380" role="img" aria-label="People joined by lines, with a point of light passing from one to the next">
          {LINKS.map(([a, b]) => (
            <line key={`${a}-${b}`} x1={PEOPLE[a][0]} y1={PEOPLE[a][1]} x2={PEOPLE[b][0]} y2={PEOPLE[b][1]} className="pp-link" />
          ))}
          <path d={ROUTE} className="pp-route" />
          {PEOPLE.map(([x, y, on], i) => (
            <Person key={i} x={x} y={y} on={on} />
          ))}
          <circle r="5" className="pp-light">
            <animateMotion dur="9s" repeatCount="indefinite" path={ROUTE} />
          </circle>
        </svg>
      </div>
    </section>
  );
}
