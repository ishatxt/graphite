import { useEffect, useState } from 'react';

const DESKTOP_COLS = Array.from({ length: 12 }, (_, i) => i + 1);

export function GridOverlay() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!import.meta.env.DEV) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if (e.key === 'g' || e.key === 'G') {
        setVisible((prev) => !prev);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (!import.meta.env.DEV || !visible) return null;

  return (
    <div
      aria-hidden="true"
      data-grid-overlay="on"
      className="pointer-events-none fixed inset-0 z-[9999]"
    >
      <div className="site-grid h-full">
        {DESKTOP_COLS.map((col) => (
          <div
            key={col}
            className={`h-full border-x border-[#a882ff]/30 bg-[#a882ff]/[0.07] ${
              col > 4 ? 'hidden md:block' : ''
            }`}
          />
        ))}
      </div>
    </div>
  );
}
