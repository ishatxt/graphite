import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { AlertCircle, Check, Download, Loader2 } from 'lucide-react';
import { AppShowcaseFrame, THEME_PALETTES } from './components/AppShowcaseFrame';
import { CompetitorComparison } from './components/CompetitorComparison';
import { DownloadSection } from './components/DownloadSection';
import { EngineBenchmarks } from './components/EngineBenchmarks';
import { Footer } from './components/Footer';
import { GridOverlay } from './components/GridOverlay';
import { HeroGraphCanvas } from './components/HeroGraphCanvas';
import { HeroVisual } from './components/HeroVisual';
import { Navbar } from './components/Navbar';
import { PILLARS, PinnedFeatures } from './components/PinnedFeatures';
import { ThemePlayground } from './components/ThemePlayground';
import { useScrollChoreography } from './lib/useScrollChoreography';

type DetectedOS = 'linux' | 'macos' | 'windows';

function detectOS(): DetectedOS {
  if (typeof navigator === 'undefined') return 'linux';
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes('mac')) return 'macos';
  if (ua.includes('win')) return 'windows';
  return 'linux';
}

const OS_LABELS: Record<DetectedOS, string> = {
  linux: 'Download for Linux',
  macos: 'Download for macOS',
  windows: 'Download for Windows',
};

const HERO_LINES = ['Local-First Thinking.', 'Native Rust Speed.'] as const;
const HERO_HEADLINE_TEXT = HERO_LINES.join(' ');
const LETTER_STEP_MS = 28;
const SECOND_LINE_OFFSET_MS = 120;

function renderSplitLine(text: string, baseDelayMs: number) {
  let charIndex = 0;
  const words = text.split(' ');
  return words.map((word, wordIdx) => (
    <span key={`${word}-${wordIdx}`}>
      <span className="inline-block whitespace-nowrap">
        {Array.from(word).map((char, idx) => {
          const delayMs = baseDelayMs + charIndex * LETTER_STEP_MS;
          charIndex += 1;
          return (
            <span
              key={`${wordIdx}-${idx}`}
              className="hero-letter"
              style={{ '--reveal-delay': `${delayMs}ms` } as CSSProperties}
            >
              {char}
            </span>
          );
        })}
      </span>
      {wordIdx < words.length - 1 ? ' ' : null}
    </span>
  ));
}

type ButtonStatus = 'idle' | 'loading' | 'success' | 'error';

export default function App() {
  const [activePillar, setActivePillar] = useState(0);
  const [ctaState, setCtaState] = useState<ButtonStatus>('idle');
  const ctaTimerRef = useRef<number | null>(null);
  const detectedOS = useMemo(() => detectOS(), []);

  useScrollChoreography({
    onPinnedIndexChange: setActivePillar,
    pinnedCount: PILLARS.length,
  });

  useEffect(() => {
    return () => {
      if (ctaTimerRef.current !== null) {
        window.clearTimeout(ctaTimerRef.current);
      }
    };
  }, []);

  const handleScrollTo = useCallback((selector: string) => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const behavior: ScrollBehavior = reducedMotion ? 'auto' : 'smooth';

    if (selector === '#top') {
      window.scrollTo({ top: 0, behavior });
      return true;
    }

    const target = document.querySelector<HTMLElement>(selector);
    if (!target) return false;
    target.scrollIntoView({ behavior, block: 'start' });
    return true;
  }, []);

  const handleHeroDownloadClick = useCallback(() => {
    if (ctaState === 'loading') return;
    if (ctaTimerRef.current !== null) {
      window.clearTimeout(ctaTimerRef.current);
    }
    setCtaState('loading');
    const ok = handleScrollTo('#download');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const settleMs = reducedMotion ? 120 : 420;
    ctaTimerRef.current = window.setTimeout(() => {
      setCtaState(ok ? 'success' : 'error');
      ctaTimerRef.current = window.setTimeout(() => {
        setCtaState('idle');
      }, 1800);
    }, settleMs);
  }, [ctaState, handleScrollTo]);

  return (
    <div id="top" className="relative min-h-screen bg-[#131217] text-[var(--g-text)]">
      {/* GPU-composited light backdrop overlay driven purely by scroll opacity (0 = dark, 1 = light) */}
      <div
        data-scroll-light-layer
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 bg-[#f6f5fa]"
        style={{ opacity: 0 }}
      />

      <Navbar onScrollTo={handleScrollTo} />

      <main className="relative z-10">
        {/* Hero Section */}
        <section className="relative overflow-x-clip">
          {/* Layer 1 (Background): moves slower than scroll (transform only) */}
          <div
            data-parallax="bg"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
          >
            <HeroGraphCanvas />
          </div>

          <div className="site-grid relative z-10 min-h-[100svh] items-center gap-y-[var(--space-4)] pt-[var(--space-6)] pb-[var(--space-5)] md:gap-y-[var(--space-5)]">
            {/* Layer 2 (Content): moves at normal scroll speed */}
            <div
              data-parallax="content"
              className="col-span-4 flex flex-col items-start text-left md:col-span-7"
            >
              <h1
                aria-label={HERO_HEADLINE_TEXT}
                className="text-[length:var(--text-display)] font-bold leading-[var(--leading-display)] tracking-[var(--tracking-display)] text-[var(--g-text)]"
              >
                <span aria-hidden="true">
                  {renderSplitLine(HERO_LINES[0], 0)}
                  <br />
                  {renderSplitLine(HERO_LINES[1], SECOND_LINE_OFFSET_MS)}
                </span>
              </h1>

              <p className="hero-reveal-sentence measure-65 mt-[var(--space-4)] text-[length:var(--text-body)] leading-[var(--leading-body)] tracking-[var(--tracking-body)] text-[var(--g-muted)]">
                The blazing-fast, local-first Markdown knowledge base forged in pure Rust.
              </p>

              <div className="hero-reveal-cta mt-[var(--space-5)] flex flex-col items-start gap-[var(--space-3)]">
                <button
                  type="button"
                  aria-label={OS_LABELS[detectedOS]}
                  aria-busy={ctaState === 'loading'}
                  aria-live="polite"
                  data-state={ctaState}
                  onClick={handleHeroDownloadClick}
                  className="ui-interactive inline-flex items-center gap-[var(--space-2)] rounded-lg bg-[var(--g-accent)] px-[var(--space-4)] py-[var(--space-3)] text-[length:var(--text-body)] font-semibold leading-[var(--leading-body)] text-[var(--g-on-accent)] hover:opacity-90"
                >
                  {ctaState === 'loading' ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      <span>Opening…</span>
                    </>
                  ) : ctaState === 'success' ? (
                    <>
                      <Check size={16} />
                      <span>Ready below</span>
                    </>
                  ) : ctaState === 'error' ? (
                    <>
                      <AlertCircle size={16} />
                      <span>Unavailable</span>
                    </>
                  ) : (
                    <>
                      <Download size={16} className="ui-arrow-down" />
                      <span>{OS_LABELS[detectedOS]}</span>
                    </>
                  )}
                </button>

                <a
                  href="https://github.com/ishatxt/graphite"
                  target="_blank"
                  rel="noreferrer"
                  className="ui-interactive-scroll rounded-sm text-[length:var(--text-label)] font-normal leading-[var(--leading-label)] text-[var(--g-muted)] underline decoration-[var(--g-line)] underline-offset-4 hover:text-[var(--g-text)] hover:decoration-[var(--g-muted)]"
                >
                  View on GitHub
                </a>
              </div>
            </div>

            {/* Layer 3 (Foreground): moves faster than scroll (transform only) */}
            <div
              data-parallax="fg"
              className="col-span-4 flex items-center justify-center md:col-span-5 md:justify-end"
            >
              <HeroVisual />
            </div>
          </div>

          <div className="site-grid relative z-10 pb-[var(--space-6)]">
            <p className="measure-65 col-span-4 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--g-muted)] md:col-span-8">
              Plain <code className="font-accent text-[var(--g-text)]">.md</code> ownership on your
              disk, zero Electron bloat, and a native GPU graph view.
            </p>

            {/* Interactive App Showcase Frame */}
            <div className="col-span-4 mt-[var(--space-4)] md:col-span-12">
              <div data-showcase-scroll>
                <AppShowcaseFrame theme={THEME_PALETTES[0]} interactiveNoteSwitch />
              </div>
            </div>
          </div>
        </section>

        <PinnedFeatures activeIndex={activePillar} onSelectIndex={setActivePillar} />
        <ThemePlayground />
        <EngineBenchmarks />
        <CompetitorComparison />
        <DownloadSection initialPlatform={detectedOS} />
      </main>

      <Footer onScrollTo={handleScrollTo} />
      <GridOverlay />
    </div>
  );
}
