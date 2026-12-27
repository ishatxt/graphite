import { memo, useEffect, useMemo, useState } from "react";
import { FileText, Search, Terminal } from "lucide-react";
import type { ModalMode, NoteMeta } from "../types";

export interface CommandItem {
  id: string;
  label: string;
  group?: string;
  hotkey?: string;
  run: () => void;
}

interface ModalsProps {
  mode: ModalMode;
  notes: NoteMeta[];
  commands: CommandItem[];
  onClose: () => void;
  onOpenNote: (path: string) => void;
}

export const Modals = memo(function Modals({
  mode,
  notes,
  commands,
  onClose,
  onOpenNote,
}: ModalsProps) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);

  useEffect(() => {
    setQuery("");
    setSelected(0);
  }, [mode]);

  const filteredNotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return notes.slice(0, 40);
    return notes
      .filter((n) => n.title.toLowerCase().includes(q) || n.path.toLowerCase().includes(q))
      .slice(0, 40);
  }, [notes, query]);

  const filteredCmds = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter((c) => c.label.toLowerCase().includes(q));
  }, [commands, query]);

  if (mode !== "quick-switcher" && mode !== "command-palette") return null;

  if (mode === "quick-switcher") {
    return (
      <div className="modal-backdrop" onClick={onClose}>
        <div className="modal-card" onClick={(e) => e.stopPropagation()}>
          <div className="modal-input-row">
            <Search size={16} color="var(--text-faint)" />
            <input
              className="modal-input"
              placeholder="Find or open a note…"
              value={query}
              autoFocus
              onChange={(e) => {
                setQuery(e.target.value);
                setSelected(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setSelected((i) => Math.min(filteredNotes.length - 1, i + 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setSelected((i) => Math.max(0, i - 1));
                } else if (e.key === "Enter" && filteredNotes[selected]) {
                  onOpenNote(filteredNotes[selected].path);
                  onClose();
                } else if (e.key === "Escape") {
                  onClose();
                }
              }}
            />
          </div>
          <div className="modal-list">
            {filteredNotes.length === 0 ? (
              <div className="empty-hint">No matching notes.</div>
            ) : (
              filteredNotes.map((n, i) => (
                <div
                  key={n.path}
                  className={`modal-item ${i === selected ? "selected" : ""}`}
                  onMouseEnter={() => setSelected(i)}
                  onClick={() => {
                    onOpenNote(n.path);
                    onClose();
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <FileText size={14} color="var(--accent)" />
                    <span>{n.title}</span>
                  </div>
                  <span className="modal-item-sub">{n.path}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-input-row">
          <Terminal size={16} color="var(--text-faint)" />
          <input
            className="modal-input"
            placeholder="Run a command…"
            value={query}
            autoFocus
            onChange={(e) => {
              setQuery(e.target.value);
              setSelected(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setSelected((i) => Math.min(filteredCmds.length - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSelected((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter" && filteredCmds[selected]) {
                filteredCmds[selected].run();
                onClose();
              } else if (e.key === "Escape") {
                onClose();
              }
            }}
          />
        </div>
        <div className="modal-list">
          {filteredCmds.map((cmd, i) => (
            <div
              key={cmd.id}
              className={`modal-item ${i === selected ? "selected" : ""}`}
              onMouseEnter={() => setSelected(i)}
              onClick={() => {
                cmd.run();
                onClose();
              }}
            >
              <span>
                {cmd.group && (
                  <span className="modal-item-sub" style={{ marginRight: 8 }}>
                    {cmd.group}
                  </span>
                )}
                {cmd.label}
              </span>
              {cmd.hotkey && <span className="kbd">{cmd.hotkey}</span>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
});
