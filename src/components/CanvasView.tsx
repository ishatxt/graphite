import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  Maximize2,
  Minus,
  Plus,
  StickyNote,
  Trash2,
  Link2,
} from 'lucide-react';
import {
  buildBezierEdgePath,
  CANVAS_PRESET_COLORS,
  computeBestSides,
  getNodeAnchorPoint,
  parseCanvasDocument,
  resolveCanvasColor,
  serializeCanvasDocument,
} from '../core/canvas';
import { extractFrontmatter, getTitleFromPath } from '../core/parser';
import { nextId } from '../core/layout';
import type { CanvasDocument, CanvasEdge, CanvasNode, VaultFile } from '../types/graphite';

interface CanvasViewProps {
  path: string;
  content: string;
  files: VaultFile[];
  onChangeContent: (next: string) => void;
  onOpenNote: (path: string) => void;
}

export function CanvasView({
  content,
  files,
  onChangeContent,
  onOpenNote,
}: CanvasViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<CanvasDocument>(() => parseCanvasDocument(content));
  const [pan, setPan] = useState({ x: 400, y: 260 });
  const [zoom, setZoom] = useState(0.95);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [connectFromId, setConnectFromId] = useState<string | null>(null);
  const [showNotePicker, setShowNotePicker] = useState(false);

  const dragRef = useRef<
    | { kind: 'pan'; startX: number; startY: number; origX: number; origY: number }
    | { kind: 'node'; id: string; startX: number; startY: number; origX: number; origY: number }
    | { kind: 'resize'; id: string; startX: number; startY: number; origW: number; origH: number }
    | null
  >(null);

  useEffect(() => {
    setDoc(parseCanvasDocument(content));
  }, [content]);

  const filesByPath = useMemo(() => new Map(files.map((f) => [f.path, f])), [files]);
  const mdFiles = useMemo(() => files.filter((f) => f.path.endsWith('.md')), [files]);

  const commitDoc = useCallback(
    (updater: (prev: CanvasDocument) => CanvasDocument) => {
      setDoc((prev) => {
        const next = updater(prev);
        onChangeContent(serializeCanvasDocument(next));
        return next;
      });
    },
    [onChangeContent]
  );

  const addTextCard = () => {
    const rect = containerRef.current?.getBoundingClientRect();
    const cx = rect ? (rect.width / 2 - pan.x) / zoom - 120 : 0;
    const cy = rect ? (rect.height / 2 - pan.y) / zoom - 70 : 0;
    const node: CanvasNode = {
      id: nextId('cnode'),
      type: 'text',
      x: Math.round(cx),
      y: Math.round(cy),
      width: 240,
      height: 140,
      text: 'New card\n\nDouble-click to edit.',
    };
    commitDoc((d) => ({ ...d, nodes: [...d.nodes, node] }));
    setSelectedNodeId(node.id);
    setSelectedEdgeId(null);
  };

  const addFileCard = (filePath: string) => {
    const rect = containerRef.current?.getBoundingClientRect();
    const cx = rect ? (rect.width / 2 - pan.x) / zoom - 130 : 0;
    const cy = rect ? (rect.height / 2 - pan.y) / zoom - 75 : 0;
    const node: CanvasNode = {
      id: nextId('cnode'),
      type: 'file',
      x: Math.round(cx),
      y: Math.round(cy),
      width: 260,
      height: 150,
      file: filePath,
      color: '6',
    };
    commitDoc((d) => ({ ...d, nodes: [...d.nodes, node] }));
    setSelectedNodeId(node.id);
    setShowNotePicker(false);
  };

  const deleteSelection = () => {
    if (selectedNodeId) {
      commitDoc((d) => ({
        nodes: d.nodes.filter((n) => n.id !== selectedNodeId),
        edges: d.edges.filter(
          (e) => e.fromNode !== selectedNodeId && e.toNode !== selectedNodeId
        ),
      }));
      setSelectedNodeId(null);
    } else if (selectedEdgeId) {
      commitDoc((d) => ({
        ...d,
        edges: d.edges.filter((e) => e.id !== selectedEdgeId),
      }));
      setSelectedEdgeId(null);
    }
  };

  const setNodeColor = (colorKey: string | undefined) => {
    if (!selectedNodeId) return;
    commitDoc((d) => ({
      ...d,
      nodes: d.nodes.map((n) => (n.id === selectedNodeId ? { ...n, color: colorKey } : n)),
    }));
  };

  const fitView = () => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || doc.nodes.length === 0) {
      setPan({ x: 400, y: 260 });
      setZoom(1);
      return;
    }
    const minX = Math.min(...doc.nodes.map((n) => n.x));
    const maxX = Math.max(...doc.nodes.map((n) => n.x + n.width));
    const minY = Math.min(...doc.nodes.map((n) => n.y));
    const maxY = Math.max(...doc.nodes.map((n) => n.y + n.height));
    const w = Math.max(100, maxX - minX);
    const h = Math.max(100, maxY - minY);
    const scale = Math.max(0.35, Math.min(1.25, Math.min((rect.width - 120) / w, (rect.height - 120) / h)));
    setZoom(scale);
    setPan({
      x: rect.width / 2 - ((minX + maxX) / 2) * scale,
      y: rect.height / 2 - ((minY + maxY) / 2) * scale,
    });
  };

  useEffect(() => {
    fitView();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    if (d.kind === 'pan') {
      setPan({ x: d.origX + (e.clientX - d.startX), y: d.origY + (e.clientY - d.startY) });
    } else if (d.kind === 'node') {
      const dx = (e.clientX - d.startX) / zoom;
      const dy = (e.clientY - d.startY) / zoom;
      setDoc((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) =>
          n.id === d.id ? { ...n, x: Math.round(d.origX + dx), y: Math.round(d.origY + dy) } : n
        ),
      }));
    } else if (d.kind === 'resize') {
      const dw = (e.clientX - d.startX) / zoom;
      const dh = (e.clientY - d.startY) / zoom;
      setDoc((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) =>
          n.id === d.id
            ? {
                ...n,
                width: Math.max(160, Math.round(d.origW + dw)),
                height: Math.max(90, Math.round(d.origH + dh)),
              }
            : n
        ),
      }));
    }
  };

  const handlePointerUp = () => {
    const d = dragRef.current;
    dragRef.current = null;
    if (d && (d.kind === 'node' || d.kind === 'resize')) {
      onChangeContent(serializeCanvasDocument(doc));
    }
  };

  const handleNodeClickForConnect = (nodeId: string) => {
    if (!connectFromId) return;
    if (connectFromId === nodeId) {
      setConnectFromId(null);
      return;
    }
    const source = doc.nodes.find((n) => n.id === connectFromId);
    const target = doc.nodes.find((n) => n.id === nodeId);
    if (source && target) {
      const { fromSide, toSide } = computeBestSides(source, target);
      const edge: CanvasEdge = {
        id: nextId('cedge'),
        fromNode: source.id,
        fromSide,
        toNode: target.id,
        toSide,
        toEnd: 'arrow',
      };
      commitDoc((d) => ({ ...d, edges: [...d.edges, edge] }));
    }
    setConnectFromId(null);
  };

  const selectedNode = doc.nodes.find((n) => n.id === selectedNodeId);

  return (
    <div
      ref={containerRef}
      data-testid="infinite-canvas"
      className="relative h-full w-full overflow-hidden select-none bg-[var(--background-primary)]"
      style={{
        backgroundImage: 'radial-gradient(rgba(148,163,184,0.16) 1px, transparent 1px)',
        backgroundSize: `${24 * zoom}px ${24 * zoom}px`,
        backgroundPosition: `${pan.x}px ${pan.y}px`,
      }}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget || (e.target as HTMLElement).dataset.canvasBg === 'true') {
          setSelectedNodeId(null);
          setSelectedEdgeId(null);
          setEditingNodeId(null);
          setConnectFromId(null);
          dragRef.current = {
            kind: 'pan',
            startX: e.clientX,
            startY: e.clientY,
            origX: pan.x,
            origY: pan.y,
          };
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }
      }}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onWheel={(e) => {
        if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > 0) {
          const factor = e.deltaY < 0 ? 1.08 : 0.92;
          setZoom((z) => Math.max(0.25, Math.min(2.2, z * factor)));
        }
      }}
    >
      {/* Transformed Infinite Surface */}
      <div
        data-canvas-bg="true"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: '0 0',
        }}
        className="absolute left-0 top-0 h-full w-full"
      >
        {/* Edges Layer */}
        <svg
          className="pointer-events-none absolute left-0 top-0 overflow-visible"
          width="1"
          height="1"
        >
          <defs>
            <marker
              id="graphite-arrow"
              markerWidth="9"
              markerHeight="9"
              refX="7"
              refY="4.5"
              orient="auto"
            >
              <path d="M 0 0 L 9 4.5 L 0 9 z" fill="var(--text-muted)" />
            </marker>
          </defs>
          {doc.edges.map((edge) => {
            const fromNode = doc.nodes.find((n) => n.id === edge.fromNode);
            const toNode = doc.nodes.find((n) => n.id === edge.toNode);
            if (!fromNode || !toNode) return null;
            const p1 = getNodeAnchorPoint(fromNode, edge.fromSide);
            const p2 = getNodeAnchorPoint(toNode, edge.toSide);
            const d = buildBezierEdgePath(p1, edge.fromSide, p2, edge.toSide);
            const isSelected = edge.id === selectedEdgeId;
            const mx = (p1.x + p2.x) / 2;
            const my = (p1.y + p2.y) / 2;

            return (
              <g key={edge.id} className="pointer-events-auto cursor-pointer">
                <path
                  d={d}
                  fill="none"
                  stroke="transparent"
                  strokeWidth="14"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedEdgeId(edge.id);
                    setSelectedNodeId(null);
                  }}
                />
                <path
                  d={d}
                  fill="none"
                  stroke={isSelected ? 'var(--interactive-accent)' : resolveCanvasColor(edge.color) ?? 'var(--text-muted)'}
                  strokeWidth={isSelected ? 2.5 : 1.7}
                  markerEnd={edge.toEnd !== 'none' ? 'url(#graphite-arrow)' : undefined}
                />
                {edge.label && (
                  <text
                    x={mx}
                    y={my - 6}
                    textAnchor="middle"
                    fill="var(--text-muted)"
                    fontSize="11"
                    className="font-mono"
                  >
                    {edge.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        {/* Nodes Layer */}
        {doc.nodes.map((node) => {
          const accent = resolveCanvasColor(node.color);
          const isSelected = node.id === selectedNodeId;
          const isConnectSource = node.id === connectFromId;
          const fileObj = node.file ? filesByPath.get(node.file) : undefined;
          const isEditing = editingNodeId === node.id;

          return (
            <div
              key={node.id}
              style={{
                left: node.x,
                top: node.y,
                width: node.width,
                height: node.height,
                borderColor: isSelected || isConnectSource
                  ? 'var(--interactive-accent)'
                  : accent ?? 'var(--background-modifier-border)',
                backgroundColor: accent
                  ? `color-mix(in srgb, ${accent} 10%, var(--background-secondary))`
                  : 'var(--background-secondary)',
              }}
              onPointerDown={(e) => {
                if ((e.target as HTMLElement).dataset.noDrag === 'true') return;
                e.stopPropagation();
                if (connectFromId) {
                  handleNodeClickForConnect(node.id);
                  return;
                }
                setSelectedNodeId(node.id);
                setSelectedEdgeId(null);
                dragRef.current = {
                  kind: 'node',
                  id: node.id,
                  startX: e.clientX,
                  startY: e.clientY,
                  origX: node.x,
                  origY: node.y,
                };
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                if (node.type === 'text') setEditingNodeId(node.id);
                else if (node.file && filesByPath.has(node.file)) onOpenNote(node.file);
              }}
              className="absolute flex flex-col overflow-hidden rounded-md border shadow-md"
            >
              {node.type === 'file' ? (
                <>
                  <div className="flex items-center justify-between gap-2 border-b border-[var(--background-modifier-border)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-normal)]">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <FileText size={12.5} className="shrink-0 text-[var(--text-muted)]" />
                      <span className="truncate">{node.file ? getTitleFromPath(node.file) : 'Note'}</span>
                    </span>
                    {node.file && (
                      <button
                        type="button"
                        data-no-drag="true"
                        onClick={() => onOpenNote(node.file!)}
                        className="shrink-0 text-[11px] text-[var(--text-accent)] hover:underline"
                      >
                        Open
                      </button>
                    )}
                  </div>
                  <div className="flex-1 overflow-hidden p-3 text-[11.5px] leading-relaxed text-[var(--text-muted)]">
                    {fileObj
                      ? extractFrontmatter(fileObj.content).body.trim().slice(0, 260)
                      : 'Missing note file'}
                  </div>
                </>
              ) : isEditing ? (
                <textarea
                  data-no-drag="true"
                  autoFocus
                  value={node.text ?? ''}
                  onChange={(e) =>
                    setDoc((prev) => ({
                      ...prev,
                      nodes: prev.nodes.map((n) =>
                        n.id === node.id ? { ...n, text: e.target.value } : n
                      ),
                    }))
                  }
                  onBlur={() => {
                    setEditingNodeId(null);
                    onChangeContent(serializeCanvasDocument(doc));
                  }}
                  className="h-full w-full resize-none bg-transparent p-3 text-[12.5px] leading-relaxed text-[var(--text-normal)] focus:outline-none"
                />
              ) : (
                <div className="flex-1 overflow-hidden whitespace-pre-wrap p-3 text-[12.5px] leading-relaxed text-[var(--text-normal)]">
                  {node.text || 'Double-click to edit'}
                </div>
              )}

              {/* Resize handle */}
              <div
                data-no-drag="true"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  dragRef.current = {
                    kind: 'resize',
                    id: node.id,
                    startX: e.clientX,
                    startY: e.clientY,
                    origW: node.width,
                    origH: node.height,
                  };
                }}
                className="absolute bottom-0 right-0 h-3.5 w-3.5 cursor-nwse-resize"
                title="Drag to resize"
              />
            </div>
          );
        })}
      </div>

      {/* Canvas Toolbar */}
      <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-md border border-[var(--background-modifier-border)] bg-[var(--background-secondary)] px-2 py-1 shadow-xl">
        <button
          type="button"
          onClick={addTextCard}
          className="flex items-center gap-1.5 rounded px-2 py-1 text-[12px] text-[var(--text-normal)] hover:bg-[var(--background-modifier-hover)] whitespace-nowrap"
        >
          <StickyNote size={13} />
          <span>Add card</span>
        </button>
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowNotePicker((v) => !v)}
            className="flex items-center gap-1.5 rounded px-2 py-1 text-[12px] text-[var(--text-normal)] hover:bg-[var(--background-modifier-hover)] whitespace-nowrap"
          >
            <FileText size={13} />
            <span>Add note</span>
          </button>
          {showNotePicker && (
            <div className="absolute bottom-9 left-0 z-20 max-h-56 w-56 overflow-y-auto rounded-md border border-[var(--background-modifier-border)] bg-[var(--background-secondary)] p-1 shadow-2xl">
              {mdFiles.map((f) => (
                <button
                  key={f.path}
                  type="button"
                  onClick={() => addFileCard(f.path)}
                  className="block w-full truncate rounded px-2 py-1.5 text-left text-[12px] text-[var(--text-normal)] hover:bg-[var(--background-modifier-hover)]"
                >
                  {getTitleFromPath(f.path)}
                </button>
              ))}
            </div>
          )}
        </div>
        {selectedNode && (
          <>
            <div className="mx-1 h-4 w-px bg-[var(--background-modifier-border)]" />
            <button
              type="button"
              onClick={() => setConnectFromId(connectFromId === selectedNode.id ? null : selectedNode.id)}
              className={`flex items-center gap-1 rounded px-2 py-1 text-[12px] whitespace-nowrap ${
                connectFromId === selectedNode.id
                  ? 'bg-[var(--interactive-accent)] text-[var(--text-on-accent)]'
                  : 'text-[var(--text-normal)] hover:bg-[var(--background-modifier-hover)]'
              }`}
            >
              <Link2 size={13} />
              <span>{connectFromId === selectedNode.id ? 'Pick target…' : 'Connect'}</span>
            </button>
            <div className="flex items-center gap-1 px-1">
              {Object.entries(CANVAS_PRESET_COLORS).map(([k, hex]) => (
                <button
                  key={k}
                  type="button"
                  aria-label={`Set card color ${k}`}
                  onClick={() => setNodeColor(selectedNode.color === k ? undefined : k)}
                  style={{ backgroundColor: hex }}
                  className={`h-3.5 w-3.5 rounded-full border ${
                    selectedNode.color === k ? 'border-white scale-110' : 'border-transparent'
                  }`}
                />
              ))}
            </div>
          </>
        )}
        {(selectedNodeId || selectedEdgeId) && (
          <button
            type="button"
            aria-label="Delete selected canvas item"
            onClick={deleteSelection}
            className="rounded p-1.5 text-[var(--text-error)] hover:bg-[rgba(248,113,113,0.12)]"
          >
            <Trash2 size={13} />
          </button>
        )}
      </div>

      {/* Zoom Controls */}
      <div className="absolute right-4 top-4 flex items-center gap-1 rounded-md border border-[var(--background-modifier-border)] bg-[var(--background-secondary)] px-1.5 py-1 shadow-md">
        <button
          type="button"
          aria-label="Zoom out"
          onClick={() => setZoom((z) => Math.max(0.25, z * 0.85))}
          className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)] hover:text-[var(--text-normal)]"
        >
          <Minus size={13} />
        </button>
        <span className="min-w-[42px] text-center font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          aria-label="Zoom in"
          onClick={() => setZoom((z) => Math.min(2.2, z * 1.15))}
          className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)] hover:text-[var(--text-normal)]"
        >
          <Plus size={13} />
        </button>
        <button
          type="button"
          aria-label="Fit canvas to view"
          onClick={fitView}
          className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)] hover:text-[var(--text-normal)]"
        >
          <Maximize2 size={13} />
        </button>
      </div>
    </div>
  );
}
