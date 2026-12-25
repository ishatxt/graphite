import { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  FilePlus2,
  FolderPlus,
  LayoutGrid,
  FileText,
  Folder,
  FolderOpen,
  Image as ImageIcon,
} from 'lucide-react';
import type {
  AttachmentRecord,
  ContextMenuItem,
  SortOrder,
  VaultFile,
} from '../types/graphite';
import { getFolderFromPath, getTitleFromPath, isCanvasPath } from '../core/parser';

interface TreeNode {
  name: string;
  path: string;
  type: 'folder' | 'file' | 'attachment';
  mtime: number;
  children: TreeNode[];
}

interface FileExplorerProps {
  files: VaultFile[];
  attachments: AttachmentRecord[];
  emptyFolders: string[];
  activePath: string | null;
  sortOrder: SortOrder;
  onChangeSort: (order: SortOrder) => void;
  onOpenFile: (path: string, newTab?: boolean) => void;
  onCreateNote: (folder?: string) => void;
  onCreateCanvas: (folder?: string) => void;
  onCreateFolder: (parent?: string) => void;
  onRenameFile: (oldPath: string, newPath: string) => void;
  onMoveFile: (oldPath: string, targetFolder: string) => void;
  onDeleteFile: (path: string) => void;
  onToggleBookmark: (path: string) => void;
  bookmarks: string[];
  onContextMenu: (e: React.MouseEvent, items: ContextMenuItem[]) => void;
  onExportFile: (file: VaultFile) => void;
}

const SORT_LABELS: Record<SortOrder, string> = {
  'alpha-asc': 'A–Z',
  'alpha-desc': 'Z–A',
  'mtime-desc': 'Newest',
  'mtime-asc': 'Oldest',
};

const SORT_CYCLE: SortOrder[] = ['alpha-asc', 'alpha-desc', 'mtime-desc', 'mtime-asc'];

function buildTree(
  files: VaultFile[],
  attachments: AttachmentRecord[],
  emptyFolders: string[],
  sortOrder: SortOrder
): TreeNode[] {
  const root: TreeNode = { name: '', path: '', type: 'folder', mtime: 0, children: [] };
  const folderMap = new Map<string, TreeNode>([['', root]]);

  const ensureFolder = (folderPath: string): TreeNode => {
    const clean = folderPath.replace(/^\/+|\/+$/g, '');
    if (!clean) return root;
    const existing = folderMap.get(clean);
    if (existing) return existing;

    const parts = clean.split('/');
    let cur = '';
    let parent = root;
    for (const part of parts) {
      cur = cur ? `${cur}/${part}` : part;
      let node = folderMap.get(cur);
      if (!node) {
        node = { name: part, path: cur, type: 'folder', mtime: 0, children: [] };
        folderMap.set(cur, node);
        parent.children.push(node);
      }
      parent = node;
    }
    return parent;
  };

  for (const ef of emptyFolders) {
    ensureFolder(ef);
  }

  for (const f of files) {
    const folder = ensureFolder(getFolderFromPath(f.path));
    folder.children.push({
      name: f.path.split('/').pop() ?? f.path,
      path: f.path,
      type: 'file',
      mtime: f.mtime,
      children: [],
    });
  }

  if (attachments.length > 0) {
    const attFolder = ensureFolder('attachments');
    for (const a of attachments) {
      attFolder.children.push({
        name: a.path.split('/').pop() ?? a.path,
        path: a.path,
        type: 'attachment',
        mtime: a.mtime,
        children: [],
      });
    }
  }

  const cmp = (a: TreeNode, b: TreeNode): number => {
    if (a.type === 'folder' && b.type !== 'folder') return -1;
    if (a.type !== 'folder' && b.type === 'folder') return 1;
    switch (sortOrder) {
      case 'alpha-desc':
        return b.name.localeCompare(a.name);
      case 'mtime-desc':
        return b.mtime - a.mtime || a.name.localeCompare(b.name);
      case 'mtime-asc':
        return a.mtime - b.mtime || a.name.localeCompare(b.name);
      default:
        return a.name.localeCompare(b.name);
    }
  };

  const sortRecursive = (node: TreeNode) => {
    node.children.sort(cmp);
    for (const child of node.children) {
      if (child.type === 'folder') sortRecursive(child);
    }
  };
  sortRecursive(root);
  return root.children;
}

export function FileExplorer({
  files,
  attachments,
  emptyFolders,
  activePath,
  sortOrder,
  onChangeSort,
  onOpenFile,
  onCreateNote,
  onCreateCanvas,
  onCreateFolder,
  onRenameFile,
  onMoveFile,
  onDeleteFile,
  onToggleBookmark,
  bookmarks,
  onContextMenu,
  onExportFile,
}: FileExplorerProps) {
  const [expanded, setExpanded] = useState<Set<string>>(
    () => new Set(['Architecture', 'Concepts', 'Daily Notes', 'Templates'])
  );
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [dragOverFolder, setDragOverFolder] = useState<string | null>(null);

  const tree = useMemo(
    () => buildTree(files, attachments, emptyFolders, sortOrder),
    [files, attachments, emptyFolders, sortOrder]
  );

  const toggleFolder = (path: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const startRename = (path: string) => {
    setRenamingPath(path);
    setRenameDraft(getTitleFromPath(path));
  };

  const commitRename = (oldPath: string) => {
    const clean = renameDraft.trim().replace(/[\\/:*?"<>|]/g, '');
    setRenamingPath(null);
    if (!clean) return;
    const folder = getFolderFromPath(oldPath);
    const ext = isCanvasPath(oldPath) ? '.canvas' : '.md';
    const nextFile = clean.endsWith(ext) ? clean : `${clean}${ext}`;
    const newPath = folder ? `${folder}/${nextFile}` : nextFile;
    if (newPath !== oldPath) {
      onRenameFile(oldPath, newPath);
    }
  };

  const cycleSort = () => {
    const idx = SORT_CYCLE.indexOf(sortOrder);
    onChangeSort(SORT_CYCLE[(idx + 1) % SORT_CYCLE.length]);
  };

  const renderNode = (node: TreeNode, depth: number) => {
    const padLeft = 10 + depth * 14;

    if (node.type === 'folder') {
      const isOpen = expanded.has(node.path);
      const isDragOver = dragOverFolder === node.path;
      return (
        <div key={`dir:${node.path}`}>
          <button
            type="button"
            onClick={() => toggleFolder(node.path)}
            aria-expanded={isOpen}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOverFolder(node.path);
            }}
            onDragLeave={() => setDragOverFolder((cur) => (cur === node.path ? null : cur))}
            onDrop={(e) => {
              e.preventDefault();
              setDragOverFolder(null);
              const draggedPath = e.dataTransfer.getData('text/graphite-path');
              if (draggedPath) {
                onMoveFile(draggedPath, node.path);
              }
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              onContextMenu(e, [
                {
                  id: 'new-note-in',
                  label: 'New note here',
                  onSelect: () => {
                    setExpanded((s) => new Set(s).add(node.path));
                    onCreateNote(node.path);
                  },
                },
                {
                  id: 'new-canvas-in',
                  label: 'New canvas here',
                  onSelect: () => {
                    setExpanded((s) => new Set(s).add(node.path));
                    onCreateCanvas(node.path);
                  },
                },
                {
                  id: 'new-subfolder',
                  label: 'New subfolder',
                  onSelect: () => {
                    setExpanded((s) => new Set(s).add(node.path));
                    onCreateFolder(node.path);
                  },
                },
              ]);
            }}
            style={{ paddingLeft: padLeft }}
            className={`graphite-tree-row flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-[12.5px] transition-colors whitespace-nowrap ${
              isDragOver
                ? 'bg-[var(--background-modifier-active-hover)] text-[var(--text-normal)]'
                : 'text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)] hover:text-[var(--text-normal)]'
            }`}
          >
            {isOpen ? (
              <ChevronDown size={13} className="shrink-0 opacity-75" />
            ) : (
              <ChevronRight size={13} className="shrink-0 opacity-75" />
            )}
            {isOpen ? (
              <FolderOpen size={13} className="shrink-0 text-[var(--text-muted)]" />
            ) : (
              <Folder size={13} className="shrink-0 text-[var(--text-muted)]" />
            )}
            <span className="truncate font-medium">{node.name}</span>
          </button>
          {isOpen && <div>{node.children.map((c) => renderNode(c, depth + 1))}</div>}
        </div>
      );
    }

    if (node.type === 'attachment') {
      return (
        <div
          key={`att:${node.path}`}
          style={{ paddingLeft: padLeft + 14 }}
          className="graphite-tree-row flex items-center gap-1.5 rounded px-2 py-1 text-[12px] text-[var(--text-faint)] whitespace-nowrap"
          title={`Embed with ![[${node.name}]]`}
        >
          <ImageIcon size={12.5} className="shrink-0" />
          <span className="truncate">{node.name}</span>
        </div>
      );
    }

    const isActive = activePath === node.path;
    const isCanvas = isCanvasPath(node.path);
    const isBookmarked = bookmarks.includes(node.path);
    const fileObj = files.find((f) => f.path === node.path);

    if (renamingPath === node.path) {
      return (
        <div key={`rename:${node.path}`} style={{ paddingLeft: padLeft + 12 }} className="px-2 py-0.5">
          <input
            type="text"
            autoFocus
            value={renameDraft}
            aria-label={`Rename ${node.name}`}
            onChange={(e) => setRenameDraft(e.target.value)}
            onBlur={() => commitRename(node.path)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitRename(node.path);
              if (e.key === 'Escape') setRenamingPath(null);
            }}
            className="w-full rounded border border-[var(--interactive-accent)] bg-[var(--background-modifier-form-field)] px-1.5 py-0.5 text-[12.5px] text-[var(--text-normal)] focus:outline-none"
          />
        </div>
      );
    }

    return (
      <button
        key={`file:${node.path}`}
        type="button"
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData('text/graphite-path', node.path);
        }}
        onClick={(e) => onOpenFile(node.path, e.ctrlKey || e.metaKey)}
        onContextMenu={(e) => {
          e.preventDefault();
          onContextMenu(e, [
            { id: 'open', label: 'Open', onSelect: () => onOpenFile(node.path, false) },
            { id: 'open-tab', label: 'Open in new tab', onSelect: () => onOpenFile(node.path, true) },
            { id: 'sep-1', label: '', separator: true, onSelect: () => {} },
            {
              id: 'bookmark',
              label: isBookmarked ? 'Remove bookmark' : 'Add bookmark',
              onSelect: () => onToggleBookmark(node.path),
            },
            {
              id: 'copy-link',
              label: 'Copy wikilink',
              onSelect: () => {
                navigator.clipboard?.writeText(`[[${getTitleFromPath(node.path)}]]`).catch(() => {});
              },
            },
            {
              id: 'copy-path',
              label: 'Copy path',
              onSelect: () => {
                navigator.clipboard?.writeText(node.path).catch(() => {});
              },
            },
            {
              id: 'export',
              label: isCanvas ? 'Export .canvas' : 'Export .md',
              onSelect: () => {
                if (fileObj) onExportFile(fileObj);
              },
            },
            { id: 'sep-2', label: '', separator: true, onSelect: () => {} },
            { id: 'rename', label: 'Rename', onSelect: () => startRename(node.path) },
            {
              id: 'delete',
              label: 'Delete',
              danger: true,
              onSelect: () => onDeleteFile(node.path),
            },
          ]);
        }}
        style={{ paddingLeft: padLeft + 14 }}
        className={`graphite-tree-row flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-[12.5px] transition-colors whitespace-nowrap ${
          isActive
            ? 'bg-[var(--background-modifier-active-hover)] font-medium text-[var(--text-normal)]'
            : 'text-[var(--text-normal)]/90 hover:bg-[var(--background-modifier-hover)]'
        }`}
      >
        {isCanvas ? (
          <LayoutGrid size={13} className="shrink-0 text-[var(--text-accent)]" />
        ) : (
          <FileText size={13} className="shrink-0 text-[var(--text-muted)]" />
        )}
        <span className="truncate">{getTitleFromPath(node.path)}</span>
        {isCanvas && (
          <span className="ml-auto font-mono text-[10px] text-[var(--text-faint)]">canvas</span>
        )}
      </button>
    );
  };

  return (
    <div
      className="flex h-full flex-col"
      onDragOver={(e) => {
        if (e.target === e.currentTarget) {
          e.preventDefault();
          setDragOverFolder('');
        }
      }}
      onDrop={(e) => {
        if (e.target === e.currentTarget) {
          e.preventDefault();
          setDragOverFolder(null);
          const p = e.dataTransfer.getData('text/graphite-path');
          if (p) onMoveFile(p, '');
        }
      }}
    >
      <div className="flex items-center justify-between border-b border-[var(--background-modifier-border)] px-2 py-1.5">
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            title="New note"
            aria-label="New note"
            onClick={() => onCreateNote('')}
            className="rounded p-1.5 text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)] hover:text-[var(--text-normal)]"
          >
            <FilePlus2 size={14} />
          </button>
          <button
            type="button"
            title="New folder"
            aria-label="New folder"
            onClick={() => onCreateFolder('')}
            className="rounded p-1.5 text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)] hover:text-[var(--text-normal)]"
          >
            <FolderPlus size={14} />
          </button>
          <button
            type="button"
            title="New canvas"
            aria-label="New canvas"
            onClick={() => onCreateCanvas('')}
            className="rounded p-1.5 text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)] hover:text-[var(--text-normal)]"
          >
            <LayoutGrid size={14} />
          </button>
        </div>
        <button
          type="button"
          onClick={cycleSort}
          title={`Sort order: ${SORT_LABELS[sortOrder]}`}
          aria-label={`Change sort order, currently ${SORT_LABELS[sortOrder]}`}
          className="flex items-center gap-1 rounded px-1.5 py-1 text-[11px] font-medium text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)] hover:text-[var(--text-normal)] whitespace-nowrap"
        >
          <ArrowUpDown size={12} />
          <span>{SORT_LABELS[sortOrder]}</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-1.5 py-1.5">
        {tree.length === 0 ? (
          <div className="px-3 py-8 text-center text-[12.5px] text-[var(--text-muted)]">
            <p className="mb-3">This vault is empty.</p>
            <button
              type="button"
              onClick={() => onCreateNote('')}
              className="rounded bg-[var(--interactive-accent)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-on-accent)] hover:bg-[var(--interactive-accent-hover)]"
            >
              Create first note
            </button>
          </div>
        ) : (
          tree.map((node) => renderNode(node, 0))
        )}
      </div>
    </div>
  );
}
