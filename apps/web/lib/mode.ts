/**
 * Colour mode script (0.16.0, DEC-26): a tiny inline script for <head> that resolves the visitor's saved choice (or
 * the site's color_mode) to light or dark on <html data-theme> before the page paints. Shared by the layout (server)
 * and ModeToggle (client), so both use the same storage key.
 * Must never: read or send anything beyond this browser's own saved choice, or throw (errors leave the server default).
 */
import type { ColorMode } from '@c369/contracts';

export const MODE_KEY = 'c369-mode';

export const modeScript = (fallback: ColorMode) =>
  `(function(){try{var d=document.documentElement,m=localStorage.getItem('${MODE_KEY}');if(m!=='light'&&m!=='dark'&&m!=='system')m=${JSON.stringify(fallback)};var k=m==='system'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):m;d.setAttribute('data-theme',k);d.setAttribute('data-mode',m);d.style.colorScheme=k;}catch(e){}})();`;
