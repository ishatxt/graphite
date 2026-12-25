import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Search, X } from 'lucide-react';
import { searchVault } from '../core/indexer';
import type { VaultFile } from '../types/graphite';

interface SearchPanelProps {
  files: VaultFile[];
  query: string;
  onChangeQuery: (q: string) => void;
  tagFilter: string;
  onChangeTagFilter: (tag: string) => void;
  onOpenMatch: (path: string, line?: number) => void;
}

export function SearchPanel({
  files,
  query,
  onChangeQuery,
  tagFilter,
  onChangeTagFilter,
  onOpenMatch,
}: SearchPanelProps) {
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [useRegex, setUseRegex] = useState(false);
  const [pathFilter, setPathFilter] = useState('');
  const [collapsedFiles, setCollapsedFiles] = useState<Set<string>>(() => new Set());

  const results = useMemo(() => {
    if (!query.trim() && !pathFilter.trim() && !tagFilter.trim()) return [];
    return searchVault(files, {
      query,
      caseSensitive,
      useRegex,
      pathFilter,
      tagFilter,
    });
  }, [files, query, caseSensitive, useRegex, pathFilter, tagFilter]);

  const totalMatches = results.reduce((acc, r) => acc + r.matches.length, 0);

  const toggleCollapse = (path: string) => {
    setCollapsedFiles((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2 border-b border-[var(--background-modifier-border)] p-2.5">
        <div className="relative flex items-center">
          <Search size={13} className="pointer-events-none absolute left-2.5 text-[var(--text-faint)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => onChangeQuery(e.target.value)}
            placeholder="Search notes..."
            aria-label="Global search query"
            className="w-full rounded border border-[var(--background-modifier-border)] bg-[var(--background-modifier-form-field)] py-1.5 pl-8 pr-14 text-[12.5px] text-[var(--text-normal)] placeholder:text-[var(--text-faint)] focus:border-[var(--interactive-accent)] focus:outline-none"
          />
          <div className="absolute right-1 flex items-center gap-0.5">
            {query && (
              <button
                type="button"
                aria-label="Clear search query"
                onClick={() => onChangeQuery('')}
                className="rounded p-1 text-[var(--text-faint)] hover:text-[var(--text-normal)]"
              >
                <X size={12} />
              </button>
            )}
            <button
              type="button"
              onClick={() => setCaseSensitive((v) => !v)}
              title="Match case"
              aria-label="Toggle case sensitive search"
              aria-pressed={caseSensitive}
              className={`rounded px-1 py-0.5 font-mono text-[10.5px] ${
                caseSensitive
                  ? 'bg-[var(--interactive-accent)] text-[var(--text-on-accent)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)]'
              }`}
            >
              Aa
            </button>
            <button
              type="button"
              onClick={() => setUseRegex((v) => !v)}
              title="Regular expression"
              aria-label="Toggle regex search"
              aria-pressed={useRegex}
              className={`rounded px-1 py-0.5 font-mono text-[10.5px] ${
                useRegex
                  ? 'bg-[var(--interactive-accent)] text-[var(--text-on-accent)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)]'
              }`}
            >
              .*
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <input
            type="text"
            value={pathFilter}
            onChange={(e) => setPathFilter(e.target.value)}
            placeholder="path:folder/"
            aria-label="Filter by path"
            className="rounded border border-[var(--background-modifier-border)] bg-[var(--background-modifier-form-field)] px-2 py-1 font-mono text-[11px] text-[var(--text-normal)] placeholder:text-[var(--text-faint)] focus:border-[var(--interactive-accent)] focus:outline-none"
          />
          <input
            type="text"
            value={tagFilter}
            onChange={(e) => onChangeTagFilter(e.target.value)}
            placeholder="#tag"
            aria-label="Filter by tag"
            className="rounded border border-[var(--background-modifier-border)] bg-[var(--background-modifier-form-field)] px-2 py-1 font-mono text-[11px] text-[var(--text-normal)] placeholder:text-[var(--text-faint)] focus:border-[var(--interactive-accent)] focus:outline-none"
          />
        </div>

        {(query.trim() || pathFilter.trim() || tagFilter.trim()) && (
          <div className="font-mono text-[11px] tabular-nums text-[var(--text-faint)]">
            {results.length} {results.length === 1 ? 'note' : 'notes'} · {totalMatches}{' '}
            {totalMatches === 1 ? 'match' : 'matches'}
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-1.5 py-2">
        {!query.trim() && !pathFilter.trim() && !tagFilter.trim() ? (
          <p className="px-3 py-6 text-center text-[12px] text-[var(--text-faint)]">
            Type to search across all notes, or filter by path or #tag.
          </p>
        ) : results.length === 0 ? (
          <p className="px-3 py-6 text-center text-[12px] text-[var(--text-muted)]">
            No matching notes found.
          </p>
        ) : (
          <div className="space-y-2">
            {results.map((item) => {
              const isCollapsed = collapsedFiles.has(item.path);
              return (
                <div key={item.path}>
                  <button
                    type="button"
                    onClick={() =>
                      item.matches.length > 0 ? toggleCollapse(item.path) : onOpenMatch(item.path)
                    }
                    className="flex w-full items-center gap-1 rounded px-1.5 py-1 text-left text-[12.5px] font-medium text-[var(--text-normal)] hover:bg-[var(--background-modifier-hover)]"
                  >
                    {item.matches.length > 0 &&
                      (isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />)}
                    <span className="truncate">{item.title}</span>
                    {item.matches.length > 0 && (
                      <span className="ml-auto font-mono text-[10.5px] tabular-nums text-[var(--text-faint)]">
                        {item.matches.length}
                      </span>
                    )}
                  </button>
                  {!isCollapsed && item.matches.length > 0 && (
                    <div className="mt-0.5 space-y-0.5 pl-4">
                      {item.matches.map((m, idx) => (
                        <button
                          key={`${item.path}-${m.line}-${idx}`}
                          type="button"
                          onClick={() => onOpenMatch(item.path, m.line)}
                          className="block w-full truncate rounded px-2 py-1 text-left text-[11.5px] text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)] hover:text-[var(--text-normal)]"
                        >
                          <span className="mr-1.5 font-mono text-[10.5px] tabular-nums text-[var(--text-faint)]">
                            {m.line}
                          </span>
                          <span>{m.lineText.slice(0, m.matchStart)}</span>
                          <mark className="rounded-sm bg-[rgba(124,58,237,0.3)] px-0.5 text-[var(--text-normal)]">
                            {m.lineText.slice(m.matchStart, m.matchEnd)}
                          </mark>
                          <span>{m.lineText.slice(m.matchEnd)}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
