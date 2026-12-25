export type EditorMode = 'live' | 'source' | 'reading';
export type ThemeMode = 'dark' | 'light';
export type ThemePreset = 'obsidian' | 'minimal' | 'nord' | 'dracula';
export type FontChoice = 'sans' | 'serif' | 'mono';
export type SortOrder = 'alpha-asc' | 'alpha-desc' | 'mtime-desc' | 'mtime-asc';
export type SidebarTab = 'files' | 'search' | 'bookmarks';
export type RightSidebarTab = 'backlinks' | 'outgoing' | 'tags' | 'outline' | 'local-graph';

export type TaskKeyword = 'TODO' | 'DOING' | 'DONE' | 'LATER' | 'NOW';
export type TaskPriority = 'A' | 'B' | 'C';

export interface VaultMeta {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
}

export interface VaultFile {
  path: string; // e.g., "Welcome.md", "Concepts/Graph.md", "Architecture.canvas"
  content: string;
  mtime: number;
  ctime: number;
}

export interface AttachmentRecord {
  path: string; // e.g., "attachments/graphite-studio.jpg"
  mimeType: string;
  size: number;
  blob?: Blob;
  staticUrl?: string; // used for bundled starter asset
  mtime: number;
}

export interface FrontmatterProperty {
  key: string;
  value: unknown;
  type: 'text' | 'list' | 'number' | 'checkbox' | 'date';
}

export interface ParsedWikilink {
  raw: string;
  target: string; // Note name or path without alias/heading
  heading?: string;
  blockRef?: string;
  alias?: string;
  line: number;
  from: number;
  to: number;
  isEmbed: boolean;
}

export interface ParsedHeading {
  level: number;
  text: string;
  line: number;
  slug: string;
}

export interface ParsedTag {
  tag: string; // without leading '#'
  line: number;
  from: number;
  to: number;
}

export interface ParsedTask {
  line: number;
  indent: number;
  text: string;
  keyword?: TaskKeyword;
  checked?: boolean;
  priority?: TaskPriority;
  blockId?: string;
}

export interface ParsedBlockDef {
  id: string;
  line: number;
  text: string;
}

export interface ParsedNote {
  path: string;
  title: string;
  frontmatterRaw: string;
  frontmatterEndOffset: number;
  properties: Record<string, unknown>;
  aliases: string[];
  cssclasses: string[];
  body: string;
  headings: ParsedHeading[];
  links: ParsedWikilink[];
  embeds: ParsedWikilink[];
  tags: ParsedTag[];
  tasks: ParsedTask[];
  blockDefs: ParsedBlockDef[];
  blockRefs: Array<{ id: string; line: number; from: number; to: number }>;
  wordCount: number;
  charCount: number;
}

export interface BacklinkOccurrence {
  sourcePath: string;
  sourceTitle: string;
  line: number;
  context: string;
  from: number;
  to: number;
  targetText: string;
  linked: boolean;
}

export interface TagTreeNode {
  name: string;
  fullPath: string;
  noteCount: number;
  occurrenceCount: number;
  notes: string[];
  children: TagTreeNode[];
}

export interface GraphColorGroup {
  id: string;
  query: string; // e.g., "#architecture" or "path:Concepts/"
  color: string;
}

export interface GraphSettings {
  showOrphans: boolean;
  showAttachments: boolean;
  showTags: boolean;
  repelStrength: number;
  linkDistance: number;
  linkStrength: number;
  centerStrength: number;
  nodeSize: number;
  colorGroups: GraphColorGroup[];
}

export interface CssSnippet {
  id: string;
  name: string;
  css: string;
  enabled: boolean;
}

export interface CustomTheme {
  id: string;
  name: string;
  mode: ThemeMode;
  css: string;
}

export interface HotkeyBinding {
  commandId: string;
  keys: string; // e.g., "Mod+O", "Mod+Shift+F", "Alt+ArrowLeft"
}

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  author: string;
  description: string;
  code: string;
  css?: string;
  enabled: boolean;
}

export interface VaultConfig {
  appearance: {
    themeMode: ThemeMode;
    preset: ThemePreset;
    accentColor: string;
    editorFont: FontChoice;
    editorFontSize: number;
    lineWidth: number;
    translucency: boolean;
    showRibbon: boolean;
    showLineNumbers: boolean;
    readableLineLength: boolean;
  };
  editor: {
    defaultMode: EditorMode;
    outlinerMode: boolean;
    vimMode: boolean;
    focusMode: boolean;
    spellcheck: boolean;
    tabSize: number;
  };
  dailyNotes: {
    folder: string;
    templatePath: string;
    dateFormat: string;
  };
  hotkeys: HotkeyBinding[];
  snippets: CssSnippet[];
  customThemes: CustomTheme[];
  activeCustomThemeId: string | null;
  plugins: PluginManifest[];
  graph: GraphSettings;
  bookmarks: string[];
  emptyFolders: string[];
  sortOrder: SortOrder;
}

export interface CanvasNode {
  id: string;
  type: 'text' | 'file' | 'link' | 'group';
  x: number;
  y: number;
  width: number;
  height: number;
  text?: string;
  file?: string;
  subpath?: string;
  url?: string;
  label?: string;
  color?: string; // JSON Canvas preset "1"-"6" or hex
}

export type CanvasSide = 'top' | 'right' | 'bottom' | 'left';
export type CanvasEnd = 'none' | 'arrow';

export interface CanvasEdge {
  id: string;
  fromNode: string;
  fromSide: CanvasSide;
  fromEnd?: CanvasEnd;
  toNode: string;
  toSide: CanvasSide;
  toEnd?: CanvasEnd;
  color?: string;
  label?: string;
}

export interface CanvasDocument {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
}

export type TabViewType = 'note' | 'canvas' | 'graph';

export interface WorkspaceTab {
  id: string;
  type: TabViewType;
  path: string; // note path, canvas path, or "__graph__"
  title: string;
  pinned: boolean;
  mode: EditorMode;
  history: string[];
  historyIndex: number;
  scrollLine?: number;
}

export interface PaneLeaf {
  type: 'leaf';
  id: string;
  tabs: WorkspaceTab[];
  activeTabId: string | null;
  linkedScroll?: boolean;
}

export interface PaneSplit {
  type: 'split';
  id: string;
  direction: 'horizontal' | 'vertical';
  ratio: number; // 0.15 - 0.85
  first: PaneNode;
  second: PaneNode;
}

export type PaneNode = PaneLeaf | PaneSplit;

export interface SearchQueryOptions {
  query: string;
  caseSensitive: boolean;
  useRegex: boolean;
  pathFilter: string;
  tagFilter: string;
}

export interface SearchMatch {
  line: number;
  lineText: string;
  matchStart: number;
  matchEnd: number;
}

export interface SearchResultItem {
  path: string;
  title: string;
  matches: SearchMatch[];
}

export interface ContextMenuItem {
  id: string;
  label: string;
  shortcut?: string;
  danger?: boolean;
  separator?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

export interface CommandDefinition {
  id: string;
  name: string;
  category: string;
  defaultHotkey?: string;
  action: () => void;
}

export interface HoverPreviewState {
  path: string;
  heading?: string;
  x: number;
  y: number;
}

export type VaultChangeEvent =
  | { type: 'upsert'; path: string }
  | { type: 'delete'; path: string }
  | { type: 'rename'; oldPath: string; newPath: string }
  | { type: 'attachment'; path: string }
  | { type: 'config' };

export interface VaultAdapter {
  readonly runtime: 'browser' | 'tauri';
  listVaults(): Promise<VaultMeta[]>;
  createVault(name: string, seedStarter?: boolean): Promise<VaultMeta>;
  renameVault(vaultId: string, name: string): Promise<void>;
  deleteVault(vaultId: string): Promise<void>;
  setActiveVault(vaultId: string): Promise<void>;
  listFiles(): Promise<VaultFile[]>;
  readFile(path: string): Promise<VaultFile | null>;
  writeFile(path: string, content: string): Promise<VaultFile>;
  renameFile(oldPath: string, newPath: string): Promise<void>;
  deleteFile(path: string): Promise<void>;
  listAttachments(): Promise<AttachmentRecord[]>;
  readAttachment(path: string): Promise<AttachmentRecord | null>;
  writeAttachment(path: string, blob: Blob, mimeType: string): Promise<AttachmentRecord>;
  deleteAttachment(path: string): Promise<void>;
  getAttachmentUrl(path: string): Promise<string | null>;
  readConfig(): Promise<VaultConfig>;
  writeConfig(config: VaultConfig): Promise<void>;
  onDidChange(listener: (event: VaultChangeEvent) => void): () => void;
}
