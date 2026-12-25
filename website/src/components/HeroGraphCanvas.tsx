import { useEffect, useRef } from 'react';

interface NodePoint {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  accent: boolean;
  label?: string;
}

interface EdgePair {
  a: number;
  b: number;
}

const LABELS = [
  'Welcome.md',
  'vault_core',
  'SQLite FTS5',
  'Graph View',
  'Outliner',
  'eframe / egui',
  'Canvas',
  'Backlinks',
];

export function HeroGraphCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;
    let width = 0;
    let height = 0;

    const pointer = { x: -9999, y: -9999, active: false };
    const nodes: NodePoint[] = [];
    const edges: EdgePair[] = [];

    const initGraph = () => {
      nodes.length = 0;
      edges.length = 0;
      const count = width < 768 ? 26 : 44;

      for (let i = 0; i < count; i++) {
        const accent = i % 3 === 0;
        nodes.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.35,
          vy: (Math.random() - 0.5) * 0.35,
          r: accent ? 2.4 + Math.random() * 2.2 : 1.5 + Math.random() * 1.6,
          accent,
          label: i < LABELS.length ? LABELS[i] : undefined,
        });
      }

      for (let i = 0; i < count; i++) {
        const links = i < 8 ? 2 : 1;
        for (let l = 0; l < links; l++) {
          const target = (i + 1 + Math.floor(Math.random() * 5)) % count;
          if (target !== i) edges.push({ a: i, b: target });
        }
      }
    };

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = parent.clientWidth;
      height = parent.clientHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      initGraph();
    };

    resize();
    window.addEventListener('resize', resize);

    const onMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = e.clientX - rect.left;
      pointer.y = e.clientY - rect.top;
      pointer.active =
        pointer.x >= 0 && pointer.x <= width && pointer.y >= 0 && pointer.y <= height;
    };
    const onLeave = () => {
      pointer.active = false;
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerleave', onLeave);

    const draw = () => {
      ctx.clearRect(0, 0, width, height);

      for (const n of nodes) {
        if (!reducedMotion) {
          if (pointer.active) {
            const dx = pointer.x - n.x;
            const dy = pointer.y - n.y;
            const dist = Math.hypot(dx, dy);
            if (dist < 240 && dist > 16) {
              const pull = (1 - dist / 240) * 0.045;
              n.vx += (dx / dist) * pull;
              n.vy += (dy / dist) * pull;
            }
          }
          n.vx *= 0.985;
          n.vy *= 0.985;

          const speed = Math.hypot(n.vx, n.vy);
          if (speed > 1.1) {
            n.vx = (n.vx / speed) * 1.1;
            n.vy = (n.vy / speed) * 1.1;
          }

          n.x += n.vx;
          n.y += n.vy;

          if (n.x < -20) n.x = width + 20;
          if (n.x > width + 20) n.x = -20;
          if (n.y < -20) n.y = height + 20;
          if (n.y > height + 20) n.y = -20;
        }
      }

      // Draw proximity & structural edges
      for (const e of edges) {
        const na = nodes[e.a];
        const nb = nodes[e.b];
        const d = Math.hypot(na.x - nb.x, na.y - nb.y);
        if (d > 340) continue;
        const alpha = (1 - d / 340) * 0.24;
        ctx.beginPath();
        ctx.moveTo(na.x, na.y);
        ctx.lineTo(nb.x, nb.y);
        ctx.strokeStyle =
          na.accent || nb.accent
            ? `rgba(168, 130, 255, ${alpha})`
            : `rgba(148, 163, 184, ${alpha * 0.7})`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      if (pointer.active) {
        for (const n of nodes) {
          const d = Math.hypot(pointer.x - n.x, pointer.y - n.y);
          if (d < 170) {
            const alpha = (1 - d / 170) * 0.28;
            ctx.beginPath();
            ctx.moveTo(n.x, n.y);
            ctx.lineTo(pointer.x, pointer.y);
            ctx.strokeStyle = `rgba(168, 130, 255, ${alpha})`;
            ctx.lineWidth = 0.85;
            ctx.stroke();
          }
        }
      }

      // Draw nodes
      ctx.font = '10.5px "JetBrains Mono", monospace';
      for (const n of nodes) {
        if (n.accent) {
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.r * 2.6, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(124, 58, 237, 0.14)';
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fillStyle = n.accent ? '#a882ff' : '#52525b';
        ctx.fill();

        if (n.label && width >= 768) {
          ctx.fillStyle = 'rgba(153, 153, 153, 0.42)';
          ctx.fillText(n.label, n.x + n.r + 6, n.y + 3);
        }
      }

      if (!reducedMotion) {
        rafId = requestAnimationFrame(draw);
      }
    };

    draw();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerleave', onLeave);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full opacity-90"
    />
  );
}
