import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EditorPane } from "./components/EditorPane";
import { GraphView } from "./components/GraphView";
import { LeftSidebar } from "./components/LeftSidebar";
import { Modals, type CommandItem } from "./components/Modals";
import { Ribbon } from "./components/Ribbon";
import { RightSidebar } from "./components/RightSidebar";
import { StatusBar } from "./components/StatusBar";
import { TopTabBar } from "./components/TopTabBar";
import { api } from "./lib/ipc";
import {
  GRAPH_TAB_ID,
  themeNameToSlug,
  type BacklinksPayload,
  type EditorMode,
  type GraphData,
  type LeftTab,
  type ModalMode,
  type NoteContent,
  type OutgoingLink,
  type PluginManifest,
  type RightTab,
  type SearchHit,
  type TagCount,
  type VaultTree,
  type WorkspaceState,
} from "./types";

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

  const [searchQuery, setSearchQuery] = useState("");
  const [searchHits, setSearchHits] = useState<SearchHit[]>([]);
  const [backlinks, setBacklinks] = useState<BacklinksPayload>({ linked: [], unlinked: [] });
  const [outgoing, setOutgoing] = useState<OutgoingLink[]>([]);
  const [tags, setTags] = useState<TagCount[]>([]);
  const [graphData, setGraphData] = useState<GraphData>({ nodes: [], edges: [] });
  const [saving, setSaving] = useState(false);

  const saveTimers = useRef<Record<string, number>>({});
  const dragRef = useRef<{ side: "left" | "right"; startX: number; startW: number } | null>(null);

  const activeTab = workspace.active_tab;
  const activeNotePath = activeTab && activeTab !== GRAPH_TAB_ID ? activeTab : null;
  const activeNote = activeNotePath ? notesCache[activeNotePath] ?? null : null;
  const splitNote = workspace.split_tab && workspace.split_tab !== GRAPH_TAB_ID
    ? notesCache[workspace.split_tab] ?? null
    : null;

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

  const refreshMetadata = useCallback(async (notePath: string | null) => {
    try {
      const [t, tg, gd] = await Promise.all([api.getVaultTree(), api.getTags(), api.getGraphData()]);
      setTree(t);
      setTags(tg);
      setGraphData(gd);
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

  const updateWorkspace = useCallback(
    (patch: Partial<WorkspaceState>) => {
      setWorkspace((prev) => {
        const next = { ...prev, ...patch };
        api.saveSettings(next).catch(() => {});
        return next;
      });
    },
    [],
  );

  const loadNote = useCallback(async (path: string) => {
    const note = await api.readNote(path);
    setNotesCache((prev) => ({ ...prev, [path]: note }));
    return note;
  }, []);

  const openNote = useCallback(
    async (path: string, pushHistory = true) => {
      if (path !== GRAPH_TAB_ID) {
        try {
          await loadNote(path);
        } catch {
          return;
        }
      }
      setWorkspace((prev) => {
        const tabs = prev.open_tabs.includes(path) ? prev.open_tabs : [...prev.open_tabs, path];
        const next = { ...prev, open_tabs: tabs, active_tab: path };
        api.saveSettings(next).catch(() => {});
        return next;
      });
      if (pushHistory && path !== GRAPH_TAB_ID) {
        setHistory((prev) => {
          const base = prev.slice(0, historyIdx + 1);
          if (base[base.length - 1] === path) return base;
          const next = [...base, path];
          setHistoryIdx(next.length - 1);
          return next;
        });
      }
      refreshMetadata(path === GRAPH_TAB_ID ? null : path);
    },
    [historyIdx, loadNote, refreshMetadata],
  );

  // Boot initial vault from Rust backend
  useEffect(() => {
    api
      .openVault()
      .then(async (info) => {
        setVaultRoot(info.vault_root);
        setVaultName(info.vault_name);
        setWorkspace(info.workspace);
        setPlugins(info.plugins);
        await refreshMetadata(info.workspace.active_tab);
        if (info.workspace.active_tab && info.workspace.active_tab !== GRAPH_TAB_ID) {
          await loadNote(info.workspace.active_tab);
        }
        if (info.workspace.split_tab && info.workspace.split_tab !== GRAPH_TAB_ID) {
          await loadNote(info.workspace.split_tab);
        }
      })
      .catch(() => {});
  }, [loadNote, refreshMetadata]);

  // Instant FTS5 search
  useEffect(() => {
    if (leftTab !== "search") return;
    const t = window.setTimeout(() => {
      api
        .searchVault(searchQuery)
        .then(setSearchHits)
        .catch(() => {});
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

  const handleChangeContent = useCallback(
    (path: string, content: string) => {
      setNotesCache((prev) => {
        const cur = prev[path];
        if (!cur) return prev;
        return { ...prev, [path]: { ...cur, content } };
      });
      setSaving(true);
      if (saveTimers.current[path]) window.clearTimeout(saveTimers.current[path]);
      saveTimers.current[path] = window.setTimeout(async () => {
        try {
          const stats = await api.saveNote(path, content);
          setNotesCache((prev) => {
            const cur = prev[path];
            if (!cur) return prev;
            return { ...prev, [path]: { ...cur, ...stats } };
          });
          refreshMetadata(activeNotePath);
        } finally {
          setSaving(false);
        }
      }, 150);
    },
    [activeNotePath, refreshMetadata],
  );

  const handleCreateNote = useCallback(
    async (folder?: string) => {
      const existing = new Set(tree.notes.map((n) => n.path.toLowerCase()));
      let idx = 1;
      let candidate = folder ? `${folder}/Untitled.md` : "Untitled.md";
      while (existing.has(candidate.toLowerCase())) {
        idx++;
        candidate = folder ? `${folder}/Untitled ${idx}.md` : `Untitled ${idx}.md`;
      }
      const created = await api.createNote(candidate);
      setNotesCache((prev) => ({ ...prev, [created.path]: created }));
      await openNote(created.path);
    },
    [openNote, tree.notes],
  );

  const handleCreateFolder = useCallback(async () => {
    const existing = new Set(tree.folders.map((f) => f.toLowerCase()));
    let name = "New Folder";
    let idx = 1;
    while (existing.has(name.toLowerCase())) {
      idx++;
      name = `New Folder ${idx}`;
    }
    await api.createFolder(name);
    await refreshMetadata(activeNotePath);
  }, [activeNotePath, refreshMetadata, tree.folders]);

  const handleRenameNote = useCallback(
    async (oldPath: string, newName: string) => {
      const clean = newName.replace(/\.md$/i, "").trim();
      if (!clean) return;
      const slash = oldPath.lastIndexOf("/");
      const newPath = slash >= 0 ? `${oldPath.slice(0, slash)}/${clean}.md` : `${clean}.md`;
      if (newPath === oldPath) return;
      const report = await api.renameNote(oldPath, newPath);
      const updated = await api.readNote(report.new_rel_path);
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
      await api.deleteItem(path);
      const info = await api.getSettings();
      setWorkspace(info.workspace);
      await refreshMetadata(
        info.workspace.active_tab && info.workspace.active_tab !== GRAPH_TAB_ID
          ? info.workspace.active_tab
          : null,
      );
    },
    [refreshMetadata],
  );

  const handleCloseTab = useCallback(
    (tab: string) => {
      setWorkspace((prev) => {
        const tabs = prev.open_tabs.filter((t) => t !== tab);
        const nextActive =
          prev.active_tab === tab ? (tabs[tabs.length - 1] ?? null) : prev.active_tab;
        const next = { ...prev, open_tabs: tabs, active_tab: nextActive };
        api.saveSettings(next).catch(() => {});
        return next;
      });
    },
    [],
  );

  const handleOpenOrCreateLink = useCallback(
    async (target: string) => {
      const resolved = await api.resolveLink(target);
      if (resolved) {
        await openNote(resolved);
      } else {
        const created = await api.createNote(`${target}.md`);
        setNotesCache((prev) => ({ ...prev, [created.path]: created }));
        await openNote(created.path);
      }
    },
    [openNote],
  );

  const handleSwitchVault = useCallback(async () => {
    const picked = await api.pickVaultFolder();
    if (!picked) return;
    const info = await api.openVault(picked);
    setVaultRoot(info.vault_root);
    setVaultName(info.vault_name);
    setWorkspace(info.workspace);
    setPlugins(info.plugins);
    setNotesCache({});
    await refreshMetadata(
      info.workspace.active_tab && info.workspace.active_tab !== GRAPH_TAB_ID
        ? info.workspace.active_tab
        : null,
    );
    if (info.workspace.active_tab && info.workspace.active_tab !== GRAPH_TAB_ID) {
      await loadNote(info.workspace.active_tab);
    }
  }, [loadNote, refreshMetadata]);

  const handleOpenDaily = useCallback(async () => {
    const note = await api.openDailyNote();
    setNotesCache((prev) => ({ ...prev, [note.path]: note }));
    await openNote(note.path);
  }, [openNote]);

  const handleToggleSplit = useCallback(async () => {
    if (workspace.split_tab) {
      updateWorkspace({ split_tab: null });
      return;
    }
    const target = activeNotePath ?? tree.notes[0]?.path ?? null;
    if (!target) return;
    if (!notesCache[target]) await loadNote(target);
    updateWorkspace({ split_tab: target });
  }, [activeNotePath, loadNote, notesCache, tree.notes, updateWorkspace, workspace.split_tab]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const k = e.key.toLowerCase();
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
      } else if (k === "t") {
        e.preventDefault();
        handleCreateNote();
      } else if (k === "n") {
        e.preventDefault();
        handleCreateNote();
      } else if (k === "w" && activeTab) {
        e.preventDefault();
        handleCloseTab(activeTab);
      } else if (k === "b") {
        e.preventDefault();
        updateWorkspace({ left_sidebar_open: !workspace.left_sidebar_open });
      } else if (k === ",") {
        e.preventDefault();
        setModal("settings");
      } else if (e.key === "\\") {
        e.preventDefault();
        handleToggleSplit();
      } else if (e.key === "Tab") {
        e.preventDefault();
        if (workspace.open_tabs.length > 1 && activeTab) {
          const idx = workspace.open_tabs.indexOf(activeTab);
          const next = workspace.open_tabs[(idx + 1) % workspace.open_tabs.length];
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
  }, [
    activeTab,
    handleCloseTab,
    handleCreateNote,
    handleToggleSplit,
    openNote,
    updateWorkspace,
    workspace.left_sidebar_open,
    workspace.open_tabs,
  ]);

  const commands: CommandItem[] = useMemo(
    () => [
      { id: "new-note", label: "New note", hotkey: "Ctrl+N", run: () => handleCreateNote() },
      { id: "quick-switcher", label: "Open quick switcher", hotkey: "Ctrl+O", run: () => setModal("quick-switcher") },
      { id: "daily", label: "Open today's daily note", run: () => handleOpenDaily() },
      { id: "graph", label: "Open global graph", hotkey: "Ctrl+G", run: () => openNote(GRAPH_TAB_ID, false) },
      { id: "toggle-mode", label: "Toggle Live Preview / Reading View", hotkey: "Ctrl+E", run: () => setMode((m) => (m === "live" ? "reading" : "live")) },
      { id: "split", label: "Toggle split pane", hotkey: "Ctrl+\\", run: () => handleToggleSplit() },
      { id: "settings", label: "Open Settings", hotkey: "Ctrl+,", run: () => setModal("settings") },
      { id: "switch-vault", label: "Switch vault folder…", run: () => handleSwitchVault() },
    ],
    [handleCreateNote, handleOpenDaily, handleSwitchVault, handleToggleSplit, openNote],
  );

  return (
    <div className="app-shell">
      <TopTabBar
        tabs={workspace.open_tabs}
        activeTab={activeTab}
        leftOpen={workspace.left_sidebar_open}
        rightOpen={workspace.right_sidebar_open}
        splitOpen={Boolean(workspace.split_tab)}
        onToggleLeft={() => updateWorkspace({ left_sidebar_open: !workspace.left_sidebar_open })}
        onToggleRight={() => updateWorkspace({ right_sidebar_open: !workspace.right_sidebar_open })}
        onToggleSplit={handleToggleSplit}
        onSelectTab={(t) => openNote(t, false)}
        onCloseTab={handleCloseTab}
        onNewTab={() => handleCreateNote()}
      />

      <div className="workspace-body">
        <Ribbon
          graphActive={activeTab === GRAPH_TAB_ID}
          onQuickSwitcher={() => setModal("quick-switcher")}
          onOpenGraph={() => openNote(GRAPH_TAB_ID, false)}
          onOpenDaily={handleOpenDaily}
          onCommandPalette={() => setModal("command-palette")}
          onSwitchVault={handleSwitchVault}
          onOpenSettings={() => setModal("settings")}
        />

        {workspace.left_sidebar_open && (
          <>
            <LeftSidebar
              width={workspace.left_sidebar_width}
              activeTab={leftTab}
              vaultName={vaultName}
              folders={tree.folders}
              notes={tree.notes}
              bookmarks={tree.bookmarks}
              activeNotePath={activeNotePath}
              searchQuery={searchQuery}
              searchHits={searchHits}
              onTabChange={setLeftTab}
              onSearchChange={setSearchQuery}
              onOpenNote={(p) => openNote(p)}
              onSplitNote={async (p) => {
                await loadNote(p);
                updateWorkspace({ split_tab: p });
              }}
              onCreateNote={handleCreateNote}
              onCreateFolder={handleCreateFolder}
              onRenameNote={handleRenameNote}
              onDeleteItem={handleDeleteItem}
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
            <GraphView
              data={graphData}
              activeNotePath={history[historyIdx] ?? null}
              onOpenNote={(p) => openNote(p)}
            />
          ) : (
            <EditorPane
              note={activeNote}
              mode={mode}
              readableLineLength={readable}
              isBookmarked={Boolean(activeNotePath && tree.bookmarks.includes(activeNotePath))}
              canGoBack={historyIdx > 0}
              canGoForward={historyIdx >= 0 && historyIdx < history.length - 1}
              jumpLine={jumpLine}
              onJumpHandled={() => setJumpLine(null)}
              onBack={() => {
                if (historyIdx <= 0) return;
                const nextIdx = historyIdx - 1;
                setHistoryIdx(nextIdx);
                openNote(history[nextIdx], false);
              }}
              onForward={() => {
                if (historyIdx >= history.length - 1) return;
                const nextIdx = historyIdx + 1;
                setHistoryIdx(nextIdx);
                openNote(history[nextIdx], false);
              }}
              onToggleMode={() => setMode((m) => (m === "live" ? "reading" : "live"))}
              onToggleSplit={handleToggleSplit}
              onToggleBookmark={async () => {
                if (!activeNotePath) return;
                await api.toggleBookmark(activeNotePath);
                refreshMetadata(activeNotePath);
              }}
              onDelete={() => activeNotePath && handleDeleteItem(activeNotePath)}
              onChangeContent={handleChangeContent}
              onRenameTitle={handleRenameNote}
              onOpenLink={handleOpenOrCreateLink}
              onFilterTag={(t) => {
                updateWorkspace({ left_sidebar_open: true });
                setLeftTab("search");
                setSearchQuery(t);
              }}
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
              onJumpHandled={() => {}}
              onBack={() => {}}
              onForward={() => {}}
              onToggleMode={() => setMode((m) => (m === "live" ? "reading" : "live"))}
              onToggleSplit={() => updateWorkspace({ split_tab: null })}
              onToggleBookmark={async () => {
                if (!workspace.split_tab) return;
                await api.toggleBookmark(workspace.split_tab);
                refreshMetadata(activeNotePath);
              }}
              onDelete={() => workspace.split_tab && handleDeleteItem(workspace.split_tab)}
              onChangeContent={handleChangeContent}
              onRenameTitle={handleRenameNote}
              onOpenLink={handleOpenOrCreateLink}
              onFilterTag={(t) => {
                updateWorkspace({ left_sidebar_open: true });
                setLeftTab("search");
                setSearchQuery(t);
              }}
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
              headings={activeNote?.headings ?? []}
              graphData={graphData}
              onTabChange={setRightTab}
              onOpenNote={(p) => openNote(p)}
              onOpenOrCreateLink={handleOpenOrCreateLink}
              onLinkMention={async (src, target) => {
                await api.linkMention(src, target);
                await refreshMetadata(activeNotePath);
                if (activeNotePath) await loadNote(activeNotePath);
              }}
              onFilterTag={(t) => {
                updateWorkspace({ left_sidebar_open: true });
                setLeftTab("search");
                setSearchQuery(t);
              }}
              onJumpHeading={(line) => {
                setMode("live");
                setJumpLine(line);
              }}
            />
          </>
        )}
      </div>

      <StatusBar
        backlinkCount={backlinks.linked.length}
        wordCount={activeNote?.word_count ?? 0}
        charCount={activeNote?.char_count ?? 0}
        mode={mode}
        saving={saving}
        onToggleMode={() => setMode((m) => (m === "live" ? "reading" : "live"))}
      />

      <Modals
        mode={modal}
        notes={tree.notes}
        commands={commands}
        vaultRoot={vaultRoot}
        workspace={workspace}
        plugins={plugins}
        readableLineLength={readable}
        onClose={() => setModal("none")}
        onOpenNote={(p) => openNote(p)}
        onUpdateWorkspace={updateWorkspace}
        onToggleReadable={() => setReadable((v) => !v)}
        onTogglePlugin={async (pid, val) => {
          const next = await api.togglePlugin(pid, val);
          setPlugins(next);
        }}
        onSwitchVault={handleSwitchVault}
      />
    </div>
  );
}
