import { useEffect } from 'react';

type RGB = [number, number, number];

const DARK_BG: RGB = [19, 18, 23]; // #131217
const LIGHT_BG: RGB = [246, 245, 250]; // #f6f5fa

const DARK_TEXT: RGB = [230, 228, 238]; // #e6e4ee
const LIGHT_TEXT: RGB = [24, 22, 34]; // #181622

const DARK_MUTED: RGB = [157, 151, 176]; // #9d97b0
const LIGHT_MUTED: RGB = [81, 75, 97]; // #514b61

const DARK_LINE: RGB = [47, 44, 58]; // #2f2c3a
const LIGHT_LINE: RGB = [214, 210, 224]; // #d6d2e0

const DARK_ACCENT: RGB = [168, 130, 255]; // #a882ff
const LIGHT_ACCENT: RGB = [95, 52, 208]; // #5f34d0

function linearize(channel: number): number {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function luminance(rgb: RGB): number {
  return 0.2126 * linearize(rgb[0]) + 0.7152 * linearize(rgb[1]) + 0.0722 * linearize(rgb[2]);
}

function contrastRatio(a: RGB, b: RGB): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgb(c1: RGB, c2: RGB, t: number): RGB {
  return [
    Math.round(lerp(c1[0], c2[0], t)),
    Math.round(lerp(c1[1], c2[1], t)),
    Math.round(lerp(c1[2], c2[2], t)),
  ];
}

function rgbCss(c: RGB): string {
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function pickContrastSafe(bg: RGB, target: RGB, bgLum: number, minRatio = 4.6): RGB {
  if (contrastRatio(bg, target) >= minRatio) return target;
  const pole: RGB = bgLum <= 0.179 ? [255, 255, 255] : [0, 0, 0];
  for (let s = 1; s <= 20; s++) {
    const candidate = lerpRgb(target, pole, s / 20);
    if (contrastRatio(bg, candidate) >= minRatio) return candidate;
  }
  return pole;
}

interface UseScrollChoreographyOptions {
  onPinnedIndexChange: (index: number) => void;
  pinnedCount: number;
}

/**
 * Single scroll-driven requestAnimationFrame loop (native browser scroll, no hijacking).
 * Drives:
 * 1. Dark -> light backdrop opacity (and reversible contrast-safe color tokens >= 4.6:1).
 * 2. Three hero parallax layers (transform only: slow background, normal content, faster foreground).
 * 3. Pinned #features section index across exactly one viewport of scrolling.
 * 4. Navbar scrolled backdrop/border opacity & benchmark bars (transform: scaleX only).
 */
export function useScrollChoreography({
  onPinnedIndexChange,
  pinnedCount,
}: UseScrollChoreographyOptions) {
  useEffect(() => {
    const root = document.documentElement;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const resetStaticTokens = () => {
      root.style.setProperty('--g-text', rgbCss(DARK_TEXT));
      root.style.setProperty('--g-muted', rgbCss(DARK_MUTED));
      root.style.setProperty('--g-line', rgbCss(DARK_LINE));
      root.style.setProperty('--g-accent', rgbCss(DARK_ACCENT));
      root.style.setProperty('--g-on-accent', rgbCss(DARK_BG));
      root.style.setProperty('--scroll-theme-t', '0');

      const lightLayer = document.querySelector<HTMLElement>('[data-scroll-light-layer]');
      if (lightLayer) lightLayer.style.opacity = '0';

      const bgLayer = document.querySelector<HTMLElement>('[data-parallax="bg"]');
      const fgLayer = document.querySelector<HTMLElement>('[data-parallax="fg"]');
      if (bgLayer) bgLayer.style.transform = '';
      if (fgLayer) fgLayer.style.transform = '';

      const navDark = document.querySelector<HTMLElement>('[data-nav-dark]');
      const navLight = document.querySelector<HTMLElement>('[data-nav-light]');
      const navBorder = document.querySelector<HTMLElement>('[data-nav-border]');
      if (navDark) navDark.style.opacity = '0.96';
      if (navLight) navLight.style.opacity = '0';
      if (navBorder) navBorder.style.opacity = window.scrollY > 36 ? '1' : '0';

      const bars = document.querySelectorAll<HTMLElement>('[data-bar-scale]');
      bars.forEach((bar) => {
        bar.style.transform = `scaleX(${bar.dataset.barScale ?? '1'})`;
      });
    };

    if (reducedMotion) {
      resetStaticTokens();
      return;
    }

    let rafId = 0;
    let lastPinnedIndex = -1;
    let lastScrollQuantized = -1;

    const applyFrame = () => {
      rafId = 0;
      const y = window.scrollY || 0;
      const vh = Math.max(window.innerHeight, 1);

      // Quantize very slightly for token updates while keeping transforms silky smooth
      const tRaw = clamp01((y - vh * 0.14) / (vh * 0.86));
      const bgT = smoothstep(tRaw);

      // 1. GPU-composited light backdrop opacity (pure opacity, reversible on scroll up)
      const lightLayer = document.querySelector<HTMLElement>('[data-scroll-light-layer]');
      if (lightLayer) {
        lightLayer.style.opacity = bgT.toFixed(4);
      }

      // Contrast-safe ink tokens across every single point of the dark -> light sweep
      const quantized = Math.round(bgT * 100);
      if (quantized !== lastScrollQuantized) {
        lastScrollQuantized = quantized;
        const bgRgb = lerpRgb(DARK_BG, LIGHT_BG, bgT);
        const bgLum = luminance(bgRgb);
        const isDark = bgLum <= 0.179;

        const textRgb = pickContrastSafe(bgRgb, isDark ? DARK_TEXT : LIGHT_TEXT, bgLum);
        const mutedRgb = pickContrastSafe(bgRgb, isDark ? DARK_MUTED : LIGHT_MUTED, bgLum);
        const accentRgb = pickContrastSafe(bgRgb, isDark ? DARK_ACCENT : LIGHT_ACCENT, bgLum);
        const lineRgb = lerpRgb(DARK_LINE, LIGHT_LINE, bgT);
        const accentLum = luminance(accentRgb);
        const onAccentRgb = pickContrastSafe(
          accentRgb,
          accentLum > 0.179 ? DARK_BG : LIGHT_BG,
          accentLum,
        );

        root.style.setProperty('--g-text', rgbCss(textRgb));
        root.style.setProperty('--g-muted', rgbCss(mutedRgb));
        root.style.setProperty('--g-line', rgbCss(lineRgb));
        root.style.setProperty('--g-accent', rgbCss(accentRgb));
        root.style.setProperty('--g-on-accent', rgbCss(onAccentRgb));
        root.style.setProperty('--scroll-theme-t', bgT.toFixed(3));
      }

      // Navbar composited backing & border (pure opacity; keep dark base solid under fading light layer to avoid alpha dip)
      const navDark = document.querySelector<HTMLElement>('[data-nav-dark]');
      const navLight = document.querySelector<HTMLElement>('[data-nav-light]');
      const navBorder = document.querySelector<HTMLElement>('[data-nav-border]');
      const navActive = clamp01((y - 24) / 28);
      if (navDark) navDark.style.opacity = Math.max(0.96, navActive).toFixed(3);
      if (navLight) navLight.style.opacity = bgT.toFixed(3);
      if (navBorder) navBorder.style.opacity = navActive.toFixed(3);

      // 2. Three parallax layers (transform only: slow background, normal content, faster foreground)
      const heroScroll = Math.min(Math.max(y, 0), vh * 1.4);
      const bgLayer = document.querySelector<HTMLElement>('[data-parallax="bg"]');
      const contentLayer = document.querySelector<HTMLElement>('[data-parallax="content"]');
      const fgLayer = document.querySelector<HTMLElement>('[data-parallax="fg"]');
      if (bgLayer) {
        bgLayer.style.transform = `translate3d(0, ${(heroScroll * 0.3).toFixed(2)}px, 0)`;
      }
      if (contentLayer) {
        contentLayer.style.transform = 'translate3d(0, 0, 0)';
      }
      if (fgLayer) {
        fgLayer.style.transform = `translate3d(0, ${(-heroScroll * 0.22).toFixed(2)}px, 0)`;
      }

      // 3. Pinned #features section progress (sticky across exactly 1 viewport of scroll)
      const pinnedTrack = document.querySelector<HTMLElement>('[data-pinned-track]');
      if (pinnedTrack) {
        const rect = pinnedTrack.getBoundingClientRect();
        const scrollable = Math.max(rect.height - vh, 1);
        const progress = clamp01(-rect.top / scrollable);
        const nextIndex = Math.min(pinnedCount - 1, Math.floor(progress * pinnedCount));
        if (nextIndex !== lastPinnedIndex) {
          lastPinnedIndex = nextIndex;
          onPinnedIndexChange(nextIndex);
        }
      }

      // 4. Showcase frame gentle tilt & lift (transform only)
      const showcase = document.querySelector<HTMLElement>('[data-showcase-scroll]');
      if (showcase) {
        const rect = showcase.getBoundingClientRect();
        const p = clamp01((vh - rect.top) / (vh * 0.72));
        const scale = 0.96 + p * 0.04;
        const lift = (1 - p) * 20;
        showcase.style.transform = `translate3d(0, ${lift.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
      }

      // 5. Engine benchmark bars (pure transform: scaleX)
      const engineSection = document.querySelector<HTMLElement>('#engine');
      if (engineSection) {
        const rect = engineSection.getBoundingClientRect();
        const progress = clamp01((vh * 0.88 - rect.top) / (vh * 0.55));
        const eased = 1 - Math.pow(1 - progress, 3);
        const bars = engineSection.querySelectorAll<HTMLElement>('[data-bar-scale]');
        bars.forEach((bar) => {
          const target = Number(bar.dataset.barScale ?? '1');
          bar.style.transform = `scaleX(${(target * eased).toFixed(4)})`;
        });
      }
    };

    const scheduleFrame = () => {
      if (!rafId) {
        rafId = requestAnimationFrame(applyFrame);
      }
    };

    // Initial synchronous paint for exact scroll restoration / deep links
    applyFrame();

    window.addEventListener('scroll', scheduleFrame, { passive: true });
    window.addEventListener('resize', scheduleFrame, { passive: true });

    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleMotionChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        window.removeEventListener('scroll', scheduleFrame);
        window.removeEventListener('resize', scheduleFrame);
        resetStaticTokens();
      }
    };
    mq.addEventListener('change', handleMotionChange);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', scheduleFrame);
      window.removeEventListener('resize', scheduleFrame);
      mq.removeEventListener('change', handleMotionChange);
    };
  }, [onPinnedIndexChange, pinnedCount]);
}
