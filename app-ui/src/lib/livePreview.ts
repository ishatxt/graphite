import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";

class TaskCheckboxWidget extends WidgetType {
  constructor(
    readonly checked: boolean,
    readonly pos: number,
  ) {
    super();
  }

  eq(other: TaskCheckboxWidget) {
    return other.checked === this.checked && other.pos === this.pos;
  }

  toDOM(view: EditorView) {
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = this.checked;
    input.className = "cm-task-box";
    input.setAttribute("aria-label", this.checked ? "Mark incomplete" : "Mark complete");
    input.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const next = this.checked ? "[ ]" : "[x]";
      view.dispatch({
        changes: { from: this.pos, to: this.pos + 3, insert: next },
      });
    });
    return input;
  }

  ignoreEvent() {
    return true;
  }
}

function getActiveLines(view: EditorView): Set<number> {
  const active = new Set<number>();
  for (const range of view.state.selection.ranges) {
    const startLine = view.state.doc.lineAt(range.from).number;
    const endLine = view.state.doc.lineAt(range.to).number;
    for (let ln = startLine; ln <= endLine; ln++) active.add(ln);
  }
  return active;
}

function buildDecorations(view: EditorView): DecorationSet {
  const activeLines = getActiveLines(view);
  const ranges: Array<{ from: number; to: number; deco: Decoration }> = [];
  const doc = view.state.doc;
  let inFence = false;
  let activeCallout: string | null = null;

  for (const { from, to } of view.visibleRanges) {
    let line = doc.lineAt(from);
    while (line.from <= to) {
      const text = line.text;
      const isActive = activeLines.has(line.number);

      // Track fenced code blocks
      if (/^\s*```/.test(text)) {
        inFence = !inFence;
        ranges.push({
          from: line.from,
          to: line.to,
          deco: Decoration.mark({ class: "cm-md-marker" }),
        });
      } else if (!inFence) {
        // Callout header / continuation
        const calloutMatch = text.match(/^>\s*\[!(\w+)\]/i);
        if (calloutMatch) {
          const kind = calloutMatch[1].toLowerCase();
          activeCallout =
            kind === "tip" || kind === "hint" || kind === "success"
              ? "cm-callout-tip"
              : kind === "warning" || kind === "caution"
                ? "cm-callout-warning"
                : kind === "danger" || kind === "error" || kind === "bug"
                  ? "cm-callout-danger"
                  : "";
          ranges.push({
            from: line.from,
            to: line.from,
            deco: Decoration.line({ class: `cm-callout-line ${activeCallout}`.trim() }),
          });
        } else if (activeCallout !== null && text.startsWith(">")) {
          ranges.push({
            from: line.from,
            to: line.from,
            deco: Decoration.line({ class: `cm-callout-line ${activeCallout}`.trim() }),
          });
        } else {
          activeCallout = null;
        }

        // Headings (# .. ######)
        const hMatch = text.match(/^(#{1,6})\s+/);
        if (hMatch) {
          const level = hMatch[1].length;
          ranges.push({
            from: line.from,
            to: line.from,
            deco: Decoration.line({ class: `cm-md-h${level}` }),
          });
          if (!isActive) {
            ranges.push({
              from: line.from,
              to: line.from + hMatch[0].length,
              deco: Decoration.replace({}),
            });
          } else {
            ranges.push({
              from: line.from,
              to: line.from + hMatch[0].length,
              deco: Decoration.mark({ class: "cm-md-marker" }),
            });
          }
        }

        // Task checkboxes (- [ ] / - [x])
        const taskMatch = text.match(/^(\s*[-*]\s+)(\[[ xX]\])(\s+)/);
        if (taskMatch) {
          const boxFrom = line.from + taskMatch[1].length;
          const boxTo = boxFrom + 3;
          const checked = taskMatch[2].toLowerCase() === "[x]";
          if (!isActive) {
            ranges.push({
              from: line.from + taskMatch[1].length - 2,
              to: boxTo + 1,
              deco: Decoration.replace({
                widget: new TaskCheckboxWidget(checked, boxFrom),
              }),
            });
          }
          if (checked) {
            const textStart = boxTo + taskMatch[3].length;
            if (textStart < line.to) {
              ranges.push({
                from: textStart,
                to: line.to,
                deco: Decoration.mark({ class: "cm-task-done" }),
              });
            }
          }
        }

        // Inline bold **text**
        const boldRe = /\*\*([^*\n]+)\*\*/g;
        let m: RegExpExecArray | null;
        while ((m = boldRe.exec(text)) !== null) {
          const start = line.from + m.index;
          const end = start + m[0].length;
          ranges.push({
            from: start + 2,
            to: end - 2,
            deco: Decoration.mark({ class: "cm-md-bold" }),
          });
          if (isActive) {
            ranges.push({ from: start, to: start + 2, deco: Decoration.mark({ class: "cm-md-marker" }) });
            ranges.push({ from: end - 2, to: end, deco: Decoration.mark({ class: "cm-md-marker" }) });
          } else {
            ranges.push({ from: start, to: start + 2, deco: Decoration.replace({}) });
            ranges.push({ from: end - 2, to: end, deco: Decoration.replace({}) });
          }
        }

        // Inline italic *text* (avoid **)
        const italicRe = /(?<!\*)\*([^*\n]+)\*(?!\*)/g;
        while ((m = italicRe.exec(text)) !== null) {
          const start = line.from + m.index;
          const end = start + m[0].length;
          ranges.push({
            from: start + 1,
            to: end - 1,
            deco: Decoration.mark({ class: "cm-md-italic" }),
          });
          if (isActive) {
            ranges.push({ from: start, to: start + 1, deco: Decoration.mark({ class: "cm-md-marker" }) });
            ranges.push({ from: end - 1, to: end, deco: Decoration.mark({ class: "cm-md-marker" }) });
          } else {
            ranges.push({ from: start, to: start + 1, deco: Decoration.replace({}) });
            ranges.push({ from: end - 1, to: end, deco: Decoration.replace({}) });
          }
        }

        // Inline code `code`
        const codeRe = /`([^`\n]+)`/g;
        while ((m = codeRe.exec(text)) !== null) {
          const start = line.from + m.index;
          const end = start + m[0].length;
          ranges.push({
            from: start + 1,
            to: end - 1,
            deco: Decoration.mark({ class: "cm-md-code" }),
          });
          if (isActive) {
            ranges.push({ from: start, to: start + 1, deco: Decoration.mark({ class: "cm-md-marker" }) });
            ranges.push({ from: end - 1, to: end, deco: Decoration.mark({ class: "cm-md-marker" }) });
          } else {
            ranges.push({ from: start, to: start + 1, deco: Decoration.replace({}) });
            ranges.push({ from: end - 1, to: end, deco: Decoration.replace({}) });
          }
        }

        // Wikilinks [[target]] or [[target|alias]]
        const wikiRe = /\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/g;
        while ((m = wikiRe.exec(text)) !== null) {
          const start = line.from + m.index;
          const end = start + m[0].length;
          const target = m[1].trim();
          const hasAlias = Boolean(m[2]);
          const innerStart = hasAlias ? start + 2 + m[1].length + 1 : start + 2;
          ranges.push({
            from: innerStart,
            to: end - 2,
            deco: Decoration.mark({
              class: "cm-wikilink",
              attributes: { "data-target": target },
            }),
          });
          if (isActive) {
            ranges.push({ from: start, to: innerStart, deco: Decoration.mark({ class: "cm-md-marker" }) });
            ranges.push({ from: end - 2, to: end, deco: Decoration.mark({ class: "cm-md-marker" }) });
          } else {
            ranges.push({ from: start, to: innerStart, deco: Decoration.replace({}) });
            ranges.push({ from: end - 2, to: end, deco: Decoration.replace({}) });
          }
        }

        // Inline #tags (not heading markers)
        const tagRe = /(^|\s)(#[a-zA-Z][\w/-]*)/g;
        while ((m = tagRe.exec(text)) !== null) {
          const start = line.from + m.index + m[1].length;
          const end = start + m[2].length;
          ranges.push({
            from: start,
            to: end,
            deco: Decoration.mark({ class: "cm-tag-inline" }),
          });
        }
      }

      if (line.to >= doc.length) break;
      line = doc.lineAt(line.to + 1);
    }
  }

  const items = ranges
    .filter((r) => r.from <= r.to)
    .map((r) => r.deco.range(r.from, r.to));
  return Decoration.set(items, true);
}

export function livePreviewExtension(
  onOpenLink: (target: string) => void,
  onHoverLink?: (target: string, x: number, y: number) => void,
  onHoverEnd?: () => void,
) {
  const plugin = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = buildDecorations(view);
      }
      update(update: ViewUpdate) {
        if (update.docChanged || update.selectionSet || update.viewportChanged) {
          this.decorations = buildDecorations(update.view);
        }
      }
    },
    {
      decorations: (v) => v.decorations,
      eventHandlers: {
        mousedown(event) {
          const el = event.target as HTMLElement | null;
          const link = el?.closest?.(".cm-wikilink") as HTMLElement | null;
          if (link && link.dataset.target) {
            event.preventDefault();
            onHoverEnd?.();
            onOpenLink(link.dataset.target);
            return true;
          }
          return false;
        },
        mouseover(event) {
          if (!onHoverLink || !(event.ctrlKey || event.metaKey)) return false;
          const el = event.target as HTMLElement | null;
          const link = el?.closest?.(".cm-wikilink") as HTMLElement | null;
          if (link && link.dataset.target) {
            onHoverLink(link.dataset.target, event.clientX, event.clientY);
          }
          return false;
        },
        mousemove(event) {
          if (!onHoverLink) return false;
          if (!(event.ctrlKey || event.metaKey)) {
            onHoverEnd?.();
            return false;
          }
          const el = event.target as HTMLElement | null;
          const link = el?.closest?.(".cm-wikilink") as HTMLElement | null;
          if (link && link.dataset.target) {
            onHoverLink(link.dataset.target, event.clientX, event.clientY);
          } else {
            onHoverEnd?.();
          }
          return false;
        },
        mouseout(event) {
          if (!onHoverEnd) return false;
          const el = event.target as HTMLElement | null;
          const link = el?.closest?.(".cm-wikilink") as HTMLElement | null;
          if (link) {
            onHoverEnd();
          }
          return false;
        },
      },
    },
  );
  return plugin;
}
