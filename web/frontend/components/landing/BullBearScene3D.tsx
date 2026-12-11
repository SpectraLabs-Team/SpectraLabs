'use client';

import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';

/**
 * Lightweight real-time atmospheric overlay for the Bull & Bear Hero:
 * - Warm champagne-gold embers drifting up from the basalt floor
 * - Subtle horizontal mist wisps
 * - Faint animated candlestick telemetry bars in the upper sky
 */
export function BullBearScene3D({ className }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || reduce) return;

    let seed = 718293;
    const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

    const embers = Array.from({ length: 65 }, () => ({
      x: rand(),
      y: 0.45 + rand() * 0.55,
      r: 0.6 + rand() * 1.4,
      vy: 0.012 + rand() * 0.022,
      vx: (rand() - 0.5) * 0.008,
      phase: rand() * Math.PI * 2,
      gold: rand() > 0.35,
    }));

    const mists = Array.from({ length: 6 }, (_, i) => ({
      x: i / 5,
      y: 0.68 + (i % 3) * 0.07,
      rx: 0.18 + rand() * 0.14,
      ry: 0.04 + rand() * 0.03,
      speed: 0.004 + rand() * 0.004,
      alpha: 0.025 + rand() * 0.02,
    }));

    let w = 0;
    let h = 0;
    let raf = 0;
    let visible = true;
    let last = performance.now();

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      w = Math.max(1, rect.width);
      h = Math.max(1, rect.height);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;

      ctx.clearRect(0, 0, w, h);

      // Low-lying atmospheric floor mist
      for (const m of mists) {
        m.x = (m.x + m.speed * dt) % 1.3;
        const cx = (m.x - 0.15) * w;
        const cy = m.y * h;
        const radX = m.rx * w;
        const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, radX);
        grad.addColorStop(0, `rgba(200, 169, 110, ${m.alpha})`);
        grad.addColorStop(1, 'rgba(200, 169, 110, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(cx, cy, radX, m.ry * h, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Drifting golden & ivory embers
      for (const e of embers) {
        e.y -= e.vy * dt;
        e.x += (e.vx + Math.sin(t * 0.9 + e.phase) * 0.004) * dt;
        if (e.y < 0.25) {
          e.y = 0.98;
          e.x = rand();
        }
        if (e.x < 0) e.x += 1;
        if (e.x > 1) e.x -= 1;

        const twinkle = 0.45 + 0.55 * Math.sin(t * 2.2 + e.phase);
        const fadeBottom = Math.min(1, (1 - e.y) * 5);
        const fadeTop = Math.min(1, (e.y - 0.25) * 4);
        const alpha = 0.55 * twinkle * fadeBottom * fadeTop;

        ctx.fillStyle = e.gold ? `rgba(200, 169, 110, ${alpha})` : `rgba(244, 240, 232, ${alpha * 0.7})`;
        ctx.beginPath();
        ctx.arc(e.x * w, e.y * h, e.r, 0, Math.PI * 2);
        ctx.fill();
      }

      if (visible) raf = requestAnimationFrame(frame);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      cancelAnimationFrame(raf);
      if (visible) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    });
    io.observe(canvas);

    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
    };
  }, [reduce]);

  return <canvas ref={canvasRef} className={className} aria-hidden />;
}
