#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use chrono::Local;
use serde::Serialize;
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::State;
use vault_core::fs_ops::normalize_rel_path;
use vault_core::{
    atomic_write, create_folder as core_create_folder, create_note as core_create_note,
    ensure_sample_vault, link_unlinked_mention, list_vault_folders, parse_markdown,
    rename_note_and_update_links, Heading,
};
use vault_index::{
    BacklinkHit, GraphData, NoteMeta, SearchHit, TagCount, UnlinkedMention, VaultIndexDb,
};
use vault_plugins::{NoteSnapshot, PluginManifest, PluginRegistry};
use vault_theme::{
    ensure_default_configs, load_all_themes, load_workspace_state, save_workspace_state,
    GraphiteTheme, WorkspaceState,
};

struct InnerState {
    vault_root: PathBuf,
    db: VaultIndexDb,
    workspace: WorkspaceState,
    plugins: PluginRegistry,
}

struct AppState {
    inner: Mutex<InnerState>,
}

#[derive(Debug, Clone, Serialize)]
pub struct VaultInfo {
    pub vault_root: String,
    pub vault_name: String,
    pub note_count: usize,
    pub themes: Vec<GraphiteTheme>,
    pub workspace: WorkspaceState,
    pub plugins: Vec<PluginManifest>,
}

#[derive(Debug, Clone, Serialize)]
pub struct VaultTree {
    pub folders: Vec<String>,
    pub notes: Vec<NoteMeta>,
    pub bookmarks: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct NoteContent {
    pub path: String,
    pub title: String,
    pub content: String,
    pub word_count: usize,
    pub char_count: usize,
    pub frontmatter: BTreeMap<String, String>,
    pub tags: Vec<String>,
    pub headings: Vec<Heading>,
    pub reading_badges: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct NoteStats {
    pub path: String,
    pub title: String,
    pub word_count: usize,
    pub char_count: usize,
    pub frontmatter: BTreeMap<String, String>,
    pub tags: Vec<String>,
    pub headings: Vec<Heading>,
    pub reading_badges: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct BacklinksPayload {
    pub linked: Vec<BacklinkHit>,
    pub unlinked: Vec<UnlinkedMention>,
}

#[derive(Debug, Clone, Serialize)]
pub struct OutgoingLink {
    pub target: String,
    pub is_embed: bool,
    pub resolved_path: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct RenamePayload {
    pub old_rel_path: String,
    pub new_rel_path: String,
    pub updated_files: Vec<String>,
    pub rewritten_links: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct SettingsPayload {
    pub vault_root: String,
    pub vault_name: String,
    pub workspace: WorkspaceState,
    pub themes: Vec<GraphiteTheme>,
    pub plugins: Vec<PluginManifest>,
}

#[derive(Debug, Clone, Serialize)]
pub struct InitWorkspacePayload {
    pub settings: SettingsPayload,
    pub vault_path: String,
    pub tree: VaultTree,
    pub active_note_path: Option<String>,
    pub active_note_content: Option<NoteContent>,
    pub split_note_content: Option<NoteContent>,
    pub tags: Vec<TagCount>,
    pub backlinks: BacklinksPayload,
    pub outgoing: Vec<OutgoingLink>,
}

fn default_vault_path() -> PathBuf {
    std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(|h| PathBuf::from(h).join("GraphiteVault"))
        .unwrap_or_else(|| PathBuf::from("GraphiteVault"))
}

fn vault_display_name(root: &Path) -> String {
    root.file_name()
        .map(|n| n.to_string_lossy().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "GraphiteVault".to_string())
}

fn now_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

fn safe_rel_path(raw: &str) -> Result<String, String> {
    let norm = normalize_rel_path(raw);
    if norm.is_empty()
        || norm.starts_with('/')
        || norm.contains("..")
        || norm.contains(':')
    {
        return Err(format!("Invalid vault path: {raw}"));
    }
    Ok(norm)
}

fn open_vault_state(vault_root: PathBuf, scan_async: bool) -> Result<InnerState, String> {
    let _ = fs::create_dir_all(&vault_root);
    let _ = ensure_sample_vault(&vault_root);
    let _ = ensure_default_configs(&vault_root);

    let db_path = vault_root.join(".vault").join("index.sqlite");
    let mut db = VaultIndexDb::open(&db_path)
        .or_else(|_| VaultIndexDb::open_in_memory())
        .map_err(|e| e.to_string())?;

    let existing_count = db.list_notes().map(|n| n.len()).unwrap_or(0);
    if !scan_async || existing_count == 0 {
        db.scan_vault(&vault_root).map_err(|e| e.to_string())?;
    } else {
        // Warm startup: show cached WAL index instantly and refresh FTS5 in background
        let bg_root = vault_root.clone();
        let bg_db_path = db_path;
        std::thread::spawn(move || {
            if let Ok(mut bg_db) = VaultIndexDb::open(&bg_db_path) {
                let _ = bg_db.scan_vault(&bg_root);
            }
        });
    }

    let mut workspace = load_workspace_state(&vault_root);
    if workspace.open_tabs.is_empty() {
        if let Ok(notes) = db.list_notes() {
            if let Some(first) = notes
                .iter()
                .find(|n| n.path.eq_ignore_ascii_case("Welcome.md"))
                .or_else(|| notes.first())
            {
                workspace.open_tabs.push(first.path.clone());
                workspace.active_tab = Some(first.path.clone());
            }
        }
    }

    let mut plugins = PluginRegistry::with_builtins();
    plugins.load_state(&vault_root);

    Ok(InnerState {
        vault_root,
        db,
        workspace,
        plugins,
    })
}

fn build_vault_info(inner: &InnerState) -> VaultInfo {
    let note_count = inner.db.list_notes().map(|n| n.len()).unwrap_or(0);
    VaultInfo {
        vault_root: inner.vault_root.display().to_string(),
        vault_name: vault_display_name(&inner.vault_root),
        note_count,
        themes: load_all_themes(&inner.vault_root),
        workspace: inner.workspace.clone(),
        plugins: inner.plugins.manifests(),
    }
}

fn build_note_content(inner: &InnerState, rel: &str, content: String) -> NoteContent {
    let doc = parse_markdown(rel, &content);
    let snap = NoteSnapshot {
        path: rel,
        content: &content,
        word_count: doc.word_count,
    };
    let reading_badges = inner.plugins.post_process_reading_badges(&snap);
    NoteContent {
        path: rel.to_string(),
        title: doc.title,
        content,
        word_count: doc.word_count,
        char_count: doc.char_count,
        frontmatter: doc.frontmatter,
        tags: doc.tags,
        headings: doc.headings,
        reading_badges,
    }
}

#[tauri::command]
fn init_workspace(state: State<'_, AppState>) -> Result<InitWorkspacePayload, String> {
    let inner = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
    let vault_path = inner.vault_root.display().to_string();
    let settings = SettingsPayload {
        vault_root: vault_path.clone(),
        vault_name: vault_display_name(&inner.vault_root),
        workspace: inner.workspace.clone(),
        themes: load_all_themes(&inner.vault_root),
        plugins: inner.plugins.manifests(),
    };
    let tree = VaultTree {
        folders: list_vault_folders(&inner.vault_root),
        notes: inner.db.list_notes().map_err(|e| e.to_string())?,
        bookmarks: inner.db.list_bookmarks().map_err(|e| e.to_string())?,
    };
    let tags = inner.db.get_tags_with_counts().unwrap_or_default();

    let active_note_path = inner
        .workspace
        .active_tab
        .clone()
        .filter(|p| p != "__graphite_graph__");
    let active_note_content = active_note_path.as_deref().and_then(|raw| {
        let rel = safe_rel_path(raw).ok()?;
        let content = fs::read_to_string(inner.vault_root.join(&rel)).ok()?;
        Some(build_note_content(&inner, &rel, content))
    });

    let split_note_content = inner
        .workspace
        .split_tab
        .as_deref()
        .filter(|p| *p != "__graphite_graph__")
        .and_then(|raw| {
            let rel = safe_rel_path(raw).ok()?;
            let content = fs::read_to_string(inner.vault_root.join(&rel)).ok()?;
            Some(build_note_content(&inner, &rel, content))
        });

    let (backlinks, outgoing) = if let Some(ref rel) = active_note_path {
        let linked = inner.db.get_backlinks(rel).unwrap_or_default();
        let unlinked = inner.db.get_unlinked_mentions(rel).unwrap_or_default();
        let raw_out = inner.db.get_outgoing_links(rel).unwrap_or_default();
        let out = raw_out
            .into_iter()
            .map(|(target, is_embed)| OutgoingLink {
                resolved_path: inner.db.resolve_wikilink(&target).ok().flatten(),
                target,
                is_embed,
            })
            .collect();
        (BacklinksPayload { linked, unlinked }, out)
    } else {
        (
            BacklinksPayload {
                linked: Vec::new(),
                unlinked: Vec::new(),
            },
            Vec::new(),
        )
    };

    Ok(InitWorkspacePayload {
        settings,
        vault_path,
        tree,
        active_note_path,
        active_note_content,
        split_note_content,
        tags,
        backlinks,
        outgoing,
    })
}

#[tauri::command]
fn open_vault(path: Option<String>, state: State<'_, AppState>) -> Result<VaultInfo, String> {
    let mut inner = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
    if let Some(p) = path.filter(|s| !s.trim().is_empty()) {
        let next = open_vault_state(PathBuf::from(p.trim()), false)?;
        *inner = next;
    }
    Ok(build_vault_info(&inner))
}

#[tauri::command]
fn get_vault_tree(state: State<'_, AppState>) -> Result<VaultTree, String> {
    let inner = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
    let folders = list_vault_folders(&inner.vault_root);
    let notes = inner.db.list_notes().map_err(|e| e.to_string())?;
    let bookmarks = inner.db.list_bookmarks().map_err(|e| e.to_string())?;
    Ok(VaultTree {
        folders,
        notes,
        bookmarks,
    })
}

#[tauri::command]
fn read_note(rel_path: String, state: State<'_, AppState>) -> Result<NoteContent, String> {
    let inner = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
    let rel = safe_rel_path(&rel_path)?;
    let full = inner.vault_root.join(&rel);
    let content = fs::read_to_string(&full).map_err(|e| format!("Failed to read {rel}: {e}"))?;
    Ok(build_note_content(&inner, &rel, content))
}

#[tauri::command]
fn save_note(
    rel_path: String,
    content: String,
    state: State<'_, AppState>,
) -> Result<NoteStats, String> {
    let inner = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
    let rel = safe_rel_path(&rel_path)?;
    let full = inner.vault_root.join(&rel);
    atomic_write(&full, &content).map_err(|e| e.to_string())?;
    inner
        .db
        .upsert_note(&rel, &content, now_secs())
        .map_err(|e| e.to_string())?;
    let doc = parse_markdown(&rel, &content);
    let snap = NoteSnapshot {
        path: &rel,
        content: &content,
        word_count: doc.word_count,
    };
    let reading_badges = inner.plugins.post_process_reading_badges(&snap);
    Ok(NoteStats {
        path: rel,
        title: doc.title,
        word_count: doc.word_count,
        char_count: doc.char_count,
        frontmatter: doc.frontmatter,
        tags: doc.tags,
        headings: doc.headings,
        reading_badges,
    })
}

#[tauri::command]
fn create_note(
    rel_path: String,
    content: Option<String>,
    state: State<'_, AppState>,
) -> Result<NoteContent, String> {
    let inner = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
    let mut rel = safe_rel_path(&rel_path)?;
    if !rel.ends_with(".md") {
        rel.push_str(".md");
    }
    let stem = rel
        .rsplit('/')
        .next()
        .unwrap_or(&rel)
        .trim_end_matches(".md");
    let body = content.unwrap_or_else(|| format!("# {stem}\n\n"));
    core_create_note(&inner.vault_root, &rel, &body).map_err(|e| e.to_string())?;
    inner
        .db
        .upsert_note(&rel, &body, now_secs())
        .map_err(|e| e.to_string())?;
    Ok(build_note_content(&inner, &rel, body))
}

#[tauri::command]
fn create_folder(rel_path: String, state: State<'_, AppState>) -> Result<String, String> {
    let inner = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
    let rel = safe_rel_path(&rel_path)?;
    core_create_folder(&inner.vault_root, &rel).map_err(|e| e.to_string())?;
    Ok(rel)
}

#[tauri::command]
fn rename_note(
    old_path: String,
    new_path: String,
    state: State<'_, AppState>,
) -> Result<RenamePayload, String> {
    let mut inner = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
    let old_rel = safe_rel_path(&old_path)?;
    let new_rel = safe_rel_path(&new_path)?;
    let report = rename_note_and_update_links(&inner.vault_root, &old_rel, &new_rel)
        .map_err(|e| e.to_string())?;

    let root = inner.vault_root.clone();
    inner.db.scan_vault(&root).map_err(|e| e.to_string())?;

    let old_norm = report.old_rel_path.clone();
    let new_norm = report.new_rel_path.clone();
    for tab in &mut inner.workspace.open_tabs {
        if *tab == old_norm {
            *tab = new_norm.clone();
        }
    }
    for tab in &mut inner.workspace.pinned_tabs {
        if *tab == old_norm {
            *tab = new_norm.clone();
        }
    }
    if inner.workspace.active_tab.as_deref() == Some(old_norm.as_str()) {
        inner.workspace.active_tab = Some(new_norm.clone());
    }
    if inner.workspace.split_tab.as_deref() == Some(old_norm.as_str()) {
        inner.workspace.split_tab = Some(new_norm);
    }
    let _ = save_workspace_state(&inner.vault_root, &inner.workspace);

    Ok(RenamePayload {
        old_rel_path: report.old_rel_path,
        new_rel_path: report.new_rel_path,
        updated_files: report.updated_files,
        rewritten_links: report.rewritten_links,
    })
}

#[tauri::command]
fn delete_item(rel_path: String, state: State<'_, AppState>) -> Result<(), String> {
    let mut inner = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
    let rel = safe_rel_path(&rel_path)?;
    let full = inner.vault_root.join(&rel);
    if full.is_dir() {
        fs::remove_dir_all(&full).map_err(|e| e.to_string())?;
        let root = inner.vault_root.clone();
        inner.db.scan_vault(&root).map_err(|e| e.to_string())?;
        let prefix = format!("{rel}/");
        inner
            .workspace
            .open_tabs
            .retain(|t| !t.starts_with(&prefix) && t != &rel);
        inner
            .workspace
            .pinned_tabs
            .retain(|t| !t.starts_with(&prefix) && t != &rel);
        if inner
            .workspace
            .active_tab
            .as_deref()
            .is_some_and(|t| t.starts_with(&prefix) || t == rel)
        {
            inner.workspace.active_tab = inner.workspace.open_tabs.first().cloned();
        }
        if inner
            .workspace
            .split_tab
            .as_deref()
            .is_some_and(|t| t.starts_with(&prefix) || t == rel)
        {
            inner.workspace.split_tab = None;
        }
    } else if full.exists() {
        fs::remove_file(&full).map_err(|e| e.to_string())?;
        let _ = inner.db.remove_note(&rel);
        inner.workspace.open_tabs.retain(|t| t != &rel);
        inner.workspace.pinned_tabs.retain(|t| t != &rel);
        if inner.workspace.active_tab.as_deref() == Some(rel.as_str()) {
            inner.workspace.active_tab = inner.workspace.open_tabs.first().cloned();
        }
        if inner.workspace.split_tab.as_deref() == Some(rel.as_str()) {
            inner.workspace.split_tab = None;
        }
    }
    let _ = save_workspace_state(&inner.vault_root, &inner.workspace);
    Ok(())
}

#[tauri::command]
fn search_vault(
    query: String,
    path_filter: Option<String>,
    tag_filter: Option<String>,
    state: State<'_, AppState>,
) -> Result<Vec<SearchHit>, String> {
    let inner = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
    inner
        .db
        .search_fts(&query, path_filter.as_deref(), tag_filter.as_deref())
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_backlinks(rel_path: String, state: State<'_, AppState>) -> Result<BacklinksPayload, String> {
    let inner = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
    let rel = safe_rel_path(&rel_path)?;
    let linked = inner.db.get_backlinks(&rel).map_err(|e| e.to_string())?;
    let unlinked = inner
        .db
        .get_unlinked_mentions(&rel)
        .map_err(|e| e.to_string())?;
    Ok(BacklinksPayload { linked, unlinked })
}

#[tauri::command]
fn link_mention(
    source_path: String,
    target_title: String,
    state: State<'_, AppState>,
) -> Result<bool, String> {
    let inner = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
    let rel = safe_rel_path(&source_path)?;
    let updated = link_unlinked_mention(&inner.vault_root, &rel, &target_title)
        .map_err(|e| e.to_string())?;
    if updated {
        let full = inner.vault_root.join(&rel);
        let _ = inner.db.reindex_single_file(&inner.vault_root, &full);
    }
    Ok(updated)
}

#[tauri::command]
fn get_outgoing_links(
    rel_path: String,
    state: State<'_, AppState>,
) -> Result<Vec<OutgoingLink>, String> {
    let inner = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
    let rel = safe_rel_path(&rel_path)?;
    let raw = inner.db.get_outgoing_links(&rel).map_err(|e| e.to_string())?;
    let mut out = Vec::with_capacity(raw.len());
    for (target, is_embed) in raw {
        let resolved_path = inner.db.resolve_wikilink(&target).ok().flatten();
        out.push(OutgoingLink {
            target,
            is_embed,
            resolved_path,
        });
    }
    Ok(out)
}

#[tauri::command]
fn resolve_link(target: String, state: State<'_, AppState>) -> Result<Option<String>, String> {
    let inner = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
    inner.db.resolve_wikilink(&target).map_err(|e| e.to_string())
}

#[tauri::command]
fn get_tags(state: State<'_, AppState>) -> Result<Vec<TagCount>, String> {
    let inner = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
    inner.db.get_tags_with_counts().map_err(|e| e.to_string())
}

#[tauri::command]
fn get_graph_data(state: State<'_, AppState>) -> Result<GraphData, String> {
    let inner = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
    inner.db.get_graph_data().map_err(|e| e.to_string())
}

#[tauri::command]
fn toggle_bookmark(rel_path: String, state: State<'_, AppState>) -> Result<bool, String> {
    let inner = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
    let rel = safe_rel_path(&rel_path)?;
    inner.db.toggle_bookmark(&rel).map_err(|e| e.to_string())
}

#[tauri::command]
fn get_settings(state: State<'_, AppState>) -> Result<SettingsPayload, String> {
    let inner = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
    Ok(SettingsPayload {
        vault_root: inner.vault_root.display().to_string(),
        vault_name: vault_display_name(&inner.vault_root),
        workspace: inner.workspace.clone(),
        themes: load_all_themes(&inner.vault_root),
        plugins: inner.plugins.manifests(),
    })
}

#[tauri::command]
fn save_settings(
    settings: WorkspaceState,
    state: State<'_, AppState>,
) -> Result<WorkspaceState, String> {
    let mut inner = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
    save_workspace_state(&inner.vault_root, &settings).map_err(|e| e.to_string())?;
    inner.workspace = settings.clone();
    Ok(settings)
}

#[tauri::command]
fn toggle_plugin(
    plugin_id: String,
    enabled: bool,
    state: State<'_, AppState>,
) -> Result<Vec<PluginManifest>, String> {
    let mut inner = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
    inner.plugins.set_enabled(&plugin_id, enabled);
    inner
        .plugins
        .save_state(&inner.vault_root)
        .map_err(|e| e.to_string())?;
    Ok(inner.plugins.manifests())
}

#[tauri::command]
fn open_daily_note(state: State<'_, AppState>) -> Result<NoteContent, String> {
    let inner = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
    let folder = normalize_rel_path(&inner.workspace.daily_notes_folder);
    let date_fmt = if inner.workspace.daily_date_format.trim().is_empty() {
        "%Y-%m-%d"
    } else {
        inner.workspace.daily_date_format.trim()
    };
    let date_str = Local::now().format(date_fmt).to_string();
    let rel = if folder.is_empty() {
        format!("{date_str}.md")
    } else {
        format!("{folder}/{date_str}.md")
    };
    let full = inner.vault_root.join(&rel);
    if !full.exists() {
        let template = format!(
            "---\ndate: {date_str}\ntags:\n  - daily\n---\n\n# {date_str}\n\n## Focus\n- [ ] \n\n## Notes\n\n"
        );
        core_create_note(&inner.vault_root, &rel, &template).map_err(|e| e.to_string())?;
        inner
            .db
            .upsert_note(&rel, &template, now_secs())
            .map_err(|e| e.to_string())?;
        return Ok(build_note_content(&inner, &rel, template));
    }
    let content = fs::read_to_string(&full).map_err(|e| e.to_string())?;
    Ok(build_note_content(&inner, &rel, content))
}

fn main() {
    let initial = open_vault_state(default_vault_path(), true)
        .unwrap_or_else(|_| {
            let root = default_vault_path();
            InnerState {
                db: VaultIndexDb::open_in_memory().expect("failed to initialize index DB"),
                workspace: WorkspaceState::default(),
                plugins: PluginRegistry::with_builtins(),
                vault_root: root,
            }
        });

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState {
            inner: Mutex::new(initial),
        })
        .invoke_handler(tauri::generate_handler![
            init_workspace,
            open_vault,
            get_vault_tree,
            read_note,
            save_note,
            create_note,
            create_folder,
            rename_note,
            delete_item,
            search_vault,
            get_backlinks,
            link_mention,
            get_outgoing_links,
            resolve_link,
            get_tags,
            get_graph_data,
            toggle_bookmark,
            get_settings,
            save_settings,
            toggle_plugin,
            open_daily_note,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Graphite");
}
