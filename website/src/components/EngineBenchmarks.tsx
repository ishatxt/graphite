import { useEffect, useRef, type PointerEvent } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { Cpu, Database, HardDrive, ShieldCheck } from 'lucide-react';

gsap.registerPlugin(ScrollTrigger);

interface CounterSpec {
  id: string;
  target: number;
  prefix?: string;
  suffix: string;
  label: string;
  detail: string;
  icon: typeof Cpu;
  span?: string;
  decimals?: boolean;
}

const METRICS: CounterSpec[] = [
  {
    id: 'startup',
    target: 200,
    prefix: '< ',
    suffix: 'ms',
    label: 'Cold Startup',
    detail: 'Native WebView shell with lazy-loaded workspace panes and zero bundled Chromium runtime.',
    icon: Cpu,
    span: 'md:col-span-2',
  },
  {
    id: 'ram',
    target: 60,
    prefix: '< ',
    suffix: ' MB',
    label: 'Idle RAM',
    detail: 'Lean Rust memory footprint keeping laptops cool even with huge vaults open.',
    icon: HardDrive,
  },
  {
    id: 'notes',
    target: 10000,
    suffix: '+',
    label: 'Notes Indexed in ms',
    detail: 'SQLite FTS5 full-text index updated incrementally by notify v9 filesystem events.',
    icon: Database,
    decimals: true,
  },
  {
    id: 'ownership',
    target: 100,
    suffix: '%',
    label: 'Plain .md Ownership',
    detail: '0% Electron bloat. Every note stays portable UTF-8 Markdown right on your filesystem.',
    icon: ShieldCheck,
    span: 'md:col-span-2',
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
    const counters = section.querySelectorAll<HTMLElement>('[data-counter]');

    if (reducedMotion) {
      counters.forEach((el) => {
        const target = Number(el.dataset.target ?? 0);
        const prefix = el.dataset.prefix ?? '';
        const suffix = el.dataset.suffix ?? '';
        const formatted = target >= 1000 ? target.toLocaleString() : String(target);
        el.textContent = `${prefix}${formatted}${suffix}`;
      });
      return;
    }

    const ctx = gsap.context(() => {
      counters.forEach((el) => {
        const target = Number(el.dataset.target ?? 0);
        const prefix = el.dataset.prefix ?? '';
        const suffix = el.dataset.suffix ?? '';
        const obj = { val: 0 };

        gsap.to(obj, {
          val: target,
          duration: 1.4,
          ease: 'power2.out',
          scrollTrigger: {
            trigger: section,
            start: 'top 76%',
            once: true,
          },
          onUpdate: () => {
            const rounded = Math.round(obj.val);
            const formatted = target >= 1000 ? rounded.toLocaleString() : String(rounded);
            el.textContent = `${prefix}${formatted}${suffix}`;
          },
        });
      });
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
        <div className="mb-12 max-w-2xl">
          <p className="font-mono-tabular mb-3 text-[12px] font-medium tracking-wider text-[#a882ff] uppercase">
            Rust + Tauri v2 Engine
          </p>
          <h2 className="text-[32px] font-bold tracking-tight text-[#dcddde] md:text-[42px] md:leading-[1.12]">
            Native speed without sacrificing local ownership.
          </h2>
          <p className="mt-3 text-[15px] leading-relaxed text-[#999999]">
            Target engineering budgets for the native desktop workspace—built with clean
            Rust crate boundaries and zero background telemetry.
          </p>
        </div>

        {/* Asymmetric spotlight Bento grid */}
        <div className="grid gap-4 md:grid-cols-3">
          {METRICS.map((m) => {
            const Icon = m.icon;
            return (
              <div
                key={m.id}
                onPointerMove={handleSpotlightMove}
                className={`spotlight-card rounded-xl p-6 md:p-7 ${m.span ?? ''}`}
              >
                <div className="relative z-10 flex h-full flex-col justify-between">
                  <div className="mb-6 flex items-center justify-between">
                    <span className="text-[13px] font-medium text-[#999999]">{m.label}</span>
                    <Icon size={16} className="text-[#a882ff]" />
                  </div>
                  <div>
                    <div
                      data-counter
                      data-target={m.target}
                      data-prefix={m.prefix ?? ''}
                      data-suffix={m.suffix}
                      className="font-mono-tabular text-[36px] font-bold tracking-tight text-[#dcddde] md:text-[44px]"
                    >
                      {m.prefix ?? ''}
                      {m.target >= 1000 ? m.target.toLocaleString() : m.target}
                      {m.suffix}
                    </div>
                    <p className="mt-2 max-w-md text-[13.5px] leading-relaxed text-[#888890]">
                      {m.detail}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Animated SVG Data-Flow Architecture Diagram */}
        <div
          onPointerMove={handleSpotlightMove}
          className="spotlight-card mt-4 rounded-xl p-6 md:p-8"
        >
          <div className="relative z-10">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[16px] font-semibold text-[#dcddde]">
                Modular Rust Crate Pipeline
              </h3>
              <span className="font-mono-tabular text-[11.5px] text-[#666666]">
                0% Electron · UTF-8 Filesystem First
              </span>
            </div>

            <svg
              viewBox="0 0 920 156"
              className="h-auto w-full"
              role="img"
              aria-label="Data flow from vault_core to vault_index SQLite FTS5 and notify to Tauri v2 Native Shell"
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
                  fill="#dcddde"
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
                  fill="#dcddde"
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

              {/* Node 3: Tauri v2 Shell */}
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
                  Tauri v2 Native Shell
                </text>
                <text
                  x="674"
                  y="78"
                  fontFamily="Plus Jakarta Sans, sans-serif"
                  fontSize="12.5"
                  fill="#dcddde"
                >
                  React UI + typed IPC bridge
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
