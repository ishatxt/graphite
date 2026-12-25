import { useEffect, useRef, useState } from "react";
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

export function GraphView({ data, activeNotePath, localOnly = false, onOpenNote }: GraphViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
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
    lastX: 0,
    lastY: 0,
  });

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

    simRef.current.nodes = nodes;
    simRef.current.edges = edges;
    simRef.current.camX = 0;
    simRef.current.camY = 0;
    simRef.current.zoom = localOnly ? 0.9 : 1;
  }, [data, activeNotePath, localOnly, showOrphans, showGhosts]);

  // Animation loop (Canvas 2D GPU-accelerated)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    const step = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const w = Math.max(1, Math.floor(rect.width * dpr));
      const h = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      const st = simRef.current;
      const css = getComputedStyle(document.documentElement);
      const bg = css.getPropertyValue("--bg-graph").trim() || "#1c1c1c";
      const text = css.getPropertyValue("--text").trim() || "#dadada";
      const muted = css.getPropertyValue("--text-muted").trim() || "#999999";
      const border = css.getPropertyValue("--border-strong").trim() || "#3f3f3f";
      const accent = css.getPropertyValue("--accent").trim() || "#a882ff";

      // Physics step
      const nCount = st.nodes.length;
      for (let i = 0; i < nCount; i++) {
        const a = st.nodes[i];
        // Center gravity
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
      for (const e of st.edges) {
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
      for (const n of st.nodes) {
        if (n === st.dragging) continue;
        n.vx *= 0.82;
        n.vy *= 0.82;
        n.x += n.vx;
        n.y += n.vy;
      }

      // Draw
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
        for (const e of st.edges) {
          if (e.a === hov) connected.add(e.b);
          if (e.b === hov) connected.add(e.a);
        }
      }

      // Edges
      for (const e of st.edges) {
        const hi = hov && (e.a === hov || e.b === hov);
        ctx.beginPath();
        ctx.moveTo(e.a.x, e.a.y);
        ctx.lineTo(e.b.x, e.b.y);
        ctx.strokeStyle = hi ? accent : border;
        ctx.globalAlpha = hov ? (hi ? 0.9 : 0.16) : 0.6;
        ctx.lineWidth = hi ? 1.6 : 1;
        ctx.stroke();
      }

      // Nodes & labels
      ctx.font = "12px Inter, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      for (const n of st.nodes) {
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
      raf = requestAnimationFrame(step);
    };

    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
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
          const w = toWorld(e.clientX, e.clientY);
          const hit = hitNode(w.x, w.y);
          simRef.current.lastX = e.clientX;
          simRef.current.lastY = e.clientY;
          if (hit) simRef.current.dragging = hit;
          else simRef.current.panning = true;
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
          } else if (st.panning) {
            st.camX += dx;
            st.camY += dy;
          } else {
            const w = toWorld(e.clientX, e.clientY);
            st.hovered = hitNode(w.x, w.y);
          }
        }}
        onMouseUp={() => {
          simRef.current.dragging = null;
          simRef.current.panning = false;
        }}
        onMouseLeave={() => {
          simRef.current.dragging = null;
          simRef.current.panning = false;
          simRef.current.hovered = null;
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
}
