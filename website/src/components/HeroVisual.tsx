import { lazy, Suspense, useCallback, useEffect, useState } from 'react';

const HeroGlassFan = lazy(() => import('./HeroGlassFan'));

const FALLBACK_SRC = './hero-cards/fallback.webp';

function hasWebGLSupport(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext('webgl', { failIfMajorPerformanceCaveat: false });
    return Boolean(gl);
  } catch {
    return false;
  }
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function HeroVisual() {
  const [shouldLoad3D, setShouldLoad3D] = useState(false);
  const [is3DReady, setIs3DReady] = useState(false);
  const [useFallbackOnly, setUseFallbackOnly] = useState(false);

  useEffect(() => {
    // Show still image only when WebGL is missing or visitor prefers reduced motion.
    if (prefersReducedMotion() || !hasWebGLSupport()) {
      setUseFallbackOnly(true);
      return;
    }

    let cancelled = false;
    let idleId = 0;
    let timeoutId = 0;

    const win = window as Window & {
      requestIdleCallback?: (cb: IdleRequestCallback, opts?: IdleRequestOptions) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    // Defer importing and mounting Three.js until after initial hero text paints.
    const schedule = () => {
      if (cancelled) return;
      if (typeof win.requestIdleCallback === 'function') {
        idleId = win.requestIdleCallback(
          () => {
            if (!cancelled) setShouldLoad3D(true);
          },
          { timeout: 220 },
        );
      } else {
        timeoutId = window.setTimeout(() => {
          if (!cancelled) setShouldLoad3D(true);
        }, 120);
      }
    };

    const rafId = requestAnimationFrame(schedule);

    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleMotionChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setShouldLoad3D(false);
        setIs3DReady(false);
        setUseFallbackOnly(true);
      }
    };
    mq.addEventListener('change', handleMotionChange);

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      if (idleId && typeof win.cancelIdleCallback === 'function') {
        win.cancelIdleCallback(idleId);
      }
      if (timeoutId) {
        window.clearTimeout(timeoutId);
      }
      mq.removeEventListener('change', handleMotionChange);
    };
  }, []);

  const handleReady = useCallback(() => {
    setIs3DReady(true);
  }, []);

  const handleError = useCallback(() => {
    setShouldLoad3D(false);
    setIs3DReady(false);
    setUseFallbackOnly(true);
  }, []);

  return (
    <div
      className="relative aspect-[16/12] w-full max-w-[600px] md:aspect-[4/3.6] md:max-w-none"
      data-hero-visual={useFallbackOnly ? 'fallback' : is3DReady ? '3d' : 'loading'}
    >
      {/* Still fallback image: visible immediately when WebGL is missing, reduced motion is on, or while 3D chunk loads */}
      <img
        src={FALLBACK_SRC}
        alt="Layered glass cards previewing Graphite's editor, graph view, outliner, and Rust crate pipeline"
        width={620}
        height={558}
        decoding="async"
        className={`pointer-events-none absolute inset-0 h-full w-full select-none object-contain transition-opacity duration-500 ${
          is3DReady && !useFallbackOnly ? 'opacity-0' : 'opacity-100'
        }`}
      />

      {!useFallbackOnly && shouldLoad3D && (
        <div
          className={`absolute inset-0 h-full w-full transition-opacity duration-500 ${
            is3DReady ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <Suspense fallback={null}>
            <HeroGlassFan onReady={handleReady} onError={handleError} />
          </Suspense>
        </div>
      )}
    </div>
  );
}
