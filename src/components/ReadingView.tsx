import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import {
  extractFrontmatter,
  nextTaskKeyword,
  parseWikilinkInner,
} from '../core/parser';
import { resolveNoteTarget, type VaultIndex } from '../core/indexer';
import type { HoverPreviewState, TaskKeyword, VaultAdapter } from '../types/graphite';
import { MathBlock } from './MathBlock';
import { MermaidBlock } from './MermaidBlock';
import { EmbedCard } from './EmbedCard';
import { PropertiesPanel } from './PropertiesPanel';

interface ReadingViewProps {
  path: string;
  content: string;
  cssclasses: string[];
  themeMode: 'dark' | 'light';
  index: VaultIndex;
  adapter: VaultAdapter;
  onChangeContent: (next: string) => void;
  onOpenNote: (path: string, newTab?: boolean) => void;
  onFilterTag: (tag: string) => void;
  onHoverLink: (state: HoverPreviewState | null) => void;
}

function CopyableCodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  return (
    <div className="group relative my-3">
      <div className="absolute right-2 top-2 flex items-center gap-1.5">
        {lang && (
          <span className="font-mono text-[10.5px] text-[var(--text-faint)]">{lang}</span>
        )}
        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copy code block"
          className="rounded border border-[var(--background-modifier-border)] bg-[var(--background-secondary)] p-1 text-[var(--text-muted)] opacity-0 transition-opacity hover:text-[var(--text-normal)] group-hover:opacity-100 focus:opacity-100"
        >
          {copied ? <Check size={12} className="text-[var(--text-success)]" /> : <Copy size={12} />}
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function ReadingView({
  path,
  content,
  cssclasses,
  themeMode,
  index,
  adapter,
  onChangeContent,
  onOpenNote,
  onFilterTag,
  onHoverLink,
}: ReadingViewProps) {
  const { body, endOffset } = extractFrontmatter(content);
  const fmLineOffset =
    endOffset === 0 ? 0 : content.slice(0, endOffset).split(/\r?\n/).length - 1;

  const toggleLineCheckbox = (bodyLineIdx: number) => {
    const absIdx = bodyLineIdx + fmLineOffset;
    const lines = content.split(/\r?\n/);
    const line = lines[absIdx];
    if (!line) return;
    if (/\[ \]/.test(line)) {
      lines[absIdx] = line.replace('[ ]', '[x]');
      onChangeContent(lines.join('\n'));
    } else if (/\[[xX]\]/.test(line)) {
      lines[absIdx] = line.replace(/\[[xX]\]/, '[ ]');
      onChangeContent(lines.join('\n'));
    }
  };

  const cycleLineKeyword = (bodyLineIdx: number, kw: TaskKeyword) => {
    const absIdx = bodyLineIdx + fmLineOffset;
    const lines = content.split(/\r?\n/);
    const line = lines[absIdx];
    if (!line) return;
    const nextKw = nextTaskKeyword(kw);
    lines[absIdx] = line.replace(new RegExp(`\\b${kw}\\b`), nextKw);
    onChangeContent(lines.join('\n'));
  };

  const renderInline = (text: string, keyPrefix: string): React.ReactNode[] => {
    const tokens: React.ReactNode[] = [];
    const re =
      /(\[\[[^\[\]]+\]\]|`[^`]+`|\$\$[^$]+\$\$|\$[^$\n]+\$|\(\([a-zA-Z0-9-]+\)\)|\*\*[^*]+\*\*|\*[^*\n]+\*|~~[^~]+~~|==[^=]+==|(?:^|(?<=[\s(,]))#[a-zA-Z][\w/-]*)/g;
    let last = 0;
    let m: RegExpExecArray | null;
    let idx = 0;

    while ((m = re.exec(text)) !== null) {
      if (m.index > last) {
        tokens.push(text.slice(last, m.index));
      }
      const raw = m[0];
      const key = `${keyPrefix}-${idx++}`;

      if (raw.startsWith('[[')) {
        const inner = raw.slice(2, -2);
        const parsed = parseWikilinkInner(inner);
        const resolved = resolveNoteTarget(parsed.target, index.filesByPath, index.aliasToPath);
        tokens.push(
          <button
            key={key}
            type="button"
            onClick={(e) => {
              if (resolved) {
                onOpenNote(resolved, e.ctrlKey || e.metaKey);
              } else {
                onOpenNote(`${parsed.target}.md`, e.ctrlKey || e.metaKey);
              }
            }}
            onMouseMove={(e) => {
              if ((e.ctrlKey || e.metaKey) && resolved) {
                onHoverLink({ path: resolved, heading: parsed.heading, x: e.clientX, y: e.clientY });
              }
            }}
            onMouseLeave={() => onHoverLink(null)}
            className="cm-live-wikilink inline font-normal"
          >
            {parsed.alias || (parsed.heading ? `${parsed.target} › ${parsed.heading}` : parsed.target)}
          </button>
        );
      } else if (raw.startsWith('((')) {
        const id = raw.slice(2, -2);
        const found = index.blockIndex.get(id);
        tokens.push(
          <button
            key={key}
            type="button"
            onClick={() => found && onOpenNote(found.path)}
            className="cm-live-block-ref"
            title={found ? `${found.path}: ${found.text}` : 'Unresolved block reference'}
          >
            {found ? found.text : raw}
          </button>
        );
      } else if (raw.startsWith('`')) {
        tokens.push(<code key={key}>{raw.slice(1, -1)}</code>);
      } else if (raw.startsWith('$') && !raw.startsWith('$$')) {
        tokens.push(<MathBlock key={key} tex={raw.slice(1, -1)} displayMode={false} />);
      } else if (raw.startsWith('**')) {
        tokens.push(<strong key={key}>{renderInline(raw.slice(2, -2), key)}</strong>);
      } else if (raw.startsWith('*')) {
        tokens.push(<em key={key}>{renderInline(raw.slice(1, -1), key)}</em>);
      } else if (raw.startsWith('~~')) {
        tokens.push(<del key={key}>{renderInline(raw.slice(2, -2), key)}</del>);
      } else if (raw.startsWith('==')) {
        tokens.push(
          <mark key={key} className="cm-live-mark">
            {raw.slice(2, -2)}
          </mark>
        );
      } else if (raw.startsWith('#')) {
        const tag = raw.slice(1);
        tokens.push(
          <button
            key={key}
            type="button"
            onClick={() => onFilterTag(tag)}
            className="cm-live-tag"
          >
            #{tag}
          </button>
        );
      } else {
        tokens.push(raw);
      }

      last = m.index + raw.length;
    }

    if (last < text.length) {
      tokens.push(text.slice(last));
    }
    return tokens;
  };

  const renderMarkdown = (
    md: string,
    ancestors: string[],
    interactiveLines: boolean
  ): React.ReactNode => {
    const lines = md.split(/\r?\n/);
    const elements: React.ReactNode[] = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      // Blank line
      if (!line.trim()) {
        i++;
        continue;
      }

      // Fenced code or Mermaid block
      const fenceMatch = line.match(/^```(\w*)\s*$/);
      if (fenceMatch) {
        const lang = fenceMatch[1].toLowerCase();
        const codeLines: string[] = [];
        i++;
        while (i < lines.length && !/^```\s*$/.test(lines[i])) {
          codeLines.push(lines[i]);
          i++;
        }
        i++; // closing fence
        const code = codeLines.join('\n');
        if (lang === 'mermaid') {
          elements.push(<MermaidBlock key={`mer-${i}`} code={code} themeMode={themeMode} />);
        } else {
          elements.push(<CopyableCodeBlock key={`code-${i}`} lang={lang} code={code} />);
        }
        continue;
      }

      // Display Math block $$ ... $$
      if (line.trim() === '$$') {
        const mathLines: string[] = [];
        i++;
        while (i < lines.length && lines[i].trim() !== '$$') {
          mathLines.push(lines[i]);
          i++;
        }
        i++;
        elements.push(<MathBlock key={`math-${i}`} tex={mathLines.join('\n')} displayMode />);
        continue;
      }

      // Standalone Embed ![[...]]
      const embedMatch = line.trim().match(/^!\[\[([^\[\]]+)\]\]$/);
      if (embedMatch) {
        const parsed = parseWikilinkInner(embedMatch[1]);
        elements.push(
          <EmbedCard
            key={`emb-${i}`}
            target={parsed.target}
            heading={parsed.heading}
            blockRef={parsed.blockRef}
            alias={parsed.alias}
            index={index}
            adapter={adapter}
            ancestors={ancestors}
            onOpenNote={(p) => onOpenNote(p)}
            renderContent={(subMd, nextAnc) => renderMarkdown(subMd, nextAnc, false)}
          />
        );
        i++;
        continue;
      }

      // Heading
      const hMatch = line.match(/^(#{1,6})\s+(.+)$/);
      if (hMatch) {
        const level = hMatch[1].length;
        const inner = renderInline(hMatch[2], `h-${i}`);
        if (level === 1) elements.push(<h1 key={`h-${i}`}>{inner}</h1>);
        else if (level === 2) elements.push(<h2 key={`h-${i}`}>{inner}</h2>);
        else elements.push(<h3 key={`h-${i}`}>{inner}</h3>);
        i++;
        continue;
      }

      // Horizontal rule
      if (/^---+\s*$/.test(line.trim())) {
        elements.push(<hr key={`hr-${i}`} />);
        i++;
        continue;
      }

      // Callout or Blockquote
      if (line.startsWith('>')) {
        const quoteLines: string[] = [];
        while (i < lines.length && lines[i].startsWith('>')) {
          quoteLines.push(lines[i].replace(/^>\s?/, ''));
          i++;
        }
        const calloutMatch = quoteLines[0]?.match(/^\[!(\w+)\]\s*(.*)$/);
        if (calloutMatch) {
          const type = calloutMatch[1].toLowerCase();
          const title = calloutMatch[2] || type.charAt(0).toUpperCase() + type.slice(1);
          elements.push(
            <div key={`call-${i}`} className="graphite-callout" data-type={type}>
              <div className="mb-1 text-[13px] font-semibold text-[var(--text-normal)]">{title}</div>
              <div className="text-[0.95em] text-[var(--text-muted)]">
                {quoteLines.slice(1).map((ql, idx) => (
                  <p key={idx} className="my-1">
                    {renderInline(ql, `c-${i}-${idx}`)}
                  </p>
                ))}
              </div>
            </div>
          );
        } else {
          elements.push(
            <blockquote key={`bq-${i}`}>
              {quoteLines.map((ql, idx) => (
                <p key={idx} className="my-0.5">
                  {renderInline(ql, `bq-${i}-${idx}`)}
                </p>
              ))}
            </blockquote>
          );
        }
        continue;
      }

      // Markdown Table
      if (line.includes('|') && i + 1 < lines.length && /^[\s|:-]+$/.test(lines[i + 1])) {
        const parseRow = (r: string) =>
          r
            .trim()
            .replace(/^\||\|$/g, '')
            .split('|')
            .map((c) => c.trim());
        const headers = parseRow(line);
        i += 2;
        const rows: string[][] = [];
        while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
          rows.push(parseRow(lines[i]));
          i++;
        }
        elements.push(
          <div key={`tbl-${i}`} className="my-3 overflow-x-auto">
            <table>
              <thead>
                <tr>
                  {headers.map((h, hi) => (
                    <th key={hi}>{renderInline(h, `th-${i}-${hi}`)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, ri) => (
                  <tr key={ri}>
                    {r.map((c, ci) => (
                      <td key={ci}>{renderInline(c, `td-${i}-${ri}-${ci}`)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
        continue;
      }

      // List block (unordered, checkboxes, or outliner TODO/DOING/DONE/LATER/NOW)
      if (/^\s*[-*+]\s+/.test(line)) {
        const listItems: Array<{ lineIdx: number; text: string; indent: number }> = [];
        while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
          const indentMatch = lines[i].match(/^(\s*)[-*+]\s+(.*)$/);
          if (indentMatch) {
            listItems.push({
              lineIdx: i,
              indent: Math.floor(indentMatch[1].length / 2),
              text: indentMatch[2],
            });
          }
          i++;
        }
        elements.push(
          <ul key={`ul-${i}`} className="list-none pl-0">
            {listItems.map((item) => {
              const checkMatch = item.text.match(/^\[([ xX])\]\s+(.*)$/);
              const outlinerMatch = item.text.match(
                /^(TODO|DOING|DONE|LATER|NOW)\s+(?:\[#([ABC])\]\s+)?(.*)$/
              );
              const cleanedText = (t: string) => t.replace(/\s\^[a-zA-Z0-9-]+\s*$/, '');

              return (
                <li
                  key={item.lineIdx}
                  style={{ paddingLeft: item.indent * 20 }}
                  className="flex items-start gap-2 py-0.5"
                >
                  {checkMatch ? (
                    <>
                      <input
                        type="checkbox"
                        checked={checkMatch[1].toLowerCase() === 'x'}
                        onChange={() => interactiveLines && toggleLineCheckbox(item.lineIdx)}
                        className="mt-1.5 h-3.5 w-3.5 shrink-0 accent-[var(--interactive-accent)]"
                      />
                      <span
                        className={
                          checkMatch[1].toLowerCase() === 'x'
                            ? 'text-[var(--text-muted)] line-through'
                            : ''
                        }
                      >
                        {renderInline(cleanedText(checkMatch[2]), `li-${item.lineIdx}`)}
                      </span>
                    </>
                  ) : outlinerMatch ? (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          interactiveLines &&
                          cycleLineKeyword(item.lineIdx, outlinerMatch[1] as TaskKeyword)
                        }
                        className="mt-0.5 shrink-0 rounded border border-[var(--background-modifier-border)] bg-[var(--background-secondary)] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--text-accent)] hover:border-[var(--interactive-accent)]"
                      >
                        {outlinerMatch[1]}
                      </button>
                      {outlinerMatch[2] && (
                        <span className="mt-1 font-mono text-[11px] text-[var(--text-warning)]">
                          [#{outlinerMatch[2]}]
                        </span>
                      )}
                      <span
                        className={
                          outlinerMatch[1] === 'DONE'
                            ? 'text-[var(--text-muted)] line-through'
                            : ''
                        }
                      >
                        {renderInline(cleanedText(outlinerMatch[3]), `li-${item.lineIdx}`)}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--text-faint)]" />
                      <span>{renderInline(cleanedText(item.text), `li-${item.lineIdx}`)}</span>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        );
        continue;
      }

      // Ordered list
      if (/^\s*\d+\.\s+/.test(line)) {
        const items: string[] = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
          i++;
        }
        elements.push(
          <ol key={`ol-${i}`}>
            {items.map((it, idx) => (
              <li key={idx}>{renderInline(it, `ol-${i}-${idx}`)}</li>
            ))}
          </ol>
        );
        continue;
      }

      // Inline key:: value property line
      const propMatch = line.match(/^([a-zA-Z][\w-]*)::\s*(.+)$/);
      if (propMatch) {
        elements.push(
          <div
            key={`ip-${i}`}
            className="my-1 flex items-baseline gap-2 text-[13px] text-[var(--text-muted)]"
          >
            <span className="font-mono text-[12px] text-[var(--text-accent)]">{propMatch[1]}</span>
            <span aria-hidden="true">·</span>
            <span className="text-[var(--text-normal)]">{renderInline(propMatch[2], `ip-${i}`)}</span>
          </div>
        );
        i++;
        continue;
      }

      // Paragraph
      const cleanParagraph = line.replace(/\s\^[a-zA-Z0-9-]+\s*$/, '');
      elements.push(<p key={`p-${i}`}>{renderInline(cleanParagraph, `p-${i}`)}</p>);
      i++;
    }

    return elements;
  };

  return (
    <div className="h-full overflow-y-auto px-8 py-7 pb-28">
      <div className={`graphite-reading ${cssclasses.join(' ')}`}>
        <PropertiesPanel content={content} onChange={onChangeContent} />
        {renderMarkdown(body, [path], true)}
      </div>
    </div>
  );
}
