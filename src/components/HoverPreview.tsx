import { useEffect, useState } from 'react';
import { extractFrontmatter, extractSectionMarkdown, getTitleFromPath } from '../core/parser';
import type { HoverPreviewState, VaultFile } from '../types/graphite';

interface HoverPreviewProps {
  preview: HoverPreviewState | null;
  filesByPath: Map<string, VaultFile>;
  onOpen: (path: string) => void;
  onDismiss: () => void;
}

export function HoverPreview({ preview, filesByPath, onOpen, onDismiss }: HoverPreviewProps) {
  const [pos, setPos] = useState({ left: 0, top: 0 });

  useEffect(() => {
    if (!preview) return;
    const width = 340;
    const height = 220;
    setPos({
      left: Math.min(preview.x + 14, Math.max(12, window.innerWidth - width - 16)),
      top: Math.min(preview.y + 14, Math.max(12, window.innerHeight - height - 16)),
    });
  }, [preview]);

  if (!preview) return null;
  const file = filesByPath.get(preview.path);
  if (!file) return null;

  const snippetRaw = preview.heading
    ? extractSectionMarkdown(file.content, preview.heading) ?? extractFrontmatter(file.content).body
    : extractFrontmatter(file.content).body;
  const excerpt = snippetRaw.trim().slice(0, 480);

  return (
    <div
      style={{ left: pos.left, top: pos.top }}
      onMouseLeave={onDismiss}
      onClick={() => {
        onOpen(preview.path);
        onDismiss();
      }}
      role="tooltip"
      className="fixed z-50 w-[340px] max-h-[240px] cursor-pointer overflow-hidden rounded-md border border-[var(--background-modifier-border)] bg-[var(--background-secondary)] p-3.5 shadow-2xl"
    >
      <div className="mb-1.5 flex items-baseline justify-between gap-2 border-b border-[var(--background-modifier-border)] pb-1.5">
        <span className="truncate text-[13px] font-semibold text-[var(--text-normal)]">
          {getTitleFromPath(preview.path)}
          {preview.heading ? ` · ${preview.heading}` : ''}
        </span>
        <span className="shrink-0 font-mono text-[10.5px] text-[var(--text-faint)]">
          {preview.path}
        </span>
      </div>
      <pre className="whitespace-pre-wrap break-words font-sans text-[12px] leading-relaxed text-[var(--text-muted)]">
        {excerpt}
      </pre>
    </div>
  );
}
