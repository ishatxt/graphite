import { useEffect, useState } from 'react';
import mermaid from 'mermaid';

let mermaidCounter = 0;
let lastThemeMode: 'dark' | 'light' | null = null;

export async function renderMermaidSvg(
  code: string,
  themeMode: 'dark' | 'light'
): Promise<{ svg: string; error?: string }> {
  try {
    if (lastThemeMode !== themeMode) {
      mermaid.initialize({
        startOnLoad: false,
        theme: themeMode === 'dark' ? 'dark' : 'default',
        securityLevel: 'strict',
        fontFamily: '"Plus Jakarta Sans", sans-serif',
      });
      lastThemeMode = themeMode;
    }
    const id = `graphite-mermaid-${++mermaidCounter}`;
    const { svg } = await mermaid.render(id, code.trim());
    return { svg };
  } catch (err) {
    return {
      svg: '',
      error: err instanceof Error ? err.message : 'Diagram syntax error',
    };
  }
}

interface MermaidBlockProps {
  code: string;
  themeMode: 'dark' | 'light';
}

export function MermaidBlock({ code, themeMode }: MermaidBlockProps) {
  const [svg, setSvg] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    renderMermaidSvg(code, themeMode).then((res) => {
      if (!active) return;
      if (res.error) {
        setError(res.error);
        setSvg('');
      } else {
        setError(null);
        setSvg(res.svg);
      }
    });
    return () => {
      active = false;
    };
  }, [code, themeMode]);

  if (error) {
    return (
      <div className="my-2 rounded-md border border-[var(--background-modifier-border)] bg-[var(--callout-danger-bg)] p-3 text-[12px]">
        <div className="font-medium text-[var(--text-error)]">Mermaid diagram error</div>
        <pre className="mt-1 whitespace-pre-wrap font-mono text-[11px] text-[var(--text-muted)]">
          {error}
        </pre>
      </div>
    );
  }

  if (!svg) {
    return (
      <div className="my-2 rounded-md border border-[var(--background-modifier-border)] bg-[var(--background-primary-alt)] px-4 py-6 text-center text-[12px] text-[var(--text-faint)]">
        Rendering diagram…
      </div>
    );
  }

  return (
    <div
      className="mermaid my-3 overflow-x-auto rounded-md border border-[var(--background-modifier-border)] bg-[var(--background-primary-alt)] p-4"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
