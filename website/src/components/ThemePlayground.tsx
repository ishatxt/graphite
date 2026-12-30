import { useState } from 'react';
import { AppShowcaseFrame, THEME_PALETTES, type ThemePalette } from './AppShowcaseFrame';

export function ThemePlayground() {
  const [selectedId, setSelectedId] = useState<ThemePalette['id']>('graphite-dark');
  const activeTheme =
    THEME_PALETTES.find((t) => t.id === selectedId) ?? THEME_PALETTES[0];

  return (
    <section
      id="themes"
      className="relative overflow-hidden border-t border-[var(--g-line)] py-[var(--space-6)]"
    >
      <div className="site-grid relative">
        <div className="col-span-4 mb-[var(--space-4)] md:col-span-8">
          <p className="mb-[var(--space-3)] text-[length:var(--text-label)] font-semibold leading-[var(--leading-label)] tracking-[var(--tracking-label)] text-[var(--g-muted)] uppercase">
            Live Theme Playground
          </p>
          <h2 className="text-[length:var(--text-h2)] font-bold leading-[var(--leading-heading)] tracking-[var(--tracking-heading)] text-[var(--g-text)]">
            Four precision palettes. One TOML engine.
          </h2>
          <p className="measure-65 mt-[var(--space-3)] text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--g-muted)]">
            Switch themes in real time and watch every pane, border, code block, and local
            graph node morph smoothly via Graphite&apos;s native TOML theme tokens.
          </p>
        </div>

        {/* Control bar aligned to left column line */}
        <div className="col-span-4 mb-[var(--space-4)] flex justify-start md:col-span-12">
          <div
            role="tablist"
            aria-label="Theme switcher"
            className="inline-flex flex-wrap items-center gap-[var(--space-1)] rounded-full border border-[var(--g-line)] p-[var(--space-1)]"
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
                  className={`ui-interactive flex items-center gap-[var(--space-2)] rounded-full px-[var(--space-3)] py-[var(--space-2)] text-[length:var(--text-label)] font-semibold leading-[var(--leading-label)] whitespace-nowrap ${
                    active
                      ? 'bg-[var(--g-accent)] text-[var(--g-on-accent)] hover:opacity-90'
                      : 'text-[var(--g-muted)] hover:text-[var(--g-text)]'
                  }`}
                >
                  <span
                    className={`h-[var(--space-2)] w-[var(--space-2)] rounded-full ${
                      active ? 'bg-[var(--g-on-accent)]' : 'bg-[var(--g-line)]'
                    }`}
                  />
                  <span>{palette.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="col-span-4 md:col-span-12">
          <AppShowcaseFrame theme={activeTheme} interactiveNoteSwitch />
        </div>
      </div>
    </section>
  );
}
