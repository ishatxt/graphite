import { useEffect, useMemo, useState } from "react";
import { FileText, Search, Terminal, X } from "lucide-react";
import {
  THEME_OPTIONS,
  themeNameToSlug,
  type ModalMode,
  type NoteMeta,
  type PluginManifest,
  type WorkspaceState,
} from "../types";

export interface CommandItem {
  id: string;
  label: string;
  hotkey?: string;
  run: () => void;
}

interface ModalsProps {
  mode: ModalMode;
  notes: NoteMeta[];
  commands: CommandItem[];
  vaultRoot: string;
  workspace: WorkspaceState;
  plugins: PluginManifest[];
  readableLineLength: boolean;
  onClose: () => void;
  onOpenNote: (path: string) => void;
  onUpdateWorkspace: (next: Partial<WorkspaceState>) => void;
  onToggleReadable: () => void;
  onTogglePlugin: (pluginId: string, enabled: boolean) => void;
  onSwitchVault: () => void;
}

const ACCENT_SWATCHES = ["#a882ff", "#7c3aed", "#4da3ff", "#44cf6e", "#e9973f", "#fa99cd"];

export function Modals({
  mode,
  notes,
  commands,
  vaultRoot,
  workspace,
  plugins,
  readableLineLength,
  onClose,
  onOpenNote,
  onUpdateWorkspace,
  onToggleReadable,
  onTogglePlugin,
  onSwitchVault,
}: ModalsProps) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const [settingsTab, setSettingsTab] = useState<"editor" | "appearance" | "plugins" | "vault">(
    "appearance",
  );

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

  if (mode === "none") return null;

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

  if (mode === "command-palette") {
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
                <span>{cmd.label}</span>
                {cmd.hotkey && <span className="kbd">{cmd.hotkey}</span>}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const activeSlug = themeNameToSlug(workspace.active_theme);

  return (
    <div className="modal-backdrop centered" onClick={onClose}>
      <div className="modal-card settings" onClick={(e) => e.stopPropagation()}>
        <nav className="settings-nav">
          <div style={{ fontWeight: 700, fontSize: 15, padding: "4px 10px 10px" }}>Settings</div>
          {(["appearance", "editor", "plugins", "vault"] as const).map((t) => (
            <button
              key={t}
              className={`settings-nav-item ${settingsTab === t ? "active" : ""}`}
              onClick={() => setSettingsTab(t)}
            >
              {t[0].toUpperCase() + t.slice(1)}
            </button>
          ))}
        </nav>

        <div className="settings-content">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <h2 style={{ margin: 0, fontSize: 18 }}>
              {settingsTab[0].toUpperCase() + settingsTab.slice(1)}
            </h2>
            <button className="icon-btn" onClick={onClose}>
              <X size={16} />
            </button>
          </div>

          {settingsTab === "appearance" && (
            <>
              <div className="settings-row-title">Theme</div>
              <div className="settings-row-desc">Choose one of Graphite's built-in themes.</div>
              <div className="theme-grid">
                {THEME_OPTIONS.map((t) => (
                  <button
                    key={t.id}
                    className={`theme-card ${activeSlug === t.id ? "active" : ""}`}
                    onClick={() => onUpdateWorkspace({ active_theme: t.name })}
                  >
                    <div className="theme-preview">
                      <div style={{ width: "32%", background: t.sidebar }} />
                      <div style={{ flex: 1, background: t.editor, position: "relative" }}>
                        <div
                          style={{
                            position: "absolute",
                            right: 8,
                            bottom: 8,
                            width: 14,
                            height: 14,
                            borderRadius: "50%",
                            background: t.accent,
                          }}
                        />
                      </div>
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 500 }}>{t.name}</div>
                  </button>
                ))}
              </div>

              <div className="settings-row" style={{ marginTop: 14 }}>
                <div>
                  <div className="settings-row-title">Accent color</div>
                  <div className="settings-row-desc">Override the interactive highlight accent.</div>
                </div>
                <div className="swatches">
                  {ACCENT_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      className={`swatch ${workspace.accent_override === hex ? "active" : ""}`}
                      style={{ background: hex }}
                      onClick={() => onUpdateWorkspace({ accent_override: hex })}
                    />
                  ))}
                </div>
              </div>
            </>
          )}

          {settingsTab === "editor" && (
            <>
              <div className="settings-row">
                <div>
                  <div className="settings-row-title">Font size</div>
                  <div className="settings-row-desc">Base editor text size ({workspace.font_size}px).</div>
                </div>
                <input
                  type="range"
                  min={13}
                  max={22}
                  step={1}
                  value={workspace.font_size}
                  onChange={(e) => onUpdateWorkspace({ font_size: Number(e.target.value) })}
                />
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row-title">Readable line length</div>
                  <div className="settings-row-desc">Center editor column at 700px max width.</div>
                </div>
                <button
                  className={`switch ${readableLineLength ? "on" : ""}`}
                  onClick={onToggleReadable}
                />
              </div>
            </>
          )}

          {settingsTab === "plugins" && (
            <div>
              {plugins.map((p) => (
                <div key={p.id} className="settings-row">
                  <div>
                    <div className="settings-row-title">{p.name}</div>
                    <div className="settings-row-desc">{p.description}</div>
                  </div>
                  <button
                    className={`switch ${p.enabled ? "on" : ""}`}
                    onClick={() => onTogglePlugin(p.id, !p.enabled)}
                  />
                </div>
              ))}
            </div>
          )}

          {settingsTab === "vault" && (
            <div className="settings-row">
              <div style={{ minWidth: 0 }}>
                <div className="settings-row-title">Active vault location</div>
                <div className="settings-row-desc" style={{ fontFamily: "var(--font-mono)", wordBreak: "break-all" }}>
                  {vaultRoot}
                </div>
              </div>
              <button className="btn btn-primary" onClick={onSwitchVault}>
                Switch Vault…
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
