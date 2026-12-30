import { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Command,
  FileCode2,
  GitFork,
  Palette,
  Search,
  SlidersHorizontal,
} from 'lucide-react';

interface Pillar {
  num: string;
  title: string;
  summary: string;
  highlights: string[];
}

export const PILLARS: Pillar[] = [
  {
    num: '01',
    title: 'Live Preview + Outliner',
    summary:
      'Write clean plain-text Markdown with inline formatting, [[wikilinks]], YAML Properties, collapsible nested bullets, and structured task states.',
    highlights: ['Inline AST rendering', 'Collapsible bullet trees', 'TODO / DOING / DONE cycling'],
  },
  {
    num: '02',
    title: '60–144 FPS Graph View',
    summary:
      'Explore clusters of ideas with a native GPU force-directed graph, live backlink counts, unlinked mention discovery, and instant local graph scoping.',
    highlights: ['Instant neighbor filtering', 'Backlinks & unlinked mentions', 'Smooth zoom and pan'],
  },
  {
    num: '03',
    title: 'Instant Command & Search',
    summary:
      'Jump anywhere in milliseconds with Ctrl+O Quick Switcher, Ctrl+P Command Palette, and SQLite FTS5 full-text search across 10,000+ notes.',
    highlights: ['Ctrl+O Quick Switcher', 'Ctrl+P Command Palette', 'Sub-4ms FTS5 queries'],
  },
  {
    num: '04',
    title: 'Total Customization',
    summary:
      'Adapt Graphite with native TOML themes, hot-reloading presets, remappable keyboard shortcuts, and a modular pure-Rust plugin architecture.',
    highlights: ['Live TOML themes', 'Custom hotkey bindings', 'Extensible Rust plugins'],
  },
];

function PillarPreview({ activeIndex }: { activeIndex: number }) {
  const [folded, setFolded] = useState(false);

  if (activeIndex === 0) {
    return (
      <div className="ui-card rounded-xl border border-[var(--g-line)] p-[var(--space-4)]">
        <div className="mb-[var(--space-3)] flex items-center justify-between border-b border-[var(--g-line)] pb-[var(--space-3)]">
          <div className="flex items-center gap-[var(--space-2)] text-[length:var(--text-label)] font-semibold leading-[var(--leading-label)] text-[var(--g-text)]">
            <FileCode2 size={14} className="text-[var(--g-muted)]" />
            <span>Journal/2026-12-24.md</span>
          </div>
          <span className="tabular-nums text-[length:var(--text-label)] leading-[var(--leading-label)] text-[var(--g-muted)]">YAML · 3 props</span>
        </div>

        <div className="mb-[var(--space-3)] rounded-md border border-[var(--g-line)] p-[var(--space-3)] tabular-nums text-[length:var(--text-label)] leading-[var(--leading-label)] text-[var(--g-muted)]">
          <div className="flex justify-between py-[var(--space-1)]">
            <span className="text-[var(--g-muted)]">tags</span>
            <span className="text-[var(--g-text)]">[daily, architecture]</span>
          </div>
          <div className="flex justify-between py-[var(--space-1)]">
            <span className="text-[var(--g-muted)]">status</span>
            <span className="text-[var(--g-text)]">in-progress</span>
          </div>
        </div>

        <div className="space-y-[var(--space-2)] text-[length:var(--text-label)] leading-[var(--leading-label)]">
          <button
            type="button"
            onClick={() => setFolded((v) => !v)}
            className="ui-interactive flex w-full origin-left items-center gap-[var(--space-2)] rounded-sm text-left text-[var(--g-text)] hover:opacity-85"
          >
            {folded ? (
              <ChevronRight size={14} className="ui-arrow text-[var(--g-muted)]" />
            ) : (
              <ChevronDown size={14} className="ui-arrow-down text-[var(--g-muted)]" />
            )}
            <span className="font-semibold">Release v0.4 planning notes</span>
            <span className="ml-auto tabular-nums text-[length:var(--text-label)] text-[var(--g-muted)]">
              {folded ? '3 folded' : 'click to fold'}
            </span>
          </button>

          {!folded && (
            <div className="ml-[var(--space-2)] space-y-[var(--space-2)] pl-[var(--space-3)]">
              <div className="flex items-center gap-[var(--space-2)]">
                <span className="tabular-nums rounded border border-[var(--g-line)] px-[var(--space-2)] py-[var(--space-1)] text-[length:var(--text-label)] font-semibold text-[var(--g-muted)]">
                  DONE
                </span>
                <span className="text-[var(--g-muted)] line-through">
                  Benchmark [[vault_index]] startup latency
                </span>
              </div>
              <div className="flex items-center gap-[var(--space-2)]">
                <span className="tabular-nums rounded border border-[var(--g-accent)] px-[var(--space-2)] py-[var(--space-1)] text-[length:var(--text-label)] font-semibold text-[var(--g-accent)]">
                  DOING
                </span>
                <span className="text-[var(--g-text)]">Finalize TOML theme hot-reload</span>
              </div>
              <div className="flex items-center gap-[var(--space-2)]">
                <span className="tabular-nums rounded border border-[var(--g-line)] px-[var(--space-2)] py-[var(--space-1)] text-[length:var(--text-label)] font-semibold text-[var(--g-muted)]">
                  TODO
                </span>
                <span className="text-[var(--g-muted)]">Publish release notes with [[Changelog]]</span>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (activeIndex === 1) {
    return (
      <div className="ui-card rounded-xl border border-[var(--g-line)] p-[var(--space-4)]">
        <div className="mb-[var(--space-3)] flex items-center justify-between border-b border-[var(--g-line)] pb-[var(--space-3)]">
          <div className="flex items-center gap-[var(--space-2)] text-[length:var(--text-label)] font-semibold leading-[var(--leading-label)] text-[var(--g-text)]">
            <GitFork size={14} className="text-[var(--g-muted)]" />
            <span>Global Knowledge Graph</span>
          </div>
          <span className="tabular-nums text-[length:var(--text-label)] leading-[var(--leading-label)] text-[var(--g-muted)]">Depth 2 · 60fps</span>
        </div>

        <svg viewBox="0 0 420 220" className="h-[220px] w-full">
          <g stroke="var(--g-line)" strokeWidth="1.2">
            <line x1="210" y1="108" x2="105" y2="62" />
            <line x1="210" y1="108" x2="318" y2="58" />
            <line x1="210" y1="108" x2="122" y2="168" />
            <line x1="210" y1="108" x2="306" y2="166" />
            <line x1="210" y1="108" x2="210" y2="38" />
            <line x1="105" y1="62" x2="52" y2="120" />
            <line x1="105" y1="62" x2="122" y2="168" />
            <line x1="318" y1="58" x2="372" y2="112" />
            <line x1="318" y1="58" x2="306" y2="166" />
          </g>
          <circle cx="210" cy="108" r="10" fill="var(--g-accent)" />
          <circle cx="105" cy="62" r="6.5" fill="var(--g-text)" />
          <circle cx="318" cy="58" r="7" fill="var(--g-text)" />
          <circle cx="122" cy="168" r="5.5" fill="var(--g-muted)" />
          <circle cx="306" cy="166" r="5.5" fill="var(--g-muted)" />
          <circle cx="210" cy="38" r="5" fill="var(--g-muted)" />
          <circle cx="52" cy="120" r="4" fill="var(--g-line)" />
          <circle cx="372" cy="112" r="4" fill="var(--g-line)" />

          <g fontFamily="Plus Jakarta Sans, sans-serif" fontSize="11" fill="var(--g-muted)">
            <text x="225" y="112" fill="var(--g-text)">
              Rust Core
            </text>
            <text x="58" y="48">vault_core</text>
            <text x="328" y="54">FTS5 Index</text>
            <text x="86" y="190">Backlinks (14)</text>
            <text x="272" y="190">Canvas Nodes</text>
          </g>
        </svg>

        <div className="mt-[var(--space-2)] flex items-center justify-between border-t border-[var(--g-line)] pt-[var(--space-3)] tabular-nums text-[length:var(--text-label)] leading-[var(--leading-label)] text-[var(--g-muted)]">
          <span>14 Linked Mentions</span>
          <span className="text-[var(--g-text)]">3 Unlinked Detected</span>
        </div>
      </div>
    );
  }

  if (activeIndex === 2) {
    const items = [
      { label: 'vault_index/fts5.rs', sub: 'Rust · Matched "incremental indexing"', key: '0.8ms' },
      { label: 'Architecture/Local-First.md', sub: 'Notes · 9 backlinks · #core', key: '1.1ms' },
      { label: 'Command: Toggle Vim Keybindings', sub: 'Editor · Instant apply', key: 'Ctrl+P' },
      { label: 'Command: Open Local Graph', sub: 'Workspace · Split right pane', key: 'Ctrl+G' },
    ];
    return (
      <div className="ui-card rounded-xl border border-[var(--g-line)] p-[var(--space-4)]">
        <div className="mb-[var(--space-3)] flex items-center gap-[var(--space-2)] rounded-lg border border-[var(--g-line)] px-[var(--space-3)] py-[var(--space-2)]">
          <Search size={14} className="text-[var(--g-muted)]" />
          <span className="flex-1 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--g-text)]">incremental index</span>
          <span className="tabular-nums flex items-center gap-[var(--space-1)] rounded border border-[var(--g-line)] px-[var(--space-2)] py-[var(--space-1)] text-[length:var(--text-label)] leading-[var(--leading-label)] text-[var(--g-muted)]">
            <Command size={10} />O
          </span>
        </div>

        <div className="space-y-[var(--space-1)]">
          {items.map((row, idx) => (
            <div
              key={row.label}
              className={`flex items-center justify-between rounded-md px-[var(--space-3)] py-[var(--space-2)] ${
                idx === 0
                  ? 'border border-[var(--g-accent)] text-[var(--g-text)]'
                  : 'border border-transparent text-[var(--g-muted)]'
              }`}
            >
              <div>
                <div className={`text-[length:var(--text-label)] font-semibold leading-[var(--leading-label)] ${idx === 0 ? 'text-[var(--g-text)]' : 'text-[var(--g-muted)]'}`}>
                  {row.label}
                </div>
                <div className="text-[length:var(--text-label)] leading-[var(--leading-label)] text-[var(--g-muted)]">{row.sub}</div>
              </div>
              <span className={`tabular-nums text-[length:var(--text-label)] leading-[var(--leading-label)] ${idx === 0 ? 'text-[var(--g-accent)]' : 'text-[var(--g-muted)]'}`}>{row.key}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="ui-card rounded-xl border border-[var(--g-line)] p-[var(--space-4)]">
      <div className="mb-[var(--space-3)] flex items-center justify-between border-b border-[var(--g-line)] pb-[var(--space-3)]">
        <div className="flex items-center gap-[var(--space-2)] text-[length:var(--text-label)] font-semibold leading-[var(--leading-label)] text-[var(--g-text)]">
          <Palette size={14} className="text-[var(--g-muted)]" />
          <span>.vault/themes/graphite-dark.toml</span>
        </div>
        <span className="tabular-nums text-[length:var(--text-label)] leading-[var(--leading-label)] text-[var(--g-accent)]">Hot Reloading</span>
      </div>

      <pre className="tabular-nums overflow-x-auto rounded-lg border border-[var(--g-line)] p-[var(--space-3)] text-[length:var(--text-label)] leading-[var(--leading-body)] text-[var(--g-muted)]">
        <code>
          <span className="text-[var(--g-text)]">[palette]</span>{'\n'}
          <span className="text-[var(--g-text)]">bg_primary</span> = <span>&quot;#131217&quot;</span>{'\n'}
          <span className="text-[var(--g-text)]">accent</span>     = <span>&quot;#a882ff&quot;</span>{'\n'}
          <span className="text-[var(--g-text)]">text</span>       = <span>&quot;#e6e4ee&quot;</span>{'\n\n'}
          <span className="text-[var(--g-text)]">[metrics]</span>{'\n'}
          <span className="text-[var(--g-text)]">font_size</span>  = <span>16.0</span>{'\n'}
          <span className="text-[var(--g-text)]">line_width</span> = <span>700.0</span>
        </code>
      </pre>

      <div className="mt-[var(--space-3)] flex items-center justify-between border-t border-[var(--g-line)] pt-[var(--space-3)] text-[length:var(--text-label)] leading-[var(--leading-label)] text-[var(--g-muted)]">
        <span className="flex items-center gap-[var(--space-2)]">
          <SlidersHorizontal size={13} className="text-[var(--g-muted)]" />
          <span>Native TOML theme tokens reload in real time</span>
        </span>
        <span className="tabular-nums text-[length:var(--text-label)] text-[var(--g-muted)]">0ms reload</span>
      </div>
    </div>
  );
}

interface PinnedFeaturesProps {
  activeIndex: number;
  onSelectIndex: (index: number) => void;
}

export function PinnedFeatures({ activeIndex, onSelectIndex }: PinnedFeaturesProps) {
  const current = PILLARS[activeIndex] ?? PILLARS[0];

  return (
    <section
      id="features"
      data-pinned-track
      className="pinned-track border-t border-[var(--g-line)]"
    >
      <div className="pinned-stage">
        <div className="site-grid w-full content-center gap-y-[var(--space-3)] pt-[var(--space-6)] pb-[var(--space-4)] md:gap-y-[var(--space-5)] md:py-[var(--space-5)]">
          <div className="col-span-4 md:col-span-8">
            <p className="mb-[var(--space-1)] text-[length:var(--text-label)] font-semibold leading-[var(--leading-label)] tracking-[var(--tracking-label)] text-[var(--g-muted)] uppercase md:mb-[var(--space-3)]">
              Core Capabilities
            </p>
            <h2 className="measure-65 text-[length:var(--text-h2)] font-bold leading-[var(--leading-heading)] tracking-[var(--tracking-heading)] text-[var(--g-text)]">
              Engineered for deep, uninterrupted thinking.
            </h2>
          </div>

          {/* Pillar list */}
          <div className="col-span-4 self-center divide-y divide-[var(--g-line)] border-y border-[var(--g-line)] md:col-span-12 lg:col-span-5">
            {PILLARS.map((pillar, idx) => {
              const isActive = idx === activeIndex;
              return (
                <button
                  key={pillar.num}
                  type="button"
                  onClick={() => onSelectIndex(idx)}
                  className="ui-interactive flex w-full origin-left items-start gap-[var(--space-3)] rounded-sm py-[var(--space-2)] text-left md:gap-[var(--space-4)] md:py-[var(--space-4)]"
                >
                  <span
                    className={`tabular-nums mt-[var(--space-1)] text-[length:var(--text-label)] font-semibold leading-[var(--leading-label)] ${
                      isActive ? 'text-[var(--g-accent)]' : 'text-[var(--g-muted)]'
                    }`}
                  >
                    {pillar.num}
                  </span>
                  <div className="flex-1">
                    <h3
                      className={`text-[length:var(--text-h3)] font-bold leading-[var(--leading-heading)] tracking-[var(--tracking-heading)] ${
                        isActive ? 'text-[var(--g-text)]' : 'text-[var(--g-muted)] group-hover:text-[var(--g-text)]'
                      }`}
                    >
                      {pillar.title}
                    </h3>
                    {isActive && (
                      <div className="mt-[var(--space-1)] space-y-[var(--space-2)] md:mt-[var(--space-2)] md:space-y-[var(--space-3)]">
                        <p className="measure-65 text-[length:var(--text-label)] leading-[var(--leading-body)] text-[var(--g-muted)] md:text-[length:var(--text-body)]">
                          {pillar.summary}
                        </p>
                        <div className="hidden flex-wrap gap-x-[var(--space-4)] gap-y-[var(--space-1)] tabular-nums text-[length:var(--text-label)] leading-[var(--leading-label)] text-[var(--g-text)] md:flex md:gap-y-[var(--space-2)]">
                          {pillar.highlights.map((h) => (
                            <span key={h}>{h}</span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Interactive preview pane */}
          <div className="relative col-span-4 self-center md:col-span-12 lg:col-span-7">
            <div className="relative">
              <div className="mb-[var(--space-2)] flex items-center justify-between tabular-nums text-[length:var(--text-label)] leading-[var(--leading-label)] text-[var(--g-muted)] md:mb-[var(--space-3)]">
                <span data-active-step={current.num}>
                  {current.num} / 0{PILLARS.length} · {current.title}
                </span>
                <div className="flex items-center gap-[var(--space-2)]">
                  {PILLARS.map((p, idx) => (
                    <span
                      key={p.num}
                      className={`h-[var(--space-1)] w-[var(--space-4)] origin-left rounded-full transition-transform duration-300 ${
                        idx === activeIndex ? 'scale-x-100 bg-[var(--g-accent)]' : 'scale-x-50 bg-[var(--g-line)]'
                      }`}
                    />
                  ))}
                </div>
              </div>
              <PillarPreview activeIndex={activeIndex} />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
