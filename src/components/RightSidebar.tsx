import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  GitFork,
  Hash,
  Link2,
  ListTree,
} from 'lucide-react';
import { findUnlinkedMentions, type VaultIndex } from '../core/indexer';
import { getTitleFromPath } from '../core/parser';
import type {
  BacklinkOccurrence,
  GraphSettings,
  RightSidebarTab,
  TagTreeNode,
  VaultFile,
} from '../types/graphite';
import { GraphView } from './GraphView';

interface RightSidebarProps {
  activeTab: RightSidebarTab;
  onSelectTab: (tab: RightSidebarTab) => void;
  activePath: string | null;
  files: VaultFile[];
  index: VaultIndex;
  graphSettings: GraphSettings;
  onChangeGraphSettings: (next: GraphSettings) => void;
  onOpenNote: (path: string, line?: number) => void;
  onLinkMention: (occ: BacklinkOccurrence) => void;
  onFilterTag: (tag: string) => void;
}

const TABS: Array<{ id: RightSidebarTab; label: string; icon: typeof Link2 }> = [
  { id: 'backlinks', label: 'Backlinks', icon: Link2 },
  { id: 'outgoing', label: 'Outgoing', icon: ArrowUpRight },
  { id: 'tags', label: 'Tags', icon: Hash },
  { id: 'outline', label: 'Outline', icon: ListTree },
  { id: 'local-graph', label: 'Local graph', icon: GitFork },
];

export function RightSidebar({
  activeTab,
  onSelectTab,
  activePath,
  files,
  index,
  graphSettings,
  onChangeGraphSettings,
  onOpenNote,
  onLinkMention,
  onFilterTag,
}: RightSidebarProps) {
  const [expandedTags, setExpandedTags] = useState<Set<string>>(() => new Set(['knowledge']));

  const linkedBacklinks = useMemo(
    () => (activePath ? index.incomingByPath.get(activePath) ?? [] : []),
    [activePath, index]
  );

  const unlinkedMentions = useMemo(
    () => (activePath && !activePath.endsWith('.canvas') ? findUnlinkedMentions(activePath, index) : []),
    [activePath, index]
  );

  const outgoingPaths = useMemo(
    () => (activePath ? index.outgoingByPath.get(activePath) ?? [] : []),
    [activePath, index]
  );

  const activeNote = activePath ? index.notesByPath.get(activePath) : undefined;

  const toggleTag = (fullPath: string) => {
    setExpandedTags((prev) => {
      const next = new Set(prev);
      if (next.has(fullPath)) next.delete(fullPath);
      else next.add(fullPath);
      return next;
    });
  };

  const renderTagNode = (node: TagTreeNode, depth: number) => {
    const hasChildren = node.children.length > 0;
    const isOpen = expandedTags.has(node.fullPath);
    return (
      <div key={node.fullPath}>
        <div
          style={{ paddingLeft: 8 + depth * 14 }}
          className="flex items-center gap-1 rounded px-1.5 py-1 text-[12.5px] hover:bg-[var(--background-modifier-hover)]"
        >
          {hasChildren ? (
            <button
              type="button"
              onClick={() => toggleTag(node.fullPath)}
              aria-label={`Toggle tag ${node.fullPath}`}
              className="text-[var(--text-faint)] hover:text-[var(--text-normal)]"
            >
              {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            </button>
          ) : (
            <span className="w-3" />
          )}
          <button
            type="button"
            onClick={() => onFilterTag(node.fullPath)}
            className="flex min-w-0 flex-1 items-baseline justify-between gap-2 text-left"
          >
            <span className="truncate text-[var(--text-normal)]">#{node.name}</span>
            {node.noteCount > 0 && (
              <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-[var(--text-faint)]">
                {node.noteCount}
              </span>
            )}
          </button>
        </div>
        {hasChildren && isOpen && node.children.map((c) => renderTagNode(c, depth + 1))}
      </div>
    );
  };

  return (
    <aside
      aria-label="Inspector sidebar"
      className="graphite-sidebar flex h-full flex-col border-l border-[var(--background-modifier-border)] bg-[var(--background-secondary)]"
    >
      <div
        role="tablist"
        aria-label="Inspector panels"
        className="flex items-center justify-around border-b border-[var(--background-modifier-border)] px-1 py-1"
      >
        {TABS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={label}
              title={label}
              onClick={() => onSelectTab(id)}
              className={`rounded p-1.5 transition-colors ${
                active
                  ? 'bg-[var(--background-modifier-active-hover)] text-[var(--text-accent)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)] hover:text-[var(--text-normal)]'
              }`}
            >
              <Icon size={14} />
            </button>
          );
        })}
      </div>

      <div className="border-b border-[var(--background-modifier-border)] px-3 py-1.5 text-[11.5px] font-medium text-[var(--text-muted)]">
        {TABS.find((t) => t.id === activeTab)?.label}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {activeTab === 'backlinks' && (
          <div className="space-y-4 p-2.5">
            <section>
              <div className="mb-1.5 flex items-baseline justify-between px-1 text-[11.5px] text-[var(--text-muted)]">
                <span className="font-medium">Linked mentions</span>
                <span className="font-mono tabular-nums text-[var(--text-faint)]">
                  {linkedBacklinks.length}
                </span>
              </div>
              {linkedBacklinks.length === 0 ? (
                <p className="px-1 text-[12px] text-[var(--text-faint)]">No linked mentions yet.</p>
              ) : (
                <div className="space-y-1">
                  {linkedBacklinks.map((bl, idx) => (
                    <button
                      key={`${bl.sourcePath}-${bl.line}-${idx}`}
                      type="button"
                      onClick={() => onOpenNote(bl.sourcePath, bl.line)}
                      className="block w-full rounded border border-[var(--background-modifier-border)] bg-[var(--background-primary-alt)] p-2 text-left transition-colors hover:border-[var(--background-modifier-border-hover)]"
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-[12px] font-medium text-[var(--text-normal)]">
                          {bl.sourceTitle}
                        </span>
                        <span className="font-mono text-[10px] tabular-nums text-[var(--text-faint)]">
                          L{bl.line}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-[11.5px] text-[var(--text-muted)]">
                        {bl.context}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section>
              <div className="mb-1.5 flex items-baseline justify-between px-1 text-[11.5px] text-[var(--text-muted)]">
                <span className="font-medium">Unlinked mentions</span>
                <span className="font-mono tabular-nums text-[var(--text-faint)]">
                  {unlinkedMentions.length}
                </span>
              </div>
              {unlinkedMentions.length === 0 ? (
                <p className="px-1 text-[12px] text-[var(--text-faint)]">None found.</p>
              ) : (
                <div className="space-y-1">
                  {unlinkedMentions.map((occ, idx) => (
                    <div
                      key={`${occ.sourcePath}-${occ.line}-${idx}`}
                      className="rounded border border-[var(--background-modifier-border)] bg-[var(--background-primary-alt)] p-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenNote(occ.sourcePath, occ.line)}
                          className="truncate text-[12px] font-medium text-[var(--text-normal)] hover:underline"
                        >
                          {occ.sourceTitle}
                        </button>
                        <button
                          type="button"
                          onClick={() => onLinkMention(occ)}
                          className="shrink-0 rounded border border-[var(--background-modifier-border)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-accent)] hover:bg-[var(--background-modifier-hover)]"
                        >
                          Link
                        </button>
                      </div>
                      <p className="mt-1 line-clamp-2 text-[11.5px] text-[var(--text-muted)]">
                        {occ.context}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {activeTab === 'outgoing' && (
          <div className="space-y-1 p-2.5">
            {outgoingPaths.length === 0 ? (
              <p className="px-1 text-[12px] text-[var(--text-faint)]">
                No outgoing links in this note.
              </p>
            ) : (
              outgoingPaths.map((target) => (
                <button
                  key={target}
                  type="button"
                  onClick={() => onOpenNote(target)}
                  className="block w-full truncate rounded px-2 py-1.5 text-left text-[12.5px] text-[var(--text-normal)] hover:bg-[var(--background-modifier-hover)]"
                >
                  {getTitleFromPath(target)}
                </button>
              ))
            )}
          </div>
        )}

        {activeTab === 'tags' && (
          <div className="p-1.5">
            {index.tagTree.length === 0 ? (
              <p className="px-2 py-4 text-[12px] text-[var(--text-faint)]">No tags yet.</p>
            ) : (
              index.tagTree.map((n) => renderTagNode(n, 0))
            )}
          </div>
        )}

        {activeTab === 'outline' && (
          <div className="space-y-0.5 p-2">
            {!activeNote || activeNote.headings.length === 0 ? (
              <p className="px-2 py-4 text-[12px] text-[var(--text-faint)]">
                No headings in this note.
              </p>
            ) : (
              activeNote.headings.map((h) => (
                <button
                  key={`${h.line}-${h.slug}`}
                  type="button"
                  onClick={() => activePath && onOpenNote(activePath, h.line)}
                  style={{ paddingLeft: 8 + (h.level - 1) * 12 }}
                  className="block w-full truncate rounded py-1 pr-2 text-left text-[12.5px] text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)] hover:text-[var(--text-normal)]"
                >
                  {h.text}
                </button>
              ))
            )}
          </div>
        )}

        {activeTab === 'local-graph' && (
          <div className="h-full min-h-[260px]">
            {activePath ? (
              <GraphView
                files={files}
                index={index}
                settings={graphSettings}
                onChangeSettings={onChangeGraphSettings}
                focusPath={activePath}
                compact
                onOpenNote={(p) => onOpenNote(p)}
              />
            ) : (
              <p className="p-4 text-[12px] text-[var(--text-faint)]">Open a note to view its neighborhood.</p>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
