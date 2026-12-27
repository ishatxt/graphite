#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use chrono::Local;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Condvar, Mutex, RwLock};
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
use vault_plugins::{
    atomic_write_bytes, run_save_hooks_detached, NoteSnapshot, PluginActionOutcome, PluginCommand,
    PluginManager, PluginManifest,
};
use vault_theme::{
    ensure_default_configs, load_all_themes, load_workspace_state, save_workspace_state,
    GraphiteTheme, WorkspaceState,
};

const NOTE_CACHE_MAX: usize = 256;

struct InnerState {
    vault_root: PathBuf,
    db: VaultIndexDb,
    workspace: WorkspaceState,
    plugins: PluginManager,
    note_cache: RwLock<HashMap<String, NoteContent>>,
}

struct PreBootData {
    inner: InnerState,
    init_payload: Option<InitWorkspacePayload>,
}

struct AppState {
    preboot: Arc<(Mutex<Option<PreBootData>>, Condvar)>,
    inner: Mutex<Option<InnerState>>,
    cached_init: Mutex<Option<InitWorkspacePayload>>,
}

impl AppState {
    fn finalize_preboot(&self) -> Result<(), String> {
        let mut inner_guard = self
            .inner
            .lock()
            .map_err(|_| "State lock poisoned".to_string())?;
        if inner_guard.is_some() {
            return Ok(());
        }
        let (lock, cvar) = &*self.preboot;
        let mut boot_guard = lock
            .lock()
            .map_err(|_| "Preboot lock poisoned".to_string())?;
        while boot_guard.is_none() {
            boot_guard = cvar
                .wait(boot_guard)
                .map_err(|_| "Preboot lock poisoned".to_string())?;
        }
        if let Some(data) = boot_guard.take() {
            if let Ok(mut init_guard) = self.cached_init.lock() {
                *init_guard = data.init_payload;
            }
            *inner_guard = Some(data.inner);
        }
        Ok(())
    }
}

fn cache_get(cache: &RwLock<HashMap<String, NoteContent>>, key: &str) -> Option<NoteContent> {
    cache.read().ok()?.get(key).cloned()
}

fn cache_put(cache: &RwLock<HashMap<String, NoteContent>>, key: String, value: NoteContent) {
    if let Ok(mut map) = cache.write() {
        if map.len() >= NOTE_CACHE_MAX && !map.contains_key(&key) {
            if let Some(evict) = map.keys().next().cloned() {
                map.remove(&evict);
            }
        }
        map.insert(key, value);
    }
}

fn cache_remove(cache: &RwLock<HashMap<String, NoteContent>>, key: &str) {
    if let Ok(mut map) = cache.write() {
        map.remove(key);
    }
}

fn cache_clear(cache: &RwLock<HashMap<String, NoteContent>>) {
    if let Ok(mut map) = cache.write() {
        map.clear();
    }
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

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TemplateEntry {
    pub name: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct BookmarkEntry {
    pub item_type: String,
    pub value: String,
    pub label: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct BookmarksFile {
    items: Vec<BookmarkEntry>,
}

#[derive(Debug, Clone, Serialize)]
pub struct SnapshotMeta {
    pub id: String,
    pub rel_path: String,
    pub timestamp: u64,
    pub size_bytes: u64,
    pub preview: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct CssSnippetInfo {
    pub name: String,
    pub enabled: bool,
    pub content: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct SnippetsState {
    enabled: HashSet<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct TableNoteRow {
    pub path: String,
    pub title: String,
    pub status: String,
    pub tags: Vec<String>,
    pub word_count: usize,
    pub mtime: i64,
    pub frontmatter: BTreeMap<String, String>,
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

fn norm_slashes(raw: &str) -> String {
    raw.replace('\\', "/")
}

fn safe_rel_path(raw: &str) -> Result<String, String> {
    let norm = normalize_rel_path(&norm_slashes(raw));
    if norm.is_empty()
        || norm.starts_with('/')
        || norm.contains("..")
        || norm.contains(':')
        || norm.contains('\0')
    {
        return Err(format!("Invalid vault path: {raw}"));
    }
    Ok(norm)
}

fn safe_filename(raw: &str) -> Result<String, String> {
    let name = raw.trim();
    if name.is_empty()
        || name.contains('/')
        || name.contains('\\')
        || name.contains("..")
        || name.contains(':')
        || name.contains('\0')
    {
        return Err(format!("Invalid file name: {raw}"));
    }
    Ok(name.to_string())
}

fn graphite_dir(vault_root: &Path) -> PathBuf {
    vault_root.join(".graphite")
}

fn ensure_graphite_dirs(vault_root: &Path) {
    let gdir = graphite_dir(vault_root);
    let _ = fs::create_dir_all(gdir.join("snapshots"));
    let snippets_dir = gdir.join("snippets");
    let _ = fs::create_dir_all(&snippets_dir);

    let templates_dir = vault_root.join("templates");
    if !templates_dir.exists() {
        let _ = fs::create_dir_all(&templates_dir);
        let meeting = templates_dir.join("Meeting Notes.md");
        if !meeting.exists() {
            let _ = atomic_write(
                &meeting,
                "---\ndate: {{date}}\ntags:\n  - meeting\nstatus: draft\n---\n\n# {{title}}\n\n**Date:** {{date}} {{time}}\n\n## Agenda\n- [ ] \n\n## Notes\n\n## Action Items\n- [ ] \n",
            );
        }
        let brief = templates_dir.join("Project Brief.md");
        if !brief.exists() {
            let _ = atomic_write(
                &brief,
                "---\ncreated: {{date}}\ntags:\n  - project\nstatus: planning\n---\n\n# {{title}}\n\n## Goal\n\n## Scope\n- \n\n## Milestones\n- [ ] Kickoff ({{date}})\n",
            );
        }
    }

    let sample_css = snippets_dir.join("reading-comfortable.css");
    if !sample_css.exists() {
        let _ = atomic_write(
            &sample_css,
            "/* Graphite Custom CSS Snippet — enable in Settings > Snippets */\n.reading-view p {\n  line-height: 1.75;\n}\n",
        );
    }
}

fn load_bookmarks_file(vault_root: &Path) -> BookmarksFile {
    let path = graphite_dir(vault_root).join("bookmarks.json");
    if let Ok(raw) = fs::read_to_string(path) {
        if let Ok(parsed) = serde_json::from_str::<BookmarksFile>(&raw) {
            return parsed;
        }
    }
    BookmarksFile::default()
}

fn save_bookmarks_file(vault_root: &Path, bf: &BookmarksFile) -> Result<(), String> {
    let dir = graphite_dir(vault_root);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let json = serde_json::to_string_pretty(bf).map_err(|e| e.to_string())?;
    atomic_write_bytes(&dir.join("bookmarks.json"), json.as_bytes()).map_err(|e| e.to_string())
}

fn load_snippets_state(vault_root: &Path) -> SnippetsState {
    let path = graphite_dir(vault_root).join("snippets.json");
    if let Ok(raw) = fs::read_to_string(path) {
        if let Ok(parsed) = serde_json::from_str::<SnippetsState>(&raw) {
            return parsed;
        }
    }
    SnippetsState::default()
}

fn save_snippets_state(vault_root: &Path, st: &SnippetsState) -> Result<(), String> {
    let dir = graphite_dir(vault_root);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let json = serde_json::to_string_pretty(st).map_err(|e| e.to_string())?;
    atomic_write_bytes(&dir.join("snippets.json"), json.as_bytes()).map_err(|e| e.to_string())
}

fn parse_snapshot_content(raw: &str) -> (Option<String>, Option<u64>, String) {
    if let Some(rest) = raw.strip_prefix("<!--graphite-snapshot:") {
        if let Some(end) = rest.find("-->") {
            let meta = &rest[..end];
            let body = rest[end + 3..].trim_start_matches('\n').to_string();
            if let Some((path, ts_str)) = meta.rsplit_once(':') {
                let ts = ts_str.parse::<u64>().ok();
                return (Some(norm_slashes(path)), ts, body);
            }
        }
    }
    (None, None, raw.to_string())
}

fn open_vault_state(vault_root: PathBuf, scan_async: bool) -> Result<InnerState, String> {
    let _ = fs::create_dir_all(&vault_root);
    let _ = ensure_sample_vault(&vault_root);
    let _ = ensure_default_configs(&vault_root);
    ensure_graphite_dirs(&vault_root);

    let db_path = vault_root.join(".vault").join("index.sqlite");
    let mut db = VaultIndexDb::open(&db_path)
        .or_else(|_| VaultIndexDb::open_in_memory())
        .map_err(|e| e.to_string())?;

    let existing_count = db.list_notes().map(|n| n.len()).unwrap_or(0);
    if !scan_async || existing_count == 0 {
        db.scan_vault(&vault_root).map_err(|e| e.to_string())?;
    } else {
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

    let mut plugins = PluginManager::new();
    plugins.load_state(&vault_root);

    Ok(InnerState {
        vault_root,
        db,
        workspace,
        plugins,
        note_cache: RwLock::new(HashMap::with_capacity(32)),
    })
}

fn build_vault_info(inner: &InnerState) -> VaultInfo {
    let note_count = inner.db.list_notes().map(|n| n.len()).unwrap_or(0);
    VaultInfo {
        vault_root: norm_slashes(&inner.vault_root.display().to_string()),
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
        path: norm_slashes(rel),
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

fn build_init_payload(inner: &InnerState) -> Result<InitWorkspacePayload, String> {
    let vault_path = norm_slashes(&inner.vault_root.display().to_string());
    let settings = SettingsPayload {
        vault_root: vault_path.clone(),
        vault_name: vault_display_name(&inner.vault_root),
        workspace: inner.workspace.clone(),
        themes: load_all_themes(&inner.vault_root),
        plugins: inner.plugins.manifests(),
    };
    let tree = VaultTree {
        folders: list_vault_folders(&inner.vault_root)
            .into_iter()
            .map(|f| norm_slashes(&f))
            .collect(),
        notes: inner.db.list_notes().map_err(|e| e.to_string())?,
        bookmarks: inner.db.list_bookmarks().map_err(|e| e.to_string())?,
    };
    let tags = inner.db.get_tags_with_counts().unwrap_or_default();

    let is_special_tab = |p: &str| {
        p == "__graphite_graph__"
            || p == "__graphite_table__"
            || p.starts_with("__graphite_canvas__:")
    };

    let active_note_path = inner
        .workspace
        .active_tab
        .clone()
        .filter(|p| !is_special_tab(p));
    let active_note_content = active_note_path.as_deref().and_then(|raw| {
        let rel = safe_rel_path(raw).ok()?;
        if let Some(hit) = cache_get(&inner.note_cache, &rel) {
            return Some(hit);
        }
        let content = fs::read_to_string(inner.vault_root.join(&rel)).ok()?;
        let built = build_note_content(inner, &rel, content);
        cache_put(&inner.note_cache, rel, built.clone());
        Some(built)
    });

    let split_note_content = inner
        .workspace
        .split_tab
        .as_deref()
        .filter(|p| !is_special_tab(p))
        .and_then(|raw| {
            let rel = safe_rel_path(raw).ok()?;
            if let Some(hit) = cache_get(&inner.note_cache, &rel) {
                return Some(hit);
            }
            let content = fs::read_to_string(inner.vault_root.join(&rel)).ok()?;
            let built = build_note_content(inner, &rel, content);
            cache_put(&inner.note_cache, rel, built.clone());
            Some(built)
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
fn init_workspace(state: State<'_, AppState>) -> Result<InitWorkspacePayload, String> {
    state.finalize_preboot()?;
    if let Ok(mut cached) = state.cached_init.lock() {
        if let Some(payload) = cached.take() {
            return Ok(payload);
        }
    }
    let guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "State not initialized".to_string())?;
    build_init_payload(inner)
}

#[tauri::command]
fn open_vault(path: Option<String>, state: State<'_, AppState>) -> Result<VaultInfo, String> {
    state.finalize_preboot()?;
    let mut guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_mut()
        .ok_or_else(|| "State not initialized".to_string())?;
    if let Some(p) = path.filter(|s| !s.trim().is_empty()) {
        let next = open_vault_state(PathBuf::from(p.trim()), false)?;
        *inner = next;
        if let Ok(mut cached) = state.cached_init.lock() {
            *cached = None;
        }
    }
    Ok(build_vault_info(inner))
}

#[tauri::command]
fn get_vault_tree(state: State<'_, AppState>) -> Result<VaultTree, String> {
    state.finalize_preboot()?;
    let guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "State not initialized".to_string())?;
    let folders = list_vault_folders(&inner.vault_root)
        .into_iter()
        .map(|f| norm_slashes(&f))
        .collect();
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
    state.finalize_preboot()?;
    let guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "State not initialized".to_string())?;
    let rel = safe_rel_path(&rel_path)?;
    if let Some(cached) = cache_get(&inner.note_cache, &rel) {
        return Ok(cached);
    }
    let full = inner.vault_root.join(&rel);
    let content = fs::read_to_string(&full).map_err(|e| format!("Failed to read {rel}: {e}"))?;
    let built = build_note_content(inner, &rel, content);
    cache_put(&inner.note_cache, rel, built.clone());
    Ok(built)
}

#[tauri::command]
fn save_note(
    rel_path: String,
    content: String,
    state: State<'_, AppState>,
) -> Result<NoteStats, String> {
    state.finalize_preboot()?;
    let (stats, bg_root, bg_enabled, bg_rel, bg_content) = {
        let guard = state
            .inner
            .lock()
            .map_err(|_| "State lock poisoned".to_string())?;
        let inner = guard
            .as_ref()
            .ok_or_else(|| "State not initialized".to_string())?;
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
        let stats = NoteStats {
            path: rel.clone(),
            title: doc.title.clone(),
            word_count: doc.word_count,
            char_count: doc.char_count,
            frontmatter: doc.frontmatter.clone(),
            tags: doc.tags.clone(),
            headings: doc.headings.clone(),
            reading_badges: reading_badges.clone(),
        };
        cache_put(
            &inner.note_cache,
            rel.clone(),
            NoteContent {
                path: rel.clone(),
                title: doc.title,
                content: content.clone(),
                word_count: doc.word_count,
                char_count: doc.char_count,
                frontmatter: doc.frontmatter,
                tags: doc.tags,
                headings: doc.headings,
                reading_badges,
            },
        );
        let root_owned = inner.vault_root.clone();
        let enabled_ids = inner.plugins.enabled_ids();
        (stats, root_owned, enabled_ids, rel, content)
    };

    // Run plugin save hooks (e.g., File Recovery snapshots) asynchronously with zero lock held
    tauri::async_runtime::spawn_blocking(move || {
        run_save_hooks_detached(&bg_root, &bg_enabled, &bg_rel, &bg_content);
    });

    Ok(stats)
}

#[tauri::command]
fn create_note(
    rel_path: String,
    content: Option<String>,
    state: State<'_, AppState>,
) -> Result<NoteContent, String> {
    state.finalize_preboot()?;
    let guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "State not initialized".to_string())?;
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
    let built = build_note_content(inner, &rel, body);
    cache_put(&inner.note_cache, rel, built.clone());
    Ok(built)
}

#[tauri::command]
fn create_folder(rel_path: String, state: State<'_, AppState>) -> Result<String, String> {
    state.finalize_preboot()?;
    let guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "State not initialized".to_string())?;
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
    state.finalize_preboot()?;
    let mut guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_mut()
        .ok_or_else(|| "State not initialized".to_string())?;
    let old_rel = safe_rel_path(&old_path)?;
    let new_rel = safe_rel_path(&new_path)?;
    let report = rename_note_and_update_links(&inner.vault_root, &old_rel, &new_rel)
        .map_err(|e| e.to_string())?;

    let root = inner.vault_root.clone();
    inner.db.scan_vault(&root).map_err(|e| e.to_string())?;
    cache_clear(&inner.note_cache);

    let old_norm = norm_slashes(&report.old_rel_path);
    let new_norm = norm_slashes(&report.new_rel_path);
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
        inner.workspace.split_tab = Some(new_norm.clone());
    }
    let _ = save_workspace_state(&inner.vault_root, &inner.workspace);

    Ok(RenamePayload {
        old_rel_path: old_norm,
        new_rel_path: new_norm,
        updated_files: report.updated_files,
        rewritten_links: report.rewritten_links,
    })
}

#[tauri::command]
fn delete_item(rel_path: String, state: State<'_, AppState>) -> Result<(), String> {
    state.finalize_preboot()?;
    let mut guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_mut()
        .ok_or_else(|| "State not initialized".to_string())?;
    let rel = safe_rel_path(&rel_path)?;
    let full = inner.vault_root.join(&rel);
    if full.is_dir() {
        fs::remove_dir_all(&full).map_err(|e| e.to_string())?;
        let root = inner.vault_root.clone();
        inner.db.scan_vault(&root).map_err(|e| e.to_string())?;
        let prefix = format!("{rel}/");
        if let Ok(mut map) = inner.note_cache.write() {
            map.retain(|k, _| !k.starts_with(&prefix) && k != &rel);
        }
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
        cache_remove(&inner.note_cache, &rel);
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
    state.finalize_preboot()?;
    let guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "State not initialized".to_string())?;
    inner
        .db
        .search_fts(&query, path_filter.as_deref(), tag_filter.as_deref())
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_backlinks(rel_path: String, state: State<'_, AppState>) -> Result<BacklinksPayload, String> {
    state.finalize_preboot()?;
    let guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "State not initialized".to_string())?;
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
    state.finalize_preboot()?;
    let guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "State not initialized".to_string())?;
    let rel = safe_rel_path(&source_path)?;
    let updated = link_unlinked_mention(&inner.vault_root, &rel, &target_title)
        .map_err(|e| e.to_string())?;
    if updated {
        cache_remove(&inner.note_cache, &rel);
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
    state.finalize_preboot()?;
    let guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "State not initialized".to_string())?;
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
    state.finalize_preboot()?;
    let guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "State not initialized".to_string())?;
    let note_part = target.split('#').next().unwrap_or(&target).trim();
    if note_part.is_empty() {
        return Ok(None);
    }
    inner
        .db
        .resolve_wikilink(note_part)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_tags(state: State<'_, AppState>) -> Result<Vec<TagCount>, String> {
    state.finalize_preboot()?;
    let guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "State not initialized".to_string())?;
    inner.db.get_tags_with_counts().map_err(|e| e.to_string())
}

#[tauri::command]
fn get_graph_data(state: State<'_, AppState>) -> Result<GraphData, String> {
    state.finalize_preboot()?;
    let guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "State not initialized".to_string())?;
    inner.db.get_graph_data().map_err(|e| e.to_string())
}

#[tauri::command]
fn toggle_bookmark(rel_path: String, state: State<'_, AppState>) -> Result<bool, String> {
    state.finalize_preboot()?;
    let guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "State not initialized".to_string())?;
    let rel = safe_rel_path(&rel_path)?;
    let pinned = inner.db.toggle_bookmark(&rel).map_err(|e| e.to_string())?;

    let mut bf = load_bookmarks_file(&inner.vault_root);
    bf.items.retain(|b| !(b.item_type == "note" && b.value == rel));
    if pinned {
        let label = rel
            .rsplit('/')
            .next()
            .unwrap_or(&rel)
            .trim_end_matches(".md")
            .to_string();
        bf.items.push(BookmarkEntry {
            item_type: "note".to_string(),
            value: rel,
            label,
        });
    }
    let _ = save_bookmarks_file(&inner.vault_root, &bf);
    Ok(pinned)
}

#[tauri::command]
fn list_bookmarks_v2(state: State<'_, AppState>) -> Result<Vec<BookmarkEntry>, String> {
    state.finalize_preboot()?;
    let guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "State not initialized".to_string())?;
    let mut bf = load_bookmarks_file(&inner.vault_root);

    // Sync any note bookmarks stored only in SQLite
    if let Ok(db_notes) = inner.db.list_bookmarks() {
        for p in db_notes {
            let norm = norm_slashes(&p);
            if !bf.items.iter().any(|b| b.item_type == "note" && b.value == norm) {
                let label = norm
                    .rsplit('/')
                    .next()
                    .unwrap_or(&norm)
                    .trim_end_matches(".md")
                    .to_string();
                bf.items.push(BookmarkEntry {
                    item_type: "note".to_string(),
                    value: norm,
                    label,
                });
            }
        }
    }
    Ok(bf.items)
}

#[tauri::command]
fn toggle_bookmark_item(
    item_type: String,
    value: String,
    label: Option<String>,
    state: State<'_, AppState>,
) -> Result<Vec<BookmarkEntry>, String> {
    state.finalize_preboot()?;
    let guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "State not initialized".to_string())?;
    let kind = item_type.trim().to_lowercase();
    let norm_val = if kind == "note" || kind == "folder" {
        safe_rel_path(&value)?
    } else {
        value.trim().to_string()
    };
    if norm_val.is_empty() {
        return Err("Bookmark value cannot be empty".to_string());
    }

    let mut bf = load_bookmarks_file(&inner.vault_root);
    let idx = bf
        .items
        .iter()
        .position(|b| b.item_type == kind && b.value == norm_val);
    if let Some(i) = idx {
        bf.items.remove(i);
        if kind == "note" {
            let _ = inner.db.toggle_bookmark(&norm_val);
        }
    } else {
        let lbl = label
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| {
                norm_val
                    .rsplit('/')
                    .next()
                    .unwrap_or(&norm_val)
                    .trim_end_matches(".md")
                    .to_string()
            });
        bf.items.push(BookmarkEntry {
            item_type: kind.clone(),
            value: norm_val.clone(),
            label: lbl,
        });
        if kind == "note" {
            let existing = inner.db.list_bookmarks().unwrap_or_default();
            if !existing.contains(&norm_val) {
                let _ = inner.db.toggle_bookmark(&norm_val);
            }
        }
    }
    save_bookmarks_file(&inner.vault_root, &bf)?;
    Ok(bf.items)
}

#[tauri::command]
fn get_settings(state: State<'_, AppState>) -> Result<SettingsPayload, String> {
    state.finalize_preboot()?;
    let guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "State not initialized".to_string())?;
    Ok(SettingsPayload {
        vault_root: norm_slashes(&inner.vault_root.display().to_string()),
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
    state.finalize_preboot()?;
    let mut guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_mut()
        .ok_or_else(|| "State not initialized".to_string())?;
    save_workspace_state(&inner.vault_root, &settings).map_err(|e| e.to_string())?;
    inner.workspace = settings.clone();
    Ok(settings)
}

#[tauri::command]
fn list_plugins(state: State<'_, AppState>) -> Result<Vec<PluginManifest>, String> {
    state.finalize_preboot()?;
    let guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "State not initialized".to_string())?;
    Ok(inner.plugins.manifests())
}

#[tauri::command]
fn list_plugin_commands(state: State<'_, AppState>) -> Result<Vec<PluginCommand>, String> {
    state.finalize_preboot()?;
    let guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "State not initialized".to_string())?;
    Ok(inner.plugins.enabled_commands())
}

#[tauri::command]
fn toggle_plugin(
    plugin_id: String,
    enabled: bool,
    state: State<'_, AppState>,
) -> Result<Vec<PluginManifest>, String> {
    state.finalize_preboot()?;
    let mut guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_mut()
        .ok_or_else(|| "State not initialized".to_string())?;
    inner.plugins.set_enabled(&plugin_id, enabled);
    inner
        .plugins
        .save_state(&inner.vault_root)
        .map_err(|e| e.to_string())?;
    cache_clear(&inner.note_cache);
    Ok(inner.plugins.manifests())
}

#[tauri::command]
fn run_plugin_command(
    plugin_id: String,
    cmd_id: String,
    note_path: Option<String>,
    content: Option<String>,
    state: State<'_, AppState>,
) -> Result<PluginActionOutcome, String> {
    state.finalize_preboot()?;
    let guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "State not initialized".to_string())?;
    let path_str = note_path.unwrap_or_default();
    let body_str = content.unwrap_or_default();
    let word_count = body_str.split_whitespace().count();
    let snap = NoteSnapshot {
        path: &path_str,
        content: &body_str,
        word_count,
    };
    Ok(inner.plugins.execute_command(&plugin_id, &cmd_id, &snap))
}

#[tauri::command]
fn list_templates(state: State<'_, AppState>) -> Result<Vec<TemplateEntry>, String> {
    state.finalize_preboot()?;
    let guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "State not initialized".to_string())?;
    let dir = inner.vault_root.join("templates");
    let mut out = Vec::new();
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|s| s.to_str()) == Some("md") {
                if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                    if let Some(fname) = path.file_name().and_then(|s| s.to_str()) {
                        out.push(TemplateEntry {
                            name: stem.to_string(),
                            path: format!("templates/{fname}"),
                        });
                    }
                }
            }
        }
    }
    out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(out)
}

#[tauri::command]
fn apply_template(
    rel_path: String,
    title: Option<String>,
    state: State<'_, AppState>,
) -> Result<String, String> {
    state.finalize_preboot()?;
    let guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "State not initialized".to_string())?;
    let rel = safe_rel_path(&rel_path)?;
    let full = inner.vault_root.join(&rel);
    let raw = fs::read_to_string(&full).map_err(|e| format!("Failed to read template: {e}"))?;
    let now = Local::now();
    let date_str = now.format("%Y-%m-%d").to_string();
    let time_str = now.format("%H:%M").to_string();
    let title_str = title
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "Untitled".to_string());
    Ok(raw
        .replace("{{date}}", &date_str)
        .replace("{{time}}", &time_str)
        .replace("{{title}}", &title_str))
}

#[tauri::command]
fn list_snapshots(
    rel_path: Option<String>,
    state: State<'_, AppState>,
) -> Result<Vec<SnapshotMeta>, String> {
    state.finalize_preboot()?;
    let guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "State not initialized".to_string())?;
    let snap_dir = graphite_dir(&inner.vault_root).join("snapshots");
    let filter_norm = rel_path.as_deref().map(norm_slashes);
    let mut out = Vec::new();
    if let Ok(entries) = fs::read_dir(snap_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            let id = entry.file_name().to_string_lossy().to_string();
            if !id.ends_with(".snap") {
                continue;
            }
            let size_bytes = entry.metadata().map(|m| m.len()).unwrap_or(0);
            if let Ok(raw) = fs::read_to_string(&path) {
                let (orig_path_opt, ts_opt, body) = parse_snapshot_content(&raw);
                let orig_path = orig_path_opt.unwrap_or_else(|| id.clone());
                if let Some(ref f) = filter_norm {
                    if !f.is_empty() && !orig_path.eq_ignore_ascii_case(f) {
                        continue;
                    }
                }
                let preview: String = body.chars().take(160).collect();
                out.push(SnapshotMeta {
                    id,
                    rel_path: orig_path,
                    timestamp: ts_opt.unwrap_or(0),
                    size_bytes,
                    preview,
                });
            }
        }
    }
    out.sort_by(|a, b| b.timestamp.cmp(&a.timestamp));
    Ok(out)
}

#[tauri::command]
fn read_snapshot(snapshot_id: String, state: State<'_, AppState>) -> Result<String, String> {
    state.finalize_preboot()?;
    let guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "State not initialized".to_string())?;
    let id = safe_filename(&snapshot_id)?;
    let full = graphite_dir(&inner.vault_root).join("snapshots").join(id);
    let raw = fs::read_to_string(&full).map_err(|e| format!("Failed to read snapshot: {e}"))?;
    let (_, _, body) = parse_snapshot_content(&raw);
    Ok(body)
}

#[tauri::command]
fn restore_snapshot(snapshot_id: String, state: State<'_, AppState>) -> Result<NoteContent, String> {
    state.finalize_preboot()?;
    let guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "State not initialized".to_string())?;
    let id = safe_filename(&snapshot_id)?;
    let full = graphite_dir(&inner.vault_root).join("snapshots").join(id);
    let raw = fs::read_to_string(&full).map_err(|e| format!("Failed to read snapshot: {e}"))?;
    let (orig_opt, _, body) = parse_snapshot_content(&raw);
    let orig_raw = orig_opt.ok_or_else(|| "Snapshot metadata missing target path".to_string())?;
    let rel = safe_rel_path(&orig_raw)?;
    atomic_write(&inner.vault_root.join(&rel), &body).map_err(|e| e.to_string())?;
    inner
        .db
        .upsert_note(&rel, &body, now_secs())
        .map_err(|e| e.to_string())?;
    let built = build_note_content(inner, &rel, body);
    cache_put(&inner.note_cache, rel, built.clone());
    Ok(built)
}

#[tauri::command]
fn list_css_snippets(state: State<'_, AppState>) -> Result<Vec<CssSnippetInfo>, String> {
    state.finalize_preboot()?;
    let guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "State not initialized".to_string())?;
    let st = load_snippets_state(&inner.vault_root);
    let dir = graphite_dir(&inner.vault_root).join("snippets");
    let mut out = Vec::new();
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|s| s.to_str()) == Some("css") {
                if let Some(name) = path.file_name().and_then(|s| s.to_str()) {
                    let enabled = st.enabled.contains(name);
                    let content = if enabled {
                        fs::read_to_string(&path).unwrap_or_default()
                    } else {
                        String::new()
                    };
                    out.push(CssSnippetInfo {
                        name: name.to_string(),
                        enabled,
                        content,
                    });
                }
            }
        }
    }
    out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(out)
}

#[tauri::command]
fn read_css_snippet(name: String, state: State<'_, AppState>) -> Result<String, String> {
    state.finalize_preboot()?;
    let guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "State not initialized".to_string())?;
    let fname = safe_filename(&name)?;
    let full = graphite_dir(&inner.vault_root).join("snippets").join(fname);
    fs::read_to_string(&full).map_err(|e| format!("Failed to read CSS snippet: {e}"))
}

#[tauri::command]
fn toggle_css_snippet(
    name: String,
    enabled: bool,
    state: State<'_, AppState>,
) -> Result<Vec<CssSnippetInfo>, String> {
    state.finalize_preboot()?;
    {
        let guard = state
            .inner
            .lock()
            .map_err(|_| "State lock poisoned".to_string())?;
        let inner = guard
            .as_ref()
            .ok_or_else(|| "State not initialized".to_string())?;
        let fname = safe_filename(&name)?;
        let mut st = load_snippets_state(&inner.vault_root);
        if enabled {
            st.enabled.insert(fname);
        } else {
            st.enabled.remove(&fname);
        }
        save_snippets_state(&inner.vault_root, &st)?;
    }
    list_css_snippets(state)
}

#[tauri::command]
fn open_snippets_folder(state: State<'_, AppState>) -> Result<String, String> {
    state.finalize_preboot()?;
    let dir = {
        let guard = state
            .inner
            .lock()
            .map_err(|_| "State lock poisoned".to_string())?;
        let inner = guard
            .as_ref()
            .ok_or_else(|| "State not initialized".to_string())?;
        let d = graphite_dir(&inner.vault_root).join("snippets");
        let _ = fs::create_dir_all(&d);
        d
    };
    #[cfg(target_os = "windows")]
    {
        let _ = std::process::Command::new("explorer").arg(&dir).spawn();
    }
    #[cfg(target_os = "linux")]
    {
        let _ = std::process::Command::new("xdg-open").arg(&dir).spawn();
    }
    #[cfg(target_os = "macos")]
    {
        let _ = std::process::Command::new("open").arg(&dir).spawn();
    }
    Ok(norm_slashes(&dir.display().to_string()))
}

#[tauri::command]
fn list_canvases(state: State<'_, AppState>) -> Result<Vec<String>, String> {
    state.finalize_preboot()?;
    let guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "State not initialized".to_string())?;
    let mut out = Vec::new();
    if let Ok(entries) = fs::read_dir(&inner.vault_root) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_file() && p.extension().and_then(|s| s.to_str()) == Some("canvas") {
                if let Some(name) = p.file_name().and_then(|s| s.to_str()) {
                    out.push(norm_slashes(name));
                }
            }
        }
    }
    out.sort();
    Ok(out)
}

#[tauri::command]
fn read_canvas(rel_path: String, state: State<'_, AppState>) -> Result<String, String> {
    state.finalize_preboot()?;
    let guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "State not initialized".to_string())?;
    let rel = safe_rel_path(&rel_path)?;
    let full = inner.vault_root.join(&rel);
    if !full.exists() {
        let empty = r#"{"nodes":[],"edges":[]}"#.to_string();
        atomic_write(&full, &empty).map_err(|e| e.to_string())?;
        return Ok(empty);
    }
    fs::read_to_string(&full).map_err(|e| format!("Failed to read canvas: {e}"))
}

#[tauri::command]
fn save_canvas(rel_path: String, json: String, state: State<'_, AppState>) -> Result<(), String> {
    state.finalize_preboot()?;
    let _: serde_json::Value =
        serde_json::from_str(&json).map_err(|e| format!("Invalid canvas JSON: {e}"))?;
    let guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "State not initialized".to_string())?;
    let rel = safe_rel_path(&rel_path)?;
    atomic_write(&inner.vault_root.join(&rel), &json).map_err(|e| e.to_string())
}

#[tauri::command]
fn create_canvas(rel_path: String, state: State<'_, AppState>) -> Result<String, String> {
    state.finalize_preboot()?;
    let guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "State not initialized".to_string())?;
    let mut rel = safe_rel_path(&rel_path)?;
    if !rel.ends_with(".canvas") {
        rel.push_str(".canvas");
    }
    let full = inner.vault_root.join(&rel);
    if !full.exists() {
        let starter = r##"{"nodes":[{"id":"n1","type":"text","x":-140,"y":-60,"width":260,"height":120,"text":"# Infinite Canvas\n\nDouble-click any card to edit, drag to snap, scroll to zoom."}],"edges":[]}"##;
        atomic_write(&full, starter).map_err(|e| e.to_string())?;
    }
    Ok(rel)
}

#[tauri::command]
fn query_notes_table(
    tag_filter: Option<String>,
    status_filter: Option<String>,
    search: Option<String>,
    state: State<'_, AppState>,
) -> Result<Vec<TableNoteRow>, String> {
    state.finalize_preboot()?;
    let guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "State not initialized".to_string())?;
    let notes = inner.db.list_notes().map_err(|e| e.to_string())?;
    let mut props = inner.db.list_all_properties().unwrap_or_default();

    let tag_f = tag_filter
        .map(|s| s.trim().trim_start_matches('#').to_lowercase())
        .filter(|s| !s.is_empty());
    let status_f = status_filter
        .map(|s| s.trim().to_lowercase())
        .filter(|s| !s.is_empty());
    let q_f = search
        .map(|s| s.trim().to_lowercase())
        .filter(|s| !s.is_empty());

    let mut rows = Vec::with_capacity(notes.len());
    for n in notes {
        let fm = props.remove(&n.path).unwrap_or_default();
        let status = fm
            .get("status")
            .cloned()
            .unwrap_or_else(|| "note".to_string());
        if let Some(ref tf) = tag_f {
            if !n.tags.iter().any(|t| t.to_lowercase() == *tf || t.to_lowercase().starts_with(&format!("{tf}/"))) {
                continue;
            }
        }
        if let Some(ref sf) = status_f {
            if status.to_lowercase() != *sf {
                continue;
            }
        }
        if let Some(ref q) = q_f {
            if !n.title.to_lowercase().contains(q)
                && !n.path.to_lowercase().contains(q)
                && !n.tags.iter().any(|t| t.to_lowercase().contains(q))
            {
                continue;
            }
        }
        rows.push(TableNoteRow {
            path: norm_slashes(&n.path),
            title: n.title,
            status,
            tags: n.tags,
            word_count: n.word_count,
            mtime: n.mtime,
            frontmatter: fm,
        });
    }
    Ok(rows)
}

#[tauri::command]
fn open_daily_note(state: State<'_, AppState>) -> Result<NoteContent, String> {
    state.finalize_preboot()?;
    let guard = state
        .inner
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "State not initialized".to_string())?;
    let folder = normalize_rel_path(&norm_slashes(&inner.workspace.daily_notes_folder));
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
    if let Some(cached) = cache_get(&inner.note_cache, &rel) {
        return Ok(cached);
    }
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
        let built = build_note_content(inner, &rel, template);
        cache_put(&inner.note_cache, rel, built.clone());
        return Ok(built);
    }
    let content = fs::read_to_string(&full).map_err(|e| e.to_string())?;
    let built = build_note_content(inner, &rel, content);
    cache_put(&inner.note_cache, rel, built.clone());
    Ok(built)
}

fn main() {
    // Parallel pre-boot: load settings, scan vault tree, and read active note on a
    // background thread while the OS WebView initializes (~150ms).
    let preboot_pair: Arc<(Mutex<Option<PreBootData>>, Condvar)> =
        Arc::new((Mutex::new(None), Condvar::new()));
    let preboot_bg = Arc::clone(&preboot_pair);
    let boot_vault = default_vault_path();
    std::thread::spawn(move || {
        let inner = open_vault_state(boot_vault.clone(), true).unwrap_or_else(|_| InnerState {
            db: VaultIndexDb::open_in_memory().expect("failed to initialize index DB"),
            workspace: WorkspaceState::default(),
            plugins: PluginManager::new(),
            vault_root: boot_vault,
            note_cache: RwLock::new(HashMap::new()),
        });
        let init_payload = build_init_payload(&inner).ok();
        let (lock, cvar) = &*preboot_bg;
        if let Ok(mut guard) = lock.lock() {
            *guard = Some(PreBootData {
                inner,
                init_payload,
            });
            cvar.notify_all();
        }
    });

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState {
            preboot: preboot_pair,
            inner: Mutex::new(None),
            cached_init: Mutex::new(None),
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
            list_bookmarks_v2,
            toggle_bookmark_item,
            get_settings,
            save_settings,
            list_plugins,
            list_plugin_commands,
            toggle_plugin,
            run_plugin_command,
            list_templates,
            apply_template,
            list_snapshots,
            read_snapshot,
            restore_snapshot,
            list_css_snippets,
            read_css_snippet,
            toggle_css_snippet,
            open_snippets_folder,
            list_canvases,
            read_canvas,
            save_canvas,
            create_canvas,
            query_notes_table,
            open_daily_note,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Graphite");
}
