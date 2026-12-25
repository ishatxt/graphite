use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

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

#[derive(Debug, Clone, Default)]
pub struct PluginActionOutcome {
    pub status_notice: Option<String>,
    pub append_snippet: Option<String>,
}

/// Pure-Rust plugin contract replacing legacy JS plugins.
pub trait GraphitePlugin: Send + Sync {
    fn manifest(&self) -> PluginManifest;

    fn commands(&self) -> Vec<PluginCommand> {
        Vec::new()
    }

    fn ribbon_actions(&self) -> Vec<RibbonAction> {
        Vec::new()
    }

    fn run_command(&self, _command_id: &str, _note: &NoteSnapshot<'_>) -> PluginActionOutcome {
        PluginActionOutcome::default()
    }

    /// Optional non-destructive Reading View footer/banner post-processor.
    fn post_process_reading_note(&self, _note: &NoteSnapshot<'_>) -> Option<String> {
        None
    }
}

struct ReadingTimePlugin;

impl GraphitePlugin for ReadingTimePlugin {
    fn manifest(&self) -> PluginManifest {
        PluginManifest {
            id: "reading-time".to_string(),
            name: "Reading Time Estimator".to_string(),
            version: "1.0.0".to_string(),
            author: "Graphite Core".to_string(),
            description: "Adds a command palette action and subtle Reading View badge showing estimated read time.".to_string(),
            enabled: true,
        }
    }

    fn commands(&self) -> Vec<PluginCommand> {
        vec![PluginCommand {
            plugin_id: "reading-time".to_string(),
            id: "estimate".to_string(),
            label: "Plugin: Estimate Reading Time".to_string(),
        }]
    }

    fn ribbon_actions(&self) -> Vec<RibbonAction> {
        vec![RibbonAction {
            plugin_id: "reading-time".to_string(),
            command_id: "estimate".to_string(),
            glyph: "◷".to_string(),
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
    fn manifest(&self) -> PluginManifest {
        PluginManifest {
            id: "callout-helper".to_string(),
            name: "Quick Callout Inserter".to_string(),
            version: "1.0.0".to_string(),
            author: "Graphite Core".to_string(),
            description: "Registers a command to append a clean Obsidian-style tip callout block.".to_string(),
            enabled: false,
        }
    }

    fn commands(&self) -> Vec<PluginCommand> {
        vec![PluginCommand {
            plugin_id: "callout-helper".to_string(),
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
    fn manifest(&self) -> PluginManifest {
        PluginManifest {
            id: "word-goal".to_string(),
            name: "Daily Word Goal".to_string(),
            version: "1.0.0".to_string(),
            author: "Graphite Core".to_string(),
            description: "Tracks progress against a 500-word draft milestone via the Command Palette.".to_string(),
            enabled: true,
        }
    }

    fn commands(&self) -> Vec<PluginCommand> {
        vec![PluginCommand {
            plugin_id: "word-goal".to_string(),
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

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct PersistedPluginState {
    enabled: BTreeMap<String, bool>,
}

pub struct PluginRegistry {
    plugins: Vec<(Box<dyn GraphitePlugin>, bool)>,
}

impl Default for PluginRegistry {
    fn default() -> Self {
        Self::with_builtins()
    }
}

impl PluginRegistry {
    pub fn with_builtins() -> Self {
        let mut reg = Self {
            plugins: Vec::new(),
        };
        reg.register(Box::new(ReadingTimePlugin));
        reg.register(Box::new(CalloutHelperPlugin));
        reg.register(Box::new(WordGoalPlugin));
        reg
    }

    pub fn register(&mut self, plugin: Box<dyn GraphitePlugin>) {
        let default_enabled = plugin.manifest().enabled;
        self.plugins.push((plugin, default_enabled));
    }

    pub fn load_state(&mut self, vault_root: &Path) {
        let path = vault_root.join(".vault").join("plugins.json");
        if let Ok(raw) = fs::read_to_string(path) {
            if let Ok(state) = serde_json::from_str::<PersistedPluginState>(&raw) {
                for (plugin, enabled) in &mut self.plugins {
                    let id = plugin.manifest().id;
                    if let Some(&saved) = state.enabled.get(&id) {
                        *enabled = saved;
                    }
                }
            }
        }
    }

    pub fn save_state(&self, vault_root: &Path) -> Result<(), std::io::Error> {
        let dir = vault_root.join(".vault");
        fs::create_dir_all(&dir)?;
        let mut state = PersistedPluginState::default();
        for (plugin, enabled) in &self.plugins {
            state.enabled.insert(plugin.manifest().id, *enabled);
        }
        let json = serde_json::to_string_pretty(&state).unwrap_or_else(|_| "{}".to_string());
        fs::write(dir.join("plugins.json"), json)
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
            if p.manifest().id == plugin_id {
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

    pub fn execute_command(
        &self,
        plugin_id: &str,
        command_id: &str,
        note: &NoteSnapshot<'_>,
    ) -> PluginActionOutcome {
        for (p, enabled) in &self.plugins {
            if *enabled && p.manifest().id == plugin_id {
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn registry_toggles_and_runs_plugin_commands() {
        let mut reg = PluginRegistry::with_builtins();
        assert!(reg.enabled_commands().iter().any(|c| c.plugin_id == "reading-time"));
        assert!(!reg.enabled_commands().iter().any(|c| c.plugin_id == "callout-helper"));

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
