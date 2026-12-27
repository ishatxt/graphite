import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Bookmark,
  ChevronRight,
  Columns2,
  ExternalLink,
  FilePlus2,
  FileText,
  FolderOpen,
  FolderPlus,
  Pencil,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type { BookmarkEntry, LeftTab, NoteMeta, SearchHit } from "../types";
import { GraphiteLogo } from "./Ribbon";

const TREE_ROW_H = 26;
const TREE_OVERSCAN = 8;
const SEARCH_PAGE_SIZE = 80;

interface LeftSidebarProps {
  width: number;
  activeTab: LeftTab;
  vaultName: string;
  folders: string[];
  notes: NoteMeta[];
  bookmarksV2: BookmarkEntry[];
  activeNotePath: string | null;
  searchQuery: string;
  searchHits: SearchHit[];
  onTabChange: (tab: LeftTab) => void;
  onSearchChange: (q: string) => void;
  onOpenNote: (path: string, newTab?: boolean) => void;
  onSplitNote: (path: string) => void;
  onCreateNote: (folder?: string) => void;
  onCreateFolder: () => void;
  onRenameNote: (oldPath: string, newName: string) => void;
  onDeleteItem: (path: string) => void;
  onToggleBookmarkItem: (itemType: string, value: string, label?: string) => void;
  onSwitchVault: () => void;
}

interface TreeNode {
  name: string;
  path: string;
  isFolder: boolean;
  children: TreeNode[];
}

interface FlatTreeItem {
  name: string;
  path: string;
  isFolder: boolean;
  depth: number;
  isOpen: boolean;
}

function buildTree(folders: string[], notes: NoteMeta[]): TreeNode[] {
  const root: TreeNode = { name: "", path: "", isFolder: true, children: [] };
  const map = new Map<string, TreeNode>([["", root]]);

  const ensureFolder = (folderPath: string) => {
    if (!folderPath || map.has(folderPath)) return;
    const parts = folderPath.split("/");
    let cur = "";
    for (const part of parts) {
      const next = cur ? `${cur}/${part}` : part;
      if (!map.has(next)) {
        const node: TreeNode = { name: part, path: next, isFolder: true, children: [] };
        map.set(next, node);
        map.get(cur)!.children.push(node);
      }
      cur = next;
    }
  };

  for (const f of folders) ensureFolder(f);
  for (const n of notes) {
    const slash = n.path.lastIndexOf("/");
    const parent = slash >= 0 ? n.path.slice(0, slash) : "";
    const name = (slash >= 0 ? n.path.slice(slash + 1) : n.path).replace(/\.md$/i, "");
    if (parent) ensureFolder(parent);
    map.get(parent)!.children.push({
      name,
      path: n.path,
      isFolder: false,
      children: [],
    });
  }

  const sortNodes = (nodes: TreeNode[]) => {
    nodes.sort((a, b) => {
      if (a.isFolder !== b.isFolder) return a.isFolder ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    });
    for (const node of nodes) if (node.isFolder) sortNodes(node.children);
  };
  sortNodes(root.children);
  return root.children;
}

function flattenVisibleTree(nodes: TreeNode[], expanded: Set<string>): FlatTreeItem[] {
  const out: FlatTreeItem[] = [];
  const walk = (list: TreeNode[], depth: number) => {
    for (let i = 0; i < list.length; i++) {
      const n = list[i];
      const isOpen = n.isFolder && expanded.has(n.path);
      out.push({ name: n.name, path: n.path, isFolder: n.isFolder, depth, isOpen });
      if (isOpen && n.children.length > 0) {
        walk(n.children, depth + 1);
      }
    }
  };
  walk(nodes, 0);
  return out;
}

function renderSnippet(snippet: string) {
  const parts = snippet.split(/(«[^»]*»)/g);
  return parts.map((part, i) =>
    part.startsWith("«") && part.endsWith("»") ? (
      <mark key={i}>{part.slice(1, -1)}</mark>
    ) : (
      <span key={i}>{part}</span>
    ),
  );
}

const VirtualTreeRow = memo(function VirtualTreeRow({
  item,
  top,
  isActive,
  isRenaming,
  renameDraft,
  onToggleFolder,
  onOpen,
  onContext,
  onRenameDraftChange,
  onCommitRename,
  onCancelRename,
}: {
  item: FlatTreeItem;
  top: number;
  isActive: boolean;
  isRenaming: boolean;
  renameDraft: string;
  onToggleFolder: (path: string) => void;
  onOpen: (path: string) => void;
  onContext: (x: number, y: number, path: string, isFolder: boolean) => void;
  onRenameDraftChange: (v: string) => void;
  onCommitRename: () => void;
  onCancelRename: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isRenaming) inputRef.current?.select();
  }, [isRenaming]);

  const indentStyle = {
    position: "absolute" as const,
    left: 0,
    right: 0,
    top: 0,
    height: TREE_ROW_H,
    paddingLeft: 8 + item.depth * 18,
    transform: `translateY(${top}px)`,
  };

  if (item.isFolder) {
    return (
      <div
        className="tree-row"
        style={indentStyle}
        onClick={() => onToggleFolder(item.path)}
        onContextMenu={(e) => {
          e.preventDefault();
          onContext(e.clientX, e.clientY, item.path, true);
        }}
      >
        <span className={`tree-chevron ${item.isOpen ? "open" : ""}`}>
          <ChevronRight size={13} strokeWidth={1.8} />
        </span>
        <FolderOpen size={14} strokeWidth={1.5} color="var(--text-muted)" />
        <span className="tree-row-label">{item.name}</span>
      </div>
    );
  }

  return (
    <div
      className={`tree-row ${isActive ? "active" : ""}`}
      style={indentStyle}
      onClick={() => !isRenaming && onOpen(item.path)}
      onContextMenu={(e) => {
        e.preventDefault();
        onContext(e.clientX, e.clientY, item.path, false);
      }}
    >
      <FileText size={13} strokeWidth={1.5} color={isActive ? "var(--accent)" : "var(--text-faint)"} />
      {isRenaming ? (
        <input
          ref={inputRef}
          className="tree-inline-input"
          value={renameDraft}
          onChange={(e) => onRenameDraftChange(e.target.value)}
          onBlur={onCommitRename}
          onKeyDown={(e) => {
            if (e.key === "Enter") onCommitRename();
            if (e.key === "Escape") onCancelRename();
          }}
          onClick={(e) => e.stopPropagation()}
        />
      ) : (
        <span className="tree-row-label">{item.name}</span>
      )}
    </div>
  );
});

const BookmarkRow = memo(function BookmarkRow({
  entry,
  isActive,
  onActivate,
  onRemove,
}: {
  entry: BookmarkEntry;
  isActive: boolean;
  onActivate: (entry: BookmarkEntry) => void;
  onRemove: (entry: BookmarkEntry) => void;
}) {
  return (
    <div
      className={`tree-row ${isActive ? "active" : ""}`}
      onClick={() => onActivate(entry)}
      title={entry.value}
    >
      {entry.item_type === "folder" ? (
        <FolderOpen size={13} color="var(--accent)" />
      ) : entry.item_type === "search" ? (
        <Search size={13} color="var(--accent)" />
      ) : (
        <FileText size={13} color="var(--accent)" />
      )}
      <span className="tree-row-label">{entry.label}</span>
      <button
        className="icon-btn"
        style={{ width: 20, height: 20 }}
        title="Remove bookmark"
        onClick={(e) => {
          e.stopPropagation();
          onRemove(entry);
        }}
      >
        <X size={11} />
      </button>
    </div>
  );
});

export const LeftSidebar = memo(function LeftSidebar({
  width,
  activeTab,
  vaultName,
  folders,
  notes,
  bookmarksV2,
  activeNotePath,
  searchQuery,
  searchHits,
  onTabChange,
  onSearchChange,
  onOpenNote,
  onSplitNote,
  onCreateNote,
  onCreateFolder,
  onRenameNote,
  onDeleteItem,
  onToggleBookmarkItem,
  onSwitchVault,
}: LeftSidebarProps) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(folders));
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; path: string; isFolder: boolean } | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportH, setViewportH] = useState(600);
  const [visibleSearchLimit, setVisibleSearchLimit] = useState(SEARCH_PAGE_SIZE);
  const treeScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setExpanded((prev) => {
      const next = new Set(prev);
      for (const f of folders) if (!prev.has(f) && !f.includes("/")) next.add(f);
      return next;
    });
  }, [folders]);

  useEffect(() => {
    setVisibleSearchLimit(SEARCH_PAGE_SIZE);
  }, [searchQuery, searchHits]);

  // Track tree viewport height for accurate virtual windowing
  useEffect(() => {
    if (activeTab !== "files") return;
    const el = treeScrollRef.current;
    if (!el) return;
    setViewportH(el.clientHeight || 600);
    const ro = new ResizeObserver((entries) => {
      const h = entries[0]?.contentRect.height;
      if (h && h > 0) setViewportH(h);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [activeTab]);

  useEffect(() => {
    if (!ctxMenu) return;
    const close = () => setCtxMenu(null);
    window.addEventListener("click", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("keydown", close);
    };
  }, [ctxMenu]);

  const tree = useMemo(() => buildTree(folders, notes), [folders, notes]);
  const flatRows = useMemo(() => flattenVisibleTree(tree, expanded), [tree, expanded]);

  const startIdx = Math.max(0, Math.floor(scrollTop / TREE_ROW_H) - TREE_OVERSCAN);
  const endIdx = Math.min(
    flatRows.length,
    Math.ceil((scrollTop + viewportH) / TREE_ROW_H) + TREE_OVERSCAN,
  );
  const visibleRows = useMemo(() => flatRows.slice(startIdx, endIdx), [flatRows, startIdx, endIdx]);
  const visibleHits = useMemo(
    () => searchHits.slice(0, visibleSearchLimit),
    [searchHits, visibleSearchLimit],
  );

  const toggleFolder = useCallback((path: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }, []);

  const handleOpenContext = useCallback((x: number, y: number, path: string, isFolder: boolean) => {
    setCtxMenu({ x, y, path, isFolder });
  }, []);

  const commitRename = useCallback(() => {
    if (renamingPath && renameDraft.trim()) {
      onRenameNote(renamingPath, renameDraft.trim());
    }
    setRenamingPath(null);
  }, [onRenameNote, renameDraft, renamingPath]);

  const cancelRename = useCallback(() => {
    setRenamingPath(null);
  }, []);

  const openNoteSingle = useCallback((path: string) => onOpenNote(path), [onOpenNote]);

  return (
    <aside className="sidebar sidebar-left" style={{ width }}>
      <div className="sidebar-tabs">
        <button
          className={`icon-btn ${activeTab === "files" ? "active" : ""}`}
          title="Files"
          onClick={() => onTabChange("files")}
        >
          <FolderOpen size={16} strokeWidth={1.5} />
        </button>
        <button
          className={`icon-btn ${activeTab === "search" ? "active" : ""}`}
          title="Search (Ctrl+Shift+F)"
          onClick={() => onTabChange("search")}
        >
          <Search size={16} strokeWidth={1.5} />
        </button>
        <button
          className={`icon-btn ${activeTab === "bookmarks" ? "active" : ""}`}
          title="Bookmarks"
          onClick={() => onTabChange("bookmarks")}
        >
          <Bookmark size={16} strokeWidth={1.5} />
        </button>
      </div>

      {activeTab === "files" && (
        <>
          <div className="sidebar-toolbar">
            <span className="sidebar-section-label">Files</span>
            <div style={{ display: "flex", gap: 2 }}>
              <button className="icon-btn" title="New note (Ctrl+N)" onClick={() => onCreateNote()}>
                <FilePlus2 size={14} strokeWidth={1.6} />
              </button>
              <button className="icon-btn" title="New folder" onClick={onCreateFolder}>
                <FolderPlus size={14} strokeWidth={1.6} />
              </button>
            </div>
          </div>
          <div
            ref={treeScrollRef}
            className="sidebar-scroll"
            onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
          >
            {flatRows.length === 0 ? (
              <div className="empty-hint">No notes in this vault yet.</div>
            ) : (
              <div style={{ position: "relative", height: flatRows.length * TREE_ROW_H }}>
                {visibleRows.map((item, offset) => {
                  const idx = startIdx + offset;
                  const isRenaming = renamingPath === item.path;
                  return (
                    <VirtualTreeRow
                      key={item.path}
                      item={item}
                      top={idx * TREE_ROW_H}
                      isActive={item.path === activeNotePath}
                      isRenaming={isRenaming}
                      renameDraft={isRenaming ? renameDraft : ""}
                      onToggleFolder={toggleFolder}
                      onOpen={openNoteSingle}
                      onContext={handleOpenContext}
                      onRenameDraftChange={setRenameDraft}
                      onCommitRename={commitRename}
                      onCancelRename={cancelRename}
                    />
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {activeTab === "search" && (
        <>
          <div className="search-box">
            <div className="search-input-wrap">
              <Search size={13} color="var(--text-faint)" />
              <input
                className="search-input"
                placeholder="Search vault (FTS5)…"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                autoFocus
              />
              {searchQuery.trim() && (
                <button
                  className="icon-btn"
                  style={{ width: 20, height: 20 }}
                  title="Bookmark this search"
                  onClick={() => onToggleBookmarkItem("search", searchQuery.trim(), `Search: ${searchQuery.trim()}`)}
                >
                  <Bookmark size={12} />
                </button>
              )}
              {searchQuery && (
                <button className="icon-btn" style={{ width: 20, height: 20 }} onClick={() => onSearchChange("")}>
                  <X size={12} />
                </button>
              )}
            </div>
          </div>
          <div className="sidebar-scroll">
            {searchHits.length === 0 ? (
              <div className="empty-hint">
                {searchQuery ? "No matching notes." : "Type to search notes instantly."}
              </div>
            ) : (
              <>
                {visibleHits.map((hit) => (
                  <div key={hit.path} className="search-card" onClick={() => onOpenNote(hit.path)}>
                    <div className="search-card-title">{hit.title}</div>
                    <div className="search-card-snippet">{renderSnippet(hit.snippet)}</div>
                  </div>
                ))}
                {searchHits.length > visibleSearchLimit && (
                  <button
                    className="btn"
                    style={{ width: "100%", justifyContent: "center", marginTop: 4 }}
                    onClick={() => setVisibleSearchLimit((n) => n + SEARCH_PAGE_SIZE)}
                  >
                    Load more ({searchHits.length - visibleSearchLimit} remaining)
                  </button>
                )}
              </>
            )}
          </div>
        </>
      )}

      {activeTab === "bookmarks" && (
        <>
          <div className="sidebar-toolbar">
            <span className="sidebar-section-label">Bookmarks</span>
            <span className="count-badge">{bookmarksV2.length}</span>
          </div>
          <div className="sidebar-scroll">
            {bookmarksV2.length === 0 ? (
              <div className="empty-hint">Pin notes, folders, or searches to keep them here.</div>
            ) : (
              bookmarksV2.map((entry) => (
                <BookmarkRow
                  key={`${entry.item_type}:${entry.value}`}
                  entry={entry}
                  isActive={entry.item_type === "note" && entry.value === activeNotePath}
                  onActivate={(e) => {
                    if (e.item_type === "note") {
                      onOpenNote(e.value);
                    } else if (e.item_type === "folder") {
                      setExpanded((prev) => new Set(prev).add(e.value));
                      onTabChange("files");
                    } else if (e.item_type === "search") {
                      onSearchChange(e.value);
                      onTabChange("search");
                    }
                  }}
                  onRemove={(e) => onToggleBookmarkItem(e.item_type, e.value, e.label)}
                />
              ))
            )}
          </div>
        </>
      )}

      <div className="vault-bar" onClick={onSwitchVault} title="Click to switch vault folder">
        <div className="vault-bar-left">
          <GraphiteLogo size={16} />
          <span className="vault-name">{vaultName}</span>
        </div>
        <span className="count-badge">{notes.length}</span>
      </div>

      {/* Render context menu in body portal so sidebar paint containment never clips it */}
      {ctxMenu &&
        createPortal(
          <div
            className="context-menu"
            style={{
              left: Math.min(ctxMenu.x, window.innerWidth - 180),
              top: Math.min(ctxMenu.y, window.innerHeight - 160),
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {ctxMenu.isFolder ? (
              <>
                <button
                  className="context-item"
                  onClick={() => {
                    onCreateNote(ctxMenu.path);
                    setCtxMenu(null);
                  }}
                >
                  <FilePlus2 size={14} /> New note here
                </button>
                <button
                  className="context-item"
                  onClick={() => {
                    onToggleBookmarkItem("folder", ctxMenu.path);
                    setCtxMenu(null);
                  }}
                >
                  <Bookmark size={14} />{" "}
                  {bookmarksV2.some((b) => b.item_type === "folder" && b.value === ctxMenu.path)
                    ? "Remove bookmark"
                    : "Bookmark folder"}
                </button>
              </>
            ) : (
              <>
                <button
                  className="context-item"
                  onClick={() => {
                    onOpenNote(ctxMenu.path, true);
                    setCtxMenu(null);
                  }}
                >
                  <ExternalLink size={14} /> Open in new tab
                </button>
                <button
                  className="context-item"
                  onClick={() => {
                    onSplitNote(ctxMenu.path);
                    setCtxMenu(null);
                  }}
                >
                  <Columns2 size={14} /> Open to the right
                </button>
                <button
                  className="context-item"
                  onClick={() => {
                    onToggleBookmarkItem("note", ctxMenu.path);
                    setCtxMenu(null);
                  }}
                >
                  <Bookmark size={14} />{" "}
                  {bookmarksV2.some((b) => b.item_type === "note" && b.value === ctxMenu.path)
                    ? "Remove bookmark"
                    : "Bookmark note"}
                </button>
                <button
                  className="context-item"
                  onClick={() => {
                    const base = (ctxMenu.path.split("/").pop() ?? ctxMenu.path).replace(/\.md$/i, "");
                    setRenameDraft(base);
                    setRenamingPath(ctxMenu.path);
                    setCtxMenu(null);
                  }}
                >
                  <Pencil size={14} /> Rename
                </button>
              </>
            )}
            <div className="context-sep" />
            <button
              className="context-item danger"
              onClick={() => {
                onDeleteItem(ctxMenu.path);
                setCtxMenu(null);
              }}
            >
              <Trash2 size={14} /> Delete
            </button>
          </div>,
          document.body,
        )}
    </aside>
  );
});
