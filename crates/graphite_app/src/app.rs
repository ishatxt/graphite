use crate::canvas_view::{CanvasAction, CanvasViewState};
use crate::graph_view::{show_local_graph, GraphCanvasState};
use crate::markdown_view::{build_markdown_layout_job, render_reading_view, ReadingAction};
use crate::theme_ui::{hex_to_color32, ResolvedPalette};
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

#[derive(Debug, Clone, Copy)]
enum CommandId {
    QuickSwitcher,
    CommandPalette,
    ToggleGraph,
    DailyNote,
    NewNote,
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
    CommandEntry { id: CommandId::NewFolder, label: "File: Create New Folder", shortcut_key: None },
    CommandEntry { id: CommandId::ToggleMode, label: "Editor: Cycle Edit / Split / Read Mode", shortcut_key: Some("toggle_mode") },
    CommandEntry { id: CommandId::ToggleSplitPane, label: "Editor: Toggle Split Second Note", shortcut_key: None },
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

    // Modals
    modal: ModalKind,
    switcher_query: String,
    command_query: String,
    accent_picker_rgb: [f32; 3],
    workspace_dirty: bool,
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
            .unwrap_or_else(GraphiteTheme::obsidian_dark);
        let palette = ResolvedPalette::from_theme(
            &active_theme,
            workspace.accent_override.as_deref(),
            workspace.font_size,
        );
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
            switcher_query: String::new(),
            command_query: String::new(),
            accent_picker_rgb,
            workspace_dirty: false,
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
            .unwrap_or_else(GraphiteTheme::obsidian_dark)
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
        self.workspace.active_tab = Some(rel_path.to_string());
        self.title_edit_buf = note_stem(rel_path).to_string();
        self.show_graph_view = false;
        self.workspace_dirty = true;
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
        let (ctrl_o, ctrl_p, ctrl_g, ctrl_d, ctrl_n, ctrl_e, ctrl_b, ctrl_comma, ctrl_shift_f, esc) =
            ctx.input(|i| {
                let cmd = i.modifiers.command || i.modifiers.ctrl;
                (
                    cmd && !i.modifiers.shift && i.key_pressed(Key::O),
                    cmd && !i.modifiers.shift && i.key_pressed(Key::P),
                    cmd && !i.modifiers.shift && i.key_pressed(Key::G),
                    cmd && !i.modifiers.shift && i.key_pressed(Key::D),
                    cmd && !i.modifiers.shift && i.key_pressed(Key::N),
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
            self.execute_command(CommandId::CommandPalette, ctx);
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
            }
            CommandId::CommandPalette => {
                self.modal = ModalKind::CommandPalette;
                self.command_query.clear();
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
            CommandId::NewFolder => {
                self.workspace.left_sidebar_open = true;
                self.left_tab = LeftTab::Files;
                self.creating_folder = true;
                self.new_folder_name.clear();
            }
            CommandId::ToggleMode => {
                self.editor_mode = match self.editor_mode {
                    EditorMode::Edit => EditorMode::Split,
                    EditorMode::Split => EditorMode::Read,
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
                    .stroke(Stroke::new(1.0_f32, self.palette.border))
                    .inner_margin(Margin::symmetric(4, 10)),
            )
            .show(ctx, |ui| {
                ui.vertical_centered(|ui| {
                    ui.spacing_mut().item_spacing.y = 8.0;
                    if ribbon_btn(ui, "⌖", "Quick Switcher (Ctrl+O)", self.modal == ModalKind::QuickSwitcher, &self.palette) {
                        self.execute_command(CommandId::QuickSwitcher, ctx);
                    }
                    if ribbon_btn(ui, "◈", "Global Graph (Ctrl+G)", self.show_graph_view, &self.palette) {
                        self.execute_command(CommandId::ToggleGraph, ctx);
                    }
                    if ribbon_btn(ui, "◫", "Daily Note (Ctrl+D)", false, &self.palette) {
                        self.execute_command(CommandId::DailyNote, ctx);
                    }
                    if ribbon_btn(ui, "⌘", "Command Palette (Ctrl+P)", self.modal == ModalKind::CommandPalette, &self.palette) {
                        self.execute_command(CommandId::CommandPalette, ctx);
                    }
                    if ribbon_btn(ui, "⌕", "Search (Ctrl+Shift+F)", self.workspace.left_sidebar_open && self.left_tab == LeftTab::Search, &self.palette) {
                        self.workspace.left_sidebar_open = true;
                        self.left_tab = LeftTab::Search;
                    }
                    if ribbon_btn(ui, "◧", "Toggle Left Sidebar (Ctrl+B)", self.workspace.left_sidebar_open, &self.palette) {
                        self.execute_command(CommandId::ToggleLeftSidebar, ctx);
                    }
                    let plugin_actions = self.plugins.enabled_ribbon_actions();
                    for act in plugin_actions {
                        if ribbon_btn(ui, &act.glyph, &act.tooltip, false, &self.palette) {
                            self.run_plugin_command(&act.plugin_id, &act.command_id);
                        }
                    }

                    ui.with_layout(egui::Layout::bottom_up(egui::Align::Center), |ui| {
                        ui.spacing_mut().item_spacing.y = 8.0;
                        if ribbon_btn(ui, "⚙", "Settings (Ctrl+,)", self.modal == ModalKind::Settings, &self.palette) {
                            self.execute_command(CommandId::OpenSettings, ctx);
                        }
                        if ribbon_btn(ui, "📂", "Open Vault Folder", false, &self.palette) {
                            self.execute_command(CommandId::OpenVault, ctx);
                        }
                    });
                });
            });
    }

    fn show_left_sidebar(&mut self, ctx: &egui::Context) {
        if !self.workspace.left_sidebar_open {
            return;
        }
        let panel = SidePanel::left("left_sidebar")
            .default_width(self.workspace.left_sidebar_width)
            .width_range(180.0..=440.0)
            .resizable(true)
            .frame(
                Frame::new()
                    .fill(self.palette.bg_secondary)
                    .stroke(Stroke::new(1.0, self.palette.border))
                    .inner_margin(Margin::same(8)),
            )
            .show(ctx, |ui| {
                // Header tabs
                ui.horizontal(|ui| {
                    ui.selectable_value(&mut self.left_tab, LeftTab::Files, "Files");
                    ui.selectable_value(&mut self.left_tab, LeftTab::Search, "Search");
                    ui.selectable_value(&mut self.left_tab, LeftTab::Bookmarks, "Stars");
                });
                ui.separator();

                match self.left_tab {
                    LeftTab::Files => self.show_file_explorer(ui),
                    LeftTab::Search => self.show_global_search(ui),
                    LeftTab::Bookmarks => self.show_bookmarks(ui),
                }
            });
        self.workspace.left_sidebar_width = panel.response.rect.width();
    }

    fn show_file_explorer(&mut self, ui: &mut Ui) {
        ui.horizontal(|ui| {
            if ui.small_button("+ Note").clicked() {
                self.creating_note = !self.creating_note;
                self.creating_folder = false;
                self.new_note_name.clear();
            }
            if ui.small_button("+ Folder").clicked() {
                self.creating_folder = !self.creating_folder;
                self.creating_note = false;
                self.new_folder_name.clear();
            }
            if ui.small_button("+ Canvas").on_hover_text("Create JSON Canvas board").clicked() {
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
            let sort_label = match self.sort_mode {
                SortMode::Alpha => "A–Z",
                SortMode::Modified => "New",
            };
            if ui.small_button(sort_label).on_hover_text("Toggle sort order").clicked() {
                self.sort_mode = match self.sort_mode {
                    SortMode::Alpha => SortMode::Modified,
                    SortMode::Modified => SortMode::Alpha,
                };
            }
        });

        if self.creating_note {
            ui.horizontal(|ui| {
                let resp = ui.add(
                    TextEdit::singleline(&mut self.new_note_name)
                        .hint_text("Folder/Note name")
                        .desired_width(145.0),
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
                        .desired_width(145.0),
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
        let mut pending_delete: Option<String> = None;
        let mut pending_export: Option<String> = None;
        let mut pending_move: Option<(String, String)> = None;
        let mut pending_rename_commit: Option<(String, String)> = None;
        let all_folders = self.folders.clone();

        ScrollArea::vertical().id_salt("file_tree_scroll").show(ui, |ui| {
            // Root-level notes
            for n in notes_sorted.iter().filter(|n| !n.path.contains('/')) {
                self.render_note_row(
                    ui,
                    n,
                    &all_folders,
                    &mut pending_open,
                    &mut pending_delete,
                    &mut pending_export,
                    &mut pending_move,
                    &mut pending_rename_commit,
                );
            }

            // Folder sections
            for folder in &all_folders {
                let prefix = format!("{folder}/");
                let children: Vec<&NoteMeta> = notes_sorted
                    .iter()
                    .filter(|n| n.path.starts_with(&prefix) && !n.path[prefix.len()..].contains('/'))
                    .collect();
                egui::CollapsingHeader::new(
                    RichText::new(folder).color(self.palette.muted).strong(),
                )
                .default_open(true)
                .show(ui, |ui| {
                    for n in children {
                        self.render_note_row(
                            ui,
                            n,
                            &all_folders,
                            &mut pending_open,
                            &mut pending_delete,
                            &mut pending_export,
                            &mut pending_move,
                            &mut pending_rename_commit,
                        );
                    }
                });
            }

            if !self.canvas_files.is_empty() {
                ui.add_space(6.0);
                let boards = self.canvas_files.clone();
                egui::CollapsingHeader::new(
                    RichText::new("Canvas Boards").color(self.palette.muted).strong(),
                )
                .default_open(true)
                .show(ui, |ui| {
                    for board in boards {
                        let is_active = self.workspace.active_tab.as_deref() == Some(board.as_str());
                        let label = board
                            .rsplit('/')
                            .next()
                            .unwrap_or(&board)
                            .trim_end_matches(".canvas");
                        if ui
                            .selectable_label(
                                is_active,
                                RichText::new(format!("▦ {label}")).color(if is_active {
                                    self.palette.accent_bright
                                } else {
                                    self.palette.text
                                }),
                            )
                            .clicked()
                        {
                            pending_open = Some(board);
                        }
                    }
                });
            }
        });

        if let Some((old_p, new_name)) = pending_rename_commit {
            self.commit_rename(&old_p, &new_name);
        }
        if let Some(p) = pending_open {
            self.open_note(&p);
        }
        if let Some((p, folder)) = pending_move {
            if let Ok(report) = move_note(&self.vault_root, &p, &folder) {
                let _ = self.db.remove_note(&p);
                if let Ok(text) = fs::read_to_string(self.vault_root.join(&report.new_rel_path)) {
                    let _ = self.db.upsert_note(&report.new_rel_path, &text, now_secs());
                }
                if self.workspace.active_tab.as_deref() == Some(p.as_str()) {
                    self.workspace.active_tab = Some(report.new_rel_path.clone());
                }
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
                }
                self.refresh_index_cache();
                self.set_status(format!("Deleted {p}"));
            }
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn render_note_row(
        &mut self,
        ui: &mut Ui,
        note: &NoteMeta,
        all_folders: &[String],
        pending_open: &mut Option<String>,
        pending_delete: &mut Option<String>,
        pending_export: &mut Option<String>,
        pending_move: &mut Option<(String, String)>,
        pending_rename_commit: &mut Option<(String, String)>,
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
        let label = RichText::new(&note.title).color(if is_active {
            self.palette.accent_bright
        } else {
            self.palette.text
        });
        let resp = ui.selectable_label(is_active, label);
        if resp.clicked() {
            *pending_open = Some(note.path.clone());
        }
        resp.context_menu(|ui| {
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
            if ui.button("Export Note…").clicked() {
                *pending_export = Some(note.path.clone());
                ui.close_menu();
            }
            if ui.button(RichText::new("Delete").color(self.palette.danger)).clicked() {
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
                    .hint_text("SQLite FTS5 search…")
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
        ui.separator();

        let hits = self.search_hits.clone();
        let mut open_hit: Option<String> = None;
        ScrollArea::vertical().id_salt("search_scroll").show(ui, |ui| {
            ui.label(
                RichText::new(format!("{} matches", hits.len()))
                    .small()
                    .color(self.palette.faint),
            );
            for hit in hits {
                Frame::new()
                    .fill(self.palette.bg_primary)
                    .stroke(Stroke::new(1.0, self.palette.border))
                    .corner_radius(CornerRadius::same(5))
                    .inner_margin(Margin::same(8))
                    .show(ui, |ui| {
                        ui.set_width(ui.available_width());
                        if ui
                            .link(RichText::new(&hit.title).strong().color(self.palette.accent_bright))
                            .clicked()
                        {
                            open_hit = Some(hit.path.clone());
                        }
                        ui.label(
                            RichText::new(&hit.snippet)
                                .small()
                                .color(self.palette.muted),
                        );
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
            .width_range(210.0..=440.0)
            .resizable(true)
            .frame(
                Frame::new()
                    .fill(self.palette.bg_secondary)
                    .stroke(Stroke::new(1.0, self.palette.border))
                    .inner_margin(Margin::same(8)),
            )
            .show(ctx, |ui| {
                ui.horizontal_wrapped(|ui| {
                    ui.selectable_value(&mut self.right_tab, RightTab::Backlinks, "Links");
                    ui.selectable_value(&mut self.right_tab, RightTab::Outgoing, "Out");
                    ui.selectable_value(&mut self.right_tab, RightTab::Tags, "Tags");
                    ui.selectable_value(&mut self.right_tab, RightTab::Outline, "Outline");
                    ui.selectable_value(&mut self.right_tab, RightTab::LocalGraph, "Graph");
                });
                ui.separator();

                let active = self.workspace.active_tab.clone();
                match self.right_tab {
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
                                    ui.label(RichText::new("No outgoing links.").small().color(self.palette.faint));
                                }
                                for (target, is_embed) in outs {
                                    let prefix = if is_embed { "![[" } else { "[[" };
                                    if ui.link(format!("{prefix}{target}]]")).clicked() {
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
                        let tags = self.db.get_tags_with_counts().unwrap_or_default();
                        let mut filter_tag = None;
                        ScrollArea::vertical().id_salt("tags_scroll").show(ui, |ui| {
                            for tc in tags {
                                ui.horizontal(|ui| {
                                    if ui
                                        .link(
                                            RichText::new(format!("#{}", tc.tag))
                                                .color(self.palette.accent_bright),
                                        )
                                        .clicked()
                                    {
                                        filter_tag = Some(tc.tag);
                                    }
                                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                        ui.label(
                                            RichText::new(tc.count.to_string())
                                                .monospace()
                                                .small()
                                                .color(self.palette.faint),
                                        );
                                    });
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
                            ScrollArea::vertical().id_salt("outline_scroll").show(ui, |ui| {
                                if headings.is_empty() {
                                    ui.label(RichText::new("No headings.").small().color(self.palette.faint));
                                }
                                for h in headings {
                                    ui.horizontal(|ui| {
                                        ui.add_space(((h.level.saturating_sub(1)) * 10) as f32);
                                        ui.label(
                                            RichText::new(&h.text)
                                                .size(12.5)
                                                .color(if h.level <= 2 {
                                                    self.palette.text
                                                } else {
                                                    self.palette.muted
                                                }),
                                        );
                                    });
                                }
                            });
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
                }
            });
        self.workspace.right_sidebar_width = panel.response.rect.width();
    }

    fn show_backlinks_panel(&mut self, ui: &mut Ui, note_path: &str) {
        let backlinks = self.db.get_backlinks(note_path).unwrap_or_default();
        let unlinked = self.db.get_unlinked_mentions(note_path).unwrap_or_default();
        let mut open_p: Option<String> = None;
        let mut link_source: Option<String> = None;

        ScrollArea::vertical().id_salt("backlinks_scroll").show(ui, |ui| {
            ui.label(
                RichText::new(format!("Linked Mentions ({})", backlinks.len()))
                    .strong()
                    .small()
                    .color(self.palette.muted),
            );
            for bl in &backlinks {
                Frame::new()
                    .fill(self.palette.bg_primary)
                    .stroke(Stroke::new(1.0, self.palette.border))
                    .corner_radius(CornerRadius::same(5))
                    .inner_margin(Margin::same(8))
                    .show(ui, |ui| {
                        ui.set_width(ui.available_width());
                        if ui
                            .link(RichText::new(&bl.source_title).color(self.palette.accent_bright))
                            .clicked()
                        {
                            open_p = Some(bl.source_path.clone());
                        }
                        ui.label(RichText::new(&bl.context).small().color(self.palette.muted));
                    });
            }

            ui.add_space(10.0);
            ui.label(
                RichText::new(format!("Unlinked Mentions ({})", unlinked.len()))
                    .strong()
                    .small()
                    .color(self.palette.muted),
            );
            for um in &unlinked {
                Frame::new()
                    .fill(self.palette.bg_primary)
                    .stroke(Stroke::new(1.0, self.palette.border))
                    .corner_radius(CornerRadius::same(5))
                    .inner_margin(Margin::same(8))
                    .show(ui, |ui| {
                        ui.set_width(ui.available_width());
                        ui.horizontal(|ui| {
                            if ui.link(RichText::new(&um.source_title).color(self.palette.text)).clicked() {
                                open_p = Some(um.source_path.clone());
                            }
                            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                if ui.small_button("Link").clicked() {
                                    link_source = Some(um.source_path.clone());
                                }
                            });
                        });
                        ui.label(RichText::new(&um.snippet).small().color(self.palette.faint));
                    });
            }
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
                    .stroke(Stroke::new(1.0, self.palette.border))
                    .inner_margin(Margin::symmetric(10, 2)),
            )
            .show(ctx, |ui| {
                ui.horizontal(|ui| {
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
                            .monospace()
                            .small()
                            .color(self.palette.faint),
                    );
                    if self.status_time.elapsed().as_secs() < 5 {
                        ui.separator();
                        ui.label(
                            RichText::new(&self.status_message)
                                .small()
                                .color(self.palette.accent_bright),
                        );
                    }

                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        let mode_lbl = match self.editor_mode {
                            EditorMode::Edit => "Edit",
                            EditorMode::Split => "Split",
                            EditorMode::Read => "Read",
                        };
                        if ui
                            .small_button(mode_lbl)
                            .on_hover_text("Cycle editor mode (Ctrl+E)")
                            .clicked()
                        {
                            self.execute_command(CommandId::ToggleMode, ctx);
                        }
                        if ui
                            .small_button(if self.workspace.right_sidebar_open { "◨" } else { "◧" })
                            .on_hover_text("Toggle right sidebar")
                            .clicked()
                        {
                            self.execute_command(CommandId::ToggleRightSidebar, ctx);
                        }
                        ui.separator();
                        ui.label(
                            RichText::new(format!(
                                "{backlinks} backlinks · {words} words · {chars} chars"
                            ))
                            .monospace()
                            .small()
                            .color(self.palette.muted),
                        );
                    });
                });
            });
    }

    fn show_center_workspace(&mut self, ui: &mut Ui) {
        // Multi-tab bar
        ui.horizontal(|ui| {
            let tabs = self.workspace.open_tabs.clone();
            let mut close_tab: Option<String> = None;
            let mut switch_tab: Option<String> = None;
            let mut toggle_pin: Option<String> = None;

            for tab in tabs {
                let is_active = self.workspace.active_tab.as_deref() == Some(tab.as_str()) && !self.show_graph_view;
                let is_pinned = self.workspace.pinned_tabs.iter().any(|p| p == &tab);
                let dirty = self.dirty_paths.contains(&tab);
                let title = format!(
                    "{}{}{}",
                    if is_pinned { "● " } else { "" },
                    note_stem(&tab).trim_end_matches(".canvas"),
                    if dirty { "*" } else { "" }
                );
                Frame::new()
                    .fill(if is_active {
                        self.palette.bg_primary
                    } else {
                        self.palette.bg_secondary
                    })
                    .stroke(Stroke::new(1.0, if is_active { self.palette.accent } else { self.palette.border }))
                    .corner_radius(CornerRadius::same(5))
                    .inner_margin(Margin::symmetric(8, 3))
                    .show(ui, |ui| {
                        ui.horizontal(|ui| {
                            if ui
                                .selectable_label(is_active, RichText::new(title).small())
                                .clicked()
                            {
                                switch_tab = Some(tab.clone());
                            }
                            let pin_r = ui.small_button(if is_pinned { "P" } else { "·" });
                            if pin_r.on_hover_text("Pin tab").clicked() {
                                toggle_pin = Some(tab.clone());
                            }
                            if !is_pinned && ui.small_button("×").clicked() {
                                close_tab = Some(tab.clone());
                            }
                        });
                    });
            }

            if self.show_graph_view {
                ui.label(
                    RichText::new("Global Graph View")
                        .strong()
                        .color(self.palette.accent_bright),
                );
            }

            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                if let Some(active) = self.workspace.active_tab.clone() {
                    let starred = self.bookmarks.contains(&active);
                    if ui
                        .small_button(if starred { "★" } else { "☆" })
                        .on_hover_text("Toggle bookmark")
                        .clicked()
                    {
                        let _ = self.db.toggle_bookmark(&active);
                        self.refresh_index_cache();
                    }
                }
                if ui
                    .small_button(if self.workspace.split_tab.is_some() { "1-Pane" } else { "Split Note" })
                    .clicked()
                {
                    let ctx = ui.ctx().clone();
                    self.execute_command(CommandId::ToggleSplitPane, &ctx);
                }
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
        ui.separator();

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

        // Inline title + action bar (primary pane)
        if is_primary {
            ui.horizontal(|ui| {
                let title_resp = ui.add(
                    TextEdit::singleline(&mut self.title_edit_buf)
                        .font(FontId::proportional(24.0))
                        .frame(false)
                        .desired_width((ui.available_width() - 250.0).max(160.0)),
                );
                if title_resp.lost_focus() && ui.input(|i| i.key_pressed(Key::Enter)) {
                    self.commit_rename(rel_path, &self.title_edit_buf.clone());
                    return;
                }

                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    ui.selectable_value(&mut self.editor_mode, EditorMode::Read, "Read");
                    ui.selectable_value(&mut self.editor_mode, EditorMode::Split, "Split");
                    ui.selectable_value(&mut self.editor_mode, EditorMode::Edit, "Edit");
                    if ui.small_button("TODO").on_hover_text("Cycle task state").clicked() {
                        self.apply_line_transform(rel_path, 0, cycle_task_keyword_on_line);
                    }
                    if ui.small_button("⇥").on_hover_text("Indent line").clicked() {
                        self.apply_line_transform(rel_path, 0, indent_line);
                    }
                    if ui.small_button("⇤").on_hover_text("Outdent line").clicked() {
                        self.apply_line_transform(rel_path, 0, unindent_line);
                    }
                });
            });

            // Collapsible YAML Properties panel
            let current_text = self.buffers.get(rel_path).cloned().unwrap_or_default();
            let (mut props, body_slice, _) = parse_frontmatter(&current_text);
            let body_owned = body_slice.to_string();
            let mut props_changed = false;

            egui::CollapsingHeader::new(
                RichText::new(format!("Properties · {}", props.len()))
                    .small()
                    .color(self.palette.muted),
            )
            .default_open(self.props_expanded)
            .show(ui, |ui| {
                let mut remove_key: Option<String> = None;
                let keys: Vec<String> = props.keys().cloned().collect();
                for k in keys {
                    ui.horizontal(|ui| {
                        ui.label(
                            RichText::new(&k)
                                .monospace()
                                .small()
                                .color(self.palette.accent_bright),
                        );
                        if let Some(v) = props.get_mut(&k) {
                            if ui
                                .add(TextEdit::singleline(v).desired_width(240.0))
                                .changed()
                            {
                                props_changed = true;
                            }
                        }
                        if ui.small_button("×").clicked() {
                            remove_key = Some(k);
                        }
                    });
                }
                if let Some(rk) = remove_key {
                    props.remove(&rk);
                    props_changed = true;
                }
                ui.horizontal(|ui| {
                    ui.add(TextEdit::singleline(&mut self.new_prop_key).hint_text("key").desired_width(90.0));
                    ui.add(TextEdit::singleline(&mut self.new_prop_val).hint_text("value").desired_width(150.0));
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
            ui.separator();
        } else {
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
                .stroke(Stroke::new(1.0, palette.accent))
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
        let mut layouter = move |ui: &Ui, string: &str, wrap_width: f32| {
            let job = build_markdown_layout_job(string, &p_clone, wrap_width);
            ui.fonts(|f| f.layout_job(job))
        };

        let avail_h = ui.available_height().max(260.0);
        ScrollArea::vertical()
            .id_salt(format!("editor_scroll_{rel_path}"))
            .show(ui, |ui| {
                ui.set_max_width(max_width.max(320.0));
                let resp = ui.add_sized(
                    [ui.available_width(), avail_h],
                    TextEdit::multiline(buf)
                        .frame(false)
                        .lock_focus(true)
                        .layouter(&mut layouter),
                );

                // Tab / Shift+Tab bullet nesting inside focused editor
                if resp.has_focus() {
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

                if resp.changed() {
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
    }

    fn show_modals(&mut self, ctx: &egui::Context) {
        match self.modal {
            ModalKind::None => {}
            ModalKind::QuickSwitcher => {
                let mut open = true;
                egui::Window::new("Quick Switcher")
                    .open(&mut open)
                    .collapsible(false)
                    .resizable(false)
                    .anchor(egui::Align2::CENTER_TOP, [0.0, 90.0])
                    .fixed_size([480.0, 320.0])
                    .show(ctx, |ui| {
                        let resp = ui.add(
                            TextEdit::singleline(&mut self.switcher_query)
                                .hint_text("Type a note name or alias… (Enter creates if missing)")
                                .desired_width(ui.available_width()),
                        );
                        resp.request_focus();
                        let matches = self.db.fuzzy_find_notes(&self.switcher_query).unwrap_or_default();
                        let enter = ui.input(|i| i.key_pressed(Key::Enter));

                        if enter {
                            if let Some(first) = matches.first() {
                                self.open_note(&first.path);
                            } else if !self.switcher_query.trim().is_empty() {
                                let q = self.switcher_query.clone();
                                self.open_or_create_by_link(&q);
                            }
                            self.modal = ModalKind::None;
                        }

                        ui.separator();
                        ScrollArea::vertical().show(ui, |ui| {
                            for n in matches.into_iter().take(20) {
                                ui.horizontal(|ui| {
                                    if ui.selectable_label(false, RichText::new(&n.title).strong()).clicked() {
                                        self.open_note(&n.path);
                                        self.modal = ModalKind::None;
                                    }
                                    ui.label(RichText::new(&n.path).small().color(self.palette.faint));
                                });
                            }
                        });
                    });
                if !open {
                    self.modal = ModalKind::None;
                }
            }
            ModalKind::CommandPalette => {
                let mut open = true;
                let mut run_cmd: Option<CommandId> = None;
                let mut run_plugin_cmd: Option<(String, String)> = None;
                let plugin_cmds = self.plugins.enabled_commands();
                egui::Window::new("Command Palette")
                    .open(&mut open)
                    .collapsible(false)
                    .resizable(false)
                    .anchor(egui::Align2::CENTER_TOP, [0.0, 90.0])
                    .fixed_size([500.0, 340.0])
                    .show(ctx, |ui| {
                        let resp = ui.add(
                            TextEdit::singleline(&mut self.command_query)
                                .hint_text("Search commands…")
                                .desired_width(ui.available_width()),
                        );
                        resp.request_focus();
                        ui.separator();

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

                        if ui.input(|i| i.key_pressed(Key::Enter)) {
                            if let Some((_, first)) = matched.first() {
                                run_cmd = Some(first.id);
                            } else if let Some(first_p) = matched_plugins.first() {
                                run_plugin_cmd = Some((first_p.plugin_id.clone(), first_p.id.clone()));
                            }
                        }

                        ScrollArea::vertical().show(ui, |ui| {
                            for (_, cmd) in matched {
                                ui.horizontal(|ui| {
                                    if ui.selectable_label(false, cmd.label).clicked() {
                                        run_cmd = Some(cmd.id);
                                    }
                                    if let Some(hk_key) = cmd.shortcut_key {
                                        if let Some(binding) = self.hotkeys.bindings.get(hk_key) {
                                            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                                ui.label(
                                                    RichText::new(binding)
                                                        .monospace()
                                                        .small()
                                                        .color(self.palette.faint),
                                                );
                                            });
                                        }
                                    }
                                });
                            }
                            for pc in matched_plugins {
                                if ui
                                    .selectable_label(false, RichText::new(&pc.label).color(self.palette.accent_bright))
                                    .clicked()
                                {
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
                } else if !open {
                    self.modal = ModalKind::None;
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
                    .resizable(true)
                    .anchor(egui::Align2::CENTER_CENTER, [0.0, 0.0])
                    .default_size([560.0, 480.0])
                    .show(ctx, |ui| {
                        ScrollArea::vertical().show(ui, |ui| {
                            ui.heading("Appearance (TOML Themes)");
                            ui.horizontal_wrapped(|ui| {
                                for t in &self.themes {
                                    let active = t.name == self.workspace.active_theme;
                                    if ui.selectable_label(active, &t.name).clicked() {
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

                            ui.horizontal(|ui| {
                                ui.label("Accent color");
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
                                if ui.small_button("Reload TOML Themes").clicked() {
                                    reload_toml = true;
                                }
                            });
                            ui.label(
                                RichText::new(format!("Theme folder: {}", themes_dir(&self.vault_root).display()))
                                    .monospace()
                                    .small()
                                    .color(self.palette.faint),
                            );

                            ui.add_space(6.0);
                            if ui
                                .add(egui::Slider::new(&mut self.workspace.font_size, 12.0..=22.0).text("Font size"))
                                .changed()
                            {
                                theme_changed = true;
                            }
                            if ui
                                .add(egui::Slider::new(&mut self.workspace.line_width, 520.0..=1200.0).text("Editor line width"))
                                .changed()
                            {
                                theme_changed = true;
                            }

                            ui.separator();
                            ui.heading("Vault & Daily Notes");
                            ui.horizontal(|ui| {
                                ui.label(RichText::new(self.vault_root.display().to_string()).monospace().small());
                                if ui.button("Open Vault…").clicked() {
                                    pick_vault = true;
                                }
                            });
                            ui.horizontal(|ui| {
                                ui.label("Daily folder:");
                                if ui.text_edit_singleline(&mut self.workspace.daily_notes_folder).changed() {
                                    self.workspace_dirty = true;
                                }
                            });
                            ui.horizontal(|ui| {
                                ui.label("Date format:");
                                if ui.text_edit_singleline(&mut self.workspace.daily_date_format).changed() {
                                    self.workspace_dirty = true;
                                }
                            });

                            ui.separator();
                            ui.heading("Hotkeys (.vault/hotkeys.toml)");
                            let mut hk_changed = false;
                            let keys: Vec<String> = self.hotkeys.bindings.keys().cloned().collect();
                            for k in keys {
                                ui.horizontal(|ui| {
                                    ui.label(RichText::new(&k).monospace().small().color(self.palette.muted));
                                    if let Some(val) = self.hotkeys.bindings.get_mut(&k) {
                                        if ui.add(TextEdit::singleline(val).desired_width(130.0)).changed() {
                                            hk_changed = true;
                                        }
                                    }
                                });
                            }
                            if hk_changed {
                                let _ = save_hotkeys(&self.vault_root, &self.hotkeys);
                            }

                            ui.separator();
                            ui.heading("Backup & Transfer");
                            ui.horizontal(|ui| {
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

                            ui.separator();
                            ui.heading("Plugins (Pure Rust)");
                            let manifests = self.plugins.manifests();
                            let mut toggle_plugin: Option<(String, bool)> = None;
                            for m in manifests {
                                let mut enabled = m.enabled;
                                if ui
                                    .checkbox(&mut enabled, format!("{} (v{})", m.name, m.version))
                                    .on_hover_text(&m.description)
                                    .changed()
                                {
                                    toggle_plugin = Some((m.id, enabled));
                                }
                            }
                            if let Some((pid, val)) = toggle_plugin {
                                self.plugins.set_enabled(&pid, val);
                                let _ = self.plugins.save_state(&self.vault_root);
                            }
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

        self.show_ribbon(ctx);
        self.show_left_sidebar(ctx);
        self.show_right_sidebar(ctx);
        self.show_status_bar(ctx);

        egui::CentralPanel::default()
            .frame(
                Frame::new()
                    .fill(self.palette.bg_primary)
                    .inner_margin(Margin::symmetric(12, 8)),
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
        .map(|h| PathBuf::from(h).join("GraphiteVault"))
        .unwrap_or_else(|| PathBuf::from("GraphiteVault"))
}
