import { useEffect, useMemo, useState } from 'react';
import { FilePlus2, FileText, LayoutGrid, Search, Terminal } from 'lucide-react';
import { getQuickSwitcherItems, type VaultIndex } from '../core/indexer';
import { prettyHotkey } from '../core/hotkeys';
import { isCanvasPath } from '../core/parser';
import type { CommandDefinition, HotkeyBinding, VaultFile } from '../types/graphite';
import { getEffectiveHotkey } from '../core/hotkeys';

interface QuickSwitcherProps {
  open: boolean;
  files: VaultFile[];
  index: VaultIndex;
  onClose: () => void;
  onOpenFile: (path: string, newTab?: boolean) => void;
  onCreateNote: (title: string) => void;
}

export function QuickSwitcher({
  open,
  files,
  index,
  onClose,
  onOpenFile,
  onCreateNote,
}: QuickSwitcherProps) {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
    }
  }, [open]);

  const items = useMemo(
    () => getQuickSwitcherItems(query, files, index).slice(0, 12),
    [query, files, index]
  );

  if (!open) return null;

  const canCreate =
    query.trim().length > 0 &&
    !items.some((it) => it.title.toLowerCase() === query.trim().toLowerCase());

  const handleEnter = () => {
    if (items[activeIdx]) {
      onOpenFile(items[activeIdx].file.path);
      onClose();
    } else if (canCreate) {
      onCreateNote(query.trim());
      onClose();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quick switcher"
      className="fixed inset-0 z-50 flex items-start justify-center bg-[var(--background-modifier-cover)] pt-[14vh]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[540px] overflow-hidden rounded-lg border border-[var(--background-modifier-border)] bg-[var(--background-secondary)] shadow-2xl">
        <div className="flex items-center gap-2 border-b border-[var(--background-modifier-border)] px-3.5 py-2.5">
          <Search size={15} className="shrink-0 text-[var(--text-faint)]" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIdx((i) => Math.min(Math.max(0, items.length - 1), i + 1));
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIdx((i) => Math.max(0, i - 1));
              }
              if (e.key === 'Enter') {
                e.preventDefault();
                handleEnter();
              }
            }}
            placeholder="Find or create a note…"
            className="w-full bg-transparent text-[14px] text-[var(--text-normal)] placeholder:text-[var(--text-faint)] focus:outline-none"
          />
        </div>
        <div className="max-h-[340px] overflow-y-auto p-1.5">
          {items.map((item, idx) => {
            const isCanvas = isCanvasPath(item.file.path);
            return (
              <button
                key={item.file.path}
                type="button"
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => {
                  onOpenFile(item.file.path);
                  onClose();
                }}
                className={`flex w-full items-center justify-between gap-3 rounded px-3 py-2 text-left text-[13px] ${
                  idx === activeIdx
                    ? 'bg-[var(--background-modifier-active-hover)] text-[var(--text-normal)]'
                    : 'text-[var(--text-normal)]/90 hover:bg-[var(--background-modifier-hover)]'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  {isCanvas ? (
                    <LayoutGrid size={13.5} className="shrink-0 text-[var(--text-accent)]" />
                  ) : (
                    <FileText size={13.5} className="shrink-0 text-[var(--text-muted)]" />
                  )}
                  <span className="truncate font-medium">{item.title}</span>
                </span>
                <span className="shrink-0 truncate font-mono text-[11px] text-[var(--text-faint)]">
                  {item.subtitle}
                </span>
              </button>
            );
          })}
          {canCreate && (
            <button
              type="button"
              onClick={() => {
                onCreateNote(query.trim());
                onClose();
              }}
              className="mt-1 flex w-full items-center gap-2 rounded px-3 py-2 text-left text-[13px] text-[var(--text-accent)] hover:bg-[var(--background-modifier-hover)]"
            >
              <FilePlus2 size={14} />
              <span>Create note “{query.trim()}”</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

interface CommandPaletteProps {
  open: boolean;
  commands: CommandDefinition[];
  hotkeyOverrides: HotkeyBinding[];
  onClose: () => void;
}

export function CommandPalette({
  open,
  commands,
  hotkeyOverrides,
  onClose,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (c) =>
        c.name.toLowerCase().includes(q) || c.category.toLowerCase().includes(q)
    );
  }, [commands, query]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      className="fixed inset-0 z-50 flex items-start justify-center bg-[var(--background-modifier-cover)] pt-[14vh]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[560px] overflow-hidden rounded-lg border border-[var(--background-modifier-border)] bg-[var(--background-secondary)] shadow-2xl">
        <div className="flex items-center gap-2 border-b border-[var(--background-modifier-border)] px-3.5 py-2.5">
          <Terminal size={15} className="shrink-0 text-[var(--text-faint)]" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIdx((i) => Math.min(Math.max(0, filtered.length - 1), i + 1));
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIdx((i) => Math.max(0, i - 1));
              }
              if (e.key === 'Enter' && filtered[activeIdx]) {
                e.preventDefault();
                const cmd = filtered[activeIdx];
                onClose();
                cmd.action();
              }
            }}
            placeholder="Run a command…"
            className="w-full bg-transparent text-[14px] text-[var(--text-normal)] placeholder:text-[var(--text-faint)] focus:outline-none"
          />
        </div>
        <div className="max-h-[360px] overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <p className="px-3 py-6 text-center text-[12.5px] text-[var(--text-muted)]">
              No matching commands.
            </p>
          ) : (
            filtered.map((cmd, idx) => {
              const hk = getEffectiveHotkey(cmd.id, cmd.defaultHotkey, hotkeyOverrides);
              return (
                <button
                  key={cmd.id}
                  type="button"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => {
                    onClose();
                    cmd.action();
                  }}
                  className={`flex w-full items-center justify-between gap-3 rounded px-3 py-2 text-left text-[13px] ${
                    idx === activeIdx
                      ? 'bg-[var(--background-modifier-active-hover)] text-[var(--text-normal)]'
                      : 'text-[var(--text-normal)]/90 hover:bg-[var(--background-modifier-hover)]'
                  }`}
                >
                  <span className="truncate">
                    <span className="text-[var(--text-faint)]">{cmd.category}: </span>
                    <span className="font-medium">{cmd.name}</span>
                  </span>
                  {hk && (
                    <span className="shrink-0 rounded border border-[var(--background-modifier-border)] bg-[var(--background-primary-alt)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--text-muted)]">
                      {prettyHotkey(hk)}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
