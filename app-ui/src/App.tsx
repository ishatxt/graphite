import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EditorPane, type EditorPaneController } from "./components/EditorPane";
import { LeftSidebar } from "./components/LeftSidebar";
import { Modals, type CommandItem } from "./components/Modals";
import { Ribbon } from "./components/Ribbon";
import { RightSidebar } from "./components/RightSidebar";
import { StatusBar } from "./components/StatusBar";
import { TopTabBar } from "./components/TopTabBar";
import { api } from "./lib/ipc";
import {
  CANVAS_TAB_PREFIX,
  GRAPH_TAB_ID,
  TABLE_TAB_ID,
  canvasPathFromTab,
  isCanvasTab,
  isSpecialTab,
  themeNameToSlug,
  type BacklinksPayload,
  type BookmarkEntry,
  type CssSnippetInfo,
  type EditorMode,
  type GraphData,
  type LeftTab,
  type ModalMode,
  type NoteContent,
  type OutgoingLink,
  type PluginCommand,
  type PluginManifest,
  type RightTab,
  type SearchHit,
  type TagCount,
  type TemplateEntry,
  type VaultTree,
  type WorkspaceState,
} from "./types";

const LazyGraphView = lazy(() =>
  import("./components/GraphView").then((m) => ({ default: m.GraphView })),
);
const LazySettingsModal = lazy(() =>
  import("./components/SettingsModal").then((m) => ({ default: m.SettingsModal })),
);
const LazyCanvasView = lazy(() =>
  import("./components/CanvasView").then((m) => ({ default: m.CanvasView })),
);
const LazyTableView = lazy(() =>
  import("./components/TableView").then((m) => ({ default: m.TableView })),
);

const DEFAULT_WS: WorkspaceState = {
  active_theme: "Graphite Dark",
  accent_override: null,
  font_size: 16,
  line_width: 700,
  open_tabs: [],
  pinned_tabs: [],
  active_tab: null,
  split_tab: null,
  left_sidebar_open: true,
  right_sidebar_open: true,
  left_sidebar_width: 260,
  right_sidebar_width: 260,
  daily_notes_folder: "Daily",
  daily_date_format: "%Y-%m-%d",
};

export function App() {
  const [vaultRoot, setVaultRoot] = useState("");
  const [vaultName, setVaultName] = useState("GraphiteVault");
  const [workspace, setWorkspace] = useState<WorkspaceState>(DEFAULT_WS);
  const [plugins, setPlugins] = useState<PluginManifest[]>([]);
  const [tree, setTree] = useState<VaultTree>({ folders: [], notes: [], bookmarks: [] });

  const [leftTab, setLeftTab] = useState<LeftTab>("files");
  const [rightTab, setRightTab] = useState<RightTab>("backlinks");
  const [mode, setMode] = useState<EditorMode>("live");
  const [readable, setReadable] = useState(true);
  const [modal, setModal] = useState<ModalMode>("none");

  const [notesCache, setNotesCache] = useState<Record<string, NoteContent>>({});
  const [history, setHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const [jumpLine, setJumpLine] = useState<number | null>(null);
  const [jumpHeading, setJumpHeading] = useState<string | null>(null);

  const [bookmarksV2, setBookmarksV2] = useState<BookmarkEntry[]>([]);
  const [cssSnippets, setCssSnippets] = useState<CssSnippetInfo[]>([]);
  const [pluginCommands, setPluginCommands] = useState<PluginCommand[]>([]);
  const [templates, setTemplates] = useState<TemplateEntry[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchHits, setSearchHits] = useState<SearchHit[]>([]);
  const [backlinks, setBacklinks] = useState<BacklinksPayload>({ linked: [], unlinked: [] });
  const [outgoing, setOutgoing] = useState<OutgoingLink[]>([]);
  const [tags, setTags] = useState<TagCount[]>([]);
  const [graphData, setGraphData] = useState<GraphData>({ nodes: [], edges: [] });
  const [activeStats, setActiveStats] = useState({ words: 0, chars: 0 });
  const [saving, setSaving] = useState(false);

  const liveBuffersRef = useRef<Map<string, string>>(new Map());
  const mainEditorRef = useRef<EditorPaneController | null>(null);
  const splitEditorRef = useRef<EditorPaneController | null>(null);
  const inFlightSavesRef = useRef(0);
  const noticeTimerRef = useRef<number | null>(null);
  const dragRef = useRef<{ side: "left" | "right"; startX: number; startW: number } | null>(null);

  const activeTab = workspace.active_tab;
  const activeNotePath = activeTab && !isSpecialTab(activeTab) ? activeTab : null;
  const activeNote = activeNotePath ? notesCache[activeNotePath] ?? null : null;
  const splitNote =
    workspace.split_tab && !isSpecialTab(workspace.split_tab)
      ? notesCache[workspace.split_tab] ?? null
      : null;

  const canvasEnabled = useMemo(
    () => plugins.some((p) => p.id === "canvas" && p.enabled),
    [plugins],
  );
  const tableEnabled = useMemo(
    () => plugins.some((p) => p.id === "table-view" && p.enabled),
    [plugins],
  );
  const templatesEnabled = useMemo(
    () => plugins.some((p) => p.id === "templates" && p.enabled),
    [plugins],
  );
  const hoverPreviewEnabled = useMemo(
    () => plugins.some((p) => p.id === "hover-preview" && p.enabled),
    [plugins],
  );
  const cssSnippetsEnabled = useMemo(
    () => plugins.some((p) => p.id === "css-snippets" && p.enabled),
    [plugins],
  );

  const activeNotePathRef = useRef(activeNotePath);
  activeNotePathRef.current = activeNotePath;
  const workspaceRef = useRef(workspace);
  workspaceRef.current = workspace;
  const historyRef = useRef(history);
  historyRef.current = history;
  const historyIdxRef = useRef(historyIdx);
  historyIdxRef.current = historyIdx;
  const notesCacheRef = useRef(notesCache);
  notesCacheRef.current = notesCache;
  const treeRef = useRef(tree);
  treeRef.current = tree;

  // Apply theme & font CSS custom properties
  useEffect(() => {
    const slug = themeNameToSlug(workspace.active_theme);
    document.documentElement.setAttribute("data-theme", slug);
    document.documentElement.style.setProperty("--editor-font-size", `${workspace.font_size}px`);
    if (workspace.accent_override) {
      document.documentElement.style.setProperty("--accent", workspace.accent_override);
    } else {
      document.documentElement.style.removeProperty("--accent");
    }
  }, [workspace.active_theme, workspace.font_size, workspace.accent_override]);

  // Inject enabled custom CSS snippets live into a single managed <style> tag
  useEffect(() => {
    const id = "graphite-css-snippets";
    let el = document.getElementById(id) as HTMLStyleElement | null;
    if (!cssSnippetsEnabled) {
      if (el) el.textContent = "";
      return;
    }
    const combined = cssSnippets
      .filter((s) => s.enabled && s.content.trim().length > 0)
      .map((s) => `/* snippet: ${s.name} */\n${s.content}`)
      .join("\n\n");
    if (!combined) {
      if (el) el.textContent = "";
      return;
    }
    if (!el) {
      el = document.createElement("style");
      el.id = id;
      document.head.appendChild(el);
    }
    el.textContent = combined;
  }, [cssSnippets, cssSnippetsEnabled]);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      noticeTimerRef.current = null;
      setNotice(null);
    }, 2600);
  }, []);

  const refreshMetadata = useCallback(async (notePath: string | null) => {
    try {
      const [t, tg, gd, bm] = await Promise.all([
        api.getVaultTree(),
        api.getTags(),
        api.getGraphData(),
        api.listBookmarksV2(),
      ]);
      setTree(t);
      setTags(tg);
      setGraphData(gd);
      setBookmarksV2(bm);
      if (notePath) {
        const [bl, out] = await Promise.all([api.getBacklinks(notePath), api.getOutgoingLinks(notePath)]);
        setBacklinks(bl);
        setOutgoing(out);
      } else {
        setBacklinks({ linked: [], unlinked: [] });
        setOutgoing([]);
      }
    } catch {
      // ignore during standalone browser preview without Tauri runtime
    }
  }, []);

  const updateWorkspace = useCallback((patch: Partial<WorkspaceState>) => {
    setWorkspace((prev) => {
      const next = { ...prev, ...patch };
      api.saveSettings(next).catch(() => {});
      return next;
    });
  }, []);

  const loadNote = useCallback(async (path: string) => {
    const note = await api.readNote(path);
    if (!liveBuffersRef.current.has(path)) {
      liveBuffersRef.current.set(path, note.content);
    }
    setNotesCache((prev) => ({ ...prev, [path]: note }));
    return note;
  }, []);

  const openNote = useCallback(
    async (path: string, pushHistory = true) => {
      const special = isSpecialTab(path);
      if (!special) {
        let note = notesCacheRef.current[path];
        if (!note) {
          try {
            note = await loadNote(path);
          } catch {
            return;
          }
        }
        setActiveStats({ words: note.word_count, chars: note.char_count });
      }
      setWorkspace((prev) => {
        const tabs = prev.open_tabs.includes(path) ? prev.open_tabs : [...prev.open_tabs, path];
        const next = { ...prev, open_tabs: tabs, active_tab: path };
        api.saveSettings(next).catch(() => {});
        return next;
      });
      if (pushHistory && !special) {
        const curIdx = historyIdxRef.current;
        const base = historyRef.current.slice(0, curIdx + 1);
        if (base[base.length - 1] !== path) {
          const next = [...base, path];
          setHistory(next);
          setHistoryIdx(next.length - 1);
        }
      }
      refreshMetadata(special ? null : path);
    },
    [loadNote, refreshMetadata],
  );

  // Single-IPC zero-flash workspace initialization
  useEffect(() => {
    api
      .initWorkspace()
      .then((payload) => {
        const { settings, vault_path, tree: initTree, active_note_content, split_note_content } = payload;
        setVaultRoot(vault_path || settings.vault_root);
        setVaultName(settings.vault_name);
        setWorkspace(settings.workspace);
        setPlugins(settings.plugins);
        setTree(initTree);
        setTags(payload.tags);
        setBacklinks(payload.backlinks);
        setOutgoing(payload.outgoing);

        const nextCache: Record<string, NoteContent> = {};
        if (active_note_content) {
          nextCache[active_note_content.path] = active_note_content;
          liveBuffersRef.current.set(active_note_content.path, active_note_content.content);
          setActiveStats({
            words: active_note_content.word_count,
            chars: active_note_content.char_count,
          });
        }
        if (split_note_content) {
          nextCache[split_note_content.path] = split_note_content;
          liveBuffersRef.current.set(split_note_content.path, split_note_content.content);
        }
        setNotesCache(nextCache);

        // Defer graph + secondary plugin data fetch until after first paint so startup is instantaneous
        window.requestAnimationFrame(() => {
          api.getGraphData().then(setGraphData).catch(() => {});
          api.listBookmarksV2().then(setBookmarksV2).catch(() => {});
          api.listCssSnippets().then(setCssSnippets).catch(() => {});
          api.listPluginCommands().then(setPluginCommands).catch(() => {});
          api.listTemplates().then(setTemplates).catch(() => {});
        });
      })
      .catch(() => {});
  }, []);

  // Instant FTS5 search
  useEffect(() => {
    if (leftTab !== "search") return;
    const t = window.setTimeout(() => {
      api.searchVault(searchQuery).then(setSearchHits).catch(() => {});
    }, 60);
    return () => window.clearTimeout(t);
  }, [searchQuery, leftTab]);

  // Resizable sidebar pointer handlers
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const delta = d.side === "left" ? e.clientX - d.startX : d.startX - e.clientX;
      const clamped = Math.max(180, Math.min(480, d.startW + delta));
      setWorkspace((prev) =>
        d.side === "left"
          ? { ...prev, left_sidebar_width: clamped }
          : { ...prev, right_sidebar_width: clamped },
      );
    };
    const onUp = () => {
      if (!dragRef.current) return;
      dragRef.current = null;
      document.body.style.cursor = "";
      setWorkspace((prev) => {
        api.saveSettings(prev).catch(() => {});
        return prev;
      });
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, []);

  // Called by EditorPane after 250ms debounce or on flush — never on keystroke
  const handleSaveNote = useCallback(
    async (path: string, content: string) => {
      inFlightSavesRef.current += 1;
      setSaving(true);
      try {
        await api.saveNote(path, content);
        refreshMetadata(activeNotePathRef.current);
      } catch {
        // ignore save error in standalone browser preview
      } finally {
        inFlightSavesRef.current -= 1;
        if (inFlightSavesRef.current <= 0) {
          inFlightSavesRef.current = 0;
          setSaving(false);
        }
      }
    },
    [refreshMetadata],
  );

  // Called by EditorPane after 300ms debounce — updates only StatusBar stats
  const handleStatsChange = useCallback((path: string, words: number, chars: number) => {
    if (path === activeNotePathRef.current) {
      setActiveStats((prev) => (prev.words === words && prev.chars === chars ? prev : { words, chars }));
    }
  }, []);

  const handleCreateNote = useCallback(
    async (folder?: string) => {
      const existing = new Set(treeRef.current.notes.map((n) => n.path.toLowerCase()));
      let idx = 1;
      let candidate = folder ? `${folder}/Untitled.md` : "Untitled.md";
      while (existing.has(candidate.toLowerCase())) {
        idx++;
        candidate = folder ? `${folder}/Untitled ${idx}.md` : `Untitled ${idx}.md`;
      }
      const created = await api.createNote(candidate);
      liveBuffersRef.current.set(created.path, created.content);
      setNotesCache((prev) => ({ ...prev, [created.path]: created }));
      await openNote(created.path);
    },
    [openNote],
  );

  const handleCreateFolder = useCallback(async () => {
    const existing = new Set(treeRef.current.folders.map((f) => f.toLowerCase()));
    let name = "New Folder";
    let idx = 1;
    while (existing.has(name.toLowerCase())) {
      idx++;
      name = `New Folder ${idx}`;
    }
    await api.createFolder(name);
    await refreshMetadata(activeNotePathRef.current);
  }, [refreshMetadata]);

  const handleRenameNote = useCallback(
    async (oldPath: string, newName: string) => {
      const clean = newName.replace(/\.md$/i, "").trim();
      if (!clean) return;
      const slash = oldPath.lastIndexOf("/");
      const newPath = slash >= 0 ? `${oldPath.slice(0, slash)}/${clean}.md` : `${clean}.md`;
      if (newPath === oldPath) return;

      mainEditorRef.current?.flush();
      splitEditorRef.current?.flush();

      const report = await api.renameNote(oldPath, newPath);
      const updated = await api.readNote(report.new_rel_path);

      liveBuffersRef.current.delete(oldPath);
      liveBuffersRef.current.set(updated.path, updated.content);
      mainEditorRef.current?.rename(oldPath, report.new_rel_path);
      splitEditorRef.current?.rename(oldPath, report.new_rel_path);

      setNotesCache((prev) => {
        const next = { ...prev };
        delete next[oldPath];
        next[updated.path] = updated;
        return next;
      });
      setWorkspace((prev) => {
        const mapPath = (p: string) => (p === oldPath ? report.new_rel_path : p);
        const next: WorkspaceState = {
          ...prev,
          open_tabs: prev.open_tabs.map(mapPath),
          pinned_tabs: prev.pinned_tabs.map(mapPath),
          active_tab: prev.active_tab ? mapPath(prev.active_tab) : null,
          split_tab: prev.split_tab ? mapPath(prev.split_tab) : null,
        };
        api.saveSettings(next).catch(() => {});
        return next;
      });
      await refreshMetadata(report.new_rel_path);
    },
    [refreshMetadata],
  );

  const handleDeleteItem = useCallback(
    async (path: string) => {
      mainEditorRef.current?.evict(path);
      splitEditorRef.current?.evict(path);
      liveBuffersRef.current.delete(path);
      await api.deleteItem(path);
      const info = await api.getSettings();
      setWorkspace(info.workspace);
      await refreshMetadata(
        info.workspace.active_tab && !isSpecialTab(info.workspace.active_tab)
          ? info.workspace.active_tab
          : null,
      );
    },
    [refreshMetadata],
  );

  const handleCloseTab = useCallback((tab: string) => {
    mainEditorRef.current?.flush();
    setWorkspace((prev) => {
      const tabs = prev.open_tabs.filter((t) => t !== tab);
      const nextActive =
        prev.active_tab === tab ? (tabs[tabs.length - 1] ?? null) : prev.active_tab;
      const next = { ...prev, open_tabs: tabs, active_tab: nextActive };
      api.saveSettings(next).catch(() => {});
      return next;
    });
  }, []);

  const handleOpenOrCreateLink = useCallback(
    async (rawTarget: string) => {
      const hashIdx = rawTarget.indexOf("#");
      const noteTarget = (hashIdx >= 0 ? rawTarget.slice(0, hashIdx) : rawTarget).trim();
      const headingTarget = hashIdx >= 0 ? rawTarget.slice(hashIdx + 1).trim() || null : null;

      if (!noteTarget && headingTarget) {
        setMode("live");
        setJumpHeading(headingTarget);
        return;
      }
      if (!noteTarget) return;

      const resolved = await api.resolveLink(noteTarget);
      if (resolved) {
        await openNote(resolved);
      } else {
        const created = await api.createNote(`${noteTarget}.md`);
        liveBuffersRef.current.set(created.path, created.content);
        setNotesCache((prev) => ({ ...prev, [created.path]: created }));
        await openNote(created.path);
      }
      if (headingTarget) {
        setMode("live");
        setJumpHeading(headingTarget);
      }
    },
    [openNote],
  );

  const handleResolvePreview = useCallback(
    async (rawTarget: string): Promise<{ title: string; snippet: string } | null> => {
      try {
        const hashIdx = rawTarget.indexOf("#");
        const noteTarget = (hashIdx >= 0 ? rawTarget.slice(0, hashIdx) : rawTarget).trim();
        if (!noteTarget) return null;
        const resolved = await api.resolveLink(noteTarget);
        if (!resolved) return null;
        let note = notesCacheRef.current[resolved];
        if (!note) {
          note = await api.readNote(resolved);
        }
        const raw = liveBuffersRef.current.get(resolved) ?? note.content;
        const stripped = raw.replace(/^---[\s\S]*?---\s*/, "").trim();
        const snippet = stripped.slice(0, 260) || "(Empty note)";
        return { title: note.title, snippet };
      } catch {
        return null;
      }
    },
    [],
  );

  const handleSwitchVault = useCallback(async () => {
    mainEditorRef.current?.flush();
    splitEditorRef.current?.flush();
    const picked = await api.pickVaultFolder();
    if (!picked) return;
    const info = await api.openVault(picked);
    mainEditorRef.current?.clear();
    splitEditorRef.current?.clear();
    liveBuffersRef.current.clear();

    setVaultRoot(info.vault_root);
    setVaultName(info.vault_name);
    setWorkspace(info.workspace);
    setPlugins(info.plugins);
    setNotesCache({});
    const activeAfterSwitch =
      info.workspace.active_tab && !isSpecialTab(info.workspace.active_tab)
        ? info.workspace.active_tab
        : null;
    await refreshMetadata(activeAfterSwitch);
    api.listCssSnippets().then(setCssSnippets).catch(() => {});
    api.listPluginCommands().then(setPluginCommands).catch(() => {});
    api.listTemplates().then(setTemplates).catch(() => {});
    if (activeAfterSwitch) {
      const loaded = await loadNote(activeAfterSwitch);
      setActiveStats({ words: loaded.word_count, chars: loaded.char_count });
    }
  }, [loadNote, refreshMetadata]);

  const handleOpenDaily = useCallback(async () => {
    const note = await api.openDailyNote();
    liveBuffersRef.current.set(note.path, note.content);
    setNotesCache((prev) => ({ ...prev, [note.path]: note }));
    await openNote(note.path);
  }, [openNote]);

  const handleToggleSplit = useCallback(async () => {
    const ws = workspaceRef.current;
    if (ws.split_tab) {
      updateWorkspace({ split_tab: null });
      return;
    }
    const target = activeNotePathRef.current ?? treeRef.current.notes[0]?.path ?? null;
    if (!target) return;
    if (!notesCacheRef.current[target]) await loadNote(target);
    updateWorkspace({ split_tab: target });
  }, [loadNote, updateWorkspace]);

  // Stable UI callbacks so memoized panels skip re-rendering
  const handleToggleLeft = useCallback(() => {
    updateWorkspace({ left_sidebar_open: !workspaceRef.current.left_sidebar_open });
  }, [updateWorkspace]);
  const handleToggleRight = useCallback(() => {
    updateWorkspace({ right_sidebar_open: !workspaceRef.current.right_sidebar_open });
  }, [updateWorkspace]);
  const handleSelectTab = useCallback((t: string) => openNote(t, false), [openNote]);
  const handleNewTab = useCallback(() => handleCreateNote(), [handleCreateNote]);
  const handleOpenNoteDirect = useCallback((p: string) => openNote(p), [openNote]);
  const handleSplitNoteDirect = useCallback(
    async (p: string) => {
      if (!notesCacheRef.current[p]) await loadNote(p);
      updateWorkspace({ split_tab: p });
    },
    [loadNote, updateWorkspace],
  );
  const handleToggleMode = useCallback(() => setMode((m) => (m === "live" ? "reading" : "live")), []);
  const handleToggleReadable = useCallback(() => setReadable((v) => !v), []);
  const handleJumpHandled = useCallback(() => setJumpLine(null), []);
  const handleJumpHeadingHandled = useCallback(() => setJumpHeading(null), []);
  const handleCloseModal = useCallback(() => setModal("none"), []);
  const handleOpenQuickSwitcher = useCallback(() => setModal("quick-switcher"), []);
  const handleOpenCommandPalette = useCallback(() => setModal("command-palette"), []);
  const handleOpenSettings = useCallback(() => setModal("settings"), []);
  const handleOpenGraphTab = useCallback(() => openNote(GRAPH_TAB_ID, false), [openNote]);
  const handleOpenTable = useCallback(() => openNote(TABLE_TAB_ID, false), [openNote]);
  const handleOpenCanvas = useCallback(async () => {
    try {
      const canvases = await api.listCanvases();
      const target = canvases[0] ?? (await api.createCanvas("Board.canvas"));
      await openNote(`${CANVAS_TAB_PREFIX}${target}`, false);
    } catch {
      showNotice("Could not open canvas");
    }
  }, [openNote, showNotice]);
  const handleApplyTemplateEntry = useCallback(
    async (tpl: TemplateEntry) => {
      const path = activeNotePathRef.current;
      const title = path ? notesCacheRef.current[path]?.title : undefined;
      try {
        const rendered = await api.applyTemplate(tpl.path, title);
        if (!path) {
          const created = await api.createNote(`${tpl.name}.md`, rendered);
          liveBuffersRef.current.set(created.path, created.content);
          setNotesCache((prev) => ({ ...prev, [created.path]: created }));
          await openNote(created.path);
          showNotice(`Created from template: ${tpl.name}`);
          return;
        }
        setMode("live");
        mainEditorRef.current?.insertSnippet(rendered);
        showNotice(`Inserted template: ${tpl.name}`);
      } catch {
        showNotice("Failed to insert template");
      }
    },
    [openNote, showNotice],
  );
  const handleInsertTemplate = useCallback(async () => {
    try {
      const list = await api.listTemplates();
      setTemplates(list);
      if (list.length === 0) {
        showNotice("No templates in templates/");
        return;
      }
      await handleApplyTemplateEntry(list[0]);
    } catch {
      showNotice("Failed to load templates");
    }
  }, [handleApplyTemplateEntry, showNotice]);
  const handleCloseSplit = useCallback(() => updateWorkspace({ split_tab: null }), [updateWorkspace]);
  const handleNoop = useCallback(() => {}, []);

  const handleBack = useCallback(() => {
    const idx = historyIdxRef.current;
    if (idx <= 0) return;
    const nextIdx = idx - 1;
    setHistoryIdx(nextIdx);
    openNote(historyRef.current[nextIdx], false);
  }, [openNote]);

  const handleForward = useCallback(() => {
    const idx = historyIdxRef.current;
    if (idx >= historyRef.current.length - 1) return;
    const nextIdx = idx + 1;
    setHistoryIdx(nextIdx);
    openNote(historyRef.current[nextIdx], false);
  }, [openNote]);

  const handleToggleBookmarkMain = useCallback(async () => {
    const path = activeNotePathRef.current;
    if (!path) return;
    await api.toggleBookmark(path);
    refreshMetadata(path);
  }, [refreshMetadata]);

  const handleDeleteMain = useCallback(() => {
    const path = activeNotePathRef.current;
    if (path) handleDeleteItem(path);
  }, [handleDeleteItem]);

  const handleToggleBookmarkSplit = useCallback(async () => {
    const path = workspaceRef.current.split_tab;
    if (!path) return;
    await api.toggleBookmark(path);
    refreshMetadata(activeNotePathRef.current);
  }, [refreshMetadata]);

  const handleDeleteSplit = useCallback(() => {
    const path = workspaceRef.current.split_tab;
    if (path) handleDeleteItem(path);
  }, [handleDeleteItem]);

  const handleFilterTag = useCallback(
    (t: string) => {
      updateWorkspace({ left_sidebar_open: true });
      setLeftTab("search");
      setSearchQuery(t);
    },
    [updateWorkspace],
  );

  const handleLinkMention = useCallback(
    async (src: string, target: string) => {
      mainEditorRef.current?.flush();
      await api.linkMention(src, target);
      const cur = activeNotePathRef.current;
      await refreshMetadata(cur);
      if (cur) {
        const updated = await api.readNote(cur);
        liveBuffersRef.current.set(updated.path, updated.content);
        mainEditorRef.current?.reload(updated.path, updated.content);
        setNotesCache((prev) => ({ ...prev, [updated.path]: updated }));
        setActiveStats({ words: updated.word_count, chars: updated.char_count });
      }
    },
    [refreshMetadata],
  );

  const handleJumpHeading = useCallback((line: number) => {
    setMode("live");
    setJumpLine(line);
  }, []);

  const handleToggleBookmarkItem = useCallback(
    async (itemType: string, value: string, label?: string) => {
      try {
        const next = await api.toggleBookmarkItem(itemType, value, label);
        setBookmarksV2(next);
        if (itemType === "note") {
          const t = await api.getVaultTree();
          setTree(t);
        }
      } catch {
        // ignore in standalone preview
      }
    },
    [],
  );

  const handleToggleCssSnippet = useCallback(
    async (name: string, enabled: boolean) => {
      try {
        const next = await api.toggleCssSnippet(name, enabled);
        setCssSnippets(next);
        showNotice(`${name} ${enabled ? "enabled" : "disabled"}`);
      } catch {
        showNotice("Failed to update snippet");
      }
    },
    [showNotice],
  );

  const handleRestoreSnapshot = useCallback(
    async (snapshotId: string) => {
      try {
        const restored = await api.restoreSnapshot(snapshotId);
        liveBuffersRef.current.set(restored.path, restored.content);
        mainEditorRef.current?.reload(restored.path, restored.content);
        splitEditorRef.current?.reload(restored.path, restored.content);
        setNotesCache((prev) => ({ ...prev, [restored.path]: restored }));
        if (activeNotePathRef.current === restored.path) {
          setActiveStats({ words: restored.word_count, chars: restored.char_count });
        }
        await refreshMetadata(activeNotePathRef.current);
        showNotice(`Restored ${restored.title}`);
      } catch {
        showNotice("Failed to restore snapshot");
      }
    },
    [refreshMetadata, showNotice],
  );

  const handleTogglePlugin = useCallback(async (pid: string, val: boolean) => {
    const next = await api.togglePlugin(pid, val);
    setPlugins(next);
    api.listPluginCommands().then(setPluginCommands).catch(() => {});
  }, []);

  const handleRunPluginCommand = useCallback(
    async (cmd: PluginCommand) => {
      const path = activeNotePathRef.current;
      const content = path ? (liveBuffersRef.current.get(path) ?? notesCacheRef.current[path]?.content ?? null) : null;
      try {
        const out = await api.runPluginCommand(cmd.plugin_id, cmd.id, path, content);
        if (out.append_snippet && path) {
          setMode("live");
          mainEditorRef.current?.insertSnippet(out.append_snippet);
        }
        if (out.status_notice) {
          showNotice(out.status_notice);
        }
      } catch {
        showNotice("Command failed");
      }
    },
    [showNotice],
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const k = e.key.toLowerCase();
      const ws = workspaceRef.current;
      if (k === "o") {
        e.preventDefault();
        setModal("quick-switcher");
      } else if (k === "p") {
        e.preventDefault();
        setModal("command-palette");
      } else if (k === "g") {
        e.preventDefault();
        openNote(GRAPH_TAB_ID, false);
      } else if (k === "e") {
        e.preventDefault();
        setMode((m) => (m === "live" ? "reading" : "live"));
      } else if (k === "t" || k === "n") {
        e.preventDefault();
        handleCreateNote();
      } else if (k === "w" && ws.active_tab) {
        e.preventDefault();
        handleCloseTab(ws.active_tab);
      } else if (k === "b") {
        e.preventDefault();
        updateWorkspace({ left_sidebar_open: !ws.left_sidebar_open });
      } else if (k === ",") {
        e.preventDefault();
        setModal("settings");
      } else if (e.key === "\\") {
        e.preventDefault();
        handleToggleSplit();
      } else if (e.key === "Tab") {
        e.preventDefault();
        if (ws.open_tabs.length > 1 && ws.active_tab) {
          const idx = ws.open_tabs.indexOf(ws.active_tab);
          const next = ws.open_tabs[(idx + 1) % ws.open_tabs.length];
          openNote(next, false);
        }
      } else if (e.shiftKey && k === "f") {
        e.preventDefault();
        updateWorkspace({ left_sidebar_open: true });
        setLeftTab("search");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleCloseTab, handleCreateNote, handleToggleSplit, openNote, updateWorkspace]);

  const commands: CommandItem[] = useMemo(() => {
    const items: CommandItem[] = [
      { id: "new-note", label: "New note", hotkey: "Ctrl+N", run: () => handleCreateNote() },
      { id: "quick-switcher", label: "Open quick switcher", hotkey: "Ctrl+O", run: () => setModal("quick-switcher") },
      { id: "daily", label: "Open today's daily note", run: () => handleOpenDaily() },
      { id: "graph", label: "Open global graph", hotkey: "Ctrl+G", run: () => openNote(GRAPH_TAB_ID, false) },
      { id: "toggle-mode", label: "Toggle Live Preview / Reading View", hotkey: "Ctrl+E", run: () => setMode((m) => (m === "live" ? "reading" : "live")) },
      { id: "split", label: "Toggle split pane", hotkey: "Ctrl+\\", run: () => handleToggleSplit() },
      { id: "settings", label: "Open Settings", hotkey: "Ctrl+,", run: () => setModal("settings") },
      { id: "switch-vault", label: "Switch vault folder…", run: () => handleSwitchVault() },
    ];
    if (canvasEnabled) {
      items.push({ id: "open-canvas", label: "Open Infinite Canvas", group: "View", run: () => handleOpenCanvas() });
    }
    if (tableEnabled) {
      items.push({ id: "open-table", label: "Open Database Table View", group: "View", run: () => handleOpenTable() });
    }
    if (templatesEnabled) {
      for (const tpl of templates) {
        items.push({
          id: `tpl:${tpl.path}`,
          label: `Insert template: ${tpl.name}`,
          group: "Template",
          run: () => handleApplyTemplateEntry(tpl),
        });
      }
    }
    for (const cmd of pluginCommands) {
      items.push({
        id: `plugin:${cmd.plugin_id}:${cmd.id}`,
        label: cmd.label,
        group: "Plugin",
        run: () => handleRunPluginCommand(cmd),
      });
    }
    return items;
  }, [
    canvasEnabled,
    handleApplyTemplateEntry,
    handleCreateNote,
    handleOpenCanvas,
    handleOpenDaily,
    handleOpenTable,
    handleRunPluginCommand,
    handleSwitchVault,
    handleToggleSplit,
    openNote,
    pluginCommands,
    tableEnabled,
    templates,
    templatesEnabled,
  ]);

  const emptyHeadings = useMemo(() => [], []);

  return (
    <div className="app-shell">
      <TopTabBar
        tabs={workspace.open_tabs}
        activeTab={activeTab}
        leftOpen={workspace.left_sidebar_open}
        rightOpen={workspace.right_sidebar_open}
        splitOpen={Boolean(workspace.split_tab)}
        onToggleLeft={handleToggleLeft}
        onToggleRight={handleToggleRight}
        onToggleSplit={handleToggleSplit}
        onSelectTab={handleSelectTab}
        onCloseTab={handleCloseTab}
        onNewTab={handleNewTab}
      />

      <div className="workspace-body">
        <Ribbon
          graphActive={activeTab === GRAPH_TAB_ID}
          tableActive={activeTab === TABLE_TAB_ID}
          canvasActive={isCanvasTab(activeTab)}
          canvasEnabled={canvasEnabled}
          tableEnabled={tableEnabled}
          templatesEnabled={templatesEnabled}
          onQuickSwitcher={handleOpenQuickSwitcher}
          onOpenGraph={handleOpenGraphTab}
          onOpenCanvas={handleOpenCanvas}
          onOpenTable={handleOpenTable}
          onInsertTemplate={handleInsertTemplate}
          onOpenDaily={handleOpenDaily}
          onCommandPalette={handleOpenCommandPalette}
          onSwitchVault={handleSwitchVault}
          onOpenSettings={handleOpenSettings}
        />

        {workspace.left_sidebar_open && (
          <>
            <LeftSidebar
              width={workspace.left_sidebar_width}
              activeTab={leftTab}
              vaultName={vaultName}
              folders={tree.folders}
              notes={tree.notes}
              bookmarksV2={bookmarksV2}
              activeNotePath={activeNotePath}
              searchQuery={searchQuery}
              searchHits={searchHits}
              onTabChange={setLeftTab}
              onSearchChange={setSearchQuery}
              onOpenNote={handleOpenNoteDirect}
              onSplitNote={handleSplitNoteDirect}
              onCreateNote={handleCreateNote}
              onCreateFolder={handleCreateFolder}
              onRenameNote={handleRenameNote}
              onDeleteItem={handleDeleteItem}
              onToggleBookmarkItem={handleToggleBookmarkItem}
              onSwitchVault={handleSwitchVault}
            />
            <div
              className="resize-handle"
              onMouseDown={(e) => {
                dragRef.current = { side: "left", startX: e.clientX, startW: workspace.left_sidebar_width };
                document.body.style.cursor = "col-resize";
              }}
            />
          </>
        )}

        <main className="center-stage">
          {activeTab === GRAPH_TAB_ID ? (
            <Suspense fallback={null}>
              <LazyGraphView
                data={graphData}
                activeNotePath={history[historyIdx] ?? null}
                onOpenNote={handleOpenNoteDirect}
              />
            </Suspense>
          ) : activeTab === TABLE_TAB_ID ? (
            <Suspense fallback={null}>
              <LazyTableView tags={tags} onOpenNote={handleOpenNoteDirect} />
            </Suspense>
          ) : activeTab && isCanvasTab(activeTab) ? (
            <Suspense fallback={null}>
              <LazyCanvasView
                relPath={canvasPathFromTab(activeTab)}
                notes={tree.notes}
                onOpenNote={handleOpenNoteDirect}
                onNotice={showNotice}
              />
            </Suspense>
          ) : (
            <EditorPane
              note={activeNote}
              mode={mode}
              readableLineLength={readable}
              isBookmarked={Boolean(activeNotePath && tree.bookmarks.includes(activeNotePath))}
              canGoBack={historyIdx > 0}
              canGoForward={historyIdx >= 0 && historyIdx < history.length - 1}
              jumpLine={jumpLine}
              jumpHeading={jumpHeading}
              hoverPreviewEnabled={hoverPreviewEnabled}
              liveBuffersRef={liveBuffersRef}
              controllerRef={mainEditorRef}
              onJumpHandled={handleJumpHandled}
              onJumpHeadingHandled={handleJumpHeadingHandled}
              onResolvePreview={handleResolvePreview}
              onBack={handleBack}
              onForward={handleForward}
              onToggleMode={handleToggleMode}
              onToggleSplit={handleToggleSplit}
              onToggleBookmark={handleToggleBookmarkMain}
              onDelete={handleDeleteMain}
              onSaveNote={handleSaveNote}
              onStatsChange={handleStatsChange}
              onRenameTitle={handleRenameNote}
              onOpenLink={handleOpenOrCreateLink}
              onFilterTag={handleFilterTag}
            />
          )}

          {workspace.split_tab && (
            <EditorPane
              note={splitNote}
              mode={mode}
              readableLineLength={readable}
              isBookmarked={Boolean(workspace.split_tab && tree.bookmarks.includes(workspace.split_tab))}
              canGoBack={false}
              canGoForward={false}
              jumpLine={null}
              hoverPreviewEnabled={hoverPreviewEnabled}
              liveBuffersRef={liveBuffersRef}
              controllerRef={splitEditorRef}
              onJumpHandled={handleNoop}
              onResolvePreview={handleResolvePreview}
              onBack={handleNoop}
              onForward={handleNoop}
              onToggleMode={handleToggleMode}
              onToggleSplit={handleCloseSplit}
              onToggleBookmark={handleToggleBookmarkSplit}
              onDelete={handleDeleteSplit}
              onSaveNote={handleSaveNote}
              onStatsChange={handleStatsChange}
              onRenameTitle={handleRenameNote}
              onOpenLink={handleOpenOrCreateLink}
              onFilterTag={handleFilterTag}
            />
          )}
        </main>

        {workspace.right_sidebar_open && (
          <>
            <div
              className="resize-handle"
              onMouseDown={(e) => {
                dragRef.current = { side: "right", startX: e.clientX, startW: workspace.right_sidebar_width };
                document.body.style.cursor = "col-resize";
              }}
            />
            <RightSidebar
              width={workspace.right_sidebar_width}
              activeTab={rightTab}
              activeNotePath={activeNotePath}
              activeNoteTitle={activeNote?.title ?? ""}
              backlinks={backlinks}
              outgoing={outgoing}
              tags={tags}
              headings={activeNote?.headings ?? emptyHeadings}
              graphData={graphData}
              onTabChange={setRightTab}
              onOpenNote={handleOpenNoteDirect}
              onOpenOrCreateLink={handleOpenOrCreateLink}
              onLinkMention={handleLinkMention}
              onFilterTag={handleFilterTag}
              onJumpHeading={handleJumpHeading}
            />
          </>
        )}
      </div>

      <StatusBar
        backlinkCount={backlinks.linked.length}
        wordCount={activeNotePath ? activeStats.words : 0}
        charCount={activeNotePath ? activeStats.chars : 0}
        mode={mode}
        saving={saving}
        notice={notice}
        onToggleMode={handleToggleMode}
      />

      <Modals
        mode={modal}
        notes={tree.notes}
        commands={commands}
        onClose={handleCloseModal}
        onOpenNote={handleOpenNoteDirect}
      />

      {modal === "settings" && (
        <Suspense fallback={null}>
          <LazySettingsModal
            vaultRoot={vaultRoot}
            workspace={workspace}
            plugins={plugins}
            cssSnippets={cssSnippets}
            readableLineLength={readable}
            onClose={handleCloseModal}
            onUpdateWorkspace={updateWorkspace}
            onToggleReadable={handleToggleReadable}
            onTogglePlugin={handleTogglePlugin}
            onToggleCssSnippet={handleToggleCssSnippet}
            onRestoreSnapshot={handleRestoreSnapshot}
            onSwitchVault={handleSwitchVault}
          />
        </Suspense>
      )}
    </div>
  );
}
