import { useState } from 'react';
import { Check, Copy, Download, Terminal } from 'lucide-react';

type PlatformId = 'linux' | 'macos' | 'windows' | 'source';

interface InstallOption {
  id: PlatformId;
  tabLabel: string;
  headline: string;
  artifact: string;
  note: string;
  command: string;
  releaseUrl: string;
}

const OPTIONS: InstallOption[] = [
  {
    id: 'linux',
    tabLabel: 'Linux',
    headline: 'Linux (One-Line / .AppImage)',
    artifact: 'graphite-linux-x86_64.tar.gz / Graphite-x86_64.AppImage',
    note: 'Installs cleanly to ~/.local/bin/graphite with no sudo required across Ubuntu, Fedora, Arch, and NixOS.',
    command: 'curl -fsSL https://raw.githubusercontent.com/ishatxt/graphite/main/install.sh | sh',
    releaseUrl: 'https://github.com/ishatxt/graphite/releases/latest',
  },
  {
    id: 'macos',
    tabLabel: 'macOS',
    headline: 'macOS (Apple Silicon)',
    artifact: 'graphite-macos-aarch64.tar.gz',
    note: 'Native GPU-accelerated pure Rust binary for Apple Silicon Macs with zero webview bloat.',
    command: 'curl -fsSL https://raw.githubusercontent.com/ishatxt/graphite/main/install.sh | sh',
    releaseUrl: 'https://github.com/ishatxt/graphite/releases/latest',
  },
  {
    id: 'windows',
    tabLabel: 'Windows',
    headline: 'Windows (x86_64 .zip)',
    artifact: 'graphite-windows-x86_64.zip',
    note: 'Standalone native executable built with eframe + egui — extract and run graphite.exe directly.',
    command: 'Expand-Archive graphite-windows-x86_64.zip -DestinationPath .\\Graphite',
    releaseUrl: 'https://github.com/ishatxt/graphite/releases/latest',
  },
  {
    id: 'source',
    tabLabel: 'Source',
    headline: 'Build from Source',
    artifact: 'cargo run --release -p graphite_app',
    note: 'Compile the pure-Rust workspace crates and native eframe/egui desktop binary locally.',
    command: 'cargo run --release -p graphite_app',
    releaseUrl: 'https://github.com/ishatxt/graphite',
  },
];

interface DownloadSectionProps {
  initialPlatform?: PlatformId;
}

export function DownloadSection({ initialPlatform = 'linux' }: DownloadSectionProps) {
  const [selected, setSelected] = useState<PlatformId>(initialPlatform);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const active = OPTIONS.find((o) => o.id === selected) ?? OPTIONS[0];

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === id ? null : prev));
    }, 1800);
  };

  return (
    <section
      id="download"
      className="relative border-t border-[#232327] bg-[#141416] py-24 md:py-32"
    >
      <div className="mx-auto max-w-[920px] px-6">
        <div className="mx-auto mb-10 max-w-xl text-center">
          <p className="font-mono-tabular mb-3 text-[12px] font-medium tracking-wider text-[#a882ff] uppercase">
            Download &amp; Quick Install
          </p>
          <h2 className="text-[32px] font-bold tracking-tight text-[#dcddde] md:text-[42px] md:leading-[1.12]">
            Ready for every desktop.
          </h2>
          <p className="mt-3 text-[15px] leading-relaxed text-[#999999]">
            Pick a pre-built release or compile the pure-Rust workspace directly from source.
          </p>
        </div>

        <div className="overflow-hidden rounded-xl border border-[#333333] bg-[#1c1c1f]">
          {/* Tabs header */}
          <div
            role="tablist"
            aria-label="Download platforms"
            className="grid grid-cols-2 border-b border-[#2c2c31] bg-[#212124] sm:grid-cols-4"
          >
            {OPTIONS.map((opt) => {
              const isActive = opt.id === selected;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setSelected(opt.id)}
                  className={`relative px-4 py-3.5 text-[13px] font-medium transition-colors ${
                    isActive
                      ? 'bg-[#1c1c1f] text-[#dcddde]'
                      : 'text-[#888890] hover:text-[#c4c5c8]'
                  }`}
                >
                  <span>{opt.tabLabel}</span>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-[2px] bg-[#a882ff]"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Active tab content */}
          <div className="p-6 md:p-8">
            <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
              <div>
                <h3 className="text-[20px] font-semibold tracking-tight text-[#dcddde]">
                  {active.headline}
                </h3>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#999999]">
                  {active.note}
                </p>
              </div>
              <a
                href={active.releaseUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-[#7c3aed] px-5 py-2.5 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#6d28d9] whitespace-nowrap"
              >
                {active.id === 'source' ? <Terminal size={15} /> : <Download size={15} />}
                <span>{active.id === 'source' ? 'View Source' : 'Get Release'}</span>
              </a>
            </div>

            <div className="mt-6 flex items-center gap-3 rounded-lg border border-[#2f2f35] bg-[#141416] px-4 py-3">
              <span className="font-mono-tabular select-none text-[12px] text-[#666666]">$</span>
              <code className="font-mono-tabular flex-1 overflow-x-auto text-[12.5px] text-[#dcddde] whitespace-nowrap">
                {active.command}
              </code>
              <button
                type="button"
                onClick={() => handleCopy(active.id, active.command)}
                aria-label={`Copy command for ${active.tabLabel}`}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-[#333333] bg-[#212121] px-2.5 py-1 text-[11.5px] font-medium text-[#c4c5c8] transition-colors hover:border-[#a882ff]/60 hover:text-white"
              >
                {copiedId === active.id ? (
                  <>
                    <Check size={13} className="text-[#a882ff]" />
                    <span className="text-[#a882ff]">Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy size={13} />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 font-mono-tabular text-[11px] text-[#666666]">
              <span>Target artifact: {active.artifact}</span>
              <span>Rust workspace · MIT License</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
