import { useRef, useState } from 'react';
import {
  Download,
  FolderPlus,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  findHotkeyConflicts,
  formatKeyEvent,
  getEffectiveHotkey,
  prettyHotkey,
} from '../core/hotkeys';
import { exportScaffoldZip } from '../core/exportImport';
import { RUST_SCAFFOLD_FILES } from '../core/scaffoldCatalog';
import type {
  CommandDefinition,
  FontChoice,
  ThemeMode,
  ThemePreset,
  VaultConfig,
  VaultMeta,
} from '../types/graphite';

type SettingsSection =
  | 'editor'
  | 'appearance'
  | 'snippets'
  | 'hotkeys'
  | 'plugins'
  | 'daily'
  | 'vault'
  | 'scaffold';

interface SettingsModalProps {
  open: boolean;
  initialSection?: SettingsSection;
  config: VaultConfig;
  vaults: VaultMeta[];
  activeVaultId: string;
  commands: CommandDefinition[];
  onClose: () => void;
  onUpdateConfig: (updater: (prev: VaultConfig) => VaultConfig) => void;
  onCreateVault: (name: string, seedStarter: boolean) => void;
  onSwitchVault: (vaultId: string) => void;
  onDeleteVault: (vaultId: string) => void;
  onExportVaultZip: () => void;
  onImportFiles: (files: FileList) => void;
  onNotify: (msg: string) => void;
}

const SECTIONS: Array<{ id: SettingsSection; label: string }> = [
  { id: 'editor', label: 'Editor' },
  { id: 'appearance', label: 'Appearance' },
  { id: 'snippets', label: 'CSS & Themes' },
  { id: 'hotkeys', label: 'Hotkeys' },
  { id: 'plugins', label: 'Plugins' },
  { id: 'daily', label: 'Daily Notes' },
  { id: 'vault', label: 'Vault & Export' },
  { id: 'scaffold', label: 'Desktop Scaffold' },
];

export function SettingsModal({
  open,
  initialSection = 'editor',
  config,
  vaults,
  activeVaultId,
  commands,
  onClose,
  onUpdateConfig,
  onCreateVault,
  onSwitchVault,
  onDeleteVault,
  onExportVaultZip,
  onImportFiles,
  onNotify,
}: SettingsModalProps) {
  const [section, setSection] = useState<SettingsSection>(initialSection);
  const [recordingCommandId, setRecordingCommandId] = useState<string | null>(null);
  const [newSnippetName, setNewSnippetName] = useState('');
  const [newSnippetCss, setNewSnippetCss] = useState('');
  const [newVaultName, setNewVaultName] = useState('');
  const [selectedScaffoldPath, setSelectedScaffoldPath] = useState(RUST_SCAFFOLD_FILES[0].path);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  const effectiveBindings = commands.map((c) => ({
    commandId: c.id,
    keys: getEffectiveHotkey(c.id, c.defaultHotkey, config.hotkeys),
  }));
  const conflictMap = findHotkeyConflicts(effectiveBindings);
  const activeScaffold =
    RUST_SCAFFOLD_FILES.find((f) => f.path === selectedScaffoldPath) ?? RUST_SCAFFOLD_FILES[0];

  const handleToggleRow = (
    label: string,
    description: string,
    checked: boolean,
    onChange: (next: boolean) => void
  ) => (
    <div className="flex items-center justify-between gap-4 border-b border-[var(--background-modifier-border)] py-3">
      <div className="min-w-0">
        <div className="text-[13px] font-medium text-[var(--text-normal)]">{label}</div>
        <div className="text-[12px] text-[var(--text-muted)]">{description}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative h-5 w-9 shrink-0 rounded-full border transition-colors ${
          checked
            ? 'border-[var(--interactive-accent)] bg-[var(--interactive-accent)]'
            : 'border-[var(--background-modifier-border-hover)] bg-[var(--background-modifier-form-field)]'
        }`}
      >
        <span
          className={`absolute top-0.5 h-3.5 w-3.5 rounded-full bg-white transition-transform ${
            checked ? 'left-4' : 'left-0.5'
          }`}
        />
      </button>
    </div>
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--background-modifier-cover)] p-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-[min(700px,86vh)] w-full max-w-[920px] overflow-hidden rounded-lg border border-[var(--background-modifier-border)] bg-[var(--background-primary)] shadow-2xl">
        {/* Left Navigation */}
        <nav
          aria-label="Settings sections"
          className="w-52 shrink-0 border-r border-[var(--background-modifier-border)] bg-[var(--background-secondary)] p-3"
        >
          <div className="mb-3 px-2.5 text-[12px] font-semibold text-[var(--text-muted)]">
            Settings
          </div>
          <div className="space-y-0.5">
            {SECTIONS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSection(s.id)}
                className={`block w-full rounded px-2.5 py-1.5 text-left text-[12.5px] transition-colors whitespace-nowrap ${
                  section === s.id
                    ? 'bg-[var(--background-modifier-active-hover)] font-medium text-[var(--text-normal)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)] hover:text-[var(--text-normal)]'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </nav>

        {/* Main Content */}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center justify-between border-b border-[var(--background-modifier-border)] px-6 py-3">
            <h2 className="text-[15px] font-semibold text-[var(--text-normal)]">
              {SECTIONS.find((s) => s.id === section)?.label}
            </h2>
            <button
              type="button"
              aria-label="Close settings"
              onClick={onClose}
              className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)] hover:text-[var(--text-normal)]"
            >
              <X size={16} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-6 py-4">
            {section === 'editor' && (
              <div>
                <div className="flex items-center justify-between gap-4 border-b border-[var(--background-modifier-border)] py-3">
                  <div>
                    <div className="text-[13px] font-medium text-[var(--text-normal)]">
                      Default editor mode
                    </div>
                    <div className="text-[12px] text-[var(--text-muted)]">
                      Mode used when opening notes in a new tab.
                    </div>
                  </div>
                  <select
                    aria-label="Default editor mode"
                    value={config.editor.defaultMode}
                    onChange={(e) =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        editor: {
                          ...prev.editor,
                          defaultMode: e.target.value as VaultConfig['editor']['defaultMode'],
                        },
                      }))
                    }
                    className="rounded border border-[var(--background-modifier-border)] bg-[var(--background-modifier-form-field)] px-2.5 py-1.5 text-[12.5px] text-[var(--text-normal)]"
                  >
                    <option value="live">Live Preview</option>
                    <option value="source">Source Mode</option>
                    <option value="reading">Reading View</option>
                  </select>
                </div>

                {handleToggleRow(
                  'Vim keybindings',
                  'Enable modal Vim editing motions inside CodeMirror 6.',
                  config.editor.vimMode,
                  (v) =>
                    onUpdateConfig((prev) => ({
                      ...prev,
                      editor: { ...prev.editor, vimMode: v },
                    }))
                )}

                {handleToggleRow(
                  'Focus / Zen mode',
                  'Hide sidebars, ribbon, and status bar for distraction-free writing.',
                  config.editor.focusMode,
                  (v) =>
                    onUpdateConfig((prev) => ({
                      ...prev,
                      editor: { ...prev.editor, focusMode: v },
                    }))
                )}

                {handleToggleRow(
                  'Outliner mode',
                  'Optimize bullet indentation, block references, and TODO/DOING/DONE task cycling.',
                  config.editor.outlinerMode,
                  (v) =>
                    onUpdateConfig((prev) => ({
                      ...prev,
                      editor: { ...prev.editor, outlinerMode: v },
                    }))
                )}

                {handleToggleRow(
                  'Show line numbers',
                  'Display monospace line numbers in the editor gutter.',
                  config.appearance.showLineNumbers,
                  (v) =>
                    onUpdateConfig((prev) => ({
                      ...prev,
                      appearance: { ...prev.appearance, showLineNumbers: v },
                    }))
                )}
              </div>
            )}

            {section === 'appearance' && (
              <div>
                <div className="flex items-center justify-between gap-4 border-b border-[var(--background-modifier-border)] py-3">
                  <div>
                    <div className="text-[13px] font-medium text-[var(--text-normal)]">
                      Base color scheme
                    </div>
                    <div className="text-[12px] text-[var(--text-muted)]">
                      Switch between Obsidian Dark and Light surfaces.
                    </div>
                  </div>
                  <div className="flex items-center gap-1 rounded border border-[var(--background-modifier-border)] bg-[var(--background-secondary)] p-0.5">
                    {(['dark', 'light'] as ThemeMode[]).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() =>
                          onUpdateConfig((prev) => ({
                            ...prev,
                            appearance: { ...prev.appearance, themeMode: mode },
                          }))
                        }
                        className={`rounded px-3 py-1 text-[12px] capitalize ${
                          config.appearance.themeMode === mode
                            ? 'bg-[var(--interactive-accent)] text-[var(--text-on-accent)]'
                            : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4 border-b border-[var(--background-modifier-border)] py-3">
                  <div>
                    <div className="text-[13px] font-medium text-[var(--text-normal)]">
                      Theme preset
                    </div>
                    <div className="text-[12px] text-[var(--text-muted)]">
                      Apply curated surface palettes instantly.
                    </div>
                  </div>
                  <select
                    aria-label="Theme preset"
                    value={config.appearance.preset}
                    onChange={(e) =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        appearance: { ...prev.appearance, preset: e.target.value as ThemePreset },
                      }))
                    }
                    className="rounded border border-[var(--background-modifier-border)] bg-[var(--background-modifier-form-field)] px-2.5 py-1.5 text-[12.5px] text-[var(--text-normal)]"
                  >
                    <option value="obsidian">Obsidian</option>
                    <option value="minimal">Minimal</option>
                    <option value="nord">Nord</option>
                    <option value="dracula">Dracula</option>
                  </select>
                </div>

                <div className="flex items-center justify-between gap-4 border-b border-[var(--background-modifier-border)] py-3">
                  <div>
                    <div className="text-[13px] font-medium text-[var(--text-normal)]">
                      Accent color
                    </div>
                    <div className="text-[12px] text-[var(--text-muted)]">
                      Updates active highlights, links, and primary controls.
                    </div>
                  </div>
                  <input
                    type="color"
                    aria-label="Accent color"
                    value={config.appearance.accentColor}
                    onChange={(e) =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        appearance: { ...prev.appearance, accentColor: e.target.value },
                      }))
                    }
                    className="h-8 w-12 cursor-pointer rounded border border-[var(--background-modifier-border)] bg-transparent p-0.5"
                  />
                </div>

                <div className="flex items-center justify-between gap-4 border-b border-[var(--background-modifier-border)] py-3">
                  <div>
                    <div className="text-[13px] font-medium text-[var(--text-normal)]">
                      Editor font family
                    </div>
                  </div>
                  <select
                    aria-label="Editor font family"
                    value={config.appearance.editorFont}
                    onChange={(e) =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        appearance: { ...prev.appearance, editorFont: e.target.value as FontChoice },
                      }))
                    }
                    className="rounded border border-[var(--background-modifier-border)] bg-[var(--background-modifier-form-field)] px-2.5 py-1.5 text-[12.5px] text-[var(--text-normal)]"
                  >
                    <option value="sans">Plus Jakarta Sans</option>
                    <option value="serif">Source Serif 4</option>
                    <option value="mono">JetBrains Mono</option>
                  </select>
                </div>

                <div className="flex items-center justify-between gap-4 border-b border-[var(--background-modifier-border)] py-3">
                  <div>
                    <div className="text-[13px] font-medium text-[var(--text-normal)]">
                      Font size
                    </div>
                    <div className="font-mono text-[11.5px] tabular-nums text-[var(--text-muted)]">
                      {config.appearance.editorFontSize}px
                    </div>
                  </div>
                  <input
                    type="range"
                    min={13}
                    max={21}
                    value={config.appearance.editorFontSize}
                    onChange={(e) =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        appearance: { ...prev.appearance, editorFontSize: Number(e.target.value) },
                      }))
                    }
                    className="w-44 accent-[var(--interactive-accent)]"
                  />
                </div>

                <div className="flex items-center justify-between gap-4 border-b border-[var(--background-modifier-border)] py-3">
                  <div>
                    <div className="text-[13px] font-medium text-[var(--text-normal)]">
                      Readable line width
                    </div>
                    <div className="font-mono text-[11.5px] tabular-nums text-[var(--text-muted)]">
                      {config.appearance.lineWidth}px
                    </div>
                  </div>
                  <input
                    type="range"
                    min={560}
                    max={1160}
                    step={20}
                    value={config.appearance.lineWidth}
                    onChange={(e) =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        appearance: { ...prev.appearance, lineWidth: Number(e.target.value) },
                      }))
                    }
                    className="w-44 accent-[var(--interactive-accent)]"
                  />
                </div>

                {handleToggleRow(
                  'Translucent sidebars',
                  'Apply subtle glass blur over sidebar surfaces.',
                  config.appearance.translucency,
                  (v) =>
                    onUpdateConfig((prev) => ({
                      ...prev,
                      appearance: { ...prev.appearance, translucency: v },
                    }))
                )}
              </div>
            )}

            {section === 'snippets' && (
              <div className="space-y-5">
                <div>
                  <h3 className="mb-2 text-[13px] font-semibold text-[var(--text-normal)]">
                    Active CSS Snippets
                  </h3>
                  <div className="space-y-2">
                    {config.snippets.map((sn) => (
                      <div
                        key={sn.id}
                        className="rounded-md border border-[var(--background-modifier-border)] bg-[var(--background-primary-alt)] p-3"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-[13px] font-medium text-[var(--text-normal)]">
                            {sn.name}
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateConfig((prev) => ({
                                  ...prev,
                                  snippets: prev.snippets.map((x) =>
                                    x.id === sn.id ? { ...x, enabled: !x.enabled } : x
                                  ),
                                }))
                              }
                              className={`rounded px-2.5 py-1 text-[11.5px] font-medium ${
                                sn.enabled
                                  ? 'bg-[var(--interactive-accent)] text-[var(--text-on-accent)]'
                                  : 'border border-[var(--background-modifier-border)] text-[var(--text-muted)]'
                              }`}
                            >
                              {sn.enabled ? 'Enabled' : 'Disabled'}
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete snippet ${sn.name}`}
                              onClick={() =>
                                onUpdateConfig((prev) => ({
                                  ...prev,
                                  snippets: prev.snippets.filter((x) => x.id !== sn.id),
                                }))
                              }
                              className="rounded p-1 text-[var(--text-faint)] hover:text-[var(--text-error)]"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                        <pre className="mt-2 overflow-x-auto rounded bg-[var(--code-background)] p-2 font-mono text-[11px] text-[var(--text-muted)]">
                          {sn.css}
                        </pre>
                      </div>
                    ))}
                  </div>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newSnippetName.trim() || !newSnippetCss.trim()) return;
                    onUpdateConfig((prev) => ({
                      ...prev,
                      snippets: [
                        ...prev.snippets,
                        {
                          id: `sn-${Date.now().toString(36)}`,
                          name: newSnippetName.trim(),
                          css: newSnippetCss.trim(),
                          enabled: true,
                        },
                      ],
                    }));
                    setNewSnippetName('');
                    setNewSnippetCss('');
                    onNotify('CSS snippet added and enabled');
                  }}
                  className="space-y-2.5 border-t border-[var(--background-modifier-border)] pt-4"
                >
                  <div className="text-[13px] font-semibold text-[var(--text-normal)]">
                    Add custom CSS snippet
                  </div>
                  <input
                    type="text"
                    value={newSnippetName}
                    onChange={(e) => setNewSnippetName(e.target.value)}
                    placeholder="Snippet name"
                    className="w-full rounded border border-[var(--background-modifier-border)] bg-[var(--background-modifier-form-field)] px-3 py-1.5 text-[12.5px] text-[var(--text-normal)] focus:border-[var(--interactive-accent)] focus:outline-none"
                  />
                  <textarea
                    rows={4}
                    value={newSnippetCss}
                    onChange={(e) => setNewSnippetCss(e.target.value)}
                    placeholder={`.graphite-reading p { line-height: 1.8; }`}
                    className="w-full rounded border border-[var(--background-modifier-border)] bg-[var(--background-modifier-form-field)] px-3 py-2 font-mono text-[12px] text-[var(--text-normal)] focus:border-[var(--interactive-accent)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="flex items-center gap-1.5 rounded bg-[var(--interactive-accent)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-on-accent)] hover:bg-[var(--interactive-accent-hover)]"
                  >
                    <Plus size={13} />
                    Add & enable snippet
                  </button>
                </form>
              </div>
            )}

            {section === 'hotkeys' && (
              <div className="space-y-1">
                <p className="mb-3 text-[12px] text-[var(--text-muted)]">
                  Click a shortcut button and press your desired key combination. Duplicate shortcuts are flagged immediately.
                </p>
                {commands.map((cmd) => {
                  const effective = getEffectiveHotkey(cmd.id, cmd.defaultHotkey, config.hotkeys);
                  const isRecording = recordingCommandId === cmd.id;
                  const conflict = effective
                    ? (conflictMap.get(effective.toLowerCase())?.length ?? 0) > 1
                    : false;

                  return (
                    <div
                      key={cmd.id}
                      className="flex items-center justify-between gap-4 border-b border-[var(--background-modifier-border)] py-2"
                    >
                      <div className="min-w-0">
                        <span className="text-[12.5px] text-[var(--text-normal)]">{cmd.name}</span>
                        <span className="ml-2 text-[11px] text-[var(--text-faint)]">
                          · {cmd.category}
                        </span>
                        {conflict && (
                          <span className="ml-2 text-[11px] text-[var(--text-error)]">
                            Conflict
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setRecordingCommandId(isRecording ? null : cmd.id)}
                        onKeyDown={(e) => {
                          if (!isRecording) return;
                          e.preventDefault();
                          e.stopPropagation();
                          if (e.key === 'Escape') {
                            setRecordingCommandId(null);
                            return;
                          }
                          const combo = formatKeyEvent(e.nativeEvent);
                          if (!combo) return;
                          onUpdateConfig((prev) => {
                            const others = prev.hotkeys.filter((h) => h.commandId !== cmd.id);
                            return { ...prev, hotkeys: [...others, { commandId: cmd.id, keys: combo }] };
                          });
                          setRecordingCommandId(null);
                        }}
                        className={`min-w-[110px] rounded border px-2.5 py-1 font-mono text-[11px] ${
                          isRecording
                            ? 'border-[var(--interactive-accent)] bg-[var(--background-modifier-active-hover)] text-[var(--text-normal)]'
                            : conflict
                              ? 'border-[var(--text-error)] text-[var(--text-error)]'
                              : 'border-[var(--background-modifier-border)] bg-[var(--background-secondary)] text-[var(--text-muted)]'
                        }`}
                      >
                        {isRecording ? 'Press keys…' : effective ? prettyHotkey(effective) : 'Unbound'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {section === 'plugins' && (
              <div className="space-y-3">
                <p className="text-[12px] text-[var(--text-muted)]">
                  Enabled plugins register live commands and helpers through Graphite&apos;s constrained extension API.
                </p>
                {config.plugins.map((pl) => (
                  <div
                    key={pl.id}
                    className="flex items-start justify-between gap-4 rounded-md border border-[var(--background-modifier-border)] bg-[var(--background-primary-alt)] p-3.5"
                  >
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-[var(--text-normal)]">
                        {pl.name}
                        <span className="ml-2 font-mono text-[11px] font-normal text-[var(--text-faint)]">
                          · v{pl.version} · {pl.author}
                        </span>
                      </div>
                      <p className="mt-1 text-[12px] text-[var(--text-muted)]">{pl.description}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateConfig((prev) => ({
                          ...prev,
                          plugins: prev.plugins.map((x) =>
                            x.id === pl.id ? { ...x, enabled: !x.enabled } : x
                          ),
                        }))
                      }
                      className={`shrink-0 rounded px-3 py-1 text-[12px] font-medium ${
                        pl.enabled
                          ? 'bg-[var(--interactive-accent)] text-[var(--text-on-accent)]'
                          : 'border border-[var(--background-modifier-border)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
                      }`}
                    >
                      {pl.enabled ? 'Enabled' : 'Enable'}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {section === 'daily' && (
              <div className="space-y-4">
                <label className="block">
                  <span className="text-[12.5px] font-medium text-[var(--text-normal)]">
                    Daily notes folder
                  </span>
                  <input
                    type="text"
                    value={config.dailyNotes.folder}
                    onChange={(e) =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        dailyNotes: { ...prev.dailyNotes, folder: e.target.value },
                      }))
                    }
                    className="mt-1 w-full rounded border border-[var(--background-modifier-border)] bg-[var(--background-modifier-form-field)] px-3 py-1.5 text-[13px] text-[var(--text-normal)]"
                  />
                </label>
                <label className="block">
                  <span className="text-[12.5px] font-medium text-[var(--text-normal)]">
                    Daily template path
                  </span>
                  <input
                    type="text"
                    value={config.dailyNotes.templatePath}
                    onChange={(e) =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        dailyNotes: { ...prev.dailyNotes, templatePath: e.target.value },
                      }))
                    }
                    className="mt-1 w-full rounded border border-[var(--background-modifier-border)] bg-[var(--background-modifier-form-field)] px-3 py-1.5 font-mono text-[12.5px] text-[var(--text-normal)]"
                  />
                </label>
              </div>
            )}

            {section === 'vault' && (
              <div className="space-y-5">
                <div>
                  <h3 className="mb-2 text-[13px] font-semibold text-[var(--text-normal)]">
                    Your vaults
                  </h3>
                  <div className="space-y-1.5">
                    {vaults.map((v) => (
                      <div
                        key={v.id}
                        className="flex items-center justify-between gap-3 rounded-md border border-[var(--background-modifier-border)] bg-[var(--background-primary-alt)] px-3 py-2"
                      >
                        <span className="text-[13px] font-medium text-[var(--text-normal)]">
                          {v.name}
                          {v.id === activeVaultId && (
                            <span className="ml-2 text-[11px] font-normal text-[var(--text-accent)]">
                              · Active
                            </span>
                          )}
                        </span>
                        <div className="flex items-center gap-2">
                          {v.id !== activeVaultId && (
                            <button
                              type="button"
                              onClick={() => onSwitchVault(v.id)}
                              className="rounded border border-[var(--background-modifier-border)] px-2.5 py-1 text-[11.5px] text-[var(--text-normal)] hover:bg-[var(--background-modifier-hover)]"
                            >
                              Open
                            </button>
                          )}
                          {vaults.length > 1 && (
                            <button
                              type="button"
                              aria-label={`Delete vault ${v.name}`}
                              onClick={() => onDeleteVault(v.id)}
                              className="rounded p-1 text-[var(--text-faint)] hover:text-[var(--text-error)]"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newVaultName.trim()) return;
                    onCreateVault(newVaultName.trim(), false);
                    setNewVaultName('');
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={newVaultName}
                    onChange={(e) => setNewVaultName(e.target.value)}
                    placeholder="New empty vault name"
                    className="flex-1 rounded border border-[var(--background-modifier-border)] bg-[var(--background-modifier-form-field)] px-3 py-1.5 text-[12.5px] text-[var(--text-normal)]"
                  />
                  <button
                    type="submit"
                    className="flex items-center gap-1.5 rounded bg-[var(--interactive-accent)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-on-accent)] hover:bg-[var(--interactive-accent-hover)] whitespace-nowrap"
                  >
                    <FolderPlus size={13} />
                    Create vault
                  </button>
                </form>

                <div className="flex flex-wrap items-center gap-2.5 border-t border-[var(--background-modifier-border)] pt-4">
                  <button
                    type="button"
                    onClick={onExportVaultZip}
                    className="flex items-center gap-1.5 rounded border border-[var(--background-modifier-border)] bg-[var(--background-secondary)] px-3.5 py-2 text-[12.5px] font-medium text-[var(--text-normal)] hover:bg-[var(--background-modifier-hover)]"
                  >
                    <Download size={14} />
                    Export vault (.zip)
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center gap-1.5 rounded border border-[var(--background-modifier-border)] bg-[var(--background-secondary)] px-3.5 py-2 text-[12.5px] font-medium text-[var(--text-normal)] hover:bg-[var(--background-modifier-hover)]"
                  >
                    <Upload size={14} />
                    Import .md / .canvas / .zip
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept=".md,.canvas,.zip,image/*"
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files?.length) {
                        onImportFiles(e.target.files);
                        e.target.value = '';
                      }
                    }}
                  />
                </div>
              </div>
            )}

            {section === 'scaffold' && (
              <div className="flex h-full flex-col gap-3">
                <div className="flex items-center justify-between gap-4">
                  <p className="min-w-0 flex-1 text-[12.5px] text-[var(--text-muted)]">
                    Clean-room Rust + Tauri v2 workspace scaffold ready for local native compilation.
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      exportScaffoldZip(RUST_SCAFFOLD_FILES).then(() =>
                        onNotify('Downloaded Rust + Tauri v2 scaffold zip')
                      )
                    }
                    className="flex shrink-0 items-center gap-1.5 rounded bg-[var(--interactive-accent)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-on-accent)] hover:bg-[var(--interactive-accent-hover)] whitespace-nowrap"
                  >
                    <Download size={13} />
                    Download scaffold (.zip)
                  </button>
                </div>

                <div className="grid min-h-[340px] flex-1 grid-cols-[240px_1fr] overflow-hidden rounded-md border border-[var(--background-modifier-border)]">
                  <div className="overflow-y-auto border-r border-[var(--background-modifier-border)] bg-[var(--background-secondary)] p-1.5">
                    {RUST_SCAFFOLD_FILES.map((f) => (
                      <button
                        key={f.path}
                        type="button"
                        onClick={() => setSelectedScaffoldPath(f.path)}
                        className={`block w-full truncate rounded px-2 py-1.5 text-left font-mono text-[11px] ${
                          selectedScaffoldPath === f.path
                            ? 'bg-[var(--background-modifier-active-hover)] text-[var(--text-normal)]'
                            : 'text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)]'
                        }`}
                      >
                        {f.path}
                      </button>
                    ))}
                  </div>
                  <pre className="overflow-auto bg-[var(--code-background)] p-4 font-mono text-[11.5px] leading-relaxed text-[var(--text-normal)]">
                    <code>{activeScaffold.content}</code>
                  </pre>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
