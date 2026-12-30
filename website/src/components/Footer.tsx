import { ArrowUp } from 'lucide-react';
import { GraphiteLogo } from './GraphiteLogo';

interface FooterProps {
  onScrollTo: (selector: string) => void;
}

export function Footer({ onScrollTo }: FooterProps) {
  return (
    <footer className="border-t border-[var(--g-line)] py-[var(--space-5)]">
      <div className="site-grid items-center gap-y-[var(--space-4)]">
        <div className="col-span-4 flex items-center gap-[var(--space-3)] justify-self-start md:col-span-6">
          <GraphiteLogo size={22} />
          <div>
            <div className="text-[length:var(--text-body)] font-semibold leading-[var(--leading-body)] text-[var(--g-text)]">Graphite</div>
            <div className="measure-65 text-[length:var(--text-label)] leading-[var(--leading-label)] text-[var(--g-muted)]">
              Local-first Markdown thinking. Plain files forever.
            </div>
          </div>
        </div>

        <div className="col-span-4 flex flex-wrap items-center gap-[var(--space-4)] justify-self-start text-[length:var(--text-label)] leading-[var(--leading-label)] text-[var(--g-muted)] md:col-span-6 md:justify-self-end">
          <a
            href="https://github.com/ishatxt/graphite"
            target="_blank"
            rel="noreferrer"
            className="ui-interactive rounded-sm hover:text-[var(--g-text)]"
          >
            GitHub
          </a>
          <a
            href="https://github.com/ishatxt/graphite/releases/latest"
            target="_blank"
            rel="noreferrer"
            className="ui-interactive rounded-sm hover:text-[var(--g-text)]"
          >
            Releases
          </a>
          <a
            href="https://github.com/ishatxt/graphite#readme"
            target="_blank"
            rel="noreferrer"
            className="ui-interactive rounded-sm hover:text-[var(--g-text)]"
          >
            Documentation
          </a>
          <a
            href="https://github.com/ishatxt/graphite#license"
            target="_blank"
            rel="noreferrer"
            className="ui-interactive rounded-sm hover:text-[var(--g-text)]"
          >
            MIT License
          </a>
          <button
            type="button"
            onClick={() => onScrollTo('#top')}
            className="ui-interactive inline-flex items-center gap-[var(--space-2)] rounded-full border border-[var(--g-line)] px-[var(--space-3)] py-[var(--space-1)] text-[length:var(--text-label)] leading-[var(--leading-label)] text-[var(--g-text)] hover:border-[var(--g-muted)]"
          >
            <ArrowUp size={12.5} className="ui-arrow-up" />
            <span>Top</span>
          </button>
        </div>
      </div>
    </footer>
  );
}
