import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type {
  BacklinksPayload,
  GraphData,
  InitWorkspacePayload,
  NoteContent,
  NoteStats,
  OutgoingLink,
  PluginManifest,
  RenameReport,
  SearchHit,
  SettingsPayload,
  TagCount,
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
  getSettings: () => invoke<SettingsPayload>("get_settings"),
  saveSettings: (settings: WorkspaceState) =>
    invoke<WorkspaceState>("save_settings", { settings }),
  togglePlugin: (pluginId: string, enabled: boolean) =>
    invoke<PluginManifest[]>("toggle_plugin", { pluginId, enabled }),
  openDailyNote: () => invoke<NoteContent>("open_daily_note"),
  pickVaultFolder: async (): Promise<string | null> => {
    const picked = await open({ directory: true, multiple: false, title: "Open Vault Folder" });
    return typeof picked === "string" ? picked : null;
  },
};
