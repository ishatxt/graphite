import { type PointerEvent } from 'react';
import { Cpu, Database, Gauge, HardDrive, Package } from 'lucide-react';

interface BenchmarkRow {
  id: string;
  label: string;
  icon: typeof Cpu;
  graphiteLabel: string;
  graphiteSub: string;
  graphitePct: number;
  obsidianLabel: string;
  obsidianSub: string;
  obsidianPct: number;
  badge: string;
}

const BENCHMARKS: BenchmarkRow[] = [
  {
    id: 'startup',
    label: 'Cold Startup Time',
    icon: Cpu,
    graphiteLabel: '~65 ms',
    graphiteSub: 'Native binary + lazy workspace load',
    graphitePct: 7,
    obsidianLabel: '~950 ms',
    obsidianSub: 'Electron + Chromium boot',
    obsidianPct: 100,
    badge: '~14x faster',
  },
  {
    id: 'ram',
    label: 'Idle Memory (RAM)',
    icon: HardDrive,
    graphiteLabel: '~28 MB',
    graphiteSub: 'Pure Rust + native GPU context',
    graphitePct: 9,
    obsidianLabel: '~320 MB',
    obsidianSub: 'Chromium renderer + JS heap',
    obsidianPct: 100,
    badge: '~11x lighter',
  },
  {
    id: 'search',
    label: '10,000-Note Search (FTS5)',
    icon: Database,
    graphiteLabel: '< 4 ms',
    graphiteSub: 'Embedded SQLite FTS5 index',
    graphitePct: 5,
    obsidianLabel: '~85 ms',
    obsidianSub: 'JS-layer vault text scan',
    obsidianPct: 100,
    badge: '~21x faster',
  },
  {
    id: 'size',
    label: 'Installer / Binary Size',
    icon: Package,
    graphiteLabel: '~12 MB',
    graphiteSub: 'Single self-contained executable',
    graphitePct: 9,
    obsidianLabel: '~140 MB',
    obsidianSub: 'Bundled Electron runtime',
    obsidianPct: 100,
    badge: '~11x smaller',
  },
  {
    id: 'graph',
    label: 'Graph View Rendering',
    icon: Gauge,
    graphiteLabel: 'Native 60–144 FPS GPU',
    graphiteSub: 'Direct egui/wgpu vector painting',
    graphitePct: 96,
    obsidianLabel: 'WebGL / Chromium overhead',
    obsidianSub: 'Browser compositor & GC pauses',
    obsidianPct: 48,
    badge: 'Zero GC jank',
  },
];

function handleSpotlightMove(e: PointerEvent<HTMLDivElement>) {
  const rect = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
  e.currentTarget.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
}

export function EngineBenchmarks() {
  return (
    <section
      id="engine"
      className="relative border-t border-[var(--g-line)] py-[var(--space-6)]"
    >
      <div className="site-grid">
        <div className="col-span-4 mb-[var(--space-4)] md:col-span-8 md:mb-[var(--space-5)]">
          <p className="mb-[var(--space-3)] text-[length:var(--text-label)] font-semibold leading-[var(--leading-label)] tracking-[var(--tracking-label)] text-[var(--g-muted)] uppercase">
            Speed Benchmarks
          </p>
          <h2 className="text-[length:var(--text-h2)] font-bold leading-[var(--leading-heading)] tracking-[var(--tracking-heading)] text-[var(--g-text)]">
            Pure Rust vs. Electron. Numbers that feel instant.
          </h2>
          <p className="measure-65 mt-[var(--space-3)] text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--g-muted)]">
            Head-to-head desktop performance comparing{' '}
            <span className="font-semibold text-[var(--g-text)]">Graphite (Pure Rust + Native GPU)</span>{' '}
            against{' '}
            <span className="font-semibold text-[var(--g-muted)]">Obsidian (Electron + Chromium)</span>.
          </p>
        </div>

        <div className="col-span-4 mb-[var(--space-5)] flex flex-wrap items-center gap-[var(--space-3)] text-[length:var(--text-label)] leading-[var(--leading-label)] md:col-span-4 md:justify-self-end md:self-end">
          <div className="flex items-center gap-[var(--space-2)]">
            <span className="h-[var(--space-2)] w-[var(--space-2)] rounded-full bg-[var(--g-accent)]" />
            <span className="font-semibold text-[var(--g-text)]">Graphite (Rust)</span>
          </div>
          <div className="flex items-center gap-[var(--space-2)]">
            <span className="h-[var(--space-2)] w-[var(--space-2)] rounded-full bg-[var(--g-line)]" />
            <span className="text-[var(--g-muted)]">Obsidian (Electron)</span>
          </div>
        </div>

        {/* Head-to-head benchmark bars */}
        <div
          onPointerMove={handleSpotlightMove}
          className="ui-card spotlight-card col-span-4 overflow-hidden rounded-xl border border-[var(--g-line)] p-[var(--space-4)] md:col-span-12 md:p-[var(--space-5)]"
        >
          <div className="relative z-10 divide-y divide-[var(--g-line)]">
            {BENCHMARKS.map((row) => {
              const Icon = row.icon;
              return (
                <div key={row.id} className="py-[var(--space-4)] first:pt-[var(--space-1)] last:pb-[var(--space-1)]">
                  <div className="mb-[var(--space-3)] flex flex-wrap items-center justify-between gap-[var(--space-2)]">
                    <div className="flex items-center gap-[var(--space-2)]">
                      <Icon size={15} className="text-[var(--g-muted)]" />
                      <span className="text-[length:var(--text-body)] font-semibold leading-[var(--leading-body)] text-[var(--g-text)]">
                        {row.label}
                      </span>
                    </div>
                    <span className="tabular-nums rounded-full border border-[var(--g-line)] px-[var(--space-2)] py-[var(--space-1)] text-[length:var(--text-label)] font-semibold leading-[var(--leading-label)] text-[var(--g-text)]">
                      {row.badge}
                    </span>
                  </div>

                  <div className="space-y-[var(--space-3)]">
                    {/* Graphite bar */}
                    <div className="grid items-center gap-[var(--space-2)] sm:grid-cols-[150px_1fr_190px] sm:gap-[var(--space-3)]">
                      <span className="text-[length:var(--text-label)] font-semibold leading-[var(--leading-label)] text-[var(--g-text)]">
                        Graphite
                      </span>
                      <div className="h-[var(--space-3)] overflow-hidden rounded-full bg-[var(--g-line)]">
                        <div
                          data-bar-scale={(row.graphitePct / 100).toFixed(3)}
                          className="h-full w-full origin-left rounded-full bg-[var(--g-accent)]"
                          style={{ transform: `scaleX(${(row.graphitePct / 100).toFixed(3)})` }}
                        />
                      </div>
                      <div className="sm:text-right">
                        <span className="tabular-nums text-[length:var(--text-label)] font-semibold leading-[var(--leading-label)] text-[var(--g-text)]">
                          {row.graphiteLabel}
                        </span>
                        <p className="text-[length:var(--text-label)] leading-[var(--leading-label)] text-[var(--g-muted)]">{row.graphiteSub}</p>
                      </div>
                    </div>

                    {/* Obsidian bar */}
                    <div className="grid items-center gap-[var(--space-2)] sm:grid-cols-[150px_1fr_190px] sm:gap-[var(--space-3)]">
                      <span className="text-[length:var(--text-label)] leading-[var(--leading-label)] text-[var(--g-muted)]">Obsidian</span>
                      <div className="h-[var(--space-3)] overflow-hidden rounded-full bg-[var(--g-line)]">
                        <div
                          data-bar-scale={(row.obsidianPct / 100).toFixed(3)}
                          className="h-full w-full origin-left rounded-full bg-[var(--g-muted)]"
                          style={{ transform: `scaleX(${(row.obsidianPct / 100).toFixed(3)})` }}
                        />
                      </div>
                      <div className="sm:text-right">
                        <span className="tabular-nums text-[length:var(--text-label)] leading-[var(--leading-label)] text-[var(--g-muted)]">
                          {row.obsidianLabel}
                        </span>
                        <p className="text-[length:var(--text-label)] leading-[var(--leading-label)] text-[var(--g-muted)]">{row.obsidianSub}</p>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <p className="measure-65 relative z-10 mt-[var(--space-4)] border-t border-[var(--g-line)] pt-[var(--space-3)] text-[length:var(--text-label)] leading-[var(--leading-body)] text-[var(--g-muted)]">
            Illustrative targets comparing a native Rust/egui binary against a typical Electron
            workspace on desktop hardware; actual measurements vary by OS, vault size, and
            installed plugins.
          </p>
        </div>

        {/* Animated SVG Data-Flow Architecture Diagram */}
        <div
          onPointerMove={handleSpotlightMove}
          className="ui-card spotlight-card col-span-4 mt-[var(--space-4)] rounded-xl p-[var(--space-4)] md:col-span-12 md:p-[var(--space-5)]"
        >
          <div className="relative z-10">
            <div className="mb-[var(--space-4)] flex flex-wrap items-center justify-between gap-[var(--space-2)]">
              <h3 className="text-[length:var(--text-h3)] font-bold leading-[var(--leading-heading)] tracking-[var(--tracking-heading)] text-[var(--g-text)]">
                Modular Pure-Rust Crate Pipeline
              </h3>
              <span className="tabular-nums text-[length:var(--text-label)] leading-[var(--leading-label)] text-[var(--g-muted)]">
                0% Electron · UTF-8 Filesystem First
              </span>
            </div>

            <svg
              viewBox="0 0 920 156"
              className="h-auto w-full"
              role="img"
              aria-label="Data flow from vault_core to vault_index SQLite FTS5 and notify to graphite_app eframe and egui native GPU shell"
            >
              {/* Connecting lines */}
              <line
                x1="268"
                y1="78"
                x2="332"
                y2="78"
                stroke="var(--g-line)"
                strokeWidth="2"
              />
              <line
                x1="268"
                y1="78"
                x2="332"
                y2="78"
                stroke="var(--g-muted)"
                strokeWidth="2"
                className="svg-flow-line"
              />
              <polygon points="332,78 323,73 323,83" fill="var(--g-muted)" />

              <line
                x1="588"
                y1="78"
                x2="652"
                y2="78"
                stroke="var(--g-line)"
                strokeWidth="2"
              />
              <line
                x1="588"
                y1="78"
                x2="652"
                y2="78"
                stroke="var(--g-muted)"
                strokeWidth="2"
                className="svg-flow-line"
              />
              <polygon points="652,78 643,73 643,83" fill="var(--g-muted)" />

              {/* Node 1: vault_core */}
              <g>
                <rect
                  x="16"
                  y="24"
                  width="252"
                  height="108"
                  rx="10"
                  fill="transparent"
                  stroke="var(--g-line)"
                  strokeWidth="1.2"
                />
                <text
                  x="36"
                  y="54"
                  fontFamily="Plus Jakarta Sans, sans-serif"
                  fontSize="14"
                  fontWeight="600"
                  fill="var(--g-text)"
                >
                  vault_core
                </text>
                <text
                  x="36"
                  y="78"
                  fontFamily="Plus Jakarta Sans, sans-serif"
                  fontSize="12.5"
                  fill="var(--g-text)"
                >
                  Plain .md parser &amp; graph model
                </text>
                <text
                  x="36"
                  y="104"
                  fontFamily="Plus Jakarta Sans, sans-serif"
                  fontSize="11"
                  fill="var(--g-muted)"
                >
                  pulldown-cmark · [[wikilinks]]
                </text>
              </g>

              {/* Node 2: vault_index */}
              <g>
                <rect
                  x="334"
                  y="24"
                  width="252"
                  height="108"
                  rx="10"
                  fill="transparent"
                  stroke="var(--g-line)"
                  strokeWidth="1.2"
                />
                <text
                  x="354"
                  y="54"
                  fontFamily="Plus Jakarta Sans, sans-serif"
                  fontSize="14"
                  fontWeight="600"
                  fill="var(--g-text)"
                >
                  vault_index
                </text>
                <text
                  x="354"
                  y="78"
                  fontFamily="Plus Jakarta Sans, sans-serif"
                  fontSize="12.5"
                  fill="var(--g-text)"
                >
                  SQLite FTS5 + notify watcher
                </text>
                <text
                  x="354"
                  y="104"
                  fontFamily="Plus Jakarta Sans, sans-serif"
                  fontSize="11"
                  fill="var(--g-muted)"
                >
                  rusqlite · incremental sync
                </text>
              </g>

              {/* Node 3: graphite_app */}
              <g>
                <rect
                  x="654"
                  y="24"
                  width="250"
                  height="108"
                  rx="10"
                  fill="transparent"
                  stroke="var(--g-line)"
                  strokeWidth="1.2"
                />
                <text
                  x="674"
                  y="54"
                  fontFamily="Plus Jakarta Sans, sans-serif"
                  fontSize="14"
                  fontWeight="600"
                  fill="var(--g-text)"
                >
                  graphite_app
                </text>
                <text
                  x="674"
                  y="78"
                  fontFamily="Plus Jakarta Sans, sans-serif"
                  fontSize="12.5"
                  fill="var(--g-text)"
                >
                  eframe + egui native GPU shell
                </text>
                <text
                  x="674"
                  y="104"
                  fontFamily="Plus Jakarta Sans, sans-serif"
                  fontSize="11"
                  fill="var(--g-muted)"
                >
                  Linux · macOS · Windows
                </text>
              </g>
            </svg>
          </div>
        </div>
      </div>
    </section>
  );
}
