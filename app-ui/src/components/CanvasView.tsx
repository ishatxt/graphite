import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FileText,
  FolderPlus,
  Link2,
  Maximize2,
  Plus,
  Trash2,
} from "lucide-react";
import { api } from "../lib/ipc";
import type { CanvasDoc, CanvasEdge, CanvasNode, NoteMeta } from "../types";

const GRID_SIZE = 16;
const SAVE_DEBOUNCE_MS = 350;

interface CanvasViewProps {
  relPath: string;
  notes: NoteMeta[];
  onOpenNote: (path: string) => void;
  onNotice: (msg: string) => void;
}

interface Palette {
  bg: string;
  grid: string;
  cardBg: string;
  groupBg: string;
  border: string;
  borderStrong: string;
  accent: string;
  text: string;
  textMuted: string;
}

function readPalette(): Palette {
  const s = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => s.getPropertyValue(name).trim() || fallback;
  return {
    bg: v("--bg-graph", "#1a1a1a"),
    grid: v("--border", "#363636"),
    cardBg: v("--bg-sidebar", "#262626"),
    groupBg: v("--bg-ribbon", "#202020"),
    border: v("--border", "#363636"),
    borderStrong: v("--border-strong", "#4a4a4a"),
    accent: v("--accent", "#a882ff"),
    text: v("--text", "#dcddde"),
    textMuted: v("--text-muted", "#999999"),
  };
}

function snap(val: number): number {
  return Math.round(val / GRID_SIZE) * GRID_SIZE;
}

function anchorPoint(node: CanvasNode, targetX: number, targetY: number): { x: number; y: number } {
  const cx = node.x + node.width / 2;
  const cy = node.y + node.height / 2;
  const dx = targetX - cx;
  const dy = targetY - cy;
  if (Math.abs(dx) * node.height > Math.abs(dy) * node.width) {
    return dx >= 0 ? { x: node.x + node.width, y: cy } : { x: node.x, y: cy };
  }
  return dy >= 0 ? { x: cx, y: node.y + node.height } : { x: cx, y: node.y };
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number): string[] {
  const paragraphs = text.split("\n");
  const lines: string[] = [];
  for (const para of paragraphs) {
    if (lines.length >= maxLines) break;
    if (!para) {
      lines.push("");
      continue;
    }
    const words = para.split(" ");
    let cur = "";
    for (const w of words) {
      const test = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(test).width > maxW && cur) {
        lines.push(cur);
        cur = w;
        if (lines.length >= maxLines) break;
      } else {
        cur = test;
      }
    }
    if (cur && lines.length < maxLines) lines.push(cur);
  }
  return lines;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function parseCanvasJson(raw: string): CanvasDoc {
  try {
    const parsed = JSON.parse(raw) as Partial<CanvasDoc>;
    return {
      nodes: Array.isArray(parsed.nodes) ? parsed.nodes : [],
      edges: Array.isArray(parsed.edges) ? parsed.edges : [],
    };
  } catch {
    return { nodes: [], edges: [] };
  }
}

export const CanvasView = memo(function CanvasView({
  relPath,
  notes,
  onOpenNote,
  onNotice,
}: CanvasViewProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const docRef = useRef<CanvasDoc>({ nodes: [], edges: [] });
  const cameraRef = useRef({ x: 0, y: 0, zoom: 1 });
  const paletteRef = useRef<Palette>(readPalette());
  const rafRef = useRef<number | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const selectedIdRef = useRef<string | null>(null);
  const connectFromRef = useRef<string | null>(null);
  const dragRef = useRef<
    | { kind: "pan"; startX: number; startY: number; camX: number; camY: number }
    | { kind: "node"; id: string; startX: number; startY: number; nodeX: number; nodeY: number }
    | null
  >(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [connectMode, setConnectMode] = useState(false);
  const [notePickerOpen, setNotePickerOpen] = useState(false);
  const [noteFilter, setNoteFilter] = useState("");
  const [editing, setEditing] = useState<{
    id: string;
    value: string;
    x: number;
    y: number;
    width: number;
    height: number;
    isGroup: boolean;
  } | null>(null);

  const editingRef = useRef(editing);
  editingRef.current = editing;
  const connectModeRef = useRef(connectMode);
  connectModeRef.current = connectMode;
  const openNoteRef = useRef(onOpenNote);
  openNoteRef.current = onOpenNote;

  const scheduleDraw = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      const canvas = canvasRef.current;
      const wrap = wrapRef.current;
      if (!canvas || !wrap) return;

      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      if (w <= 0 || h <= 0) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const tw = Math.floor(w * dpr);
      const th = Math.floor(h * dpr);
      if (canvas.width !== tw || canvas.height !== th) {
        canvas.width = tw;
        canvas.height = th;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const pal = paletteRef.current;
      const cam = cameraRef.current;
      const doc = docRef.current;
      const sel = selectedIdRef.current;
      const fromId = connectFromRef.current;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = pal.bg;
      ctx.fillRect(0, 0, w, h);

      // Subtle dot grid in world space
      const step = GRID_SIZE * 2 * cam.zoom;
      if (step >= 14) {
        const ox = ((w / 2 + cam.x * cam.zoom) % step + step) % step;
        const oy = ((h / 2 + cam.y * cam.zoom) % step + step) % step;
        ctx.fillStyle = pal.grid;
        for (let gx = ox; gx < w; gx += step) {
          for (let gy = oy; gy < h; gy += step) {
            ctx.fillRect(gx - 0.75, gy - 0.75, 1.5, 1.5);
          }
        }
      }

      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.scale(cam.zoom, cam.zoom);
      ctx.translate(cam.x, cam.y);

      const nodeMap = new Map<string, CanvasNode>();
      for (const n of doc.nodes) nodeMap.set(n.id, n);

      // 1) Draw groups behind everything
      for (const n of doc.nodes) {
        if (n.type !== "group") continue;
        roundRectPath(ctx, n.x, n.y, n.width, n.height, 8);
        ctx.fillStyle = pal.groupBg;
        ctx.fill();
        ctx.lineWidth = n.id === sel ? 2 : 1;
        ctx.strokeStyle = n.id === sel ? pal.accent : pal.borderStrong;
        ctx.stroke();

        ctx.fillStyle = pal.textMuted;
        ctx.font = "600 12px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
        ctx.textBaseline = "top";
        ctx.fillText(n.label || "Group", n.x + 12, n.y + 8);
      }

      // 2) Batch edges in a single stroke pass
      ctx.beginPath();
      ctx.strokeStyle = pal.borderStrong;
      ctx.lineWidth = 1.6;
      const arrows: Array<{ x: number; y: number; ang: number }> = [];
      for (const e of doc.edges) {
        const a = nodeMap.get(e.fromNode);
        const b = nodeMap.get(e.toNode);
        if (!a || !b) continue;
        const bcx = b.x + b.width / 2;
        const bcy = b.y + b.height / 2;
        const acx = a.x + a.width / 2;
        const acy = a.y + a.height / 2;
        const p1 = anchorPoint(a, bcx, bcy);
        const p2 = anchorPoint(b, acx, acy);
        const mx = (p1.x + p2.x) / 2;
        ctx.moveTo(p1.x, p1.y);
        ctx.bezierCurveTo(mx, p1.y, mx, p2.y, p2.x, p2.y);
        const ang = Math.atan2(p2.y - p1.y, p2.x - mx || 0.001);
        arrows.push({ x: p2.x, y: p2.y, ang });
      }
      ctx.stroke();

      // Arrowheads
      ctx.fillStyle = pal.borderStrong;
      for (const ar of arrows) {
        const len = 8;
        ctx.beginPath();
        ctx.moveTo(ar.x, ar.y);
        ctx.lineTo(ar.x - len * Math.cos(ar.ang - 0.4), ar.y - len * Math.sin(ar.ang - 0.4));
        ctx.lineTo(ar.x - len * Math.cos(ar.ang + 0.4), ar.y - len * Math.sin(ar.ang + 0.4));
        ctx.closePath();
        ctx.fill();
      }

      // 3) Draw cards (text & linked note cards)
      for (const n of doc.nodes) {
        if (n.type === "group") continue;
        const isSel = n.id === sel || n.id === fromId;
        roundRectPath(ctx, n.x, n.y, n.width, n.height, 8);
        ctx.fillStyle = pal.cardBg;
        ctx.fill();
        ctx.lineWidth = isSel ? 2 : 1;
        ctx.strokeStyle = isSel ? pal.accent : pal.borderStrong;
        ctx.stroke();

        if (n.type === "file") {
          ctx.fillStyle = pal.accent;
          ctx.font = "600 11px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
          ctx.textBaseline = "top";
          ctx.fillText("NOTE", n.x + 12, n.y + 10);

          ctx.fillStyle = pal.text;
          ctx.font = "600 13.5px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
          const label = (n.file || "Untitled").replace(/\.md$/i, "");
          ctx.fillText(label.slice(0, 32), n.x + 12, n.y + 30);

          ctx.fillStyle = pal.textMuted;
          ctx.font = "11.5px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
          ctx.fillText("Double-click to open", n.x + 12, n.y + n.height - 24);
        } else {
          if (editingRef.current?.id === n.id) continue;
          ctx.fillStyle = pal.text;
          ctx.font = "13px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
          ctx.textBaseline = "top";
          const maxLines = Math.max(1, Math.floor((n.height - 20) / 19));
          const lines = wrapLines(ctx, n.text || "", n.width - 24, maxLines);
          for (let i = 0; i < lines.length; i++) {
            ctx.fillText(lines[i], n.x + 12, n.y + 10 + i * 19);
          }
        }
      }

      ctx.restore();
    });
  }, []);

  const scheduleSave = useCallback(() => {
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      api.saveCanvas(relPath, JSON.stringify(docRef.current, null, 2)).catch(() => {});
    }, SAVE_DEBOUNCE_MS);
  }, [relPath]);

  const flushSave = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
      api.saveCanvas(relPath, JSON.stringify(docRef.current, null, 2)).catch(() => {});
    }
  }, [relPath]);

  // Load canvas document on mount / path change
  useEffect(() => {
    let cancelled = false;
    setSelectedId(null);
    selectedIdRef.current = null;
    connectFromRef.current = null;
    setEditing(null);
    cameraRef.current = { x: 0, y: 0, zoom: 1 };

    api
      .readCanvas(relPath)
      .then((raw) => {
        if (cancelled) return;
        docRef.current = parseCanvasJson(raw);
        scheduleDraw();
      })
      .catch(() => {
        if (cancelled) return;
        docRef.current = { nodes: [], edges: [] };
        scheduleDraw();
      });

    return () => {
      cancelled = true;
      flushSave();
    };
  }, [flushSave, relPath, scheduleDraw]);

  // Watch theme changes and viewport resizes (auto-sleep between events)
  useEffect(() => {
    const mo = new MutationObserver(() => {
      paletteRef.current = readPalette();
      scheduleDraw();
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "style"] });

    const ro = new ResizeObserver(() => scheduleDraw());
    if (wrapRef.current) ro.observe(wrapRef.current);

    return () => {
      mo.disconnect();
      ro.disconnect();
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, [scheduleDraw]);

  const screenToWorld = (clientX: number, clientY: number) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const cam = cameraRef.current;
    return {
      x: (sx - rect.width / 2) / cam.zoom - cam.x,
      y: (sy - rect.height / 2) / cam.zoom - cam.y,
    };
  };

  const hitNode = (wx: number, wy: number): CanvasNode | null => {
    const nodes = docRef.current.nodes;
    // Check cards first (reverse paint order)
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i];
      if (n.type === "group") continue;
      if (wx >= n.x && wx <= n.x + n.width && wy >= n.y && wy <= n.y + n.height) {
        return n;
      }
    }
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i];
      if (n.type !== "group") continue;
      if (wx >= n.x && wx <= n.x + n.width && wy >= n.y && wy <= n.y + n.height) {
        return n;
      }
    }
    return null;
  };

  const openEditorForNode = (n: CanvasNode) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const cam = cameraRef.current;
    const left = (n.x + cam.x) * cam.zoom + rect.width / 2;
    const top = (n.y + cam.y) * cam.zoom + rect.height / 2;
    setEditing({
      id: n.id,
      value: n.type === "group" ? n.label || "" : n.text || "",
      x: left,
      y: top,
      width: Math.max(120, n.width * cam.zoom),
      height: n.type === "group" ? 34 : Math.max(60, n.height * cam.zoom),
      isGroup: n.type === "group",
    });
    scheduleDraw();
  };

  const commitEdit = () => {
    const ed = editingRef.current;
    if (!ed) return;
    const node = docRef.current.nodes.find((n) => n.id === ed.id);
    if (node) {
      if (node.type === "group") node.label = ed.value;
      else node.text = ed.value;
      scheduleSave();
    }
    setEditing(null);
    scheduleDraw();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (editingRef.current) commitEdit();
    setNotePickerOpen(false);

    const w = screenToWorld(e.clientX, e.clientY);
    const hit = e.button === 1 ? null : hitNode(w.x, w.y);

    if (hit && connectModeRef.current) {
      const fromId = connectFromRef.current;
      if (!fromId) {
        connectFromRef.current = hit.id;
        selectedIdRef.current = hit.id;
        setSelectedId(hit.id);
        onNotice("Click another card to connect");
      } else if (fromId !== hit.id) {
        const edge: CanvasEdge = { id: makeId("e"), fromNode: fromId, toNode: hit.id };
        docRef.current.edges.push(edge);
        connectFromRef.current = null;
        setConnectMode(false);
        scheduleSave();
        onNotice("Cards connected");
      }
      scheduleDraw();
      return;
    }

    if (hit) {
      selectedIdRef.current = hit.id;
      setSelectedId(hit.id);
      dragRef.current = {
        kind: "node",
        id: hit.id,
        startX: w.x,
        startY: w.y,
        nodeX: hit.x,
        nodeY: hit.y,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
      scheduleDraw();
      return;
    }

    selectedIdRef.current = null;
    setSelectedId(null);
    connectFromRef.current = null;
    dragRef.current = {
      kind: "pan",
      startX: e.clientX,
      startY: e.clientY,
      camX: cameraRef.current.x,
      camY: cameraRef.current.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    scheduleDraw();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    if (drag.kind === "pan") {
      const cam = cameraRef.current;
      cam.x = drag.camX + (e.clientX - drag.startX) / cam.zoom;
      cam.y = drag.camY + (e.clientY - drag.startY) / cam.zoom;
      scheduleDraw();
    } else {
      const w = screenToWorld(e.clientX, e.clientY);
      const node = docRef.current.nodes.find((n) => n.id === drag.id);
      if (node) {
        node.x = snap(drag.nodeX + (w.x - drag.startX));
        node.y = snap(drag.nodeY + (w.y - drag.startY));
        scheduleDraw();
      }
    }
  };

  const handlePointerUp = () => {
    if (dragRef.current?.kind === "node") {
      scheduleSave();
    }
    dragRef.current = null;
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const w = screenToWorld(e.clientX, e.clientY);
    const hit = hitNode(w.x, w.y);
    if (hit) {
      if (hit.type === "file" && hit.file) {
        openNoteRef.current(hit.file);
      } else {
        openEditorForNode(hit);
      }
      return;
    }
    const created: CanvasNode = {
      id: makeId("n"),
      type: "text",
      x: snap(w.x - 120),
      y: snap(w.y - 56),
      width: 240,
      height: 112,
      text: "New card",
    };
    docRef.current.nodes.push(created);
    selectedIdRef.current = created.id;
    setSelectedId(created.id);
    scheduleSave();
    openEditorForNode(created);
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const cam = cameraRef.current;
    const before = screenToWorld(e.clientX, e.clientY);
    const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
    cam.zoom = Math.max(0.25, Math.min(3, cam.zoom * factor));
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    cam.x = (sx - rect.width / 2) / cam.zoom - before.x;
    cam.y = (sy - rect.height / 2) / cam.zoom - before.y;
    scheduleDraw();
  };

  const addNode = (node: CanvasNode) => {
    docRef.current.nodes.push(node);
    selectedIdRef.current = node.id;
    setSelectedId(node.id);
    scheduleSave();
    scheduleDraw();
  };

  const handleAddText = () => {
    const cam = cameraRef.current;
    addNode({
      id: makeId("n"),
      type: "text",
      x: snap(-cam.x - 120),
      y: snap(-cam.y - 56),
      width: 240,
      height: 112,
      text: "New idea\n\nDouble-click to edit",
    });
  };

  const handleAddGroup = () => {
    const cam = cameraRef.current;
    addNode({
      id: makeId("g"),
      type: "group",
      x: snap(-cam.x - 200),
      y: snap(-cam.y - 140),
      width: 400,
      height: 280,
      label: "Group",
    });
  };

  const handleAddNoteCard = (notePath: string) => {
    const cam = cameraRef.current;
    addNode({
      id: makeId("f"),
      type: "file",
      x: snap(-cam.x - 120),
      y: snap(-cam.y - 48),
      width: 240,
      height: 96,
      file: notePath,
    });
    setNotePickerOpen(false);
    setNoteFilter("");
  };

  const handleDeleteSelected = () => {
    const id = selectedIdRef.current;
    if (!id) return;
    docRef.current.nodes = docRef.current.nodes.filter((n) => n.id !== id);
    docRef.current.edges = docRef.current.edges.filter((ed) => ed.fromNode !== id && ed.toNode !== id);
    selectedIdRef.current = null;
    setSelectedId(null);
    scheduleSave();
    scheduleDraw();
  };

  const handleResetView = () => {
    cameraRef.current = { x: 0, y: 0, zoom: 1 };
    scheduleDraw();
  };

  const filteredNotes = useMemo(() => {
    const q = noteFilter.trim().toLowerCase();
    const list = q ? notes.filter((n) => n.title.toLowerCase().includes(q) || n.path.toLowerCase().includes(q)) : notes;
    return list.slice(0, 20);
  }, [noteFilter, notes]);

  return (
    <div className="canvas-wrap" ref={wrapRef}>
      <canvas
        ref={canvasRef}
        className="canvas-surface"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        onWheel={handleWheel}
      />

      <div className="canvas-toolbar">
        <button className="btn" onClick={handleAddText} title="Add text card">
          <Plus size={13} /> Card
        </button>
        <button className="btn" onClick={handleAddGroup} title="Add group frame">
          <FolderPlus size={13} /> Group
        </button>
        <div style={{ position: "relative" }}>
          <button
            className="btn"
            onClick={() => setNotePickerOpen((v) => !v)}
            title="Embed linked note card"
          >
            <FileText size={13} /> Note
          </button>
          {notePickerOpen && (
            <div className="canvas-picker">
              <input
                className="canvas-picker-input"
                placeholder="Pick a note…"
                value={noteFilter}
                autoFocus
                onChange={(e) => setNoteFilter(e.target.value)}
              />
              <div className="canvas-picker-list">
                {filteredNotes.map((n) => (
                  <button
                    key={n.path}
                    className="context-item"
                    onClick={() => handleAddNoteCard(n.path)}
                  >
                    <FileText size={13} /> {n.title}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        <button
          className={`btn ${connectMode ? "btn-primary" : ""}`}
          onClick={() => {
            connectFromRef.current = null;
            setConnectMode((v) => !v);
            scheduleDraw();
          }}
          title="Click two cards to draw an arrow"
        >
          <Link2 size={13} /> Connect
        </button>
        {selectedId && (
          <button className="btn" onClick={handleDeleteSelected} title="Delete selected card">
            <Trash2 size={13} />
          </button>
        )}
        <button className="btn" onClick={handleResetView} title="Reset zoom & pan">
          <Maximize2 size={13} />
        </button>
      </div>

      {editing && (
        <textarea
          className="canvas-editor-overlay"
          style={{
            left: editing.x,
            top: editing.y,
            width: editing.width,
            height: editing.height,
          }}
          value={editing.value}
          autoFocus
          onChange={(e) => setEditing((prev) => (prev ? { ...prev, value: e.target.value } : null))}
          onBlur={commitEdit}
          onKeyDown={(e) => {
            if (e.key === "Escape") commitEdit();
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey || editing.isGroup)) {
              e.preventDefault();
              commitEdit();
            }
          }}
        />
      )}
    </div>
  );
});
