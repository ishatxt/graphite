import { useEffect, useState } from 'react';
import { ExternalLink, FileText, ImageOff } from 'lucide-react';
import {
  extractBlockText,
  extractFrontmatter,
  extractSectionMarkdown,
  isImagePath,
} from '../core/parser';
import { resolveNoteTarget, type VaultIndex } from '../core/indexer';
import type { VaultAdapter } from '../types/graphite';

interface EmbedCardProps {
  target: string;
  heading?: string;
  blockRef?: string;
  alias?: string;
  index: VaultIndex;
  adapter: VaultAdapter;
  ancestors: string[];
  onOpenNote: (path: string) => void;
  renderContent: (md: string, nextAncestors: string[]) => React.ReactNode;
}

export function EmbedCard({
  target,
  heading,
  blockRef,
  alias,
  index,
  adapter,
  ancestors,
  onOpenNote,
  renderContent,
}: EmbedCardProps) {
  const isImg = isImagePath(target);
  const [imgUrl, setImgUrl] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    if (!isImg) return;
    let active = true;
    setImgFailed(false);
    adapter.getAttachmentUrl(target).then((url) => {
      if (active) setImgUrl(url);
    });
    return () => {
      active = false;
    };
  }, [isImg, target, adapter]);

  if (isImg) {
    if (!imgUrl || imgFailed) {
      return (
        <figure className="my-3 flex items-center gap-2 rounded-md border border-[var(--background-modifier-border)] bg-[var(--background-primary-alt)] px-3 py-2.5 text-[12px] text-[var(--text-muted)]">
          <ImageOff size={15} className="shrink-0 text-[var(--text-faint)]" />
          <span>Missing attachment: {target}</span>
        </figure>
      );
    }
    return (
      <figure className="my-3 overflow-hidden rounded-md border border-[var(--background-modifier-border)] bg-[var(--background-primary-alt)]">
        <img
          src={imgUrl}
          alt={alias ?? target}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="block max-h-[460px] w-full object-cover"
        />
        {alias && (
          <figcaption className="border-t border-[var(--background-modifier-border)] px-3 py-1.5 text-[11.5px] text-[var(--text-muted)]">
            {alias}
          </figcaption>
        )}
      </figure>
    );
  }

  const resolved = resolveNoteTarget(target, index.filesByPath, index.aliasToPath);
  if (!resolved) {
    return (
      <div className="my-3 rounded-md border border-[var(--background-modifier-border)] bg-[var(--background-primary-alt)] px-3 py-2 text-[12px] text-[var(--text-muted)]">
        Embedded note not found: <span className="font-mono">{target}</span>
      </div>
    );
  }

  if (ancestors.includes(resolved) || ancestors.length > 4) {
    return (
      <div className="my-3 rounded-md border border-[var(--background-modifier-border)] bg-[var(--background-primary-alt)] px-3 py-2 text-[12px] text-[var(--text-muted)]">
        Recursive embed stopped for <span className="font-medium">{target}</span>
      </div>
    );
  }

  const file = index.filesByPath.get(resolved)!;
  let snippet = extractFrontmatter(file.content).body.trim();
  if (heading) {
    snippet = extractSectionMarkdown(file.content, heading) ?? `Section "${heading}" not found.`;
  } else if (blockRef) {
    snippet = extractBlockText(file.content, blockRef) ?? `Block ^${blockRef} not found.`;
  }

  return (
    <div className="my-3 rounded-md border border-[var(--background-modifier-border)] bg-[var(--background-primary-alt)] px-4 py-3">
      <div className="mb-2 flex items-center justify-between gap-2 border-b border-[var(--background-modifier-border)] pb-1.5">
        <span className="flex min-w-0 items-center gap-1.5 text-[12px] font-medium text-[var(--text-muted)]">
          <FileText size={12.5} className="shrink-0" />
          <span className="truncate">
            {target}
            {heading ? ` › ${heading}` : ''}
            {blockRef ? ` · ^${blockRef}` : ''}
          </span>
        </span>
        <button
          type="button"
          onClick={() => onOpenNote(resolved)}
          title={`Open ${target}`}
          aria-label={`Open embedded note ${target}`}
          className="flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-[var(--text-accent)] hover:bg-[var(--background-modifier-hover)]"
        >
          <span>Open</span>
          <ExternalLink size={11} />
        </button>
      </div>
      <div className="text-[0.94em]">{renderContent(snippet, [...ancestors, resolved])}</div>
    </div>
  );
}
