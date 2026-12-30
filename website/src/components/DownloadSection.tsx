import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, Copy, Download, Loader2, Terminal } from 'lucide-react';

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

type CopyStatus = 'idle' | 'loading' | 'success' | 'error';

export function DownloadSection({ initialPlatform = 'linux' }: DownloadSectionProps) {
  const [selected, setSelected] = useState<PlatformId>(initialPlatform);
  const [copyStatus, setCopyStatus] = useState<{ id: string | null; status: CopyStatus }>({
    id: null,
    status: 'idle',
  });
  const resetTimerRef = useRef<number | null>(null);

  const active = OPTIONS.find((o) => o.id === selected) ?? OPTIONS[0];
  const currentCopyState: CopyStatus = copyStatus.id === active.id ? copyStatus.status : 'idle';

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  const handleCopy = async (id: string, text: string) => {
    if (copyStatus.id === id && copyStatus.status === 'loading') return;
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
    }

    setCopyStatus({ id, status: 'loading' });
    const started = performance.now();
    let ok = false;

    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        ok = true;
      } else {
        throw new Error('Clipboard API unavailable');
      }
    } catch {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        ok = document.execCommand('copy');
        document.body.removeChild(textarea);
      } catch {
        ok = false;
      }
    }

    const elapsed = performance.now() - started;
    const minLoadingMs = 220;
    if (elapsed < minLoadingMs) {
      await new Promise((resolve) => window.setTimeout(resolve, minLoadingMs - elapsed));
    }

    setCopyStatus({ id, status: ok ? 'success' : 'error' });
    resetTimerRef.current = window.setTimeout(
      () => {
        setCopyStatus((prev) => (prev.id === id ? { id: null, status: 'idle' } : prev));
      },
      ok ? 1800 : 2400,
    );
  };

  return (
    <section
      id="download"
      className="relative border-t border-[var(--g-line)] py-[var(--space-6)]"
    >
      <div className="site-grid">
        <div className="col-span-4 mb-[var(--space-5)] md:col-span-8">
          <p className="mb-[var(--space-3)] text-[length:var(--text-label)] font-semibold leading-[var(--leading-label)] tracking-[var(--tracking-label)] text-[var(--g-muted)] uppercase">
            Download &amp; Quick Install
          </p>
          <h2 className="text-[length:var(--text-h2)] font-bold leading-[var(--leading-heading)] tracking-[var(--tracking-heading)] text-[var(--g-text)]">
            Ready for every desktop.
          </h2>
          <p className="measure-65 mt-[var(--space-3)] text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--g-muted)]">
            Pick a pre-built release or compile the pure-Rust workspace directly from source.
          </p>
        </div>

        <div className="ui-card col-span-4 overflow-hidden rounded-xl border border-[var(--g-line)] md:col-span-12">
          {/* Tabs header */}
          <div
            role="tablist"
            aria-label="Download platforms"
            className="grid grid-cols-2 border-b border-[var(--g-line)] sm:grid-cols-4"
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
                  className={`ui-interactive relative px-[var(--space-3)] py-[var(--space-3)] text-[length:var(--text-label)] font-semibold leading-[var(--leading-label)] ${
                    isActive
                      ? 'text-[var(--g-text)]'
                      : 'text-[var(--g-muted)] hover:text-[var(--g-text)]'
                  }`}
                >
                  <span>{opt.tabLabel}</span>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-[2px] bg-[var(--g-accent)]"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Active tab content */}
          <div className="p-[var(--space-4)] md:p-[var(--space-5)]">
            <div className="flex flex-col justify-between gap-[var(--space-4)] sm:flex-row sm:items-center">
              <div>
                <h3 className="text-[length:var(--text-h3)] font-bold leading-[var(--leading-heading)] tracking-[var(--tracking-heading)] text-[var(--g-text)]">
                  {active.headline}
                </h3>
                <p className="measure-65 mt-[var(--space-2)] text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--g-muted)]">
                  {active.note}
                </p>
              </div>
              <a
                href={active.releaseUrl}
                target="_blank"
                rel="noreferrer"
                className="ui-interactive inline-flex shrink-0 items-center justify-center gap-[var(--space-2)] rounded-lg bg-[var(--g-accent)] px-[var(--space-4)] py-[var(--space-2)] text-[length:var(--text-body)] font-semibold leading-[var(--leading-body)] text-[var(--g-on-accent)] hover:opacity-90 whitespace-nowrap"
              >
                {active.id === 'source' ? (
                  <Terminal size={15} className="ui-arrow" />
                ) : (
                  <Download size={15} className="ui-arrow-down" />
                )}
                <span>{active.id === 'source' ? 'View Source' : 'Get Release'}</span>
              </a>
            </div>

            <div className="mt-[var(--space-4)] flex items-center gap-[var(--space-3)] rounded-lg border border-[var(--g-line)] px-[var(--space-3)] py-[var(--space-3)]">
              <span className="tabular-nums select-none text-[length:var(--text-label)] leading-[var(--leading-label)] text-[var(--g-muted)]">$</span>
              <code className="tabular-nums flex-1 overflow-x-auto text-[length:var(--text-label)] leading-[var(--leading-label)] text-[var(--g-text)] whitespace-nowrap">
                {active.command}
              </code>
              <button
                type="button"
                aria-label={`Copy command for ${active.tabLabel}`}
                aria-busy={currentCopyState === 'loading'}
                aria-live="polite"
                data-state={currentCopyState}
                disabled={currentCopyState === 'loading'}
                onClick={() => handleCopy(active.id, active.command)}
                className={`ui-interactive inline-flex shrink-0 items-center gap-[var(--space-2)] rounded-md border px-[var(--space-2)] py-[var(--space-1)] text-[length:var(--text-label)] font-semibold leading-[var(--leading-label)] ${
                  currentCopyState === 'success'
                    ? 'border-[var(--g-accent)] text-[var(--g-accent)]'
                    : currentCopyState === 'error'
                      ? 'border-[var(--g-text)] text-[var(--g-text)]'
                      : 'border-[var(--g-line)] text-[var(--g-text)] hover:border-[var(--g-muted)]'
                }`}
              >
                {currentCopyState === 'loading' ? (
                  <>
                    <Loader2 size={13} className="animate-spin" />
                    <span>Copying…</span>
                  </>
                ) : currentCopyState === 'success' ? (
                  <>
                    <Check size={13} />
                    <span>Copied!</span>
                  </>
                ) : currentCopyState === 'error' ? (
                  <>
                    <AlertCircle size={13} />
                    <span>Copy failed</span>
                  </>
                ) : (
                  <>
                    <Copy size={13} />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>

            <div className="mt-[var(--space-3)] flex flex-wrap items-center justify-between gap-[var(--space-2)] tabular-nums text-[length:var(--text-label)] leading-[var(--leading-label)] text-[var(--g-muted)]">
              <span>Target artifact: {active.artifact}</span>
              <span>Rust workspace · MIT License</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
