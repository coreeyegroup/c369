/**
 * The logo's pin as a photo frame, and the logo's plane, for the page below the globe (0.26.0, DEC-36). The photograph is an
 * ordinary <Photo>, cut to the pin's shape, with the logo's outline drawn over it; the big frame carries the swoosh and the
 * plane, small ones only the outline, a little thicker. A place without a photograph
 * shows its first letter. PinDefs must stand once on the page before any of them.
 * Must never: carry meaning by itself (always decorative; the words beside it say what it is).
 * Consumers: EarthHome.
 */
import { PIN, PLANE_CENTRE } from '../../lib/logo-pin';
import { Photo } from '../Photo';

type Picture = React.ComponentProps<typeof Photo>['photo'];

export function PinDefs() {
  return (
    <svg className="e-defs" width="0" height="0" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id="pin-shape" clipPathUnits="objectBoundingBox">
          <path transform="scale(0.000952381)" d={PIN.shape} />
        </clipPath>
        <linearGradient id="pin-gold" gradientUnits="userSpaceOnUse" x1="735" y1="0" x2="210" y2="1050">
          <stop offset="0" stopColor="#ffe9b4" />
          <stop offset=".3" stopColor="#e3ae4b" />
          <stop offset=".55" stopColor="#ffdd8f" />
          <stop offset=".8" stopColor="#c98a27" />
          <stop offset="1" stopColor="#f3c566" />
        </linearGradient>
        <linearGradient id="pin-navy" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1050" y2="1050">
          <stop offset="0" stopColor="#2a4a80" />
          <stop offset="1" stopColor="#0e1f3d" />
        </linearGradient>
        <linearGradient id="pin-ivory" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1050" y2="1050">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#c9d0e0" />
        </linearGradient>
        <g id="pin-ink">
          <path d={PIN.left} />
          <path d={PIN.leftLow} />
        </g>
        <path id="pin-right" d={PIN.right} />
        <path id="pin-swoosh" d={PIN.swoosh} />
        <path id="pin-plane" d={PIN.plane} />
      </defs>
    </svg>
  );
}

export function PinPhoto({ photo, name, sizes, big = false }: { photo: Picture | null; name: string; sizes: string; big?: boolean }) {
  return (
    <span className={`e-pin${big ? ' big' : ''}`} aria-hidden="true">
      <span className="e-pin-photo">{photo ? <Photo photo={photo} sizes={sizes} decorative /> : <span className="e-letter">{name[0]}</span>}</span>
      <svg viewBox="0 0 1050 1050" focusable="false">
        <use href="#pin-ink" className="ink" />
        <use href="#pin-right" className="gold" />
        {big && (
          <>
            <use href="#pin-swoosh" className="gold" />
            <use href="#pin-plane" className="ink" />
          </>
        )}
      </svg>
    </span>
  );
}

/** The plane alone, pointing right (as traced it points up and to the right). */
export function Plane() {
  const [x, y] = PLANE_CENTRE;
  return (
    <svg viewBox={`${x - 120} ${y - 120} 240 240`} aria-hidden="true" focusable="false">
      <use href="#pin-plane" className="ink" transform={`rotate(45 ${x} ${y})`} />
    </svg>
  );
}
