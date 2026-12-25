import { useEffect, useRef, type PointerEvent } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { Cpu, Database, Gauge, HardDrive, Package } from 'lucide-react';

gsap.registerPlugin(ScrollTrigger);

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
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const bars = section.querySelectorAll<HTMLElement>('[data-bar-width]');

    if (reducedMotion) {
      bars.forEach((bar) => {
        bar.style.width = `${bar.dataset.barWidth ?? '0'}%`;
      });
      return;
    }

    const ctx = gsap.context(() => {
      gsap.fromTo(
        bars,
        { width: '0%' },
        {
          width: (_idx, el: HTMLElement) => `${el.dataset.barWidth ?? '0'}%`,
          duration: 1.05,
          stagger: 0.06,
          ease: 'power3.out',
          scrollTrigger: {
            trigger: section,
            start: 'top 72%',
            once: true,
          },
        },
      );
    }, sectionRef);

    return () => ctx.revert();
  }, []);

  return (
    <section
      id="engine"
      ref={sectionRef}
      className="relative border-t border-[#232327] bg-[#141416] py-24 md:py-32"
    >
      <div className="mx-auto max-w-[1200px] px-6">
        <div className="mb-12 flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <p className="font-mono-tabular mb-3 text-[12px] font-medium tracking-wider text-[#a882ff] uppercase">
              Speed Benchmarks
            </p>
            <h2 className="text-[32px] font-bold tracking-tight text-[#dadada] md:text-[42px] md:leading-[1.12]">
              Pure Rust vs. Electron. Numbers that feel instant.
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-[#999999]">
              Head-to-head desktop performance comparing{' '}
              <span className="font-medium text-[#dadada]">Graphite (Pure Rust + Native GPU)</span>{' '}
              against{' '}
              <span className="font-medium text-[#b3b3b3]">Obsidian (Electron + Chromium)</span>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-[12px]">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-[#a882ff]" />
              <span className="font-medium text-[#dadada]">Graphite (Rust)</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-[#4a4a52]" />
              <span className="text-[#999999]">Obsidian (Electron)</span>
            </div>
          </div>
        </div>

        {/* Head-to-head benchmark bars */}
        <div
          onPointerMove={handleSpotlightMove}
          className="spotlight-card overflow-hidden rounded-xl border border-[#333333] bg-[#1a1a1d] p-5 md:p-8"
        >
          <div className="relative z-10 divide-y divide-[#2a2a2f]">
            {BENCHMARKS.map((row) => {
              const Icon = row.icon;
              return (
                <div key={row.id} className="py-5 first:pt-1 last:pb-1">
                  <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <Icon size={15} className="text-[#a882ff]" />
                      <span className="text-[14.5px] font-semibold text-[#dadada]">
                        {row.label}
                      </span>
                    </div>
                    <span className="font-mono-tabular rounded-full border border-[#7c3aed]/40 bg-[#7c3aed]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#a882ff]">
                      {row.badge}
                    </span>
                  </div>

                  <div className="space-y-3">
                    {/* Graphite bar */}
                    <div className="grid items-center gap-2 sm:grid-cols-[150px_1fr_190px] sm:gap-4">
                      <span className="text-[12px] font-medium text-[#dadada]">
                        Graphite
                      </span>
                      <div className="h-3 overflow-hidden rounded-full bg-[#26262a]">
                        <div
                          data-bar-width={row.graphitePct}
                          className="h-full rounded-full bg-gradient-to-r from-[#7c3aed] to-[#a882ff] shadow-[0_0_16px_rgba(168,130,255,0.45)]"
                          style={{ width: '0%' }}
                        />
                      </div>
                      <div className="sm:text-right">
                        <span className="font-mono-tabular text-[13px] font-semibold text-[#a882ff]">
                          {row.graphiteLabel}
                        </span>
                        <p className="text-[11px] text-[#666666]">{row.graphiteSub}</p>
                      </div>
                    </div>

                    {/* Obsidian bar */}
                    <div className="grid items-center gap-2 sm:grid-cols-[150px_1fr_190px] sm:gap-4">
                      <span className="text-[12px] text-[#999999]">Obsidian</span>
                      <div className="h-3 overflow-hidden rounded-full bg-[#26262a]">
                        <div
                          data-bar-width={row.obsidianPct}
                          className="h-full rounded-full bg-[#4a4a52]"
                          style={{ width: '0%' }}
                        />
                      </div>
                      <div className="sm:text-right">
                        <span className="font-mono-tabular text-[13px] font-medium text-[#999999]">
                          {row.obsidianLabel}
                        </span>
                        <p className="text-[11px] text-[#666666]">{row.obsidianSub}</p>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <p className="relative z-10 mt-5 border-t border-[#2a2a2f] pt-4 text-[11.5px] leading-relaxed text-[#666666]">
            Illustrative targets comparing a native Rust/egui binary against a typical Electron
            workspace on desktop hardware; actual measurements vary by OS, vault size, and
            installed plugins.
          </p>
        </div>

        {/* Animated SVG Data-Flow Architecture Diagram */}
        <div
          onPointerMove={handleSpotlightMove}
          className="spotlight-card mt-4 rounded-xl p-6 md:p-8"
        >
          <div className="relative z-10">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[16px] font-semibold text-[#dadada]">
                Modular Pure-Rust Crate Pipeline
              </h3>
              <span className="font-mono-tabular text-[11.5px] text-[#666666]">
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
                stroke="#333333"
                strokeWidth="2"
              />
              <line
                x1="268"
                y1="78"
                x2="332"
                y2="78"
                stroke="#a882ff"
                strokeWidth="2"
                className="svg-flow-line"
              />
              <polygon points="332,78 323,73 323,83" fill="#a882ff" />

              <line
                x1="588"
                y1="78"
                x2="652"
                y2="78"
                stroke="#333333"
                strokeWidth="2"
              />
              <line
                x1="588"
                y1="78"
                x2="652"
                y2="78"
                stroke="#a882ff"
                strokeWidth="2"
                className="svg-flow-line"
              />
              <polygon points="652,78 643,73 643,83" fill="#a882ff" />

              {/* Node 1: vault_core */}
              <g>
                <rect
                  x="16"
                  y="24"
                  width="252"
                  height="108"
                  rx="10"
                  fill="#1a1a1d"
                  stroke="#333333"
                  strokeWidth="1.2"
                />
                <text
                  x="36"
                  y="54"
                  fontFamily="JetBrains Mono, monospace"
                  fontSize="14"
                  fontWeight="600"
                  fill="#a882ff"
                >
                  vault_core
                </text>
                <text
                  x="36"
                  y="78"
                  fontFamily="Plus Jakarta Sans, sans-serif"
                  fontSize="12.5"
                  fill="#dadada"
                >
                  Plain .md parser &amp; graph model
                </text>
                <text
                  x="36"
                  y="104"
                  fontFamily="JetBrains Mono, monospace"
                  fontSize="11"
                  fill="#666666"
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
                  fill="#1a1a1d"
                  stroke="#7c3aed"
                  strokeOpacity="0.65"
                  strokeWidth="1.3"
                />
                <text
                  x="354"
                  y="54"
                  fontFamily="JetBrains Mono, monospace"
                  fontSize="14"
                  fontWeight="600"
                  fill="#a882ff"
                >
                  vault_index
                </text>
                <text
                  x="354"
                  y="78"
                  fontFamily="Plus Jakarta Sans, sans-serif"
                  fontSize="12.5"
                  fill="#dadada"
                >
                  SQLite FTS5 + notify watcher
                </text>
                <text
                  x="354"
                  y="104"
                  fontFamily="JetBrains Mono, monospace"
                  fontSize="11"
                  fill="#666666"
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
                  fill="#1a1a1d"
                  stroke="#333333"
                  strokeWidth="1.2"
                />
                <text
                  x="674"
                  y="54"
                  fontFamily="JetBrains Mono, monospace"
                  fontSize="14"
                  fontWeight="600"
                  fill="#a882ff"
                >
                  graphite_app
                </text>
                <text
                  x="674"
                  y="78"
                  fontFamily="Plus Jakarta Sans, sans-serif"
                  fontSize="12.5"
                  fill="#dadada"
                >
                  eframe + egui native GPU shell
                </text>
                <text
                  x="674"
                  y="104"
                  fontFamily="JetBrains Mono, monospace"
                  fontSize="11"
                  fill="#666666"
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
