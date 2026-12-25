import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import type { LeftTab, NoteMeta, SearchHit } from "../types";
import { GraphiteLogo } from "./Ribbon";

interface LeftSidebarProps {
  width: number;
  activeTab: LeftTab;
  vaultName: string;
  folders: string[];
  notes: NoteMeta[];
  bookmarks: string[];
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
  onSwitchVault: () => void;
}

interface TreeNode {
  name: string;
  path: string;
  isFolder: boolean;
  children: TreeNode[];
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

const FileTreeRow = memo(function FileTreeRow({
  name,
  path,
  isActive,
  isRenaming,
  renameDraft,
  onOpen,
  onContext,
  onRenameDraftChange,
  onCommitRename,
  onCancelRename,
}: {
  name: string;
  path: string;
  isActive: boolean;
  isRenaming: boolean;
  renameDraft: string;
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

  return (
    <div
      className={`tree-row ${isActive ? "active" : ""}`}
      onClick={() => !isRenaming && onOpen(path)}
      onContextMenu={(e) => {
        e.preventDefault();
        onContext(e.clientX, e.clientY, path, false);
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
        <span className="tree-row-label">{name}</span>
      )}
    </div>
  );
});

const BookmarkRow = memo(function BookmarkRow({
  path,
  isActive,
  onOpen,
}: {
  path: string;
  isActive: boolean;
  onOpen: (path: string) => void;
}) {
  return (
    <div className={`tree-row ${isActive ? "active" : ""}`} onClick={() => onOpen(path)}>
      <Bookmark size={13} color="var(--accent)" />
      <span className="tree-row-label">
        {(path.split("/").pop() ?? path).replace(/\.md$/i, "")}
      </span>
    </div>
  );
});

export const LeftSidebar = memo(function LeftSidebar({
  width,
  activeTab,
  vaultName,
  folders,
  notes,
  bookmarks,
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
  onSwitchVault,
}: LeftSidebarProps) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(folders));
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; path: string; isFolder: boolean } | null>(null);

  useEffect(() => {
    setExpanded((prev) => {
      const next = new Set(prev);
      for (const f of folders) if (!prev.has(f) && !f.includes("/")) next.add(f);
      return next;
    });
  }, [folders]);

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

  const renderNode = (node: TreeNode) => {
    if (node.isFolder) {
      const isOpen = expanded.has(node.path);
      return (
        <div key={node.path}>
          <div
            className="tree-row"
            onClick={() => toggleFolder(node.path)}
            onContextMenu={(e) => {
              e.preventDefault();
              handleOpenContext(e.clientX, e.clientY, node.path, true);
            }}
          >
            <span className={`tree-chevron ${isOpen ? "open" : ""}`}>
              <ChevronRight size={13} strokeWidth={1.8} />
            </span>
            <FolderOpen size={14} strokeWidth={1.5} color="var(--text-muted)" />
            <span className="tree-row-label">{node.name}</span>
          </div>
          {isOpen && node.children.length > 0 && (
            <div className="tree-children">{node.children.map(renderNode)}</div>
          )}
        </div>
      );
    }

    const isRenaming = renamingPath === node.path;
    return (
      <FileTreeRow
        key={node.path}
        name={node.name}
        path={node.path}
        isActive={node.path === activeNotePath}
        isRenaming={isRenaming}
        renameDraft={isRenaming ? renameDraft : ""}
        onOpen={openNoteSingle}
        onContext={handleOpenContext}
        onRenameDraftChange={setRenameDraft}
        onCommitRename={commitRename}
        onCancelRename={cancelRename}
      />
    );
  };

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
          <div className="sidebar-scroll">
            {tree.length === 0 ? (
              <div className="empty-hint">No notes in this vault yet.</div>
            ) : (
              tree.map(renderNode)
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
              searchHits.map((hit) => (
                <div key={hit.path} className="search-card" onClick={() => onOpenNote(hit.path)}>
                  <div className="search-card-title">{hit.title}</div>
                  <div className="search-card-snippet">{renderSnippet(hit.snippet)}</div>
                </div>
              ))
            )}
          </div>
        </>
      )}

      {activeTab === "bookmarks" && (
        <>
          <div className="sidebar-toolbar">
            <span className="sidebar-section-label">Bookmarks</span>
            <span className="count-badge">{bookmarks.length}</span>
          </div>
          <div className="sidebar-scroll">
            {bookmarks.length === 0 ? (
              <div className="empty-hint">No bookmarked notes yet.</div>
            ) : (
              bookmarks.map((path) => (
                <BookmarkRow
                  key={path}
                  path={path}
                  isActive={path === activeNotePath}
                  onOpen={openNoteSingle}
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

      {ctxMenu && (
        <div
          className="context-menu"
          style={{
            left: Math.min(ctxMenu.x, window.innerWidth - 180),
            top: Math.min(ctxMenu.y, window.innerHeight - 160),
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {ctxMenu.isFolder ? (
            <button
              className="context-item"
              onClick={() => {
                onCreateNote(ctxMenu.path);
                setCtxMenu(null);
              }}
            >
              <FilePlus2 size={14} /> New note here
            </button>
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
        </div>
      )}
    </aside>
  );
});
