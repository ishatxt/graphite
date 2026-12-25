import { useEffect, useRef } from 'react';
import { EditorState, StateField, StateEffect, Compartment, type Range } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  WidgetType,
  drawSelection,
  highlightActiveLine,
  keymap,
  lineNumbers,
  type DecorationSet,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import {
  autocompletion,
  type CompletionContext,
  type CompletionResult,
} from '@codemirror/autocomplete';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import { vim } from '@replit/codemirror-vim';
import {
  extractBlockText,
  extractFrontmatter,
  extractSectionMarkdown,
  isImagePath,
  nextTaskKeyword,
  parseWikilinkInner,
} from '../core/parser';
import { resolveNoteTarget, type VaultIndex } from '../core/indexer';
import { renderLatexToHtml } from './MathBlock';
import { renderMermaidSvg } from './MermaidBlock';
import type {
  ContextMenuItem,
  EditorMode,
  HoverPreviewState,
  TaskKeyword,
  VaultAdapter,
} from '../types/graphite';
import { PropertiesPanel } from './PropertiesPanel';

interface GraphiteEditorProps {
  path: string;
  content: string;
  mode: EditorMode;
  cssclasses: string[];
  showLineNumbers: boolean;
  vimMode: boolean;
  outlinerMode: boolean;
  themeMode: 'dark' | 'light';
  index: VaultIndex;
  adapter: VaultAdapter;
  scrollLine?: number;
  onChangeContent: (next: string) => void;
  onOpenNote: (path: string, newTab?: boolean) => void;
  onHoverLink: (state: HoverPreviewState | null) => void;
  onContextMenu: (e: React.MouseEvent, items: ContextMenuItem[]) => void;
  onNotify: (msg: string) => void;
}

class CheckboxWidget extends WidgetType {
  constructor(private checked: boolean, private pos: number) {
    super();
  }
  eq(other: CheckboxWidget) {
    return other.checked === this.checked && other.pos === this.pos;
  }
  toDOM(view: EditorView) {
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = this.checked;
    input.className = 'mr-1.5 h-3.5 w-3.5 align-middle accent-[var(--interactive-accent)] cursor-pointer';
    input.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const next = this.checked ? '[ ]' : '[x]';
      view.dispatch({ changes: { from: this.pos, to: this.pos + 3, insert: next } });
    });
    return input;
  }
  ignoreEvent() {
    return true;
  }
}

class MathWidget extends WidgetType {
  constructor(private tex: string, private display: boolean) {
    super();
  }
  eq(other: MathWidget) {
    return other.tex === this.tex && other.display === this.display;
  }
  toDOM() {
    const el = document.createElement(this.display ? 'div' : 'span');
    if (this.display) {
      el.className = 'cm-live-math-block text-center';
    }
    const res = renderLatexToHtml(this.tex, this.display);
    if (res.error) {
      el.textContent = `Math error: ${this.tex}`;
      el.className = 'font-mono text-[12px] text-[var(--text-error)]';
    } else {
      el.innerHTML = res.html;
    }
    return el;
  }
  ignoreEvent() {
    return false;
  }
}

class MermaidWidget extends WidgetType {
  constructor(private code: string, private themeMode: 'dark' | 'light') {
    super();
  }
  eq(other: MermaidWidget) {
    return other.code === this.code && other.themeMode === this.themeMode;
  }
  toDOM() {
    const wrap = document.createElement('div');
    wrap.className = 'cm-live-mermaid-block mermaid';
    wrap.textContent = 'Rendering diagram…';
    renderMermaidSvg(this.code, this.themeMode).then((res) => {
      if (res.error) {
        wrap.textContent = `Mermaid error: ${res.error}`;
        wrap.style.color = 'var(--text-error)';
      } else {
        wrap.innerHTML = res.svg;
      }
    });
    return wrap;
  }
  ignoreEvent() {
    return false;
  }
}

class EmbedWidget extends WidgetType {
  constructor(
    private rawInner: string,
    private getIndex: () => VaultIndex,
    private adapter: VaultAdapter,
    private onOpenNote: (path: string) => void
  ) {
    super();
  }
  eq(other: EmbedWidget) {
    return other.rawInner === this.rawInner;
  }
  toDOM() {
    const parsed = parseWikilinkInner(this.rawInner);
    const wrap = document.createElement('div');
    wrap.className = 'cm-live-embed-card';

    if (isImagePath(parsed.target)) {
      wrap.textContent = `Loading ${parsed.target}…`;
      this.adapter.getAttachmentUrl(parsed.target).then((url) => {
        if (!url) {
          wrap.textContent = `Missing attachment: ${parsed.target}`;
          wrap.style.color = 'var(--text-muted)';
          return;
        }
        wrap.innerHTML = '';
        wrap.style.padding = '0';
        wrap.style.overflow = 'hidden';
        const img = document.createElement('img');
        img.src = url;
        img.alt = parsed.alias ?? parsed.target;
        img.referrerPolicy = 'no-referrer';
        img.style.width = '100%';
        img.style.maxHeight = '420px';
        img.style.objectFit = 'cover';
        img.style.display = 'block';
        wrap.appendChild(img);
      });
      return wrap;
    }

    const index = this.getIndex();
    const resolved = resolveNoteTarget(parsed.target, index.filesByPath, index.aliasToPath);
    if (!resolved) {
      wrap.textContent = `Embedded note not found: ${parsed.target}`;
      wrap.style.color = 'var(--text-muted)';
      return wrap;
    }
    const file = index.filesByPath.get(resolved)!;
    let text = extractFrontmatter(file.content).body.trim();
    if (parsed.heading) {
      text = extractSectionMarkdown(file.content, parsed.heading) ?? text;
    } else if (parsed.blockRef) {
      text = extractBlockText(file.content, parsed.blockRef) ?? text;
    }

    const header = document.createElement('div');
    header.style.display = 'flex';
    header.style.justifyContent = 'space-between';
    header.style.alignItems = 'center';
    header.style.marginBottom = '6px';
    header.style.paddingBottom = '5px';
    header.style.borderBottom = '1px solid var(--background-modifier-border)';
    header.style.fontSize = '12px';
    header.style.color = 'var(--text-muted)';

    const title = document.createElement('span');
    title.textContent = parsed.heading
      ? `${parsed.target} › ${parsed.heading}`
      : parsed.blockRef
        ? `${parsed.target} · ^${parsed.blockRef}`
        : parsed.target;
    header.appendChild(title);

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.textContent = 'Open';
    openBtn.style.color = 'var(--text-accent)';
    openBtn.style.fontSize = '11px';
    openBtn.style.cursor = 'pointer';
    openBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.onOpenNote(resolved);
    });
    header.appendChild(openBtn);

    const body = document.createElement('pre');
    body.style.margin = '0';
    body.style.whiteSpace = 'pre-wrap';
    body.style.fontFamily = 'var(--font-text)';
    body.style.fontSize = '0.9em';
    body.style.color = 'var(--text-normal)';
    body.textContent = text.slice(0, 600);

    wrap.appendChild(header);
    wrap.appendChild(body);
    return wrap;
  }
  ignoreEvent() {
    return true;
  }
}

const refreshLiveEffect = StateEffect.define<void>();

function buildLiveDecorations(
  state: EditorState,
  isLive: boolean,
  themeMode: 'dark' | 'light',
  getIndex: () => VaultIndex,
  adapter: VaultAdapter,
  onOpenNote: (path: string) => void
): DecorationSet {
  const ranges: Range<Decoration>[] = [];
  const doc = state.doc;
  const cursorLine = doc.lineAt(state.selection.main.head).number;

  // Determine frontmatter line range
  let fmEndLine = 0;
  if (doc.lines >= 3 && doc.line(1).text.trim() === '---') {
    for (let l = 2; l <= doc.lines; l++) {
      if (doc.line(l).text.trim() === '---') {
        fmEndLine = l;
        break;
      }
    }
  }

  let inFence = false;
  let fenceLang = '';
  let fenceStartLine = 0;
  let fenceLines: string[] = [];

  let inMathBlock = false;
  let mathStartLine = 0;
  let mathLines: string[] = [];

  const hiddenRanges: Array<{ from: number; to: number }> = [];
  const isHidden = (from: number, to: number) =>
    hiddenRanges.some((r) => from < r.to && to > r.from);

  // Hide raw YAML block cleanly in Live Preview since PropertiesPanel renders it
  if (isLive && fmEndLine > 0) {
    const startPos = doc.line(1).from;
    const endLine = doc.line(fmEndLine);
    const hideTo = endLine.to;
    ranges.push(Decoration.replace({ block: true }).range(startPos, hideTo));
    hiddenRanges.push({ from: startPos, to: hideTo });
  }

  for (let lineNo = 1; lineNo <= doc.lines; lineNo++) {
    const line = doc.line(lineNo);
    const text = line.text;
    const isActiveLine = lineNo === cursorLine;

    if (lineNo <= fmEndLine) {
      if (!isLive) {
        ranges.push(Decoration.line({ class: 'cm-live-frontmatter' }).range(line.from));
      }
      continue;
    }

    // Fenced code / Mermaid handling
    if (/^\s*```/.test(text)) {
      if (!inFence) {
        inFence = true;
        fenceStartLine = lineNo;
        fenceLang = text.replace(/^\s*```/, '').trim().toLowerCase();
        fenceLines = [];
        if (!(isLive && fenceLang === 'mermaid')) {
          ranges.push(Decoration.line({ class: 'cm-live-codeblock-line' }).range(line.from));
        }
      } else {
        inFence = false;
        const blockTouchesCursor = cursorLine >= fenceStartLine && cursorLine <= lineNo;
        if (isLive && fenceLang === 'mermaid' && !blockTouchesCursor) {
          const startPos = doc.line(fenceStartLine).from;
          ranges.push(
            Decoration.replace({
              widget: new MermaidWidget(fenceLines.join('\n'), themeMode),
              block: true,
            }).range(startPos, line.to)
          );
          hiddenRanges.push({ from: startPos, to: line.to });
        } else {
          ranges.push(Decoration.line({ class: 'cm-live-codeblock-line' }).range(line.from));
        }
      }
      continue;
    }
    if (inFence) {
      fenceLines.push(text);
      const blockTouchesCursor = cursorLine >= fenceStartLine;
      if (!(isLive && fenceLang === 'mermaid') || blockTouchesCursor) {
        ranges.push(Decoration.line({ class: 'cm-live-codeblock-line' }).range(line.from));
      }
      continue;
    }

    // Display math block $$ ... $$
    if (text.trim() === '$$') {
      if (!inMathBlock) {
        inMathBlock = true;
        mathStartLine = lineNo;
        mathLines = [];
      } else {
        inMathBlock = false;
        const touchesCursor = cursorLine >= mathStartLine && cursorLine <= lineNo;
        if (isLive && !touchesCursor) {
          const startPos = doc.line(mathStartLine).from;
          ranges.push(
            Decoration.replace({
              widget: new MathWidget(mathLines.join('\n'), true),
              block: true,
            }).range(startPos, line.to)
          );
          hiddenRanges.push({ from: startPos, to: line.to });
        }
      }
      continue;
    }
    if (inMathBlock) {
      mathLines.push(text);
      continue;
    }

    // Standalone embed ![[...]]
    const embedOnly = text.trim().match(/^!\[\[([^\[\]]+)\]\]$/);
    if (isLive && embedOnly && !isActiveLine) {
      ranges.push(
        Decoration.replace({
          widget: new EmbedWidget(embedOnly[1], getIndex, adapter, onOpenNote),
          block: true,
        }).range(line.from, line.to)
      );
      hiddenRanges.push({ from: line.from, to: line.to });
      continue;
    }

    // Headings
    const hMatch = text.match(/^(#{1,6})\s+/);
    if (hMatch) {
      const level = hMatch[1].length;
      ranges.push(Decoration.line({ class: `cm-live-h${level}` }).range(line.from));
      if (isLive && !isActiveLine) {
        const to = line.from + hMatch[0].length;
        ranges.push(Decoration.replace({}).range(line.from, to));
        hiddenRanges.push({ from: line.from, to });
      }
    }

    // Blockquote / Callout tint
    if (/^>\s?/.test(text)) {
      ranges.push(Decoration.line({ class: 'cm-live-quote' }).range(line.from));
    }

    // Checkbox widget
    if (isLive && !isActiveLine) {
      const cbMatch = text.match(/^(\s*[-*+]\s+)(\[[ xX]\])/);
      if (cbMatch) {
        const boxPos = line.from + cbMatch[1].length;
        const checked = cbMatch[2].toLowerCase() === '[x]';
        ranges.push(
          Decoration.replace({ widget: new CheckboxWidget(checked, boxPos) }).range(
            boxPos,
            boxPos + 3
          )
        );
        hiddenRanges.push({ from: boxPos, to: boxPos + 3 });
      }
    }

    // Outliner Task Keyword styling
    const taskMatch = text.match(/^(\s*[-*+]\s+)(TODO|DOING|DONE|LATER|NOW)\b/);
    if (taskMatch) {
      const kwStart = line.from + taskMatch[1].length;
      ranges.push(
        Decoration.mark({ class: 'cm-live-task-state' }).range(
          kwStart,
          kwStart + taskMatch[2].length
        )
      );
    }

    // Inline math $...$
    let m: RegExpExecArray | null;
    if (isLive && !isActiveLine) {
      const inlineMathRe = /\$([^$\n]+)\$/g;
      while ((m = inlineMathRe.exec(text)) !== null) {
        const from = line.from + m.index;
        const to = from + m[0].length;
        if (!isHidden(from, to)) {
          ranges.push(
            Decoration.replace({ widget: new MathWidget(m[1], false) }).range(from, to)
          );
          hiddenRanges.push({ from, to });
        }
      }
    }

    // Wikilinks [[...]]
    const wlRe = /(!?\[\[[^\[\]\n]+\]\])/g;
    while ((m = wlRe.exec(text)) !== null) {
      const from = line.from + m.index;
      const to = from + m[0].length;
      if (!isHidden(from, to)) {
        ranges.push(Decoration.mark({ class: 'cm-live-wikilink' }).range(from, to));
      }
    }

    // Tags #tag
    if (!hMatch) {
      const tagRe = /(^|[\s(,])(#[\w/-]+)/g;
      while ((m = tagRe.exec(text)) !== null) {
        if (m[2].length > 1 && /[a-zA-Z]/.test(m[2][1])) {
          const from = line.from + m.index + m[1].length;
          const to = from + m[2].length;
          if (!isHidden(from, to)) {
            ranges.push(Decoration.mark({ class: 'cm-live-tag' }).range(from, to));
          }
        }
      }
    }

    // Bold **text** (skip inner syntax markers when not active line)
    const boldRe = /\*\*([^*\n]+)\*\*/g;
    while ((m = boldRe.exec(text)) !== null) {
      const from = line.from + m.index;
      const to = from + m[0].length;
      if (!isHidden(from, to)) {
        ranges.push(Decoration.mark({ class: 'cm-live-bold' }).range(from, to));
        if (isLive && !isActiveLine) {
          ranges.push(Decoration.replace({}).range(from, from + 2));
          ranges.push(Decoration.replace({}).range(to - 2, to));
          hiddenRanges.push({ from, to: from + 2 }, { from: to - 2, to });
        }
      }
    }

    // Inline code `code`
    const codeRe = /`([^`\n]+)`/g;
    while ((m = codeRe.exec(text)) !== null) {
      const from = line.from + m.index;
      const to = from + m[0].length;
      if (!isHidden(from, to)) {
        ranges.push(Decoration.mark({ class: 'cm-live-code' }).range(from, to));
      }
    }

    // Highlight ==text==
    const markRe = /==([^=\n]+)==/g;
    while ((m = markRe.exec(text)) !== null) {
      const from = line.from + m.index;
      const to = from + m[0].length;
      if (!isHidden(from, to)) {
        ranges.push(Decoration.mark({ class: 'cm-live-mark' }).range(from, to));
      }
    }

    // Block ref ((id))
    const refRe = /\(\([a-zA-Z0-9-]+\)\)/g;
    while ((m = refRe.exec(text)) !== null) {
      const from = line.from + m.index;
      const to = from + m[0].length;
      if (!isHidden(from, to)) {
        ranges.push(Decoration.mark({ class: 'cm-live-block-ref' }).range(from, to));
      }
    }
  }

  return Decoration.set(ranges, true);
}

export function GraphiteEditor({
  path,
  content,
  mode,
  cssclasses,
  showLineNumbers,
  vimMode,
  outlinerMode,
  themeMode,
  index,
  adapter,
  scrollLine,
  onChangeContent,
  onOpenNote,
  onHoverLink,
  onContextMenu,
  onNotify,
}: GraphiteEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const indexRef = useRef(index);
  const callbacksRef = useRef({ onChangeContent, onOpenNote, onHoverLink, onNotify });
  const compartments = useRef({
    vim: new Compartment(),
    gutter: new Compartment(),
    live: new Compartment(),
  });
  const lastLoadedPath = useRef(path);
  const ignoreNextDocUpdate = useRef(false);

  indexRef.current = index;
  callbacksRef.current = { onChangeContent, onOpenNote, onHoverLink, onNotify };

  const makeLivePlugin = (isLive: boolean, currentTheme: 'dark' | 'light') =>
    StateField.define<DecorationSet>({
      create(state) {
        return buildLiveDecorations(
          state,
          isLive,
          currentTheme,
          () => indexRef.current,
          adapter,
          (p) => callbacksRef.current.onOpenNote(p)
        );
      },
      update(value, tr) {
        if (
          tr.docChanged ||
          tr.selection ||
          tr.effects.some((e) => e.is(refreshLiveEffect))
        ) {
          return buildLiveDecorations(
            tr.state,
            isLive,
            currentTheme,
            () => indexRef.current,
            adapter,
            (p) => callbacksRef.current.onOpenNote(p)
          );
        }
        return value;
      },
      provide: (f) => EditorView.decorations.from(f),
    });

  // Autocomplete for [[wikilinks]], #tags, and /slash commands
  const completionSource = (context: CompletionContext): CompletionResult | null => {
    const wl = context.matchBefore(/\[\[[^\]\n]*$/);
    if (wl) {
      const idx = indexRef.current;
      const options = Array.from(idx.notesByPath.values()).map((n) => ({
        label: n.title,
        detail: n.path,
        apply: `${n.title}]]`,
      }));
      return { from: wl.from + 2, options, filter: true };
    }

    const tag = context.matchBefore(/#[a-zA-Z0-9/_-]*$/);
    if (tag) {
      const idx = indexRef.current;
      const options = Array.from(idx.tagMap.keys()).map((t) => ({
        label: `#${t}`,
        apply: `#${t}`,
      }));
      return { from: tag.from, options, filter: true };
    }

    const slash = context.matchBefore(/^\/[a-zA-Z]*$/);
    if (slash) {
      const today = new Date().toISOString().slice(0, 10);
      return {
        from: slash.from,
        options: [
          { label: '/callout', detail: 'Info callout box', apply: '> [!info] Title\n> Content here.' },
          { label: '/table', detail: '2-column Markdown table', apply: '| Column A | Column B |\n| --- | --- |\n| Value 1 | Value 2 |' },
          { label: '/code', detail: 'Fenced code block', apply: '```ts\n\n```' },
          { label: '/math', detail: 'Display LaTeX block', apply: '$$\n\n$$' },
          { label: '/mermaid', detail: 'Mermaid diagram', apply: '```mermaid\nflowchart LR\n  A --> B\n```' },
          { label: '/date', detail: today, apply: today },
          { label: '/task', detail: 'Outliner TODO task', apply: '- TODO [#A] ' },
        ],
      };
    }

    return null;
  };

  // Mount CodeMirror once
  useEffect(() => {
    if (!hostRef.current) return;

    const uploadAndInsertImages = async (view: EditorView, files: File[]) => {
      for (const file of files) {
        if (!file.type.startsWith('image/')) continue;
        const cleanName = `${Date.now().toString(36)}-${(file.name || 'image.png').replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        await adapter.writeAttachment(`attachments/${cleanName}`, file, file.type);
        const pos = view.state.selection.main.head;
        const insert = `![[${cleanName}]]\n`;
        view.dispatch({ changes: { from: pos, insert } });
        callbacksRef.current.onNotify(`Saved attachment ${cleanName}`);
      }
    };

    const { endOffset } = extractFrontmatter(content);
    const bodyAfterFm = content.slice(endOffset);
    const blankAfterHeading = bodyAfterFm.indexOf('\n\n');
    const initialAnchor =
      endOffset > 0
        ? Math.min(content.length, endOffset + (blankAfterHeading !== -1 ? blankAfterHeading + 1 : 0))
        : 0;

    const state = EditorState.create({
      doc: content,
      selection: { anchor: initialAnchor },
      extensions: [
        compartments.current.vim.of(vimMode ? vim() : []),
        compartments.current.gutter.of(showLineNumbers ? lineNumbers() : []),
        compartments.current.live.of(makeLivePlugin(mode === 'live', themeMode)),
        history(),
        drawSelection(),
        highlightActiveLine(),
        highlightSelectionMatches(),
        markdown({ base: markdownLanguage, codeLanguages: languages }),
        autocompletion({ override: [completionSource] }),
        EditorView.lineWrapping,
        keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !ignoreNextDocUpdate.current) {
            callbacksRef.current.onChangeContent(update.state.doc.toString());
          }
        }),
        EditorView.domEventHandlers({
          mousedown(e, view) {
            const pos = view.posAtCoords({ x: e.clientX, y: e.clientY });
            if (pos === null) return false;
            const line = view.state.doc.lineAt(pos);
            const col = pos - line.from;

            // Clicking wikilink with Ctrl/Cmd (or plain click on Live Preview link)
            const wlRe = /\[\[([^\[\]\n]+)\]\]/g;
            let m: RegExpExecArray | null;
            while ((m = wlRe.exec(line.text)) !== null) {
              if (col >= m.index && col <= m.index + m[0].length && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                const parsed = parseWikilinkInner(m[1]);
                const resolved = resolveNoteTarget(
                  parsed.target,
                  indexRef.current.filesByPath,
                  indexRef.current.aliasToPath
                );
                callbacksRef.current.onOpenNote(resolved ?? `${parsed.target}.md`, e.shiftKey);
                return true;
              }
            }

            // Clicking outliner task keyword cycles TODO -> DOING -> DONE -> LATER -> NOW
            const taskMatch = line.text.match(/^(\s*[-*+]\s+)(TODO|DOING|DONE|LATER|NOW)\b/);
            if (taskMatch) {
              const start = taskMatch[1].length;
              const end = start + taskMatch[2].length;
              if (col >= start && col <= end) {
                e.preventDefault();
                const nextKw = nextTaskKeyword(taskMatch[2] as TaskKeyword);
                view.dispatch({
                  changes: { from: line.from + start, to: line.from + end, insert: nextKw },
                });
                return true;
              }
            }
            return false;
          },
          mousemove(e, view) {
            if (!e.ctrlKey && !e.metaKey) {
              callbacksRef.current.onHoverLink(null);
              return false;
            }
            const pos = view.posAtCoords({ x: e.clientX, y: e.clientY });
            if (pos === null) return false;
            const line = view.state.doc.lineAt(pos);
            const col = pos - line.from;
            const wlRe = /\[\[([^\[\]\n]+)\]\]/g;
            let m: RegExpExecArray | null;
            while ((m = wlRe.exec(line.text)) !== null) {
              if (col >= m.index && col <= m.index + m[0].length) {
                const parsed = parseWikilinkInner(m[1]);
                const resolved = resolveNoteTarget(
                  parsed.target,
                  indexRef.current.filesByPath,
                  indexRef.current.aliasToPath
                );
                if (resolved) {
                  callbacksRef.current.onHoverLink({
                    path: resolved,
                    heading: parsed.heading,
                    x: e.clientX,
                    y: e.clientY,
                  });
                  return false;
                }
              }
            }
            callbacksRef.current.onHoverLink(null);
            return false;
          },
          paste(e, view) {
            const items = Array.from(e.clipboardData?.files ?? []);
            if (items.some((f) => f.type.startsWith('image/'))) {
              e.preventDefault();
              uploadAndInsertImages(view, items);
              return true;
            }
            return false;
          },
          drop(e, view) {
            const items = Array.from(e.dataTransfer?.files ?? []);
            if (items.some((f) => f.type.startsWith('image/'))) {
              e.preventDefault();
              uploadAndInsertImages(view, items);
              return true;
            }
            return false;
          },
        }),
      ],
    });

    const view = new EditorView({ state, parent: hostRef.current });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reconfigure dynamic compartments
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: [
        compartments.current.vim.reconfigure(vimMode ? vim() : []),
        compartments.current.gutter.reconfigure(showLineNumbers ? lineNumbers() : []),
        compartments.current.live.reconfigure(makeLivePlugin(mode === 'live', themeMode)),
      ],
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vimMode, showLineNumbers, mode, themeMode]);

  // Sync external document changes (switching notes or editing via Properties panel)
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (path !== lastLoadedPath.current || current !== content) {
      lastLoadedPath.current = path;
      ignoreNextDocUpdate.current = true;
      view.dispatch({
        changes: { from: 0, to: current.length, insert: content },
      });
      ignoreNextDocUpdate.current = false;
    }
  }, [path, content]);

  // Jump to line when requested from Search / Backlinks / Outline
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !scrollLine) return;
    const clampedLine = Math.max(1, Math.min(view.state.doc.lines, scrollLine));
    const line = view.state.doc.line(clampedLine);
    view.dispatch({
      selection: { anchor: line.from },
      effects: EditorView.scrollIntoView(line.from, { y: 'center' }),
    });
    view.focus();
  }, [scrollLine, path]);

  const wrapSelection = (before: string, after = before) => {
    const view = viewRef.current;
    if (!view) return;
    const { from, to } = view.state.selection.main;
    const selected = view.state.sliceDoc(from, to);
    view.dispatch({
      changes: { from, to, insert: `${before}${selected}${after}` },
      selection: { anchor: from + before.length, head: to + before.length },
    });
    view.focus();
  };

  const handleEditorContextMenu = (e: React.MouseEvent) => {
    const view = viewRef.current;
    if (!view) return;
    e.preventDefault();
    const { from, to } = view.state.selection.main;
    const selected = view.state.sliceDoc(from, to);

    onContextMenu(e, [
      {
        id: 'copy',
        label: 'Copy',
        shortcut: 'Ctrl+C',
        disabled: !selected,
        onSelect: () => {
          navigator.clipboard?.writeText(selected).catch(() => {});
        },
      },
      {
        id: 'cut',
        label: 'Cut',
        shortcut: 'Ctrl+X',
        disabled: !selected,
        onSelect: () => {
          navigator.clipboard?.writeText(selected).catch(() => {});
          view.dispatch({ changes: { from, to, insert: '' } });
        },
      },
      { id: 'sep1', label: '', separator: true, onSelect: () => {} },
      { id: 'bold', label: 'Toggle bold', onSelect: () => wrapSelection('**') },
      { id: 'italic', label: 'Toggle italic', onSelect: () => wrapSelection('*') },
      { id: 'code', label: 'Wrap inline code', onSelect: () => wrapSelection('`') },
      { id: 'wikilink', label: 'Wrap in [[wikilink]]', onSelect: () => wrapSelection('[[', ']]') },
      {
        id: 'callout',
        label: 'Convert to callout',
        onSelect: () => {
          const line = view.state.doc.lineAt(from);
          view.dispatch({
            changes: { from: line.from, to: line.to, insert: `> [!note] Note\n> ${line.text}` },
          });
        },
      },
      {
        id: 'open-selected-link',
        label: 'Open linked note',
        disabled: !selected,
        onSelect: () => {
          const clean = selected.replace(/^\[\[|\]\]$/g, '');
          const resolved = resolveNoteTarget(
            parseWikilinkInner(clean).target,
            index.filesByPath,
            index.aliasToPath
          );
          onOpenNote(resolved ?? `${clean}.md`, true);
        },
      },
    ]);
  };

  return (
    <div
      className={`flex h-full flex-col overflow-hidden ${mode === 'source' ? 'cm-live-source-raw' : ''} ${
        outlinerMode ? 'graphite-outliner-active' : ''
      } ${cssclasses.join(' ')}`}
      onContextMenu={handleEditorContextMenu}
    >
      {mode === 'live' && (
        <div className="mx-auto w-full max-w-[var(--file-line-width)] px-8 pt-5">
          <PropertiesPanel content={content} onChange={onChangeContent} />
        </div>
      )}
      <div ref={hostRef} className="min-h-0 flex-1 overflow-hidden" />
    </div>
  );
}
