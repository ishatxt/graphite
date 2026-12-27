import { memo, useEffect, useRef, useState } from "react";
import { Settings2 } from "lucide-react";
import type { GraphData } from "../types";

interface GraphViewProps {
  data: GraphData;
  activeNotePath: string | null;
  localOnly?: boolean;
  onOpenNote: (path: string) => void;
}

interface SimNode {
  path: string;
  title: string;
  degree: number;
  isGhost: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

interface ThemeColors {
  bg: string;
  text: string;
  muted: string;
  border: string;
  accent: string;
}

function readThemeColors(): ThemeColors {
  const css = getComputedStyle(document.documentElement);
  return {
    bg: css.getPropertyValue("--bg-graph").trim() || "#1c1c1c",
    text: css.getPropertyValue("--text").trim() || "#dadada",
    muted: css.getPropertyValue("--text-muted").trim() || "#999999",
    border: css.getPropertyValue("--border-strong").trim() || "#3f3f3f",
    accent: css.getPropertyValue("--accent").trim() || "#a882ff",
  };
}

export const GraphView = memo(function GraphView({
  data,
  activeNotePath,
  localOnly = false,
  onOpenNote,
}: GraphViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wakeRef = useRef<() => void>(() => {});
  const colorsRef = useRef<ThemeColors>({
    bg: "#1c1c1c",
    text: "#dadada",
    muted: "#999999",
    border: "#3f3f3f",
    accent: "#a882ff",
  });
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [showOrphans, setShowOrphans] = useState(true);
  const [showGhosts, setShowGhosts] = useState(true);
  const [repel, setRepel] = useState(1400);

  const simRef = useRef<{
    nodes: SimNode[];
    edges: Array<{ a: SimNode; b: SimNode }>;
    camX: number;
    camY: number;
    zoom: number;
    hovered: SimNode | null;
    dragging: SimNode | null;
    panning: boolean;
    needsRender: boolean;
    settled: boolean;
    lastX: number;
    lastY: number;
  }>({
    nodes: [],
    edges: [],
    camX: 0,
    camY: 0,
    zoom: 1,
    hovered: null,
    dragging: null,
    panning: false,
    needsRender: true,
    settled: false,
    lastX: 0,
    lastY: 0,
  });

  // Cache theme CSS variables and update only when data-theme changes
  useEffect(() => {
    colorsRef.current = readThemeColors();
    const obs = new MutationObserver(() => {
      colorsRef.current = readThemeColors();
      simRef.current.needsRender = true;
      wakeRef.current();
    });
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "style"],
    });
    return () => obs.disconnect();
  }, []);

  // Rebuild graph nodes when data or filters change
  useEffect(() => {
    const allowed = new Set<string>();
    if (localOnly && activeNotePath) {
      allowed.add(activeNotePath);
      for (const e of data.edges) {
        if (e.source === activeNotePath) allowed.add(e.target);
        if (e.target === activeNotePath) allowed.add(e.source);
      }
    }

    const filteredNodes = data.nodes.filter((n) => {
      if (localOnly && activeNotePath && !allowed.has(n.path)) return false;
      if (!showOrphans && n.degree === 0) return false;
      if (!showGhosts && n.is_ghost) return false;
      return true;
    });

    const nodeMap = new Map<string, SimNode>();
    const count = Math.max(1, filteredNodes.length);
    const nodes: SimNode[] = filteredNodes.map((n, idx) => {
      const angle = (idx / count) * Math.PI * 2;
      const radius = localOnly && n.path === activeNotePath ? 0 : 90 + (idx % 5) * 28;
      const sn: SimNode = {
        path: n.path,
        title: n.title,
        degree: n.degree,
        isGhost: n.is_ghost,
        x: Math.cos(angle) * radius,
        y: Math.sin(angle) * radius,
        vx: 0,
        vy: 0,
      };
      nodeMap.set(n.path, sn);
      return sn;
    });

    const edges: Array<{ a: SimNode; b: SimNode }> = [];
    for (const e of data.edges) {
      const a = nodeMap.get(e.source);
      const b = nodeMap.get(e.target);
      if (a && b) edges.push({ a, b });
    }

    const st = simRef.current;
    st.nodes = nodes;
    st.edges = edges;
    st.camX = 0;
    st.camY = 0;
    st.zoom = localOnly ? 0.9 : 1;
    st.hovered = null;
    st.settled = false;
    st.needsRender = true;
    wakeRef.current();
  }, [data, activeNotePath, localOnly, showOrphans, showGhosts]);

  // Batched Canvas 2D renderer with auto-sleep (0.0% idle CPU/GPU)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let alive = true;

    const step = () => {
      raf = 0;
      if (!alive) return;

      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.floor(rect.width * dpr));
      const h = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      const st = simRef.current;
      const { bg, text, muted, border, accent } = colorsRef.current;

      // Physics step (skipped once graph has settled unless dragging)
      let velocitySum = 0;
      if (!st.settled || st.dragging) {
        const nCount = st.nodes.length;
        for (let i = 0; i < nCount; i++) {
          const a = st.nodes[i];
          a.vx += -a.x * 0.008;
          a.vy += -a.y * 0.008;
          for (let j = i + 1; j < nCount; j++) {
            const b = st.nodes[j];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const dist2 = dx * dx + dy * dy + 60;
            const dist = Math.sqrt(dist2);
            const f = repel / dist2;
            const fx = (dx / dist) * f;
            const fy = (dy / dist) * f;
            a.vx -= fx;
            a.vy -= fy;
            b.vx += fx;
            b.vy += fy;
          }
        }
        for (let i = 0; i < st.edges.length; i++) {
          const e = st.edges[i];
          const dx = e.b.x - e.a.x;
          const dy = e.b.y - e.a.y;
          const dist = Math.sqrt(dx * dx + dy * dy) || 1;
          const f = (dist - 105) * 0.032;
          const fx = (dx / dist) * f;
          const fy = (dy / dist) * f;
          e.a.vx += fx;
          e.a.vy += fy;
          e.b.vx -= fx;
          e.b.vy -= fy;
        }
        for (let i = 0; i < nCount; i++) {
          const n = st.nodes[i];
          if (n === st.dragging) {
            n.vx = 0;
            n.vy = 0;
            continue;
          }
          n.vx *= 0.82;
          n.vy *= 0.82;
          n.x += n.vx;
          n.y += n.vy;
          velocitySum += Math.abs(n.vx) + Math.abs(n.vy);
        }
        if (velocitySum < 0.01 && !st.dragging) {
          st.settled = true;
        }
      }

      // Draw frame
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, rect.width, rect.height);

      ctx.save();
      ctx.translate(rect.width / 2 + st.camX, rect.height / 2 + st.camY);
      ctx.scale(st.zoom, st.zoom);

      const hov = st.hovered;
      const connected = new Set<SimNode>();
      if (hov) {
        connected.add(hov);
        for (let i = 0; i < st.edges.length; i++) {
          const e = st.edges[i];
          if (e.a === hov) connected.add(e.b);
          if (e.b === hov) connected.add(e.a);
        }
      }

      // Batch all non-highlighted edges into ONE GPU stroke call
      ctx.beginPath();
      for (let i = 0; i < st.edges.length; i++) {
        const e = st.edges[i];
        if (hov && (e.a === hov || e.b === hov)) continue;
        ctx.moveTo(e.a.x, e.a.y);
        ctx.lineTo(e.b.x, e.b.y);
      }
      ctx.strokeStyle = border;
      ctx.globalAlpha = hov ? 0.16 : 0.6;
      ctx.lineWidth = 1;
      ctx.stroke();

      // Batch highlighted edges into a second single stroke call when hovering
      if (hov) {
        ctx.beginPath();
        for (let i = 0; i < st.edges.length; i++) {
          const e = st.edges[i];
          if (e.a !== hov && e.b !== hov) continue;
          ctx.moveTo(e.a.x, e.a.y);
          ctx.lineTo(e.b.x, e.b.y);
        }
        ctx.strokeStyle = accent;
        ctx.globalAlpha = 0.9;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      // Nodes & labels
      ctx.font = "12px Inter, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      for (let i = 0; i < st.nodes.length; i++) {
        const n = st.nodes[i];
        const isActive = n.path === activeNotePath;
        const isDim = hov !== null && !connected.has(n);
        const r = Math.min(12, 4.5 + Math.sqrt(n.degree) * 2);

        ctx.globalAlpha = isDim ? 0.2 : 1;
        if (n === hov || isActive) {
          ctx.beginPath();
          ctx.arc(n.x, n.y, r + 5, 0, Math.PI * 2);
          ctx.fillStyle = accent;
          ctx.globalAlpha = isDim ? 0.08 : 0.22;
          ctx.fill();
          ctx.globalAlpha = isDim ? 0.2 : 1;
        }

        ctx.beginPath();
        ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
        ctx.fillStyle = n.isGhost ? border : n === hov || isActive ? accent : muted;
        ctx.fill();

        if (st.zoom >= 0.55 || n === hov || isActive || connected.has(n)) {
          ctx.fillStyle = n === hov || isActive ? text : muted;
          ctx.fillText(n.title, n.x, n.y + r + 5);
        }
      }

      ctx.restore();
      st.needsRender = false;

      // Auto-sleep: stop requesting animation frames once settled and idle
      if (!st.settled || st.dragging || st.panning || st.needsRender) {
        raf = requestAnimationFrame(step);
      }
    };

    const wake = () => {
      if (!alive || raf !== 0) return;
      raf = requestAnimationFrame(step);
    };
    wakeRef.current = wake;
    simRef.current.settled = false;
    simRef.current.needsRender = true;
    wake();

    const ro = new ResizeObserver(() => {
      simRef.current.needsRender = true;
      wake();
    });
    ro.observe(canvas);

    return () => {
      alive = false;
      wakeRef.current = () => {};
      ro.disconnect();
      if (raf !== 0) cancelAnimationFrame(raf);
    };
  }, [activeNotePath, repel]);

  const toWorld = (clientX: number, clientY: number) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const st = simRef.current;
    return {
      x: (clientX - rect.left - rect.width / 2 - st.camX) / st.zoom,
      y: (clientY - rect.top - rect.height / 2 - st.camY) / st.zoom,
    };
  };

  const hitNode = (wx: number, wy: number): SimNode | null => {
    for (let i = simRef.current.nodes.length - 1; i >= 0; i--) {
      const n = simRef.current.nodes[i];
      if (Math.hypot(wx - n.x, wy - n.y) <= 13) return n;
    }
    return null;
  };

  return (
    <div className="graph-wrap">
      <canvas
        ref={canvasRef}
        className="graph-canvas"
        onMouseDown={(e) => {
          const st = simRef.current;
          const w = toWorld(e.clientX, e.clientY);
          const hit = hitNode(w.x, w.y);
          st.lastX = e.clientX;
          st.lastY = e.clientY;
          if (hit) {
            st.dragging = hit;
            st.settled = false;
          } else {
            st.panning = true;
          }
          st.needsRender = true;
          wakeRef.current();
        }}
        onMouseMove={(e) => {
          const st = simRef.current;
          const dx = e.clientX - st.lastX;
          const dy = e.clientY - st.lastY;
          st.lastX = e.clientX;
          st.lastY = e.clientY;
          if (st.dragging) {
            const w = toWorld(e.clientX, e.clientY);
            st.dragging.x = w.x;
            st.dragging.y = w.y;
            st.settled = false;
            st.needsRender = true;
            wakeRef.current();
          } else if (st.panning) {
            st.camX += dx;
            st.camY += dy;
            st.needsRender = true;
            wakeRef.current();
          } else {
            const w = toWorld(e.clientX, e.clientY);
            const nextHover = hitNode(w.x, w.y);
            if (nextHover !== st.hovered) {
              st.hovered = nextHover;
              st.needsRender = true;
              wakeRef.current();
            }
          }
        }}
        onMouseUp={() => {
          const st = simRef.current;
          st.dragging = null;
          st.panning = false;
          st.needsRender = true;
          wakeRef.current();
        }}
        onMouseLeave={() => {
          const st = simRef.current;
          st.dragging = null;
          st.panning = false;
          if (st.hovered !== null) {
            st.hovered = null;
            st.needsRender = true;
            wakeRef.current();
          }
        }}
        onDoubleClick={(e) => {
          const w = toWorld(e.clientX, e.clientY);
          const hit = hitNode(w.x, w.y);
          if (hit && !hit.isGhost) onOpenNote(hit.path);
        }}
        onWheel={(e) => {
          e.preventDefault();
          const st = simRef.current;
          const factor = e.deltaY < 0 ? 1.12 : 0.89;
          st.zoom = Math.max(0.25, Math.min(3.5, st.zoom * factor));
          st.needsRender = true;
          wakeRef.current();
        }}
      />

      <button
        className={`icon-btn graph-gear ${popoverOpen ? "active" : ""}`}
        title="Graph filters"
        onClick={() => setPopoverOpen((v) => !v)}
        style={{ background: "var(--bg-modal)", border: "1px solid var(--border)" }}
      >
        <Settings2 size={15} />
      </button>

      {popoverOpen && (
        <div className="graph-popover">
          <div className="graph-control">
            <span>Orphans</span>
            <button
              className={`switch ${showOrphans ? "on" : ""}`}
              onClick={() => setShowOrphans((v) => !v)}
            />
          </div>
          <div className="graph-control">
            <span>Unresolved links</span>
            <button
              className={`switch ${showGhosts ? "on" : ""}`}
              onClick={() => setShowGhosts((v) => !v)}
            />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <div className="graph-control">
              <span>Repel force</span>
              <span style={{ color: "var(--text-faint)" }}>{repel}</span>
            </div>
            <input
              type="range"
              min={500}
              max={3500}
              step={100}
              value={repel}
              onChange={(e) => setRepel(Number(e.target.value))}
            />
          </div>
        </div>
      )}
    </div>
  );
});
