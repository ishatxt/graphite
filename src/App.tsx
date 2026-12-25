import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Calendar,
  Command,
  FilePlus2,
  Files,
  GitFork,
  LayoutGrid,
  Maximize2,
  Minimize2,
  PanelLeft,
  PanelRight,
  Search,
  Settings,
} from 'lucide-react';
import { getVaultAdapter } from './core/vaultAdapter';
import { buildVaultIndex, rewriteLinksOnRename } from './core/indexer';
import {
  closeTabInLeaf,
  createLeaf,
  createTab,
  findLeaf,
  getAllLeaves,
  openPathInLeaf,
  removeTabsForDeletedPath,
  splitPane,
  updateLeaf,
  updateSplitRatio,
  updateTabsForPathRename,
} from './core/layout';
import { createDefaultConfig } from './core/starterVault';
import { exportSingleFile, exportVaultZip, importFilesIntoVault } from './core/exportImport';
import { eventMatchesHotkey, getEffectiveHotkey } from './core/hotkeys';
import { getFolderFromPath, getTitleFromPath } from './core/parser';
import type {
  AttachmentRecord,
  BacklinkOccurrence,
  CommandDefinition,
  ContextMenuItem,
  EditorMode,
  HoverPreviewState,
  PaneNode,
  RightSidebarTab,
  SidebarTab,
  VaultConfig,
  VaultFile,
  VaultMeta,
} from './types/graphite';
import { FileExplorer } from './components/FileExplorer';
import { SearchPanel } from './components/SearchPanel';
import { BookmarksPanel } from './components/BookmarksPanel';
import { RightSidebar } from './components/RightSidebar';
import { WorkspacePanes } from './components/WorkspacePanes';
import { QuickSwitcher, CommandPalette } from './components/QuickModals';
import { SettingsModal } from './components/SettingsModal';
import { ContextMenu } from './components/ContextMenu';
import { HoverPreview } from './components/HoverPreview';

const FONT_MAP = {
  sans: '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif',
  serif: '"Source Serif 4", Georgia, serif',
  mono: '"JetBrains Mono", ui-monospace, monospace',
};

export default function App() {
  const adapterRef = useRef(getVaultAdapter());
  const adapter = adapterRef.current;

  const [ready, setReady] = useState(false);
  const [vaults, setVaults] = useState<VaultMeta[]>([]);
  const [activeVaultId, setActiveVaultId] = useState('');
  const [files, setFiles] = useState<VaultFile[]>([]);
  const [attachments, setAttachments] = useState<AttachmentRecord[]>([]);
  const [config, setConfig] = useState<VaultConfig>(createDefaultConfig);

  const [paneTree, setPaneTree] = useState<PaneNode>(() => createLeaf([createTab('Welcome.md')]));
  const [activeLeafId, setActiveLeafId] = useState('');

  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [leftTab, setLeftTab] = useState<SidebarTab>('files');
  const [rightTab, setRightTab] = useState<RightSidebarTab>('backlinks');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchTagFilter, setSearchTagFilter] = useState('');

  const [quickSwitcherOpen, setQuickSwitcherOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<'editor' | 'appearance' | 'snippets' | 'hotkeys' | 'plugins' | 'daily' | 'vault' | 'scaffold'>('editor');

  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; items: ContextMenuItem[] } | null>(null);
  const [hoverPreview, setHoverPreview] = useState<HoverPreviewState | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const saveTimers = useRef<Map<string, number>>(new Map());
  const pluginCommandsRef = useRef<CommandDefinition[]>([]);
  const configSaveTimer = useRef<number | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 2400);
  }, []);

  const loadVaultState = useCallback(async () => {
    const [vList, fList, aList, cfg] = await Promise.all([
      adapter.listVaults(),
      adapter.listFiles(),
      adapter.listAttachments(),
      adapter.readConfig(),
    ]);
    setVaults(vList);
    setActiveVaultId(adapter.getActiveVaultId?.() ?? vList[0]?.id ?? '');
    setFiles(fList);
    setAttachments(aList);
    setConfig(cfg);

    const firstNote =
      fList.find((f) => f.path === 'Welcome.md')?.path ??
      fList[0]?.path ??
      null;
    const initialTabs = firstNote ? [createTab(firstNote, { mode: cfg.editor.defaultMode })] : [];
    const rootLeaf = createLeaf(initialTabs);
    setPaneTree(rootLeaf);
    setActiveLeafId(rootLeaf.id);
    setReady(true);
  }, [adapter]);

  useEffect(() => {
    loadVaultState();
  }, [loadVaultState]);

  // Apply live Theme, Preset, Accent, Font, Line Width & Translucency tokens
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark', 'theme-dark', 'theme-light', 'preset-obsidian', 'preset-minimal', 'preset-nord', 'preset-dracula', 'graphite-translucent');
    const isDark =
      config.appearance.preset === 'nord' ||
      config.appearance.preset === 'dracula' ||
      config.appearance.themeMode === 'dark';
    root.classList.add(isDark ? 'dark' : 'theme-light');
    if (isDark) root.classList.add('theme-dark');
    root.classList.add(`preset-${config.appearance.preset}`);
    if (config.appearance.translucency) root.classList.add('graphite-translucent');

    root.style.setProperty('--interactive-accent', config.appearance.accentColor);
    root.style.setProperty('--font-text', FONT_MAP[config.appearance.editorFont]);
    root.style.setProperty('--editor-font-size', `${config.appearance.editorFontSize}px`);
    root.style.setProperty('--file-line-width', `${config.appearance.lineWidth}px`);
  }, [config.appearance]);

  // Inject enabled CSS snippets dynamically
  useEffect(() => {
    const styleId = 'graphite-user-snippets';
    let el = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement('style');
      el.id = styleId;
      document.head.appendChild(el);
    }
    el.textContent = config.snippets
      .filter((s) => s.enabled)
      .map((s) => `/* ${s.name} */\n${s.css}`)
      .join('\n\n');
  }, [config.snippets]);

  const index = useMemo(() => buildVaultIndex(files), [files]);
  const existingPaths = useMemo(() => new Set(files.map((f) => f.path)), [files]);

  const activeLeaf = useMemo(
    () => findLeaf(paneTree, activeLeafId) ?? getAllLeaves(paneTree)[0],
    [paneTree, activeLeafId]
  );
  const activeTab = useMemo(
    () => activeLeaf?.tabs.find((t) => t.id === activeLeaf.activeTabId) ?? null,
    [activeLeaf]
  );
  const activeNotePath = activeTab && activeTab.type !== 'graph' ? activeTab.path : null;
  const activeParsedNote = activeNotePath ? index.notesByPath.get(activeNotePath) : undefined;
  const activeBacklinkCount = activeNotePath ? index.incomingByPath.get(activeNotePath)?.length ?? 0 : 0;
  const activeVaultName = vaults.find((v) => v.id === activeVaultId)?.name ?? 'Personal Vault';

  const updateConfig = useCallback(
    (updater: (prev: VaultConfig) => VaultConfig) => {
      setConfig((prev) => {
        const next = updater(prev);
        if (configSaveTimer.current) window.clearTimeout(configSaveTimer.current);
        configSaveTimer.current = window.setTimeout(() => {
          adapter.writeConfig(next).catch(() => {});
        }, 120);
        return next;
      });
    },
    [adapter]
  );

  const handleFileContentChange = useCallback(
    (path: string, content: string) => {
      const now = Date.now();
      setFiles((prev) => prev.map((f) => (f.path === path ? { ...f, content, mtime: now } : f)));
      const prevTimer = saveTimers.current.get(path);
      if (prevTimer) window.clearTimeout(prevTimer);
      const t = window.setTimeout(() => {
        adapter.writeFile(path, content).catch(() => {});
        saveTimers.current.delete(path);
      }, 180);
      saveTimers.current.set(path, t);
    },
    [adapter]
  );

  const openPath = useCallback(
    (leafId: string, path: string, options?: { newTab?: boolean; scrollLine?: number }) => {
      const existing = files.find((f) => f.path === path);
      if (!existing && path !== '__graph__') {
        const title = getTitleFromPath(path);
        const stubContent = `# ${title}\n\n`;
        adapter.writeFile(path, stubContent).then((created) => {
          setFiles((prev) => (prev.some((x) => x.path === created.path) ? prev : [...prev, created]));
        });
      }
      setPaneTree((prev) => {
        const res = openPathInLeaf(prev, leafId, path, {
          newTab: options?.newTab,
          defaultMode: config.editor.defaultMode,
          scrollLine: options?.scrollLine,
        });
        return res.root;
      });
      setActiveLeafId(leafId);
    },
    [files, adapter, config.editor.defaultMode]
  );

  const createNote = useCallback(
    async (folder = '', customTitle?: string) => {
      const base = customTitle?.trim() || 'Untitled';
      const cleanFolder = folder.replace(/^\/+|\/+$/g, '');
      let candidate = cleanFolder ? `${cleanFolder}/${base}.md` : `${base}.md`;
      let n = 1;
      while (files.some((f) => f.path.toLowerCase() === candidate.toLowerCase())) {
        candidate = cleanFolder ? `${cleanFolder}/${base} ${n}.md` : `${base} ${n}.md`;
        n++;
      }
      const created = await adapter.writeFile(
        candidate,
        `# ${getTitleFromPath(candidate)}\n\n`
      );
      setFiles((prev) => [...prev, created]);
      openPath(activeLeaf.id, created.path, { newTab: true });
    },
    [files, adapter, openPath, activeLeaf]
  );

  const createCanvas = useCallback(
    async (folder = '') => {
      const cleanFolder = folder.replace(/^\/+|\/+$/g, '');
      let candidate = cleanFolder ? `${cleanFolder}/Untitled Canvas.canvas` : 'Untitled Canvas.canvas';
      let n = 1;
      while (files.some((f) => f.path.toLowerCase() === candidate.toLowerCase())) {
        candidate = cleanFolder ? `${cleanFolder}/Untitled Canvas ${n}.canvas` : `Untitled Canvas ${n}.canvas`;
        n++;
      }
      const starter = JSON.stringify(
        {
          nodes: [
            {
              id: `card-${Date.now().toString(36)}`,
              type: 'text',
              x: -120,
              y: -70,
              width: 240,
              height: 140,
              text: '### New Board\n\nDouble-click to edit or click **Add note** to place vault notes.',
              color: '6',
            },
          ],
          edges: [],
        },
        null,
        2
      );
      const created = await adapter.writeFile(candidate, starter);
      setFiles((prev) => [...prev, created]);
      openPath(activeLeaf.id, created.path, { newTab: true });
    },
    [files, adapter, openPath, activeLeaf]
  );

  const createFolder = useCallback(
    (parent = '') => {
      const name = `New Folder${config.emptyFolders.length > 0 ? ` ${config.emptyFolders.length + 1}` : ''}`;
      const path = parent ? `${parent}/${name}` : name;
      updateConfig((prev) => ({
        ...prev,
        emptyFolders: prev.emptyFolders.includes(path) ? prev.emptyFolders : [...prev.emptyFolders, path],
      }));
      notify(`Created folder ${path}`);
    },
    [config.emptyFolders.length, updateConfig, notify]
  );

  const handleRenameFile = useCallback(
    async (oldPath: string, newPath: string) => {
      if (oldPath === newPath) return;
      if (files.some((f) => f.path.toLowerCase() === newPath.toLowerCase())) {
        notify('A file with that name already exists');
        return;
      }
      await adapter.renameFile(oldPath, newPath);

      // Rewrite incoming wikilinks & embeds across all notes
      const updatedFiles: VaultFile[] = [];
      for (const f of files) {
        if (f.path === oldPath) {
          updatedFiles.push({ ...f, path: newPath, mtime: Date.now() });
        } else if (f.path.endsWith('.md')) {
          const rewritten = rewriteLinksOnRename(f.content, oldPath, newPath);
          if (rewritten !== f.content) {
            await adapter.writeFile(f.path, rewritten);
            updatedFiles.push({ ...f, content: rewritten, mtime: Date.now() });
          } else {
            updatedFiles.push(f);
          }
        } else {
          updatedFiles.push(f);
        }
      }
      setFiles(updatedFiles);
      setPaneTree((prev) => updateTabsForPathRename(prev, oldPath, newPath));
      updateConfig((prev) => ({
        ...prev,
        bookmarks: prev.bookmarks.map((b) => (b === oldPath ? newPath : b)),
      }));
      notify(`Renamed to ${getTitleFromPath(newPath)} and updated links`);
    },
    [files, adapter, updateConfig, notify]
  );

  const handleMoveFile = useCallback(
    (oldPath: string, targetFolder: string) => {
      const filename = oldPath.split('/').pop() ?? oldPath;
      const newPath = targetFolder ? `${targetFolder}/${filename}` : filename;
      if (newPath !== oldPath) {
        handleRenameFile(oldPath, newPath);
      }
    },
    [handleRenameFile]
  );

  const handleDeleteFile = useCallback(
    async (path: string) => {
      await adapter.deleteFile(path);
      setFiles((prev) => prev.filter((f) => f.path !== path));
      setPaneTree((prev) => removeTabsForDeletedPath(prev, path));
      updateConfig((prev) => ({
        ...prev,
        bookmarks: prev.bookmarks.filter((b) => b !== path),
      }));
      notify(`Deleted ${getTitleFromPath(path)}`);
    },
    [adapter, updateConfig, notify]
  );

  const openDailyNote = useCallback(async () => {
    const today = new Date().toISOString().slice(0, 10);
    const folder = config.dailyNotes.folder.trim().replace(/^\/+|\/+$/g, '');
    const path = folder ? `${folder}/${today}.md` : `${today}.md`;
    const exists = files.find((f) => f.path === path);
    if (!exists) {
      const template = files.find((f) => f.path === config.dailyNotes.templatePath);
      const content = template
        ? template.content.replaceAll('{{date}}', today)
        : `---\ntags:\n  - daily\ndate: ${today}\n---\n# ${today}\n\n## Focus\n\n- [ ] \n`;
      const created = await adapter.writeFile(path, content);
      setFiles((prev) => [...prev, created]);
    }
    openPath(activeLeaf.id, path);
  }, [config.dailyNotes, files, adapter, openPath, activeLeaf]);

  const handleLinkMention = useCallback(
    (occ: BacklinkOccurrence) => {
      if (!activeNotePath) return;
      const source = files.find((f) => f.path === occ.sourcePath);
      if (!source) return;
      const targetTitle = getTitleFromPath(activeNotePath);
      const replacement =
        occ.targetText.toLowerCase() === targetTitle.toLowerCase()
          ? `[[${occ.targetText}]]`
          : `[[${targetTitle}|${occ.targetText}]]`;
      const next =
        source.content.slice(0, occ.from) + replacement + source.content.slice(occ.to);
      handleFileContentChange(source.path, next);
      notify(`Linked mention in ${source.path}`);
    },
    [activeNotePath, files, handleFileContentChange, notify]
  );

  // Constrained Plugin Host API
  useEffect(() => {
    const registered: CommandDefinition[] = [];
    const api = {
      registerCommand: (cmd: CommandDefinition) => registered.push(cmd),
      notifyReadingTime: () => {
        const words = activeParsedNote?.wordCount ?? 0;
        const mins = Math.max(1, Math.ceil(words / 220));
        notify(`Estimated reading time: ${mins} min (${words} words)`);
      },
      insertSnippet: (snippet: string) => {
        if (!activeNotePath) return;
        const f = files.find((x) => x.path === activeNotePath);
        if (!f) return;
        handleFileContentChange(f.path, `${f.content.trimEnd()}\n\n${snippet}\n`);
        notify('Inserted snippet');
      },
    };
    for (const pl of config.plugins) {
      if (!pl.enabled) continue;
      try {
        const fn = new Function('api', pl.code);
        fn(api);
      } catch {
        // Ignore invalid plugin script safely
      }
    }
    pluginCommandsRef.current = registered;
  }, [config.plugins, activeParsedNote, activeNotePath, files, handleFileContentChange, notify]);

  const commands: CommandDefinition[] = useMemo(
    () => [
      {
        id: 'quick-switcher',
        name: 'Open Quick Switcher',
        category: 'Navigation',
        defaultHotkey: 'Mod+O',
        action: () => setQuickSwitcherOpen(true),
      },
      {
        id: 'command-palette',
        name: 'Open Command Palette',
        category: 'Workspace',
        defaultHotkey: 'Mod+P',
        action: () => setCommandPaletteOpen(true),
      },
      {
        id: 'new-note',
        name: 'Create new note',
        category: 'File',
        defaultHotkey: 'Mod+N',
        action: () => createNote(''),
      },
      {
        id: 'new-canvas',
        name: 'Create new canvas board',
        category: 'File',
        action: () => createCanvas(''),
      },
      {
        id: 'open-daily',
        name: 'Open today’s daily note',
        category: 'Daily Notes',
        defaultHotkey: 'Mod+Alt+D',
        action: () => openDailyNote(),
      },
      {
        id: 'open-graph',
        name: 'Open Graph View',
        category: 'Navigation',
        defaultHotkey: 'Mod+G',
        action: () => openPath(activeLeaf.id, '__graph__', { newTab: true }),
      },
      {
        id: 'global-search',
        name: 'Search all notes',
        category: 'Search',
        defaultHotkey: 'Mod+Shift+F',
        action: () => {
          setLeftOpen(true);
          setLeftTab('search');
        },
      },
      {
        id: 'toggle-focus',
        name: 'Toggle Focus / Zen mode',
        category: 'View',
        defaultHotkey: 'Mod+Shift+Z',
        action: () =>
          updateConfig((prev) => ({
            ...prev,
            editor: { ...prev.editor, focusMode: !prev.editor.focusMode },
          })),
      },
      {
        id: 'toggle-vim',
        name: 'Toggle Vim keybindings',
        category: 'Editor',
        action: () =>
          updateConfig((prev) => {
            const next = !prev.editor.vimMode;
            notify(next ? 'Vim keybindings enabled' : 'Vim keybindings disabled');
            return { ...prev, editor: { ...prev.editor, vimMode: next } };
          }),
      },
      {
        id: 'toggle-outliner',
        name: 'Toggle Outliner mode',
        category: 'Editor',
        action: () =>
          updateConfig((prev) => {
            const next = !prev.editor.outlinerMode;
            notify(next ? 'Outliner mode enabled' : 'Outliner mode disabled');
            return { ...prev, editor: { ...prev.editor, outlinerMode: next } };
          }),
      },
      {
        id: 'open-settings',
        name: 'Open Settings',
        category: 'Workspace',
        defaultHotkey: 'Mod+,',
        action: () => setSettingsOpen(true),
      },
      {
        id: 'export-vault',
        name: 'Export vault as .zip',
        category: 'Vault',
        action: () =>
          exportVaultZip(activeVaultName, files, attachments, config).then(() =>
            notify('Exported vault archive')
          ),
      },
      ...pluginCommandsRef.current,
    ],
    [
      createNote,
      createCanvas,
      openDailyNote,
      openPath,
      activeLeaf,
      updateConfig,
      notify,
      activeVaultName,
      files,
      attachments,
      config,
    ]
  );

  // Global Hotkey Listener
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      for (const cmd of commands) {
        const hk = getEffectiveHotkey(cmd.id, cmd.defaultHotkey, config.hotkeys);
        if (hk && eventMatchesHotkey(e, hk)) {
          e.preventDefault();
          cmd.action();
          return;
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commands, config.hotkeys]);

  const handleFilterTag = (tag: string) => {
    setLeftOpen(true);
    setLeftTab('search');
    setSearchTagFilter(tag);
  };

  if (!ready) {
    return (
      <div className="flex h-full items-center justify-center bg-[var(--background-primary)] text-[13px] text-[var(--text-muted)]">
        Loading Graphite vault…
      </div>
    );
  }

  const focusMode = config.editor.focusMode;

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[var(--background-primary)] text-[var(--text-normal)]">
      {/* Main Horizontal Workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Ribbon */}
        {!focusMode && config.appearance.showRibbon && (
          <nav
            aria-label="Workspace actions"
            className="graphite-ribbon flex w-11 shrink-0 flex-col items-center justify-between border-r border-[var(--background-modifier-border)] bg-[var(--ribbon-background)] py-2"
          >
            <div className="flex flex-col items-center gap-1">
              <button
                type="button"
                title="File explorer"
                aria-label="File explorer"
                onClick={() => {
                  if (leftOpen && leftTab === 'files') setLeftOpen(false);
                  else {
                    setLeftOpen(true);
                    setLeftTab('files');
                  }
                }}
                className={`rounded p-2 transition-colors ${
                  leftOpen && leftTab === 'files'
                    ? 'bg-[var(--background-modifier-active-hover)] text-[var(--text-accent)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)] hover:text-[var(--text-normal)]'
                }`}
              >
                <Files size={16} />
              </button>
              <button
                type="button"
                title="Global search (Ctrl+Shift+F)"
                aria-label="Global search"
                onClick={() => {
                  if (leftOpen && leftTab === 'search') setLeftOpen(false);
                  else {
                    setLeftOpen(true);
                    setLeftTab('search');
                  }
                }}
                className={`rounded p-2 transition-colors ${
                  leftOpen && leftTab === 'search'
                    ? 'bg-[var(--background-modifier-active-hover)] text-[var(--text-accent)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)] hover:text-[var(--text-normal)]'
                }`}
              >
                <Search size={16} />
              </button>
              <button
                type="button"
                title="Bookmarks"
                aria-label="Bookmarks"
                onClick={() => {
                  if (leftOpen && leftTab === 'bookmarks') setLeftOpen(false);
                  else {
                    setLeftOpen(true);
                    setLeftTab('bookmarks');
                  }
                }}
                className={`rounded p-2 transition-colors ${
                  leftOpen && leftTab === 'bookmarks'
                    ? 'bg-[var(--background-modifier-active-hover)] text-[var(--text-accent)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)] hover:text-[var(--text-normal)]'
                }`}
              >
                <Bookmark size={16} />
              </button>
              <div className="my-1.5 h-px w-5 bg-[var(--background-modifier-border)]" />
              <button
                type="button"
                title="Open graph view (Ctrl+G)"
                aria-label="Open graph view"
                onClick={() => openPath(activeLeaf.id, '__graph__', { newTab: true })}
                className="rounded p-2 text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)] hover:text-[var(--text-normal)]"
              >
                <GitFork size={16} />
              </button>
              <button
                type="button"
                title="New canvas board"
                aria-label="New canvas board"
                onClick={() => createCanvas('')}
                className="rounded p-2 text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)] hover:text-[var(--text-normal)]"
              >
                <LayoutGrid size={16} />
              </button>
              <button
                type="button"
                title="Open today's daily note"
                aria-label="Open today's daily note"
                onClick={() => openDailyNote()}
                className="rounded p-2 text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)] hover:text-[var(--text-normal)]"
              >
                <Calendar size={16} />
              </button>
              <button
                type="button"
                title="Command palette (Ctrl+P)"
                aria-label="Command palette"
                onClick={() => setCommandPaletteOpen(true)}
                className="rounded p-2 text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)] hover:text-[var(--text-normal)]"
              >
                <Command size={16} />
              </button>
            </div>

            <div className="flex flex-col items-center gap-1">
              <button
                type="button"
                title="Focus / Zen mode (Ctrl+Shift+Z)"
                aria-label="Toggle focus mode"
                onClick={() =>
                  updateConfig((prev) => ({
                    ...prev,
                    editor: { ...prev.editor, focusMode: !prev.editor.focusMode },
                  }))
                }
                className="rounded p-2 text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)] hover:text-[var(--text-normal)]"
              >
                <Maximize2 size={15} />
              </button>
              <button
                type="button"
                title="Settings (Ctrl+,)"
                aria-label="Settings"
                onClick={() => {
                  setSettingsSection('editor');
                  setSettingsOpen(true);
                }}
                className="rounded p-2 text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)] hover:text-[var(--text-normal)]"
              >
                <Settings size={16} />
              </button>
            </div>
          </nav>
        )}

        {/* Left Sidebar */}
        {!focusMode && leftOpen && (
          <aside
            aria-label="Vault sidebar"
            className="graphite-sidebar flex w-[252px] shrink-0 flex-col border-r border-[var(--background-modifier-border)] bg-[var(--background-secondary)]"
          >
            <div className="flex h-9 shrink-0 items-center justify-between border-b border-[var(--background-modifier-border)] px-3">
              <span className="truncate text-[12.5px] font-semibold tracking-tight text-[var(--text-normal)]">
                Graphite
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  title="New note (Ctrl+N)"
                  aria-label="Quick new note"
                  onClick={() => createNote('')}
                  className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)] hover:text-[var(--text-normal)]"
                >
                  <FilePlus2 size={13.5} />
                </button>
                <button
                  type="button"
                  title="Collapse left sidebar"
                  aria-label="Collapse left sidebar"
                  onClick={() => setLeftOpen(false)}
                  className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)] hover:text-[var(--text-normal)]"
                >
                  <PanelLeft size={13.5} />
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-hidden">
              {leftTab === 'files' ? (
                <FileExplorer
                  files={files}
                  attachments={attachments}
                  emptyFolders={config.emptyFolders}
                  activePath={activeNotePath}
                  sortOrder={config.sortOrder}
                  onChangeSort={(order) =>
                    updateConfig((prev) => ({ ...prev, sortOrder: order }))
                  }
                  onOpenFile={(p, newTab) => openPath(activeLeaf.id, p, { newTab })}
                  onCreateNote={createNote}
                  onCreateCanvas={createCanvas}
                  onCreateFolder={createFolder}
                  onRenameFile={handleRenameFile}
                  onMoveFile={handleMoveFile}
                  onDeleteFile={handleDeleteFile}
                  onToggleBookmark={(p) =>
                    updateConfig((prev) => ({
                      ...prev,
                      bookmarks: prev.bookmarks.includes(p)
                        ? prev.bookmarks.filter((b) => b !== p)
                        : [...prev.bookmarks, p],
                    }))
                  }
                  bookmarks={config.bookmarks}
                  onContextMenu={(e, items) => setContextMenu({ x: e.clientX, y: e.clientY, items })}
                  onExportFile={exportSingleFile}
                />
              ) : leftTab === 'search' ? (
                <SearchPanel
                  files={files}
                  query={searchQuery}
                  onChangeQuery={setSearchQuery}
                  tagFilter={searchTagFilter}
                  onChangeTagFilter={setSearchTagFilter}
                  onOpenMatch={(p, line) => openPath(activeLeaf.id, p, { scrollLine: line })}
                />
              ) : (
                <BookmarksPanel
                  bookmarks={config.bookmarks}
                  existingPaths={existingPaths}
                  activePath={activeNotePath}
                  onOpen={(p) => openPath(activeLeaf.id, p)}
                  onRemove={(p) =>
                    updateConfig((prev) => ({
                      ...prev,
                      bookmarks: prev.bookmarks.filter((b) => b !== p),
                    }))
                  }
                />
              )}
            </div>
          </aside>
        )}

        {/* Center Recursive Split Panes */}
        <main className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
          {focusMode && (
            <button
              type="button"
              onClick={() =>
                updateConfig((prev) => ({
                  ...prev,
                  editor: { ...prev.editor, focusMode: false },
                }))
              }
              className="absolute right-4 top-2 z-30 flex items-center gap-1 rounded border border-[var(--background-modifier-border)] bg-[var(--background-secondary)] px-2.5 py-1 text-[11.5px] text-[var(--text-muted)] opacity-80 hover:opacity-100"
            >
              <Minimize2 size={12} />
              <span>Exit Zen</span>
            </button>
          )}
          <WorkspacePanes
            node={paneTree}
            activeLeafId={activeLeaf?.id ?? ''}
            files={files}
            index={index}
            config={config}
            adapter={adapter}
            onFocusLeaf={setActiveLeafId}
            onSelectTab={(leafId, tabId) => {
              setActiveLeafId(leafId);
              setPaneTree((prev) =>
                updateLeaf(prev, leafId, (l) => ({ ...l, activeTabId: tabId }))
              );
            }}
            onCloseTab={(leafId, tabId) =>
              setPaneTree((prev) => closeTabInLeaf(prev, leafId, tabId))
            }
            onPinTab={(leafId, tabId) =>
              setPaneTree((prev) =>
                updateLeaf(prev, leafId, (l) => ({
                  ...l,
                  tabs: l.tabs.map((t) => (t.id === tabId ? { ...t, pinned: !t.pinned } : t)),
                }))
              )
            }
            onCloseOtherTabs={(leafId, keepTabId) =>
              setPaneTree((prev) =>
                updateLeaf(prev, leafId, (l) => ({
                  ...l,
                  tabs: l.tabs.filter((t) => t.id === keepTabId || t.pinned),
                  activeTabId: keepTabId,
                }))
              )
            }
            onSetTabMode={(leafId, tabId, mode: EditorMode) =>
              setPaneTree((prev) =>
                updateLeaf(prev, leafId, (l) => ({
                  ...l,
                  tabs: l.tabs.map((t) => (t.id === tabId ? { ...t, mode } : t)),
                }))
              )
            }
            onSplitLeaf={(leafId, direction) => {
              const targetPath = activeNotePath ?? files[0]?.path;
              const tab = targetPath ? createTab(targetPath, { mode: config.editor.defaultMode }) : undefined;
              setPaneTree((prev) => {
                const res = splitPane(prev, leafId, direction, tab);
                setActiveLeafId(res.newLeafId);
                return res.root;
              });
            }}
            onNavigateHistory={(leafId, tabId, delta) => {
              setPaneTree((prev) =>
                updateLeaf(prev, leafId, (l) => ({
                  ...l,
                  tabs: l.tabs.map((t) => {
                    if (t.id !== tabId) return t;
                    const nextIdx = Math.max(0, Math.min(t.history.length - 1, t.historyIndex + delta));
                    const target = t.history[nextIdx];
                    return {
                      ...t,
                      historyIndex: nextIdx,
                      path: target,
                      title: target === '__graph__' ? 'Graph view' : getTitleFromPath(target),
                      type: target === '__graph__' ? 'graph' : target.endsWith('.canvas') ? 'canvas' : 'note',
                    };
                  }),
                }))
              );
            }}
            onUpdateSplitRatio={(splitId, ratio) =>
              setPaneTree((prev) => updateSplitRatio(prev, splitId, ratio))
            }
            onNewTab={() => createNote('')}
            onChangeFileContent={handleFileContentChange}
            onOpenNote={(leafId, p, newTab) => openPath(leafId, p, { newTab })}
            onChangeGraphSettings={(next) =>
              updateConfig((prev) => ({ ...prev, graph: next }))
            }
            onFilterTag={handleFilterTag}
            onHoverLink={setHoverPreview}
            onContextMenu={(e, items) => setContextMenu({ x: e.clientX, y: e.clientY, items })}
            onNotify={notify}
          />
        </main>

        {/* Right Inspector Sidebar */}
        {!focusMode && rightOpen && (
          <div className="w-[264px] shrink-0 overflow-hidden">
            <RightSidebar
              activeTab={rightTab}
              onSelectTab={setRightTab}
              activePath={activeNotePath}
              files={files}
              index={index}
              graphSettings={config.graph}
              onChangeGraphSettings={(next) =>
                updateConfig((prev) => ({ ...prev, graph: next }))
              }
              onOpenNote={(p, line) => openPath(activeLeaf.id, p, { scrollLine: line })}
              onLinkMention={handleLinkMention}
              onFilterTag={handleFilterTag}
            />
          </div>
        )}
      </div>

      {/* Bottom Status Bar (24px) — Real Live Metrics Only */}
      {!focusMode && (
        <footer className="flex h-6 shrink-0 items-center justify-between border-t border-[var(--background-modifier-border)] bg-[var(--status-bar-background)] px-3 text-[11px] text-[var(--text-muted)]">
          <div className="flex items-center gap-3 whitespace-nowrap">
            {!leftOpen && (
              <button
                type="button"
                aria-label="Open left sidebar"
                onClick={() => setLeftOpen(true)}
                className="flex items-center gap-1 hover:text-[var(--text-normal)]"
              >
                <PanelLeft size={12} />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSettingsSection('vault');
                setSettingsOpen(true);
              }}
              className="hover:text-[var(--text-normal)]"
            >
              {activeVaultName}
            </button>
            {config.editor.vimMode && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[var(--text-accent)]">VIM</span>
              </>
            )}
            {config.editor.outlinerMode && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[var(--text-accent)]">Outliner</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-3 font-mono tabular-nums whitespace-nowrap">
            {activeNotePath && (
              <>
                <span>{activeBacklinkCount} backlinks</span>
                <span aria-hidden="true">·</span>
                <span>{activeParsedNote?.wordCount ?? 0} words</span>
                <span aria-hidden="true">·</span>
                <span>{activeParsedNote?.charCount ?? 0} chars</span>
              </>
            )}
            {activeTab?.type === 'note' && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => {
                    const order: EditorMode[] = ['live', 'source', 'reading'];
                    const next = order[(order.indexOf(activeTab.mode) + 1) % order.length];
                    setPaneTree((prev) =>
                      updateLeaf(prev, activeLeaf.id, (l) => ({
                        ...l,
                        tabs: l.tabs.map((t) => (t.id === activeTab.id ? { ...t, mode: next } : t)),
                      }))
                    );
                  }}
                  className="font-sans hover:text-[var(--text-normal)]"
                >
                  {activeTab.mode === 'live'
                    ? 'Live Preview'
                    : activeTab.mode === 'source'
                      ? 'Source'
                      : 'Reading'}
                </button>
              </>
            )}
            <button
              type="button"
              aria-label={rightOpen ? 'Hide right sidebar' : 'Show right sidebar'}
              onClick={() => setRightOpen((o) => !o)}
              className="hover:text-[var(--text-normal)]"
            >
              <PanelRight size={12} />
            </button>
          </div>
        </footer>
      )}

      {/* Overlays */}
      <QuickSwitcher
        open={quickSwitcherOpen}
        files={files}
        index={index}
        onClose={() => setQuickSwitcherOpen(false)}
        onOpenFile={(p, newTab) => openPath(activeLeaf.id, p, { newTab })}
        onCreateNote={(title) => createNote('', title)}
      />

      <CommandPalette
        open={commandPaletteOpen}
        commands={commands}
        hotkeyOverrides={config.hotkeys}
        onClose={() => setCommandPaletteOpen(false)}
      />

      <SettingsModal
        open={settingsOpen}
        initialSection={settingsSection}
        config={config}
        vaults={vaults}
        activeVaultId={activeVaultId}
        commands={commands}
        onClose={() => setSettingsOpen(false)}
        onUpdateConfig={updateConfig}
        onCreateVault={async (name, seed) => {
          const meta = await adapter.createVault(name, seed);
          await adapter.setActiveVault(meta.id);
          await loadVaultState();
          notify(`Created vault "${meta.name}"`);
        }}
        onSwitchVault={async (vaultId) => {
          await adapter.setActiveVault(vaultId);
          await loadVaultState();
        }}
        onDeleteVault={async (vaultId) => {
          await adapter.deleteVault(vaultId);
          await loadVaultState();
          notify('Deleted vault');
        }}
        onExportVaultZip={() =>
          exportVaultZip(activeVaultName, files, attachments, config).then(() =>
            notify('Exported vault archive')
          )
        }
        onImportFiles={async (fileList) => {
          const res = await importFilesIntoVault(fileList, adapter);
          await loadVaultState();
          notify(`Imported ${res.importedNotes} notes and ${res.importedAttachments} attachments`);
        }}
        onNotify={notify}
      />

      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={contextMenu.items}
          onClose={() => setContextMenu(null)}
        />
      )}

      <HoverPreview
        preview={hoverPreview}
        filesByPath={index.filesByPath}
        onOpen={(p) => openPath(activeLeaf.id, p)}
        onDismiss={() => setHoverPreview(null)}
      />

      {toast && (
        <div
          role="status"
          className="fixed bottom-9 right-4 z-50 rounded-md border border-[var(--background-modifier-border)] bg-[var(--background-secondary)] px-3.5 py-2 text-[12px] text-[var(--text-normal)] shadow-xl"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
