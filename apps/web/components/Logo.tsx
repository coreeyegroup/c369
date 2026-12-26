/**
 * The LinkUp369 logo (0.26.0, DEC-36): the owner's logo of 25 Dec 2026, redrawn as vector
 * files in public/brand. "light" files are for light backgrounds (navy ink), "dark" files for dark ones (ivory ink);
 * CSS shows the right one for the colour mode and for the header over a photograph.
 * Must never: show the logo artwork for a business whose name it does not spell (a renamed site gets the word mark), or
 * be read out twice (the link or text beside it carries the name).
 * Consumers: header (layout.tsx), SiteFooter.
 */
import { BrandName } from './BrandName';
import { Emblem } from './Emblem';

/** The artwork spells "Linkup369"; capital letters in the setting do not matter. */
export const hasLogo = (name: string) => name.replace(/\s+/g, '').toLowerCase() === 'linkup369';

/** One piece of logo artwork in both inks; the unused one is not displayed. */
export function Art({ name, className = '' }: { name: 'logo'; className?: string }) {
  return (
    <>
      {(['light', 'dark'] as const).map((ink) => (
        // eslint-disable-next-line @next/next/no-img-element -- small packaged vector file
        <img key={ink} src={`/brand/${name}-${ink}.svg`} alt="" className={`art on-${ink} ${className}`.trim()} />
      ))}
    </>
  );
}

/** The header brand: the logo, or the word mark for any other name. */
export function HeaderBrand({ name, motif }: { name: string; motif: boolean }) {
  if (hasLogo(name)) {
    return (
      <span className="wordmark brand-logo">
        <Art name="logo" />
      </span>
    );
  }
  return (
    <>
      {motif && <Emblem size={30} className="brand-emblem" />}
      <BrandName name={name} />
    </>
  );
}
