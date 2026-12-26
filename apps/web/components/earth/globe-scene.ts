/**
 * The Earth on the home page (0.26.0, DEC-36). Famous places stand on a realistic globe as tiny logo pins; one grows into
 * the big logo pin with its photograph inside, shrinks back to its place, and the logo's plane flies on to the next. A
 * visitor can press any pin, turn the globe by hand or with the arrow keys, and pause the tour.
 * Two layers: WebGL draws the Earth (NASA Blue Marble with a sharper map of the region in view), and a 2D canvas above it
 * draws the pins, place names and the flight. All positions come from one rotation, so a pin's tip is exactly on its place.
 * Must never: move by itself for a visitor who asks for less motion, stop the page from scrolling on a phone, keep
 * drawing while off screen, or be the only way to reach anything (the search and every list work without it).
 * Consumers: EarthHero (loaded in the browser only). lib/logo-pin.ts holds the outlines, lib/globe.ts the places.
 */
import {
  DataTexture,
  Matrix4,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Texture,
  Vector3,
  Matrix3,
  WebGLRenderer,
} from 'three';
import { GROUND_NAMES, type Kind } from '../../lib/famous-places';
import { pathThrough, wrapLon, type GlobePlace } from '../../lib/globe';
import { PIN, PLANE_CENTRE, TIP } from '../../lib/logo-pin';

type Vec = [number, number, number];
type Rect = [left: number, top: number, right: number, bottom: number];
/** A place with its state on screen: `open` 0 = tiny pin, 1 = big pin; `show` fades crowded or hidden pins. */
type Spot = GlobePlace & { i: number; v: Vec; open: number; openSpeed: number; show: number; grow: number; side: number; x: number; y: number; z: number };
type Flight = { from: Vec; to: Vec; degrees: number; t: number; seconds: number };
type Trail = { from: Vec; to: Vec; degrees: number; drawn: number; alpha: number };

export type GlobeParts = {
  /** Holds both canvases and fills the area the globe may use. */
  stage: HTMLElement;
  earth: HTMLCanvasElement;
  overlay: HTMLCanvasElement;
  /** The name card and the ring that sit at the big pin's tip. */
  card: HTMLElement;
  ring: HTMLElement;
  /** The search panel: on wide screens the big pin stands just above it. */
  finder: HTMLElement;
  /** Words and controls that pins and names must keep clear of; the first three also hide pins beneath them. */
  keepClear: () => (Element | null)[];
};
export type GlobeEvents = { onReady: () => void; onFail: () => void; onStill: () => void; onOpen: (place: GlobePlace | null) => void; onPlaying: (playing: boolean) => void; onTouched: () => void };
export type GlobeHandle = {
  move: (by: 1 | -1) => void;
  toggle: () => void;
  show: (kind: Kind | '') => void;
  /** Stops the tour for longer than usual, while the visitor fills in the search. */
  rest: () => void;
  dispose: () => void;
  /** For the browser tests: where the small pins are now. */
  pins: () => { key: string; x: number; y: number; open: number; visible: boolean }[];
};

const RAD = Math.PI / 180;
const SOFT = [1, 0.66, 0.45, 0.3]; // sharpness of the Earth while it moves, on ever slower devices
const HOLD = 3.6; // seconds a place stays open during the tour
const RESUME = 12; // seconds after the last touch before the tour goes on
const SOUTH = -56;
const NORTH = 74;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
// Same frame as the sphere: x = cos(lat)cos(lon), y = sin(lat), z = -cos(lat)sin(lon).
const toVec = (lon: number, lat: number): Vec => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.sin(lat * RAD), -Math.cos(lat * RAD) * Math.sin(lon * RAD)];
const toLonLat = (v: Vec): [number, number] => [Math.atan2(-v[2], v[0]) / RAD, Math.asin(clamp(v[1], -1, 1)) / RAD];
const angle = (a: Vec, b: Vec) => Math.acos(clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1)) / RAD;
/** The point at share t of the shortest way over the ground from a to b. */
function along(a: Vec, b: Vec, t: number): Vec {
  const w = angle(a, b) * RAD;
  if (w < 1e-6) return b;
  const s = Math.sin(w);
  const p = Math.sin((1 - t) * w) / s;
  const q = Math.sin(t * w) / s;
  return [a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q];
}

const EARTH_VERTEX = `varying vec2 u;varying vec3 n;uniform mat3 m;void main(){u=uv;n=m*position;gl_Position=projectionMatrix*modelViewMatrix*vec4(n,1.);}`;
// aux: red = height, green = clouds, blue = city lights. "lay" puts a sharper regional map over the world map with soft edges.
const EARTH_FRAGMENT = `varying vec2 u;varying vec3 n;uniform sampler2D day,aux,asia,americas,oceania;uniform vec3 L,on;uniform float drift,q;
vec3 lay(vec3 c,sampler2D t,vec4 r,float k){vec2 v=(vec2(u.x*360.-180.,u.y*180.-90.)-r.xy)/r.zw;vec3 e=texture2D(t,v).rgb;vec2 b=smoothstep(vec2(0.),vec2(.04),v)*smoothstep(vec2(0.),vec2(.04),1.-v);return mix(c,e,b.x*b.y*k);}
void main(){vec3 N=normalize(n);float d=dot(N,L);vec3 a=texture2D(aux,u).rgb;vec3 c=texture2D(day,u).rgb;
c=lay(c,americas,vec4(-170.,-58.,140.,130.),on.y);c=lay(c,oceania,vec4(110.,-50.,70.,62.),on.z);c=lay(c,asia,vec4(-28.,-34.,175.,110.),on.x);
float sea=smoothstep(.02,.1,c.b-c.r);float lit=smoothstep(-.25,.8,d);float hide=1.-.8*q;
float cl=smoothstep(.35,1.,texture2D(aux,u+vec2(drift,0.)).g)*.42*hide;float sh=smoothstep(.35,1.,texture2D(aux,u+vec2(drift+.0016,.0016)).g)*.25*hide;
vec3 k=c*(1.-sh)*(vec3(.02,.03,.06)+vec3(1.12,1.07,1.)*lit);k=k*(1.+k*.18)/(1.+k*.42)*1.13;vec3 h=normalize(L+vec3(0.,0.,1.));float s=max(dot(N,h),0.);
k+=sea*(pow(s,70.)*.16+pow(s,9.)*.07)*vec3(1.,.88,.66)*lit;
k=mix(k,vec3(1.,.985,.95)*(.05+.95*lit),cl);k+=vec3(1.,.74,.4)*pow(a.b,1.5)*1.2*(1.-smoothstep(-.12,.25,d));
float f=pow(1.-max(N.z,0.),3.4);k+=mix(vec3(.30,.46,.74),vec3(1.,.86,.62),smoothstep(.2,.9,d)*.55)*f*(.08+.75*smoothstep(-.45,.6,d));
gl_FragColor=vec4(k,1.);}`;
const HALO_VERTEX = `varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position.xy,-1.,1.);}`;
const HALO_FRAGMENT = `varying vec2 p;uniform vec3 L;void main(){float r=length(p);float side=smoothstep(-.75,.8,dot(p/r,normalize(L.xy)));float g=exp(-max(r-1.,0.)*46.)*.8+exp(-max(r-1.,0.)*9.)*.24;gl_FragColor=vec4(mix(vec3(.36,.52,.80),vec3(1.,.87,.64),pow(side,2.)*.62),g*(.08+.92*side)*smoothstep(1.4,1.2,r));}`;

/** Regional maps: file, uniform slot, and the area (west, east, south, north) that calls for them. */
const REGIONS = [
  { file: 'asia', slot: 'asia', axis: 'x', area: [-28, 147, -34, 76] },
  { file: 'americas', slot: 'americas', axis: 'y', area: [-170, -30, -58, 72] },
  { file: 'oceania', slot: 'oceania', axis: 'z', area: [118, 180, -50, 12] },
] as const;

const SHEET_COLUMNS = 12; // public/earth/thumbs.webp
const SMALL = 34; // size at which small pins are drawn once and kept
const FACE = '"Inter Variable", system-ui, sans-serif';

/** Starts the globe. Throws when the browser cannot draw it; the caller then shows the still picture. */
export function startGlobe(parts: GlobeParts, places: GlobePlace[], calm: boolean, events: GlobeEvents): GlobeHandle {
  let still = calm; // also set later where even the plainest moving picture takes half a second
  const { stage, earth, overlay, card, ring, finder } = parts;
  const context = overlay.getContext('2d');
  if (!context || !places.length) throw new Error('The globe cannot be drawn here.');
  const c2 = context;
  const saver = !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
  const roomy = ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) >= 4;

  const spots: Spot[] = places.map((p, i) => ({ ...p, i, v: toVec(p.lon, p.lat), open: 0, openSpeed: 0, show: 0, grow: 0, side: 1, x: 0, y: 0, z: 0 }));
  const known = [...spots].sort((a, b) => (a.turn || 9999) - (b.turn || 9999)); // better known first, where places crowd
  const tour = known.filter((p) => p.turn);
  const ground = GROUND_NAMES.map(([k, text, lon, lat]) => ({ k, text, v: toVec(lon, lat) }));

  let kind: Kind | '' = '';
  let route = tour.length ? tour : spots;
  const fits = (p: Spot) => !kind || p.kinds.includes(kind);

  let goal = route[0];
  let lon = 60;
  let lat = 18;
  let spinX = 0;
  let spinY = 0;
  let near = 0; // 0 = the whole globe, 1 = close to the open place
  let dragging = false;
  let playing = !still;
  let paused = false;
  let hold = 0;
  let idle = 0;
  let clock = 0;
  let lean = 0;
  let flight: Flight | null = null;
  let trail: Trail | null = null;
  let hover: Spot | null = null;
  let shown: Spot | null = null;
  let ready = false;
  let gone = false;
  if (still) {
    lon = goal.lon;
    lat = goal.lat;
    near = 1;
    goal.open = 1;
  }

  // ---------- Earth ----------
  const renderer = new WebGLRenderer({ canvas: earth, antialias: true, alpha: true, powerPreference: 'high-performance' });
  const scene = new Scene();
  const camera = new OrthographicCamera(0, 1, 0, -1, -4000, 4000);
  const blank = new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  blank.needsUpdate = true;
  const uniforms = {
    day: { value: blank as Texture },
    aux: { value: blank as Texture },
    asia: { value: blank as Texture },
    americas: { value: blank as Texture },
    oceania: { value: blank as Texture },
    on: { value: new Vector3() },
    q: { value: 0 },
    m: { value: new Matrix3() },
    drift: { value: 0 },
    L: { value: new Vector3(-0.3, 0.5, 0.82).normalize() },
  };
  const ball = new Mesh(new SphereGeometry(1, 160, 96), new ShaderMaterial({ uniforms, vertexShader: EARTH_VERTEX, fragmentShader: EARTH_FRAGMENT }));
  const halo = new Mesh(new PlaneGeometry(2.8, 2.8), new ShaderMaterial({ uniforms, transparent: true, depthWrite: false, vertexShader: HALO_VERTEX, fragmentShader: HALO_FRAGMENT }));
  halo.renderOrder = 0;
  ball.renderOrder = 1;
  scene.add(halo, ball);

  // ---------- Layout ----------
  let W = 1;
  let H = 1;
  let phone = false;
  let ratio = 1;
  let level = 0; // how far the moving Earth is simplified on a slow device (see SOFT); at rest it is always sharp
  let soft = 1; // share of full sharpness the Earth is drawn at now
  let resting = ''; // the resting picture already drawn, so a slow device draws it once
  let baseRadius = 1;
  let radius = 1;
  let cx = 0; // centre of the globe
  let cy = 0;
  let tipY = 0; // where the open pin's tip stands
  let pinSize = 1;
  let clear: Rect[] = [];

  function layout() {
    phone = window.innerWidth < 820;
    W = Math.max(1, stage.clientWidth);
    H = Math.max(1, stage.clientHeight);
    ratio = Math.min(window.devicePixelRatio || 1, 2);
    resting = '';
    const box = stage.getBoundingClientRect();
    if (phone) {
      baseRadius = Math.min(W * 0.8, 350);
      cx = W / 2;
      tipY = H * 0.625;
      pinSize = Math.min(W * 0.8, 345);
    } else {
      tipY = finder.getBoundingClientRect().top - box.top - 64;
      cx = W * 0.685;
      pinSize = Math.max(200, Math.min((tipY - 88) * 1.004, W * 0.42));
      baseRadius = Math.max(150, Math.min(W * 0.44, (tipY - 92) / 0.9));
    }
    renderer.setPixelRatio(ratio * soft);
    renderer.setSize(W, H, false);
    camera.right = W;
    camera.bottom = -H;
    camera.updateProjectionMatrix();
    stage.style.setProperty('--pin', `${pinSize}px`);
    for (const e of [card, ring]) {
      e.style.left = `${cx}px`;
      e.style.top = `${tipY}px`;
    }
    overlay.width = W * ratio;
    overlay.height = H * ratio;
    sprites.length = 0;
    clear = parts.keepClear().map((e) => {
      const r = e?.getBoundingClientRect();
      return r ? [r.left - box.left - 14, r.top - box.top - 8, r.right - box.left + 14, r.bottom - box.top + 8] : [0, 0, 0, 0];
    });
  }

  const turn = new Matrix4();
  const spin = new Matrix4();
  let m = uniforms.m.value.elements;
  /** Close up, the place stands nearer the horizon, so the photograph rises into clear sky and the ground opens out around it. */
  function orient() {
    const q = near * near * (3 - 2 * near);
    const up = 0.1 + 0.6 * q;
    radius = baseRadius * (1 + 1.15 * q);
    cy = tipY + radius * up;
    uniforms.q.value = q;
    for (const o of [ball, halo]) {
      o.position.set(cx, -cy, 0);
      o.scale.setScalar(radius);
    }
    spin.makeRotationY(-lon * RAD - Math.PI / 2);
    turn.makeRotationX(lat * RAD - Math.asin(up)).multiply(spin);
    uniforms.m.value.setFromMatrix4(turn);
    m = uniforms.m.value.elements;
  }
  /** Screen position of a point on (or above) the ground; the third number is how far it faces the visitor. */
  const at = (v: Vec, height = 1): Vec => [
    cx + (m[0] * v[0] + m[3] * v[1] + m[6] * v[2]) * height * radius,
    cy - (m[1] * v[0] + m[4] * v[1] + m[7] * v[2]) * height * radius,
    m[2] * v[0] + m[5] * v[1] + m[8] * v[2],
  ];
  /** The two places nearest to a point, with their distance in degrees. */
  function nearest(x: number, y: number): [Spot, number][] {
    const v = toVec(x, y);
    return spots
      .filter(fits)
      .map((p): [Spot, number] => [p, angle(p.v, v)])
      .sort((a, b) => a[1] - b[1])
      .slice(0, 2);
  }

  // ---------- The pin, drawn at any size from the traced logo ----------
  const shape = Object.fromEntries(Object.entries(PIN).map(([k, d]) => [k, new Path2D(d)])) as Record<keyof typeof PIN, Path2D>;
  const gradient = (c: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, stops: [number, string][]) => {
    const g = c.createLinearGradient(x0, y0, x1, y1);
    for (const [t, colour] of stops) g.addColorStop(t, colour);
    return g;
  };
  const sheet = new Image();
  let sheetReady = false;
  const pictures: { image: HTMLImageElement; ready: boolean; alpha: number }[] = [];
  function picture(p: Spot) {
    if (!pictures[p.i]) {
      const entry = { image: new Image(), ready: false, alpha: 0 };
      pictures[p.i] = entry;
      entry.image.decoding = 'async';
      entry.image.src = p.photo;
      entry.image
        .decode()
        .then(() => {
          entry.ready = true;
          wake();
        })
        .catch(() => undefined); // the small picture stays
    }
    return pictures[p.i];
  }
  const shade = document.createElement('canvas');
  shade.width = shade.height = 300;
  const shadeContext = shade.getContext('2d');
  if (shadeContext) {
    shadeContext.filter = 'blur(9px)';
    shadeContext.setTransform(0.24, 0, 0, 0.24, 24, 24);
    shadeContext.fillStyle = '#030916';
    shadeContext.fill(shape.shape);
  }

  /** Draws a pin of `size` pixels with its tip at x, y. Small pins get thicker lines and no swoosh, so they stay clear. */
  function drawPin(c: CanvasRenderingContext2D, p: Spot, x: number, y: number, size: number, tilt: number, plane: number) {
    const k = size / 1050;
    const big = clamp((size - 70) / 150, 0, 1);
    const extra = (2.3 / k) * (1 - big);
    c.save();
    c.translate(x, y);
    c.rotate(tilt);
    c.scale(k, k);
    c.translate(-TIP[0], -TIP[1]);
    if (big > 0.02) {
      c.globalAlpha = 0.5 * big;
      c.drawImage(shade, -84, -64, 1250, 1250);
      c.globalAlpha = 1;
    } else {
      c.lineWidth = 4.6 / k;
      c.strokeStyle = 'rgba(8,18,38,.6)';
      c.stroke(shape.shape);
    }
    c.save();
    c.clip(shape.shape);
    c.fillStyle = '#16325c';
    c.fillRect(0, 0, 1050, 1050);
    // While the pin grows, the photograph slides in from the side where the place lies.
    const closed = 1 - clamp(size / pinSize, 0, 1);
    const slide = big * closed;
    const zoom = 1.04 + 0.1 * closed + 0.7 * slide;
    const middle = 485 + p.side * slide * 0.35 * 890;
    if (sheetReady && p.thumb >= 0) {
      const w = 890 * zoom;
      const h = 1050 * zoom;
      c.drawImage(sheet, (p.thumb % SHEET_COLUMNS) * 96, Math.floor(p.thumb / SHEET_COLUMNS) * 112, 96, 112, middle - w / 2, 525 - h / 2, w, h);
    }
    const pic = size > 46 || p.thumb < 0 ? picture(p) : null;
    if (pic?.ready) {
      const f = Math.max(890 / pic.image.width, 1050 / pic.image.height) * zoom;
      const w = pic.image.width * f;
      const h = pic.image.height * f;
      pic.alpha = Math.min(1, pic.alpha + 0.09);
      c.globalAlpha = size > 46 && p.thumb >= 0 ? pic.alpha : 1;
      c.drawImage(pic.image, middle - w / 2, 525 - h / 2, w, h);
      c.globalAlpha = 1;
    }
    if (big > 0)
      for (const [w, a] of [[44, 0.1], [28, 0.13], [14, 0.16]]) {
        c.lineWidth = w;
        c.strokeStyle = `rgba(2,10,32,${a * big})`;
        c.stroke(shape.shape);
      }
    c.restore();
    c.lineJoin = 'round';
    const ivory = gradient(c, 0, 0, 1050, 1050, [[0, '#fff'], [0.45, '#f1f3f9'], [1, '#c9d0e0']]);
    const gold = gradient(c, 735, 0, 210, 1050, [[0, '#ffe9b4'], [0.3, '#e3ae4b'], [0.55, '#ffdd8f'], [0.8, '#c98a27'], [1, '#f3c566']]);
    if (big > 0.3) {
      c.save();
      c.translate(3, 4);
      c.fillStyle = '#6b7898';
      c.fill(shape.left);
      c.fill(shape.leftLow);
      c.fillStyle = '#7c4f0e';
      c.fill(shape.right);
      c.restore();
    }
    c.lineWidth = extra;
    c.fillStyle = c.strokeStyle = ivory;
    for (const part of [shape.left, shape.leftLow]) {
      c.fill(part);
      if (extra > 1) c.stroke(part);
    }
    c.fillStyle = c.strokeStyle = gold;
    c.fill(shape.right);
    if (extra > 1) c.stroke(shape.right);
    if (big > 0) {
      c.globalAlpha = big;
      c.save();
      c.translate(3, 4);
      c.fillStyle = '#7c4f0e';
      c.fill(shape.swoosh);
      c.restore();
      c.fillStyle = gold;
      c.fill(shape.swoosh);
    }
    if (plane > 0) {
      c.globalAlpha = plane;
      c.fillStyle = ivory;
      c.fill(shape.plane);
    }
    c.restore();
  }

  /** Small pins are drawn once each and reused. */
  const sprites: (HTMLCanvasElement | undefined)[] = [];
  function sprite(p: Spot): HTMLCanvasElement {
    const kept = sprites[p.i];
    if (kept) return kept;
    const s = document.createElement('canvas');
    s.width = s.height = Math.ceil((SMALL + 8) * ratio);
    const c = s.getContext('2d');
    if (c) {
      c.scale(ratio, ratio);
      drawPin(c, p, 4 + (SMALL * TIP[0]) / 1050, 4 + (SMALL * TIP[1]) / 1050, SMALL, 0, 0);
    }
    if (p.thumb >= 0 ? sheetReady : picture(p).ready) sprites[p.i] = s;
    return s;
  }

  /** The dotted way flown so far, with the logo's plane at its head. */
  function drawFlight() {
    const T = trail;
    if (!T || T.alpha <= 0) return;
    const rise = Math.min(0.24, T.degrees / 260);
    const steps = Math.max(8, Math.ceil(T.degrees));
    const point = (t: number) => at(along(T.from, T.to, t), 1 + rise * Math.sin(Math.PI * t));
    const visible = (p: Vec) => p[2] > 0 || Math.hypot(p[0] - cx, p[1] - cy) > radius;
    c2.save();
    c2.lineCap = 'round';
    c2.setLineDash([0.1, 7]);
    c2.lineWidth = 3;
    c2.strokeStyle = '#f3cf86';
    c2.globalAlpha = T.alpha;
    c2.shadowColor = 'rgba(8,18,38,.8)';
    c2.shadowBlur = 3;
    c2.beginPath();
    let pen = false;
    for (let j = 0; j <= steps; j++) {
      const p = point((T.drawn * j) / steps);
      if (!visible(p)) {
        pen = false;
        continue;
      }
      if (pen) c2.lineTo(p[0], p[1]);
      else c2.moveTo(p[0], p[1]);
      pen = true;
    }
    c2.stroke();
    c2.setLineDash([]);
    if (T.drawn < 0.995) {
      const p = point(T.drawn);
      const n = point(Math.min(1, T.drawn + 0.012));
      if (visible(p)) {
        const k = ((phone ? 40 : 52) / 170) * (0.55 + 0.45 * Math.sin(Math.PI * T.drawn));
        c2.translate(p[0], p[1]);
        c2.rotate(Math.atan2(n[1] - p[1], n[0] - p[0]) + Math.PI / 4); // the traced plane points up and to the right
        c2.scale(k, k);
        c2.translate(-PLANE_CENTRE[0], -PLANE_CENTRE[1]);
        c2.fillStyle = '#fffaf0';
        c2.shadowBlur = 8;
        c2.fill(shape.plane);
      }
    }
    c2.restore();
  }

  function drawOverlay(dt: number) {
    c2.setTransform(ratio, 0, 0, ratio, 0, 0);
    c2.clearRect(0, 0, W, H);
    const base = phone ? mix(16, 26, uniforms.q.value) : mix(20, 33, uniforms.q.value);
    const open = spots.filter((p) => p.open > 0.015).sort((a, b) => a.open - b.open);
    for (const p of spots) [p.x, p.y, p.z] = at(p.v);
    // Where places crowd together, the better known one stands for its neighbours until the globe comes nearer.
    const taken: [number, number][] = [];
    for (const p of known) {
      const inView = fits(p) && p.z > 0.1 && p.x > -20 && p.x < W + 20 && p.y > -10 && p.y < H + 40;
      let ok = inView && (phone || !clear.slice(0, 3).some((r) => p.x > r[0] && p.x < r[2] && p.y > r[1] && p.y < r[3] + 12));
      if (ok && p.open < 0.015) ok = !taken.some((u) => Math.abs(u[0] - p.x) < base * 0.62 && Math.abs(u[1] - p.y) < base * 0.62);
      if (ok) taken.push([p.x, p.y]);
      p.show = dt ? clamp(p.show + (ok ? dt : -dt) * 5, 0, 1) : Number(ok);
      p.grow += (Number(hover === p) - p.grow) * Math.min(1, dt * 14);
    }
    drawNames(base, open);
    for (const p of [...spots].sort((a, b) => a.y - b.y)) {
      if (p.open > 0.015 || p.show <= 0 || p.z < 0.08) continue;
      const f = (base * (1 + 0.75 * p.grow)) / SMALL;
      c2.globalAlpha = p.show * smooth(0.08, 0.28, p.z);
      c2.drawImage(sprite(p), p.x - (4 + (SMALL * TIP[0]) / 1050) * f, p.y - (4 + (SMALL * TIP[1]) / 1050) * f, (SMALL + 8) * f, (SMALL + 8) * f);
    }
    c2.globalAlpha = 1;
    drawFlight();
    for (const p of open) if (p.z >= 0.02) drawPin(c2, p, p.x, p.y, base * Math.pow(pinSize / base, p.open), lean * RAD * p.open, smooth(0.86, 1, p.open));
    if (hover && hover.open < 0.3 && hover !== shown) {
      c2.font = `600 15px ${FACE}`;
      const w = c2.measureText(hover.name).width + 22;
      const x = clamp(hover.x - w / 2, 6, W - w - 6);
      const y = hover.y - base * 1.75 - 36;
      c2.fillStyle = '#fdfaf3';
      c2.beginPath();
      c2.roundRect(x, y, w, 29, 9);
      c2.fill();
      c2.fillStyle = '#0e1f3d';
      c2.textBaseline = 'middle';
      c2.fillText(hover.name, x + 11, y + 15);
    }
  }

  /** Names on the ground while the globe is near, never over a pin, the name card or the words of the page. */
  function drawNames(base: number, open: Spot[]) {
    const strength = smooth(0.45, 0.9, near);
    if (!strength) return;
    const used: Rect[] = [...clear];
    for (const p of open)
      if (p.open > 0.3) {
        const z = pinSize * p.open;
        used.push([p.x - z * 0.2, p.y - z * 0.22, p.x + z * 0.2, p.y + 14], [p.x - z * 0.48, p.y - z, p.x + z * 0.5, p.y - z * 0.2]);
      }
    if (shown) used.push(phone ? [cx - 130, tipY, cx + 130, tipY + 150] : [card.offsetLeft - card.offsetWidth - 14, card.offsetTop - card.offsetHeight - 6, card.offsetLeft + 14, card.offsetTop + 60]);
    const small = known.filter((p) => p.show > 0.5 && p.open < 0.015);
    for (const p of small) if (p.z > 0.1) used.push([p.x - base * 0.42, p.y - base, p.x + base * 0.42, p.y]);
    c2.textBaseline = 'middle';
    c2.lineJoin = 'round';
    for (const l of [...small.map((p) => ({ k: 2 as const, text: p.name, v: p.v })), ...ground]) {
      const [x, y, z] = at(l.v);
      if (z < 0.4 || x < 0 || x > W || y < 0 || y > H) continue;
      c2.font = `${l.k === 1 ? 500 : 600} ${[12, 13, 14][l.k]}px ${FACE}`;
      c2.letterSpacing = l.k === 0 ? '2.5px' : '0px';
      const w = c2.measureText(l.text).width;
      const left = l.k === 0 ? x - w / 2 : l.k === 2 ? x + base * 0.5 : x + 9;
      const middle = l.k === 2 ? y - base * 0.5 : y;
      const r: Rect = [left - 3, middle - 9, left + w + 5, middle + 9];
      if (used.some((u) => r[0] < u[2] && r[2] > u[0] && r[1] < u[3] && r[3] > u[1])) continue;
      used.push(r);
      c2.globalAlpha = strength * clamp((z - 0.3) / 0.25, 0, 1);
      c2.strokeStyle = 'rgba(8,18,38,.72)';
      c2.lineWidth = 3.5;
      c2.fillStyle = l.k === 2 ? '#ffe3a6' : '#fffaf0';
      if (l.k === 1) {
        c2.beginPath();
        c2.arc(x, y, 2.4, 0, 7);
        c2.stroke();
        c2.fill();
      }
      c2.strokeText(l.text, left, middle);
      c2.fillText(l.text, left, middle);
    }
    c2.letterSpacing = '0px';
    c2.globalAlpha = 1;
  }

  // ---------- Movement ----------
  const neighbour = (by: number) => {
    const j = route.indexOf(goal);
    return j >= 0 ? route[(j + by + route.length) % route.length] : route[0];
  };
  function setPlaying(on: boolean) {
    if (on === playing) return;
    playing = on;
    events.onPlaying(on);
  }
  function go(to: Spot, asTour: boolean) {
    const from = toVec(lon, lat);
    const d = angle(from, to.v);
    const east = wrapLon(to.lon - lon) >= 0 ? 1 : -1;
    for (const p of spots) p.side = p === to ? east : -east;
    goal = to;
    setPlaying(asTour);
    idle = 0;
    spinX = spinY = 0;
    picture(to);
    wantMaps(to.lon, to.lat);
    if (still) {
      lon = to.lon;
      lat = to.lat;
      for (const p of spots) p.open = Number(p === to);
      wake();
      return;
    }
    flight = { from, to: to.v, degrees: d, t: 0, seconds: d < 0.05 ? 0.05 : clamp(1.25 + d / 34, 1.4, asTour ? 4.6 : 3.4) };
    trail = d > 1.5 ? { from, to: to.v, degrees: d, drawn: 0, alpha: 1 } : null;
    hold = HOLD;
    const next = neighbour(1);
    picture(next);
    wantMaps(next.lon, next.lat); // its sharp map is there before the globe arrives
    wake();
  }

  function step(dt: number) {
    clock += dt;
    uniforms.drift.value = still ? 0 : clock * 0.00035;
    const want = new Map<Spot, number>();
    let zoom = 1;
    if (dragging) {
      // By hand: slow turning opens the nearest place, fast turning shows the whole globe with its small pins.
      const speed = Math.hypot(spinX, spinY);
      const [first, second] = nearest(lon, lat);
      const share = second ? first[1] / (first[1] + second[1] + 1e-6) : 0;
      const wish = (1 - smooth(0.2, 0.47, share)) * (1 - smooth(9, 16, first[1])) * (1 - smooth(14, 40, speed));
      want.set(first[0], wish);
      if (first[0].open < 0.02 && spinX) first[0].side = Math.sign(spinX);
      zoom = 1 - smooth(8, 45, speed);
      if (wish > 0.1) {
        goal = first[0];
        picture(goal);
      }
      spinX *= Math.exp(-dt * 5);
      spinY *= Math.exp(-dt * 5);
    } else if (flight) {
      const F = flight;
      F.t += dt;
      const u = Math.min(1, F.t / F.seconds);
      const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      [lon, lat] = toLonLat(along(F.from, F.to, e));
      zoom = 1 - Math.sin(Math.PI * Math.min(1, u * 1.1)) * (0.45 + 0.55 * smooth(3, 40, F.degrees));
      if (trail) trail.drawn = clamp(e * 1.04, 0, 1);
      if (u > (F.degrees < 6 ? 0.45 : 0.74)) want.set(goal, 1);
      if (u >= 1) {
        flight = null;
        lon = goal.lon;
        lat = goal.lat;
      }
    } else if (spinX || spinY) {
      // After a push: a damped spring brings the chosen place exactly under the tip's spot.
      const n = Math.max(1, Math.ceil(dt / 0.008));
      const h = dt / n;
      for (let i = 0; i < n; i++) {
        spinX += (wrapLon(goal.lon - lon) * 16 - spinX * 8) * h;
        spinY += ((goal.lat - lat) * 16 - spinY * 8) * h;
        lon += spinX * h;
        lat += spinY * h;
      }
      const far = angle(goal.v, toVec(lon, lat));
      if (far < 7) want.set(goal, 1);
      zoom = 1 - smooth(4, 30, far);
      if (far < 0.004 && Math.hypot(spinX, spinY) < 0.05) {
        spinX = spinY = 0;
        lon = goal.lon;
        lat = goal.lat;
      }
    } else if (playing) {
      hold -= dt;
      if (hold > 0.55) want.set(goal, 1);
      if (hold <= 0) go(neighbour(1), true);
    } else {
      want.set(goal, 1);
      idle += dt;
      if (idle > RESUME && !still && !paused) {
        setPlaying(true);
        hold = 0.55;
      }
    }
    if (trail && !flight) {
      trail.alpha -= dt * 1.1;
      if (trail.alpha <= 0) trail = null;
    }
    if (!still)
      for (const p of spots) {
        const target = want.get(p) ?? 0;
        if (!target && p.open < 0.004) {
          p.open = p.openSpeed = 0;
          continue;
        }
        const n = Math.max(1, Math.ceil(dt / 0.01));
        const h = dt / n;
        const up = target > p.open;
        for (let i = 0; i < n; i++) {
          p.openSpeed += ((target - p.open) * (up ? 62 : 90) - p.openSpeed * (up ? 12.2 : 19)) * h;
          p.open = Math.max(0, p.open + p.openSpeed * h);
        }
      }
    near = still ? 1 : near + (zoom - near) * (1 - Math.exp(-dt * (zoom > near ? 2.1 : 3)));
    const moving = dragging || !!flight || !!spinX || !!spinY || Math.abs(zoom - near) > 0.012;
    if (level && !moving) near = zoom;
    lon = wrapLon(lon);
    lat = clamp(lat, SOUTH, NORTH);
    lean += (clamp((flight && !dragging ? 0 : spinX) / 60, -1, 1) * (still ? 0 : 5) - lean) * Math.min(1, dt * 7);
    orient();
    const now = goal.open > 0.8 && (!dragging || goal.open > 0.9) ? goal : null;
    if (now !== shown) {
      shown = now;
      events.onOpen(now ? places[now.i] : null);
    }
    drawOverlay(dt);
    drawEarth(moving);
  }

  /** On a slow device the Earth is drawn plainer while it moves and sharp when it arrives, then left as it is. */
  function drawEarth(moving: boolean) {
    const on = uniforms.on.value;
    const view = moving || !level ? '' : [lon, lat, near, on.x, on.y, on.z].join();
    if (view && view === resting) return;
    resting = view;
    const share = moving ? SOFT[level] : 1;
    if (share !== soft) {
      soft = share;
      renderer.setPixelRatio(ratio * soft);
    }
    renderer.render(scene, camera);
  }

  // ---------- Hands: the ground follows one to one. On a phone an up or down swipe still scrolls the page (touch-action: pan-y). ----------
  const listeners = new AbortController();
  const signal = listeners.signal;
  let last: { x: number; y: number; at: number } | null = null;
  let moved = 0;
  let pressed: Spot | null = null;
  const inStage = (e: PointerEvent): [number, number] => {
    const b = stage.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  };
  const onGlobe = (e: PointerEvent) => {
    const [x, y] = inStage(e);
    return Math.hypot(x - cx, y - cy) < radius * 1.03;
  };
  function pinAt(e: PointerEvent): Spot | null {
    const [x, y] = inStage(e);
    const middle = (phone ? 21 : 33) * 0.42;
    let best: Spot | null = null;
    let reach = phone ? 30 : 24;
    for (const p of spots) {
      if (p.show < 0.5 || p.z < 0.12 || p.open > 0.3) continue;
      const d = Math.hypot(p.x - x, p.y - middle - y);
      if (d < reach) {
        reach = d;
        best = p;
      }
    }
    return best;
  }
  const setHover = (p: Spot | null) => {
    if (p === hover) return;
    hover = p;
    wake();
  };
  earth.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button) return;
      const hit = pinAt(e);
      if (!hit && !onGlobe(e)) return;
      earth.setPointerCapture(e.pointerId);
      pressed = hit;
      moved = 0;
      last = { x: e.clientX, y: e.clientY, at: performance.now() };
    },
    { signal },
  );
  earth.addEventListener(
    'pointermove',
    (e) => {
      if (!last) {
        const hit = e.pointerType === 'touch' ? null : pinAt(e);
        setHover(hit);
        earth.style.cursor = hit ? 'pointer' : onGlobe(e) ? 'grab' : '';
        return;
      }
      const now = performance.now();
      const dx = e.clientX - last.x;
      const dy = e.clientY - last.y;
      const dt = Math.max(4, now - last.at) / 1000;
      moved += Math.abs(dx) + Math.abs(dy);
      if (!dragging) {
        if (moved < 6) return;
        dragging = true;
        setPlaying(false);
        flight = trail = null;
        hover = null;
        spinX = spinY = 0;
        earth.style.cursor = 'grabbing';
        events.onTouched();
        wake();
      }
      const turnX = -dx / (radius * Math.max(0.35, Math.cos(lat * RAD)) * RAD);
      const turnY = dy / (radius * RAD);
      const share = Math.min(1, dt * 14);
      lon = wrapLon(lon + turnX);
      lat = clamp(lat + turnY, SOUTH, NORTH);
      spinX += (turnX / dt - spinX) * share;
      spinY += (turnY / dt - spinY) * share;
      last = { x: e.clientX, y: e.clientY, at: now };
      if (still) {
        goal = nearest(lon, lat)[0][0];
        for (const p of spots) p.open = Number(p === goal);
      }
    },
    { signal },
  );
  const release = (e: PointerEvent) => {
    if (!last) return;
    const late = performance.now() - last.at > 90;
    last = null;
    if (!dragging) {
      if (e.type === 'pointerup' && pressed) {
        events.onTouched();
        go(pressed, false);
      }
      return;
    }
    dragging = false;
    idle = 0;
    earth.style.cursor = '';
    if (late) spinX = spinY = 0;
    spinX = clamp(spinX, -160, 160) || 0.01;
    spinY = clamp(spinY, -90, 90);
    const target = nearest(wrapLon(lon + spinX * 0.22), clamp(lat + spinY * 0.22, SOUTH, NORTH))[0][0];
    if (still) {
      go(target, false);
      return;
    }
    goal = target;
    picture(goal);
    wantMaps(goal.lon, goal.lat);
    wake();
  };
  earth.addEventListener('pointerup', release, { signal });
  earth.addEventListener('pointercancel', release, { signal });
  earth.addEventListener('pointerleave', () => !last && setHover(null), { signal });
  earth.addEventListener(
    'keydown',
    (e) => {
      const way = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      if (!way) return;
      e.preventDefault();
      let best: Spot | null = null;
      let score = Infinity;
      for (const p of spots) {
        if (!fits(p)) continue;
        const x = wrapLon(p.lon - goal.lon);
        const y = p.lat - goal.lat;
        const ahead = x * way[0] + y * way[1];
        const aside = Math.abs(x * way[1]) + Math.abs(y * way[0]);
        if (ahead > 0.4 && ahead + aside * 1.6 < score) {
          score = ahead + aside * 1.6;
          best = p;
        }
      }
      if (best) {
        events.onTouched();
        go(best, false);
      }
    },
    { signal },
  );

  // ---------- Drawing only while the globe is on screen ----------
  let onScreen = true;
  let running = false;
  let before = 0;
  const lately: number[] = [];
  /** The globe always keeps moving, as approved; a device that cannot keep up gets a plainer Earth while it turns. */
  function keepUp(ms: number) {
    if (still || ms > 2000 || resting) return; // a pause, or a frame that drew no Earth
    lately.push(ms);
    if (lately.length < 9) return;
    const usual = lately.sort((a, b) => a - b)[4]; // the middle one, so loading a map does not count as slow
    lately.length = 0;
    if (usual > 45 && level < SOFT.length - 1) level++;
    else if (usual > 500) {
      still = true;
      flight = trail = null;
      spinX = spinY = 0;
      setPlaying(false);
      events.onStill();
      go(goal, false);
    }
  }
  function frame(now: number) {
    if (gone || !onScreen || document.hidden) {
      running = false;
      return;
    }
    const ms = now - before;
    before = now;
    step(Math.min(0.12, ms / 1000));
    keepUp(ms);
    // Standing still needs no further frames once the photograph has faded in.
    if (still && !dragging && !hover && (pictures[goal.i]?.alpha ?? 0) >= 1) {
      running = false;
      return;
    }
    requestAnimationFrame(frame);
  }
  function wake() {
    if (running || !ready || gone) return;
    running = true;
    before = performance.now();
    requestAnimationFrame(frame);
  }
  const watcher = new IntersectionObserver(([e]) => {
    onScreen = e.isIntersecting;
    if (onScreen) wake();
  });
  watcher.observe(stage);
  document.addEventListener('visibilitychange', wake, { signal });
  const refit = () => {
    if (gone) return;
    layout();
    if (ready) step(0);
  };
  const sizes = new ResizeObserver(refit);
  sizes.observe(stage);
  sizes.observe(finder);
  document.fonts.ready.then(refit).catch(() => undefined);

  // ---------- Maps: the world first, then the sharper map of the region in view ----------
  const textures: Texture[] = [];
  async function load(file: string): Promise<Texture> {
    const image = new Image();
    image.src = `/earth/${file}.webp`;
    await image.decode();
    const limit = renderer.capabilities.maxTextureSize;
    let source: HTMLImageElement | HTMLCanvasElement = image;
    if (image.width > limit) {
      source = document.createElement('canvas');
      source.width = limit;
      source.height = Math.round((limit * image.height) / image.width);
      source.getContext('2d')?.drawImage(image, 0, 0, source.width, source.height);
    }
    const t = new Texture(source);
    if (image.width === 2 * image.height) t.wrapS = RepeatWrapping;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    t.needsUpdate = true;
    textures.push(t);
    return t;
  }
  const asked = new Set<string>();
  function wantMaps(x: number, y: number) {
    if (saver || !ready) return;
    for (const r of REGIONS) {
      const [west, east, south, north] = r.area;
      if (asked.has(r.file) || x < west || x > east || y < south || y > north) continue;
      asked.add(r.file);
      const file = r.file === 'asia' ? (!phone && roomy && renderer.capabilities.maxTextureSize >= 8192 ? 'asia-8k' : 'asia-4k') : r.file;
      load(file)
        .then((t) => {
          if (gone) return;
          uniforms[r.slot].value = t;
          const start = performance.now();
          const fade = () => {
            uniforms.on.value[r.axis] = still ? 1 : Math.min(1, (performance.now() - start) / 700);
            if (gone) return;
            if (uniforms.on.value[r.axis] < 1) requestAnimationFrame(fade);
            else if (still) step(0);
          };
          fade();
        })
        .catch(() => undefined); // the world map stays
    }
  }

  layout();
  sheet.src = '/earth/thumbs.webp';
  const first = picture(goal);
  const world = Promise.all([load('world'), load('clouds')]);
  const small = sheet
    .decode()
    .then(() => {
      sheetReady = true;
    })
    .catch(() => undefined);
  Promise.all([world, small, first.image.decode().catch(() => undefined)])
    .then(([[day, aux]]) => {
      if (gone) return;
      uniforms.day.value = day;
      uniforms.aux.value = aux;
      ready = true;
      layout();
      step(0);
      events.onReady();
      events.onPlaying(playing);
      if (still) {
        wantMaps(goal.lon, goal.lat);
        wake();
      } else go(goal, true);
    })
    .catch(() => !gone && events.onFail()); // no map: the still picture instead

  return {
    move(by) {
      events.onTouched();
      go(neighbour(by), false);
    },
    toggle() {
      if (still) return;
      paused = playing;
      setPlaying(!playing);
      if (playing) hold = 0.55;
      else idle = 0;
      wake();
    },
    /** Only places of the chosen kind stay; they are toured in a short path from where the globe is now. */
    show(next) {
      kind = next;
      hover = null;
      events.onTouched();
      const all = spots.filter(fits);
      route = !kind ? (tour.length ? tour : spots) : pathThrough(all, { lon, lat });
      if (!route.length) return;
      if (fits(goal) && !flight) {
        setPlaying(!still);
        hold = 3;
        wake();
      } else go(fits(goal) ? goal : route[0], !still);
    },
    rest() {
      setPlaying(false);
      idle = -20;
    },
    pins: () => {
      const b = stage.getBoundingClientRect();
      return spots.map((p) => ({ key: p.key, x: p.x + b.left, y: p.y - (phone ? 8 : 12) + b.top, open: p.open, visible: p.show > 0.9 && p.z > 0.15 }));
    },
    dispose() {
      gone = true;
      listeners.abort();
      watcher.disconnect();
      sizes.disconnect();
      for (const t of [...textures, blank]) t.dispose();
      for (const o of [ball, halo]) {
        o.geometry.dispose();
        o.material.dispose();
      }
      renderer.dispose();
    },
  };
}
