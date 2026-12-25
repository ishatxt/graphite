import type { CanvasDocument, CanvasEdge, CanvasNode, CanvasSide } from '../types/graphite';

export const CANVAS_PRESET_COLORS: Record<string, string> = {
  '1': '#e05a6d', // red
  '2': '#e58e4c', // orange
  '3': '#d9b543', // yellow
  '4': '#52b788', // green
  '5': '#4ea8de', // cyan
  '6': '#9b72f2', // purple
};

export function parseCanvasDocument(raw: string): CanvasDocument {
  try {
    const parsed = JSON.parse(raw);
    const nodes: CanvasNode[] = Array.isArray(parsed?.nodes) ? parsed.nodes : [];
    const edges: CanvasEdge[] = Array.isArray(parsed?.edges) ? parsed.edges : [];
    return { nodes, edges };
  } catch {
    return { nodes: [], edges: [] };
  }
}

export function serializeCanvasDocument(doc: CanvasDocument): string {
  return JSON.stringify(
    {
      nodes: doc.nodes.map((n) => ({ ...n })),
      edges: doc.edges.map((e) => ({ ...e })),
    },
    null,
    2
  );
}

export function resolveCanvasColor(color?: string): string | null {
  if (!color) return null;
  return CANVAS_PRESET_COLORS[color] ?? color;
}

export function getNodeAnchorPoint(
  node: CanvasNode,
  side: CanvasSide
): { x: number; y: number } {
  switch (side) {
    case 'top':
      return { x: node.x + node.width / 2, y: node.y };
    case 'bottom':
      return { x: node.x + node.width / 2, y: node.y + node.height };
    case 'left':
      return { x: node.x, y: node.y + node.height / 2 };
    case 'right':
      return { x: node.x + node.width, y: node.y + node.height / 2 };
  }
}

export function buildBezierEdgePath(
  from: { x: number; y: number },
  fromSide: CanvasSide,
  to: { x: number; y: number },
  toSide: CanvasSide
): string {
  const dx = Math.abs(to.x - from.x);
  const dy = Math.abs(to.y - from.y);
  const dist = Math.max(50, Math.min(180, Math.hypot(dx, dy) * 0.45));

  const offset = (p: { x: number; y: number }, s: CanvasSide) => {
    switch (s) {
      case 'top':
        return { x: p.x, y: p.y - dist };
      case 'bottom':
        return { x: p.x, y: p.y + dist };
      case 'left':
        return { x: p.x - dist, y: p.y };
      case 'right':
        return { x: p.x + dist, y: p.y };
    }
  };

  const c1 = offset(from, fromSide);
  const c2 = offset(to, toSide);
  return `M ${from.x} ${from.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${to.x} ${to.y}`;
}

export function computeBestSides(
  source: CanvasNode,
  target: CanvasNode
): { fromSide: CanvasSide; toSide: CanvasSide } {
  const sx = source.x + source.width / 2;
  const sy = source.y + source.height / 2;
  const tx = target.x + target.width / 2;
  const ty = target.y + target.height / 2;
  const dx = tx - sx;
  const dy = ty - sy;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0
      ? { fromSide: 'right', toSide: 'left' }
      : { fromSide: 'left', toSide: 'right' };
  }
  return dy >= 0
    ? { fromSide: 'bottom', toSide: 'top' }
    : { fromSide: 'top', toSide: 'bottom' };
}
