import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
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

gsap.registerPlugin(ScrollTrigger);

interface Pillar {
  num: string;
  title: string;
  summary: string;
  highlights: string[];
}

const PILLARS: Pillar[] = [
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
      <div className="rounded-xl border border-[#333333] bg-[#1e1e1e] p-6">
        <div className="mb-4 flex items-center justify-between border-b border-[#2a2a2d] pb-3">
          <div className="flex items-center gap-2 text-[12px] font-medium text-[#dcddde]">
            <FileCode2 size={14} className="text-[#a882ff]" />
            <span>Journal/2026-12-24.md</span>
          </div>
          <span className="font-mono-tabular text-[11px] text-[#666666]">YAML · 3 props</span>
        </div>

        <div className="mb-4 rounded-md border border-[#2f2f34] bg-[#242426] p-3 font-mono-tabular text-[11.5px] text-[#999999]">
          <div className="flex justify-between py-0.5">
            <span className="text-[#666666]">tags</span>
            <span className="text-[#a882ff]">[daily, architecture]</span>
          </div>
          <div className="flex justify-between py-0.5">
            <span className="text-[#666666]">status</span>
            <span className="text-[#dcddde]">in-progress</span>
          </div>
        </div>

        <div className="space-y-2.5 text-[13.5px]">
          <button
            type="button"
            onClick={() => setFolded((v) => !v)}
            className="flex w-full items-center gap-2 text-left text-[#dcddde] hover:text-white"
          >
            {folded ? (
              <ChevronRight size={14} className="text-[#a882ff]" />
            ) : (
              <ChevronDown size={14} className="text-[#a882ff]" />
            )}
            <span className="font-medium">Release v0.4 planning notes</span>
            <span className="ml-auto font-mono-tabular text-[10.5px] text-[#666666]">
              {folded ? '3 folded' : 'click to fold'}
            </span>
          </button>

          {!folded && (
            <div className="ml-2 space-y-2 border-l border-[#333333] pl-4">
              <div className="flex items-center gap-2.5">
                <span className="font-mono-tabular rounded border border-[#333333] bg-[#262626] px-1.5 py-0.5 text-[10px] font-semibold text-[#a882ff]">
                  DONE
                </span>
                <span className="text-[#666666] line-through">
                  Benchmark [[vault_index]] startup latency
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="font-mono-tabular rounded border border-[#7c3aed]/50 bg-[#7c3aed]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#a882ff]">
                  DOING
                </span>
                <span className="text-[#dadada]">Finalize TOML theme hot-reload</span>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="font-mono-tabular rounded border border-[#333333] bg-[#262626] px-1.5 py-0.5 text-[10px] font-semibold text-[#999999]">
                  TODO
                </span>
                <span className="text-[#999999]">Publish release notes with [[Changelog]]</span>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (activeIndex === 1) {
    return (
      <div className="rounded-xl border border-[#333333] bg-[#1e1e1e] p-6">
        <div className="mb-3 flex items-center justify-between border-b border-[#2a2a2d] pb-3">
          <div className="flex items-center gap-2 text-[12px] font-medium text-[#dcddde]">
            <GitFork size={14} className="text-[#a882ff]" />
            <span>Global Knowledge Graph</span>
          </div>
          <span className="font-mono-tabular text-[11px] text-[#666666]">Depth 2 · 60fps</span>
        </div>

        <svg viewBox="0 0 420 220" className="h-[220px] w-full">
          <g stroke="#333333" strokeWidth="1.2">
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
          <g stroke="#7c3aed" strokeOpacity="0.45" strokeWidth="1.4">
            <line x1="210" y1="108" x2="318" y2="58" />
            <line x1="210" y1="108" x2="105" y2="62" />
          </g>
          <circle cx="210" cy="108" r="24" fill="#7c3aed" opacity="0.16" />
          <circle cx="210" cy="108" r="10" fill="#a882ff" />
          <circle cx="105" cy="62" r="6.5" fill="#dcddde" />
          <circle cx="318" cy="58" r="7" fill="#a882ff" opacity="0.9" />
          <circle cx="122" cy="168" r="5.5" fill="#999999" />
          <circle cx="306" cy="166" r="5.5" fill="#999999" />
          <circle cx="210" cy="38" r="5" fill="#7c3aed" />
          <circle cx="52" cy="120" r="4" fill="#666666" />
          <circle cx="372" cy="112" r="4" fill="#666666" />

          <g fontFamily="JetBrains Mono, monospace" fontSize="10.5" fill="#999999">
            <text x="225" y="112" fill="#dcddde">
              Rust Core
            </text>
            <text x="58" y="48">vault_core</text>
            <text x="328" y="54">FTS5 Index</text>
            <text x="86" y="190">Backlinks (14)</text>
            <text x="272" y="190">Canvas Nodes</text>
          </g>
        </svg>

        <div className="mt-2 flex items-center justify-between border-t border-[#2a2a2d] pt-3 font-mono-tabular text-[11px] text-[#999999]">
          <span>14 Linked Mentions</span>
          <span className="text-[#a882ff]">3 Unlinked Detected</span>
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
      <div className="rounded-xl border border-[#333333] bg-[#1e1e1e] p-5">
        <div className="mb-3 flex items-center gap-2.5 rounded-lg border border-[#7c3aed]/50 bg-[#141416] px-3.5 py-2.5">
          <Search size={14} className="text-[#a882ff]" />
          <span className="flex-1 text-[13.5px] text-[#dcddde]">incremental index</span>
          <span className="font-mono-tabular flex items-center gap-1 rounded border border-[#333333] bg-[#212121] px-1.5 py-0.5 text-[10px] text-[#999999]">
            <Command size={10} />O
          </span>
        </div>

        <div className="space-y-1">
          {items.map((row, idx) => (
            <div
              key={row.label}
              className={`flex items-center justify-between rounded-md px-3 py-2.5 ${
                idx === 0
                  ? 'border border-[#7c3aed]/35 bg-[#7c3aed]/12 text-[#dcddde]'
                  : 'border border-transparent text-[#999999]'
              }`}
            >
              <div>
                <div className={`text-[13px] font-medium ${idx === 0 ? 'text-[#dcddde]' : 'text-[#c4c5c8]'}`}>
                  {row.label}
                </div>
                <div className="text-[11px] text-[#666666]">{row.sub}</div>
              </div>
              <span className="font-mono-tabular text-[11px] text-[#a882ff]">{row.key}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-[#333333] bg-[#1c1c1c] p-6">
      <div className="mb-4 flex items-center justify-between border-b border-[#2a2a2d] pb-3">
        <div className="flex items-center gap-2 text-[12px] font-medium text-[#dadada]">
          <Palette size={14} className="text-[#a882ff]" />
          <span>.vault/themes/graphite-dark.toml</span>
        </div>
        <span className="font-mono-tabular text-[11px] text-[#a882ff]">Hot Reloading</span>
      </div>

      <pre className="font-mono-tabular overflow-x-auto rounded-lg border border-[#2a2a2d] bg-[#141416] p-4 text-[12px] leading-relaxed text-[#999999]">
        <code>
          <span className="text-[#a882ff]">[palette]</span>{'\n'}
          <span className="text-[#dadada]">bg_primary</span> = <span className="text-[#88c0d0]">&quot;#1c1c1c&quot;</span>{'\n'}
          <span className="text-[#dadada]">accent</span>     = <span className="text-[#a882ff]">&quot;#a882ff&quot;</span>{'\n'}
          <span className="text-[#dadada]">text</span>       = <span className="text-[#88c0d0]">&quot;#dadada&quot;</span>{'\n\n'}
          <span className="text-[#a882ff]">[metrics]</span>{'\n'}
          <span className="text-[#dadada]">font_size</span>  = <span className="text-[#88c0d0]">16.0</span>{'\n'}
          <span className="text-[#dadada]">line_width</span> = <span className="text-[#88c0d0]">700.0</span>
        </code>
      </pre>

      <div className="mt-4 flex items-center justify-between border-t border-[#2a2a2d] pt-3 text-[12px] text-[#999999]">
        <span className="flex items-center gap-1.5">
          <SlidersHorizontal size={13} className="text-[#a882ff]" />
          <span>Native TOML theme tokens reload in real time</span>
        </span>
        <span className="font-mono-tabular text-[11px] text-[#666666]">0ms reload</span>
      </div>
    </div>
  );
}

export function PinnedFeatures() {
  const sectionRef = useRef<HTMLElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;

    const mm = gsap.matchMedia();

    mm.add('(min-width: 1024px) and (prefers-reduced-motion: no-preference)', () => {
      ScrollTrigger.create({
        trigger: section,
        start: 'top top',
        end: '+=220%',
        pin: true,
        scrub: 0.35,
        onUpdate: (self) => {
          const next = Math.min(
            PILLARS.length - 1,
            Math.floor(self.progress * PILLARS.length),
          );
          setActiveIndex((prev) => (prev === next ? prev : next));
        },
      });
    });

    return () => mm.revert();
  }, []);

  const current = PILLARS[activeIndex];

  return (
    <section
      id="features"
      ref={sectionRef}
      className="relative border-t border-[#232327] bg-[#141416]"
    >
      <div className="mx-auto flex min-h-screen max-w-[1200px] flex-col justify-center px-6 py-24 lg:py-16">
        <div className="mb-10 max-w-xl">
          <p className="font-mono-tabular mb-3 text-[12px] font-medium tracking-wider text-[#a882ff] uppercase">
            Core Capabilities
          </p>
          <h2 className="text-[32px] font-bold tracking-tight text-[#dcddde] md:text-[42px] md:leading-[1.12]">
            Engineered for deep, uninterrupted thinking.
          </h2>
        </div>

        <div className="grid items-center gap-10 lg:grid-cols-[1fr_1.1fr] lg:gap-14">
          {/* Pillar list */}
          <div className="divide-y divide-[#252529] border-y border-[#252529]">
            {PILLARS.map((pillar, idx) => {
              const isActive = idx === activeIndex;
              return (
                <button
                  key={pillar.num}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  className="group flex w-full items-start gap-5 py-5 text-left transition-colors"
                >
                  <span
                    className={`font-mono-tabular mt-0.5 text-[12px] font-semibold transition-colors ${
                      isActive ? 'text-[#a882ff]' : 'text-[#666666] group-hover:text-[#999999]'
                    }`}
                  >
                    {pillar.num}
                  </span>
                  <div className="flex-1">
                    <h3
                      className={`text-[18px] font-semibold tracking-tight transition-colors ${
                        isActive ? 'text-[#dcddde]' : 'text-[#808086] group-hover:text-[#c4c5c8]'
                      }`}
                    >
                      {pillar.title}
                    </h3>
                    {isActive && (
                      <div className="mt-2.5 space-y-3">
                        <p className="text-[14px] leading-relaxed text-[#999999]">
                          {pillar.summary}
                        </p>
                        <div className="flex flex-wrap gap-x-5 gap-y-1.5 font-mono-tabular text-[11.5px] text-[#a882ff]">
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
          <div className="relative">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-6 rounded-3xl opacity-40 blur-3xl"
              style={{
                background:
                  'radial-gradient(circle at 50% 50%, rgba(124, 58, 237, 0.24), transparent 68%)',
              }}
            />
            <div className="relative">
              <div className="mb-3 flex items-center justify-between font-mono-tabular text-[11.5px] text-[#666666]">
                <span>
                  {current.num} / 0{PILLARS.length} · {current.title}
                </span>
                <div className="flex items-center gap-1.5">
                  {PILLARS.map((p, idx) => (
                    <span
                      key={p.num}
                      className={`h-1 rounded-full transition-all duration-300 ${
                        idx === activeIndex ? 'w-6 bg-[#a882ff]' : 'w-2 bg-[#333333]'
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
