import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ContextMenuItem } from '../types/graphite';

interface ContextMenuProps {
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose: () => void;
}

export function ContextMenu({ x, y, items, onClose }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const maxLeft = Math.max(8, window.innerWidth - rect.width - 8);
    const maxTop = Math.max(8, window.innerHeight - rect.height - 8);
    setPos({
      left: Math.min(x, maxLeft),
      top: Math.min(y, maxTop),
    });
  }, [x, y]);

  useEffect(() => {
    const handlePointer = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('mousedown', handlePointer);
    window.addEventListener('keydown', handleKey);
    window.addEventListener('resize', onClose);
    return () => {
      window.removeEventListener('mousedown', handlePointer);
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('resize', onClose);
    };
  }, [onClose]);

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Context menu"
      style={{ left: pos.left, top: pos.top }}
      className="fixed z-50 min-w-[196px] rounded-md border border-[var(--background-modifier-border)] bg-[var(--background-secondary)] py-1 shadow-xl"
    >
      {items.map((item) =>
        item.separator ? (
          <div
            key={item.id}
            role="separator"
            className="my-1 border-t border-[var(--background-modifier-border)]"
          />
        ) : (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            disabled={item.disabled}
            onClick={() => {
              if (!item.disabled) {
                item.onSelect();
                onClose();
              }
            }}
            className={`flex w-full items-center justify-between gap-4 px-3 py-1.5 text-left text-[12.5px] transition-colors whitespace-nowrap ${
              item.disabled
                ? 'cursor-not-allowed text-[var(--text-faint)]'
                : item.danger
                  ? 'text-[var(--text-error)] hover:bg-[rgba(248,113,113,0.12)]'
                  : 'text-[var(--text-normal)] hover:bg-[var(--background-modifier-hover)]'
            }`}
          >
            <span className="truncate">{item.label}</span>
            {item.shortcut && (
              <span className="font-mono text-[11px] text-[var(--text-faint)]">
                {item.shortcut}
              </span>
            )}
          </button>
        )
      )}
    </div>
  );
}
