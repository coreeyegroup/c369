'use client';
/**
 * "The world, connected" (0.18.0, DEC-28): a globe of faint light whose bright points are the real destinations on
 * sale, joined to India by arcs with a slow pulse of light. It turns slowly; a point can be chosen with a click or tap
 * to open that destination, and the same places are listed as links under the globe for keyboards and screen readers.
 * Replaces the symbolic globe of 0.14.0 behind the banner (DEC-24 proposal "real destination points").
 * Light by design: one canvas, no library; paused off screen and in background tabs; reduced motion or the "still"
 * effect speed draws one frame facing India. The arcs follow the "fine gold arcs" effect switch (fx_arcs).
 * Must never: be the only way to reach a destination, show a place that has no journey on sale, or hold focus.
 */
import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';

export type GlobePoint = { name: string; lat: number; lon: number; href: string };
type V3 = [number, number, number];
const HOME: [number, number] = [20.6, 78.9];
const rad = (d: number) => (d * Math.PI) / 180;
const toV = (lat: number, lon: number): V3 => [Math.cos(rad(lat)) * Math.sin(rad(lon)), Math.sin(rad(lat)), Math.cos(rad(lat)) * Math.cos(rad(lon))];
function slerp(a: V3, b: V3, t: number): V3 {
  const d = Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  const w = Math.acos(d);
  if (w < 1e-4) return a;
  const s = Math.sin(w);
  const ka = Math.sin((1 - t) * w) / s;
  const kb = Math.sin(t * w) / s;
  return [a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb];
}

export function ConnectedGlobe({ points, speed = 'calm', label, arcs = true }: { points: GlobePoint[]; speed?: 'still' | 'calm' | 'lively'; label: string; arcs?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const router = useRouter();

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches || speed === 'still';
    const rate = speed === 'lively' ? 2 : 1;
    const N = 2200;
    const lattice: V3[] = Array.from({ length: N }, (_, i) => {
      const y = 1 - (i / (N - 1)) * 2;
      const r = Math.sqrt(1 - y * y);
      const th = i * Math.PI * (3 - Math.sqrt(5));
      return [Math.cos(th) * r, y, Math.sin(th) * r];
    });
    const home = toV(...HOME);
    const pts = points.map((p) => ({ ...p, v: toV(p.lat, p.lon) }));
    let spin = -rad(HOME[1]);
    const tilt = rad(18); // lean the globe so India sits near the centre
    let w = 0;
    let h = 0;
    let R = 0;
    let visible = true;
    let raf = 0;
    let last = performance.now();
    let hits: { x: number; y: number; href: string }[] = [];

    const project = (v: V3) => {
      const c = Math.cos(spin);
      const s = Math.sin(spin);
      const x1 = v[0] * c + v[2] * s;
      const z1 = -v[0] * s + v[2] * c;
      const ct = Math.cos(tilt);
      const st = Math.sin(tilt);
      const y2 = v[1] * ct - z1 * st;
      const z2 = v[1] * st + z1 * ct;
      return { x: w / 2 + x1 * R, y: h / 2 - y2 * R, z: z2 };
    };
    function size() {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = canvas!.clientWidth;
      h = canvas!.clientHeight;
      canvas!.width = Math.round(w * dpr);
      canvas!.height = Math.round(h * dpr);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      R = Math.min(w, h) * 0.42;
    }
    function draw(t: number) {
      ctx!.clearRect(0, 0, w, h);
      const glow = ctx!.createRadialGradient(w / 2, h / 2, R * 0.7, w / 2, h / 2, R * 1.25);
      glow.addColorStop(0, 'rgba(201,163,90,0.10)');
      glow.addColorStop(1, 'rgba(201,163,90,0)');
      ctx!.fillStyle = glow;
      ctx!.fillRect(0, 0, w, h);
      // The sphere itself: a deep body lit from the upper left, and a thin rim of light.
      const body = ctx!.createRadialGradient(w / 2 - R * 0.35, h / 2 - R * 0.4, R * 0.1, w / 2, h / 2, R);
      body.addColorStop(0, 'rgba(46,64,110,0.95)');
      body.addColorStop(0.7, 'rgba(18,26,50,0.95)');
      body.addColorStop(1, 'rgba(8,11,22,0.98)');
      ctx!.fillStyle = body;
      ctx!.beginPath();
      ctx!.arc(w / 2, h / 2, R, 0, Math.PI * 2);
      ctx!.fill();
      ctx!.strokeStyle = 'rgba(236,202,130,0.35)';
      ctx!.lineWidth = 1.2;
      ctx!.stroke();
      for (const v of lattice) {
        const p = project(v);
        if (p.z < 0) continue;
        ctx!.fillStyle = `rgba(238,232,220,${0.14 + p.z * 0.4})`;
        ctx!.fillRect(p.x - 0.8, p.y - 0.8, 1.6, 1.6);
      }
      // Arcs from India, lifted above the surface, with a travelling pulse.
      if (arcs) pts.forEach((pt, i) => {
        ctx!.beginPath();
        let started = false;
        for (let k = 0; k <= 40; k++) {
          const v = slerp(home, pt.v, k / 40);
          const lift = 1 + Math.sin((k / 40) * Math.PI) * 0.18;
          const p = project([v[0] * lift, v[1] * lift, v[2] * lift]);
          if (p.z < -0.15) {
            started = false;
            continue;
          }
          if (!started) ctx!.moveTo(p.x, p.y);
          else ctx!.lineTo(p.x, p.y);
          started = true;
        }
        ctx!.strokeStyle = 'rgba(226,182,92,0.45)';
        ctx!.lineWidth = 1;
        ctx!.stroke();
        if (!still) {
          const f = ((t / 4000) * rate + i * 0.17) % 1;
          const v = slerp(home, pt.v, f);
          const lift = 1 + Math.sin(f * Math.PI) * 0.18;
          const p = project([v[0] * lift, v[1] * lift, v[2] * lift]);
          if (p.z > 0) {
            ctx!.fillStyle = 'rgba(255,236,190,0.95)';
            ctx!.beginPath();
            ctx!.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
            ctx!.fill();
          }
        }
      });
      hits = [];
      const hp = project(home);
      if (hp.z > 0) {
        ctx!.fillStyle = '#ffffff';
        ctx!.beginPath();
        ctx!.arc(hp.x, hp.y, 4, 0, Math.PI * 2);
        ctx!.fill();
      }
      const labels: { x: number; y: number; w: number }[] = [];
      for (const pt of pts) {
        const p = project(pt.v);
        if (p.z < 0.05) continue;
        const g = ctx!.createRadialGradient(p.x, p.y, 0, p.x, p.y, 12);
        g.addColorStop(0, 'rgba(255,214,140,0.9)');
        g.addColorStop(1, 'rgba(255,214,140,0)');
        ctx!.fillStyle = g;
        ctx!.beginPath();
        ctx!.arc(p.x, p.y, 12, 0, Math.PI * 2);
        ctx!.fill();
        ctx!.fillStyle = '#ffe2a8';
        ctx!.beginPath();
        ctx!.arc(p.x, p.y, 3.2, 0, Math.PI * 2);
        ctx!.fill();
        if (w > 520 && p.z > 0.25) {
          // Label only where it does not overlap another label, so the map stays readable near India.
          ctx!.font = '500 13px system-ui, sans-serif';
          const text = pt.name.split(',')[0];
          const tw = ctx!.measureText(text).width;
          const lx = p.x + 9;
          const ly = p.y - 9;
          const clash = labels.some((l) => lx < l.x + l.w + 6 && lx + tw + 6 > l.x && Math.abs(ly - l.y) < 17);
          if (!clash) {
            labels.push({ x: lx, y: ly, w: tw });
            ctx!.fillStyle = `rgba(255,255,255,${0.45 + p.z * 0.55})`;
            ctx!.fillText(text, lx, ly);
          }
        }
        hits.push({ x: p.x, y: p.y, href: pt.href });
      }
    }
    function frame(now: number) {
      const dt = Math.min(64, now - last);
      last = now;
      spin += dt * 0.00004 * rate;
      draw(now);
      if (visible && !document.hidden) raf = requestAnimationFrame(frame);
    }
    size();
    draw(0);
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible && !still) {
        cancelAnimationFrame(raf);
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    });
    io.observe(canvas);
    const onResize = () => {
      size();
      draw(performance.now());
    };
    const onVis = () => {
      if (!document.hidden && visible && !still) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    };
    const onClick = (e: MouseEvent) => {
      const r = canvas.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      const near = hits.map((p) => ({ p, d: Math.hypot(p.x - x, p.y - y) })).sort((a, b) => a.d - b.d)[0];
      if (near && near.d < 22) router.push(near.p.href);
    };
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVis);
    canvas.addEventListener('click', onClick);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVis);
      canvas.removeEventListener('click', onClick);
    };
  }, [points, speed, router, arcs]);

  return <canvas ref={ref} className="connected-globe" role="img" aria-label={label} />;
}
