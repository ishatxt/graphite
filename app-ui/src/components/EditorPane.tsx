import { useEffect, useMemo, useRef, useState } from "react";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdown } from "@codemirror/lang-markdown";
import { EditorState } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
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

interface EditorPaneProps {
  note: NoteContent | null;
  mode: EditorMode;
  readableLineLength: boolean;
  isBookmarked: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  jumpLine: number | null;
  onJumpHandled: () => void;
  onBack: () => void;
  onForward: () => void;
  onToggleMode: () => void;
  onToggleSplit: () => void;
  onToggleBookmark: () => void;
  onDelete: () => void;
  onChangeContent: (path: string, content: string) => void;
  onRenameTitle: (oldPath: string, newTitle: string) => void;
  onOpenLink: (target: string) => void;
  onFilterTag: (tag: string) => void;
}

function splitFrontmatter(raw: string): { hasFm: boolean; fmBlock: string; body: string } {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return { hasFm: false, fmBlock: "", body: raw };
  return { hasFm: true, fmBlock: m[0], body: raw.slice(m[0].length) };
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

function ReadingView({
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

    // Fenced code block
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

    // Callout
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

    // Markdown table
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
            <tr>{headers.map((h, idx) => <th key={idx}>{h}</th>)}</tr>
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

    // Headings
    const hm = line.match(/^(#{1,6})\s+(.*)$/);
    if (hm) {
      const Tag = `h${hm[1].length}` as keyof JSX.IntrinsicElements;
      blocks.push(
        <Tag key={`h-${i}`}>{renderInlineReading(hm[2], onOpenLink, onFilterTag)}</Tag>,
      );
      i++;
      continue;
    }

    // Task line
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

    // Bullet list item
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
      blocks.push(
        <p key={`p-${i}`}>{renderInlineReading(line, onOpenLink, onFilterTag)}</p>,
      );
    }
    i++;
  }

  return <div className="reading-view">{blocks}</div>;
}

export function EditorPane({
  note,
  mode,
  readableLineLength,
  isBookmarked,
  canGoBack,
  canGoForward,
  jumpLine,
  onJumpHandled,
  onBack,
  onForward,
  onToggleMode,
  onToggleSplit,
  onToggleBookmark,
  onDelete,
  onChangeContent,
  onRenameTitle,
  onOpenLink,
  onFilterTag,
}: EditorPaneProps) {
  const editorHostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const noteRef = useRef(note);
  noteRef.current = note;
  const openLinkRef = useRef(onOpenLink);
  openLinkRef.current = onOpenLink;
  const changeRef = useRef(onChangeContent);
  changeRef.current = onChangeContent;

  const [propsOpen, setPropsOpen] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");

  useEffect(() => {
    if (!note) return;
    const stem = (note.path.split("/").pop() ?? note.path).replace(/\.md$/i, "");
    setTitleDraft(stem);
  }, [note?.path]);

  // Mount / rebuild CodeMirror 6 instance per note path or mode switch
  useEffect(() => {
    if (!note || mode !== "live" || !editorHostRef.current) return;
    const { body } = splitFrontmatter(note.content);

    const state = EditorState.create({
      doc: body,
      extensions: [
        history(),
        keymap.of([...defaultKeymap, ...historyKeymap]),
        markdown(),
        EditorView.lineWrapping,
        livePreviewExtension((target) => openLinkRef.current(target)),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && noteRef.current) {
            const { fmBlock } = splitFrontmatter(noteRef.current.content);
            const nextFull = fmBlock + update.state.doc.toString();
            changeRef.current(noteRef.current.path, nextFull);
          }
        }),
      ],
    });

    const view = new EditorView({
      state,
      parent: editorHostRef.current,
    });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, [note?.path, mode]);

  // Jump to outline heading line
  useEffect(() => {
    if (jumpLine === null || !viewRef.current) return;
    const doc = viewRef.current.state.doc;
    const lineNum = Math.max(1, Math.min(doc.lines, jumpLine));
    const pos = doc.line(lineNum).from;
    viewRef.current.dispatch({
      selection: { anchor: pos },
      scrollIntoView: true,
    });
    viewRef.current.focus();
    onJumpHandled();
  }, [jumpLine, onJumpHandled]);

  if (!note) {
    return (
      <div className="pane">
        <div className="empty-hint" style={{ marginTop: "28vh" }}>
          Open a note from the sidebar or press <span className="kbd">Ctrl+O</span>
        </div>
      </div>
    );
  }

  const slash = note.path.lastIndexOf("/");
  const folderLabel = slash >= 0 ? note.path.slice(0, slash) : "";
  const fileLabel = (slash >= 0 ? note.path.slice(slash + 1) : note.path).replace(/\.md$/i, "");
  const { fmBlock, body } = splitFrontmatter(note.content);
  const fmEntries = Object.entries(note.frontmatter);

  const commitTitle = () => {
    const clean = titleDraft.trim();
    if (clean && clean !== fileLabel) {
      onRenameTitle(note.path, clean);
    } else {
      setTitleDraft(fileLabel);
    }
  };

  const handleToggleReadingTask = (lineIdx: number) => {
    const lines = body.split("\n");
    const target = lines[lineIdx];
    if (!target) return;
    lines[lineIdx] = target.includes("[x]") || target.includes("[X]")
      ? target.replace(/\[[xX]\]/, "[ ]")
      : target.replace("[ ]", "[x]");
    onChangeContent(note.path, fmBlock + lines.join("\n"));
  };

  return (
    <section className="pane">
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

      <div className="editor-scroll">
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

          {(fmEntries.length > 0 || note.tags.length > 0) && (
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

          {mode === "live" ? (
            <div ref={editorHostRef} />
          ) : (
            <ReadingView
              body={body}
              onOpenLink={onOpenLink}
              onFilterTag={onFilterTag}
              onToggleTask={handleToggleReadingTask}
            />
          )}

          {mode === "reading" && note.reading_badges.length > 0 && (
            <div style={{ marginTop: 28, display: "flex", gap: 8, flexWrap: "wrap" }}>
              {note.reading_badges.map((b, i) => (
                <span key={i} className="count-badge">
                  {b}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
