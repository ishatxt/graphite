import type { EditorMode, PaneLeaf, PaneNode, TabViewType, WorkspaceTab } from '../types/graphite';
import { getTitleFromPath, isCanvasPath } from './parser';

let seq = 1;
export function nextId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${(seq++).toString(36)}`;
}

export function createTab(
  path: string,
  options?: { type?: TabViewType; title?: string; mode?: EditorMode; pinned?: boolean }
): WorkspaceTab {
  const type: TabViewType =
    options?.type ?? (path === '__graph__' ? 'graph' : isCanvasPath(path) ? 'canvas' : 'note');
  const title =
    options?.title ?? (path === '__graph__' ? 'Graph view' : getTitleFromPath(path));
  return {
    id: nextId('tab'),
    type,
    path,
    title,
    pinned: options?.pinned ?? false,
    mode: options?.mode ?? 'live',
    history: [path],
    historyIndex: 0,
  };
}

export function createLeaf(tabs: WorkspaceTab[] = [], activeTabId?: string | null): PaneLeaf {
  return {
    type: 'leaf',
    id: nextId('pane'),
    tabs,
    activeTabId: activeTabId ?? tabs[0]?.id ?? null,
    linkedScroll: false,
  };
}

export function findLeaf(root: PaneNode, leafId: string): PaneLeaf | null {
  if (root.type === 'leaf') {
    return root.id === leafId ? root : null;
  }
  return findLeaf(root.first, leafId) ?? findLeaf(root.second, leafId);
}

export function getAllLeaves(root: PaneNode): PaneLeaf[] {
  if (root.type === 'leaf') return [root];
  return [...getAllLeaves(root.first), ...getAllLeaves(root.second)];
}

export function updateLeaf(
  root: PaneNode,
  leafId: string,
  updater: (leaf: PaneLeaf) => PaneLeaf
): PaneNode {
  if (root.type === 'leaf') {
    return root.id === leafId ? updater(root) : root;
  }
  return {
    ...root,
    first: updateLeaf(root.first, leafId, updater),
    second: updateLeaf(root.second, leafId, updater),
  };
}

export function splitPane(
  root: PaneNode,
  leafId: string,
  direction: 'horizontal' | 'vertical',
  newTab?: WorkspaceTab
): { root: PaneNode; newLeafId: string } {
  const newLeaf = createLeaf(newTab ? [newTab] : []);
  const transform = (node: PaneNode): PaneNode => {
    if (node.type === 'leaf') {
      if (node.id !== leafId) return node;
      return {
        type: 'split',
        id: nextId('split'),
        direction,
        ratio: 0.5,
        first: node,
        second: newLeaf,
      };
    }
    return {
      ...node,
      first: transform(node.first),
      second: transform(node.second),
    };
  };
  return { root: transform(root), newLeafId: newLeaf.id };
}

export function removeEmptyLeaf(root: PaneNode, leafId: string): PaneNode {
  if (root.type === 'leaf') return root;
  if (root.first.type === 'leaf' && root.first.id === leafId) {
    return root.second;
  }
  if (root.second.type === 'leaf' && root.second.id === leafId) {
    return root.first;
  }
  return {
    ...root,
    first: removeEmptyLeaf(root.first, leafId),
    second: removeEmptyLeaf(root.second, leafId),
  };
}

export function updateSplitRatio(root: PaneNode, splitId: string, ratio: number): PaneNode {
  if (root.type === 'leaf') return root;
  const clamped = Math.max(0.18, Math.min(0.82, ratio));
  if (root.id === splitId) {
    return { ...root, ratio: clamped };
  }
  return {
    ...root,
    first: updateSplitRatio(root.first, splitId, clamped),
    second: updateSplitRatio(root.second, splitId, clamped),
  };
}

export function openPathInLeaf(
  root: PaneNode,
  leafId: string,
  path: string,
  options?: { newTab?: boolean; defaultMode?: EditorMode; scrollLine?: number }
): { root: PaneNode; tabId: string } {
  const leaf = findLeaf(root, leafId) ?? getAllLeaves(root)[0];
  const existing = leaf.tabs.find((t) => t.path === path);

  if (existing && !options?.newTab) {
    const updatedRoot = updateLeaf(root, leaf.id, (l) => ({
      ...l,
      activeTabId: existing.id,
      tabs: l.tabs.map((t) =>
        t.id === existing.id ? { ...t, scrollLine: options?.scrollLine } : t
      ),
    }));
    return { root: updatedRoot, tabId: existing.id };
  }

  const activeTab = leaf.tabs.find((t) => t.id === leaf.activeTabId);
  if (activeTab && !activeTab.pinned && !options?.newTab && activeTab.type !== 'graph') {
    const newType: TabViewType =
      path === '__graph__' ? 'graph' : isCanvasPath(path) ? 'canvas' : 'note';
    const nextHistory = activeTab.history.slice(0, activeTab.historyIndex + 1);
    if (nextHistory[nextHistory.length - 1] !== path) {
      nextHistory.push(path);
    }
    const updatedTab: WorkspaceTab = {
      ...activeTab,
      type: newType,
      path,
      title: path === '__graph__' ? 'Graph view' : getTitleFromPath(path),
      mode: options?.defaultMode ?? activeTab.mode,
      history: nextHistory,
      historyIndex: nextHistory.length - 1,
      scrollLine: options?.scrollLine,
    };
    const updatedRoot = updateLeaf(root, leaf.id, (l) => ({
      ...l,
      tabs: l.tabs.map((t) => (t.id === activeTab.id ? updatedTab : t)),
    }));
    return { root: updatedRoot, tabId: activeTab.id };
  }

  const created = createTab(path, { mode: options?.defaultMode });
  created.scrollLine = options?.scrollLine;
  const updatedRoot = updateLeaf(root, leaf.id, (l) => ({
    ...l,
    tabs: [...l.tabs, created],
    activeTabId: created.id,
  }));
  return { root: updatedRoot, tabId: created.id };
}

export function closeTabInLeaf(root: PaneNode, leafId: string, tabId: string): PaneNode {
  const leaf = findLeaf(root, leafId);
  if (!leaf) return root;
  const idx = leaf.tabs.findIndex((t) => t.id === tabId);
  if (idx === -1) return root;

  const remaining = leaf.tabs.filter((t) => t.id !== tabId);
  if (remaining.length === 0 && getAllLeaves(root).length > 1) {
    return removeEmptyLeaf(root, leafId);
  }
  const nextActive =
    leaf.activeTabId === tabId
      ? remaining[Math.min(idx, remaining.length - 1)]?.id ?? null
      : leaf.activeTabId;

  return updateLeaf(root, leafId, (l) => ({
    ...l,
    tabs: remaining,
    activeTabId: nextActive,
  }));
}

export function updateTabsForPathRename(
  root: PaneNode,
  oldPath: string,
  newPath: string
): PaneNode {
  if (root.type === 'leaf') {
    return {
      ...root,
      tabs: root.tabs.map((t) =>
        t.path === oldPath
          ? {
              ...t,
              path: newPath,
              title: getTitleFromPath(newPath),
              history: t.history.map((h) => (h === oldPath ? newPath : h)),
            }
          : {
              ...t,
              history: t.history.map((h) => (h === oldPath ? newPath : h)),
            }
      ),
    };
  }
  return {
    ...root,
    first: updateTabsForPathRename(root.first, oldPath, newPath),
    second: updateTabsForPathRename(root.second, oldPath, newPath),
  };
}

export function removeTabsForDeletedPath(root: PaneNode, deletedPath: string): PaneNode {
  let next = root;
  for (const leaf of getAllLeaves(root)) {
    for (const tab of leaf.tabs) {
      if (tab.path === deletedPath) {
        next = closeTabInLeaf(next, leaf.id, tab.id);
      }
    }
  }
  return next;
}
