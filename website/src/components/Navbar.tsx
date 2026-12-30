import { GraphiteLogo } from './GraphiteLogo';

interface NavbarProps {
  onScrollTo: (selector: string) => void;
}

export function Navbar({ onScrollTo }: NavbarProps) {
  return (
    <header className="fixed inset-x-0 top-0 z-50">
      {/* GPU-composited dark/light backing layers driven purely by opacity from the single rAF scroll loop */}
      <div
        data-nav-dark
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[#131217]"
        style={{ opacity: 0.96 }}
      />
      <div
        data-nav-light
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[#f6f5fa]"
        style={{ opacity: 0 }}
      />
      <div
        data-nav-border
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-[var(--g-line)]"
        style={{ opacity: 0 }}
      />

      <div className="site-grid relative items-center py-[var(--space-3)]">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            onScrollTo('#top');
          }}
          className="ui-interactive-scroll col-span-2 flex shrink-0 items-center gap-[var(--space-2)] justify-self-start rounded-sm text-[length:var(--text-body)] font-semibold leading-[var(--leading-body)] tracking-[var(--tracking-heading)] text-[var(--g-text)] whitespace-nowrap hover:opacity-85 md:col-span-3"
        >
          <GraphiteLogo size={24} />
          <span>Graphite</span>
        </a>

        <nav
          aria-label="Primary"
          className="hidden items-center gap-[var(--space-4)] justify-self-center md:col-span-6 md:flex"
        >
          {[
            { label: 'Features', href: '#features' },
            { label: 'Engine', href: '#engine' },
            { label: 'Themes', href: '#themes' },
            { label: 'Download', href: '#download' },
          ].map((item) => (
            <a
              key={item.href}
              href={item.href}
              onClick={(e) => {
                e.preventDefault();
                onScrollTo(item.href);
              }}
              className="ui-interactive-scroll shrink-0 rounded-sm text-[length:var(--text-label)] font-normal leading-[var(--leading-label)] text-[var(--g-muted)] hover:text-[var(--g-text)] whitespace-nowrap"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <a
          href="https://github.com/ishatxt/graphite"
          target="_blank"
          rel="noreferrer"
          className="ui-interactive-scroll col-span-2 shrink-0 justify-self-end rounded-sm text-[length:var(--text-label)] font-normal leading-[var(--leading-label)] text-[var(--g-muted)] hover:text-[var(--g-text)] whitespace-nowrap md:col-span-3"
        >
          GitHub
        </a>
      </div>
    </header>
  );
}
