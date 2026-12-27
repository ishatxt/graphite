import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type {
  BacklinksPayload,
  BookmarkEntry,
  CssSnippetInfo,
  GraphData,
  InitWorkspacePayload,
  NoteContent,
  NoteStats,
  OutgoingLink,
  PluginActionOutcome,
  PluginCommand,
  PluginManifest,
  RenameReport,
  SearchHit,
  SettingsPayload,
  SnapshotMeta,
  TableNoteRow,
  TagCount,
  TemplateEntry,
  VaultInfo,
  VaultTree,
  WorkspaceState,
} from "../types";

export const api = {
  initWorkspace: () => invoke<InitWorkspacePayload>("init_workspace"),
  openVault: (path?: string) => invoke<VaultInfo>("open_vault", { path: path ?? null }),
  getVaultTree: () => invoke<VaultTree>("get_vault_tree"),
  readNote: (relPath: string) => invoke<NoteContent>("read_note", { relPath }),
  saveNote: (relPath: string, content: string) =>
    invoke<NoteStats>("save_note", { relPath, content }),
  createNote: (relPath: string, content?: string) =>
    invoke<NoteContent>("create_note", { relPath, content: content ?? null }),
  createFolder: (relPath: string) => invoke<string>("create_folder", { relPath }),
  renameNote: (oldPath: string, newPath: string) =>
    invoke<RenameReport>("rename_note", { oldPath, newPath }),
  deleteItem: (relPath: string) => invoke<void>("delete_item", { relPath }),
  searchVault: (query: string, pathFilter?: string, tagFilter?: string) =>
    invoke<SearchHit[]>("search_vault", {
      query,
      pathFilter: pathFilter ?? null,
      tagFilter: tagFilter ?? null,
    }),
  getBacklinks: (relPath: string) => invoke<BacklinksPayload>("get_backlinks", { relPath }),
  linkMention: (sourcePath: string, targetTitle: string) =>
    invoke<boolean>("link_mention", { sourcePath, targetTitle }),
  getOutgoingLinks: (relPath: string) =>
    invoke<OutgoingLink[]>("get_outgoing_links", { relPath }),
  resolveLink: (target: string) => invoke<string | null>("resolve_link", { target }),
  getTags: () => invoke<TagCount[]>("get_tags"),
  getGraphData: () => invoke<GraphData>("get_graph_data"),
  toggleBookmark: (relPath: string) => invoke<boolean>("toggle_bookmark", { relPath }),
  listBookmarksV2: () => invoke<BookmarkEntry[]>("list_bookmarks_v2"),
  toggleBookmarkItem: (itemType: string, value: string, label?: string) =>
    invoke<BookmarkEntry[]>("toggle_bookmark_item", {
      itemType,
      value,
      label: label ?? null,
    }),
  getSettings: () => invoke<SettingsPayload>("get_settings"),
  saveSettings: (settings: WorkspaceState) =>
    invoke<WorkspaceState>("save_settings", { settings }),
  listPlugins: () => invoke<PluginManifest[]>("list_plugins"),
  listPluginCommands: () => invoke<PluginCommand[]>("list_plugin_commands"),
  togglePlugin: (pluginId: string, enabled: boolean) =>
    invoke<PluginManifest[]>("toggle_plugin", { pluginId, enabled }),
  runPluginCommand: (
    pluginId: string,
    cmdId: string,
    notePath?: string | null,
    content?: string | null,
  ) =>
    invoke<PluginActionOutcome>("run_plugin_command", {
      pluginId,
      cmdId,
      notePath: notePath ?? null,
      content: content ?? null,
    }),
  listTemplates: () => invoke<TemplateEntry[]>("list_templates"),
  applyTemplate: (relPath: string, title?: string) =>
    invoke<string>("apply_template", { relPath, title: title ?? null }),
  listSnapshots: (relPath?: string) =>
    invoke<SnapshotMeta[]>("list_snapshots", { relPath: relPath ?? null }),
  readSnapshot: (snapshotId: string) =>
    invoke<string>("read_snapshot", { snapshotId }),
  restoreSnapshot: (snapshotId: string) =>
    invoke<NoteContent>("restore_snapshot", { snapshotId }),
  listCssSnippets: () => invoke<CssSnippetInfo[]>("list_css_snippets"),
  readCssSnippet: (name: string) => invoke<string>("read_css_snippet", { name }),
  toggleCssSnippet: (name: string, enabled: boolean) =>
    invoke<CssSnippetInfo[]>("toggle_css_snippet", { name, enabled }),
  openSnippetsFolder: () => invoke<string>("open_snippets_folder"),
  listCanvases: () => invoke<string[]>("list_canvases"),
  readCanvas: (relPath: string) => invoke<string>("read_canvas", { relPath }),
  saveCanvas: (relPath: string, json: string) =>
    invoke<void>("save_canvas", { relPath, json }),
  createCanvas: (relPath: string) => invoke<string>("create_canvas", { relPath }),
  queryNotesTable: (tagFilter?: string, statusFilter?: string, search?: string) =>
    invoke<TableNoteRow[]>("query_notes_table", {
      tagFilter: tagFilter ?? null,
      statusFilter: statusFilter ?? null,
      search: search ?? null,
    }),
  openDailyNote: () => invoke<NoteContent>("open_daily_note"),
  pickVaultFolder: async (): Promise<string | null> => {
    const picked = await open({ directory: true, multiple: false, title: "Open Vault Folder" });
    return typeof picked === "string" ? picked : null;
  },
};
