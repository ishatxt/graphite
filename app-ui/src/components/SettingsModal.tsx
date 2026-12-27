import { memo, useEffect, useState } from "react";
import { FolderOpen, RotateCcw, X } from "lucide-react";
import { api } from "../lib/ipc";
import {
  THEME_OPTIONS,
  themeNameToSlug,
  type CssSnippetInfo,
  type PluginManifest,
  type SnapshotMeta,
  type WorkspaceState,
} from "../types";

type SettingsTab = "appearance" | "editor" | "plugins" | "snapshots" | "snippets" | "vault";

interface SettingsModalProps {
  vaultRoot: string;
  workspace: WorkspaceState;
  plugins: PluginManifest[];
  cssSnippets: CssSnippetInfo[];
  readableLineLength: boolean;
  onClose: () => void;
  onUpdateWorkspace: (next: Partial<WorkspaceState>) => void;
  onToggleReadable: () => void;
  onTogglePlugin: (pluginId: string, enabled: boolean) => void;
  onToggleCssSnippet: (name: string, enabled: boolean) => void;
  onRestoreSnapshot: (snapshotId: string) => void;
  onSwitchVault: () => void;
}

const ACCENT_SWATCHES = ["#a882ff", "#7c3aed", "#4da3ff", "#44cf6e", "#e9973f", "#fa99cd"];

function formatSnapshotTime(ts: number): string {
  if (!ts) return "Unknown time";
  return new Date(ts * 1000).toLocaleString();
}

export const SettingsModal = memo(function SettingsModal({
  vaultRoot,
  workspace,
  plugins,
  cssSnippets,
  readableLineLength,
  onClose,
  onUpdateWorkspace,
  onToggleReadable,
  onTogglePlugin,
  onToggleCssSnippet,
  onRestoreSnapshot,
  onSwitchVault,
}: SettingsModalProps) {
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("appearance");
  const [snapshots, setSnapshots] = useState<SnapshotMeta[]>([]);
  const [selectedSnap, setSelectedSnap] = useState<SnapshotMeta | null>(null);
  const [snapContent, setSnapContent] = useState("");
  const [currentContent, setCurrentContent] = useState("");
  const activeSlug = themeNameToSlug(workspace.active_theme);

  useEffect(() => {
    if (settingsTab !== "snapshots") return;
    api
      .listSnapshots()
      .then((list) => {
        setSnapshots(list);
        if (list.length > 0 && !selectedSnap) {
          setSelectedSnap(list[0]);
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsTab]);

  useEffect(() => {
    if (settingsTab !== "snapshots" || !selectedSnap) {
      setSnapContent("");
      setCurrentContent("");
      return;
    }
    api.readSnapshot(selectedSnap.id).then(setSnapContent).catch(() => setSnapContent(""));
    api
      .readNote(selectedSnap.rel_path)
      .then((n) => setCurrentContent(n.content))
      .catch(() => setCurrentContent("(Note no longer exists)"));
  }, [selectedSnap, settingsTab]);

  const tabLabel = (t: SettingsTab) =>
    t === "plugins" ? "Core Plugins" : t[0].toUpperCase() + t.slice(1);

  return (
    <div className="modal-backdrop centered" onClick={onClose}>
      <div className="modal-card settings" onClick={(e) => e.stopPropagation()}>
        <nav className="settings-nav">
          <div style={{ fontWeight: 700, fontSize: 15, padding: "4px 10px 10px" }}>Settings</div>
          {(["appearance", "editor", "plugins", "snapshots", "snippets", "vault"] as const).map(
            (t) => (
              <button
                key={t}
                className={`settings-nav-item ${settingsTab === t ? "active" : ""}`}
                onClick={() => setSettingsTab(t)}
              >
                {tabLabel(t)}
              </button>
            ),
          )}
        </nav>

        <div className="settings-content">
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 12,
            }}
          >
            <h2 style={{ margin: 0, fontSize: 18 }}>{tabLabel(settingsTab)}</h2>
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
                  <div className="settings-row-desc">
                    Base editor text size ({workspace.font_size}px).
                  </div>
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
              <div className="settings-row-desc" style={{ marginBottom: 8 }}>
                Toggle built-in Graphite core plugins. Changes take effect immediately.
              </div>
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

          {settingsTab === "snapshots" && (
            <div className="snapshots-pane">
              {snapshots.length === 0 ? (
                <div className="empty-hint">
                  No snapshots captured yet. File Recovery saves automatic snapshots every 5 minutes
                  while editing.
                </div>
              ) : (
                <>
                  <div className="snapshot-list">
                    {snapshots.map((s) => (
                      <button
                        key={s.id}
                        className={`snapshot-item ${selectedSnap?.id === s.id ? "active" : ""}`}
                        onClick={() => setSelectedSnap(s)}
                      >
                        <div className="snapshot-item-path">{s.rel_path}</div>
                        <div className="snapshot-item-time">{formatSnapshotTime(s.timestamp)}</div>
                      </button>
                    ))}
                  </div>
                  {selectedSnap && (
                    <div className="snapshot-preview">
                      <div className="snapshot-preview-head">
                        <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                          {selectedSnap.rel_path} · {(selectedSnap.size_bytes / 1024).toFixed(1)} KB
                        </span>
                        <button
                          className="btn btn-primary"
                          onClick={() => onRestoreSnapshot(selectedSnap.id)}
                        >
                          <RotateCcw size={13} /> Restore Snapshot
                        </button>
                      </div>
                      <div className="snapshot-diff-grid">
                        <div className="snapshot-col">
                          <div className="snapshot-col-label">Snapshot</div>
                          <pre className="snapshot-pre">{snapContent}</pre>
                        </div>
                        <div className="snapshot-col">
                          <div className="snapshot-col-label">Current Note</div>
                          <pre className="snapshot-pre">{currentContent}</pre>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {settingsTab === "snippets" && (
            <div>
              <div className="settings-row">
                <div>
                  <div className="settings-row-title">Custom CSS Snippets</div>
                  <div className="settings-row-desc">
                    Files placed inside <code>.graphite/snippets/</code> apply live when enabled.
                  </div>
                </div>
                <button
                  className="btn"
                  onClick={() => {
                    api.openSnippetsFolder().catch(() => {});
                  }}
                >
                  <FolderOpen size={13} /> Open Snippets Folder
                </button>
              </div>
              {cssSnippets.length === 0 ? (
                <div className="empty-hint">No .css snippet files found.</div>
              ) : (
                cssSnippets.map((sn) => (
                  <div key={sn.name} className="settings-row">
                    <div>
                      <div className="settings-row-title" style={{ fontFamily: "var(--font-mono)" }}>
                        {sn.name}
                      </div>
                      <div className="settings-row-desc">
                        {sn.enabled ? "Active — injected live" : "Disabled"}
                      </div>
                    </div>
                    <button
                      className={`switch ${sn.enabled ? "on" : ""}`}
                      onClick={() => onToggleCssSnippet(sn.name, !sn.enabled)}
                    />
                  </div>
                ))
              )}
            </div>
          )}

          {settingsTab === "vault" && (
            <div className="settings-row">
              <div style={{ minWidth: 0 }}>
                <div className="settings-row-title">Active vault location</div>
                <div
                  className="settings-row-desc"
                  style={{ fontFamily: "var(--font-mono)", wordBreak: "break-all" }}
                >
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
});
