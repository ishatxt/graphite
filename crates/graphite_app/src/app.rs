use crate::canvas_view::{CanvasAction, CanvasViewState};
use crate::graph_view::{show_local_graph, GraphCanvasState};
use crate::markdown_view::{
    build_markdown_layout_job, render_reading_view, wikilink_at_char_index, ReadingAction,
};
use crate::theme_ui::{
    bold_font, heading_size, hex_to_color32, icon_button, install_system_fonts,
    paint_graphite_logo, paint_icon, toggle_switch, Icon, ResolvedPalette,
};
use chrono::Local;
use egui::{
    CornerRadius, FontId, Frame, Key, Margin, RichText, ScrollArea, SidePanel, Stroke,
    TextEdit, TopBottomPanel, Ui,
};
use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::path::PathBuf;
use std::time::{Instant, SystemTime, UNIX_EPOCH};
use vault_core::{
    atomic_write, create_canvas, create_folder, create_note, cycle_task_keyword_on_line,
    delete_note, ensure_sample_vault, export_single_file, export_vault_backup,
    import_files_into_vault, indent_line, link_unlinked_mention, list_vault_canvas_files,
    list_vault_folders, move_note, parse_canvas_document, parse_frontmatter, parse_markdown,
    rename_note_and_update_links, serialize_canvas_document, serialize_with_frontmatter,
    starter_canvas_json, unindent_line, CanvasDocument,
};
use vault_index::{fuzzy_score, GraphData, NoteMeta, SearchHit, VaultEvent, VaultIndexDb, VaultWatcher};
use vault_plugins::{NoteSnapshot, PluginRegistry};
use vault_theme::{
    ensure_default_configs, load_all_themes, load_hotkeys, load_workspace_state, rgb_to_hex,
    save_hotkeys, save_workspace_state, themes_dir, GraphiteTheme, HotkeyConfig, WorkspaceState,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum LeftTab {
    Files,
    Search,
    Bookmarks,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum RightTab {
    Backlinks,
    Outgoing,
    Tags,
    Outline,
    LocalGraph,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum EditorMode {
    Edit,
    Split,
    Read,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum SortMode {
    Alpha,
    Modified,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum ModalKind {
    None,
    QuickSwitcher,
    CommandPalette,
    Settings,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum SettingsTab {
    General,
    Editor,
    Appearance,
    Hotkeys,
    CorePlugins,
    Vault,
}

#[derive(Debug, Clone, Copy)]
enum CommandId {
    QuickSwitcher,
    ToggleGraph,
    DailyNote,
    NewNote,
    NewTab,
    CloseTab,
    CycleTab,
    NewFolder,
    ToggleMode,
    ToggleLeftSidebar,
    ToggleRightSidebar,
    OpenVault,
    ReloadThemes,
    OpenSettings,
    CycleTask,
    ToggleSplitPane,
}

struct CommandEntry {
    id: CommandId,
    label: &'static str,
    shortcut_key: Option<&'static str>,
}

const COMMANDS: &[CommandEntry] = &[
    CommandEntry { id: CommandId::QuickSwitcher, label: "Quick Switcher: Open Note", shortcut_key: Some("quick_switcher") },
    CommandEntry { id: CommandId::ToggleGraph, label: "Graph View: Toggle Global Graph", shortcut_key: Some("global_graph") },
    CommandEntry { id: CommandId::DailyNote, label: "Daily Notes: Open Today's Note", shortcut_key: Some("daily_note") },
    CommandEntry { id: CommandId::NewNote, label: "File: Create New Note", shortcut_key: Some("new_note") },
    CommandEntry { id: CommandId::NewTab, label: "Tabs: Open New Tab", shortcut_key: Some("new_tab") },
    CommandEntry { id: CommandId::CloseTab, label: "Tabs: Close Current Tab", shortcut_key: Some("close_tab") },
    CommandEntry { id: CommandId::CycleTab, label: "Tabs: Cycle Next Tab", shortcut_key: Some("cycle_tab") },
    CommandEntry { id: CommandId::NewFolder, label: "File: Create New Folder", shortcut_key: None },
    CommandEntry { id: CommandId::ToggleMode, label: "Editor: Toggle Live Preview / Reading", shortcut_key: Some("toggle_mode") },
    CommandEntry { id: CommandId::ToggleSplitPane, label: "Editor: Toggle Split Pane", shortcut_key: Some("split_pane") },
    CommandEntry { id: CommandId::CycleTask, label: "Outliner: Cycle TODO -> DOING -> DONE", shortcut_key: None },
    CommandEntry { id: CommandId::ToggleLeftSidebar, label: "View: Toggle Left Sidebar", shortcut_key: Some("toggle_left_sidebar") },
    CommandEntry { id: CommandId::ToggleRightSidebar, label: "View: Toggle Right Sidebar", shortcut_key: None },
    CommandEntry { id: CommandId::OpenVault, label: "Vault: Open Folder...", shortcut_key: None },
    CommandEntry { id: CommandId::ReloadThemes, label: "Appearance: Reload TOML Themes", shortcut_key: None },
    CommandEntry { id: CommandId::OpenSettings, label: "Settings: Open Preferences", shortcut_key: Some("settings") },
];

pub struct GraphiteApp {
    vault_root: PathBuf,
    db: VaultIndexDb,
    watcher: Option<VaultWatcher>,
    themes: Vec<GraphiteTheme>,
    hotkeys: HotkeyConfig,
    workspace: WorkspaceState,
    palette: ResolvedPalette,
    plugins: PluginRegistry,

    // Cached vault state
    notes: Vec<NoteMeta>,
    canvas_files: Vec<String>,
    canvas_docs: BTreeMap<String, CanvasDocument>,
    canvas_state: CanvasViewState,
    folders: Vec<String>,
    bookmarks: HashSet<String>,
    graph_data: GraphData,
    graph_state: GraphCanvasState,
    show_graph_view: bool,

    // Sidebar state
    left_tab: LeftTab,
    right_tab: RightTab,
    sort_mode: SortMode,
    search_query: String,
    search_path_filter: String,
    search_tag_filter: String,
    search_hits: Vec<SearchHit>,
    new_note_name: String,
    new_folder_name: String,
    creating_note: bool,
    creating_folder: bool,
    renaming_path: Option<String>,
    rename_buf: String,

    // Editor state
    editor_mode: EditorMode,
    buffers: BTreeMap<String, String>,
    title_edit_buf: String,
    props_expanded: bool,
    new_prop_key: String,
    new_prop_val: String,
    autocomplete_kind: Option<char>,
    autocomplete_filter: String,
    status_message: String,
    status_time: Instant,
    dirty_paths: HashSet<String>,
    last_edit_save: Option<Instant>,

    // Modals & navigation
    modal: ModalKind,
    settings_tab: SettingsTab,
    switcher_query: String,
    switcher_idx: usize,
    command_query: String,
    command_idx: usize,
    accent_picker_rgb: [f32; 3],
    workspace_dirty: bool,
    nav_history: Vec<String>,
    nav_index: usize,
    folders_expanded: bool,
    readable_line_length: bool,
    open_folders: HashSet<String>,
    editor_cursor_line: Option<usize>,
    pending_outline_line: Option<usize>,
    linked_mentions_open: bool,
    unlinked_mentions_open: bool,
}

impl GraphiteApp {
    pub fn new(cc: &eframe::CreationContext<'_>, vault_override: Option<PathBuf>) -> Self {
        let vault_root = vault_override.unwrap_or_else(default_vault_path);
        let _ = ensure_sample_vault(&vault_root);
        let _ = ensure_default_configs(&vault_root);

        let db_path = vault_root.join(".vault").join("index.db");
        let mut db = VaultIndexDb::open(&db_path)
            .unwrap_or_else(|_| VaultIndexDb::open_in_memory().expect("in-memory sqlite"));
        let _ = db.scan_vault(&vault_root);
        let watcher = VaultWatcher::start(&vault_root).ok();

        let themes = load_all_themes(&vault_root);
        let hotkeys = load_hotkeys(&vault_root);
        let mut workspace = load_workspace_state(&vault_root);
        let mut plugins = PluginRegistry::with_builtins();
        plugins.load_state(&vault_root);

        let active_theme = themes
            .iter()
            .find(|t| t.name == workspace.active_theme)
            .cloned()
            .unwrap_or_else(GraphiteTheme::graphite_dark);
        let palette = ResolvedPalette::from_theme(
            &active_theme,
            workspace.accent_override.as_deref(),
            workspace.font_size,
        );
        install_system_fonts(&cc.egui_ctx);
        palette.apply_to_ctx(&cc.egui_ctx);

        let accent_c = palette.accent;
        let accent_picker_rgb = [
            accent_c.r() as f32 / 255.0,
            accent_c.g() as f32 / 255.0,
            accent_c.b() as f32 / 255.0,
        ];

        let notes = db.list_notes().unwrap_or_default();
        let canvas_files = list_vault_canvas_files(&vault_root);
        let folders = list_vault_folders(&vault_root);
        let bookmarks: HashSet<String> = db.list_bookmarks().unwrap_or_default().into_iter().collect();
        let graph_data = db.get_graph_data().unwrap_or_default();

        // Filter stale open tabs (allow both .md and .canvas files)
        let mut valid_paths: HashSet<String> = notes.iter().map(|n| n.path.clone()).collect();
        valid_paths.extend(canvas_files.iter().cloned());
        workspace.open_tabs.retain(|t| valid_paths.contains(t));
        if workspace.open_tabs.is_empty() {
            if let Some(first) = notes
                .iter()
                .find(|n| n.path == "Welcome.md")
                .or_else(|| notes.first())
            {
                workspace.open_tabs.push(first.path.clone());
                workspace.active_tab = Some(first.path.clone());
            }
        } else if workspace.active_tab.as_ref().is_none_or(|t| !valid_paths.contains(t)) {
            workspace.active_tab = workspace.open_tabs.first().cloned();
        }

        let nav_history: Vec<String> = workspace.active_tab.clone().into_iter().collect();
        let open_folders: HashSet<String> = folders.iter().cloned().collect();

        let mut app = Self {
            vault_root,
            db,
            watcher,
            themes,
            hotkeys,
            workspace,
            palette,
            plugins,
            notes,
            canvas_files,
            canvas_docs: BTreeMap::new(),
            canvas_state: CanvasViewState::default(),
            folders,
            bookmarks,
            graph_data,
            graph_state: GraphCanvasState::default(),
            show_graph_view: false,
            left_tab: LeftTab::Files,
            right_tab: RightTab::Backlinks,
            sort_mode: SortMode::Alpha,
            search_query: String::new(),
            search_path_filter: String::new(),
            search_tag_filter: String::new(),
            search_hits: Vec::new(),
            new_note_name: String::new(),
            new_folder_name: String::new(),
            creating_note: false,
            creating_folder: false,
            renaming_path: None,
            rename_buf: String::new(),
            editor_mode: EditorMode::Edit,
            buffers: BTreeMap::new(),
            title_edit_buf: String::new(),
            props_expanded: true,
            new_prop_key: String::new(),
            new_prop_val: String::new(),
            autocomplete_kind: None,
            autocomplete_filter: String::new(),
            status_message: "Vault ready".to_string(),
            status_time: Instant::now(),
            dirty_paths: HashSet::new(),
            last_edit_save: None,
            modal: ModalKind::None,
            settings_tab: SettingsTab::Appearance,
            switcher_query: String::new(),
            switcher_idx: 0,
            command_query: String::new(),
            command_idx: 0,
            accent_picker_rgb,
            workspace_dirty: false,
            nav_history,
            nav_index: 0,
            folders_expanded: true,
            readable_line_length: true,
            open_folders,
            editor_cursor_line: None,
            pending_outline_line: None,
            linked_mentions_open: true,
            unlinked_mentions_open: true,
        };

        app.graph_state.sync_data(&app.graph_data);
        if let Some(active) = app.workspace.active_tab.clone() {
            app.load_buffer(&active);
            app.title_edit_buf = note_stem(&active).to_string();
        }
        if let Some(split) = app.workspace.split_tab.clone() {
            app.load_buffer(&split);
        }
        app.run_search();
        app
    }

    fn set_status(&mut self, msg: impl Into<String>) {
        self.status_message = msg.into();
        self.status_time = Instant::now();
    }

    fn active_theme(&self) -> GraphiteTheme {
        self.themes
            .iter()
            .find(|t| t.name == self.workspace.active_theme)
            .cloned()
            .unwrap_or_else(GraphiteTheme::graphite_dark)
    }

    fn reapply_theme(&mut self, ctx: &egui::Context) {
        let theme = self.active_theme();
        self.palette = ResolvedPalette::from_theme(
            &theme,
            self.workspace.accent_override.as_deref(),
            self.workspace.font_size,
        );
        self.palette.apply_to_ctx(ctx);
    }

    fn reload_themes(&mut self, ctx: &egui::Context) {
        let _ = ensure_default_configs(&self.vault_root);
        self.themes = load_all_themes(&self.vault_root);
        self.hotkeys = load_hotkeys(&self.vault_root);
        self.reapply_theme(ctx);
        self.set_status(format!("Reloaded {} TOML themes", self.themes.len()));
    }

    fn refresh_index_cache(&mut self) {
        self.notes = self.db.list_notes().unwrap_or_default();
        self.canvas_files = list_vault_canvas_files(&self.vault_root);
        self.folders = list_vault_folders(&self.vault_root);
        self.bookmarks = self
            .db
            .list_bookmarks()
            .unwrap_or_default()
            .into_iter()
            .collect();
        self.graph_data = self.db.get_graph_data().unwrap_or_default();
        self.graph_state.sync_data(&self.graph_data);
        self.run_search();
    }

    fn load_buffer(&mut self, rel_path: &str) {
        let full = self.vault_root.join(rel_path);
        if let Ok(content) = fs::read_to_string(full) {
            if rel_path.ends_with(".canvas") {
                self.canvas_docs
                    .insert(rel_path.to_string(), parse_canvas_document(&content));
            }
            self.buffers.insert(rel_path.to_string(), content);
        }
    }

    fn open_note(&mut self, rel_path: &str) {
        if !self.buffers.contains_key(rel_path) {
            self.load_buffer(rel_path);
        }
        if !self.workspace.open_tabs.iter().any(|t| t == rel_path) {
            self.workspace.open_tabs.push(rel_path.to_string());
        }
        if self.workspace.active_tab.as_deref() != Some(rel_path) {
            if !self.nav_history.is_empty() && self.nav_index + 1 < self.nav_history.len() {
                self.nav_history.truncate(self.nav_index + 1);
            }
            if self.nav_history.last().map(String::as_str) != Some(rel_path) {
                self.nav_history.push(rel_path.to_string());
                self.nav_index = self.nav_history.len() - 1;
            }
        }
        self.workspace.active_tab = Some(rel_path.to_string());
        self.title_edit_buf = note_stem(rel_path).to_string();
        self.show_graph_view = false;
        self.workspace_dirty = true;
    }

    fn navigate_back(&mut self) {
        if self.nav_index > 0 {
            self.nav_index -= 1;
            let target = self.nav_history[self.nav_index].clone();
            if !self.buffers.contains_key(&target) {
                self.load_buffer(&target);
            }
            self.workspace.active_tab = Some(target.clone());
            self.title_edit_buf = note_stem(&target).to_string();
            self.show_graph_view = false;
        }
    }

    fn navigate_forward(&mut self) {
        if self.nav_index + 1 < self.nav_history.len() {
            self.nav_index += 1;
            let target = self.nav_history[self.nav_index].clone();
            if !self.buffers.contains_key(&target) {
                self.load_buffer(&target);
            }
            self.workspace.active_tab = Some(target.clone());
            self.title_edit_buf = note_stem(&target).to_string();
            self.show_graph_view = false;
        }
    }

    fn open_or_create_by_link(&mut self, target: &str) {
        let clean = target.trim();
        if clean.is_empty() {
            return;
        }
        if clean.ends_with(".canvas") && self.vault_root.join(clean).exists() {
            self.open_note(clean);
            return;
        }
        if let Ok(Some(resolved)) = self.db.resolve_wikilink(clean) {
            self.open_note(&resolved);
            return;
        }
        let rel = if clean.ends_with(".md") {
            clean.to_string()
        } else {
            format!("{clean}.md")
        };
        let title = note_stem(&rel);
        let initial = format!("# {title}\n\n");
        if create_note(&self.vault_root, &rel, &initial).is_ok() {
            let _ = self.db.upsert_note(&rel, &initial, now_secs());
            self.refresh_index_cache();
            self.open_note(&rel);
            self.set_status(format!("Created {rel}"));
        } else if self.vault_root.join(&rel).exists() {
            self.open_note(&rel);
        }
    }

    fn save_note_immediately(&mut self, rel_path: &str) {
        let Some(content) = self.buffers.get(rel_path).cloned() else {
            return;
        };
        let full = self.vault_root.join(rel_path);
        if let Err(err) = atomic_write(&full, &content) {
            self.set_status(format!("Save error: {err}"));
            return;
        }
        let _ = self.db.upsert_note(rel_path, &content, now_secs());
        self.dirty_paths.remove(rel_path);
        self.refresh_index_cache();
    }

    fn flush_dirty_buffers(&mut self, force: bool) {
        if self.dirty_paths.is_empty() {
            return;
        }
        let should_save = force
            || self
                .last_edit_save
                .is_some_and(|t| t.elapsed().as_millis() >= 260);
        if !should_save {
            return;
        }
        let paths: Vec<String> = self.dirty_paths.iter().cloned().collect();
        for p in paths {
            self.save_note_immediately(&p);
        }
        self.last_edit_save = None;
    }

    fn open_daily_note(&mut self) {
        let date_str = Local::now()
            .format(&self.workspace.daily_date_format)
            .to_string();
        let folder = self.workspace.daily_notes_folder.trim_matches('/');
        let rel = if folder.is_empty() {
            format!("{date_str}.md")
        } else {
            format!("{folder}/{date_str}.md")
        };
        if !self.vault_root.join(&rel).exists() {
            let content = format!(
                "---\ndate: \"{date_str}\"\ntags: [daily]\n---\n# {date_str}\n\n## Focus\n- TODO [#A] \n\n## Notes\n- \n"
            );
            if create_note(&self.vault_root, &rel, &content).is_ok() {
                let _ = self.db.upsert_note(&rel, &content, now_secs());
                self.refresh_index_cache();
                self.set_status(format!("Created daily note {rel}"));
            }
        }
        self.open_note(&rel);
    }

    fn switch_vault(&mut self, new_root: PathBuf, ctx: &egui::Context) {
        self.flush_dirty_buffers(true);
        let _ = save_workspace_state(&self.vault_root, &self.workspace);

        let _ = ensure_sample_vault(&new_root);
        let _ = ensure_default_configs(&new_root);
        let db_path = new_root.join(".vault").join("index.db");
        let mut db = VaultIndexDb::open(&db_path)
            .unwrap_or_else(|_| VaultIndexDb::open_in_memory().expect("sqlite"));
        let _ = db.scan_vault(&new_root);
        self.watcher = VaultWatcher::start(&new_root).ok();

        self.vault_root = new_root;
        self.db = db;
        self.themes = load_all_themes(&self.vault_root);
        self.hotkeys = load_hotkeys(&self.vault_root);
        self.workspace = load_workspace_state(&self.vault_root);
        self.plugins.load_state(&self.vault_root);
        self.buffers.clear();
        self.canvas_docs.clear();
        self.dirty_paths.clear();
        self.reapply_theme(ctx);
        self.refresh_index_cache();
        self.open_folders = self.folders.iter().cloned().collect();
        self.folders_expanded = true;

        if let Some(first) = self.notes.first().map(|n| n.path.clone()) {
            self.open_note(&first);
        } else {
            self.workspace.active_tab = None;
            self.workspace.open_tabs.clear();
        }
        self.set_status(format!("Opened vault: {}", self.vault_name()));
    }

    fn vault_name(&self) -> String {
        self.vault_root
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("GraphiteVault")
            .to_string()
    }

    fn run_search(&mut self) {
        self.search_hits = self
            .db
            .search_fts(
                &self.search_query,
                Some(&self.search_path_filter),
                Some(&self.search_tag_filter),
            )
            .unwrap_or_default();
    }

    fn poll_watcher(&mut self, ctx: &egui::Context) {
        let mut changed_md = false;
        let mut changed_toml = false;
        let mut reload_buffers: Vec<String> = Vec::new();
        if let Some(watcher) = &self.watcher {
            while let Ok(event) = watcher.rx.try_recv() {
                match event {
                    VaultEvent::FilesChanged(paths) => {
                        for p in paths {
                            if p.extension().and_then(|s| s.to_str()) == Some("toml") {
                                changed_toml = true;
                            } else {
                                let _ = self.db.reindex_single_file(&self.vault_root, &p);
                                if let Ok(rel) = p.strip_prefix(&self.vault_root) {
                                    let rel_s = rel.to_string_lossy().replace('\\', "/");
                                    if !self.dirty_paths.contains(&rel_s)
                                        && self.buffers.contains_key(&rel_s)
                                    {
                                        reload_buffers.push(rel_s);
                                    }
                                }
                                changed_md = true;
                            }
                        }
                    }
                    VaultEvent::RescanNeeded => {
                        let _ = self.db.scan_vault(&self.vault_root);
                        changed_md = true;
                    }
                    VaultEvent::Reindexed(_) => {
                        changed_md = true;
                    }
                }
            }
        }
        for rel_s in reload_buffers {
            self.load_buffer(&rel_s);
        }
        if changed_md {
            self.refresh_index_cache();
        }
        if changed_toml {
            self.reload_themes(ctx);
        }
    }

    fn handle_shortcuts(&mut self, ctx: &egui::Context) {
        let (
            ctrl_o,
            ctrl_p,
            ctrl_g,
            ctrl_d,
            ctrl_n,
            ctrl_t,
            ctrl_w,
            ctrl_tab,
            ctrl_backslash,
            ctrl_e,
            ctrl_b,
            ctrl_comma,
            ctrl_shift_f,
            esc,
        ) = ctx.input(|i| {
            let cmd = i.modifiers.command || i.modifiers.ctrl;
            (
                cmd && !i.modifiers.shift && i.key_pressed(Key::O),
                cmd && !i.modifiers.shift && i.key_pressed(Key::P),
                cmd && !i.modifiers.shift && i.key_pressed(Key::G),
                cmd && !i.modifiers.shift && i.key_pressed(Key::D),
                cmd && !i.modifiers.shift && i.key_pressed(Key::N),
                cmd && !i.modifiers.shift && i.key_pressed(Key::T),
                cmd && !i.modifiers.shift && i.key_pressed(Key::W),
                cmd && i.key_pressed(Key::Tab),
                cmd && i.key_pressed(Key::Backslash),
                cmd && !i.modifiers.shift && i.key_pressed(Key::E),
                cmd && !i.modifiers.shift && i.key_pressed(Key::B),
                cmd && i.key_pressed(Key::Comma),
                cmd && i.modifiers.shift && i.key_pressed(Key::F),
                i.key_pressed(Key::Escape),
            )
        });

        if esc {
            if self.modal != ModalKind::None {
                self.modal = ModalKind::None;
            } else if self.autocomplete_kind.is_some() {
                self.autocomplete_kind = None;
            } else if self.renaming_path.is_some() {
                self.renaming_path = None;
            }
        }
        if ctrl_o {
            self.execute_command(CommandId::QuickSwitcher, ctx);
        }
        if ctrl_p {
            self.modal = ModalKind::CommandPalette;
            self.command_query.clear();
            self.command_idx = 0;
        }
        if ctrl_g {
            self.execute_command(CommandId::ToggleGraph, ctx);
        }
        if ctrl_d {
            self.execute_command(CommandId::DailyNote, ctx);
        }
        if ctrl_n {
            self.execute_command(CommandId::NewNote, ctx);
        }
        if ctrl_t {
            self.execute_command(CommandId::NewTab, ctx);
        }
        if ctrl_w {
            self.execute_command(CommandId::CloseTab, ctx);
        }
        if ctrl_tab {
            self.execute_command(CommandId::CycleTab, ctx);
        }
        if ctrl_backslash {
            self.execute_command(CommandId::ToggleSplitPane, ctx);
        }
        if ctrl_e {
            self.execute_command(CommandId::ToggleMode, ctx);
        }
        if ctrl_b {
            self.execute_command(CommandId::ToggleLeftSidebar, ctx);
        }
        if ctrl_comma {
            self.execute_command(CommandId::OpenSettings, ctx);
        }
        if ctrl_shift_f {
            self.workspace.left_sidebar_open = true;
            self.left_tab = LeftTab::Search;
            self.workspace_dirty = true;
        }
    }

    fn execute_command(&mut self, id: CommandId, ctx: &egui::Context) {
        match id {
            CommandId::QuickSwitcher => {
                self.modal = ModalKind::QuickSwitcher;
                self.switcher_query.clear();
                self.switcher_idx = 0;
            }
            CommandId::ToggleGraph => {
                self.show_graph_view = !self.show_graph_view;
            }
            CommandId::DailyNote => self.open_daily_note(),
            CommandId::NewNote => {
                self.workspace.left_sidebar_open = true;
                self.left_tab = LeftTab::Files;
                self.creating_note = true;
                self.new_note_name.clear();
            }
            CommandId::NewTab => {
                let mut idx = 1;
                let mut rel = "Untitled.md".to_string();
                while self.vault_root.join(&rel).exists() {
                    idx += 1;
                    rel = format!("Untitled {idx}.md");
                }
                let content = format!("# {}\n\n", note_stem(&rel));
                if create_note(&self.vault_root, &rel, &content).is_ok() {
                    let _ = self.db.upsert_note(&rel, &content, now_secs());
                    self.refresh_index_cache();
                    self.open_note(&rel);
                    self.set_status(format!("Created {rel}"));
                }
            }
            CommandId::CloseTab => {
                if let Some(active) = self.workspace.active_tab.clone() {
                    self.flush_dirty_buffers(true);
                    self.workspace.open_tabs.retain(|x| x != &active);
                    self.workspace.active_tab = self.workspace.open_tabs.first().cloned();
                    if let Some(ref next) = self.workspace.active_tab {
                        self.title_edit_buf = note_stem(next).to_string();
                    }
                    self.workspace_dirty = true;
                }
            }
            CommandId::CycleTab => {
                if self.workspace.open_tabs.len() > 1 {
                    let cur = self
                        .workspace
                        .active_tab
                        .as_deref()
                        .and_then(|a| self.workspace.open_tabs.iter().position(|t| t == a))
                        .unwrap_or(0);
                    let next = (cur + 1) % self.workspace.open_tabs.len();
                    let path = self.workspace.open_tabs[next].clone();
                    self.open_note(&path);
                }
            }
            CommandId::NewFolder => {
                self.workspace.left_sidebar_open = true;
                self.left_tab = LeftTab::Files;
                self.creating_folder = true;
                self.new_folder_name.clear();
            }
            CommandId::ToggleMode => {
                self.editor_mode = match self.editor_mode {
                    EditorMode::Edit => EditorMode::Read,
                    EditorMode::Split => EditorMode::Edit,
                    EditorMode::Read => EditorMode::Edit,
                };
            }
            CommandId::ToggleSplitPane => {
                if self.workspace.split_tab.is_some() {
                    self.workspace.split_tab = None;
                } else {
                    let other = self
                        .notes
                        .iter()
                        .find(|n| Some(&n.path) != self.workspace.active_tab.as_ref())
                        .map(|n| n.path.clone());
                    if let Some(p) = other {
                        self.load_buffer(&p);
                        self.workspace.split_tab = Some(p);
                    }
                }
                self.workspace_dirty = true;
            }
            CommandId::CycleTask => {
                if let Some(active) = self.workspace.active_tab.clone() {
                    self.apply_line_transform(&active, 0, cycle_task_keyword_on_line);
                }
            }
            CommandId::ToggleLeftSidebar => {
                self.workspace.left_sidebar_open = !self.workspace.left_sidebar_open;
                self.workspace_dirty = true;
            }
            CommandId::ToggleRightSidebar => {
                self.workspace.right_sidebar_open = !self.workspace.right_sidebar_open;
                self.workspace_dirty = true;
            }
            CommandId::OpenVault => {
                if let Some(dir) = rfd::FileDialog::new().pick_folder() {
                    self.switch_vault(dir, ctx);
                }
            }
            CommandId::ReloadThemes => self.reload_themes(ctx),
            CommandId::OpenSettings => {
                self.modal = ModalKind::Settings;
            }
        }
    }

    fn apply_line_transform(
        &mut self,
        rel_path: &str,
        target_line: usize,
        transform: impl Fn(&str) -> String,
    ) {
        if let Some(buf) = self.buffers.get_mut(rel_path) {
            let mut lines: Vec<String> = buf.split('\n').map(String::from).collect();
            if target_line < lines.len() {
                lines[target_line] = transform(&lines[target_line]);
                *buf = lines.join("\n");
                self.save_note_immediately(rel_path);
            }
        }
    }

    fn toggle_checkbox_line(&mut self, rel_path: &str, target_line: usize) {
        self.apply_line_transform(rel_path, target_line, |line| {
            if line.contains("[ ] ") {
                line.replacen("[ ] ", "[x] ", 1)
            } else if line.contains("[x] ") {
                line.replacen("[x] ", "[ ] ", 1)
            } else if line.contains("[X] ") {
                line.replacen("[X] ", "[ ] ", 1)
            } else {
                line.to_string()
            }
        });
    }

    fn commit_rename(&mut self, old_rel: &str, new_input: &str) {
        let trimmed = new_input.trim();
        if trimmed.is_empty() {
            self.renaming_path = None;
            return;
        }
        let new_rel = if trimmed.contains('/') {
            trimmed.to_string()
        } else if let Some((dir, _)) = old_rel.rsplit_once('/') {
            format!("{dir}/{trimmed}")
        } else {
            trimmed.to_string()
        };

        match rename_note_and_update_links(&self.vault_root, old_rel, &new_rel) {
            Ok(report) => {
                let updated = report.new_rel_path.clone();
                if let Some(content) = self.buffers.remove(old_rel) {
                    self.buffers.insert(updated.clone(), content);
                }
                for tab in &mut self.workspace.open_tabs {
                    if tab == old_rel {
                        *tab = updated.clone();
                    }
                }
                if self.workspace.active_tab.as_deref() == Some(old_rel) {
                    self.workspace.active_tab = Some(updated.clone());
                    self.title_edit_buf = note_stem(&updated).to_string();
                }
                if self.workspace.split_tab.as_deref() == Some(old_rel) {
                    self.workspace.split_tab = Some(updated.clone());
                }
                let _ = self.db.remove_note(old_rel);
                if let Ok(text) = fs::read_to_string(self.vault_root.join(&updated)) {
                    let _ = self.db.upsert_note(&updated, &text, now_secs());
                }
                for uf in &report.updated_files {
                    if let Ok(text) = fs::read_to_string(self.vault_root.join(uf)) {
                        let _ = self.db.upsert_note(uf, &text, now_secs());
                        if self.buffers.contains_key(uf) {
                            self.buffers.insert(uf.clone(), text);
                        }
                    }
                }
                self.refresh_index_cache();
                self.workspace_dirty = true;
                self.set_status(format!(
                    "Renamed to {} ({} links updated)",
                    note_stem(&updated),
                    report.rewritten_links
                ));
            }
            Err(err) => self.set_status(format!("Rename failed: {err}")),
        }
        self.renaming_path = None;
    }

    fn show_ribbon(&mut self, ctx: &egui::Context) {
        SidePanel::left("ribbon")
            .exact_width(44.0)
            .resizable(false)
            .frame(
                Frame::new()
                    .fill(self.palette.ribbon)
                    .inner_margin(Margin::symmetric(6, 8)),
            )
            .show(ctx, |ui| {
                let panel_rect = ui.max_rect();
                ui.vertical_centered(|ui| {
                    ui.spacing_mut().item_spacing.y = 4.0;
                    // 1. Quick Switcher (Ctrl+O)
                    if icon_button(
                        ui,
                        Icon::QuickSwitcher,
                        32.0,
                        17.0,
                        self.modal == ModalKind::QuickSwitcher,
                        "Quick Switcher (Ctrl+O)",
                        &self.palette,
                    )
                    .clicked()
                    {
                        self.execute_command(CommandId::QuickSwitcher, ctx);
                    }
                    // 2. Global Graph View (Ctrl+G)
                    if icon_button(
                        ui,
                        Icon::GraphView,
                        32.0,
                        17.0,
                        self.show_graph_view,
                        "Global Graph View (Ctrl+G)",
                        &self.palette,
                    )
                    .clicked()
                    {
                        self.execute_command(CommandId::ToggleGraph, ctx);
                    }
                    // 3. New Canvas
                    let canvas_active = self
                        .workspace
                        .active_tab
                        .as_deref()
                        .is_some_and(|t| t.ends_with(".canvas"));
                    if icon_button(
                        ui,
                        Icon::Canvas,
                        32.0,
                        17.0,
                        canvas_active,
                        "Open / Create Canvas Board",
                        &self.palette,
                    )
                    .clicked()
                    {
                        if let Some(first) = self.canvas_files.first().cloned() {
                            self.open_note(&first);
                        } else if create_canvas(
                            &self.vault_root,
                            "Board 1.canvas",
                            &starter_canvas_json(),
                        )
                        .is_ok()
                        {
                            self.refresh_index_cache();
                            self.open_note("Board 1.canvas");
                        }
                    }
                    // 4. Open Today's Daily Note (Ctrl+D)
                    if icon_button(
                        ui,
                        Icon::DailyNote,
                        32.0,
                        17.0,
                        false,
                        "Open Today's Daily Note (Ctrl+D)",
                        &self.palette,
                    )
                    .clicked()
                    {
                        self.execute_command(CommandId::DailyNote, ctx);
                    }
                    // 5. Insert Template
                    if icon_button(
                        ui,
                        Icon::Sparkle,
                        32.0,
                        16.0,
                        false,
                        "Insert Template",
                        &self.palette,
                    )
                    .clicked()
                    {
                        if let Some(active) = self.workspace.active_tab.clone() {
                            if !active.ends_with(".canvas") {
                                let tpl = fs::read_to_string(
                                    self.vault_root.join("Templates/Daily Template.md"),
                                )
                                .unwrap_or_else(|_| {
                                    "\n## Focus\n- TODO [#A] \n\n## Notes\n- \n".to_string()
                                });
                                let entry = self.buffers.entry(active.clone()).or_default();
                                entry.push_str(&format!("\n{tpl}"));
                                self.save_note_immediately(&active);
                                self.set_status("Inserted template");
                            }
                        }
                    }
                    // 6. Command Palette (Ctrl+P)
                    if icon_button(
                        ui,
                        Icon::CommandPalette,
                        32.0,
                        17.0,
                        self.modal == ModalKind::CommandPalette,
                        "Command Palette (Ctrl+P)",
                        &self.palette,
                    )
                    .clicked()
                    {
                        self.modal = ModalKind::CommandPalette;
                        self.command_query.clear();
                        self.command_idx = 0;
                    }
                    let plugin_actions = self.plugins.enabled_ribbon_actions();
                    for act in plugin_actions {
                        if ribbon_btn(ui, &act.glyph, &act.tooltip, false, &self.palette) {
                            self.run_plugin_command(&act.plugin_id, &act.command_id);
                        }
                    }

                    // Bottom-pinned stack: Vault Switcher (GraphiteLogo) + Settings
                    ui.with_layout(egui::Layout::bottom_up(egui::Align::Center), |ui| {
                        ui.spacing_mut().item_spacing.y = 4.0;
                        if icon_button(
                            ui,
                            Icon::Settings,
                            32.0,
                            17.0,
                            self.modal == ModalKind::Settings,
                            "Settings (Ctrl+,)",
                            &self.palette,
                        )
                        .clicked()
                        {
                            self.execute_command(CommandId::OpenSettings, ctx);
                        }
                        if icon_button(
                            ui,
                            Icon::GraphiteLogo,
                            32.0,
                            19.0,
                            false,
                            "Switch Vault Folder",
                            &self.palette,
                        )
                        .clicked()
                        {
                            self.execute_command(CommandId::OpenVault, ctx);
                        }
                    });
                });
                // Crisp 1px right hairline edge
                ui.painter().line_segment(
                    [
                        egui::pos2(panel_rect.right() + 5.5, panel_rect.top() - 8.0),
                        egui::pos2(panel_rect.right() + 5.5, panel_rect.bottom() + 8.0),
                    ],
                    Stroke::new(1.0_f32, self.palette.border),
                );
            });
    }

    fn show_left_sidebar(&mut self, ctx: &egui::Context) {
        if !self.workspace.left_sidebar_open {
            return;
        }
        let panel = SidePanel::left("left_sidebar")
            .default_width(self.workspace.left_sidebar_width)
            .width_range(180.0..=420.0)
            .resizable(true)
            .frame(Frame::NONE.fill(self.palette.bg_secondary))
            .show(ctx, |ui| {
                let outer = ui.max_rect();

                // Top 36px centered icon-only tab strip
                Frame::new()
                    .fill(self.palette.bg_secondary)
                    .inner_margin(Margin::symmetric(8, 4))
                    .show(ui, |ui| {
                        ui.set_min_height(28.0);
                        ui.horizontal(|ui| {
                            let group_w = 28.0 * 3.0 + 4.0 * 2.0;
                            let pad = ((ui.available_width() - group_w) * 0.5).max(0.0);
                            ui.add_space(pad);
                            ui.spacing_mut().item_spacing.x = 4.0;
                            for (tab, icon, tip) in [
                                (LeftTab::Files, Icon::FileExplorer, "File Explorer"),
                                (LeftTab::Search, Icon::Search, "Global Search (Ctrl+Shift+F)"),
                                (LeftTab::Bookmarks, Icon::Bookmarks, "Bookmarks"),
                            ] {
                                if icon_button(
                                    ui,
                                    icon,
                                    28.0,
                                    16.0,
                                    self.left_tab == tab,
                                    tip,
                                    &self.palette,
                                )
                                .clicked()
                                {
                                    self.left_tab = tab;
                                }
                            }
                        });
                    });
                let tab_div = ui.available_rect_before_wrap();
                ui.painter().line_segment(
                    [egui::pos2(outer.left(), tab_div.top()), egui::pos2(outer.right(), tab_div.top())],
                    Stroke::new(1.0_f32, self.palette.border),
                );

                // Reserve 32px at bottom for vault switcher footer bar
                let body_h = (ui.available_height() - 33.0).max(100.0);
                Frame::new()
                    .fill(self.palette.bg_secondary)
                    .inner_margin(Margin::symmetric(8, 8))
                    .show(ui, |ui| {
                        ui.allocate_ui(egui::vec2(ui.available_width(), body_h - 16.0), |ui| {
                            match self.left_tab {
                                LeftTab::Files => self.show_file_explorer(ui),
                                LeftTab::Search => self.show_global_search(ui),
                                LeftTab::Bookmarks => self.show_bookmarks(ui),
                            }
                        });
                    });

                // Bottom 32px vault switcher bar with 1px top hairline
                let foot_div = ui.available_rect_before_wrap();
                ui.painter().line_segment(
                    [egui::pos2(outer.left(), foot_div.top()), egui::pos2(outer.right(), foot_div.top())],
                    Stroke::new(1.0_f32, self.palette.border),
                );
                Frame::new()
                    .fill(self.palette.bg_secondary)
                    .inner_margin(Margin::symmetric(8, 4))
                    .show(ui, |ui| {
                        ui.set_min_height(24.0);
                        let vname = self.vault_name();
                        let (row_r, resp) = ui.allocate_exact_size(
                            egui::vec2(ui.available_width(), 24.0),
                            egui::Sense::click(),
                        );
                        if resp.hovered() {
                            ui.painter().rect_filled(row_r, CornerRadius::same(6), self.palette.elevated);
                        }
                        let logo_r = egui::Rect::from_center_size(
                            egui::pos2(row_r.left() + 12.0, row_r.center().y),
                            egui::vec2(14.0, 14.0),
                        );
                        paint_graphite_logo(ui.painter(), logo_r, &self.palette, resp.hovered());
                        ui.painter().text(
                            egui::pos2(row_r.left() + 26.0, row_r.center().y),
                            egui::Align2::LEFT_CENTER,
                            vname,
                            FontId::proportional(13.0),
                            if resp.hovered() {
                                self.palette.text
                            } else {
                                self.palette.text_secondary
                            },
                        );
                        if resp.on_hover_text("Click to switch vault folder").clicked() {
                            self.execute_command(CommandId::OpenVault, ctx);
                        }
                    });

                // Crisp 1px right hairline edge
                ui.painter().line_segment(
                    [egui::pos2(outer.right() - 0.5, outer.top()), egui::pos2(outer.right() - 0.5, outer.bottom())],
                    Stroke::new(1.0_f32, self.palette.border),
                );
            });
        self.workspace.left_sidebar_width = panel.response.rect.width();
    }

    fn show_file_explorer(&mut self, ui: &mut Ui) {
        // Compact 28px action bar: New Note, New Folder, New Canvas, Sort, Collapse All
        ui.horizontal(|ui| {
            ui.set_min_height(28.0);
            let group_w = 26.0 * 5.0 + 4.0 * 4.0;
            let pad = ((ui.available_width() - group_w) * 0.5).max(0.0);
            ui.add_space(pad);
            ui.spacing_mut().item_spacing.x = 4.0;
            if icon_button(ui, Icon::NewNote, 26.0, 15.0, self.creating_note, "New Note (Ctrl+N)", &self.palette).clicked() {
                self.creating_note = !self.creating_note;
                self.creating_folder = false;
                self.new_note_name.clear();
            }
            if icon_button(ui, Icon::NewFolder, 26.0, 15.0, self.creating_folder, "New Folder", &self.palette).clicked() {
                self.creating_folder = !self.creating_folder;
                self.creating_note = false;
                self.new_folder_name.clear();
            }
            if icon_button(ui, Icon::Canvas, 26.0, 14.5, false, "New Canvas Board", &self.palette).clicked() {
                let mut idx = self.canvas_files.len() + 1;
                let mut rel = format!("Board {idx}.canvas");
                while self.vault_root.join(&rel).exists() {
                    idx += 1;
                    rel = format!("Board {idx}.canvas");
                }
                if create_canvas(&self.vault_root, &rel, &starter_canvas_json()).is_ok() {
                    self.refresh_index_cache();
                    self.open_note(&rel);
                    self.set_status(format!("Created {rel}"));
                }
            }
            let sort_tip = match self.sort_mode {
                SortMode::Alpha => "Sort: A–Z (click for Modified)",
                SortMode::Modified => "Sort: Modified (click for A–Z)",
            };
            if icon_button(ui, Icon::Sort, 26.0, 15.0, self.sort_mode == SortMode::Modified, sort_tip, &self.palette).clicked() {
                self.sort_mode = match self.sort_mode {
                    SortMode::Alpha => SortMode::Modified,
                    SortMode::Modified => SortMode::Alpha,
                };
            }
            let col_icon = if self.folders_expanded {
                Icon::CollapseAll
            } else {
                Icon::ExpandAll
            };
            let col_tip = if self.folders_expanded {
                "Collapse all folders"
            } else {
                "Expand all folders"
            };
            if icon_button(ui, col_icon, 26.0, 15.0, false, col_tip, &self.palette).clicked() {
                self.folders_expanded = !self.folders_expanded;
                if self.folders_expanded {
                    self.open_folders = self.folders.iter().cloned().collect();
                } else {
                    self.open_folders.clear();
                }
            }
        });
        ui.add_space(4.0);

        if self.creating_note {
            ui.horizontal(|ui| {
                let resp = ui.add(
                    TextEdit::singleline(&mut self.new_note_name)
                        .hint_text("Folder/Note name")
                        .desired_width((ui.available_width() - 48.0).max(100.0)),
                );
                if (resp.lost_focus() && ui.input(|i| i.key_pressed(Key::Enter)))
                    || ui.small_button("Add").clicked()
                {
                    let name = self.new_note_name.trim().to_string();
                    if !name.is_empty() {
                        let rel = if name.ends_with(".md") {
                            name
                        } else {
                            format!("{name}.md")
                        };
                        let content = format!("# {}\n\n", note_stem(&rel));
                        match create_note(&self.vault_root, &rel, &content) {
                            Ok(_) => {
                                let _ = self.db.upsert_note(&rel, &content, now_secs());
                                self.refresh_index_cache();
                                if let Some((parent, _)) = rel.rsplit_once('/') {
                                    self.open_folders.insert(parent.to_string());
                                }
                                self.open_note(&rel);
                                self.creating_note = false;
                            }
                            Err(e) => self.set_status(format!("Create failed: {e}")),
                        }
                    }
                }
            });
        }

        if self.creating_folder {
            ui.horizontal(|ui| {
                let resp = ui.add(
                    TextEdit::singleline(&mut self.new_folder_name)
                        .hint_text("Folder name")
                        .desired_width((ui.available_width() - 48.0).max(100.0)),
                );
                if (resp.lost_focus() && ui.input(|i| i.key_pressed(Key::Enter)))
                    || ui.small_button("Add").clicked()
                {
                    let name = self.new_folder_name.trim().to_string();
                    if !name.is_empty() {
                        if let Err(e) = create_folder(&self.vault_root, &name) {
                            self.set_status(format!("Folder error: {e}"));
                        } else {
                            self.folders = list_vault_folders(&self.vault_root);
                            self.open_folders.insert(name);
                            self.creating_folder = false;
                        }
                    }
                }
            });
        }

        ui.add_space(4.0);

        let mut notes_sorted = self.notes.clone();
        match self.sort_mode {
            SortMode::Alpha => notes_sorted.sort_by_key(|a| a.path.to_lowercase()),
            SortMode::Modified => notes_sorted.sort_by_key(|a| std::cmp::Reverse(a.mtime)),
        }

        let mut pending_open: Option<String> = None;
        let mut pending_open_split: Option<String> = None;
        let mut pending_delete: Option<String> = None;
        let mut pending_export: Option<String> = None;
        let mut pending_move: Option<(String, String)> = None;
        let mut pending_rename_commit: Option<(String, String)> = None;
        let mut pending_new_in_folder: Option<String> = None;
        let mut pending_bookmark: Option<String> = None;
        let all_folders = self.folders.clone();

        ScrollArea::vertical().id_salt("file_tree_scroll").show(ui, |ui| {
            // Recursive folder tree supporting arbitrary nesting depth
            let top_folders: Vec<String> = all_folders
                .iter()
                .filter(|f| !f.contains('/'))
                .cloned()
                .collect();
            for folder in &top_folders {
                self.render_folder_node(
                    ui,
                    folder,
                    0,
                    &all_folders,
                    &notes_sorted,
                    &mut pending_open,
                    &mut pending_open_split,
                    &mut pending_delete,
                    &mut pending_export,
                    &mut pending_move,
                    &mut pending_rename_commit,
                    &mut pending_new_in_folder,
                    &mut pending_bookmark,
                );
            }

            // Root-level notes
            for n in notes_sorted.iter().filter(|n| !n.path.contains('/')) {
                self.render_note_row(
                    ui,
                    n,
                    &all_folders,
                    &mut pending_open,
                    &mut pending_open_split,
                    &mut pending_delete,
                    &mut pending_export,
                    &mut pending_move,
                    &mut pending_rename_commit,
                    &mut pending_bookmark,
                );
            }

            if !self.canvas_files.is_empty() {
                ui.add_space(8.0);
                let boards = self.canvas_files.clone();
                ui.label(
                    RichText::new("CANVAS")
                        .size(11.0)
                        .font(bold_font(11.0))
                        .color(self.palette.faint),
                );
                for board in boards {
                    let is_active = self.workspace.active_tab.as_deref() == Some(board.as_str());
                    let label = board
                        .rsplit('/')
                        .next()
                        .unwrap_or(&board)
                        .trim_end_matches(".canvas");
                    let (row_r, resp) = ui.allocate_exact_size(
                        egui::vec2(ui.available_width(), 24.0),
                        egui::Sense::click(),
                    );
                    if is_active {
                        ui.painter().rect_filled(row_r, CornerRadius::same(4), self.palette.active_item);
                        ui.painter().rect_filled(
                            egui::Rect::from_min_size(row_r.min + egui::vec2(0.0, 4.0), egui::vec2(2.0, row_r.height() - 8.0)),
                            CornerRadius::same(2),
                            self.palette.accent_bright,
                        );
                    } else if resp.hovered() {
                        ui.painter().rect_filled(row_r, CornerRadius::same(4), self.palette.elevated);
                    }
                    let icon_r = egui::Rect::from_center_size(
                        egui::pos2(row_r.left() + 12.0, row_r.center().y),
                        egui::vec2(13.0, 13.0),
                    );
                    paint_icon(
                        ui.painter(),
                        icon_r,
                        Icon::Canvas,
                        if is_active { self.palette.accent_bright } else { self.palette.faint },
                        1.3,
                    );
                    ui.painter().text(
                        egui::pos2(row_r.left() + 26.0, row_r.center().y),
                        egui::Align2::LEFT_CENTER,
                        label,
                        FontId::proportional(13.0),
                        if is_active { self.palette.text } else { self.palette.text_secondary },
                    );
                    if resp.clicked() {
                        pending_open = Some(board);
                    }
                }
            }
        });

        if let Some(folder) = pending_new_in_folder {
            self.creating_note = true;
            self.creating_folder = false;
            self.new_note_name = format!("{folder}/");
            self.open_folders.insert(folder);
        }
        if let Some((old_p, new_name)) = pending_rename_commit {
            self.commit_rename(&old_p, &new_name);
        }
        if let Some(p) = pending_open {
            self.open_note(&p);
        }
        if let Some(p) = pending_open_split {
            self.load_buffer(&p);
            self.workspace.split_tab = Some(p);
            self.workspace_dirty = true;
        }
        if let Some(p) = pending_bookmark {
            let _ = self.db.toggle_bookmark(&p);
            self.refresh_index_cache();
        }
        if let Some((p, folder)) = pending_move {
            if let Ok(report) = move_note(&self.vault_root, &p, &folder) {
                let _ = self.db.remove_note(&p);
                if let Ok(text) = fs::read_to_string(self.vault_root.join(&report.new_rel_path)) {
                    let _ = self.db.upsert_note(&report.new_rel_path, &text, now_secs());
                }
                if self.workspace.active_tab.as_deref() == Some(p.as_str()) {
                    self.workspace.active_tab = Some(report.new_rel_path.clone());
                    self.title_edit_buf = note_stem(&report.new_rel_path).to_string();
                }
                for tab in &mut self.workspace.open_tabs {
                    if *tab == p {
                        *tab = report.new_rel_path.clone();
                    }
                }
                self.workspace_dirty = true;
                self.refresh_index_cache();
                self.set_status(format!("Moved to {}", report.new_rel_path));
            }
        }
        if let Some(p) = pending_export {
            let suggested = p.rsplit('/').next().unwrap_or(&p);
            if let Some(dest) = rfd::FileDialog::new().set_file_name(suggested).save_file() {
                match export_single_file(&self.vault_root, &p, &dest) {
                    Ok(_) => self.set_status(format!("Exported {suggested}")),
                    Err(e) => self.set_status(format!("Export failed: {e}")),
                }
            }
        }
        if let Some(p) = pending_delete {
            if delete_note(&self.vault_root, &p).is_ok() {
                let _ = self.db.remove_note(&p);
                self.buffers.remove(&p);
                self.workspace.open_tabs.retain(|t| t != &p);
                if self.workspace.active_tab.as_deref() == Some(p.as_str()) {
                    self.workspace.active_tab = self.workspace.open_tabs.first().cloned();
                    self.title_edit_buf = self
                        .workspace
                        .active_tab
                        .as_deref()
                        .map(|next| note_stem(next).to_string())
                        .unwrap_or_default();
                }
                self.workspace_dirty = true;
                self.refresh_index_cache();
                self.set_status(format!("Deleted {p}"));
            }
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn render_folder_node(
        &mut self,
        ui: &mut Ui,
        folder: &str,
        depth: usize,
        all_folders: &[String],
        notes_sorted: &[NoteMeta],
        pending_open: &mut Option<String>,
        pending_open_split: &mut Option<String>,
        pending_delete: &mut Option<String>,
        pending_export: &mut Option<String>,
        pending_move: &mut Option<(String, String)>,
        pending_rename_commit: &mut Option<(String, String)>,
        pending_new_in_folder: &mut Option<String>,
        pending_bookmark: &mut Option<String>,
    ) {
        let prefix = format!("{folder}/");
        let display_name = folder.rsplit('/').next().unwrap_or(folder);
        let is_open = self.open_folders.contains(folder);

        let (hdr_rect, hdr_resp) = ui.allocate_exact_size(
            egui::vec2(ui.available_width(), 24.0),
            egui::Sense::click(),
        );
        if hdr_resp.hovered() {
            ui.painter()
                .rect_filled(hdr_rect, CornerRadius::same(4), self.palette.elevated);
        }
        let chev_rect = egui::Rect::from_center_size(
            egui::pos2(hdr_rect.left() + 8.0, hdr_rect.center().y),
            egui::vec2(10.0, 10.0),
        );
        paint_icon(
            ui.painter(),
            chev_rect,
            if is_open {
                Icon::ChevronDown
            } else {
                Icon::ChevronRight
            },
            self.palette.faint,
            1.4,
        );
        let folder_icon_r = egui::Rect::from_center_size(
            egui::pos2(hdr_rect.left() + 21.0, hdr_rect.center().y),
            egui::vec2(13.0, 13.0),
        );
        paint_icon(
            ui.painter(),
            folder_icon_r,
            Icon::FileExplorer,
            self.palette.muted,
            1.3,
        );
        ui.painter().text(
            egui::pos2(hdr_rect.left() + 33.0, hdr_rect.center().y),
            egui::Align2::LEFT_CENTER,
            display_name,
            FontId::proportional(13.0),
            if hdr_resp.hovered() {
                self.palette.text
            } else {
                self.palette.text_secondary
            },
        );
        if hdr_resp.clicked() {
            if is_open {
                self.open_folders.remove(folder);
            } else {
                self.open_folders.insert(folder.to_string());
            }
        }
        hdr_resp.context_menu(|ui| {
            if ui.button("New Note in Folder").clicked() {
                *pending_new_in_folder = Some(folder.to_string());
                ui.close_menu();
            }
            if ui.button(if is_open { "Collapse Folder" } else { "Expand Folder" }).clicked() {
                if is_open {
                    self.open_folders.remove(folder);
                } else {
                    self.open_folders.insert(folder.to_string());
                }
                ui.close_menu();
            }
        });

        if is_open && depth < 12 {
            let start_y = hdr_rect.bottom();
            let guide_x = hdr_rect.left() + 8.0;
            let child_folders: Vec<String> = all_folders
                .iter()
                .filter(|f| f.starts_with(&prefix) && !f[prefix.len()..].contains('/'))
                .cloned()
                .collect();
            let child_notes: Vec<&NoteMeta> = notes_sorted
                .iter()
                .filter(|n| n.path.starts_with(&prefix) && !n.path[prefix.len()..].contains('/'))
                .collect();

            let body_resp = ui.horizontal(|ui| {
                ui.add_space(16.0);
                ui.vertical(|ui| {
                    ui.set_width(ui.available_width());
                    for sub in &child_folders {
                        self.render_folder_node(
                            ui,
                            sub,
                            depth + 1,
                            all_folders,
                            notes_sorted,
                            pending_open,
                            pending_open_split,
                            pending_delete,
                            pending_export,
                            pending_move,
                            pending_rename_commit,
                            pending_new_in_folder,
                            pending_bookmark,
                        );
                    }
                    for n in child_notes {
                        self.render_note_row(
                            ui,
                            n,
                            all_folders,
                            pending_open,
                            pending_open_split,
                            pending_delete,
                            pending_export,
                            pending_move,
                            pending_rename_commit,
                            pending_bookmark,
                        );
                    }
                });
            });
            let end_y = body_resp.response.rect.bottom();
            ui.painter().line_segment(
                [egui::pos2(guide_x, start_y), egui::pos2(guide_x, end_y)],
                Stroke::new(1.0_f32, self.palette.border),
            );
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn render_note_row(
        &mut self,
        ui: &mut Ui,
        note: &NoteMeta,
        all_folders: &[String],
        pending_open: &mut Option<String>,
        pending_open_split: &mut Option<String>,
        pending_delete: &mut Option<String>,
        pending_export: &mut Option<String>,
        pending_move: &mut Option<(String, String)>,
        pending_rename_commit: &mut Option<(String, String)>,
        pending_bookmark: &mut Option<String>,
    ) {
        if self.renaming_path.as_deref() == Some(note.path.as_str()) {
            let resp = ui.add(
                TextEdit::singleline(&mut self.rename_buf).desired_width(ui.available_width() - 8.0),
            );
            resp.request_focus();
            if ui.input(|i| i.key_pressed(Key::Enter)) {
                *pending_rename_commit = Some((note.path.clone(), self.rename_buf.clone()));
            }
            return;
        }

        let is_active = self.workspace.active_tab.as_deref() == Some(note.path.as_str());
        let (row_rect, resp) = ui.allocate_exact_size(
            egui::vec2(ui.available_width(), 24.0),
            egui::Sense::click(),
        );
        if is_active {
            ui.painter()
                .rect_filled(row_rect, CornerRadius::same(4), self.palette.active_item);
            ui.painter().rect_filled(
                egui::Rect::from_min_size(
                    row_rect.min + egui::vec2(0.0, 4.0),
                    egui::vec2(2.0, row_rect.height() - 8.0),
                ),
                CornerRadius::same(2),
                self.palette.accent_bright,
            );
        } else if resp.hovered() {
            ui.painter()
                .rect_filled(row_rect, CornerRadius::same(4), self.palette.elevated);
        }
        let icon_r = egui::Rect::from_center_size(
            egui::pos2(row_rect.left() + 12.0, row_rect.center().y),
            egui::vec2(12.5, 12.5),
        );
        paint_icon(
            ui.painter(),
            icon_r,
            Icon::FileText,
            if is_active {
                self.palette.accent_bright
            } else {
                self.palette.faint
            },
            1.25,
        );
        ui.painter().text(
            egui::pos2(row_rect.left() + 24.0, row_rect.center().y),
            egui::Align2::LEFT_CENTER,
            &note.title,
            FontId::proportional(13.0),
            if is_active {
                self.palette.text
            } else if resp.hovered() {
                self.palette.text
            } else {
                self.palette.text_secondary
            },
        );
        if resp.clicked() {
            *pending_open = Some(note.path.clone());
        }
        let is_starred = self.bookmarks.contains(&note.path);
        resp.context_menu(|ui| {
            if ui.button("Open in New Tab").clicked() {
                *pending_open = Some(note.path.clone());
                ui.close_menu();
            }
            if ui.button("Open to the Right").clicked() {
                *pending_open_split = Some(note.path.clone());
                ui.close_menu();
            }
            ui.separator();
            if ui.button("Rename").clicked() {
                self.renaming_path = Some(note.path.clone());
                self.rename_buf = note.title.clone();
                ui.close_menu();
            }
            ui.menu_button("Move to folder", |ui| {
                if ui.button("/ (Vault Root)").clicked() {
                    *pending_move = Some((note.path.clone(), String::new()));
                    ui.close_menu();
                }
                for folder in all_folders {
                    if ui.button(folder).clicked() {
                        *pending_move = Some((note.path.clone(), folder.clone()));
                        ui.close_menu();
                    }
                }
            });
            if ui.button(if is_starred { "Remove Bookmark" } else { "Bookmark" }).clicked() {
                *pending_bookmark = Some(note.path.clone());
                ui.close_menu();
            }
            if ui.button("Export Note…").clicked() {
                *pending_export = Some(note.path.clone());
                ui.close_menu();
            }
            ui.separator();
            if ui
                .button(RichText::new("Delete").color(self.palette.danger))
                .clicked()
            {
                *pending_delete = Some(note.path.clone());
                ui.close_menu();
            }
        });
    }

    fn show_global_search(&mut self, ui: &mut Ui) {
        let mut changed = false;
        changed |= ui
            .add(
                TextEdit::singleline(&mut self.search_query)
                    .hint_text("Search vault (FTS5)…")
                    .desired_width(ui.available_width()),
            )
            .changed();
        ui.horizontal(|ui| {
            changed |= ui
                .add(
                    TextEdit::singleline(&mut self.search_path_filter)
                        .hint_text("path:")
                        .desired_width(ui.available_width() * 0.47),
                )
                .changed();
            changed |= ui
                .add(
                    TextEdit::singleline(&mut self.search_tag_filter)
                        .hint_text("#tag")
                        .desired_width(ui.available_width()),
                )
                .changed();
        });
        if changed {
            self.run_search();
        }
        ui.add_space(4.0);
        let div = ui.available_rect_before_wrap();
        ui.painter().line_segment(
            [egui::pos2(div.left(), div.top()), egui::pos2(div.right(), div.top())],
            Stroke::new(1.0_f32, self.palette.border),
        );
        ui.add_space(4.0);

        // Group search hits by file path
        let mut grouped: BTreeMap<String, (String, Vec<String>)> = BTreeMap::new();
        for hit in &self.search_hits {
            grouped
                .entry(hit.path.clone())
                .or_insert_with(|| (hit.title.clone(), Vec::new()))
                .1
                .push(hit.snippet.clone());
        }

        let mut open_hit: Option<String> = None;
        ScrollArea::vertical().id_salt("search_scroll").show(ui, |ui| {
            ui.label(
                RichText::new(format!("{} files matched", grouped.len()))
                    .size(12.0)
                    .color(self.palette.faint),
            );
            ui.add_space(4.0);
            for (path, (title, snippets)) in grouped {
                let header_text = format!("{title}  ({})", snippets.len());
                egui::CollapsingHeader::new(
                    RichText::new(header_text)
                        .font(bold_font(13.0))
                        .color(self.palette.text),
                )
                .id_salt(format!("search_grp_{path}"))
                .default_open(true)
                .show(ui, |ui| {
                    for (s_idx, snippet) in snippets.into_iter().enumerate() {
                        let card_resp = Frame::new()
                            .fill(self.palette.bg_primary)
                            .stroke(Stroke::new(1.0_f32, self.palette.border))
                            .corner_radius(CornerRadius::same(6))
                            .inner_margin(Margin::same(8))
                            .show(ui, |ui| {
                                ui.set_width(ui.available_width());
                                render_highlighted_snippet(ui, &snippet, &self.palette);
                            });
                        if ui
                            .interact(
                                card_resp.response.rect,
                                ui.id().with(("sr", &path, s_idx)),
                                egui::Sense::click(),
                            )
                            .on_hover_text(&path)
                            .clicked()
                        {
                            open_hit = Some(path.clone());
                        }
                        ui.add_space(4.0);
                    }
                });
            }
        });
        if let Some(p) = open_hit {
            self.open_note(&p);
        }
    }

    fn show_bookmarks(&mut self, ui: &mut Ui) {
        let bms: Vec<String> = {
            let mut v: Vec<String> = self.bookmarks.iter().cloned().collect();
            v.sort();
            v
        };
        let mut to_open = None;
        let mut to_toggle = None;
        if bms.is_empty() {
            ui.label(RichText::new("No starred notes yet.").small().color(self.palette.faint));
            return;
        }
        for path in bms {
            ui.horizontal(|ui| {
                if ui.selectable_label(false, note_stem(&path)).clicked() {
                    to_open = Some(path.clone());
                }
                if ui.small_button("×").clicked() {
                    to_toggle = Some(path);
                }
            });
        }
        if let Some(p) = to_open {
            self.open_note(&p);
        }
        if let Some(p) = to_toggle {
            let _ = self.db.toggle_bookmark(&p);
            self.refresh_index_cache();
        }
    }

    fn show_right_sidebar(&mut self, ctx: &egui::Context) {
        if !self.workspace.right_sidebar_open {
            return;
        }
        let panel = SidePanel::right("right_sidebar")
            .default_width(self.workspace.right_sidebar_width)
            .width_range(180.0..=420.0)
            .resizable(true)
            .frame(Frame::NONE.fill(self.palette.bg_secondary))
            .show(ctx, |ui| {
                let outer = ui.max_rect();
                let active = self.workspace.active_tab.clone();
                let bl_count = active
                    .as_deref()
                    .and_then(|p| self.db.get_backlinks(p).ok())
                    .map(|v| v.len())
                    .unwrap_or(0);

                // Top 36px centered icon tab strip with backlink pill badge
                Frame::new()
                    .fill(self.palette.bg_secondary)
                    .inner_margin(Margin::symmetric(8, 4))
                    .show(ui, |ui| {
                        ui.set_min_height(28.0);
                        ui.horizontal(|ui| {
                            let group_w = 28.0 * 5.0 + 4.0 * 4.0;
                            let pad = ((ui.available_width() - group_w) * 0.5).max(0.0);
                            ui.add_space(pad);
                            ui.spacing_mut().item_spacing.x = 4.0;
                            for (tab, icon, tip) in [
                                (RightTab::Backlinks, Icon::Backlinks, "Backlinks"),
                                (RightTab::Outgoing, Icon::OutgoingLinks, "Outgoing Links"),
                                (RightTab::Tags, Icon::Tags, "Tags"),
                                (RightTab::Outline, Icon::Outline, "Document Outline"),
                                (RightTab::LocalGraph, Icon::LocalGraph, "Local Graph"),
                            ] {
                                let resp = icon_button(
                                    ui,
                                    icon,
                                    28.0,
                                    16.0,
                                    self.right_tab == tab,
                                    tip,
                                    &self.palette,
                                );
                                if tab == RightTab::Backlinks && bl_count > 0 {
                                    let badge_c = egui::pos2(resp.rect.right() - 4.0, resp.rect.top() + 5.0);
                                    ui.painter().circle_filled(badge_c, 6.5, self.palette.accent);
                                    ui.painter().text(
                                        badge_c,
                                        egui::Align2::CENTER_CENTER,
                                        bl_count.min(99).to_string(),
                                        FontId::proportional(8.5),
                                        egui::Color32::WHITE,
                                    );
                                }
                                if resp.clicked() {
                                    self.right_tab = tab;
                                }
                            }
                        });
                    });
                let tab_div = ui.available_rect_before_wrap();
                ui.painter().line_segment(
                    [egui::pos2(outer.left(), tab_div.top()), egui::pos2(outer.right(), tab_div.top())],
                    Stroke::new(1.0_f32, self.palette.border),
                );

                // Crisp 1px left hairline edge
                ui.painter().line_segment(
                    [egui::pos2(outer.left() + 0.5, outer.top()), egui::pos2(outer.left() + 0.5, outer.bottom())],
                    Stroke::new(1.0_f32, self.palette.border),
                );

                Frame::new()
                    .fill(self.palette.bg_secondary)
                    .inner_margin(Margin::same(12))
                    .show(ui, |ui| match self.right_tab {
                        RightTab::Backlinks => {
                            if let Some(path) = active {
                                self.show_backlinks_panel(ui, &path);
                            }
                        }
                        RightTab::Outgoing => {
                            if let Some(path) = active {
                                let outs = self.db.get_outgoing_links(&path).unwrap_or_default();
                                let mut open_target = None;
                                ScrollArea::vertical().id_salt("out_scroll").show(ui, |ui| {
                                    if outs.is_empty() {
                                        ui.label(
                                            RichText::new("No outgoing links.")
                                                .size(12.5)
                                                .color(self.palette.faint),
                                        );
                                    }
                                    for (target, is_embed) in outs {
                                        let prefix = if is_embed { "![[" } else { "[[" };
                                        if ui
                                            .link(
                                                RichText::new(format!("{prefix}{target}]]"))
                                                    .size(13.0)
                                                    .color(self.palette.accent_bright),
                                            )
                                            .clicked()
                                        {
                                            open_target = Some(target);
                                        }
                                    }
                                });
                                if let Some(t) = open_target {
                                    self.open_or_create_by_link(&t);
                                }
                            }
                        }
                        RightTab::Tags => {
                            // Nested #parent/child tag tree with counts
                            let tags = self.db.get_tags_with_counts().unwrap_or_default();
                            let mut filter_tag = None;
                            let mut tree_counts: BTreeMap<String, usize> = BTreeMap::new();
                            for tc in &tags {
                                let parts: Vec<&str> = tc.tag.split('/').collect();
                                for depth in 1..=parts.len() {
                                    let prefix = parts[..depth].join("/");
                                    *tree_counts.entry(prefix).or_insert(0) += tc.count;
                                }
                            }
                            ScrollArea::vertical().id_salt("tags_scroll").show(ui, |ui| {
                                if tree_counts.is_empty() {
                                    ui.label(
                                        RichText::new("No tags found.")
                                            .size(12.5)
                                            .color(self.palette.faint),
                                    );
                                }
                                for (full_tag, count) in tree_counts {
                                    let depth = full_tag.matches('/').count();
                                    let leaf = full_tag.rsplit('/').next().unwrap_or(&full_tag);
                                    ui.horizontal(|ui| {
                                        ui.add_space((depth as f32) * 14.0);
                                        let label = if depth == 0 {
                                            format!("#{leaf}")
                                        } else {
                                            leaf.to_string()
                                        };
                                        if ui
                                            .link(
                                                RichText::new(label)
                                                    .size(13.0)
                                                    .color(self.palette.accent_bright),
                                            )
                                            .on_hover_text(format!("#{full_tag}"))
                                            .clicked()
                                        {
                                            filter_tag = Some(full_tag.clone());
                                        }
                                        ui.with_layout(
                                            egui::Layout::right_to_left(egui::Align::Center),
                                            |ui| {
                                                ui.label(
                                                    RichText::new(count.to_string())
                                                        .monospace()
                                                        .size(12.0)
                                                        .color(self.palette.faint),
                                                );
                                            },
                                        );
                                    });
                                }
                            });
                            if let Some(t) = filter_tag {
                                self.search_tag_filter = t;
                                self.workspace.left_sidebar_open = true;
                                self.left_tab = LeftTab::Search;
                                self.run_search();
                            }
                        }
                        RightTab::Outline => {
                            if let Some(path) = active {
                                let headings = self.db.get_headings(&path).unwrap_or_default();
                                let mut jump_line = None;
                                ScrollArea::vertical().id_salt("outline_scroll").show(ui, |ui| {
                                    if headings.is_empty() {
                                        ui.label(
                                            RichText::new("No headings.")
                                                .size(12.5)
                                                .color(self.palette.faint),
                                        );
                                    }
                                    for h in headings {
                                        ui.horizontal(|ui| {
                                            ui.add_space(((h.level.saturating_sub(1)) * 12) as f32);
                                            let resp = ui.selectable_label(
                                                false,
                                                RichText::new(&h.text)
                                                    .size(13.0)
                                                    .color(if h.level <= 2 {
                                                        self.palette.text
                                                    } else {
                                                        self.palette.text_secondary
                                                    }),
                                            );
                                            if resp.clicked() {
                                                jump_line = Some(h.line);
                                            }
                                        });
                                    }
                                });
                                if let Some(ln) = jump_line {
                                    self.pending_outline_line = Some(ln);
                                    self.editor_cursor_line = Some(ln);
                                    self.editor_mode = EditorMode::Edit;
                                }
                            }
                        }
                        RightTab::LocalGraph => {
                            if let Some(path) = active {
                                if let Some(clicked) =
                                    show_local_graph(ui, &self.palette, &self.graph_data, &path)
                                {
                                    self.open_or_create_by_link(note_stem(&clicked));
                                }
                            }
                        }
                    });
            });
        self.workspace.right_sidebar_width = panel.response.rect.width();
    }

    fn show_backlinks_panel(&mut self, ui: &mut Ui, note_path: &str) {
        let backlinks = self.db.get_backlinks(note_path).unwrap_or_default();
        let unlinked = self.db.get_unlinked_mentions(note_path).unwrap_or_default();
        let mut open_p: Option<String> = None;
        let mut link_source: Option<String> = None;

        ScrollArea::vertical().id_salt("backlinks_scroll").show(ui, |ui| {
            // Collapsible Linked Mentions
            egui::CollapsingHeader::new(
                RichText::new(format!("Linked Mentions ({})", backlinks.len()))
                    .font(bold_font(12.5))
                    .color(self.palette.muted),
            )
            .default_open(self.linked_mentions_open)
            .show(ui, |ui| {
                if backlinks.is_empty() {
                    ui.label(
                        RichText::new("No linked mentions yet.")
                            .size(12.0)
                            .color(self.palette.faint),
                    );
                }
                for bl in &backlinks {
                    Frame::new()
                        .fill(self.palette.bg_primary)
                        .stroke(Stroke::new(1.0_f32, self.palette.border))
                        .corner_radius(CornerRadius::same(6))
                        .inner_margin(Margin::same(8))
                        .show(ui, |ui| {
                            ui.set_width(ui.available_width());
                            if ui
                                .link(
                                    RichText::new(&bl.source_title)
                                        .size(13.0)
                                        .color(self.palette.accent_bright),
                                )
                                .clicked()
                            {
                                open_p = Some(bl.source_path.clone());
                            }
                            ui.label(
                                RichText::new(&bl.context)
                                    .size(12.0)
                                    .color(self.palette.muted),
                            );
                        });
                    ui.add_space(4.0);
                }
            });

            ui.add_space(8.0);
            // Collapsible Unlinked Mentions
            egui::CollapsingHeader::new(
                RichText::new(format!("Unlinked Mentions ({})", unlinked.len()))
                    .font(bold_font(12.5))
                    .color(self.palette.muted),
            )
            .default_open(self.unlinked_mentions_open)
            .show(ui, |ui| {
                if unlinked.is_empty() {
                    ui.label(
                        RichText::new("No unlinked mentions found.")
                            .size(12.0)
                            .color(self.palette.faint),
                    );
                }
                for um in &unlinked {
                    Frame::new()
                        .fill(self.palette.bg_primary)
                        .stroke(Stroke::new(1.0_f32, self.palette.border))
                        .corner_radius(CornerRadius::same(6))
                        .inner_margin(Margin::same(8))
                        .show(ui, |ui| {
                            ui.set_width(ui.available_width());
                            ui.horizontal(|ui| {
                                if ui
                                    .link(
                                        RichText::new(&um.source_title)
                                            .size(13.0)
                                            .color(self.palette.text),
                                    )
                                    .clicked()
                                {
                                    open_p = Some(um.source_path.clone());
                                }
                                ui.with_layout(
                                    egui::Layout::right_to_left(egui::Align::Center),
                                    |ui| {
                                        if ui
                                            .add(
                                                egui::Button::new(
                                                    RichText::new("Link")
                                                        .size(11.5)
                                                        .color(self.palette.accent_bright),
                                                )
                                                .fill(self.palette.elevated)
                                                .corner_radius(CornerRadius::same(4)),
                                            )
                                            .clicked()
                                        {
                                            link_source = Some(um.source_path.clone());
                                        }
                                    },
                                );
                            });
                            ui.label(
                                RichText::new(&um.snippet)
                                    .size(12.0)
                                    .color(self.palette.faint),
                            );
                        });
                    ui.add_space(4.0);
                }
            });
        });

        if let Some(p) = open_p {
            self.open_note(&p);
        }
        if let Some(src) = link_source {
            let target_title = note_stem(note_path);
            if link_unlinked_mention(&self.vault_root, &src, target_title).unwrap_or(false) {
                if let Ok(text) = fs::read_to_string(self.vault_root.join(&src)) {
                    let _ = self.db.upsert_note(&src, &text, now_secs());
                    if self.buffers.contains_key(&src) {
                        self.buffers.insert(src.clone(), text);
                    }
                }
                self.refresh_index_cache();
                self.set_status(format!("Linked mention in {src}"));
            }
        }
    }

    fn show_status_bar(&mut self, ctx: &egui::Context) {
        TopBottomPanel::bottom("status_bar")
            .exact_height(24.0)
            .frame(
                Frame::new()
                    .fill(self.palette.ribbon)
                    .inner_margin(Margin::symmetric(12, 0)),
            )
            .show(ctx, |ui| {
                let outer = ui.max_rect();
                ui.painter().line_segment(
                    [
                        egui::pos2(outer.left() - 12.0, outer.top() + 0.5),
                        egui::pos2(outer.right() + 12.0, outer.top() + 0.5),
                    ],
                    Stroke::new(1.0_f32, self.palette.border),
                );
                ui.horizontal_centered(|ui| {
                    let active = self.workspace.active_tab.clone();
                    let (backlinks, words, chars) = if let Some(ref p) = active {
                        let bl = self.db.get_backlinks(p).map(|v| v.len()).unwrap_or(0);
                        let content = self.buffers.get(p).map(String::as_str).unwrap_or("");
                        let doc = parse_markdown(p, content);
                        (bl, doc.word_count, doc.char_count)
                    } else {
                        (0, 0, 0)
                    };

                    ui.label(
                        RichText::new(format!("{} · {} notes", self.vault_name(), self.notes.len()))
                            .size(12.0)
                            .color(self.palette.faint),
                    );
                    if self.status_time.elapsed().as_secs() < 5 {
                        ui.label(RichText::new("·").size(12.0).color(self.palette.faint));
                        ui.label(
                            RichText::new(&self.status_message)
                                .size(12.0)
                                .color(self.palette.accent_bright),
                        );
                    }

                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        ui.spacing_mut().item_spacing.x = 12.0;
                        let (dot_rect, dot_resp) = ui.allocate_exact_size(
                            egui::vec2(8.0, 8.0),
                            egui::Sense::hover(),
                        );
                        ui.painter()
                            .circle_filled(dot_rect.center(), 3.2, self.palette.green);
                        dot_resp.on_hover_text("SQLite FTS5 index synced");

                        let mode_lbl = match self.editor_mode {
                            EditorMode::Edit => "Live Preview",
                            EditorMode::Split => "Split",
                            EditorMode::Read => "Reading",
                        };
                        if ui
                            .add(
                                egui::Button::new(
                                    RichText::new(mode_lbl)
                                        .size(12.0)
                                        .color(self.palette.muted),
                                )
                                .fill(self.palette.elevated)
                                .stroke(Stroke::NONE)
                                .corner_radius(CornerRadius::same(4))
                                .min_size(egui::vec2(0.0, 18.0)),
                            )
                            .on_hover_text("Toggle Live Preview / Reading (Ctrl+E)")
                            .clicked()
                        {
                            self.execute_command(CommandId::ToggleMode, ctx);
                        }
                        ui.label(
                            RichText::new(format!("{chars} characters"))
                                .size(12.0)
                                .color(self.palette.muted),
                        );
                        ui.label(
                            RichText::new(format!("{words} words"))
                                .size(12.0)
                                .color(self.palette.muted),
                        );
                        ui.label(
                            RichText::new(format!("{backlinks} backlinks"))
                                .size(12.0)
                                .color(self.palette.muted),
                        );
                    });
                });
            });
    }

    fn show_tab_bar(&mut self, ctx: &egui::Context) {
        TopBottomPanel::top("tab_bar")
            .exact_height(38.0)
            .frame(
                Frame::new()
                    .fill(self.palette.tab_bar)
                    .inner_margin(Margin {
                        left: 8,
                        right: 8,
                        top: 8,
                        bottom: 0,
                    }),
            )
            .show(ctx, |ui| {
                let outer = ui.max_rect();
                let bottom_y = outer.bottom();
                // Full-width 1px bottom hairline border (active tab paints seamlessly over its segment)
                ui.painter().line_segment(
                    [
                        egui::pos2(outer.left() - 8.0, bottom_y - 0.5),
                        egui::pos2(outer.right() + 8.0, bottom_y - 0.5),
                    ],
                    Stroke::new(1.0_f32, self.palette.border),
                );

                let mut close_tab: Option<String> = None;
                let mut switch_tab: Option<String> = None;
                let mut toggle_pin: Option<String> = None;

                ui.horizontal(|ui| {
                    ui.spacing_mut().item_spacing.x = 4.0;
                    // Far left (44px aligned above ribbon): Left Sidebar collapse/expand
                    if icon_button(
                        ui,
                        Icon::SidebarLeft,
                        28.0,
                        16.0,
                        self.workspace.left_sidebar_open,
                        "Toggle left sidebar (Ctrl+B)",
                        &self.palette,
                    )
                    .clicked()
                    {
                        self.execute_command(CommandId::ToggleLeftSidebar, ctx);
                    }
                    ui.add_space(4.0);

                    let tabs = self.workspace.open_tabs.clone();
                    for (idx, tab) in tabs.iter().enumerate() {
                        let is_active = self.workspace.active_tab.as_deref() == Some(tab.as_str())
                            && !self.show_graph_view;
                        let is_pinned = self.workspace.pinned_tabs.iter().any(|p| p == tab);
                        let dirty = self.dirty_paths.contains(tab);
                        let label_text = format!(
                            "{}{}",
                            note_stem(tab).trim_end_matches(".canvas"),
                            if dirty { " *" } else { "" }
                        );
                        let tab_w = (label_text.len() as f32 * 7.4 + 44.0).clamp(110.0, 200.0);
                        let (tab_rect, tab_resp) = ui.allocate_exact_size(
                            egui::vec2(tab_w, 30.0),
                            egui::Sense::click(),
                        );
                        let hovered = tab_resp.hovered();
                        let cr = CornerRadius {
                            nw: 6,
                            ne: 6,
                            sw: 0,
                            se: 0,
                        };
                        if is_active {
                            ui.painter()
                                .rect_filled(tab_rect, cr, self.palette.bg_primary);
                            let bstroke = Stroke::new(1.0_f32, self.palette.border);
                            ui.painter().line_segment(
                                [
                                    egui::pos2(tab_rect.left() + 0.5, tab_rect.bottom()),
                                    egui::pos2(tab_rect.left() + 0.5, tab_rect.top() + 6.0),
                                ],
                                bstroke,
                            );
                            ui.painter().line_segment(
                                [
                                    egui::pos2(tab_rect.left() + 6.0, tab_rect.top() + 0.5),
                                    egui::pos2(tab_rect.right() - 6.0, tab_rect.top() + 0.5),
                                ],
                                bstroke,
                            );
                            ui.painter().line_segment(
                                [
                                    egui::pos2(tab_rect.right() - 0.5, tab_rect.top() + 6.0),
                                    egui::pos2(tab_rect.right() - 0.5, tab_rect.bottom()),
                                ],
                                bstroke,
                            );
                            // Merge seamlessly into editor canvas below
                            ui.painter().line_segment(
                                [
                                    egui::pos2(tab_rect.left() + 1.0, bottom_y - 0.5),
                                    egui::pos2(tab_rect.right() - 1.0, bottom_y - 0.5),
                                ],
                                Stroke::new(2.0_f32, self.palette.bg_primary),
                            );
                        } else {
                            if hovered {
                                let pill_r = tab_rect.shrink2(egui::vec2(2.0, 2.0));
                                ui.painter().rect_filled(
                                    pill_r,
                                    CornerRadius::same(6),
                                    self.palette.elevated,
                                );
                            }
                            if idx > 0 {
                                ui.painter().line_segment(
                                    [
                                        egui::pos2(tab_rect.left(), tab_rect.top() + 7.0),
                                        egui::pos2(tab_rect.left(), tab_rect.bottom() - 7.0),
                                    ],
                                    Stroke::new(1.0_f32, self.palette.border),
                                );
                            }
                        }

                        if is_pinned {
                            ui.painter().circle_filled(
                                egui::pos2(tab_rect.left() + 10.0, tab_rect.center().y),
                                2.5,
                                self.palette.accent_bright,
                            );
                        }

                        let text_x = tab_rect.left() + if is_pinned { 18.0 } else { 12.0 };
                        let max_chars = ((tab_w - 38.0) / 6.8).max(8.0) as usize;
                        let display: String = if label_text.chars().count() > max_chars {
                            format!(
                                "{}…",
                                label_text
                                    .chars()
                                    .take(max_chars.saturating_sub(1))
                                    .collect::<String>()
                            )
                        } else {
                            label_text
                        };
                        ui.painter().text(
                            egui::pos2(text_x, tab_rect.center().y),
                            egui::Align2::LEFT_CENTER,
                            display,
                            FontId::proportional(13.0),
                            if is_active {
                                self.palette.text
                            } else if hovered {
                                self.palette.text_secondary
                            } else {
                                self.palette.muted
                            },
                        );

                        let close_rect = egui::Rect::from_center_size(
                            egui::pos2(tab_rect.right() - 13.0, tab_rect.center().y),
                            egui::vec2(16.0, 16.0),
                        );
                        let close_hovered = ui
                            .ctx()
                            .pointer_hover_pos()
                            .is_some_and(|p| close_rect.contains(p));
                        if !is_pinned && (is_active || hovered) {
                            if close_hovered {
                                ui.painter().rect_filled(
                                    close_rect,
                                    CornerRadius::same(4),
                                    self.palette.elevated,
                                );
                            }
                            paint_icon(
                                ui.painter(),
                                egui::Rect::from_center_size(
                                    close_rect.center(),
                                    egui::vec2(9.0, 9.0),
                                ),
                                Icon::Close,
                                if close_hovered {
                                    self.palette.text
                                } else {
                                    self.palette.faint
                                },
                                1.35,
                            );
                        }

                        if tab_resp.middle_clicked() && !is_pinned {
                            close_tab = Some(tab.clone());
                        } else if tab_resp.secondary_clicked() {
                            toggle_pin = Some(tab.clone());
                        } else if tab_resp.clicked() {
                            if !is_pinned && close_hovered {
                                close_tab = Some(tab.clone());
                            } else {
                                switch_tab = Some(tab.clone());
                            }
                        }
                    }

                    // New Tab (+) directly after last tab
                    if icon_button(
                        ui,
                        Icon::Plus,
                        26.0,
                        14.0,
                        false,
                        "New Tab (Ctrl+T)",
                        &self.palette,
                    )
                    .clicked()
                    {
                        self.execute_command(CommandId::NewTab, ctx);
                    }

                    if self.show_graph_view {
                        ui.add_space(6.0);
                        ui.label(
                            RichText::new("Global Graph")
                                .font(bold_font(13.0))
                                .color(self.palette.accent_bright),
                        );
                    }

                    // Far right: Split Right + Right Sidebar toggle
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        ui.spacing_mut().item_spacing.x = 4.0;
                        if icon_button(
                            ui,
                            Icon::SidebarRight,
                            28.0,
                            16.0,
                            self.workspace.right_sidebar_open,
                            "Toggle right sidebar",
                            &self.palette,
                        )
                        .clicked()
                        {
                            self.execute_command(CommandId::ToggleRightSidebar, ctx);
                        }
                        if icon_button(
                            ui,
                            Icon::SplitVertical,
                            28.0,
                            16.0,
                            self.workspace.split_tab.is_some(),
                            "Split Right (Ctrl+\\)",
                            &self.palette,
                        )
                        .clicked()
                        {
                            self.execute_command(CommandId::ToggleSplitPane, ctx);
                        }
                    });
                });

                if let Some(t) = switch_tab {
                    self.open_note(&t);
                }
                if let Some(t) = toggle_pin {
                    if let Some(pos) = self.workspace.pinned_tabs.iter().position(|p| p == &t) {
                        self.workspace.pinned_tabs.remove(pos);
                    } else {
                        self.workspace.pinned_tabs.push(t);
                    }
                    self.workspace_dirty = true;
                }
                if let Some(t) = close_tab {
                    self.flush_dirty_buffers(true);
                    self.workspace.open_tabs.retain(|x| x != &t);
                    if self.workspace.active_tab.as_deref() == Some(t.as_str()) {
                        self.workspace.active_tab = self.workspace.open_tabs.first().cloned();
                        if let Some(ref next) = self.workspace.active_tab {
                            self.title_edit_buf = note_stem(next).to_string();
                        }
                    }
                    self.workspace_dirty = true;
                }
            });
    }

    fn show_center_workspace(&mut self, ui: &mut Ui) {
        if self.show_graph_view {
            let active_ref = self.workspace.active_tab.clone();
            if let Some(clicked) =
                self.graph_state
                    .show_full(ui, &self.palette, active_ref.as_deref())
            {
                self.open_or_create_by_link(note_stem(&clicked));
            }
            return;
        }

        let Some(active_path) = self.workspace.active_tab.clone() else {
            ui.centered_and_justified(|ui| {
                ui.label(
                    RichText::new("Select a note or press Ctrl+O to open Quick Switcher.")
                        .color(self.palette.muted),
                );
            });
            return;
        };

        if let Some(split_path) = self.workspace.split_tab.clone() {
            ui.columns(2, |cols| {
                self.render_note_pane(&mut cols[0], &active_path, true);
                self.render_note_pane(&mut cols[1], &split_path, false);
            });
        } else {
            self.render_note_pane(ui, &active_path, true);
        }
    }

    fn render_note_pane(&mut self, ui: &mut Ui, rel_path: &str, is_primary: bool) {
        if !self.buffers.contains_key(rel_path) {
            self.load_buffer(rel_path);
        }

        // Render JSON Canvas board if active file ends with `.canvas`
        if rel_path.ends_with(".canvas") {
            if !self.canvas_docs.contains_key(rel_path) {
                let raw = self.buffers.get(rel_path).cloned().unwrap_or_default();
                self.canvas_docs
                    .insert(rel_path.to_string(), parse_canvas_document(&raw));
            }
            let palette = self.palette.clone();
            let canvas_action = self
                .canvas_docs
                .get_mut(rel_path)
                .and_then(|doc| self.canvas_state.show(ui, doc, &palette));
            if let Some(act) = canvas_action {
                match act {
                    CanvasAction::Changed => {
                        if let Some(doc) = self.canvas_docs.get(rel_path) {
                            let json = serialize_canvas_document(doc);
                            let full = self.vault_root.join(rel_path);
                            if atomic_write(&full, &json).is_ok() {
                                self.buffers.insert(rel_path.to_string(), json);
                                self.set_status("Canvas saved");
                            }
                        }
                    }
                    CanvasAction::OpenFile(target_file) => {
                        self.open_or_create_by_link(&target_file);
                    }
                }
            }
            return;
        }

        // Breadcrumb bar (34px) + centered 700px readable column with inline bold title
        if is_primary {
            Frame::new()
                .fill(self.palette.bg_primary)
                .inner_margin(Margin::symmetric(14, 5))
                .show(ui, |ui| {
                    ui.set_min_height(24.0);
                    ui.horizontal(|ui| {
                        ui.spacing_mut().item_spacing.x = 4.0;
                        let can_back = self.nav_index > 0;
                        let can_fwd = self.nav_index + 1 < self.nav_history.len();
                        ui.add_enabled_ui(can_back, |ui| {
                            if icon_button(ui, Icon::ArrowLeft, 24.0, 14.0, false, "Navigate Back", &self.palette).clicked() {
                                self.navigate_back();
                            }
                        });
                        ui.add_enabled_ui(can_fwd, |ui| {
                            if icon_button(ui, Icon::ArrowRight, 24.0, 14.0, false, "Navigate Forward", &self.palette).clicked() {
                                self.navigate_forward();
                            }
                        });
                        ui.add_space(6.0);

                        // Folder / Note breadcrumb
                        let parts: Vec<&str> = rel_path.split('/').collect();
                        for (idx, part) in parts.iter().enumerate() {
                            if idx + 1 < parts.len() {
                                ui.label(RichText::new(*part).size(12.5).color(self.palette.muted));
                                ui.label(RichText::new("/").size(12.5).color(self.palette.faint));
                            } else {
                                ui.label(
                                    RichText::new(part.trim_end_matches(".md"))
                                        .size(12.5)
                                        .color(self.palette.text_secondary),
                                );
                            }
                        }

                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            ui.spacing_mut().item_spacing.x = 4.0;
                            let more_popup_id = ui.make_persistent_id(("note_more_menu", rel_path));
                            let more_open = ui.memory(|m| m.is_popup_open(more_popup_id));
                            let more_resp = icon_button(
                                ui,
                                Icon::MoreVertical,
                                24.0,
                                14.0,
                                more_open,
                                "More options",
                                &self.palette,
                            );
                            if more_resp.clicked() {
                                ui.memory_mut(|m| m.toggle_popup(more_popup_id));
                            }
                            egui::containers::popup::popup_above_or_below_widget(
                                ui,
                                more_popup_id,
                                &more_resp,
                                egui::AboveOrBelow::Below,
                                egui::PopupCloseBehavior::CloseOnClickOutside,
                                |ui| {
                                    ui.set_min_width(180.0);
                                    if ui.button("Cycle Task State").clicked() {
                                        self.apply_line_transform(rel_path, 0, cycle_task_keyword_on_line);
                                        ui.memory_mut(|m| m.close_popup());
                                    }
                                    if ui.button("Indent Line (Tab)").clicked() {
                                        self.apply_line_transform(rel_path, 0, indent_line);
                                        ui.memory_mut(|m| m.close_popup());
                                    }
                                    if ui.button("Outdent Line (Shift+Tab)").clicked() {
                                        self.apply_line_transform(rel_path, 0, unindent_line);
                                        ui.memory_mut(|m| m.close_popup());
                                    }
                                    ui.separator();
                                    if ui.button("Export Note…").clicked() {
                                        let suggested = rel_path.rsplit('/').next().unwrap_or(rel_path);
                                        if let Some(dest) = rfd::FileDialog::new().set_file_name(suggested).save_file() {
                                            let _ = export_single_file(&self.vault_root, rel_path, &dest);
                                            self.set_status(format!("Exported {suggested}"));
                                        }
                                        ui.memory_mut(|m| m.close_popup());
                                    }
                                },
                            );
                            let starred = self.bookmarks.contains(rel_path);
                            if icon_button(
                                ui,
                                if starred { Icon::StarFilled } else { Icon::Star },
                                24.0,
                                13.5,
                                starred,
                                "Toggle bookmark",
                                &self.palette,
                            )
                            .clicked()
                            {
                                let _ = self.db.toggle_bookmark(rel_path);
                                self.refresh_index_cache();
                            }
                            if icon_button(
                                ui,
                                Icon::BookOpen,
                                24.0,
                                14.0,
                                self.editor_mode == EditorMode::Read,
                                "Reading View",
                                &self.palette,
                            )
                            .clicked()
                            {
                                self.editor_mode = EditorMode::Read;
                            }
                            if icon_button(
                                ui,
                                Icon::SplitCols,
                                24.0,
                                14.0,
                                self.editor_mode == EditorMode::Split,
                                "Split Edit / Preview",
                                &self.palette,
                            )
                            .clicked()
                            {
                                self.editor_mode = EditorMode::Split;
                            }
                            if icon_button(
                                ui,
                                Icon::EditPen,
                                24.0,
                                14.0,
                                self.editor_mode == EditorMode::Edit,
                                "Live Edit",
                                &self.palette,
                            )
                            .clicked()
                            {
                                self.editor_mode = EditorMode::Edit;
                            }
                        });
                    });
                });

            // Readable column (max 700px when readable_line_length is enabled; 28px top, 36px horizontal padding)
            let avail_w = ui.available_width();
            let col_w = if self.readable_line_length {
                self.workspace.line_width.min((avail_w - 72.0).max(320.0))
            } else {
                (avail_w - 72.0).max(320.0)
            };
            let side_pad = ((avail_w - col_w) * 0.5).max(36.0);

            ui.add_space(28.0);
            let mut do_title_rename = false;
            ui.horizontal(|ui| {
                ui.add_space(side_pad);
                ui.vertical(|ui| {
                    ui.set_max_width(col_w);
                    let title_size = heading_size(self.palette.font_size, 1);
                    let title_resp = ui.add(
                        TextEdit::singleline(&mut self.title_edit_buf)
                            .id(ui.id().with(("note_title", rel_path)))
                            .font(bold_font(title_size))
                            .text_color(self.palette.text)
                            .frame(false)
                            .desired_width(col_w),
                    );
                    if title_resp.lost_focus() {
                        let enter_hit = ui.input(|i| i.key_pressed(Key::Enter));
                        let trimmed = self.title_edit_buf.trim();
                        if !trimmed.is_empty()
                            && (enter_hit || trimmed != note_stem(rel_path))
                        {
                            do_title_rename = true;
                            return;
                        }
                    }
                    ui.add_space(8.0);

                    // Sleek collapsible YAML Properties table with pill-shaped #tags
                    let current_text = self.buffers.get(rel_path).cloned().unwrap_or_default();
                    let (mut props, body_slice, _) = parse_frontmatter(&current_text);
                    let body_owned = body_slice.to_string();
                    let mut props_changed = false;

                    egui::CollapsingHeader::new(
                        RichText::new(format!("Properties · {}", props.len()))
                            .size(12.0)
                            .color(self.palette.muted),
                    )
                    .default_open(self.props_expanded)
                    .show(ui, |ui| {
                        let mut remove_key: Option<String> = None;
                        let keys: Vec<String> = props.keys().cloned().collect();
                        for k in keys {
                            ui.horizontal(|ui| {
                                ui.set_min_height(24.0);
                                ui.add_sized(
                                    [108.0, 20.0],
                                    egui::Label::new(
                                        RichText::new(&k)
                                            .size(12.0)
                                            .color(self.palette.muted),
                                    ),
                                );
                                if k.eq_ignore_ascii_case("tags") {
                                    let val_clone = props.get(&k).cloned().unwrap_or_default();
                                    let cleaned = val_clone
                                        .trim_matches(|c| c == '[' || c == ']')
                                        .split(',')
                                        .map(str::trim)
                                        .filter(|s| !s.is_empty())
                                        .map(String::from)
                                        .collect::<Vec<_>>();
                                    ui.horizontal_wrapped(|ui| {
                                        for tag in cleaned {
                                            Frame::new()
                                                .fill(self.palette.tag_pill_bg())
                                                .corner_radius(CornerRadius::same(10))
                                                .inner_margin(Margin::symmetric(8, 2))
                                                .show(ui, |ui| {
                                                    ui.label(
                                                        RichText::new(format!("#{tag}"))
                                                            .size(12.0)
                                                            .color(self.palette.accent_bright),
                                                    );
                                                });
                                        }
                                    });
                                } else if let Some(v) = props.get_mut(&k) {
                                    if ui
                                        .add(TextEdit::singleline(v).frame(false).desired_width((col_w - 160.0).max(120.0)))
                                        .changed()
                                    {
                                        props_changed = true;
                                    }
                                }
                                if ui
                                    .add(
                                        egui::Button::new(RichText::new("×").size(12.0).color(self.palette.faint))
                                            .fill(egui::Color32::TRANSPARENT)
                                            .stroke(Stroke::NONE),
                                    )
                                    .clicked()
                                {
                                    remove_key = Some(k);
                                }
                            });
                        }
                        if let Some(rk) = remove_key {
                            props.remove(&rk);
                            props_changed = true;
                        }
                        ui.horizontal(|ui| {
                            ui.add(TextEdit::singleline(&mut self.new_prop_key).hint_text("Add property…").desired_width(108.0));
                            ui.add(TextEdit::singleline(&mut self.new_prop_val).hint_text("Value").desired_width(180.0));
                            if ui.small_button("+ Add").clicked() && !self.new_prop_key.trim().is_empty() {
                                props.insert(self.new_prop_key.trim().to_string(), self.new_prop_val.trim().to_string());
                                self.new_prop_key.clear();
                                self.new_prop_val.clear();
                                props_changed = true;
                            }
                        });
                    });

                    if props_changed {
                        let updated = serialize_with_frontmatter(&props, &body_owned);
                        self.buffers.insert(rel_path.to_string(), updated);
                        self.save_note_immediately(rel_path);
                    }
                    ui.add_space(10.0);
                });
            });
            if do_title_rename {
                let new_title = self.title_edit_buf.clone();
                self.commit_rename(rel_path, &new_title);
                return;
            }
        } else {
            ui.add_space(12.0);
            ui.label(RichText::new(note_stem(rel_path)).strong().color(self.palette.accent_bright));
            ui.separator();
        }

        // Main content area: Edit / Split / Read
        let mut reading_action: Option<ReadingAction> = None;
        let palette = self.palette.clone();
        let line_width = self.workspace.line_width;

        match self.editor_mode {
            EditorMode::Edit => {
                self.render_editor_textarea(ui, rel_path, &palette, line_width);
            }
            EditorMode::Read => {
                let content = self.buffers.get(rel_path).cloned().unwrap_or_default();
                let doc = parse_markdown(rel_path, &content);
                let snap = NoteSnapshot {
                    path: rel_path,
                    content: &content,
                    word_count: doc.word_count,
                };
                let plugin_badges = self.plugins.post_process_reading_badges(&snap);
                let preview_lookup = |target: &str| -> Option<(String, String)> {
                    let resolved = self.db.resolve_wikilink(target).ok().flatten()?;
                    let raw = self
                        .buffers
                        .get(&resolved)
                        .cloned()
                        .or_else(|| fs::read_to_string(self.vault_root.join(&resolved)).ok())?;
                    let (_, body, _) = parse_frontmatter(&raw);
                    let snippet: String = body
                        .lines()
                        .map(str::trim)
                        .filter(|l| !l.is_empty() && !l.starts_with('#'))
                        .take(3)
                        .collect::<Vec<_>>()
                        .join(" ")
                        .chars()
                        .take(180)
                        .collect();
                    Some((note_stem(&resolved).to_string(), snippet))
                };
                ScrollArea::vertical().id_salt(format!("read_{rel_path}")).show(ui, |ui| {
                    ui.set_max_width(line_width);
                    if !plugin_badges.is_empty() {
                        ui.horizontal_wrapped(|ui| {
                            for b in &plugin_badges {
                                ui.label(RichText::new(b).monospace().small().color(palette.faint));
                            }
                        });
                        ui.add_space(4.0);
                    }
                    reading_action = render_reading_view(ui, &content, &palette, &preview_lookup);
                });
            }
            EditorMode::Split => {
                ui.columns(2, |cols| {
                    let left_w = cols[0].available_width();
                    self.render_editor_textarea(&mut cols[0], rel_path, &palette, left_w);
                    let content = self.buffers.get(rel_path).cloned().unwrap_or_default();
                    let preview_lookup = |target: &str| -> Option<(String, String)> {
                        let resolved = self.db.resolve_wikilink(target).ok().flatten()?;
                        let raw = self
                            .buffers
                            .get(&resolved)
                            .cloned()
                            .or_else(|| fs::read_to_string(self.vault_root.join(&resolved)).ok())?;
                        let (_, body, _) = parse_frontmatter(&raw);
                        let snippet: String = body
                            .lines()
                            .map(str::trim)
                            .filter(|l| !l.is_empty() && !l.starts_with('#'))
                            .take(3)
                            .collect::<Vec<_>>()
                            .join(" ")
                            .chars()
                            .take(180)
                            .collect();
                        Some((note_stem(&resolved).to_string(), snippet))
                    };
                    ScrollArea::vertical().id_salt(format!("split_read_{rel_path}")).show(&mut cols[1], |ui| {
                        reading_action = render_reading_view(ui, &content, &palette, &preview_lookup);
                    });
                });
            }
        }

        if let Some(act) = reading_action {
            match act {
                ReadingAction::OpenLink(t) => self.open_or_create_by_link(&t),
                ReadingAction::FilterTag(t) => {
                    self.search_tag_filter = t;
                    self.workspace.left_sidebar_open = true;
                    self.left_tab = LeftTab::Search;
                    self.run_search();
                }
                ReadingAction::CycleTaskLine(line) => {
                    self.apply_line_transform(rel_path, line, cycle_task_keyword_on_line);
                }
                ReadingAction::ToggleCheckboxLine(line) => {
                    self.toggle_checkbox_line(rel_path, line);
                }
            }
        }
    }

    fn run_plugin_command(&mut self, plugin_id: &str, command_id: &str) {
        let active = self.workspace.active_tab.clone();
        let content = active
            .as_deref()
            .and_then(|p| self.buffers.get(p))
            .cloned()
            .unwrap_or_default();
        let path_label = active.clone().unwrap_or_default();
        let doc = parse_markdown(&path_label, &content);
        let snap = NoteSnapshot {
            path: &path_label,
            content: &content,
            word_count: doc.word_count,
        };
        let outcome = self.plugins.execute_command(plugin_id, command_id, &snap);
        if let Some(snippet) = outcome.append_snippet {
            if let Some(ref p) = active {
                if !p.ends_with(".canvas") {
                    let entry = self.buffers.entry(p.clone()).or_default();
                    entry.push_str(&snippet);
                    self.save_note_immediately(p);
                }
            }
        }
        if let Some(notice) = outcome.status_notice {
            self.set_status(notice);
        }
    }

    fn render_editor_textarea(
        &mut self,
        ui: &mut Ui,
        rel_path: &str,
        palette: &ResolvedPalette,
        max_width: f32,
    ) {
        let mut insert_completion: Option<(char, String)> = None;

        // Autocomplete trigger bar when typing `[[` or `#`
        if let Some(kind) = self.autocomplete_kind {
            Frame::new()
                .fill(palette.bg_secondary)
                .stroke(Stroke::new(1.0_f32, palette.accent))
                .corner_radius(CornerRadius::same(6))
                .inner_margin(Margin::symmetric(8, 5))
                .show(ui, |ui| {
                    ui.horizontal_wrapped(|ui| {
                        ui.label(
                            RichText::new(if kind == '[' { "Link [[…]]" } else { "Tag #…" })
                                .small()
                                .color(palette.accent_bright),
                        );
                        if kind == '[' {
                            for n in self
                                .notes
                                .iter()
                                .filter(|n| {
                                    self.autocomplete_filter.is_empty()
                                        || n.title
                                            .to_lowercase()
                                            .contains(&self.autocomplete_filter.to_lowercase())
                                })
                                .take(5)
                            {
                                if ui.small_button(&n.title).clicked() {
                                    insert_completion = Some(('[', n.title.clone()));
                                }
                            }
                        } else {
                            for tc in self
                                .db
                                .get_tags_with_counts()
                                .unwrap_or_default()
                                .into_iter()
                                .filter(|t| {
                                    self.autocomplete_filter.is_empty()
                                        || t.tag
                                            .to_lowercase()
                                            .contains(&self.autocomplete_filter.to_lowercase())
                                })
                                .take(5)
                            {
                                if ui.small_button(format!("#{}", tc.tag)).clicked() {
                                    insert_completion = Some(('#', tc.tag));
                                }
                            }
                        }
                        if ui.small_button("×").clicked() {
                            self.autocomplete_kind = None;
                        }
                    });
                });
        }

        let buf = self.buffers.entry(rel_path.to_string()).or_default();
        if let Some((kind, value)) = insert_completion {
            if kind == '[' {
                buf.push_str(&format!("{value}]]"));
            } else {
                buf.push_str(&value);
            }
            self.autocomplete_kind = None;
            self.autocomplete_filter.clear();
            self.dirty_paths.insert(rel_path.to_string());
            self.last_edit_save = Some(Instant::now());
        }

        let p_clone = palette.clone();
        let active_line = self.editor_cursor_line;
        let mut layouter = move |ui: &egui::Ui, text: &str, wrap_width: f32| {
            let job = build_markdown_layout_job(text, &p_clone, wrap_width, active_line);
            ui.fonts(|f| f.layout_job(job))
        };

        let mut pending_link_open: Option<String> = None;
        let editor_id = ui.id().with(("md_editor", rel_path));
        let avail_h = ui.available_height().max(260.0);
        ScrollArea::vertical()
            .id_salt(format!("editor_scroll_{rel_path}"))
            .show(ui, |ui| {
                ui.set_max_width(max_width.max(320.0));
                let mut output = TextEdit::multiline(buf)
                    .id(editor_id)
                    .desired_width(ui.available_width())
                    .desired_rows(((avail_h / (palette.font_size * 1.5)).floor() as usize).max(16))
                    .frame(false)
                    .lock_focus(true)
                    .layouter(&mut layouter)
                    .show(ui);

                // Jump cursor to outline heading when selected from right sidebar
                if let Some(target_line) = self.pending_outline_line.take() {
                    let target_char = buf
                        .lines()
                        .take(target_line)
                        .map(|l| l.chars().count() + 1)
                        .sum::<usize>()
                        .min(buf.chars().count());
                    output.state.cursor.set_char_range(Some(
                        egui::text::CCursorRange::one(egui::text::CCursor::new(target_char)),
                    ));
                    output.state.store(ui.ctx(), output.response.id);
                    output.response.request_focus();
                    self.editor_cursor_line = Some(target_line);
                } else if output.response.has_focus() {
                    if let Some(range) = output.state.cursor.char_range() {
                        let c_idx = range.primary.index;
                        let line_num = buf.chars().take(c_idx).filter(|&c| c == '\n').count();
                        self.editor_cursor_line = Some(line_num);
                    }
                } else if self.editor_cursor_line.is_some() && !output.response.has_focus() {
                    self.editor_cursor_line = None;
                }

                // Ctrl+Click / Cmd+Click on `[[wikilink]]` opens or creates target note
                if output.response.clicked()
                    && ui.input(|i| i.modifiers.ctrl || i.modifiers.command)
                {
                    if let Some(range) = output.state.cursor.char_range() {
                        if let Some(target) = wikilink_at_char_index(buf, range.primary.index) {
                            pending_link_open = Some(target);
                        }
                    }
                }

                // Tab / Shift+Tab bullet nesting inside focused editor
                if output.response.has_focus() {
                    let (tab, shift_tab) = ui.input(|i| {
                        (
                            i.key_pressed(Key::Tab) && !i.modifiers.shift,
                            i.key_pressed(Key::Tab) && i.modifiers.shift,
                        )
                    });
                    if tab || shift_tab {
                        if let Some(last_nl) = buf.rfind('\n') {
                            let tail = if shift_tab {
                                unindent_line(&buf[last_nl + 1..])
                            } else {
                                indent_line(&buf[last_nl + 1..])
                            };
                            buf.replace_range(last_nl + 1.., &tail);
                        } else if shift_tab {
                            *buf = unindent_line(buf);
                        } else {
                            *buf = indent_line(buf);
                        }
                        self.dirty_paths.insert(rel_path.to_string());
                        self.last_edit_save = Some(Instant::now());
                    }
                }

                if output.response.changed() {
                    self.dirty_paths.insert(rel_path.to_string());
                    self.last_edit_save = Some(Instant::now());

                    // Detect `[[` or `#` trigger at end of line
                    if buf.ends_with("[[") {
                        self.autocomplete_kind = Some('[');
                        self.autocomplete_filter.clear();
                    } else if buf.ends_with(" #") || buf == "#" {
                        self.autocomplete_kind = Some('#');
                        self.autocomplete_filter.clear();
                    } else if buf.ends_with("]]") || buf.ends_with(' ') || buf.ends_with('\n') {
                        self.autocomplete_kind = None;
                    }
                }
            });

        if let Some(target) = pending_link_open {
            self.open_or_create_by_link(&target);
        }
    }

    fn show_modals(&mut self, ctx: &egui::Context) {
        if self.modal != ModalKind::None {
            let screen = ctx.screen_rect();
            egui::Area::new(egui::Id::new("modal_backdrop"))
                .order(egui::Order::Middle)
                .fixed_pos(screen.min)
                .show(ctx, |ui| {
                    let (_, resp) = ui.allocate_exact_size(screen.size(), egui::Sense::click());
                    ui.painter().rect_filled(
                        screen,
                        0.0,
                        egui::Color32::from_black_alpha(if self.palette.is_dark { 140 } else { 72 }),
                    );
                    if resp.clicked() {
                        self.modal = ModalKind::None;
                    }
                });
        }
        match self.modal {
            ModalKind::None => {}
            ModalKind::QuickSwitcher => {
                let mut open = true;
                let frame = Frame::new()
                    .fill(self.palette.bg_secondary)
                    .stroke(Stroke::new(1.0_f32, self.palette.border_subtle))
                    .corner_radius(CornerRadius::same(8))
                    .inner_margin(Margin::same(10))
                    .shadow(egui::epaint::Shadow {
                        offset: [0, 12],
                        blur: 32,
                        spread: 0,
                        color: egui::Color32::from_black_alpha(150),
                    });
                egui::Window::new("Quick Switcher")
                    .title_bar(false)
                    .collapsible(false)
                    .resizable(false)
                    .anchor(egui::Align2::CENTER_TOP, [0.0, 84.0])
                    .fixed_size([560.0, 380.0])
                    .frame(frame)
                    .show(ctx, |ui| {
                        let resp = ui.add(
                            TextEdit::singleline(&mut self.switcher_query)
                                .font(FontId::proportional(15.0))
                                .frame(false)
                                .hint_text("Find or create a note…")
                                .desired_width(ui.available_width()),
                        );
                        resp.request_focus();
                        if resp.changed() {
                            self.switcher_idx = 0;
                        }
                        ui.add_space(6.0);
                        let div = ui.available_rect_before_wrap();
                        ui.painter().line_segment(
                            [egui::pos2(div.left(), div.top()), egui::pos2(div.right(), div.top())],
                            Stroke::new(1.0_f32, self.palette.border),
                        );
                        ui.add_space(6.0);

                        let matches: Vec<_> = self
                            .db
                            .fuzzy_find_notes(&self.switcher_query)
                            .unwrap_or_default()
                            .into_iter()
                            .take(24)
                            .collect();
                        let count = matches.len();
                        let (down, up, enter, shift) = ui.input(|i| {
                            (
                                i.key_pressed(Key::ArrowDown),
                                i.key_pressed(Key::ArrowUp),
                                i.key_pressed(Key::Enter),
                                i.modifiers.shift,
                            )
                        });
                        if count > 0 {
                            if down {
                                self.switcher_idx = (self.switcher_idx + 1) % count;
                            }
                            if up {
                                self.switcher_idx =
                                    if self.switcher_idx == 0 { count - 1 } else { self.switcher_idx - 1 };
                            }
                            self.switcher_idx = self.switcher_idx.min(count - 1);
                        } else {
                            self.switcher_idx = 0;
                        }

                        if enter {
                            let q = self.switcher_query.trim().to_string();
                            if shift && !q.is_empty() {
                                self.open_or_create_by_link(&q);
                            } else if let Some(sel) = matches.get(self.switcher_idx) {
                                self.open_note(&sel.path);
                            } else if !q.is_empty() {
                                self.open_or_create_by_link(&q);
                            }
                            open = false;
                        }

                        ScrollArea::vertical().id_salt("qs_scroll").show(ui, |ui| {
                            if matches.is_empty() && !self.switcher_query.trim().is_empty() {
                                let (rr, r) = ui.allocate_exact_size(
                                    egui::vec2(ui.available_width(), 34.0),
                                    egui::Sense::click(),
                                );
                                ui.painter().rect_filled(rr, CornerRadius::same(6), self.palette.elevated);
                                ui.painter().text(
                                    egui::pos2(rr.left() + 10.0, rr.center().y),
                                    egui::Align2::LEFT_CENTER,
                                    format!("Create \"{}\"", self.switcher_query.trim()),
                                    FontId::proportional(13.0),
                                    self.palette.accent_bright,
                                );
                                if r.clicked() {
                                    let q = self.switcher_query.trim().to_string();
                                    self.open_or_create_by_link(&q);
                                    open = false;
                                }
                            }
                            for (idx, n) in matches.into_iter().enumerate() {
                                let selected = idx == self.switcher_idx;
                                let (rr, r) = ui.allocate_exact_size(
                                    egui::vec2(ui.available_width(), 36.0),
                                    egui::Sense::click(),
                                );
                                if selected || r.hovered() {
                                    ui.painter().rect_filled(rr, CornerRadius::same(6), self.palette.elevated);
                                }
                                let icon_r = egui::Rect::from_center_size(
                                    egui::pos2(rr.left() + 14.0, rr.center().y),
                                    egui::vec2(14.0, 14.0),
                                );
                                paint_icon(
                                    ui.painter(),
                                    icon_r,
                                    Icon::FileText,
                                    if selected { self.palette.accent_bright } else { self.palette.faint },
                                    1.3,
                                );
                                ui.painter().text(
                                    egui::pos2(rr.left() + 28.0, rr.center().y - 6.0),
                                    egui::Align2::LEFT_CENTER,
                                    &n.title,
                                    FontId::proportional(13.0),
                                    self.palette.text,
                                );
                                ui.painter().text(
                                    egui::pos2(rr.left() + 28.0, rr.center().y + 8.0),
                                    egui::Align2::LEFT_CENTER,
                                    &n.path,
                                    FontId::proportional(12.0),
                                    self.palette.faint,
                                );
                                if r.clicked() {
                                    self.open_note(&n.path);
                                    open = false;
                                }
                            }
                        });

                        ui.add_space(4.0);
                        ui.horizontal(|ui| {
                            ui.spacing_mut().item_spacing.x = 12.0;
                            ui.label(RichText::new("↑↓ Navigate").size(12.0).color(self.palette.faint));
                            ui.label(RichText::new("↵ Open").size(12.0).color(self.palette.faint));
                            ui.label(RichText::new("Shift+↵ Create").size(12.0).color(self.palette.faint));
                        });
                    });
                if !open {
                    self.modal = ModalKind::None;
                }
            }
            ModalKind::CommandPalette => {
                let mut run_cmd: Option<CommandId> = None;
                let mut run_plugin_cmd: Option<(String, String)> = None;
                let plugin_cmds = self.plugins.enabled_commands();
                let frame = Frame::new()
                    .fill(self.palette.bg_secondary)
                    .stroke(Stroke::new(1.0_f32, self.palette.border_subtle))
                    .corner_radius(CornerRadius::same(8))
                    .inner_margin(Margin::same(10))
                    .shadow(egui::epaint::Shadow {
                        offset: [0, 12],
                        blur: 32,
                        spread: 0,
                        color: egui::Color32::from_black_alpha(150),
                    });
                egui::Window::new("Command Palette")
                    .title_bar(false)
                    .collapsible(false)
                    .resizable(false)
                    .anchor(egui::Align2::CENTER_TOP, [0.0, 84.0])
                    .fixed_size([560.0, 400.0])
                    .frame(frame)
                    .show(ctx, |ui| {
                        let resp = ui.add(
                            TextEdit::singleline(&mut self.command_query)
                                .font(FontId::proportional(15.0))
                                .frame(false)
                                .hint_text("Type a command…")
                                .desired_width(ui.available_width()),
                        );
                        resp.request_focus();
                        if resp.changed() {
                            self.command_idx = 0;
                        }
                        ui.add_space(6.0);
                        let div = ui.available_rect_before_wrap();
                        ui.painter().line_segment(
                            [egui::pos2(div.left(), div.top()), egui::pos2(div.right(), div.top())],
                            Stroke::new(1.0_f32, self.palette.border),
                        );
                        ui.add_space(6.0);

                        let q = self.command_query.to_lowercase();
                        let mut matched: Vec<(i32, &CommandEntry)> = COMMANDS
                            .iter()
                            .filter_map(|c| {
                                fuzzy_score(&c.label.to_lowercase(), &q).map(|s| (s, c))
                            })
                            .collect();
                        matched.sort_by_key(|a| std::cmp::Reverse(a.0));

                        let matched_plugins: Vec<_> = plugin_cmds
                            .iter()
                            .filter(|pc| q.is_empty() || fuzzy_score(&pc.label.to_lowercase(), &q).is_some())
                            .collect();

                        let total = matched.len() + matched_plugins.len();
                        let (down, up, enter) = ui.input(|i| {
                            (
                                i.key_pressed(Key::ArrowDown),
                                i.key_pressed(Key::ArrowUp),
                                i.key_pressed(Key::Enter),
                            )
                        });
                        if total > 0 {
                            if down {
                                self.command_idx = (self.command_idx + 1) % total;
                            }
                            if up {
                                self.command_idx =
                                    if self.command_idx == 0 { total - 1 } else { self.command_idx - 1 };
                            }
                            self.command_idx = self.command_idx.min(total - 1);
                        } else {
                            self.command_idx = 0;
                        }

                        if enter && total > 0 {
                            if self.command_idx < matched.len() {
                                run_cmd = Some(matched[self.command_idx].1.id);
                            } else if let Some(pc) = matched_plugins.get(self.command_idx - matched.len()) {
                                run_plugin_cmd = Some((pc.plugin_id.clone(), pc.id.clone()));
                            }
                        }

                        let builtin_len = matched.len();
                        ScrollArea::vertical().id_salt("cmd_scroll").show(ui, |ui| {
                            for (idx, (_, cmd)) in matched.into_iter().enumerate() {
                                let selected = idx == self.command_idx;
                                let (rr, r) = ui.allocate_exact_size(
                                    egui::vec2(ui.available_width(), 32.0),
                                    egui::Sense::click(),
                                );
                                if selected || r.hovered() {
                                    ui.painter().rect_filled(rr, CornerRadius::same(6), self.palette.elevated);
                                }
                                ui.painter().text(
                                    egui::pos2(rr.left() + 10.0, rr.center().y),
                                    egui::Align2::LEFT_CENTER,
                                    cmd.label,
                                    FontId::proportional(13.0),
                                    self.palette.text,
                                );
                                if let Some(hk_key) = cmd.shortcut_key {
                                    if let Some(binding) = self.hotkeys.bindings.get(hk_key) {
                                        let pill_w = (binding.len() as f32 * 7.2 + 14.0).max(40.0);
                                        let pill_r = egui::Rect::from_center_size(
                                            egui::pos2(rr.right() - pill_w * 0.5 - 8.0, rr.center().y),
                                            egui::vec2(pill_w, 20.0),
                                        );
                                        ui.painter().rect_filled(pill_r, CornerRadius::same(4), self.palette.bg_primary);
                                        ui.painter().rect_stroke(
                                            pill_r,
                                            CornerRadius::same(4),
                                            Stroke::new(1.0_f32, self.palette.border),
                                            egui::StrokeKind::Inside,
                                        );
                                        ui.painter().text(
                                            pill_r.center(),
                                            egui::Align2::CENTER_CENTER,
                                            binding,
                                            FontId::proportional(12.0),
                                            self.palette.muted,
                                        );
                                    }
                                }
                                if r.clicked() {
                                    run_cmd = Some(cmd.id);
                                }
                            }
                            for (p_idx, pc) in matched_plugins.into_iter().enumerate() {
                                let selected = builtin_len + p_idx == self.command_idx;
                                let (rr, r) = ui.allocate_exact_size(
                                    egui::vec2(ui.available_width(), 32.0),
                                    egui::Sense::click(),
                                );
                                if selected || r.hovered() {
                                    ui.painter().rect_filled(rr, CornerRadius::same(6), self.palette.elevated);
                                }
                                ui.painter().text(
                                    egui::pos2(rr.left() + 10.0, rr.center().y),
                                    egui::Align2::LEFT_CENTER,
                                    &pc.label,
                                    FontId::proportional(13.0),
                                    self.palette.accent_bright,
                                );
                                if r.clicked() {
                                    run_plugin_cmd = Some((pc.plugin_id.clone(), pc.id.clone()));
                                }
                            }
                        });
                    });
                if let Some(cmd) = run_cmd {
                    self.modal = ModalKind::None;
                    self.execute_command(cmd, ctx);
                } else if let Some((pid, cid)) = run_plugin_cmd {
                    self.modal = ModalKind::None;
                    self.run_plugin_command(&pid, &cid);
                }
            }
            ModalKind::Settings => {
                let mut open = true;
                let mut theme_changed = false;
                let mut pick_vault = false;
                let mut reload_toml = false;

                egui::Window::new("Graphite Settings")
                    .open(&mut open)
                    .collapsible(false)
                    .resizable(false)
                    .anchor(egui::Align2::CENTER_CENTER, [0.0, 0.0])
                    .fixed_size([800.0, 560.0])
                    .frame(
                        Frame::new()
                            .fill(self.palette.bg_primary)
                            .stroke(Stroke::new(1.0_f32, self.palette.border_subtle))
                            .corner_radius(CornerRadius::same(8))
                            .inner_margin(Margin::same(12)),
                    )
                    .show(ctx, |ui| {
                        ui.horizontal_top(|ui| {
                            // Left category nav column (190px, #282828)
                            Frame::new()
                                .fill(self.palette.bg_secondary)
                                .stroke(Stroke::new(1.0_f32, self.palette.border))
                                .corner_radius(CornerRadius::same(6))
                                .inner_margin(Margin::same(8))
                                .show(ui, |ui| {
                                    ui.set_width(174.0);
                                    ui.set_min_height(496.0);
                                    ui.vertical(|ui| {
                                        ui.spacing_mut().item_spacing.y = 2.0;
                                        for (tab, label) in [
                                            (SettingsTab::General, "General"),
                                            (SettingsTab::Editor, "Editor"),
                                            (SettingsTab::Appearance, "Appearance"),
                                            (SettingsTab::Hotkeys, "Hotkeys"),
                                            (SettingsTab::CorePlugins, "Core Plugins"),
                                            (SettingsTab::Vault, "Vault"),
                                        ] {
                                            let active = self.settings_tab == tab;
                                            let resp = ui.add_sized(
                                                [158.0, 30.0],
                                                egui::Button::new(
                                                    RichText::new(label)
                                                        .size(13.0)
                                                        .color(if active {
                                                            self.palette.accent_bright
                                                        } else {
                                                            self.palette.text_secondary
                                                        }),
                                                )
                                                .fill(if active {
                                                    self.palette.active_item
                                                } else {
                                                    egui::Color32::TRANSPARENT
                                                })
                                                .corner_radius(CornerRadius::same(6)),
                                            );
                                            if resp.clicked() {
                                                self.settings_tab = tab;
                                            }
                                        }
                                    });
                                });

                            ui.add_space(16.0);

                            // Right scrollable settings pane (#1c1c1c)
                            ScrollArea::vertical().id_salt("settings_scroll").show(ui, |ui| {
                                ui.set_min_width(560.0);
                                match self.settings_tab {
                                    SettingsTab::General => {
                                        ui.label(RichText::new("General").font(bold_font(20.0)).color(self.palette.text));
                                        ui.add_space(12.0);
                                        ui.horizontal(|ui| {
                                            ui.add_sized([170.0, 24.0], egui::Label::new(RichText::new("Daily notes folder").size(15.0).color(self.palette.text)));
                                            if ui.text_edit_singleline(&mut self.workspace.daily_notes_folder).changed() {
                                                self.workspace_dirty = true;
                                            }
                                        });
                                        ui.add_space(8.0);
                                        ui.horizontal(|ui| {
                                            ui.add_sized([170.0, 24.0], egui::Label::new(RichText::new("Date format").size(15.0).color(self.palette.text)));
                                            if ui.text_edit_singleline(&mut self.workspace.daily_date_format).changed() {
                                                self.workspace_dirty = true;
                                            }
                                        });
                                        ui.add_space(12.0);
                                        ui.separator();
                                        ui.add_space(10.0);
                                        ui.horizontal(|ui| {
                                            ui.label(RichText::new("Expand YAML Properties by default").size(15.0).color(self.palette.text));
                                            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                                toggle_switch(ui, &mut self.props_expanded, &self.palette);
                                            });
                                        });
                                    }
                                    SettingsTab::Editor => {
                                        ui.label(RichText::new("Editor").font(bold_font(20.0)).color(self.palette.text));
                                        ui.add_space(12.0);
                                        ui.horizontal(|ui| {
                                            ui.vertical(|ui| {
                                                ui.label(RichText::new("Readable line length").size(15.0).color(self.palette.text));
                                                ui.label(RichText::new("Center the document column at a comfortable reading width.").size(12.0).color(self.palette.muted));
                                            });
                                            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                                toggle_switch(ui, &mut self.readable_line_length, &self.palette);
                                            });
                                        });
                                        ui.add_space(12.0);
                                        ui.separator();
                                        ui.add_space(10.0);
                                        if ui
                                            .add(egui::Slider::new(&mut self.workspace.font_size, 12.0..=22.0).text("Base font size (px)"))
                                            .changed()
                                        {
                                            theme_changed = true;
                                        }
                                        ui.add_space(6.0);
                                        if ui
                                            .add(egui::Slider::new(&mut self.workspace.line_width, 520.0..=1100.0).text("Readable line width (px)"))
                                            .changed()
                                        {
                                            theme_changed = true;
                                        }
                                        ui.add_space(8.0);
                                        ui.label(
                                            RichText::new("Golden-ratio heading scale tracks body font size automatically.")
                                                .size(12.0)
                                                .color(self.palette.muted),
                                        );
                                    }
                                    SettingsTab::Appearance => {
                                        ui.label(RichText::new("Appearance").font(bold_font(20.0)).color(self.palette.text));
                                        ui.add_space(8.0);
                                        ui.label(
                                            RichText::new("Theme Presets (.vault/themes/*.toml)")
                                                .size(12.0)
                                                .color(self.palette.muted),
                                        );
                                        ui.add_space(6.0);
                                        // 4 styled theme cards
                                        ui.horizontal_wrapped(|ui| {
                                            ui.spacing_mut().item_spacing = egui::vec2(8.0, 8.0);
                                            for t in &self.themes {
                                                let active = t.name == self.workspace.active_theme;
                                                let bg = hex_to_color32(&t.colors.background_primary);
                                                let sb = hex_to_color32(&t.colors.background_secondary);
                                                let ac = hex_to_color32(&t.colors.accent_bright);
                                                let fg = hex_to_color32(&t.colors.text_primary);
                                                let card = Frame::new()
                                                    .fill(sb)
                                                    .stroke(Stroke::new(
                                                        if active { 2.0_f32 } else { 1.0_f32 },
                                                        if active { self.palette.accent_bright } else { self.palette.border },
                                                    ))
                                                    .corner_radius(CornerRadius::same(8))
                                                    .inner_margin(Margin::same(10));
                                                let inner_resp = card.show(ui, |ui| {
                                                    ui.set_width(110.0);
                                                    let (sw_rect, _) = ui.allocate_exact_size(egui::vec2(110.0, 34.0), egui::Sense::hover());
                                                    ui.painter().rect_filled(sw_rect, CornerRadius::same(4), bg);
                                                    ui.painter().circle_filled(sw_rect.right_center() - egui::vec2(16.0, 0.0), 7.0, ac);
                                                    ui.add_space(4.0);
                                                    ui.label(RichText::new(&t.name).font(bold_font(12.5)).color(fg));
                                                });
                                                if ui
                                                    .interact(inner_resp.response.rect, ui.id().with(&t.name), egui::Sense::click())
                                                    .clicked()
                                                {
                                                    self.workspace.active_theme = t.name.clone();
                                                    self.workspace.accent_override = None;
                                                    let c = hex_to_color32(&t.colors.accent);
                                                    self.accent_picker_rgb = [
                                                        c.r() as f32 / 255.0,
                                                        c.g() as f32 / 255.0,
                                                        c.b() as f32 / 255.0,
                                                    ];
                                                    theme_changed = true;
                                                }
                                            }
                                        });

                                        ui.add_space(14.0);
                                        ui.separator();
                                        ui.add_space(10.0);
                                        ui.label(RichText::new("Accent color").size(15.0).color(self.palette.text));
                                        ui.add_space(6.0);
                                        const SWATCHES: &[(&str, &str)] = &[
                                            ("Violet", "#7c3aed"),
                                            ("Blue", "#027aff"),
                                            ("Green", "#44cf6e"),
                                            ("Orange", "#e9973f"),
                                            ("Pink", "#fa99cd"),
                                            ("Cyan", "#53dfdd"),
                                            ("Red", "#fb464c"),
                                        ];
                                        ui.horizontal(|ui| {
                                            ui.spacing_mut().item_spacing.x = 8.0;
                                            for (name, hex) in SWATCHES {
                                                let col = hex_to_color32(hex);
                                                let active = self
                                                    .workspace
                                                    .accent_override
                                                    .as_deref()
                                                    .map(|a| a.eq_ignore_ascii_case(hex))
                                                    .unwrap_or(false);
                                                let (sr, sresp) = ui.allocate_exact_size(egui::vec2(24.0, 24.0), egui::Sense::click());
                                                ui.painter().circle_filled(sr.center(), 10.0, col);
                                                if active {
                                                    ui.painter().circle_stroke(
                                                        sr.center(),
                                                        12.0,
                                                        Stroke::new(2.0_f32, self.palette.text),
                                                    );
                                                }
                                                if sresp.on_hover_text(*name).clicked() {
                                                    self.workspace.accent_override = Some((*hex).to_string());
                                                    self.accent_picker_rgb = [
                                                        col.r() as f32 / 255.0,
                                                        col.g() as f32 / 255.0,
                                                        col.b() as f32 / 255.0,
                                                    ];
                                                    theme_changed = true;
                                                }
                                            }
                                            ui.add_space(6.0);
                                            if ui.color_edit_button_rgb(&mut self.accent_picker_rgb).changed() {
                                                let rgb = [
                                                    (self.accent_picker_rgb[0] * 255.0) as u8,
                                                    (self.accent_picker_rgb[1] * 255.0) as u8,
                                                    (self.accent_picker_rgb[2] * 255.0) as u8,
                                                ];
                                                self.workspace.accent_override = Some(rgb_to_hex(rgb));
                                                theme_changed = true;
                                            }
                                            if ui.small_button("Reset").clicked() {
                                                self.workspace.accent_override = None;
                                                theme_changed = true;
                                            }
                                            if ui.small_button("Reload TOML").clicked() {
                                                reload_toml = true;
                                            }
                                        });
                                        ui.add_space(8.0);
                                        ui.label(
                                            RichText::new(format!("Folder: {}", themes_dir(&self.vault_root).display()))
                                                .monospace()
                                                .size(12.0)
                                                .color(self.palette.faint),
                                        );
                                    }
                                    SettingsTab::Hotkeys => {
                                        ui.label(RichText::new("Hotkeys (.vault/hotkeys.toml)").font(bold_font(20.0)).color(self.palette.text));
                                        ui.add_space(10.0);
                                        let mut hk_changed = false;
                                        let keys: Vec<String> = self.hotkeys.bindings.keys().cloned().collect();
                                        for k in keys {
                                            ui.horizontal(|ui| {
                                                ui.add_sized(
                                                    [200.0, 24.0],
                                                    egui::Label::new(
                                                        RichText::new(&k)
                                                            .monospace()
                                                            .size(12.0)
                                                            .color(self.palette.text_secondary),
                                                    ),
                                                );
                                                if let Some(val) = self.hotkeys.bindings.get_mut(&k) {
                                                    if ui.add(TextEdit::singleline(val).desired_width(150.0)).changed() {
                                                        hk_changed = true;
                                                    }
                                                }
                                            });
                                        }
                                        if hk_changed {
                                            let _ = save_hotkeys(&self.vault_root, &self.hotkeys);
                                        }
                                    }
                                    SettingsTab::CorePlugins => {
                                        ui.label(RichText::new("Core Plugins").font(bold_font(20.0)).color(self.palette.text));
                                        ui.add_space(10.0);
                                        let manifests = self.plugins.manifests();
                                        let mut toggle_plugin: Option<(String, bool)> = None;
                                        for m in manifests {
                                            let mut enabled = m.enabled;
                                            Frame::new()
                                                .fill(self.palette.bg_secondary)
                                                .stroke(Stroke::new(1.0_f32, self.palette.border))
                                                .corner_radius(CornerRadius::same(6))
                                                .inner_margin(Margin::symmetric(12, 10))
                                                .show(ui, |ui| {
                                                    ui.set_width(ui.available_width());
                                                    ui.horizontal(|ui| {
                                                        ui.vertical(|ui| {
                                                            ui.label(
                                                                RichText::new(format!("{}  v{}", m.name, m.version))
                                                                    .size(15.0)
                                                                    .color(self.palette.text),
                                                            );
                                                            ui.label(
                                                                RichText::new(&m.description)
                                                                    .size(12.0)
                                                                    .color(self.palette.muted),
                                                            );
                                                        });
                                                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                                            if toggle_switch(ui, &mut enabled, &self.palette).changed() {
                                                                toggle_plugin = Some((m.id, enabled));
                                                            }
                                                        });
                                                    });
                                                });
                                            ui.add_space(6.0);
                                        }
                                        if let Some((pid, val)) = toggle_plugin {
                                            self.plugins.set_enabled(&pid, val);
                                            let _ = self.plugins.save_state(&self.vault_root);
                                        }
                                    }
                                    SettingsTab::Vault => {
                                        ui.label(RichText::new("Vault & Backup").font(bold_font(20.0)).color(self.palette.text));
                                        ui.add_space(10.0);
                                        ui.label(
                                            RichText::new(self.vault_root.display().to_string())
                                                .monospace()
                                                .size(12.0)
                                                .color(self.palette.text_secondary),
                                        );
                                        ui.add_space(10.0);
                                        ui.horizontal(|ui| {
                                            if ui.button("Open Vault…").clicked() {
                                                pick_vault = true;
                                            }
                                            if ui.button("Export Vault Backup…").clicked() {
                                                if let Some(dest) = rfd::FileDialog::new().pick_folder() {
                                                    match export_vault_backup(&self.vault_root, &dest) {
                                                        Ok(r) => self.set_status(format!(
                                                            "Exported {} files",
                                                            r.exported_files
                                                        )),
                                                        Err(e) => self.set_status(format!("Export failed: {e}")),
                                                    }
                                                }
                                            }
                                            if ui.button("Import Files…").clicked() {
                                                if let Some(files) = rfd::FileDialog::new()
                                                    .add_filter("Notes & Media", &["md", "canvas", "png", "jpg", "jpeg", "webp", "svg"])
                                                    .pick_files()
                                                {
                                                    match import_files_into_vault(&self.vault_root, &files) {
                                                        Ok(r) => {
                                                            let _ = self.db.scan_vault(&self.vault_root);
                                                            self.refresh_index_cache();
                                                            self.set_status(format!(
                                                                "Imported {} notes, {} images",
                                                                r.imported_notes, r.imported_attachments
                                                            ));
                                                        }
                                                        Err(e) => self.set_status(format!("Import failed: {e}")),
                                                    }
                                                }
                                            }
                                        });
                                    }
                                }
                            });
                        });
                    });

                if reload_toml {
                    self.reload_themes(ctx);
                }
                if theme_changed {
                    self.reapply_theme(ctx);
                    self.workspace_dirty = true;
                }
                if pick_vault {
                    self.execute_command(CommandId::OpenVault, ctx);
                }
                if !open {
                    self.modal = ModalKind::None;
                }
            }
        }
    }
}

impl eframe::App for GraphiteApp {
    fn update(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        self.poll_watcher(ctx);
        self.handle_shortcuts(ctx);
        self.flush_dirty_buffers(false);

        if self.workspace_dirty {
            let _ = save_workspace_state(&self.vault_root, &self.workspace);
            self.workspace_dirty = false;
        }

        // Ctrl+S forces immediate atomic save
        if ctx.input(|i| (i.modifiers.command || i.modifiers.ctrl) && i.key_pressed(Key::S)) {
            self.flush_dirty_buffers(true);
            self.set_status("Saved");
        }

        self.show_tab_bar(ctx);
        self.show_status_bar(ctx);
        self.show_ribbon(ctx);
        self.show_left_sidebar(ctx);
        self.show_right_sidebar(ctx);

        egui::CentralPanel::default()
            .frame(
                Frame::new()
                    .fill(self.palette.bg_primary)
                    .inner_margin(Margin::same(0)),
            )
            .show(ctx, |ui| {
                self.show_center_workspace(ui);
            });

        self.show_modals(ctx);
    }

    fn on_exit(&mut self, _gl: Option<&eframe::glow::Context>) {
        self.flush_dirty_buffers(true);
        let _ = save_workspace_state(&self.vault_root, &self.workspace);
    }
}

fn ribbon_btn(
    ui: &mut Ui,
    glyph: &str,
    tooltip: &str,
    active: bool,
    palette: &ResolvedPalette,
) -> bool {
    let color = if active { palette.accent_bright } else { palette.muted };
    let bg = if active { palette.selection } else { egui::Color32::TRANSPARENT };
    ui.add(
        egui::Button::new(RichText::new(glyph).size(17.0).color(color))
            .fill(bg)
            .min_size(egui::vec2(32.0, 32.0)),
    )
    .on_hover_text(tooltip)
    .clicked()
}

fn render_highlighted_snippet(ui: &mut Ui, snippet: &str, palette: &ResolvedPalette) {
    let highlight_bg = egui::Color32::from_rgba_unmultiplied(
        palette.yellow.r(),
        palette.yellow.g(),
        palette.yellow.b(),
        60,
    );
    ui.horizontal_wrapped(|ui| {
        ui.spacing_mut().item_spacing.x = 0.0;
        let mut rest = snippet;
        while let Some(open) = rest.find('«') {
            if open > 0 {
                ui.label(
                    RichText::new(&rest[..open])
                        .size(12.0)
                        .color(palette.text_secondary),
                );
            }
            let after_open = &rest[open + '«'.len_utf8()..];
            if let Some(close) = after_open.find('»') {
                let matched = &after_open[..close];
                if !matched.is_empty() {
                    ui.label(
                        RichText::new(matched)
                            .size(12.0)
                            .color(palette.text)
                            .background_color(highlight_bg),
                    );
                }
                rest = &after_open[close + '»'.len_utf8()..];
            } else {
                ui.label(
                    RichText::new(after_open)
                        .size(12.0)
                        .color(palette.text_secondary),
                );
                return;
            }
        }
        if !rest.is_empty() {
            ui.label(
                RichText::new(rest)
                    .size(12.0)
                    .color(palette.text_secondary),
            );
        }
    });
}

fn note_stem(path: &str) -> &str {
    path.rsplit('/').next().unwrap_or(path).trim_end_matches(".md")
}

fn now_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

fn default_vault_path() -> PathBuf {
    std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(|h| PathBuf::from(h).join("GraphiteVault"))
        .unwrap_or_else(|| PathBuf::from("GraphiteVault"))
}
