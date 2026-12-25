import { useState } from 'react';
import { AppShowcaseFrame, THEME_PALETTES, type ThemePalette } from './AppShowcaseFrame';

export function ThemePlayground() {
  const [selectedId, setSelectedId] = useState<ThemePalette['id']>('graphite-dark');
  const activeTheme =
    THEME_PALETTES.find((t) => t.id === selectedId) ?? THEME_PALETTES[0];

  return (
    <section
      id="themes"
      className="relative overflow-hidden border-t border-[#232327] bg-[#141416] py-24 md:py-32"
    >
      {/* Dynamic ambient glow matching active theme */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-1/2 h-[540px] -translate-y-1/2 transition-all duration-500"
        style={{
          background: `radial-gradient(680px circle at 50% 55%, ${activeTheme.glow}, transparent 72%)`,
        }}
      />

      <div className="relative mx-auto max-w-[1200px] px-6">
        <div className="mx-auto mb-10 max-w-2xl text-center">
          <p className="font-mono-tabular mb-3 text-[12px] font-medium tracking-wider text-[#a882ff] uppercase">
            Live Theme Playground
          </p>
          <h2 className="text-[32px] font-bold tracking-tight text-[#dadada] md:text-[42px] md:leading-[1.12]">
            Four precision palettes. One TOML engine.
          </h2>
          <p className="mt-3 text-[15px] leading-relaxed text-[#999999]">
            Switch themes in real time and watch every pane, border, code block, and local
            graph node morph smoothly via Graphite&apos;s native TOML theme tokens.
          </p>
        </div>

        {/* Floating control bar */}
        <div className="mb-8 flex justify-center">
          <div
            role="tablist"
            aria-label="Theme switcher"
            className="inline-flex flex-wrap items-center justify-center gap-1 rounded-full border border-[#333333] bg-[#212121]/90 p-1.5 backdrop-blur-md"
          >
            {THEME_PALETTES.map((palette) => {
              const active = palette.id === selectedId;
              return (
                <button
                  key={palette.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedId(palette.id)}
                  className={`flex items-center gap-2 rounded-full px-4 py-1.5 text-[12.5px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#2e2e34] text-[#dcddde]'
                      : 'text-[#999999] hover:text-[#dcddde]'
                  }`}
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full border border-white/15"
                    style={{ backgroundColor: palette.accent }}
                  />
                  <span>{palette.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="mx-auto max-w-[1060px]">
          <AppShowcaseFrame theme={activeTheme} interactiveNoteSwitch />
        </div>
      </div>
    </section>
  );
}
