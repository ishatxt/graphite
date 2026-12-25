import { useCallback, useEffect, useMemo, useRef, type PointerEvent } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { ArrowUpRight, Download } from 'lucide-react';
import { AppShowcaseFrame, THEME_PALETTES } from './components/AppShowcaseFrame';
import { CompetitorComparison } from './components/CompetitorComparison';
import { DownloadSection } from './components/DownloadSection';
import { EngineBenchmarks } from './components/EngineBenchmarks';
import { Footer } from './components/Footer';
import { HeroGraphCanvas } from './components/HeroGraphCanvas';
import { Navbar } from './components/Navbar';
import { PinnedFeatures } from './components/PinnedFeatures';
import { ThemePlayground } from './components/ThemePlayground';

gsap.registerPlugin(ScrollTrigger);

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

export default function App() {
  const heroRef = useRef<HTMLElement>(null);
  const showcaseRef = useRef<HTMLDivElement>(null);
  const ctaRef = useRef<HTMLButtonElement>(null);
  const lenisRef = useRef<Lenis | null>(null);
  const detectedOS = useMemo(() => detectOS(), []);

  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) return;

    const lenis = new Lenis({
      duration: 1.08,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
    });
    lenisRef.current = lenis;

    lenis.on('scroll', ScrollTrigger.update);

    const tick = (time: number) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    return () => {
      gsap.ticker.remove(tick);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, []);

  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) return;

    const ctx = gsap.context(() => {
      // Staggered hero entrance reveal
      gsap.from('[data-hero-reveal]', {
        y: 26,
        opacity: 0,
        duration: 0.85,
        stagger: 0.1,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      });

      // 3D App Showcase scrub reveal
      if (showcaseRef.current) {
        gsap.fromTo(
          showcaseRef.current,
          {
            rotateX: 16,
            scale: 0.94,
            y: 24,
            transformOrigin: 'center top',
          },
          {
            rotateX: 0,
            scale: 1,
            y: 0,
            ease: 'none',
            scrollTrigger: {
              trigger: showcaseRef.current,
              start: 'top 92%',
              end: 'center 52%',
              scrub: 1,
            },
          },
        );
      }
    }, heroRef);

    return () => ctx.revert();
  }, []);

  const handleScrollTo = useCallback((selector: string) => {
    if (selector === '#top') {
      if (lenisRef.current) {
        lenisRef.current.scrollTo(0, { duration: 1 });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return;
    }

    const target = document.querySelector<HTMLElement>(selector);
    if (!target) return;

    if (lenisRef.current) {
      lenisRef.current.scrollTo(target, { offset: -12, duration: 1.05 });
    } else {
      target.scrollIntoView({ behavior: 'smooth' });
    }
  }, []);

  const handleMagneticMove = (e: PointerEvent<HTMLButtonElement>) => {
    const btn = ctaRef.current;
    if (!btn) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) return;

    const rect = btn.getBoundingClientRect();
    const x = (e.clientX - (rect.left + rect.width / 2)) * 0.22;
    const y = (e.clientY - (rect.top + rect.height / 2)) * 0.22;
    gsap.to(btn, { x, y, duration: 0.28, ease: 'power2.out' });
  };

  const handleMagneticLeave = () => {
    const btn = ctaRef.current;
    if (!btn) return;
    gsap.to(btn, { x: 0, y: 0, duration: 0.45, ease: 'elastic.out(1, 0.5)' });
  };

  return (
    <div id="top" className="min-h-screen bg-[#141416] text-[#dcddde]">
      <Navbar onScrollTo={handleScrollTo} />

      <main>
        {/* Hero Section */}
        <section
          ref={heroRef}
          className="relative overflow-hidden pt-32 pb-20 md:pt-40 md:pb-28"
        >
          {/* Interactive Force-Directed Canvas Background */}
          <HeroGraphCanvas />

          {/* Subtle radial hero vignette */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(640px circle at 50% 22%, rgba(124, 58, 237, 0.16), transparent 68%), linear-gradient(180deg, rgba(20,20,22,0.12) 0%, #141416 96%)',
            }}
          />

          <div className="relative z-10 mx-auto max-w-[1200px] px-6 text-center">
            <h1
              data-hero-reveal
              className="mx-auto max-w-4xl text-[42px] font-bold leading-[1.08] tracking-[-0.03em] text-[#f4f4f6] sm:text-[58px] md:text-[68px]"
            >
              Local-First Thinking.
              <br />
              <span className="bg-gradient-to-r from-[#dcddde] via-[#a882ff] to-[#7c3aed] bg-clip-text text-transparent">
                Native Rust Speed.
              </span>
            </h1>

            <p
              data-hero-reveal
              className="mx-auto mt-6 max-w-2xl text-[16px] leading-relaxed text-[#999999] md:text-[18px]"
            >
              The blazing-fast, local-first Markdown knowledge base forged in pure Rust. Plain{' '}
              <code className="font-mono-tabular text-[#dadada]">.md</code> ownership on your
              disk, zero Electron bloat, and a native GPU graph view.
            </p>

            <div
              data-hero-reveal
              className="mt-9 flex flex-wrap items-center justify-center gap-4"
            >
              <button
                ref={ctaRef}
                type="button"
                onClick={() => handleScrollTo('#download')}
                onPointerMove={handleMagneticMove}
                onPointerLeave={handleMagneticLeave}
                className="inline-flex items-center gap-2 rounded-lg bg-[#7c3aed] px-6 py-3 text-[14.5px] font-semibold text-white shadow-[0_12px_32px_-12px_rgba(124,58,237,0.75)] transition-colors hover:bg-[#6d28d9]"
              >
                <Download size={16} />
                <span>{OS_LABELS[detectedOS]}</span>
              </button>

              <a
                href="https://github.com/ishatxt/graphite"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#333333] bg-[#212121]/85 px-6 py-3 text-[14.5px] font-medium text-[#dcddde] backdrop-blur-sm transition-colors hover:border-[#a882ff]/60 hover:bg-[#262626]"
              >
                <span>View on GitHub</span>
                <ArrowUpRight size={15} className="text-[#a882ff]" />
              </a>
            </div>

            {/* Interactive 3D App Showcase Frame */}
            <div className="showcase-perspective mx-auto mt-16 max-w-[1060px] md:mt-20">
              <div ref={showcaseRef} style={{ willChange: 'transform' }}>
                <AppShowcaseFrame theme={THEME_PALETTES[0]} interactiveNoteSwitch />
              </div>
            </div>
          </div>
        </section>

        <PinnedFeatures />
        <ThemePlayground />
        <EngineBenchmarks />
        <CompetitorComparison />
        <DownloadSection initialPlatform={detectedOS} />
      </main>

      <Footer onScrollTo={handleScrollTo} />
    </div>
  );
}
