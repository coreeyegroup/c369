/**
 * One photograph from the site photo library or a tour (0.18.0, DEC-28). Stand-ins are packaged as AVIF at two widths
 * with a WebP fallback, so phones download the small file; uploaded photos are served by the API as uploaded. The
 * focal point keeps the subject in view however the frame crops it. Only the banner is loaded eagerly.
 * TypeTile is the fallback when a place or style has no photo: its name, large, on a deep colour with the 3-6-9
 * emblem, never a drawn or borrowed landscape.
 * Must never: show a photo without alt text when it carries content, or load anything from another site.
 * Consumers: home page, tour cards, tour page, destination and travel-style pages, Private Travel.
 */
import { STOCK_WIDTHS, mediaUrl, photoSource, type SitePhoto } from '@c369/contracts';
import { Emblem } from './Emblem';

type Props = {
  photo: Pick<SitePhoto, 'src' | 'alt' | 'focal'>;
  /** The sizes attribute: how wide the photo shows at each screen width. */
  sizes?: string;
  priority?: boolean;
  /** Decorative: the words beside it already say what it shows. */
  decorative?: boolean;
  className?: string;
};

export function Photo({ photo, sizes = '100vw', priority = false, decorative = false, className = '' }: Props) {
  const src = photoSource(photo);
  const style = { objectPosition: photo.focal || '50% 50%' };
  const common = {
    className: `photo ${className}`.trim(),
    alt: decorative ? '' : photo.alt,
    decoding: 'async' as const,
    loading: priority ? ('eager' as const) : ('lazy' as const),
    ...(priority ? { fetchPriority: 'high' as const } : {}),
    style,
  };
  if (src.kind === 'media') {
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- served by the API with its own caching
    return <img src={mediaUrl(src.id)} {...common} />;
  }
  const base = `/photos/stock/${src.slug}`;
  return (
    <picture className="photo-pic">
      <source type="image/avif" srcSet={STOCK_WIDTHS.map((w) => `${base}-${w}.avif ${w}w`).join(', ')} sizes={sizes} />
      {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- packaged file, sized by srcset */}
      <img src={`${base}-1024.webp`} {...common} />
    </picture>
  );
}

const TONES = ['#1f3a3d', '#3a2a1f', '#22304d', '#3b2335', '#24382a', '#3d3320', '#2b2b3f', '#173544'];
function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** The typographic tile for a place or style without a photo. */
export function TypeTile({ name, className = '' }: { name: string; className?: string }) {
  return (
    <span className={`type-tile ${className}`.trim()} style={{ ['--tone' as string]: TONES[hash(name.toLowerCase()) % TONES.length] }} aria-hidden="true">
      <Emblem size={44} className="tt-emblem" />
      <span className="tt-name">{name.split(',')[0]}</span>
    </span>
  );
}
