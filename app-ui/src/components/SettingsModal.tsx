import { memo, useState } from "react";
import { X } from "lucide-react";
import {
  THEME_OPTIONS,
  themeNameToSlug,
  type PluginManifest,
  type WorkspaceState,
} from "../types";

interface SettingsModalProps {
  vaultRoot: string;
  workspace: WorkspaceState;
  plugins: PluginManifest[];
  readableLineLength: boolean;
  onClose: () => void;
  onUpdateWorkspace: (next: Partial<WorkspaceState>) => void;
  onToggleReadable: () => void;
  onTogglePlugin: (pluginId: string, enabled: boolean) => void;
  onSwitchVault: () => void;
}

const ACCENT_SWATCHES = ["#a882ff", "#7c3aed", "#4da3ff", "#44cf6e", "#e9973f", "#fa99cd"];

export const SettingsModal = memo(function SettingsModal({
  vaultRoot,
  workspace,
  plugins,
  readableLineLength,
  onClose,
  onUpdateWorkspace,
  onToggleReadable,
  onTogglePlugin,
  onSwitchVault,
}: SettingsModalProps) {
  const [settingsTab, setSettingsTab] = useState<"editor" | "appearance" | "plugins" | "vault">(
    "appearance",
  );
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
});
