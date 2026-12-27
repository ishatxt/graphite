import { memo, useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { createPortal } from "react-dom";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdown } from "@codemirror/lang-markdown";
import { EditorState, StateEffect, StateField, type Extension } from "@codemirror/state";
import { Decoration, EditorView, keymap, type DecorationSet } from "@codemirror/view";
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpen,
  ChevronRight,
  Columns2,
  MoreVertical,
  PenLine,
  Trash2,
} from "lucide-react";
import { livePreviewExtension } from "../lib/livePreview";
import type { EditorMode, NoteContent } from "../types";

const setFlashLineEffect = StateEffect.define<number | null>();

const headingFlashField = StateField.define<DecorationSet>({
  create() {
    return Decoration.none;
  },
  update(decos, tr) {
    for (const eff of tr.effects) {
      if (eff.is(setFlashLineEffect)) {
        if (eff.value === null || eff.value < 0 || eff.value > tr.state.doc.length) {
          return Decoration.none;
        }
        return Decoration.set([
          Decoration.line({ class: "cm-heading-flash" }).range(eff.value),
        ]);
      }
    }
    return tr.docChanged ? decos.map(tr.changes) : decos;
  },
  provide: (f) => EditorView.decorations.from(f),
});

export interface EditorPaneController {
  flush: () => void;
  evict: (path: string) => void;
  rename: (oldPath: string, newPath: string) => void;
  clear: () => void;
  reload: (path: string, content: string) => void;
  insertSnippet: (snippet: string) => void;
}

interface HoverPreviewState {
  target: string;
  title: string;
  snippet: string;
  x: number;
  y: number;
}

interface EditorPaneProps {
  note: NoteContent | null;
  mode: EditorMode;
  readableLineLength: boolean;
  isBookmarked: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  jumpLine: number | null;
  jumpHeading?: string | null;
  hoverPreviewEnabled?: boolean;
  liveBuffersRef: MutableRefObject<Map<string, string>>;
  controllerRef?: MutableRefObject<EditorPaneController | null>;
  onJumpHandled: () => void;
  onJumpHeadingHandled?: () => void;
  onResolvePreview?: (target: string) => Promise<{ title: string; snippet: string } | null>;
  onBack: () => void;
  onForward: () => void;
  onToggleMode: () => void;
  onToggleSplit: () => void;
  onToggleBookmark: () => void;
  onDelete: () => void;
  onSaveNote: (path: string, content: string) => void;
  onStatsChange: (path: string, words: number, chars: number) => void;
  onRenameTitle: (oldPath: string, newTitle: string) => void;
  onOpenLink: (target: string) => void;
  onFilterTag: (tag: string) => void;
}

interface CachedEditorState {
  state: EditorState;
  scrollTop: number;
  fmBlock: string;
}

function splitFrontmatter(raw: string): { hasFm: boolean; fmBlock: string; body: string } {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return { hasFm: false, fmBlock: "", body: raw };
  return { hasFm: true, fmBlock: m[0], body: raw.slice(m[0].length) };
}

function countWordsAndChars(text: string): { words: number; chars: number } {
  const chars = text.length;
  let words = 0;
  let inWord = false;
  for (let i = 0; i < chars; i++) {
    const c = text.charCodeAt(i);
    if (c === 32 || c === 9 || c === 10 || c === 13) {
      inWord = false;
    } else if (!inWord) {
      inWord = true;
      words++;
    }
  }
  return { words, chars };
}

function renderInlineReading(
  text: string,
  onOpenLink: (target: string) => void,
  onFilterTag: (tag: string) => void,
) {
  const parts = text.split(/(\[\[[^\]\n]+\]\]|\*\*[^*\n]+\*\*|`[^`\n]+`|#[a-zA-Z][\w/-]*)/g);
  return parts.map((p, idx) => {
    if (p.startsWith("[[") && p.endsWith("]]")) {
      const inner = p.slice(2, -2);
      const [target, alias] = inner.split("|");
      return (
        <button key={idx} className="wikilink-btn" onClick={() => onOpenLink(target.trim())}>
          {(alias ?? target).trim()}
        </button>
      );
    }
    if (p.startsWith("**") && p.endsWith("**")) {
      return <strong key={idx}>{p.slice(2, -2)}</strong>;
    }
    if (p.startsWith("`") && p.endsWith("`")) {
      return <code key={idx}>{p.slice(1, -1)}</code>;
    }
    if (p.startsWith("#") && p.length > 1) {
      return (
        <span
          key={idx}
          className="tag-pill"
          style={{ cursor: "pointer" }}
          onClick={() => onFilterTag(p.slice(1))}
        >
          {p}
        </span>
      );
    }
    return <span key={idx}>{p}</span>;
  });
}

const ReadingView = memo(function ReadingView({
  body,
  onOpenLink,
  onFilterTag,
  onToggleTask,
}: {
  body: string;
  onOpenLink: (target: string) => void;
  onFilterTag: (tag: string) => void;
  onToggleTask: (lineIdx: number) => void;
}) {
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const lines = useMemo(() => body.split("\n"), [body]);

  const blocks: JSX.Element[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    if (line.trim().startsWith("```")) {
      const lang = line.trim().slice(3).trim() || "text";
      const codeLines: string[] = [];
      const blockStart = i;
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      i++;
      const codeText = codeLines.join("\n");
      blocks.push(
        <div key={`code-${blockStart}`} className="reading-codeblock">
          <div className="reading-codeblock-head">
            <span>{lang}</span>
            <button
              className="copy-btn"
              onClick={() => {
                navigator.clipboard?.writeText(codeText);
                setCopiedIdx(blockStart);
                setTimeout(() => setCopiedIdx(null), 1400);
              }}
            >
              {copiedIdx === blockStart ? "Copied" : "Copy"}
            </button>
          </div>
          <pre>{codeText}</pre>
        </div>,
      );
      continue;
    }

    const callout = line.match(/^>\s*\[!(\w+)\]\s*(.*)$/i);
    if (callout) {
      const kindRaw = callout[1].toLowerCase();
      const variant =
        kindRaw === "tip" || kindRaw === "hint" || kindRaw === "success"
          ? "tip"
          : kindRaw === "warning" || kindRaw === "caution"
            ? "warning"
            : kindRaw === "danger" || kindRaw === "error" || kindRaw === "bug"
              ? "danger"
              : "info";
      const title = callout[2].trim() || callout[1].toUpperCase();
      const cLines: string[] = [];
      const startIdx = i;
      i++;
      while (i < lines.length && lines[i].startsWith(">")) {
        cLines.push(lines[i].replace(/^>\s?/, ""));
        i++;
      }
      blocks.push(
        <div key={`co-${startIdx}`} className={`reading-callout ${variant}`}>
          <div className="reading-callout-title">{title}</div>
          <div>{renderInlineReading(cLines.join(" "), onOpenLink, onFilterTag)}</div>
        </div>,
      );
      continue;
    }

    if (line.trim().startsWith("|") && i + 1 < lines.length && lines[i + 1].includes("---")) {
      const headers = line
        .split("|")
        .map((s) => s.trim())
        .filter(Boolean);
      const startIdx = i;
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        rows.push(
          lines[i]
            .split("|")
            .map((s) => s.trim())
            .filter(Boolean),
        );
        i++;
      }
      blocks.push(
        <table key={`tbl-${startIdx}`} className="reading-table">
          <thead>
            <tr>
              {headers.map((h, idx) => (
                <th key={idx}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, ri) => (
              <tr key={ri}>
                {row.map((cell, ci) => (
                  <td key={ci}>{renderInlineReading(cell, onOpenLink, onFilterTag)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>,
      );
      continue;
    }

    const hm = line.match(/^(#{1,6})\s+(.*)$/);
    if (hm) {
      const Tag = `h${hm[1].length}` as keyof JSX.IntrinsicElements;
      blocks.push(<Tag key={`h-${i}`}>{renderInlineReading(hm[2], onOpenLink, onFilterTag)}</Tag>);
      i++;
      continue;
    }

    const tm = line.match(/^\s*[-*]\s+\[([ xX])\]\s+(.*)$/);
    if (tm) {
      const checked = tm[1].toLowerCase() === "x";
      const lineNo = i;
      blocks.push(
        <div key={`t-${i}`} style={{ display: "flex", alignItems: "center", gap: 6, margin: "4px 0" }}>
          <input
            type="checkbox"
            className="cm-task-box"
            checked={checked}
            onChange={() => onToggleTask(lineNo)}
          />
          <span className={checked ? "cm-task-done" : ""}>
            {renderInlineReading(tm[2], onOpenLink, onFilterTag)}
          </span>
        </div>,
      );
      i++;
      continue;
    }

    const bm = line.match(/^\s*[-*]\s+(.*)$/);
    if (bm) {
      blocks.push(
        <ul key={`ul-${i}`} style={{ margin: "2px 0" }}>
          <li>{renderInlineReading(bm[1], onOpenLink, onFilterTag)}</li>
        </ul>,
      );
      i++;
      continue;
    }

    if (line.trim() === "") {
      blocks.push(<div key={`sp-${i}`} style={{ height: 8 }} />);
    } else {
      blocks.push(<p key={`p-${i}`}>{renderInlineReading(line, onOpenLink, onFilterTag)}</p>);
    }
    i++;
  }

  return <div className="reading-view">{blocks}</div>;
});

export const EditorPane = memo(function EditorPane({
  note,
  mode,
  readableLineLength,
  isBookmarked,
  canGoBack,
  canGoForward,
  jumpLine,
  jumpHeading = null,
  hoverPreviewEnabled = true,
  liveBuffersRef,
  controllerRef,
  onJumpHandled,
  onJumpHeadingHandled,
  onResolvePreview,
  onBack,
  onForward,
  onToggleMode,
  onToggleSplit,
  onToggleBookmark,
  onDelete,
  onSaveNote,
  onStatsChange,
  onRenameTitle,
  onOpenLink,
  onFilterTag,
}: EditorPaneProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const editorHostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const stateCacheRef = useRef<Map<string, CachedEditorState>>(new Map());
  const activePathRef = useRef<string | null>(null);
  const currentFmBlockRef = useRef("");
  const pendingSaveRef = useRef<{ path: string; content: string } | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const statsTimerRef = useRef<number | null>(null);
  const statsIdleRef = useRef<number | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const previewCacheRef = useRef<Map<string, { title: string; snippet: string }>>(new Map());
  const hoverTargetRef = useRef<string | null>(null);

  const openLinkRef = useRef(onOpenLink);
  openLinkRef.current = onOpenLink;
  const resolvePreviewRef = useRef(onResolvePreview);
  resolvePreviewRef.current = onResolvePreview;
  const hoverEnabledRef = useRef(hoverPreviewEnabled);
  hoverEnabledRef.current = hoverPreviewEnabled;
  const saveNoteRef = useRef(onSaveNote);
  saveNoteRef.current = onSaveNote;
  const statsRef = useRef(onStatsChange);
  statsRef.current = onStatsChange;
  const noteRef = useRef(note);
  noteRef.current = note;

  const [propsOpen, setPropsOpen] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [readingRev, setReadingRev] = useState(0);
  const [hoverPreview, setHoverPreview] = useState<HoverPreviewState | null>(null);

  const cancelStatsWork = useCallback(() => {
    if (statsTimerRef.current !== null) {
      window.clearTimeout(statsTimerRef.current);
      statsTimerRef.current = null;
    }
    if (statsIdleRef.current !== null) {
      const cancelIdle = (window as unknown as { cancelIdleCallback?: (id: number) => void })
        .cancelIdleCallback;
      if (cancelIdle) cancelIdle(statsIdleRef.current);
      statsIdleRef.current = null;
    }
  }, []);

  const flushPendingSave = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const pending = pendingSaveRef.current;
    if (pending) {
      pendingSaveRef.current = null;
      saveNoteRef.current(pending.path, pending.content);
    }
  }, []);

  const extensionsRef = useRef<Extension[] | null>(null);
  if (extensionsRef.current === null) {
    extensionsRef.current = [
      history(),
      keymap.of([...defaultKeymap, ...historyKeymap]),
      markdown(),
      EditorView.lineWrapping,
      headingFlashField,
      livePreviewExtension(
        (target) => openLinkRef.current(target),
        (target, x, y) => {
          if (!hoverEnabledRef.current || !resolvePreviewRef.current) return;
          const noteKey = target.split("#")[0].trim();
          if (!noteKey) return;
          hoverTargetRef.current = target;
          const cached = previewCacheRef.current.get(noteKey.toLowerCase());
          if (cached) {
            setHoverPreview({ target, title: cached.title, snippet: cached.snippet, x, y });
            return;
          }
          resolvePreviewRef.current(noteKey).then((res) => {
            if (!res) return;
            previewCacheRef.current.set(noteKey.toLowerCase(), res);
            if (hoverTargetRef.current === target) {
              setHoverPreview({ target, title: res.title, snippet: res.snippet, x, y });
            }
          });
        },
        () => {
          hoverTargetRef.current = null;
          setHoverPreview(null);
        },
      ),
      EditorView.updateListener.of((update) => {
        if (!update.docChanged) return;
        const path = activePathRef.current;
        if (!path) return;

        const full = currentFmBlockRef.current + update.state.doc.toString();
        liveBuffersRef.current.set(path, full);
        pendingSaveRef.current = { path, content: full };

        if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = window.setTimeout(() => {
          saveTimerRef.current = null;
          const p = pendingSaveRef.current;
          if (!p) return;
          pendingSaveRef.current = null;
          saveNoteRef.current(p.path, p.content);
        }, 250);

        cancelStatsWork();
        const reqIdle = (
          window as unknown as {
            requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
          }
        ).requestIdleCallback;
        const runStats = () => {
          statsTimerRef.current = null;
          statsIdleRef.current = null;
          const { words, chars } = countWordsAndChars(full);
          statsRef.current(path, words, chars);
        };
        if (reqIdle) {
          statsTimerRef.current = window.setTimeout(() => {
            statsTimerRef.current = null;
            statsIdleRef.current = reqIdle(runStats, { timeout: 500 });
          }, 300);
        } else {
          statsTimerRef.current = window.setTimeout(runStats, 300);
        }
      }),
    ];
  }

  // Mount a single persistent CodeMirror 6 EditorView for the lifetime of this pane
  useEffect(() => {
    if (!editorHostRef.current) return;
    const view = new EditorView({
      state: EditorState.create({ doc: "", extensions: extensionsRef.current! }),
      parent: editorHostRef.current,
    });
    viewRef.current = view;

    return () => {
      cancelStatsWork();
      flushPendingSave();
      view.destroy();
      viewRef.current = null;
    };
  }, [cancelStatsWork, flushPendingSave]);

  // Expose synchronous cache & flush controls to parent without causing React re-renders
  useEffect(() => {
    if (!controllerRef) return;
    controllerRef.current = {
      flush: flushPendingSave,
      evict: (path: string) => {
        stateCacheRef.current.delete(path);
        if (pendingSaveRef.current?.path === path) {
          if (saveTimerRef.current !== null) {
            window.clearTimeout(saveTimerRef.current);
            saveTimerRef.current = null;
          }
          pendingSaveRef.current = null;
        }
        if (activePathRef.current === path) {
          activePathRef.current = null;
        }
      },
      rename: (oldPath: string, newPath: string) => {
        flushPendingSave();
        const cached = stateCacheRef.current.get(oldPath);
        if (cached) {
          stateCacheRef.current.delete(oldPath);
          stateCacheRef.current.set(newPath, cached);
        }
        if (activePathRef.current === oldPath) {
          activePathRef.current = newPath;
        }
      },
      clear: () => {
        if (saveTimerRef.current !== null) {
          window.clearTimeout(saveTimerRef.current);
          saveTimerRef.current = null;
        }
        if (statsTimerRef.current !== null) {
          window.clearTimeout(statsTimerRef.current);
          statsTimerRef.current = null;
        }
        pendingSaveRef.current = null;
        stateCacheRef.current.clear();
        activePathRef.current = null;
      },
      reload: (path: string, content: string) => {
        const { fmBlock, body } = splitFrontmatter(content);
        liveBuffersRef.current.set(path, content);
        const nextState = EditorState.create({ doc: body, extensions: extensionsRef.current! });
        const prevScroll = stateCacheRef.current.get(path)?.scrollTop ?? 0;
        stateCacheRef.current.set(path, { state: nextState, scrollTop: prevScroll, fmBlock });
        if (activePathRef.current === path && viewRef.current) {
          currentFmBlockRef.current = fmBlock;
          viewRef.current.setState(nextState);
        }
        setReadingRev((v) => v + 1);
      },
      insertSnippet: (snippet: string) => {
        const view = viewRef.current;
        if (!view || !activePathRef.current) return;
        const pos = view.state.selection.main.head;
        view.dispatch({
          changes: { from: pos, to: pos, insert: snippet },
          selection: { anchor: pos + snippet.length },
          scrollIntoView: true,
        });
        view.focus();
      },
    };
    return () => {
      controllerRef.current = null;
    };
  }, [controllerRef, flushPendingSave, liveBuffersRef]);

  // Swap cached EditorState in < 3ms when switching tabs without destroying EditorView
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;

    const prevPath = activePathRef.current;
    const nextPath = note?.path ?? null;

    if (prevPath === nextPath) {
      if (nextPath) {
        const stem = (nextPath.split("/").pop() ?? nextPath).replace(/\.md$/i, "");
        setTitleDraft(stem);
      }
      return;
    }

    if (prevPath) {
      flushPendingSave();
      stateCacheRef.current.set(prevPath, {
        state: view.state,
        scrollTop: scrollRef.current?.scrollTop ?? 0,
        fmBlock: currentFmBlockRef.current,
      });
    }

    activePathRef.current = nextPath;

    if (!nextPath || !note) {
      setTitleDraft("");
      return;
    }

    const stem = (nextPath.split("/").pop() ?? nextPath).replace(/\.md$/i, "");
    setTitleDraft(stem);

    const cached = stateCacheRef.current.get(nextPath);
    if (cached) {
      currentFmBlockRef.current = cached.fmBlock;
      view.setState(cached.state);
      const targetScroll = cached.scrollTop;
      if (scrollRef.current) scrollRef.current.scrollTop = targetScroll;
      window.requestAnimationFrame(() => {
        if (scrollRef.current && activePathRef.current === nextPath) {
          scrollRef.current.scrollTop = targetScroll;
        }
      });
    } else {
      const raw = liveBuffersRef.current.get(nextPath) ?? note.content;
      const { fmBlock, body } = splitFrontmatter(raw);
      const nextState = EditorState.create({ doc: body, extensions: extensionsRef.current! });
      stateCacheRef.current.set(nextPath, { state: nextState, scrollTop: 0, fmBlock });
      currentFmBlockRef.current = fmBlock;
      liveBuffersRef.current.set(nextPath, raw);
      view.setState(nextState);
      if (scrollRef.current) scrollRef.current.scrollTop = 0;
    }
  }, [flushPendingSave, liveBuffersRef, note]);

  // Restore scroll position when toggling back to live mode
  useEffect(() => {
    if (mode !== "live" || !note) return;
    const cached = stateCacheRef.current.get(note.path);
    if (cached && scrollRef.current) {
      const target = cached.scrollTop;
      window.requestAnimationFrame(() => {
        if (scrollRef.current) scrollRef.current.scrollTop = target;
      });
    }
  }, [mode, note?.path]);

  // Jump to outline heading line
  useEffect(() => {
    if (jumpLine === null || !viewRef.current) return;
    const view = viewRef.current;
    const doc = view.state.doc;
    const lineNum = Math.max(1, Math.min(doc.lines, jumpLine));
    const pos = doc.line(lineNum).from;
    view.dispatch({
      selection: { anchor: pos },
      effects: [
        EditorView.scrollIntoView(pos, { y: "start" }),
        setFlashLineEffect.of(pos),
      ],
    });
    if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => {
      flashTimerRef.current = null;
      viewRef.current?.dispatch({ effects: setFlashLineEffect.of(null) });
    }, 900);
    view.focus();
    onJumpHandled();
  }, [jumpLine, onJumpHandled]);

  // Jump to [[Note#Heading]] section target
  useEffect(() => {
    if (!jumpHeading || !viewRef.current || !note) return;
    const targetNorm = jumpHeading.trim().toLowerCase();
    const view = viewRef.current;
    const doc = view.state.doc;
    let foundPos: number | null = null;
    for (let ln = 1; ln <= doc.lines; ln++) {
      const line = doc.line(ln);
      const m = line.text.match(/^#{1,6}\s+(.*)$/);
      if (m && m[1].trim().toLowerCase() === targetNorm) {
        foundPos = line.from;
        break;
      }
    }
    if (foundPos !== null) {
      view.dispatch({
        selection: { anchor: foundPos },
        effects: [
          EditorView.scrollIntoView(foundPos, { y: "start" }),
          setFlashLineEffect.of(foundPos),
        ],
      });
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
      flashTimerRef.current = window.setTimeout(() => {
        flashTimerRef.current = null;
        viewRef.current?.dispatch({ effects: setFlashLineEffect.of(null) });
      }, 900);
      view.focus();
    }
    onJumpHeadingHandled?.();
  }, [jumpHeading, note, onJumpHeadingHandled]);

  const handleToggleReadingTask = useCallback(
    (lineIdx: number) => {
      const curNote = noteRef.current;
      if (!curNote) return;
      const raw = liveBuffersRef.current.get(curNote.path) ?? curNote.content;
      const { fmBlock, body } = splitFrontmatter(raw);
      const lines = body.split("\n");
      const target = lines[lineIdx];
      if (!target) return;
      lines[lineIdx] =
        target.includes("[x]") || target.includes("[X]")
          ? target.replace(/\[[xX]\]/, "[ ]")
          : target.replace("[ ]", "[x]");
      const nextFull = fmBlock + lines.join("\n");
      liveBuffersRef.current.set(curNote.path, nextFull);

      const nextState = EditorState.create({
        doc: lines.join("\n"),
        extensions: extensionsRef.current!,
      });
      const prevScroll = stateCacheRef.current.get(curNote.path)?.scrollTop ?? 0;
      stateCacheRef.current.set(curNote.path, {
        state: nextState,
        scrollTop: prevScroll,
        fmBlock,
      });
      if (activePathRef.current === curNote.path && viewRef.current) {
        currentFmBlockRef.current = fmBlock;
        viewRef.current.setState(nextState);
      }

      saveNoteRef.current(curNote.path, nextFull);
      const { words, chars } = countWordsAndChars(nextFull);
      statsRef.current(curNote.path, words, chars);
      setReadingRev((v) => v + 1);
    },
    [liveBuffersRef],
  );

  const slash = note ? note.path.lastIndexOf("/") : -1;
  const folderLabel = note && slash >= 0 ? note.path.slice(0, slash) : "";
  const fileLabel = note
    ? (slash >= 0 ? note.path.slice(slash + 1) : note.path).replace(/\.md$/i, "")
    : "";
  const fmEntries = note ? Object.entries(note.frontmatter) : [];

  const readingBody = useMemo(() => {
    if (!note || mode !== "reading") return "";
    const raw = liveBuffersRef.current.get(note.path) ?? note.content;
    return splitFrontmatter(raw).body;
    // readingRev forces refresh when a checkbox is toggled in reading view
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note, mode, liveBuffersRef, readingRev]);

  const commitTitle = () => {
    if (!note) return;
    const clean = titleDraft.trim();
    if (clean && clean !== fileLabel) {
      flushPendingSave();
      onRenameTitle(note.path, clean);
    } else {
      setTitleDraft(fileLabel);
    }
  };

  return (
    <section className="pane">
      {note && (
        <div className="breadcrumb-bar">
          <div className="breadcrumb-left">
            <button className="icon-btn" disabled={!canGoBack} title="Navigate back" onClick={onBack}>
              <ArrowLeft size={14} strokeWidth={1.6} />
            </button>
            <button className="icon-btn" disabled={!canGoForward} title="Navigate forward" onClick={onForward}>
              <ArrowRight size={14} strokeWidth={1.6} />
            </button>
            <div className="breadcrumb-path">
              {folderLabel && (
                <>
                  <span>{folderLabel.replace(/\//g, " / ")}</span>
                  <span style={{ color: "var(--text-faint)" }}>/</span>
                </>
              )}
              <span className="breadcrumb-current">{fileLabel}</span>
            </div>
          </div>

          <div className="breadcrumb-right" style={{ position: "relative" }}>
            <button
              className="icon-btn"
              title={mode === "live" ? "Switch to Reading View (Ctrl+E)" : "Switch to Live Preview (Ctrl+E)"}
              onClick={onToggleMode}
            >
              {mode === "live" ? <BookOpen size={15} strokeWidth={1.6} /> : <PenLine size={15} strokeWidth={1.6} />}
            </button>
            <button className="icon-btn" title="Split pane (Ctrl+\\)" onClick={onToggleSplit}>
              <Columns2 size={15} strokeWidth={1.6} />
            </button>
            <button className="icon-btn" title="More options" onClick={() => setMenuOpen((v) => !v)}>
              <MoreVertical size={15} strokeWidth={1.6} />
            </button>
            {menuOpen && (
              <div
                className="context-menu"
                style={{ position: "absolute", top: 32, right: 0 }}
                onMouseLeave={() => setMenuOpen(false)}
              >
                <button
                  className="context-item"
                  onClick={() => {
                    onToggleBookmark();
                    setMenuOpen(false);
                  }}
                >
                  <Bookmark size={14} /> {isBookmarked ? "Remove bookmark" : "Bookmark note"}
                </button>
                <div className="context-sep" />
                <button
                  className="context-item danger"
                  onClick={() => {
                    onDelete();
                    setMenuOpen(false);
                  }}
                >
                  <Trash2 size={14} /> Delete note
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {!note && (
        <div className="empty-hint" style={{ marginTop: "28vh" }}>
          Open a note from the sidebar or press <span className="kbd">Ctrl+O</span>
        </div>
      )}

      <div
        className="editor-scroll"
        ref={scrollRef}
        style={{ display: note ? undefined : "none" }}
      >
        <div className={`editor-column ${readableLineLength ? "readable" : ""}`}>
          <input
            className="inline-title"
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.currentTarget.blur();
              }
            }}
            spellCheck={false}
          />

          {note && (fmEntries.length > 0 || note.tags.length > 0) && (
            <div className="props-card">
              <div className="props-header" onClick={() => setPropsOpen((v) => !v)}>
                <span className={`tree-chevron ${propsOpen ? "open" : ""}`}>
                  <ChevronRight size={12} />
                </span>
                <span>Properties</span>
              </div>
              {propsOpen && (
                <div className="props-body">
                  {fmEntries.map(([k, v]) => (
                    <div key={k} className="props-row">
                      <span className="props-key">{k}</span>
                      <span className="props-val">{v}</span>
                    </div>
                  ))}
                  {note.tags.length > 0 && (
                    <div className="props-row">
                      <span className="props-key">tags</span>
                      <span className="props-val">
                        {note.tags.map((t) => (
                          <span
                            key={t}
                            className="tag-pill"
                            style={{ cursor: "pointer" }}
                            onClick={() => onFilterTag(t)}
                          >
                            #{t}
                          </span>
                        ))}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Persistent CodeMirror host — never unmounted on tab switch or mode toggle */}
          <div ref={editorHostRef} style={{ display: mode === "live" ? "block" : "none" }} />

          {note && mode === "reading" && (
            <>
              <ReadingView
                body={readingBody}
                onOpenLink={onOpenLink}
                onFilterTag={onFilterTag}
                onToggleTask={handleToggleReadingTask}
              />
              {note.reading_badges.length > 0 && (
                <div style={{ marginTop: 28, display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {note.reading_badges.map((b, i) => (
                    <span key={i} className="count-badge">
                      {b}
                    </span>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
      {hoverPreview &&
        createPortal(
          <div
            className="hover-preview-card"
            style={{
              left: Math.min(hoverPreview.x + 14, window.innerWidth - 340),
              top: Math.min(hoverPreview.y + 18, window.innerHeight - 200),
            }}
          >
            <div className="hover-preview-title">{hoverPreview.title}</div>
            <div className="hover-preview-body">{hoverPreview.snippet}</div>
          </div>,
          document.body,
        )}
    </section>
  );
});
