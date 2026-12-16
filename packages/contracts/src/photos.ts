/**
 * Site photo library (0.18.0, DEC-28): the photographs behind the public website (banner, featured story, Private
 * Travel, closing band, each destination and each travel style), separate from each tour's own photos.
 * Why: in travel the picture is the product; one library, edited in Website settings, lets the owner swap any photo
 * without touching code, and records the alt text, credit, licence and focal point of each.
 * The release ships a stand-in set (STOCK_PHOTOS): photographs published on Flickr under Creative Commons
 * Attribution 2.0 (CC BY 2.0) and listed in Google's Open Images dataset, each credited to its author with a link to
 * the original. They are clearly marked stand-ins for the owner to replace with photographs the company owns or has
 * licensed, and `npm run launch:check` counts how many are left.
 * Must never: hold a photo without its licence and credit, or describe a stand-in as the company's own photograph.
 * Consumers: the public website (apps/web), the Website settings photo editor, the API (which photos are public).
 */
import { z } from 'zod';

/** One stand-in photograph packaged with the web app under /photos/stock/<slug>-<width>.(avif|webp). */
export type StockPhoto = { slug: string; alt: string; focal: string; width: number; height: number; author: string; source: string; title: string };
export const STOCK_LICENCE = 'CC BY 2.0';
export const STOCK_LICENCE_URL = 'https://creativecommons.org/licenses/by/2.0/';
/** Widths packaged for each stand-in (AVIF at both, WebP at the largest as the fallback). */
export const STOCK_WIDTHS = [640, 1024] as const;

export const STOCK_PHOTOS: StockPhoto[] = [
  { slug: "kerala-palms", alt: "Palm-lined shore and moored boats on the Kerala backwaters", focal: "50% 55%", width: 1024, height: 655, author: "Ryan", source: "https://www.flickr.com/photos/ryanready/6099994610", title: "shore on the Kerala backwaters" },
  { slug: "kerala-houseboat", alt: "A thatched houseboat gliding along the backwaters near Alleppey", focal: "50% 55%", width: 1024, height: 768, author: "Sajan Mullappally", source: "https://www.flickr.com/photos/mullappally/10944954493", title: "Alleppey Backwaters" },
  { slug: "kerala-sunset", alt: "Sunset over the backwaters, with a Chinese fishing net in silhouette", focal: "45% 60%", width: 1024, height: 682, author: "Bharat Mudgal", source: "https://www.flickr.com/photos/21235548@N00/7114683721", title: "Vayalar, Kerala" },
  { slug: "munnar-tea", alt: "Rolling tea gardens in the hills of Munnar", focal: "50% 50%", width: 1024, height: 768, author: "balu", source: "https://www.flickr.com/photos/balusss/7831303722", title: "tea gardens, munnar" },
  { slug: "thar-camel", alt: "A traveller rides a camel across the Thar Desert in soft morning light", focal: "30% 45%", width: 1024, height: 681, author: "Abigail Becker", source: "https://www.flickr.com/photos/abigailbecker/16565267341", title: "Thar Desert" },
  { slug: "udaipur-lake", alt: "Palaces and ghats along the lake in Udaipur", focal: "50% 45%", width: 1024, height: 762, author: "Jakub  Michankow", source: "https://www.flickr.com/photos/glowform/4729998290", title: "Udaipur lake" },
  { slug: "jaipur-hawa-mahal", alt: "The rose-pink facade of the Hawa Mahal in Jaipur", focal: "50% 50%", width: 1024, height: 768, author: "Guilhem Vellut", source: "https://www.flickr.com/photos/o_0/66092173", title: "A building in Jaipur" },
  { slug: "ladakh-pangong", alt: "Motorcycles under prayer flags beside Pangong Lake in Ladakh", focal: "55% 60%", width: 1024, height: 683, author: "Vir Nakai", source: "https://www.flickr.com/photos/virnakai/4852958308", title: "Pangong Re-visited" },
  { slug: "kashmir-dal", alt: "A shikara crossing Dal Lake in Srinagar", focal: "60% 60%", width: 1024, height: 768, author: "McKay Savage", source: "https://www.flickr.com/photos/mckaysavage/3918564591/", title: "India - Srinagar - 004 - shikara and the fort on Nagin lake" },
  { slug: "himachal-peaks", alt: "Snow-covered Himalayan peaks above the hills of Himachal", focal: "50% 45%", width: 1024, height: 683, author: "Ashish Gupta", source: "https://www.flickr.com/photos/blackfog/16052451627", title: "Himachal Pradesh and Uttarakhand" },
  { slug: "manali-valley", alt: "A green valley near Manali", focal: "50% 50%", width: 1024, height: 768, author: "bWlrZQ==", source: "https://www.flickr.com/photos/mdiocuh_galeals/825493868", title: "Around Manali, India 2006" },
  { slug: "goa-beach", alt: "Palms leaning over a quiet beach in Goa", focal: "50% 50%", width: 1024, height: 682, author: "Prateek Rungta", source: "https://www.flickr.com/photos/rungta/4342766001/", title: "Anjuna" },
  { slug: "goa-sunset", alt: "Two friends on the shore at sunset in Goa", focal: "70% 70%", width: 1024, height: 577, author: "Ian D. Keating", source: "https://www.flickr.com/photos/ian-arlett/16105235133", title: "Sunset - Goa India" },
  { slug: "varanasi-ghats", alt: "Boats on the Ganges at dawn beside the ghats of Varanasi", focal: "55% 55%", width: 1024, height: 683, author: "Matt Zimmerman", source: "https://www.flickr.com/photos/16725630@N00/8429301175", title: "Morning on the Ganges in Varanasi, India" },
  { slug: "varanasi-aarti", alt: "Evening aarti with lamps raised on the ghats of Varanasi", focal: "50% 40%", width: 1024, height: 683, author: "Arian Zwegers", source: "https://www.flickr.com/photos/azwegers/6296002701", title: "Varanasi, ganga aarti" },
  { slug: "agra-taj", alt: "The Taj Mahal framed by a sandstone archway", focal: "50% 55%", width: 1024, height: 683, author: "Paul Simpson", source: "https://www.flickr.com/photos/paulsimpson1976/4277937557", title: "Taj Mahal - 13" },
  { slug: "andaman-coast", alt: "Forested headland and blue sea in the Andaman Islands", focal: "50% 50%", width: 1024, height: 769, author: "Stefan Krasowski", source: "https://www.flickr.com/photos/rapidtravelchai/7505201976", title: "Andaman Islands 010" },
  { slug: "darjeeling-hills", alt: "Tea terraces and Himalayan foothills near Darjeeling", focal: "50% 50%", width: 1024, height: 683, author: "flowcomm", source: "https://www.flickr.com/photos/flowcomm/8131886844", title: "Himalayan foothills, Darjeeling" },
  { slug: "bali-rice", alt: "Rice fields and palms in the Balinese countryside", focal: "50% 55%", width: 1024, height: 678, author: "eGuide Travel", source: "https://www.flickr.com/photos/eguidetravel/11493793675", title: "Bali by eGuide Travel" },
  { slug: "bali-family", alt: "A family walks the shore at sunset in Canggu, Bali", focal: "48% 60%", width: 1024, height: 683, author: "pal-o-mine", source: "https://www.flickr.com/photos/palomine/3840108516", title: "Canggu bali" },
  { slug: "thailand-krabi", alt: "A swimmer in turquoise water beneath limestone cliffs in Krabi", focal: "50% 50%", width: 1024, height: 680, author: "Evo Flash", source: "https://www.flickr.com/photos/evoflash/6887169738", title: "Krabi 2012" },
  { slug: "dubai-marina", alt: "Towers reflected in the water of Dubai Marina", focal: "50% 50%", width: 1024, height: 681, author: "Francisco Anzola", source: "https://www.flickr.com/photos/fran001/12628060204", title: "Dubai Marina walk" },
  { slug: "maldives-atoll", alt: "Water villas curving across a turquoise lagoon in the Maldives", focal: "50% 50%", width: 1024, height: 683, author: "flowcomm", source: "https://www.flickr.com/photos/flowcomm/15071737036", title: "Maldives islands, Indian Ocean" },
  { slug: "maldives-pool", alt: "An infinity pool and palms at the edge of the Indian Ocean", focal: "50% 55%", width: 1024, height: 683, author: "flowcomm", source: "https://www.flickr.com/photos/flowcomm/14905696167", title: "Maldives, Indian Ocean" },
  { slug: "singapore-bay", alt: "Marina Bay in Singapore, lit up at night", focal: "50% 50%", width: 1024, height: 683, author: "Allie_Caulfield", source: "https://www.flickr.com/photos/wm_archiv/7486709620/", title: "2012-06-17 06-30 Singapore 036 View from Marina Bay Sands" },
  { slug: "swiss-alps", alt: "Green ridges and distant peaks in the Swiss Alps", focal: "50% 50%", width: 1024, height: 678, author: "Gabriel Garcia Marengo", source: "https://www.flickr.com/photos/gabrielgm/9420107607", title: "Rochers de Naye, Switzerland" },
  { slug: "greece-oia", alt: "White houses of Oia on the cliffs of Santorini", focal: "50% 50%", width: 1024, height: 678, author: "Bruce Harlick", source: "https://www.flickr.com/photos/brucehh/7627194894", title: "Santorini-Village of Oia 2" },
  { slug: "greece-caldera", alt: "A pool terrace above the caldera of Santorini", focal: "50% 60%", width: 1024, height: 768, author: "longplay", source: "https://www.flickr.com/photos/digerati/15306576854", title: "Santorini" },
  { slug: "japan-kyoto", alt: "The Golden Pavilion of Kyoto among autumn maples", focal: "40% 45%", width: 1024, height: 680, author: "Zhao !", source: "https://www.flickr.com/photos/kodomut/8308813681", title: "Japan 2012" },
  { slug: "srilanka-galle", alt: "The lighthouse and ramparts of Galle on the Sri Lankan coast", focal: "50% 50%", width: 1024, height: 683, author: "Richard Moross", source: "https://www.flickr.com/photos/richardmoross/17196959191", title: "Galle" },
  { slug: "nepal-pokhara", alt: "Boats on Phewa Lake at sunset in Pokhara", focal: "50% 60%", width: 1024, height: 686, author: "Allie_Caulfield", source: "https://www.flickr.com/photos/wm_archiv/17385207255", title: "2015-03-30 04-15 Nepal 733 Pokhara, Phewa Lake" },
  { slug: "vietnam-ninhbinh", alt: "A boatman paddles beneath limestone hills in Ninh Binh", focal: "50% 60%", width: 1024, height: 678, author: "Global Water Forum", source: "https://www.flickr.com/photos/globalwaterforum/8537054818", title: "Foot paddled boat, Vietnam" },
  { slug: "turkey-cappadocia", alt: "Hot-air balloons rising over the stone town of Cappadocia", focal: "35% 50%", width: 1024, height: 682, author: "Arian Zwegers", source: "https://www.flickr.com/photos/azwegers/11893715185", title: "Cappadocia balloon trip, Ortahisar Castle" },
  { slug: "kenya-mara", alt: "Eland grazing on the plains of the Masai Mara", focal: "50% 55%", width: 1024, height: 683, author: "Esin Üstün", source: "https://www.flickr.com/photos/pamas/21471398568", title: "Common Eland / Masai Mara / Kenya" },
  { slug: "southafrica-lions", alt: "Two young lions resting in the bush in South Africa", focal: "50% 55%", width: 1024, height: 683, author: "Nina Hale", source: "https://www.flickr.com/photos/94693506@N00/7889931522", title: "Safari at Madikwe, SA" },
  { slug: "iceland-highlands", alt: "Coloured mountains and a lake in the Icelandic highlands", focal: "50% 50%", width: 1024, height: 665, author: "Emmanuel Eragne", source: "https://www.flickr.com/photos/emmanueleragne/16096334699", title: "Landmannalaugar, Iceland" },
  { slug: "italy-venice", alt: "The Grand Canal in Venice at blue hour", focal: "50% 45%", width: 1024, height: 683, author: "Michela Simoncini", source: "https://www.flickr.com/photos/comunicati/16911043689/", title: "Sunset in Venice" },
  { slug: "egypt-giza", alt: "The Sphinx and a pyramid at Giza", focal: "50% 55%", width: 1024, height: 555, author: "Roderick Eime", source: "https://www.flickr.com/photos/rodeime/8121412716", title: "Egypt Giza Sphinx with pyramids in the background" },
  { slug: "trek-sunrise", alt: "Walkers gather at a hilltop lookout at sunrise in the Annapurna foothills", focal: "50% 60%", width: 1024, height: 683, author: "Matt Zimmerman", source: "https://www.flickr.com/photos/16725630@N00/15243948182", title: "Sunrise on Poon Hill, Annapurna Base Camp Trek, Nepal" },
  { slug: "group-himalaya", alt: "A group watches sunrise over the Annapurna range", focal: "50% 50%", width: 1024, height: 683, author: "Matt Zimmerman", source: "https://www.flickr.com/photos/16725630@N00/15057707368", title: "Sunrise on Poon Hill, Annapurna Base Camp Trek, Nepal" },
];
export const stockPhoto = (slug: string): StockPhoto | undefined => STOCK_PHOTOS.find((p) => p.slug === slug);

/**
 * One photo in the library. `slot` says where it shows: "hero" (banner, several rotate), "story" (featured
 * destination), "private" (Private Travel), "closing" (closing band), "place:Kerala / Alleppey" (a destination or
 * world region, several names joined by "/"), or "style:Honeymoon" (a travel style). `src` is "stock:<slug>" for a
 * stand-in or the id of an uploaded photo. `focal` keeps the important part in view when the photo is cropped.
 */
export const SitePhotoSchema = z.object({
  slot: z.string().trim().min(2).max(160).regex(/^(hero|story|private|closing|(place|style):.+)$/i, 'Where it shows: hero, story, private, closing, place:Name or style:Name'),
  src: z.string().trim().regex(/^(stock:[a-z0-9-]{3,60}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i, 'A stand-in (stock:name) or the id of an uploaded photo'),
  alt: z.string().trim().min(3).max(200),
  credit: z.string().trim().max(200).default(''),
  licence: z.string().trim().max(200).default(''),
  focal: z.string().trim().regex(/^\d{1,3}% \d{1,3}%$/, 'Focal point as "x% y%"').default('50% 50%'),
  /** Banner photos: the place named small in the corner, and where it leads (a web address on this site). */
  caption: z.string().trim().max(80).default(''),
  link: z.union([z.literal(''), z.string().trim().max(300).regex(/^\/[^\s]*$/, 'A web address on this site, starting with /')]).default(''),
});
export type SitePhoto = z.infer<typeof SitePhotoSchema>;

const stock = (slot: string, slug: string, caption = '', link = ''): SitePhoto => {
  const p = stockPhoto(slug)!;
  return { slot, src: `stock:${slug}`, alt: p.alt, credit: `Stand-in photo: ${p.author} on Flickr`, licence: `${STOCK_LICENCE} · ${p.source}`, focal: p.focal, caption, link };
};

/** The stand-in library a new site starts with. The owner replaces each line with an owned or licensed photo. */
export const DEFAULT_SITE_PHOTOS: SitePhoto[] = [
  stock('hero', 'kerala-palms', 'Kerala backwaters, India', '/tours?q=Kerala'),
  stock('hero', 'thar-camel', 'Thar Desert, Rajasthan', '/tours?q=Rajasthan'),
  stock('hero', 'maldives-atoll', 'North Malé Atoll, Maldives', '/tours?q=Maldives'),
  stock('hero', 'italy-venice', 'Grand Canal, Venice', '/tours?q=Italy'),
  stock('story', 'kerala-houseboat'),
  stock('private', 'maldives-pool'),
  stock('closing', 'nepal-pokhara'),
  stock('place:Kerala / Alleppey / Alappuzha / Kumarakom / Kochi / Cochin', 'kerala-sunset'),
  stock('place:Munnar / Thekkady / Wayanad', 'munnar-tea'),
  stock('place:Rajasthan / Jaisalmer / Jodhpur / Thar', 'thar-camel'),
  stock('place:Udaipur', 'udaipur-lake'),
  stock('place:Jaipur', 'jaipur-hawa-mahal'),
  stock('place:Ladakh / Leh / Spiti', 'ladakh-pangong'),
  stock('place:Kashmir / Srinagar / Gulmarg / Pahalgam', 'kashmir-dal'),
  stock('place:Himachal / Himachal Pradesh / Shimla / Dharamshala', 'himachal-peaks'),
  stock('place:Manali / Kullu', 'manali-valley'),
  stock('place:Goa', 'goa-beach'),
  stock('place:Varanasi / Banaras / Prayagraj', 'varanasi-ghats'),
  stock('place:Agra / Taj Mahal / Golden Triangle', 'agra-taj'),
  stock('place:Andaman / Havelock / Port Blair', 'andaman-coast'),
  stock('place:Darjeeling / Sikkim / Gangtok', 'darjeeling-hills'),
  stock('place:Bali / Indonesia', 'bali-rice'),
  stock('place:Thailand / Krabi / Phuket', 'thailand-krabi'),
  stock('place:Dubai / Abu Dhabi / UAE / United Arab Emirates', 'dubai-marina'),
  stock('place:Maldives', 'maldives-atoll'),
  stock('place:Singapore', 'singapore-bay'),
  stock('place:Switzerland', 'swiss-alps'),
  stock('place:Greece / Santorini', 'greece-oia'),
  stock('place:Japan / Kyoto / Tokyo', 'japan-kyoto'),
  stock('place:Sri Lanka', 'srilanka-galle'),
  stock('place:Nepal / Pokhara / Kathmandu', 'nepal-pokhara'),
  stock('place:Vietnam', 'vietnam-ninhbinh'),
  stock('place:Turkey / Türkiye / Cappadocia / Istanbul', 'turkey-cappadocia'),
  stock('place:Kenya / Masai Mara / Tanzania', 'kenya-mara'),
  stock('place:South Africa', 'southafrica-lions'),
  stock('place:Iceland', 'iceland-highlands'),
  stock('place:Italy / Venice / Rome', 'italy-venice'),
  stock('place:Egypt / Cairo / Giza', 'egypt-giza'),
  stock('place:India', 'kerala-palms'),
  stock('place:Asia', 'bali-rice'),
  stock('place:Middle East', 'dubai-marina'),
  stock('place:Europe', 'swiss-alps'),
  stock('place:Africa', 'kenya-mara'),
  stock('style:Honeymoon', 'greece-caldera'),
  stock('style:Family holidays', 'bali-family'),
  stock('style:Adventure and treks', 'trek-sunrise'),
  stock('style:Pilgrimage', 'varanasi-aarti'),
  stock('style:Weekend getaways', 'goa-sunset'),
  stock('style:Senior-friendly', 'munnar-tea'),
  stock('style:Group and corporate', 'group-himalaya'),
];

/** Where a library photo comes from: a packaged stand-in or an uploaded photo id. */
export const photoSource = (p: Pick<SitePhoto, 'src'>): { kind: 'stock'; slug: string } | { kind: 'media'; id: string } =>
  p.src.startsWith('stock:') ? { kind: 'stock', slug: p.src.slice(6) } : { kind: 'media', id: p.src.toLowerCase() };
export const isStandIn = (p: Pick<SitePhoto, 'src'>) => p.src.startsWith('stock:');

const norm = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
/** The names a "place:" or "style:" slot answers to. */
export const slotNames = (slot: string): string[] => slot.replace(/^[a-z]+:/i, '').split('/').map(norm).filter(Boolean);
const kindOf = (slot: string) => slot.split(':')[0].toLowerCase();

/** Every photo for a fixed slot (hero, story, private, closing), in library order. */
export const photosFor = (list: SitePhoto[], slot: 'hero' | 'story' | 'private' | 'closing'): SitePhoto[] => list.filter((p) => p.slot.toLowerCase() === slot);

/**
 * The photo for a destination such as "Alleppey, Kerala" or a region such as "Europe": the most specific part of the
 * name wins (the first part, then the next), then any library name found inside the whole destination.
 * Null when the library has none: the page then shows a typographic tile, never a borrowed landscape.
 */
export function photoForPlace(list: SitePhoto[], destination: string): SitePhoto | null {
  const places = list.filter((p) => kindOf(p.slot) === 'place');
  const parts = destination.split(',').map(norm).filter(Boolean);
  for (const part of parts) {
    const hit = places.find((p) => slotNames(p.slot).includes(part));
    if (hit) return hit;
  }
  const whole = ` ${norm(destination).replace(/[^a-z0-9]+/g, ' ')} `;
  return places.find((p) => slotNames(p.slot).some((n) => n.length > 2 && whole.includes(` ${n.replace(/[^a-z0-9]+/g, ' ').trim()} `))) ?? null;
}
export function photoForStyle(list: SitePhoto[], style: string): SitePhoto | null {
  const s = norm(style);
  return list.find((p) => kindOf(p.slot) === 'style' && slotNames(p.slot).includes(s)) ?? null;
}

/**
 * Where places are on the globe (latitude, longitude), for the "world, connected" section. Tours carry no
 * coordinates yet, so a destination is placed by the first part of its name found here; unknown places are left off
 * the globe (and still listed under it).
 */
export const PLACE_POINTS: Record<string, [number, number]> = {
  india: [22, 79], kerala: [10.0, 76.3], alleppey: [9.5, 76.33], alappuzha: [9.5, 76.33], kochi: [9.93, 76.27], cochin: [9.93, 76.27], munnar: [10.09, 77.06], kumarakom: [9.6, 76.43], wayanad: [11.69, 76.13], thekkady: [9.6, 77.16],
  rajasthan: [26.9, 73.9], jaipur: [26.91, 75.79], udaipur: [24.58, 73.71], jaisalmer: [26.91, 70.92], jodhpur: [26.24, 73.02], pushkar: [26.49, 74.55], ranthambore: [26.02, 76.5],
  ladakh: [34.15, 77.58], leh: [34.15, 77.58], spiti: [32.25, 78.03], kashmir: [34.08, 74.8], srinagar: [34.08, 74.8], gulmarg: [34.05, 74.38], pahalgam: [34.02, 75.32],
  himachal: [31.9, 77.1], 'himachal pradesh': [31.9, 77.1], manali: [32.24, 77.19], shimla: [31.1, 77.17], dharamshala: [32.22, 76.32], kullu: [31.96, 77.11],
  goa: [15.4, 74.0], varanasi: [25.32, 83.0], banaras: [25.32, 83.0], prayagraj: [25.44, 81.85], agra: [27.18, 78.0], delhi: [28.61, 77.21], 'new delhi': [28.61, 77.21], mumbai: [19.08, 72.88],
  andaman: [11.7, 92.7], 'andaman and nicobar': [11.7, 92.7], havelock: [12.03, 92.98], 'port blair': [11.62, 92.73], darjeeling: [27.04, 88.26], sikkim: [27.53, 88.51], gangtok: [27.33, 88.61],
  rishikesh: [30.09, 78.27], haridwar: [29.95, 78.16], uttarakhand: [30.07, 79.0], kedarnath: [30.73, 79.07], badrinath: [30.74, 79.49], 'char dham': [30.73, 79.07], hampi: [15.33, 76.46], mysore: [12.3, 76.64], mysuru: [12.3, 76.64], coorg: [12.42, 75.74], karnataka: [15.3, 75.7],
  kanyakumari: [8.08, 77.54], madurai: [9.93, 78.12], 'tamil nadu': [11.1, 78.7], pondicherry: [11.94, 79.81], puducherry: [11.94, 79.81], amritsar: [31.63, 74.87], punjab: [31.15, 75.34], bengaluru: [12.97, 77.59], chennai: [13.08, 80.27], kolkata: [22.57, 88.36], hyderabad: [17.39, 78.49],
  meghalaya: [25.47, 91.37], shillong: [25.57, 91.88], assam: [26.2, 92.94], kaziranga: [26.58, 93.17], tirupati: [13.63, 79.42], puri: [19.81, 85.83], odisha: [20.95, 85.1], gujarat: [22.26, 71.19], 'rann of kutch': [23.73, 69.86], 'madhya pradesh': [22.97, 78.66], khajuraho: [24.85, 79.93], ujjain: [23.18, 75.78],
  bali: [-8.34, 115.09], indonesia: [-2.5, 118], thailand: [15.87, 100.99], phuket: [7.88, 98.39], krabi: [8.09, 98.91], bangkok: [13.76, 100.5], dubai: [25.2, 55.27], 'abu dhabi': [24.45, 54.38], uae: [24, 54], 'united arab emirates': [24, 54],
  maldives: [3.2, 73.22], singapore: [1.35, 103.82], malaysia: [4.2, 101.98], 'kuala lumpur': [3.14, 101.69], switzerland: [46.82, 8.23], france: [46.6, 2.2], paris: [48.86, 2.35], italy: [41.87, 12.57], venice: [45.44, 12.32], rome: [41.9, 12.5],
  greece: [39.07, 21.82], santorini: [36.39, 25.46], japan: [36.2, 138.25], kyoto: [35.01, 135.77], tokyo: [35.68, 139.69], 'sri lanka': [7.87, 80.77], nepal: [28.39, 84.12], kathmandu: [27.72, 85.32], pokhara: [28.21, 83.99], bhutan: [27.51, 90.43], paro: [27.43, 89.41],
  vietnam: [14.06, 108.28], cambodia: [12.57, 104.99], turkey: [38.96, 35.24], türkiye: [38.96, 35.24], istanbul: [41.01, 28.98], cappadocia: [38.64, 34.83], kenya: [-0.02, 37.9], 'masai mara': [-1.49, 35.14], tanzania: [-6.37, 34.89], 'south africa': [-30.56, 22.94],
  mauritius: [-20.35, 57.55], seychelles: [-4.68, 55.49], egypt: [26.82, 30.8], morocco: [31.79, -7.09], iceland: [64.96, -19.02], uk: [55.38, -3.44], 'united kingdom': [55.38, -3.44], london: [51.51, -0.13], scotland: [56.49, -4.2], spain: [40.46, -3.75], portugal: [39.4, -8.22],
  germany: [51.17, 10.45], austria: [47.52, 14.55], netherlands: [52.13, 5.29], norway: [60.47, 8.47], finland: [61.92, 25.75], czechia: [49.82, 15.47], hungary: [47.16, 19.5], croatia: [45.1, 15.2], usa: [37.09, -95.71], 'united states': [37.09, -95.71], canada: [56.13, -106.35],
  australia: [-25.27, 133.78], 'new zealand': [-40.9, 174.89], china: [35.86, 104.2], 'south korea': [35.91, 127.77], korea: [35.91, 127.77], oman: [21.47, 55.98], qatar: [25.35, 51.18], jordan: [30.59, 36.24], georgia: [42.32, 43.36], azerbaijan: [40.14, 47.58],
  kazakhstan: [48.02, 66.92], uzbekistan: [41.38, 64.59], peru: [-9.19, -75.02], mexico: [23.63, -102.55], brazil: [-14.24, -51.93], 'hong kong': [22.32, 114.17], philippines: [12.88, 121.77], laos: [19.86, 102.5], fiji: [-17.71, 178.07],
};
/** The globe point of a destination: the most specific named part found. */
export function pointOf(destination: string): [number, number] | null {
  for (const part of destination.split(',').map(norm).filter(Boolean)) if (PLACE_POINTS[part]) return PLACE_POINTS[part];
  return null;
}
