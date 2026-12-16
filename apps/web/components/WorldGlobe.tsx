'use client';
/**
 * The world, connected (0.19.0, DEC-29): the home page banner is a living globe. The continents are drawn in points of
 * light; every place with a journey on sale is a round window holding that place's photograph, standing at its real
 * position and joined to India by an arc. The globe turns from place to place on its own (a guided tour, with pause,
 * previous and next buttons), can be turned by dragging, and opens a place on a click or tap. A card beside the
 * chosen window names the place, its coordinates, how many journeys go there and the lowest price.
 * Light by design: one canvas, no library, continents from a 45 KB file of points; paused off screen and in background
 * tabs; reduced motion or the "still" effect speed turns the tour off (dragging and the buttons still work).
 * Must never: show a place without a journey on sale, invent a price or count, trap focus, or be the only way to reach
 * a destination (the same places are links in the banner and lower on the page).
 * Consumers: app/page.tsx (banner, when the Website setting hero_style is "globe").
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

export type GlobePlace = { name: string; lat: number; lon: number; href: string; img: string | null; imgFallback: string | null; count: number; from: string | null; coords: string };
type V3 = [number, number, number];

const HOME: [number, number] = [20.6, 78.9];
const rad = (d: number) => (d * Math.PI) / 180;
const toV = (lat: number, lon: number): V3 => [Math.cos(rad(lat)) * Math.sin(rad(lon)), Math.sin(rad(lat)), Math.cos(rad(lat)) * Math.cos(rad(lon))];
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
function slerp(a: V3, b: V3, t: number): V3 {
  const d = Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  const w = Math.acos(d);
  if (w < 1e-4) return a;
  const s = Math.sin(w);
  const ka = Math.sin((1 - t) * w) / s;
  const kb = Math.sin(t * w) / s;
  return [a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb];
}

export function WorldGlobe({ places, speed = 'calm', arcs = true, label }: { places: GlobePlace[]; speed?: 'still' | 'calm' | 'lively'; arcs?: boolean; label: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [focus, setFocus] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [calm, setCalm] = useState(false);
  const api = useRef<{ go: (i: number, user: boolean) => void; setPlaying: (p: boolean) => void } | null>(null);
  const count = places.length;

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches || speed === 'still';
    setCalm(reduced);
    const rate = speed === 'lively' ? 1.6 : 1;
    const home = toV(...HOME);
    const pts = places.map((p) => ({ ...p, v: toV(p.lat, p.lon), image: null as HTMLImageElement | null, size: 0 }));
    for (const p of pts) {
      if (!p.img) continue;
      const im = new Image();
      im.decoding = 'async';
      im.onload = () => {
        p.image = im;
        kick();
      };
      im.onerror = () => {
        if (p.imgFallback && im.src.indexOf(p.imgFallback) < 0) im.src = p.imgFallback;
      };
      im.src = p.img;
    }
    let land: V3[] = [];
    fetch('/globe/land-dots.json')
      .then((r) => (r.ok ? r.json() : []))
      .then((flat: number[]) => {
        const out: V3[] = [];
        for (let i = 0; i + 1 < flat.length; i += 2) out.push(toV(flat[i] / 10, flat[i + 1] / 10));
        land = out;
        kick();
      })
      .catch(() => undefined);

    // View: yaw turns the globe, pitch tilts it. The chosen place eases to the front, a little left of centre.
    const start = pts[0] ?? { lat: HOME[0], lon: HOME[1] };
    let yaw = -rad(start.lon) + 0.35;
    let pitch = rad(start.lat) * 0.8;
    let tYaw = yaw;
    let tPitch = pitch;
    let vYaw = 0;
    let vPitch = 0;
    let focused = 0;
    let isPlaying = true;
    let userUntil = 0;
    let nextAt = performance.now() + 5200;
    let w = 0;
    let h = 0;
    let R = 0;
    let cx = 0;
    let cy = 0;
    let visible = true;
    let raf = 0;
    let running = false;
    let last = performance.now();
    let drag: { x: number; y: number; moved: number; id: number } | null = null;
    let hover = -1;
    let growing = false;
    let drawn = 0;
    const slow = window.innerWidth < 760 || (navigator.hardwareConcurrency || 8) <= 4;

    const project = (v: V3, lift = 1) => {
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      const x1 = v[0] * c + v[2] * s;
      const z1 = -v[0] * s + v[2] * c;
      const ct = Math.cos(pitch);
      const st = Math.sin(pitch);
      const y2 = v[1] * ct - z1 * st;
      const z2 = v[1] * st + z1 * ct;
      return { x: cx + x1 * R * lift, y: cy - y2 * R * lift, z: z2 };
    };
    const aim = (i: number) => {
      const p = pts[i];
      if (!p) return;
      tYaw = yaw + wrap(-rad(p.lon) + 0.35 - yaw);
      tPitch = Math.max(-0.9, Math.min(0.9, rad(p.lat) * 0.8));
    };
    const go = (i: number, user: boolean) => {
      if (!pts.length) return;
      focused = ((i % pts.length) + pts.length) % pts.length;
      setFocus(focused);
      aim(focused);
      if (user) userUntil = performance.now() + 9000;
      nextAt = performance.now() + 5200;
      kick();
    };
    api.current = {
      go,
      setPlaying: (p) => {
        isPlaying = p;
        nextAt = performance.now() + 5200;
        kick();
      },
    };

    function size() {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = canvas!.clientWidth;
      h = canvas!.clientHeight;
      canvas!.width = Math.round(w * dpr);
      canvas!.height = Math.round(h * dpr);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      R = Math.min(w, h) * 0.4;
      cx = w / 2;
      cy = h / 2;
    }

    function draw(t: number) {
      const g = ctx!;
      g.clearRect(0, 0, w, h);
      // Atmosphere and the night side of the sphere.
      const air = g.createRadialGradient(cx, cy, R * 0.92, cx, cy, R * 1.28);
      air.addColorStop(0, 'rgba(120,170,255,0.30)');
      air.addColorStop(0.35, 'rgba(90,130,230,0.10)');
      air.addColorStop(1, 'rgba(90,130,230,0)');
      g.fillStyle = air;
      g.fillRect(0, 0, w, h);
      const body = g.createRadialGradient(cx - R * 0.4, cy - R * 0.45, R * 0.05, cx, cy, R);
      body.addColorStop(0, '#26406f');
      body.addColorStop(0.55, '#0f1b36');
      body.addColorStop(1, '#060a16');
      g.fillStyle = body;
      g.beginPath();
      g.arc(cx, cy, R, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(160,200,255,0.35)';
      g.lineWidth = 1;
      g.stroke();
      // Continents in points of light, brighter towards the viewer.
      // Drawn in six brightness bands, one fill each, so 5,000 points cost little on phones.
      const bands: Path2D[] = Array.from({ length: 6 }, () => new Path2D());
      for (const v of land) {
        const p = project(v);
        if (p.z <= 0.02) continue;
        const b = Math.min(5, Math.floor(p.z * 6));
        const s = 1.1 + p.z * 0.9;
        bands[b].rect(p.x - s / 2, p.y - s / 2, s, s);
      }
      bands.forEach((path, b) => {
        g.fillStyle = `rgba(236,226,204,${(0.18 + ((b + 0.5) / 6) * 0.62).toFixed(2)})`;
        g.fill(path);
      });
      // Arcs from India with a travelling light.
      if (arcs) {
        pts.forEach((pt, i) => {
          g.beginPath();
          let on = false;
          for (let k = 0; k <= 48; k++) {
            const v = slerp(home, pt.v, k / 48);
            const lift = 1 + Math.sin((k / 48) * Math.PI) * 0.22;
            const p = project(v, lift);
            if (p.z < -0.12) {
              on = false;
              continue;
            }
            if (!on) g.moveTo(p.x, p.y);
            else g.lineTo(p.x, p.y);
            on = true;
          }
          g.strokeStyle = i === focused ? 'rgba(244,206,130,0.9)' : 'rgba(226,182,92,0.38)';
          g.lineWidth = i === focused ? 1.6 : 1;
          g.stroke();
          if (!reduced && isPlaying) {
            const f = ((t / 3600) * rate + i * 0.21) % 1;
            const v = slerp(home, pt.v, f);
            const p = project(v, 1 + Math.sin(f * Math.PI) * 0.22);
            if (p.z > 0) {
              g.fillStyle = 'rgba(255,238,200,0.95)';
              g.beginPath();
              g.arc(p.x, p.y, 2, 0, Math.PI * 2);
              g.fill();
            }
          }
        });
      }
      // India: home, with a soft ring.
      const hp = project(home);
      if (hp.z > 0) {
        g.strokeStyle = 'rgba(255,255,255,0.5)';
        g.beginPath();
        g.arc(hp.x, hp.y, 7 + (reduced ? 0 : Math.sin(t / 600) * 1.5), 0, Math.PI * 2);
        g.stroke();
        g.fillStyle = '#fff';
        g.beginPath();
        g.arc(hp.x, hp.y, 3.2, 0, Math.PI * 2);
        g.fill();
      }
      // Photo windows, farthest first; the chosen one is larger and ringed in gold.
      growing = false;
      const order = pts.map((p, i) => ({ p, i, s: project(p.v, 1.07) })).filter((o) => o.s.z > 0.08).sort((a, b) => a.s.z - b.s.z);
      for (const { p, i, s } of order) {
        const want = i === focused ? R * 0.16 : R * (0.034 + 0.04 * s.z) * (i === hover ? 1.3 : 1);
        if (Math.abs(want - p.size) > 0.5) growing = true;
        p.size += (want - p.size) * (reduced ? 1 : 0.14);
        const r = p.size;
        const surf = project(p.v);
        g.strokeStyle = 'rgba(244,206,130,0.55)';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(surf.x, surf.y);
        g.lineTo(s.x, s.y);
        g.stroke();
        // A soft dark halo lifts the window off the globe (cheaper than a canvas shadow on phones).
        g.fillStyle = 'rgba(0,0,0,0.35)';
        g.beginPath();
        g.arc(s.x, s.y + 2, r + 4, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#1a2238';
        g.beginPath();
        g.arc(s.x, s.y, r, 0, Math.PI * 2);
        g.fill();
        if (p.image) {
          g.save();
          g.beginPath();
          g.arc(s.x, s.y, r, 0, Math.PI * 2);
          g.clip();
          const iw = p.image.naturalWidth;
          const ih = p.image.naturalHeight;
          const side = Math.min(iw, ih);
          g.globalAlpha = 0.35 + 0.65 * Math.min(1, s.z * 1.4);
          g.drawImage(p.image, (iw - side) / 2, (ih - side) / 2, side, side, s.x - r, s.y - r, r * 2, r * 2);
          g.restore();
        } else {
          g.fillStyle = '#f4ce82';
          g.beginPath();
          g.arc(s.x, s.y, Math.max(3, r * 0.25), 0, Math.PI * 2);
          g.fill();
        }
        g.strokeStyle = i === focused ? '#f4ce82' : 'rgba(255,255,255,0.75)';
        g.lineWidth = i === focused ? 2.5 : 1.2;
        g.beginPath();
        g.arc(s.x, s.y, r, 0, Math.PI * 2);
        g.stroke();
      }
      // The card follows the chosen window; it hides while that place is behind the globe.
      const card = cardRef.current;
      if (card) {
        const fp = pts[focused];
        if (fp) {
          const s = project(fp.v, 1.07);
          const r = fp.size;
          const cw = card.offsetWidth;
          // Keep the card inside the part of the globe box the visitor can see (the box may run past the screen edge).
          const box = canvas!.getBoundingClientRect();
          const maxX = Math.min(w, window.innerWidth - box.left) - 8;
          const minX = Math.max(0, -box.left) + 8;
          const right = s.x + r + 14 + cw < maxX;
          const x = right ? s.x + r + 14 : Math.max(minX, s.x - r - 14 - cw);
          const y = Math.min(h - card.offsetHeight - 8, Math.max(8, s.y - card.offsetHeight / 2));
          card.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
          // Hidden means hidden: no clicks and no keyboard focus while the place is behind the globe.
          const show = s.z > 0.25;
          card.style.opacity = show ? '1' : '0';
          card.style.visibility = show ? 'visible' : 'hidden';
        } else {
          card.style.opacity = '0';
          card.style.visibility = 'hidden';
        }
      }
    }

    function frame(now: number) {
      const dt = Math.min(64, now - last);
      last = now;
      if (!drag) {
        if (Math.abs(vYaw) > 1e-4 || Math.abs(vPitch) > 1e-4) {
          yaw += vYaw * dt;
          pitch = Math.max(-0.9, Math.min(0.9, pitch + vPitch * dt));
          vYaw *= 0.94;
          vPitch *= 0.94;
          tYaw = yaw;
          tPitch = pitch;
        } else {
          yaw += (tYaw - yaw) * Math.min(1, dt * 0.004);
          pitch += (tPitch - pitch) * Math.min(1, dt * 0.004);
        }
      }
      if (!reduced && isPlaying && pts.length > 1 && now > nextAt && now > userUntil && !drag) go(focused + 1, false);
      // About 30 frames a second on phones and small processors; full rate elsewhere.
      if (!slow || drag || now - drawn >= 32) {
        draw(now);
        drawn = now;
      }
      const settling = Math.abs(tYaw - yaw) > 1e-3 || Math.abs(tPitch - pitch) > 1e-3 || Math.abs(vYaw) > 1e-4 || !!drag || growing;
      const animating = !reduced && isPlaying;
      if (visible && !document.hidden && (animating || settling)) raf = requestAnimationFrame(frame);
      else running = false;
    }
    function kick() {
      if (running || !visible) {
        if (!running) draw(performance.now());
        return;
      }
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }

    const at = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const hit = (x: number, y: number) => {
      let best = -1;
      let bestZ = -1;
      pts.forEach((p, i) => {
        const s = project(p.v, 1.07);
        if (s.z <= 0.08) return;
        if (Math.hypot(s.x - x, s.y - y) <= Math.max(p.size, 14) && s.z > bestZ) {
          best = i;
          bestZ = s.z;
        }
      });
      return best;
    };
    const onDown = (e: PointerEvent) => {
      const p = at(e);
      drag = { x: p.x, y: p.y, moved: 0, id: e.pointerId };
      vYaw = 0;
      vPitch = 0;
      kick();
    };
    const onMove = (e: PointerEvent) => {
      const p = at(e);
      if (drag && e.pointerId === drag.id) {
        const dx = p.x - drag.x;
        const dy = p.y - drag.y;
        drag.moved += Math.abs(dx) + Math.abs(dy);
        if (drag.moved > 6 && !canvas.hasPointerCapture(e.pointerId)) canvas.setPointerCapture(e.pointerId);
        const k = 1 / Math.max(R, 1);
        yaw += dx * k;
        pitch = Math.max(-0.9, Math.min(0.9, pitch + dy * k));
        vYaw = (dx * k) / 16;
        vPitch = (dy * k) / 16;
        tYaw = yaw;
        tPitch = pitch;
        drag.x = p.x;
        drag.y = p.y;
        userUntil = performance.now() + 9000;
        return;
      }
      const i = hit(p.x, p.y);
      canvas.style.cursor = i >= 0 ? 'pointer' : 'grab';
      if (i !== hover) {
        hover = i;
        kick();
      }
    };
    const onUp = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const moved = drag.moved;
      drag = null;
      if (moved < 6) {
        const p = at(e);
        const i = hit(p.x, p.y);
        if (i >= 0) {
          if (i === focused) router.push(pts[i].href);
          else go(i, true);
        }
      }
      kick();
    };
    size();
    draw(performance.now());
    const io = new IntersectionObserver(([en]) => {
      visible = en.isIntersecting;
      if (visible) kick();
    });
    io.observe(canvas);
    const onResize = () => {
      size();
      draw(performance.now());
    };
    const onVis = () => {
      if (!document.hidden) kick();
    };
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVis);
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    kick();
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      api.current = null;
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVis);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
    };
  }, [places, speed, arcs, router]);

  const toggle = useCallback(() => {
    setPlaying((p) => {
      api.current?.setPlaying(!p);
      return !p;
    });
  }, []);
  const step = (d: number) => api.current?.go(focus + d, true);
  const f = places[focus];

  return (
    <div className="world-globe-box">
      <canvas ref={canvasRef} className="world-globe-canvas" role="img" aria-label={label} />
      {f && (
        <div ref={cardRef} className="globe-card" style={{ opacity: 0, visibility: 'hidden' }}>
          <Link href={f.href}>
            <span className="gc-coords">{f.coords}</span>
            <strong>{f.name.split(',')[0]}</strong>
            <span className="gc-meta">
              {f.count} journey{f.count === 1 ? '' : 's'}
              {f.from ? ` · from ${f.from}` : ''}
            </span>
            <span className="gc-go" aria-hidden="true">
              →
            </span>
          </Link>
        </div>
      )}
      {count > 1 && (
        <div className="globe-controls" role="group" aria-label="Turn the globe">
          <button type="button" onClick={() => step(-1)} aria-label="Previous place">
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <path d="M9 2 4 7l5 5" fill="none" stroke="currentColor" strokeWidth="1.6" />
            </svg>
          </button>
          {!calm && (
            <button type="button" onClick={toggle} aria-pressed={!playing} aria-label={playing ? 'Pause the globe' : 'Play the globe'}>
              {playing ? (
                <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                  <path d="M3 1.5h2v9H3zM7 1.5h2v9H7z" fill="currentColor" />
                </svg>
              ) : (
                <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                  <path d="M3 1.5v9l7-4.5z" fill="currentColor" />
                </svg>
              )}
            </button>
          )}
          <button type="button" onClick={() => step(1)} aria-label="Next place">
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <path d="m5 2 5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.6" />
            </svg>
          </button>
          <span className="gc-hint">
            {f ? `${focus + 1} of ${count}` : ''}
          </span>
        </div>
      )}
    </div>
  );
}
