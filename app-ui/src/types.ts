export interface Heading {
  level: number;
  text: string;
  line: number;
}

export interface NoteMeta {
  path: string;
  title: string;
  mtime: number;
  word_count: number;
  aliases: string[];
  tags: string[];
}

export interface VaultTree {
  folders: string[];
  notes: NoteMeta[];
  bookmarks: string[];
}

export interface NoteContent {
  path: string;
  title: string;
  content: string;
  word_count: number;
  char_count: number;
  frontmatter: Record<string, string>;
  tags: string[];
  headings: Heading[];
  reading_badges: string[];
}

export interface NoteStats {
  path: string;
  title: string;
  word_count: number;
  char_count: number;
  frontmatter: Record<string, string>;
  tags: string[];
  headings: Heading[];
  reading_badges: string[];
}

export interface SearchHit {
  path: string;
  title: string;
  snippet: string;
}

export interface BacklinkHit {
  source_path: string;
  source_title: string;
  context: string;
  is_embed: boolean;
}

export interface UnlinkedMention {
  source_path: string;
  source_title: string;
  snippet: string;
}

export interface BacklinksPayload {
  linked: BacklinkHit[];
  unlinked: UnlinkedMention[];
}

export interface OutgoingLink {
  target: string;
  is_embed: boolean;
  resolved_path: string | null;
}

export interface TagCount {
  tag: string;
  count: number;
}

export interface GraphNode {
  path: string;
  title: string;
  primary_tag: string | null;
  degree: number;
  is_ghost: boolean;
}

export interface GraphEdge {
  source: string;
  target: string;
  is_embed: boolean;
}

export interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface RenameReport {
  old_rel_path: string;
  new_rel_path: string;
  updated_files: string[];
  rewritten_links: number;
}

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  author: string;
  description: string;
  enabled: boolean;
}

export interface WorkspaceState {
  active_theme: string;
  accent_override: string | null;
  font_size: number;
  line_width: number;
  open_tabs: string[];
  pinned_tabs: string[];
  active_tab: string | null;
  split_tab: string | null;
  left_sidebar_open: boolean;
  right_sidebar_open: boolean;
  left_sidebar_width: number;
  right_sidebar_width: number;
  daily_notes_folder: string;
  daily_date_format: string;
}

export interface GraphiteTheme {
  name: string;
  is_dark: boolean;
  colors: {
    background_primary: string;
    background_secondary: string;
    ribbon_background: string;
    accent: string;
    accent_bright: string;
  };
}

export interface VaultInfo {
  vault_root: string;
  vault_name: string;
  note_count: number;
  themes: GraphiteTheme[];
  workspace: WorkspaceState;
  plugins: PluginManifest[];
}

export interface SettingsPayload {
  vault_root: string;
  vault_name: string;
  workspace: WorkspaceState;
  themes: GraphiteTheme[];
  plugins: PluginManifest[];
}

export interface InitWorkspacePayload {
  settings: SettingsPayload;
  vault_path: string;
  tree: VaultTree;
  active_note_path: string | null;
  active_note_content: NoteContent | null;
  split_note_content: NoteContent | null;
  tags: TagCount[];
  backlinks: BacklinksPayload;
  outgoing: OutgoingLink[];
}

export type LeftTab = "files" | "search" | "bookmarks";
export type RightTab = "backlinks" | "outgoing" | "tags" | "outline" | "graph";
export type EditorMode = "live" | "reading";
export type ModalMode = "none" | "quick-switcher" | "command-palette" | "settings";

export const GRAPH_TAB_ID = "__graphite_graph__";
export const THEME_OPTIONS = [
  { id: "graphite-dark", name: "Graphite Dark", editor: "#1e1e1e", sidebar: "#262626", accent: "#a882ff" },
  { id: "graphite-light", name: "Graphite Light", editor: "#ffffff", sidebar: "#f6f6f6", accent: "#7852ee" },
  { id: "nord", name: "Nord", editor: "#2e3440", sidebar: "#2b303b", accent: "#88c0d0" },
  { id: "dracula", name: "Dracula", editor: "#282a36", sidebar: "#252734", accent: "#bd93f9" },
] as const;

export function themeNameToSlug(name: string): string {
  const key = name.trim().toLowerCase();
  if (key.includes("light")) return "graphite-light";
  if (key === "nord") return "nord";
  if (key === "dracula") return "dracula";
  return "graphite-dark";
}
