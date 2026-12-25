import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Code2,
  Columns2,
  Eye,
  GitFork,
  LayoutGrid,
  Pin,
  Plus,
  Rows2,
  X,
} from 'lucide-react';
import type {
  ContextMenuItem,
  EditorMode,
  HoverPreviewState,
  PaneLeaf,
  PaneNode,
  VaultAdapter,
  VaultConfig,
  VaultFile,
} from '../types/graphite';
import type { VaultIndex } from '../core/indexer';
import { GraphiteEditor } from './GraphiteEditor';
import { ReadingView } from './ReadingView';
import { CanvasView } from './CanvasView';
import { GraphView } from './GraphView';

interface WorkspacePanesProps {
  node: PaneNode;
  activeLeafId: string;
  files: VaultFile[];
  index: VaultIndex;
  config: VaultConfig;
  adapter: VaultAdapter;
  onFocusLeaf: (leafId: string) => void;
  onSelectTab: (leafId: string, tabId: string) => void;
  onCloseTab: (leafId: string, tabId: string) => void;
  onPinTab: (leafId: string, tabId: string) => void;
  onCloseOtherTabs: (leafId: string, keepTabId: string) => void;
  onSetTabMode: (leafId: string, tabId: string, mode: EditorMode) => void;
  onSplitLeaf: (leafId: string, direction: 'horizontal' | 'vertical') => void;
  onNavigateHistory: (leafId: string, tabId: string, delta: -1 | 1) => void;
  onUpdateSplitRatio: (splitId: string, ratio: number) => void;
  onNewTab: (leafId: string) => void;
  onChangeFileContent: (path: string, content: string) => void;
  onOpenNote: (leafId: string, path: string, newTab?: boolean) => void;
  onChangeGraphSettings: (next: VaultConfig['graph']) => void;
  onFilterTag: (tag: string) => void;
  onHoverLink: (state: HoverPreviewState | null) => void;
  onContextMenu: (e: React.MouseEvent, items: ContextMenuItem[]) => void;
  onNotify: (msg: string) => void;
}

export function WorkspacePanes(props: WorkspacePanesProps) {
  const { node } = props;

  if (node.type === 'split') {
    const isVertical = node.direction === 'vertical';
    return (
      <div
        className={`flex h-full w-full min-h-0 min-w-0 ${isVertical ? 'flex-row' : 'flex-col'}`}
      >
        <div style={{ flex: node.ratio }} className="min-h-0 min-w-0 overflow-hidden">
          <WorkspacePanes {...props} node={node.first} />
        </div>
        <div
          role="separator"
          aria-orientation={isVertical ? 'vertical' : 'horizontal'}
          onPointerDown={(e) => {
            e.preventDefault();
            const parent = e.currentTarget.parentElement;
            if (!parent) return;
            const rect = parent.getBoundingClientRect();
            const onMove = (ev: PointerEvent) => {
              const ratio = isVertical
                ? (ev.clientX - rect.left) / rect.width
                : (ev.clientY - rect.top) / rect.height;
              props.onUpdateSplitRatio(node.id, ratio);
            };
            const onUp = () => {
              window.removeEventListener('pointermove', onMove);
              window.removeEventListener('pointerup', onUp);
            };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
          }}
          className={`shrink-0 bg-[var(--background-modifier-border)] transition-colors hover:bg-[var(--interactive-accent)] ${
            isVertical ? 'w-[1px] cursor-col-resize hover:w-[3px]' : 'h-[1px] cursor-row-resize hover:h-[3px]'
          }`}
        />
        <div style={{ flex: 1 - node.ratio }} className="min-h-0 min-w-0 overflow-hidden">
          <WorkspacePanes {...props} node={node.second} />
        </div>
      </div>
    );
  }

  return <LeafPane leaf={node} {...props} />;
}

function LeafPane({
  leaf,
  activeLeafId,
  files,
  index,
  config,
  adapter,
  onFocusLeaf,
  onSelectTab,
  onCloseTab,
  onPinTab,
  onCloseOtherTabs,
  onSetTabMode,
  onSplitLeaf,
  onNavigateHistory,
  onNewTab,
  onChangeFileContent,
  onOpenNote,
  onChangeGraphSettings,
  onFilterTag,
  onHoverLink,
  onContextMenu,
  onNotify,
}: WorkspacePanesProps & { leaf: PaneLeaf }) {
  const activeTab = leaf.tabs.find((t) => t.id === leaf.activeTabId) ?? null;
  const activeFile = activeTab ? index.filesByPath.get(activeTab.path) ?? null : null;
  const parsedNote = activeTab ? index.notesByPath.get(activeTab.path) : undefined;
  const isFocusedLeaf = leaf.id === activeLeafId;

  const canGoBack = activeTab ? activeTab.historyIndex > 0 : false;
  const canGoForward = activeTab ? activeTab.historyIndex < activeTab.history.length - 1 : false;

  return (
    <div
      onMouseDown={() => {
        if (!isFocusedLeaf) onFocusLeaf(leaf.id);
      }}
      className="flex h-full w-full min-h-0 min-w-0 flex-col bg-[var(--background-primary)]"
    >
      {/* Tab Bar */}
      <div className="flex h-9 shrink-0 items-center border-b border-[var(--background-modifier-border)] bg-[var(--titlebar-background)]">
        <div className="flex min-w-0 flex-1 items-center overflow-x-auto">
          {leaf.tabs.map((tab) => {
            const isActive = tab.id === activeTab?.id;
            return (
              <div
                key={tab.id}
                onContextMenu={(e) => {
                  e.preventDefault();
                  onContextMenu(e, [
                    {
                      id: 'pin',
                      label: tab.pinned ? 'Unpin tab' : 'Pin tab',
                      onSelect: () => onPinTab(leaf.id, tab.id),
                    },
                    {
                      id: 'split-r',
                      label: 'Split right',
                      onSelect: () => onSplitLeaf(leaf.id, 'vertical'),
                    },
                    {
                      id: 'split-d',
                      label: 'Split down',
                      onSelect: () => onSplitLeaf(leaf.id, 'horizontal'),
                    },
                    {
                      id: 'copy-path',
                      label: 'Copy path',
                      disabled: tab.type === 'graph',
                      onSelect: () => {
                        navigator.clipboard?.writeText(tab.path).catch(() => {});
                      },
                    },
                    { id: 'sep', label: '', separator: true, onSelect: () => {} },
                    {
                      id: 'close-others',
                      label: 'Close others',
                      onSelect: () => onCloseOtherTabs(leaf.id, tab.id),
                    },
                    {
                      id: 'close',
                      label: 'Close tab',
                      onSelect: () => onCloseTab(leaf.id, tab.id),
                    },
                  ]);
                }}
                className={`group flex h-9 max-w-[200px] shrink-0 items-center gap-1.5 border-r border-[var(--background-modifier-border)] px-3 text-[12px] transition-colors ${
                  isActive
                    ? 'bg-[var(--background-primary)] font-medium text-[var(--text-normal)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)] hover:text-[var(--text-normal)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectTab(leaf.id, tab.id)}
                  className="flex min-w-0 items-center gap-1.5 whitespace-nowrap"
                >
                  {tab.pinned && <Pin size={11} className="shrink-0 text-[var(--text-accent)]" />}
                  {tab.type === 'graph' && <GitFork size={12} className="shrink-0 text-[var(--text-accent)]" />}
                  {tab.type === 'canvas' && <LayoutGrid size={12} className="shrink-0 text-[var(--text-accent)]" />}
                  <span className="truncate">{tab.title}</span>
                </button>
                <button
                  type="button"
                  aria-label={`Close tab ${tab.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(leaf.id, tab.id);
                  }}
                  className="ml-0.5 rounded p-0.5 text-[var(--text-faint)] opacity-0 transition-opacity hover:bg-[var(--background-modifier-hover)] hover:text-[var(--text-normal)] group-hover:opacity-100 focus:opacity-100"
                >
                  <X size={11} />
                </button>
              </div>
            );
          })}
          <button
            type="button"
            title="New note tab"
            aria-label="New note tab"
            onClick={() => onNewTab(leaf.id)}
            className="mx-1 shrink-0 rounded p-1 text-[var(--text-faint)] hover:bg-[var(--background-modifier-hover)] hover:text-[var(--text-normal)]"
          >
            <Plus size={14} />
          </button>
        </div>

        {/* Pane Controls */}
        <div className="flex shrink-0 items-center gap-0.5 px-1.5">
          <button
            type="button"
            disabled={!canGoBack}
            title="Navigate back"
            aria-label="Navigate back"
            onClick={() => activeTab && onNavigateHistory(leaf.id, activeTab.id, -1)}
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)] disabled:opacity-30"
          >
            <ArrowLeft size={13} />
          </button>
          <button
            type="button"
            disabled={!canGoForward}
            title="Navigate forward"
            aria-label="Navigate forward"
            onClick={() => activeTab && onNavigateHistory(leaf.id, activeTab.id, 1)}
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)] disabled:opacity-30"
          >
            <ArrowRight size={13} />
          </button>

          {activeTab?.type === 'note' && (
            <div className="mx-1 flex items-center rounded border border-[var(--background-modifier-border)] bg-[var(--background-secondary)] p-0.5">
              {(
                [
                  { id: 'live', label: 'Live Preview', icon: Eye },
                  { id: 'source', label: 'Source Mode', icon: Code2 },
                  { id: 'reading', label: 'Reading View', icon: BookOpen },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  title={label}
                  aria-label={label}
                  aria-pressed={activeTab.mode === id}
                  onClick={() => onSetTabMode(leaf.id, activeTab.id, id)}
                  className={`rounded p-1 transition-colors ${
                    activeTab.mode === id
                      ? 'bg-[var(--background-modifier-active-hover)] text-[var(--text-accent)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'
                  }`}
                >
                  <Icon size={12.5} />
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            title="Split right"
            aria-label="Split pane right"
            onClick={() => onSplitLeaf(leaf.id, 'vertical')}
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)] hover:text-[var(--text-normal)]"
          >
            <Columns2 size={13} />
          </button>
          <button
            type="button"
            title="Split down"
            aria-label="Split pane down"
            onClick={() => onSplitLeaf(leaf.id, 'horizontal')}
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)] hover:text-[var(--text-normal)]"
          >
            <Rows2 size={13} />
          </button>
        </div>
      </div>

      {/* Pane Body */}
      <div className="min-h-0 flex-1 overflow-hidden">
        {!activeTab ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-[var(--text-muted)]">
            <p className="text-[13px]">No file is open</p>
            <button
              type="button"
              onClick={() => onNewTab(leaf.id)}
              className="rounded bg-[var(--interactive-accent)] px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--text-on-accent)] hover:bg-[var(--interactive-accent-hover)]"
            >
              Create new note
            </button>
          </div>
        ) : activeTab.type === 'graph' ? (
          <GraphView
            files={files}
            index={index}
            settings={config.graph}
            onChangeSettings={onChangeGraphSettings}
            onOpenNote={(p) => onOpenNote(leaf.id, p)}
          />
        ) : activeTab.type === 'canvas' && activeFile ? (
          <CanvasView
            path={activeFile.path}
            content={activeFile.content}
            files={files}
            onChangeContent={(next) => onChangeFileContent(activeFile.path, next)}
            onOpenNote={(p) => onOpenNote(leaf.id, p)}
          />
        ) : activeFile && activeTab.mode === 'reading' ? (
          <ReadingView
            path={activeFile.path}
            content={activeFile.content}
            cssclasses={parsedNote?.cssclasses ?? []}
            themeMode={config.appearance.themeMode}
            index={index}
            adapter={adapter}
            onChangeContent={(next) => onChangeFileContent(activeFile.path, next)}
            onOpenNote={(p, newTab) => onOpenNote(leaf.id, p, newTab)}
            onFilterTag={onFilterTag}
            onHoverLink={onHoverLink}
          />
        ) : activeFile ? (
          <GraphiteEditor
            path={activeFile.path}
            content={activeFile.content}
            mode={activeTab.mode}
            cssclasses={parsedNote?.cssclasses ?? []}
            showLineNumbers={config.appearance.showLineNumbers}
            vimMode={config.editor.vimMode}
            outlinerMode={config.editor.outlinerMode}
            themeMode={config.appearance.themeMode}
            index={index}
            adapter={adapter}
            scrollLine={activeTab.scrollLine}
            onChangeContent={(next) => onChangeFileContent(activeFile.path, next)}
            onOpenNote={(p, newTab) => onOpenNote(leaf.id, p, newTab)}
            onHoverLink={onHoverLink}
            onContextMenu={onContextMenu}
            onNotify={onNotify}
          />
        ) : (
          <div className="flex h-full items-center justify-center text-[13px] text-[var(--text-muted)]">
            File not found: {activeTab.path}
          </div>
        )}
      </div>
    </div>
  );
}
