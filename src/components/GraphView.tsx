import { useEffect, useMemo, useRef, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import type { GraphSettings, VaultFile } from '../types/graphite';
import type { VaultIndex } from '../core/indexer';
import { getTitleFromPath } from '../core/parser';

interface GraphViewProps {
  files: VaultFile[];
  index: VaultIndex;
  settings: GraphSettings;
  onChangeSettings: (next: GraphSettings) => void;
  focusPath?: string | null; // if provided, renders local graph centered around focusPath
  compact?: boolean;
  onOpenNote: (path: string) => void;
}

interface SimNode {
  id: string;
  label: string;
  kind: 'note' | 'tag';
  x: number;
  y: number;
  vx: number;
  vy: number;
  degree: number;
  color: string;
}

interface SimEdge {
  source: SimNode;
  target: SimNode;
}

function getColorForNode(
  path: string,
  index: VaultIndex,
  settings: GraphSettings,
  isFocus: boolean
): string {
  if (isFocus) return '#a882ff';
  const note = index.notesByPath.get(path);
  for (const group of settings.colorGroups) {
    const q = group.query.trim();
    if (!q) continue;
    if (q.startsWith('path:') && path.toLowerCase().includes(q.slice(5).toLowerCase())) {
      return group.color;
    }
    if (q.startsWith('#')) {
      const t = q.slice(1).toLowerCase();
      if (note?.tags.some((nt) => nt.tag.toLowerCase() === t || nt.tag.toLowerCase().startsWith(`${t}/`))) {
        return group.color;
      }
    }
  }
  return '#8e929f';
}

export function GraphView({
  files,
  index,
  settings,
  onChangeSettings,
  focusPath = null,
  compact = false,
  onOpenNote,
}: GraphViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [showControls, setShowControls] = useState(false);

  const transformRef = useRef({ x: 0, y: 0, zoom: 1 });
  const hoverNodeRef = useRef<SimNode | null>(null);
  const dragNodeRef = useRef<SimNode | null>(null);
  const panStartRef = useRef<{ mx: number; my: number; ox: number; oy: number } | null>(null);
  const movedRef = useRef(false);

  const { nodes, edges } = useMemo(() => {
    const includePaths = new Set<string>();
    if (focusPath) {
      includePaths.add(focusPath);
      for (const out of index.outgoingByPath.get(focusPath) ?? []) includePaths.add(out);
      for (const inc of index.incomingByPath.get(focusPath) ?? []) includePaths.add(inc.sourcePath);
    } else {
      for (const f of files) {
        if (!settings.showAttachments && /\.(png|jpe?g|gif|webp|svg)$/i.test(f.path)) continue;
        includePaths.add(f.path);
      }
    }

    const nodeMap = new Map<string, SimNode>();
    let i = 0;
    for (const path of includePaths) {
      const outDeg = (index.outgoingByPath.get(path) ?? []).filter((t) => includePaths.has(t)).length;
      const inDeg = (index.incomingByPath.get(path) ?? []).filter((b) => includePaths.has(b.sourcePath)).length;
      const degree = outDeg + inDeg;
      if (!focusPath && !settings.showOrphans && degree === 0) continue;

      const angle = (i / Math.max(1, includePaths.size)) * Math.PI * 2;
      const r = path === focusPath ? 0 : compact ? 70 : 140;
      nodeMap.set(path, {
        id: path,
        label: getTitleFromPath(path),
        kind: 'note',
        x: Math.cos(angle) * r,
        y: Math.sin(angle) * r,
        vx: 0,
        vy: 0,
        degree,
        color: getColorForNode(path, index, settings, path === focusPath),
      });
      i++;
    }

    const edgeList: SimEdge[] = [];
    const seen = new Set<string>();
    for (const source of nodeMap.values()) {
      for (const targetPath of index.outgoingByPath.get(source.id) ?? []) {
        const target = nodeMap.get(targetPath);
        if (!target || target.id === source.id) continue;
        const key = source.id < target.id ? `${source.id}|${target.id}` : `${target.id}|${source.id}`;
        if (!seen.has(key)) {
          seen.add(key);
          edgeList.push({ source, target });
        }
      }
    }

    if (settings.showTags && !focusPath) {
      for (const [tag, notePaths] of index.tagMap) {
        const tagId = `#${tag}`;
        const tagNode: SimNode = {
          id: tagId,
          label: `#${tag}`,
          kind: 'tag',
          x: (Math.random() - 0.5) * 260,
          y: (Math.random() - 0.5) * 260,
          vx: 0,
          vy: 0,
          degree: notePaths.size,
          color: '#52b788',
        };
        nodeMap.set(tagId, tagNode);
        for (const p of notePaths) {
          const noteNode = nodeMap.get(p);
          if (noteNode) edgeList.push({ source: noteNode, target: tagNode });
        }
      }
    }

    return { nodes: Array.from(nodeMap.values()), edges: edgeList };
  }, [files, index, settings, focusPath, compact]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = wrap.clientWidth || 300;
    let height = wrap.clientHeight || 240;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = wrap.clientWidth || 300;
      height = wrap.clientHeight || 240;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    const tick = () => {
      // Force simulation step
      const repel = (compact ? settings.repelStrength * 0.75 : settings.repelStrength) * 3.8;
      const dist = compact ? settings.linkDistance * 0.78 : Math.max(settings.linkDistance, 155);

      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        // Center gravity
        a.vx -= a.x * settings.centerStrength;
        a.vy -= a.y * settings.centerStrength;

        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d2 = dx * dx + dy * dy + 1;
          const f = repel / d2;
          const d = Math.sqrt(d2);
          const fx = (dx / d) * f;
          const fy = (dy / d) * f;
          a.vx -= fx;
          a.vy -= fy;
          b.vx += fx;
          b.vy += fy;
        }
      }

      for (const e of edges) {
        const dx = e.target.x - e.source.x;
        const dy = e.target.y - e.source.y;
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        const force = (d - dist) * settings.linkStrength;
        const fx = (dx / d) * force;
        const fy = (dy / d) * force;
        e.source.vx += fx;
        e.source.vy += fy;
        e.target.vx -= fx;
        e.target.vy -= fy;
      }

      for (const n of nodes) {
        if (dragNodeRef.current === n) continue;
        n.vx *= 0.84;
        n.vy *= 0.84;
        n.x += n.vx;
        n.y += n.vy;
      }

      // Render frame
      const cs = getComputedStyle(document.documentElement);
      const textColor = cs.getPropertyValue('--text-normal').trim() || '#dcddde';
      const mutedColor = cs.getPropertyValue('--text-muted').trim() || '#999999';
      const accent = cs.getPropertyValue('--interactive-accent').trim() || '#7c3aed';

      ctx.clearRect(0, 0, width, height);
      ctx.save();
      ctx.translate(width / 2 + transformRef.current.x, height / 2 + transformRef.current.y);
      ctx.scale(transformRef.current.zoom, transformRef.current.zoom);

      const hovered = hoverNodeRef.current;
      const connected = new Set<string>();
      if (hovered) {
        connected.add(hovered.id);
        for (const e of edges) {
          if (e.source === hovered) connected.add(e.target.id);
          if (e.target === hovered) connected.add(e.source.id);
        }
      }

      // Draw edges
      for (const e of edges) {
        const active = !hovered || e.source === hovered || e.target === hovered;
        ctx.beginPath();
        ctx.moveTo(e.source.x, e.source.y);
        ctx.lineTo(e.target.x, e.target.y);
        ctx.strokeStyle = hovered && active ? accent : 'rgba(148,163,184,0.28)';
        ctx.lineWidth = hovered && active ? 1.5 : 1;
        ctx.globalAlpha = active ? 1 : 0.2;
        ctx.stroke();
      }

      // Draw nodes
      ctx.textAlign = 'center';
      ctx.font = compact
        ? '10px "Plus Jakarta Sans", sans-serif'
        : '11.5px "Plus Jakarta Sans", sans-serif';

      for (const n of nodes) {
        const isHighlighted = !hovered || connected.has(n.id);
        const radius =
          (compact ? 4 : settings.nodeSize) + Math.min(7, n.degree * 1.15) * (compact ? 0.6 : 1);

        ctx.globalAlpha = isHighlighted ? 1 : 0.22;
        ctx.beginPath();
        ctx.arc(n.x, n.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = hovered === n ? accent : n.color;
        ctx.fill();

        if (!compact || hovered === n || n.id === focusPath || transformRef.current.zoom > 0.9) {
          ctx.fillStyle = hovered === n || n.id === focusPath ? textColor : mutedColor;
          ctx.fillText(n.label, n.x, n.y + radius + (compact ? 11 : 14));
        }
      }

      ctx.restore();
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [nodes, edges, settings, compact, focusPath]);

  const toWorld = (clientX: number, clientY: number) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const sx = clientX - rect.left - rect.width / 2 - transformRef.current.x;
    const sy = clientY - rect.top - rect.height / 2 - transformRef.current.y;
    return {
      x: sx / transformRef.current.zoom,
      y: sy / transformRef.current.zoom,
    };
  };

  const hitTest = (wx: number, wy: number): SimNode | null => {
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i];
      const r = (compact ? 6 : settings.nodeSize + 5) + Math.min(7, n.degree);
      if (Math.hypot(n.x - wx, n.y - wy) <= r) return n;
    }
    return null;
  };

  return (
    <div
      ref={wrapRef}
      data-testid={focusPath ? 'local-graph' : 'global-graph'}
      className="relative h-full w-full overflow-hidden bg-[var(--background-primary)]"
    >
      <canvas
        ref={canvasRef}
        className="block h-full w-full cursor-grab active:cursor-grabbing"
        onPointerDown={(e) => {
          movedRef.current = false;
          const pt = toWorld(e.clientX, e.clientY);
          const hit = hitTest(pt.x, pt.y);
          if (hit) {
            dragNodeRef.current = hit;
          } else {
            panStartRef.current = {
              mx: e.clientX,
              my: e.clientY,
              ox: transformRef.current.x,
              oy: transformRef.current.y,
            };
          }
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const pt = toWorld(e.clientX, e.clientY);
          if (dragNodeRef.current) {
            movedRef.current = true;
            dragNodeRef.current.x = pt.x;
            dragNodeRef.current.y = pt.y;
            dragNodeRef.current.vx = 0;
            dragNodeRef.current.vy = 0;
          } else if (panStartRef.current) {
            movedRef.current = true;
            transformRef.current.x = panStartRef.current.ox + (e.clientX - panStartRef.current.mx);
            transformRef.current.y = panStartRef.current.oy + (e.clientY - panStartRef.current.my);
          } else {
            hoverNodeRef.current = hitTest(pt.x, pt.y);
          }
        }}
        onPointerUp={() => {
          const clicked = !movedRef.current ? dragNodeRef.current : null;
          dragNodeRef.current = null;
          panStartRef.current = null;
          if (clicked && clicked.kind === 'note') {
            onOpenNote(clicked.id);
          }
        }}
        onWheel={(e) => {
          const factor = e.deltaY < 0 ? 1.1 : 0.9;
          transformRef.current.zoom = Math.max(0.35, Math.min(3.0, transformRef.current.zoom * factor));
        }}
      />

      {!compact && (
        <>
          <div className="pointer-events-none absolute left-4 top-3 font-mono text-[11px] tabular-nums text-[var(--text-faint)]">
            {nodes.length} nodes · {edges.length} links
          </div>
          <button
            type="button"
            onClick={() => setShowControls((v) => !v)}
            aria-label="Toggle graph controls"
            className="absolute right-4 top-3 flex items-center gap-1.5 rounded border border-[var(--background-modifier-border)] bg-[var(--background-secondary)] px-2.5 py-1 text-[12px] text-[var(--text-normal)] hover:bg-[var(--background-modifier-hover)]"
          >
            <SlidersHorizontal size={13} />
            <span>Display</span>
          </button>
          {showControls && (
            <div className="absolute right-4 top-12 w-60 space-y-3 rounded-md border border-[var(--background-modifier-border)] bg-[var(--background-secondary)] p-3.5 text-[12px] shadow-xl">
              <div className="space-y-1.5">
                <label className="flex items-center justify-between text-[var(--text-normal)]">
                  <span>Show orphans</span>
                  <input
                    type="checkbox"
                    checked={settings.showOrphans}
                    onChange={(e) => onChangeSettings({ ...settings, showOrphans: e.target.checked })}
                    className="accent-[var(--interactive-accent)]"
                  />
                </label>
                <label className="flex items-center justify-between text-[var(--text-normal)]">
                  <span>Show tags</span>
                  <input
                    type="checkbox"
                    checked={settings.showTags}
                    onChange={(e) => onChangeSettings({ ...settings, showTags: e.target.checked })}
                    className="accent-[var(--interactive-accent)]"
                  />
                </label>
              </div>
              <div className="space-y-2 border-t border-[var(--background-modifier-border)] pt-2.5">
                <label className="block">
                  <span className="flex justify-between text-[var(--text-muted)]">
                    <span>Repel force</span>
                    <span className="font-mono tabular-nums">{settings.repelStrength}</span>
                  </span>
                  <input
                    type="range"
                    min={120}
                    max={900}
                    step={20}
                    value={settings.repelStrength}
                    onChange={(e) =>
                      onChangeSettings({ ...settings, repelStrength: Number(e.target.value) })
                    }
                    className="mt-1 w-full accent-[var(--interactive-accent)]"
                  />
                </label>
                <label className="block">
                  <span className="flex justify-between text-[var(--text-muted)]">
                    <span>Link distance</span>
                    <span className="font-mono tabular-nums">{settings.linkDistance}</span>
                  </span>
                  <input
                    type="range"
                    min={50}
                    max={240}
                    step={5}
                    value={settings.linkDistance}
                    onChange={(e) =>
                      onChangeSettings({ ...settings, linkDistance: Number(e.target.value) })
                    }
                    className="mt-1 w-full accent-[var(--interactive-accent)]"
                  />
                </label>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
