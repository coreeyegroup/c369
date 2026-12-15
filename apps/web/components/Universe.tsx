'use client';
/**
 * Signature motion (0.14.0, DEC-24), the "connected universe" metaphor drawn on one canvas:
 * - globe: a sphere of light points turning slowly, with gold arcs between points and a pulse of light travelling
 *   along each arc (people and places connected), over a faint field of stars;
 * - field: points drifting slowly, joined by fine lines when they come near (energy between people).
 * Light by design: no library or 3D engine; fewer points on small screens; the pixel ratio is
 * capped at 2; drawing stops while the canvas is off screen or the tab is hidden; a visitor who asks for reduced
 * motion (or the "still" setting) gets one drawn frame and no animation.
 * Must never: hold focus, catch clicks, carry meaning a screen reader needs, or run while nobody can see it.
 * 0.16.0 (DEC-26): layout "side" draws the whole globe beside the headline on wide screens (a rising planet on phones).
 * Consumers: home page banner (globe) and the "Our promise" band (field).
 */
import { useEffect, useRef } from 'react';

type Mode = 'globe' | 'field';
type Speed = 'still' | 'calm' | 'lively';

const GOLD = '201, 173, 120';
const IVORY = '238, 232, 220';

/** Small deterministic random numbers, so the drawing is the same on every visit (no flicker between renders). */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

type V3 = [number, number, number];
const norm = (v: V3): V3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
/** A point a fraction t of the way along the great circle from a to b. */
function slerp(a: V3, b: V3, t: number): V3 {
  const d = Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  const w = Math.acos(d);
  if (w < 1e-4) return a;
  const s = Math.sin(w);
  const ka = Math.sin((1 - t) * w) / s;
  const kb = Math.sin(t * w) / s;
  return [a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb];
}

export function Universe({ mode, speed = 'calm', className = '', layout = 'rise' }: { mode: Mode; speed?: Speed; className?: string; layout?: 'rise' | 'side' }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches || speed === 'still';
    const rate = speed === 'lively' ? 2.2 : 1;
    const rnd = seeded(369);
    let w = 0;
    let h = 0;
    let small = false;

    // Globe: a Fibonacci lattice gives evenly spread points; arcs join seeded pairs.
    let dots: V3[] = [];
    let arcs: { a: V3; b: V3; phase: number; len: number }[] = [];
    let stars: { x: number; y: number; r: number; tw: number }[] = [];
    // Field: drifting points.
    let motes: { x: number; y: number; vx: number; vy: number }[] = [];

    function build() {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const box = canvas!.getBoundingClientRect();
      w = Math.max(1, box.width);
      h = Math.max(1, box.height);
      small = w < 700;
      canvas!.width = Math.round(w * dpr);
      canvas!.height = Math.round(h * dpr);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (mode === 'globe') {
        const n = small ? 700 : 1400;
        const g = Math.PI * (3 - Math.sqrt(5));
        dots = Array.from({ length: n }, (_, i) => {
          const y = 1 - (i / (n - 1)) * 2;
          const r = Math.sqrt(1 - y * y);
          return [Math.cos(g * i) * r, y, Math.sin(g * i) * r] as V3;
        });
        // Arc ends sit in the upper latitudes, the part of the rising planet that is on screen.
        const upper = layout === 'side' && !small ? dots.filter((d) => d[1] > -0.6) : dots.filter((d) => d[1] > 0.5);
        const pick = () => upper[Math.floor(rnd() * upper.length)];
        arcs = Array.from({ length: small ? 6 : 12 }, () => {
          const a = pick();
          let b = pick();
          for (let k = 0; k < 8 && a[0] * b[0] + a[1] * b[1] + a[2] * b[2] > 0.85; k++) b = pick();
          return { a, b, phase: rnd(), len: 0.5 + rnd() * 0.5 };
        });
        stars = Array.from({ length: small ? 40 : 90 }, () => ({ x: rnd() * w, y: rnd() * h, r: 0.4 + rnd() * 0.9, tw: rnd() * Math.PI * 2 }));
      } else {
        const n = small ? 28 : 64;
        motes = Array.from({ length: n }, () => ({ x: rnd() * w, y: rnd() * h, vx: (rnd() - 0.5) * 0.12, vy: (rnd() - 0.5) * 0.12 }));
      }
    }

    function drawGlobe(t: number) {
      ctx!.clearRect(0, 0, w, h);
      for (const s of stars) {
        const a = 0.25 + 0.25 * Math.sin(s.tw + t * 0.0006 * rate);
        ctx!.fillStyle = `rgba(${IVORY}, ${a})`;
        ctx!.beginPath();
        ctx!.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx!.fill();
      }
      // A planet rising under the headline: large, centred, its upper arc behind the search, so the words stay clear.
      // 0.16.0 (DEC-26) "side": the whole world turning beside the headline on wide screens.
      const side = layout === 'side' && !small;
      const R = side ? Math.min(h * 0.4, w * 0.27) : small ? w * 0.95 : Math.max(w * 0.42, h * 0.8);
      const cx = side ? w * 0.73 : w / 2;
      const cy = side ? h * 0.5 : h + R * (small ? 0.5 : 0.58);
      const turn = t * 0.00005 * rate;
      const tilt = 0.38;
      const ct = Math.cos(tilt);
      const st = Math.sin(tilt);
      const cr = Math.cos(turn);
      const sr = Math.sin(turn);
      const project = (p: V3, lift = 0) => {
        const x = p[0] * cr + p[2] * sr;
        const z0 = -p[0] * sr + p[2] * cr;
        const y = p[1] * ct - z0 * st;
        const z = p[1] * st + z0 * ct;
        const k = R * (1 + lift);
        return { x: cx + x * k, y: cy - y * k, z };
      };
      // Halo: the planet's soft edge of light.
      const halo = ctx!.createRadialGradient(cx, cy, R * 0.92, cx, cy, R * 1.12);
      halo.addColorStop(0, `rgba(${GOLD}, 0.16)`);
      halo.addColorStop(1, `rgba(${GOLD}, 0)`);
      ctx!.fillStyle = halo;
      ctx!.beginPath();
      ctx!.arc(cx, cy, R * 1.12, 0, Math.PI * 2);
      ctx!.fill();
      // The planet's rim, so the points read as one world.
      ctx!.strokeStyle = `rgba(${GOLD}, 0.4)`;
      ctx!.lineWidth = 1;
      ctx!.beginPath();
      ctx!.arc(cx, cy, R, 0, Math.PI * 2);
      ctx!.stroke();
      for (const d of dots) {
        const p = project(d);
        if (p.z < -0.05) continue;
        ctx!.fillStyle = `rgba(${IVORY}, ${0.14 + 0.5 * p.z})`;
        const r = 0.7 + 0.7 * p.z;
        ctx!.fillRect(p.x - r, p.y - r, r * 2, r * 2);
      }
      for (const a of arcs) {
        const steps = 48;
        ctx!.beginPath();
        let open = false;
        for (let i = 0; i <= steps; i++) {
          const u = i / steps;
          const p = project(norm(slerp(a.a, a.b, u)), Math.sin(u * Math.PI) * 0.12 * a.len);
          if (p.z > -0.1) {
            if (open) ctx!.lineTo(p.x, p.y);
            else ctx!.moveTo(p.x, p.y);
            open = true;
          } else open = false;
        }
        ctx!.strokeStyle = `rgba(${GOLD}, 0.45)`;
        ctx!.lineWidth = 1;
        ctx!.stroke();
        for (const end of [a.a, a.b]) {
          const p = project(end);
          if (p.z < 0) continue;
          ctx!.fillStyle = `rgba(${GOLD}, 0.9)`;
          ctx!.beginPath();
          ctx!.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
          ctx!.fill();
        }
        // The pulse: energy travelling between two places.
        const u = (a.phase + t * 0.00008 * rate) % 1;
        const p = project(norm(slerp(a.a, a.b, u)), Math.sin(u * Math.PI) * 0.12 * a.len);
        if (p.z > -0.1) {
          const g = ctx!.createRadialGradient(p.x, p.y, 0, p.x, p.y, 9);
          g.addColorStop(0, `rgba(255, 244, 214, 0.95)`);
          g.addColorStop(1, `rgba(${GOLD}, 0)`);
          ctx!.fillStyle = g;
          ctx!.beginPath();
          ctx!.arc(p.x, p.y, 9, 0, Math.PI * 2);
          ctx!.fill();
        }
      }
    }

    function drawField(dt: number) {
      ctx!.clearRect(0, 0, w, h);
      const near = small ? 110 : 150;
      for (const m of motes) {
        m.x += m.vx * dt * 0.06 * rate;
        m.y += m.vy * dt * 0.06 * rate;
        if (m.x < -20) m.x = w + 20;
        if (m.x > w + 20) m.x = -20;
        if (m.y < -20) m.y = h + 20;
        if (m.y > h + 20) m.y = -20;
      }
      for (let i = 0; i < motes.length; i++) {
        for (let j = i + 1; j < motes.length; j++) {
          const dx = motes[i].x - motes[j].x;
          const dy = motes[i].y - motes[j].y;
          const d = Math.hypot(dx, dy);
          if (d < near) {
            ctx!.strokeStyle = `rgba(${GOLD}, ${0.22 * (1 - d / near)})`;
            ctx!.lineWidth = 0.8;
            ctx!.beginPath();
            ctx!.moveTo(motes[i].x, motes[i].y);
            ctx!.lineTo(motes[j].x, motes[j].y);
            ctx!.stroke();
          }
        }
      }
      for (const m of motes) {
        ctx!.fillStyle = `rgba(${GOLD}, 0.55)`;
        ctx!.beginPath();
        ctx!.arc(m.x, m.y, 1.4, 0, Math.PI * 2);
        ctx!.fill();
      }
    }

    let raf = 0;
    let last = 0;
    let visible = true;
    // 0.17.0 (DEC-27): on phones and small screens draw about 30 frames a second instead of 60, which halves the
    // work (and battery) for motion that looks the same at this speed.
    const step = window.matchMedia('(max-width: 900px)').matches || (navigator.hardwareConcurrency ?? 8) <= 4 ? 32 : 0;
    const frame = (t: number) => {
      if (step && last && t - last < step) {
        if (!reduced && visible && !document.hidden) raf = requestAnimationFrame(frame);
        return;
      }
      const dt = last ? Math.min(64, t - last) : 16;
      last = t;
      if (mode === 'globe') drawGlobe(t);
      else drawField(dt);
      if (!reduced && visible && !document.hidden) raf = requestAnimationFrame(frame);
    };
    const start = () => {
      cancelAnimationFrame(raf);
      last = 0;
      raf = requestAnimationFrame(frame);
    };

    build();
    if (reduced) frame(performance.now());
    else start();
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible && !reduced) start();
    });
    io.observe(canvas);
    const onVis = () => {
      if (!document.hidden && visible && !reduced) start();
    };
    document.addEventListener('visibilitychange', onVis);
    const ro = new ResizeObserver(() => {
      build();
      if (reduced) frame(performance.now());
      else start();
    });
    ro.observe(canvas);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [mode, speed, layout]);

  return <canvas ref={ref} className={`universe ${mode} ${className}`.trim()} aria-hidden="true" />;
}
