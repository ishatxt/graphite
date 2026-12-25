import { Bookmark, FileText, LayoutGrid, X } from 'lucide-react';
import { getTitleFromPath, isCanvasPath } from '../core/parser';

interface BookmarksPanelProps {
  bookmarks: string[];
  existingPaths: Set<string>;
  activePath: string | null;
  onOpen: (path: string) => void;
  onRemove: (path: string) => void;
}

export function BookmarksPanel({
  bookmarks,
  existingPaths,
  activePath,
  onOpen,
  onRemove,
}: BookmarksPanelProps) {
  const valid = bookmarks.filter((p) => existingPaths.has(p));

  return (
    <div className="flex h-full flex-col px-1.5 py-2">
      {valid.length === 0 ? (
        <div className="px-3 py-8 text-center text-[12px] text-[var(--text-faint)]">
          <Bookmark size={18} className="mx-auto mb-2 opacity-60" />
          <p>No bookmarks yet.</p>
          <p className="mt-1 text-[11.5px]">Right-click any note to bookmark it.</p>
        </div>
      ) : (
        <div className="space-y-0.5">
          {valid.map((path) => {
            const isActive = path === activePath;
            const isCanvas = isCanvasPath(path);
            return (
              <div
                key={path}
                className={`group flex items-center gap-1 rounded px-2 py-1 text-[12.5px] ${
                  isActive
                    ? 'bg-[var(--background-modifier-active-hover)] font-medium text-[var(--text-normal)]'
                    : 'text-[var(--text-normal)]/90 hover:bg-[var(--background-modifier-hover)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onOpen(path)}
                  className="flex min-w-0 flex-1 items-center gap-1.5 text-left whitespace-nowrap"
                >
                  {isCanvas ? (
                    <LayoutGrid size={13} className="shrink-0 text-[var(--text-accent)]" />
                  ) : (
                    <FileText size={13} className="shrink-0 text-[var(--text-muted)]" />
                  )}
                  <span className="truncate">{getTitleFromPath(path)}</span>
                </button>
                <button
                  type="button"
                  aria-label={`Remove bookmark ${getTitleFromPath(path)}`}
                  onClick={() => onRemove(path)}
                  className="opacity-0 transition-opacity group-hover:opacity-100 rounded p-0.5 text-[var(--text-faint)] hover:text-[var(--text-normal)]"
                >
                  <X size={12} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
