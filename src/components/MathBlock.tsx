import { useMemo } from 'react';
import katex from 'katex';

interface MathBlockProps {
  tex: string;
  displayMode?: boolean;
}

export function renderLatexToHtml(tex: string, displayMode: boolean): { html: string; error?: string } {
  try {
    const html = katex.renderToString(tex, {
      displayMode,
      throwOnError: true,
      strict: false,
      trust: false,
    });
    return { html };
  } catch (err) {
    return {
      html: '',
      error: err instanceof Error ? err.message : 'Invalid LaTeX expression',
    };
  }
}

export function MathBlock({ tex, displayMode = true }: MathBlockProps) {
  const result = useMemo(() => renderLatexToHtml(tex, displayMode), [tex, displayMode]);

  if (result.error) {
    return (
      <span
        className="inline-block rounded border border-[var(--background-modifier-border)] bg-[var(--callout-danger-bg)] px-2 py-0.5 font-mono text-[12px] text-[var(--text-error)]"
        title={result.error}
      >
        Math error: {tex}
      </span>
    );
  }

  return displayMode ? (
    <div
      className="my-2 overflow-x-auto py-1 text-center"
      dangerouslySetInnerHTML={{ __html: result.html }}
    />
  ) : (
    <span dangerouslySetInnerHTML={{ __html: result.html }} />
  );
}
