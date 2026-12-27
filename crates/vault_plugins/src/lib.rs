use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

pub const SNAPSHOT_MIN_INTERVAL_SECS: u64 = 300;
pub const SNAPSHOT_MAX_PER_NOTE: usize = 20;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PluginManifest {
    pub id: String,
    pub name: String,
    pub version: String,
    pub author: String,
    pub description: String,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PluginCommand {
    pub plugin_id: String,
    pub id: String,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RibbonAction {
    pub plugin_id: String,
    pub command_id: String,
    pub glyph: String,
    pub tooltip: String,
}

#[derive(Debug, Clone)]
pub struct NoteSnapshot<'a> {
    pub path: &'a str,
    pub content: &'a str,
    pub word_count: usize,
}

#[derive(Debug, Clone)]
pub struct PluginContext<'a> {
    pub vault_root: &'a Path,
    pub active_note_path: Option<&'a str>,
    pub active_note_content: Option<&'a str>,
    pub word_count: usize,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct PluginActionOutcome {
    pub status_notice: Option<String>,
    pub append_snippet: Option<String>,
}

/// Pure-Rust plugin contract for Graphite core extensions.
pub trait GraphitePlugin: Send + Sync {
    fn id(&self) -> &'static str;
    fn name(&self) -> &'static str;
    fn description(&self) -> &'static str;
    fn default_enabled(&self) -> bool {
        true
    }

    fn manifest(&self) -> PluginManifest {
        PluginManifest {
            id: self.id().to_string(),
            name: self.name().to_string(),
            version: "1.0.0".to_string(),
            author: "Graphite Core".to_string(),
            description: self.description().to_string(),
            enabled: self.default_enabled(),
        }
    }

    fn on_note_save(&self, _rel_path: &str, _content: &str, _ctx: &PluginContext<'_>) {}

    fn commands(&self) -> Vec<PluginCommand> {
        Vec::new()
    }

    fn ribbon_actions(&self) -> Vec<RibbonAction> {
        Vec::new()
    }

    fn run_command(&self, _command_id: &str, _note: &NoteSnapshot<'_>) -> PluginActionOutcome {
        PluginActionOutcome::default()
    }

    fn post_process_reading_note(&self, _note: &NoteSnapshot<'_>) -> Option<String> {
        None
    }
}

pub fn atomic_write_bytes(dest: &Path, bytes: &[u8]) -> io::Result<()> {
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent)?;
    }
    let tmp = dest.with_extension("graphite_tmp");
    fs::write(&tmp, bytes)?;
    if let Err(err) = fs::rename(&tmp, dest) {
        // Windows rename fails if target exists; remove then rename.
        if dest.exists() {
            let _ = fs::remove_file(dest);
            fs::rename(&tmp, dest)?;
        } else {
            let _ = fs::remove_file(&tmp);
            return Err(err);
        }
    }
    Ok(())
}

pub fn encode_snapshot_prefix(rel_path: &str) -> String {
    let norm = rel_path.replace('\\', "/");
    let cleaned = norm.trim_start_matches('/').replace("..", "");
    cleaned
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.' {
                c
            } else {
                '_'
            }
        })
        .collect()
}

pub fn write_throttled_snapshot(
    vault_root: &Path,
    rel_path: &str,
    content: &str,
    min_interval_secs: u64,
    max_per_note: usize,
) -> io::Result<Option<PathBuf>> {
    if content.is_empty() {
        return Ok(None);
    }
    let snap_dir = vault_root.join(".graphite").join("snapshots");
    fs::create_dir_all(&snap_dir)?;

    let prefix = format!("{}__", encode_snapshot_prefix(rel_path));
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);

    let mut existing: Vec<(u64, PathBuf)> = Vec::new();
    if let Ok(entries) = fs::read_dir(&snap_dir) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if let Some(rest) = name.strip_prefix(&prefix) {
                if let Some(ts_str) = rest.strip_suffix(".snap") {
                    if let Ok(ts) = ts_str.parse::<u64>() {
                        existing.push((ts, entry.path()));
                    }
                }
            }
        }
    }
    existing.sort_by_key(|(ts, _)| *ts);

    if let Some((latest_ts, latest_path)) = existing.last() {
        if now.saturating_sub(*latest_ts) < min_interval_secs {
            return Ok(None);
        }
        if let Ok(prev_raw) = fs::read_to_string(latest_path) {
            let prev_body = prev_raw
                .strip_prefix("<!--graphite-snapshot:")
                .and_then(|rest| rest.find("-->").map(|end| rest[end + 3..].trim_start_matches('\n')))
                .unwrap_or(prev_raw.as_str());
            if prev_body == content {
                return Ok(None);
            }
        }
    }

    let header = format!(
        "<!--graphite-snapshot:{}:{}-->\n",
        rel_path.replace('\\', "/"),
        now
    );
    let mut payload = String::with_capacity(header.len() + content.len());
    payload.push_str(&header);
    payload.push_str(content);

    let dest = snap_dir.join(format!("{prefix}{now}.snap"));
    atomic_write_bytes(&dest, payload.as_bytes())?;

    // Prune oldest snapshots beyond max_per_note
    if existing.len() + 1 > max_per_note {
        let remove_count = existing.len() + 1 - max_per_note;
        for (_, old_path) in existing.into_iter().take(remove_count) {
            let _ = fs::remove_file(old_path);
        }
    }

    Ok(Some(dest))
}

struct ReadingTimePlugin;

impl GraphitePlugin for ReadingTimePlugin {
    fn id(&self) -> &'static str {
        "reading-time"
    }
    fn name(&self) -> &'static str {
        "Reading Time Estimator"
    }
    fn description(&self) -> &'static str {
        "Adds a command palette action and subtle Reading View badge showing estimated read time."
    }

    fn commands(&self) -> Vec<PluginCommand> {
        vec![PluginCommand {
            plugin_id: self.id().to_string(),
            id: "estimate".to_string(),
            label: "Plugin: Estimate Reading Time".to_string(),
        }]
    }

    fn ribbon_actions(&self) -> Vec<RibbonAction> {
        vec![RibbonAction {
            plugin_id: self.id().to_string(),
            command_id: "estimate".to_string(),
            glyph: "clock".to_string(),
            tooltip: "Estimated Reading Time".to_string(),
        }]
    }

    fn run_command(&self, command_id: &str, note: &NoteSnapshot<'_>) -> PluginActionOutcome {
        if command_id == "estimate" {
            let mins = ((note.word_count as f32) / 220.0).ceil().max(1.0) as usize;
            return PluginActionOutcome {
                status_notice: Some(format!("~{mins} min read ({} words)", note.word_count)),
                append_snippet: None,
            };
        }
        PluginActionOutcome::default()
    }

    fn post_process_reading_note(&self, note: &NoteSnapshot<'_>) -> Option<String> {
        if note.word_count == 0 {
            return None;
        }
        let mins = ((note.word_count as f32) / 220.0).ceil().max(1.0) as usize;
        Some(format!("~{mins} min read · {} words", note.word_count))
    }
}

struct CalloutHelperPlugin;

impl GraphitePlugin for CalloutHelperPlugin {
    fn id(&self) -> &'static str {
        "callout-helper"
    }
    fn name(&self) -> &'static str {
        "Quick Callout Inserter"
    }
    fn description(&self) -> &'static str {
        "Registers a command to append a styled tip callout block."
    }
    fn default_enabled(&self) -> bool {
        false
    }

    fn commands(&self) -> Vec<PluginCommand> {
        vec![PluginCommand {
            plugin_id: self.id().to_string(),
            id: "insert-tip".to_string(),
            label: "Plugin: Insert Tip Callout".to_string(),
        }]
    }

    fn run_command(&self, command_id: &str, _note: &NoteSnapshot<'_>) -> PluginActionOutcome {
        if command_id == "insert-tip" {
            return PluginActionOutcome {
                status_notice: Some("Inserted tip callout".to_string()),
                append_snippet: Some("\n\n> [!tip] Key Insight\n> Write your takeaway here.\n".to_string()),
            };
        }
        PluginActionOutcome::default()
    }
}

struct WordGoalPlugin;

impl GraphitePlugin for WordGoalPlugin {
    fn id(&self) -> &'static str {
        "word-goal"
    }
    fn name(&self) -> &'static str {
        "Daily Word Goal"
    }
    fn description(&self) -> &'static str {
        "Tracks progress against a 500-word draft milestone via the Command Palette."
    }

    fn commands(&self) -> Vec<PluginCommand> {
        vec![PluginCommand {
            plugin_id: self.id().to_string(),
            id: "check-goal".to_string(),
            label: "Plugin: Check 500-Word Goal".to_string(),
        }]
    }

    fn run_command(&self, command_id: &str, note: &NoteSnapshot<'_>) -> PluginActionOutcome {
        if command_id == "check-goal" {
            let goal = 500usize;
            let pct = ((note.word_count as f32 / goal as f32) * 100.0).min(999.0).round() as usize;
            return PluginActionOutcome {
                status_notice: Some(format!("Word goal: {}/{} ({pct}%)", note.word_count, goal)),
                append_snippet: None,
            };
        }
        PluginActionOutcome::default()
    }
}

struct TemplatesPlugin;

impl GraphitePlugin for TemplatesPlugin {
    fn id(&self) -> &'static str {
        "templates"
    }
    fn name(&self) -> &'static str {
        "Templates"
    }
    fn description(&self) -> &'static str {
        "Insert reusable Markdown templates from <vault>/templates/ with {{date}}, {{time}}, and {{title}} tokens."
    }
}

struct BookmarksPlugin;

impl GraphitePlugin for BookmarksPlugin {
    fn id(&self) -> &'static str {
        "bookmarks"
    }
    fn name(&self) -> &'static str {
        "Bookmarks"
    }
    fn description(&self) -> &'static str {
        "Pin notes, folders, and saved search queries in .graphite/bookmarks.json."
    }
}

struct FileRecoveryPlugin;

impl GraphitePlugin for FileRecoveryPlugin {
    fn id(&self) -> &'static str {
        "file-recovery"
    }
    fn name(&self) -> &'static str {
        "File Recovery"
    }
    fn description(&self) -> &'static str {
        "Automatically writes throttled timestamped snapshots to .graphite/snapshots/ (every 5 min, max 20 per note)."
    }

    fn on_note_save(&self, rel_path: &str, content: &str, ctx: &PluginContext<'_>) {
        let _ = write_throttled_snapshot(
            ctx.vault_root,
            rel_path,
            content,
            SNAPSHOT_MIN_INTERVAL_SECS,
            SNAPSHOT_MAX_PER_NOTE,
        );
    }
}

struct CssSnippetsPlugin;

impl GraphitePlugin for CssSnippetsPlugin {
    fn id(&self) -> &'static str {
        "css-snippets"
    }
    fn name(&self) -> &'static str {
        "Custom CSS Snippets"
    }
    fn description(&self) -> &'static str {
        "Inject custom .css files from .graphite/snippets/ live into the workspace."
    }
}

struct CanvasPlugin;

impl GraphitePlugin for CanvasPlugin {
    fn id(&self) -> &'static str {
        "canvas"
    }
    fn name(&self) -> &'static str {
        "Infinite Canvas"
    }
    fn description(&self) -> &'static str {
        "GPU-batched infinite 2D board supporting .canvas JSON cards, linked notes, groups, and arrows."
    }
}

struct TableViewPlugin;

impl GraphitePlugin for TableViewPlugin {
    fn id(&self) -> &'static str {
        "table-view"
    }
    fn name(&self) -> &'static str {
        "Database Table View"
    }
    fn description(&self) -> &'static str {
        "SQLite-powered table view for filtering and sorting notes by frontmatter status, tags, and modified date."
    }
}

struct HoverPreviewPlugin;

impl GraphitePlugin for HoverPreviewPlugin {
    fn id(&self) -> &'static str {
        "hover-preview"
    }
    fn name(&self) -> &'static str {
        "Note Hover Preview"
    }
    fn description(&self) -> &'static str {
        "Hold Ctrl and hover any wikilink to preview the target note in a lightweight floating card."
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct PersistedPluginState {
    enabled_plugins: HashSet<String>,
}

pub struct PluginRegistry {
    plugins: Vec<(Box<dyn GraphitePlugin>, bool)>,
}

pub type PluginManager = PluginRegistry;

impl Default for PluginRegistry {
    fn default() -> Self {
        Self::with_builtins()
    }
}

impl PluginRegistry {
    pub fn new() -> Self {
        Self::with_builtins()
    }

    pub fn with_builtins() -> Self {
        let mut reg = Self {
            plugins: Vec::new(),
        };
        reg.register(Box::new(ReadingTimePlugin));
        reg.register(Box::new(WordGoalPlugin));
        reg.register(Box::new(CalloutHelperPlugin));
        reg.register(Box::new(TemplatesPlugin));
        reg.register(Box::new(BookmarksPlugin));
        reg.register(Box::new(FileRecoveryPlugin));
        reg.register(Box::new(CssSnippetsPlugin));
        reg.register(Box::new(CanvasPlugin));
        reg.register(Box::new(TableViewPlugin));
        reg.register(Box::new(HoverPreviewPlugin));
        reg
    }

    pub fn register(&mut self, plugin: Box<dyn GraphitePlugin>) {
        let default_enabled = plugin.default_enabled();
        self.plugins.push((plugin, default_enabled));
    }

    pub fn load_state(&mut self, vault_root: &Path) {
        let primary = vault_root.join(".graphite").join("plugins.json");
        let legacy = vault_root.join(".vault").join("plugins.json");

        if let Ok(raw) = fs::read_to_string(&primary) {
            if let Ok(state) = serde_json::from_str::<PersistedPluginState>(&raw) {
                for (plugin, enabled) in &mut self.plugins {
                    *enabled = state.enabled_plugins.contains(plugin.id());
                }
                return;
            }
        }
        if let Ok(raw) = fs::read_to_string(&legacy) {
            if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) {
                if let Some(map) = val.get("enabled").and_then(|v| v.as_object()) {
                    for (plugin, enabled) in &mut self.plugins {
                        if let Some(b) = map.get(plugin.id()).and_then(|v| v.as_bool()) {
                            *enabled = b;
                        }
                    }
                }
            }
        }
    }

    pub fn save_state(&self, vault_root: &Path) -> Result<(), io::Error> {
        let dir = vault_root.join(".graphite");
        fs::create_dir_all(&dir)?;
        let state = PersistedPluginState {
            enabled_plugins: self.enabled_ids(),
        };
        let json = serde_json::to_string_pretty(&state).unwrap_or_else(|_| "{}".to_string());
        atomic_write_bytes(&dir.join("plugins.json"), json.as_bytes())
    }

    pub fn enabled_ids(&self) -> HashSet<String> {
        self.plugins
            .iter()
            .filter_map(|(p, enabled)| if *enabled { Some(p.id().to_string()) } else { None })
            .collect()
    }

    pub fn is_enabled(&self, plugin_id: &str) -> bool {
        self.plugins
            .iter()
            .any(|(p, enabled)| *enabled && p.id() == plugin_id)
    }

    pub fn manifests(&self) -> Vec<PluginManifest> {
        self.plugins
            .iter()
            .map(|(p, enabled)| {
                let mut m = p.manifest();
                m.enabled = *enabled;
                m
            })
            .collect()
    }

    pub fn set_enabled(&mut self, plugin_id: &str, value: bool) -> bool {
        for (p, enabled) in &mut self.plugins {
            if p.id() == plugin_id {
                *enabled = value;
                return true;
            }
        }
        false
    }

    pub fn enabled_commands(&self) -> Vec<PluginCommand> {
        let mut out = Vec::new();
        for (p, enabled) in &self.plugins {
            if *enabled {
                out.extend(p.commands());
            }
        }
        out
    }

    pub fn enabled_ribbon_actions(&self) -> Vec<RibbonAction> {
        let mut out = Vec::new();
        for (p, enabled) in &self.plugins {
            if *enabled {
                out.extend(p.ribbon_actions());
            }
        }
        out
    }

    pub fn notify_save(&self, vault_root: &Path, rel_path: &str, content: &str) {
        let word_count = content.split_whitespace().count();
        let ctx = PluginContext {
            vault_root,
            active_note_path: Some(rel_path),
            active_note_content: Some(content),
            word_count,
        };
        for (p, enabled) in &self.plugins {
            if *enabled {
                p.on_note_save(rel_path, content, &ctx);
            }
        }
    }

    pub fn execute_command(
        &self,
        plugin_id: &str,
        command_id: &str,
        note: &NoteSnapshot<'_>,
    ) -> PluginActionOutcome {
        for (p, enabled) in &self.plugins {
            if *enabled && p.id() == plugin_id {
                return p.run_command(command_id, note);
            }
        }
        PluginActionOutcome::default()
    }

    pub fn post_process_reading_badges(&self, note: &NoteSnapshot<'_>) -> Vec<String> {
        let mut badges = Vec::new();
        for (p, enabled) in &self.plugins {
            if *enabled {
                if let Some(msg) = p.post_process_reading_note(note) {
                    badges.push(msg);
                }
            }
        }
        badges
    }
}

/// Lock-free save hook runner for background `spawn_blocking` execution.
pub fn run_save_hooks_detached(
    vault_root: &Path,
    enabled_plugins: &HashSet<String>,
    rel_path: &str,
    content: &str,
) {
    if enabled_plugins.contains("file-recovery") {
        let _ = write_throttled_snapshot(
            vault_root,
            rel_path,
            content,
            SNAPSHOT_MIN_INTERVAL_SECS,
            SNAPSHOT_MAX_PER_NOTE,
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn registry_toggles_and_runs_plugin_commands() {
        let mut reg = PluginRegistry::with_builtins();
        assert!(reg.enabled_commands().iter().any(|c| c.plugin_id == "reading-time"));
        assert!(!reg.enabled_commands().iter().any(|c| c.plugin_id == "callout-helper"));
        assert!(reg.is_enabled("file-recovery"));
        assert!(reg.is_enabled("templates"));
        assert!(reg.is_enabled("canvas"));
        assert!(reg.is_enabled("table-view"));

        let snap = NoteSnapshot {
            path: "Test.md",
            content: "hello world",
            word_count: 440,
        };
        let out = reg.execute_command("reading-time", "estimate", &snap);
        assert_eq!(out.status_notice.as_deref(), Some("~2 min read (440 words)"));

        assert!(reg.set_enabled("callout-helper", true));
        let ins = reg.execute_command("callout-helper", "insert-tip", &snap);
        assert!(ins.append_snippet.is_some());
    }
}
