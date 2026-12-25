import { ArrowUp } from 'lucide-react';
import { GraphiteLogo } from './GraphiteLogo';

interface FooterProps {
  onScrollTo: (selector: string) => void;
}

export function Footer({ onScrollTo }: FooterProps) {
  return (
    <footer className="border-t border-[#232327] bg-[#141416] py-12">
      <div className="mx-auto flex max-w-[1200px] flex-col items-center justify-between gap-6 px-6 sm:flex-row">
        <div className="flex items-center gap-3">
          <GraphiteLogo size={22} />
          <div>
            <div className="text-[14px] font-semibold text-[#dcddde]">Graphite</div>
            <div className="text-[12px] text-[#666666]">
              Local-first Markdown thinking. Plain files forever.
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-6 text-[13px] text-[#999999]">
          <a
            href="https://github.com/ishatxt/graphite"
            target="_blank"
            rel="noreferrer"
            className="transition-colors hover:text-[#dcddde]"
          >
            GitHub
          </a>
          <a
            href="https://github.com/ishatxt/graphite/releases/latest"
            target="_blank"
            rel="noreferrer"
            className="transition-colors hover:text-[#dcddde]"
          >
            Releases
          </a>
          <a
            href="https://github.com/ishatxt/graphite#readme"
            target="_blank"
            rel="noreferrer"
            className="transition-colors hover:text-[#dcddde]"
          >
            Documentation
          </a>
          <a
            href="https://github.com/ishatxt/graphite#license"
            target="_blank"
            rel="noreferrer"
            className="transition-colors hover:text-[#dcddde]"
          >
            MIT License
          </a>
          <button
            type="button"
            onClick={() => onScrollTo('#top')}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#333333] bg-[#212121] px-3 py-1 text-[12px] text-[#c4c5c8] transition-colors hover:border-[#a882ff]/60 hover:text-white"
          >
            <ArrowUp size={12.5} />
            <span>Top</span>
          </button>
        </div>
      </div>
    </footer>
  );
}
