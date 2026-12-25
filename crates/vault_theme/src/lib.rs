use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum ThemeError {
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("TOML parse error: {0}")]
    TomlDe(#[from] toml::de::Error),
    #[error("TOML serialize error: {0}")]
    TomlSer(#[from] toml::ser::Error),
    #[error("JSON error: {0}")]
    Json(#[from] serde_json::Error),
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ThemeColors {
    pub background_primary: String,
    pub background_secondary: String,
    pub ribbon_background: String,
    pub surface_elevated: String,
    pub border: String,
    pub text_primary: String,
    pub text_muted: String,
    pub text_faint: String,
    pub accent: String,
    pub accent_bright: String,
    pub selection: String,
    pub callout_info: String,
    pub callout_warning: String,
    pub callout_tip: String,
    pub danger: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ThemeMetrics {
    pub font_size: f32,
    pub mono_font_size: f32,
    pub line_width: f32,
    pub border_radius: f32,
    pub sidebar_spacing: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct GraphiteTheme {
    pub name: String,
    pub is_dark: bool,
    pub colors: ThemeColors,
    pub metrics: ThemeMetrics,
}

impl GraphiteTheme {
    pub fn obsidian_dark() -> Self {
        Self {
            name: "Obsidian Dark".to_string(),
            is_dark: true,
            colors: ThemeColors {
                background_primary: "#1e1e1e".to_string(),
                background_secondary: "#262626".to_string(),
                ribbon_background: "#212121".to_string(),
                surface_elevated: "#2c2c30".to_string(),
                border: "#333333".to_string(),
                text_primary: "#dcddde".to_string(),
                text_muted: "#999999".to_string(),
                text_faint: "#666666".to_string(),
                accent: "#7c3aed".to_string(),
                accent_bright: "#a882ff".to_string(),
                selection: "#3b2c5a".to_string(),
                callout_info: "#60a5fa".to_string(),
                callout_warning: "#fbbf24".to_string(),
                callout_tip: "#34d399".to_string(),
                danger: "#ef4444".to_string(),
            },
            metrics: ThemeMetrics {
                font_size: 15.0,
                mono_font_size: 13.5,
                line_width: 780.0,
                border_radius: 6.0,
                sidebar_spacing: 6.0,
            },
        }
    }

    pub fn obsidian_light() -> Self {
        Self {
            name: "Obsidian Light".to_string(),
            is_dark: false,
            colors: ThemeColors {
                background_primary: "#ffffff".to_string(),
                background_secondary: "#f2f2f4".to_string(),
                ribbon_background: "#e9e9ec".to_string(),
                surface_elevated: "#e4e4e8".to_string(),
                border: "#d4d4d8".to_string(),
                text_primary: "#1f2024".to_string(),
                text_muted: "#5e6068".to_string(),
                text_faint: "#8e919a".to_string(),
                accent: "#6d28d9".to_string(),
                accent_bright: "#7c3aed".to_string(),
                selection: "#ddd6fe".to_string(),
                callout_info: "#2563eb".to_string(),
                callout_warning: "#d97706".to_string(),
                callout_tip: "#059669".to_string(),
                danger: "#dc2626".to_string(),
            },
            metrics: ThemeMetrics {
                font_size: 15.0,
                mono_font_size: 13.5,
                line_width: 780.0,
                border_radius: 6.0,
                sidebar_spacing: 6.0,
            },
        }
    }

    pub fn nord() -> Self {
        Self {
            name: "Nord".to_string(),
            is_dark: true,
            colors: ThemeColors {
                background_primary: "#2e3440".to_string(),
                background_secondary: "#292e39".to_string(),
                ribbon_background: "#242933".to_string(),
                surface_elevated: "#3b4252".to_string(),
                border: "#434c5e".to_string(),
                text_primary: "#eceff4".to_string(),
                text_muted: "#aeb7c6".to_string(),
                text_faint: "#6c7789".to_string(),
                accent: "#5e81ac".to_string(),
                accent_bright: "#88c0d0".to_string(),
                selection: "#3b4c63".to_string(),
                callout_info: "#81a1c1".to_string(),
                callout_warning: "#ebcb8b".to_string(),
                callout_tip: "#a3be8c".to_string(),
                danger: "#bf616a".to_string(),
            },
            metrics: ThemeMetrics {
                font_size: 15.0,
                mono_font_size: 13.5,
                line_width: 780.0,
                border_radius: 6.0,
                sidebar_spacing: 6.0,
            },
        }
    }

    pub fn dracula() -> Self {
        Self {
            name: "Dracula".to_string(),
            is_dark: true,
            colors: ThemeColors {
                background_primary: "#282a36".to_string(),
                background_secondary: "#21222c".to_string(),
                ribbon_background: "#1c1d26".to_string(),
                surface_elevated: "#343746".to_string(),
                border: "#44475a".to_string(),
                text_primary: "#f8f8f2".to_string(),
                text_muted: "#a8afc9".to_string(),
                text_faint: "#6272a4".to_string(),
                accent: "#9580ff".to_string(),
                accent_bright: "#bd93f9".to_string(),
                selection: "#44475a".to_string(),
                callout_info: "#8be9fd".to_string(),
                callout_warning: "#f1fa8c".to_string(),
                callout_tip: "#50fa7b".to_string(),
                danger: "#ff5555".to_string(),
            },
            metrics: ThemeMetrics {
                font_size: 15.0,
                mono_font_size: 13.5,
                line_width: 780.0,
                border_radius: 6.0,
                sidebar_spacing: 6.0,
            },
        }
    }

    pub fn presets() -> Vec<Self> {
        vec![
            Self::obsidian_dark(),
            Self::obsidian_light(),
            Self::nord(),
            Self::dracula(),
        ]
    }
}

/// Parse `#RRGGBB` or `#RGB` into `[r, g, b]`.
pub fn parse_hex_rgb(hex: &str) -> [u8; 3] {
    let h = hex.trim().trim_start_matches('#');
    if h.len() == 6 {
        let r = u8::from_str_radix(&h[0..2], 16).unwrap_or(124);
        let g = u8::from_str_radix(&h[2..4], 16).unwrap_or(58);
        let b = u8::from_str_radix(&h[4..6], 16).unwrap_or(237);
        [r, g, b]
    } else if h.len() == 3 {
        let r = u8::from_str_radix(&h[0..1], 16).unwrap_or(8) * 17;
        let g = u8::from_str_radix(&h[1..2], 16).unwrap_or(8) * 17;
        let b = u8::from_str_radix(&h[2..3], 16).unwrap_or(8) * 17;
        [r, g, b]
    } else {
        [124, 58, 237]
    }
}

pub fn rgb_to_hex(rgb: [u8; 3]) -> String {
    format!("#{:02x}{:02x}{:02x}", rgb[0], rgb[1], rgb[2])
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HotkeyConfig {
    pub bindings: BTreeMap<String, String>,
}

impl Default for HotkeyConfig {
    fn default() -> Self {
        let mut b = BTreeMap::new();
        b.insert("quick_switcher".to_string(), "Ctrl+O".to_string());
        b.insert("command_palette".to_string(), "Ctrl+P".to_string());
        b.insert("global_graph".to_string(), "Ctrl+G".to_string());
        b.insert("global_search".to_string(), "Ctrl+Shift+F".to_string());
        b.insert("new_note".to_string(), "Ctrl+N".to_string());
        b.insert("daily_note".to_string(), "Ctrl+D".to_string());
        b.insert("toggle_mode".to_string(), "Ctrl+E".to_string());
        b.insert("toggle_left_sidebar".to_string(), "Ctrl+B".to_string());
        b.insert("settings".to_string(), "Ctrl+,".to_string());
        Self { bindings: b }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkspaceState {
    pub active_theme: String,
    pub accent_override: Option<String>,
    pub font_size: f32,
    pub line_width: f32,
    pub open_tabs: Vec<String>,
    pub pinned_tabs: Vec<String>,
    pub active_tab: Option<String>,
    pub split_tab: Option<String>,
    pub left_sidebar_open: bool,
    pub right_sidebar_open: bool,
    pub left_sidebar_width: f32,
    pub right_sidebar_width: f32,
    pub daily_notes_folder: String,
    pub daily_date_format: String,
}

impl Default for WorkspaceState {
    fn default() -> Self {
        Self {
            active_theme: "Obsidian Dark".to_string(),
            accent_override: None,
            font_size: 15.0,
            line_width: 780.0,
            open_tabs: Vec::new(),
            pinned_tabs: Vec::new(),
            active_tab: None,
            split_tab: None,
            left_sidebar_open: true,
            right_sidebar_open: true,
            left_sidebar_width: 245.0,
            right_sidebar_width: 270.0,
            daily_notes_folder: "Daily".to_string(),
            daily_date_format: "%Y-%m-%d".to_string(),
        }
    }
}

pub fn vault_config_dir(vault_root: &Path) -> PathBuf {
    vault_root.join(".vault")
}

pub fn themes_dir(vault_root: &Path) -> PathBuf {
    vault_config_dir(vault_root).join("themes")
}

/// Ensure `.vault/themes/*.toml`, `.vault/hotkeys.toml`, and `.vault/workspace.json` exist.
pub fn ensure_default_configs(vault_root: &Path) -> Result<(), ThemeError> {
    let tdir = themes_dir(vault_root);
    fs::create_dir_all(&tdir)?;

    for preset in GraphiteTheme::presets() {
        let slug = preset.name.to_lowercase().replace(' ', "-");
        let file = tdir.join(format!("{slug}.toml"));
        if !file.exists() {
            let content = toml::to_string_pretty(&preset)?;
            fs::write(file, content)?;
        }
    }

    let hk_file = vault_config_dir(vault_root).join("hotkeys.toml");
    if !hk_file.exists() {
        let content = toml::to_string_pretty(&HotkeyConfig::default())?;
        fs::write(hk_file, content)?;
    }

    Ok(())
}

pub fn load_all_themes(vault_root: &Path) -> Vec<GraphiteTheme> {
    let mut themes = Vec::new();
    let tdir = themes_dir(vault_root);
    if let Ok(entries) = fs::read_dir(&tdir) {
        let mut files: Vec<PathBuf> = entries
            .filter_map(Result::ok)
            .map(|e| e.path())
            .filter(|p| p.extension().and_then(|s| s.to_str()) == Some("toml"))
            .collect();
        files.sort();
        for f in files {
            if let Ok(text) = fs::read_to_string(&f) {
                if let Ok(theme) = toml::from_str::<GraphiteTheme>(&text) {
                    themes.push(theme);
                }
            }
        }
    }
    if themes.is_empty() {
        themes = GraphiteTheme::presets();
    }
    themes
}

pub fn load_hotkeys(vault_root: &Path) -> HotkeyConfig {
    let path = vault_config_dir(vault_root).join("hotkeys.toml");
    if let Ok(text) = fs::read_to_string(path) {
        if let Ok(cfg) = toml::from_str::<HotkeyConfig>(&text) {
            return cfg;
        }
    }
    HotkeyConfig::default()
}

pub fn save_hotkeys(vault_root: &Path, cfg: &HotkeyConfig) -> Result<(), ThemeError> {
    let dir = vault_config_dir(vault_root);
    fs::create_dir_all(&dir)?;
    let content = toml::to_string_pretty(cfg)?;
    fs::write(dir.join("hotkeys.toml"), content)?;
    Ok(())
}

pub fn load_workspace_state(vault_root: &Path) -> WorkspaceState {
    let path = vault_config_dir(vault_root).join("workspace.json");
    if let Ok(text) = fs::read_to_string(path) {
        if let Ok(state) = serde_json::from_str::<WorkspaceState>(&text) {
            return state;
        }
    }
    WorkspaceState::default()
}

pub fn save_workspace_state(vault_root: &Path, state: &WorkspaceState) -> Result<(), ThemeError> {
    let dir = vault_config_dir(vault_root);
    fs::create_dir_all(&dir)?;
    let json = serde_json::to_string_pretty(state)?;
    fs::write(dir.join("workspace.json"), json)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn round_trips_toml_theme_and_hex() {
        let dark = GraphiteTheme::obsidian_dark();
        let encoded = toml::to_string_pretty(&dark).unwrap();
        let decoded: GraphiteTheme = toml::from_str(&encoded).unwrap();
        assert_eq!(dark, decoded);
        assert_eq!(parse_hex_rgb("#7c3aed"), [124, 58, 237]);
        assert_eq!(rgb_to_hex([124, 58, 237]), "#7c3aed");
    }

    #[test]
    fn seeds_and_reloads_vault_configs() {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("graphite_theme_{nanos}"));
        ensure_default_configs(&dir).unwrap();
        let themes = load_all_themes(&dir);
        assert!(themes.len() >= 4);
        assert!(themes.iter().any(|t| t.name == "Obsidian Dark"));
        assert!(themes.iter().any(|t| t.name == "Nord"));
        assert!(themes.iter().any(|t| t.name == "Dracula"));

        let ws = WorkspaceState {
            active_theme: "Nord".to_string(),
            ..Default::default()
        };
        save_workspace_state(&dir, &ws).unwrap();
        assert_eq!(load_workspace_state(&dir).active_theme, "Nord");

        let _ = fs::remove_dir_all(dir);
    }
}
