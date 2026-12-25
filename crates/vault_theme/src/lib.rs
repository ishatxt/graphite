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

fn default_tab_bar() -> String {
    "#232323".to_string()
}
fn default_active_item() -> String {
    "#323232".to_string()
}
fn default_border_subtle() -> String {
    "#3f3f3f".to_string()
}
fn default_base_40() -> String {
    "#555555".to_string()
}
fn default_text_secondary() -> String {
    "#b3b3b3".to_string()
}
fn default_red() -> String {
    "#fb464c".to_string()
}
fn default_orange() -> String {
    "#e9973f".to_string()
}
fn default_yellow() -> String {
    "#e0de71".to_string()
}
fn default_green() -> String {
    "#44cf6e".to_string()
}
fn default_cyan() -> String {
    "#53dfdd".to_string()
}
fn default_blue() -> String {
    "#027aff".to_string()
}
fn default_purple() -> String {
    "#a882ff".to_string()
}
fn default_pink() -> String {
    "#fa99cd".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ThemeColors {
    /// base_00 — Primary Editor Canvas
    pub background_primary: String,
    /// base_20 — Left & Right Sidebars
    pub background_secondary: String,
    /// base_05 — Far-Left Ribbon & Status Bar
    pub ribbon_background: String,
    /// base_10 — Top Tab Bar, Code Blocks, Elevated Surfaces
    #[serde(default = "default_tab_bar")]
    pub tab_bar_background: String,
    /// base_25 — Hover Fill / Secondary Pill
    pub surface_elevated: String,
    /// Active tree/nav item fill
    #[serde(default = "default_active_item")]
    pub bg_active_item: String,
    /// base_30 — 1px Hairline Dividers & Borders
    pub border: String,
    /// base_35 — Focused Borders & Scrollbar Handle
    #[serde(default = "default_border_subtle")]
    pub border_subtle: String,
    /// base_40 — Subtle Disabled / Guide Lines
    #[serde(default = "default_base_40")]
    pub base_40: String,
    /// base_100 — Primary Text
    pub text_primary: String,
    /// base_70 — Secondary Body / Sidebar Items
    #[serde(default = "default_text_secondary")]
    pub text_secondary: String,
    /// base_60 — Muted Labels / Breadcrumbs
    pub text_muted: String,
    /// base_50 — Faint Icons / Syntax Markers
    pub text_faint: String,
    /// Strong / Interactive Accent Fill (#7c3aed)
    pub accent: String,
    /// Primary Accent Highlight (#a882ff)
    pub accent_bright: String,
    /// Selection tint base color (applied at 32% alpha in dark themes)
    pub selection: String,
    pub callout_info: String,
    pub callout_warning: String,
    pub callout_tip: String,
    pub danger: String,
    #[serde(default = "default_red")]
    pub red: String,
    #[serde(default = "default_orange")]
    pub orange: String,
    #[serde(default = "default_yellow")]
    pub yellow: String,
    #[serde(default = "default_green")]
    pub green: String,
    #[serde(default = "default_cyan")]
    pub cyan: String,
    #[serde(default = "default_blue")]
    pub blue: String,
    #[serde(default = "default_purple")]
    pub purple: String,
    #[serde(default = "default_pink")]
    pub pink: String,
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
    pub fn graphite_dark() -> Self {
        Self {
            name: "Graphite Dark".to_string(),
            is_dark: true,
            colors: ThemeColors {
                background_primary: "#1c1c1c".to_string(),
                background_secondary: "#282828".to_string(),
                ribbon_background: "#212121".to_string(),
                tab_bar_background: "#232323".to_string(),
                surface_elevated: "#2e2e2e".to_string(),
                bg_active_item: "#323232".to_string(),
                border: "#333333".to_string(),
                border_subtle: "#3f3f3f".to_string(),
                base_40: "#555555".to_string(),
                text_primary: "#dadada".to_string(),
                text_secondary: "#b3b3b3".to_string(),
                text_muted: "#999999".to_string(),
                text_faint: "#666666".to_string(),
                accent: "#7c3aed".to_string(),
                accent_bright: "#a882ff".to_string(),
                selection: "#7c3aed".to_string(),
                callout_info: "#027aff".to_string(),
                callout_warning: "#e9973f".to_string(),
                callout_tip: "#44cf6e".to_string(),
                danger: "#fb464c".to_string(),
                red: "#fb464c".to_string(),
                orange: "#e9973f".to_string(),
                yellow: "#e0de71".to_string(),
                green: "#44cf6e".to_string(),
                cyan: "#53dfdd".to_string(),
                blue: "#027aff".to_string(),
                purple: "#a882ff".to_string(),
                pink: "#fa99cd".to_string(),
            },
            metrics: ThemeMetrics {
                font_size: 16.0,
                mono_font_size: 14.0,
                line_width: 700.0,
                border_radius: 6.0,
                sidebar_spacing: 4.0,
            },
        }
    }

    pub fn graphite_light() -> Self {
        Self {
            name: "Graphite Light".to_string(),
            is_dark: false,
            colors: ThemeColors {
                background_primary: "#ffffff".to_string(),
                background_secondary: "#f6f6f6".to_string(),
                ribbon_background: "#fcfcfc".to_string(),
                tab_bar_background: "#fafafa".to_string(),
                surface_elevated: "#efefef".to_string(),
                bg_active_item: "#e8e8e8".to_string(),
                border: "#e4e4e4".to_string(),
                border_subtle: "#dadada".to_string(),
                base_40: "#c4c4c4".to_string(),
                text_primary: "#222222".to_string(),
                text_secondary: "#5c5c5c".to_string(),
                text_muted: "#707070".to_string(),
                text_faint: "#ababab".to_string(),
                accent: "#7852ee".to_string(),
                accent_bright: "#7852ee".to_string(),
                selection: "#7852ee".to_string(),
                callout_info: "#027aff".to_string(),
                callout_warning: "#d97706".to_string(),
                callout_tip: "#16a34a".to_string(),
                danger: "#e11d48".to_string(),
                red: "#e11d48".to_string(),
                orange: "#d97706".to_string(),
                yellow: "#ca8a04".to_string(),
                green: "#16a34a".to_string(),
                cyan: "#0891b2".to_string(),
                blue: "#027aff".to_string(),
                purple: "#7852ee".to_string(),
                pink: "#db2777".to_string(),
            },
            metrics: ThemeMetrics {
                font_size: 16.0,
                mono_font_size: 14.0,
                line_width: 700.0,
                border_radius: 6.0,
                sidebar_spacing: 4.0,
            },
        }
    }

    pub fn nord() -> Self {
        Self {
            name: "Nord".to_string(),
            is_dark: true,
            colors: ThemeColors {
                background_primary: "#2e3440".to_string(),
                background_secondary: "#242933".to_string(),
                ribbon_background: "#242933".to_string(),
                tab_bar_background: "#272c36".to_string(),
                surface_elevated: "#3b4252".to_string(),
                bg_active_item: "#434c5e".to_string(),
                border: "#434c5e".to_string(),
                border_subtle: "#4c566a".to_string(),
                base_40: "#58637a".to_string(),
                text_primary: "#eceff4".to_string(),
                text_secondary: "#d8dee9".to_string(),
                text_muted: "#9aa5be".to_string(),
                text_faint: "#6c7789".to_string(),
                accent: "#5e81ac".to_string(),
                accent_bright: "#88c0d0".to_string(),
                selection: "#88c0d0".to_string(),
                callout_info: "#81a1c1".to_string(),
                callout_warning: "#ebcb8b".to_string(),
                callout_tip: "#a3be8c".to_string(),
                danger: "#bf616a".to_string(),
                red: "#bf616a".to_string(),
                orange: "#d08770".to_string(),
                yellow: "#ebcb8b".to_string(),
                green: "#a3be8c".to_string(),
                cyan: "#88c0d0".to_string(),
                blue: "#81a1c1".to_string(),
                purple: "#b48ead".to_string(),
                pink: "#b48ead".to_string(),
            },
            metrics: ThemeMetrics {
                font_size: 16.0,
                mono_font_size: 14.0,
                line_width: 700.0,
                border_radius: 6.0,
                sidebar_spacing: 4.0,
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
                ribbon_background: "#21222c".to_string(),
                tab_bar_background: "#232530".to_string(),
                surface_elevated: "#44475a".to_string(),
                bg_active_item: "#383a59".to_string(),
                border: "#44475a".to_string(),
                border_subtle: "#6272a4".to_string(),
                base_40: "#545b7d".to_string(),
                text_primary: "#f8f8f2".to_string(),
                text_secondary: "#dcdde4".to_string(),
                text_muted: "#6272a4".to_string(),
                text_faint: "#566185".to_string(),
                accent: "#9580ff".to_string(),
                accent_bright: "#bd93f9".to_string(),
                selection: "#bd93f9".to_string(),
                callout_info: "#8be9fd".to_string(),
                callout_warning: "#f1fa8c".to_string(),
                callout_tip: "#50fa7b".to_string(),
                danger: "#ff5555".to_string(),
                red: "#ff5555".to_string(),
                orange: "#ffb86c".to_string(),
                yellow: "#f1fa8c".to_string(),
                green: "#50fa7b".to_string(),
                cyan: "#8be9fd".to_string(),
                blue: "#6272a4".to_string(),
                purple: "#bd93f9".to_string(),
                pink: "#ff79c6".to_string(),
            },
            metrics: ThemeMetrics {
                font_size: 16.0,
                mono_font_size: 14.0,
                line_width: 700.0,
                border_radius: 6.0,
                sidebar_spacing: 4.0,
            },
        }
    }

    pub fn presets() -> Vec<Self> {
        vec![
            Self::graphite_dark(),
            Self::graphite_light(),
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
        b.insert("new_tab".to_string(), "Ctrl+T".to_string());
        b.insert("close_tab".to_string(), "Ctrl+W".to_string());
        b.insert("cycle_tab".to_string(), "Ctrl+Tab".to_string());
        b.insert("split_pane".to_string(), "Ctrl+\\".to_string());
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
            active_theme: "Graphite Dark".to_string(),
            accent_override: None,
            font_size: 16.0,
            line_width: 700.0,
            open_tabs: Vec::new(),
            pinned_tabs: Vec::new(),
            active_tab: None,
            split_tab: None,
            left_sidebar_open: true,
            right_sidebar_open: true,
            left_sidebar_width: 260.0,
            right_sidebar_width: 260.0,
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

/// Ensure `.vault/themes/*.toml` and `.vault/hotkeys.toml` exist.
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
        let dark = GraphiteTheme::graphite_dark();
        let encoded = toml::to_string_pretty(&dark).unwrap();
        let decoded: GraphiteTheme = toml::from_str(&encoded).unwrap();
        assert_eq!(dark, decoded);
        assert_eq!(dark.colors.background_primary, "#1c1c1c");
        assert_eq!(dark.colors.background_secondary, "#282828");
        assert_eq!(dark.colors.ribbon_background, "#212121");
        assert_eq!(dark.colors.tab_bar_background, "#232323");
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
        assert!(themes.iter().any(|t| t.name == "Graphite Dark"));
        assert!(themes.iter().any(|t| t.name == "Graphite Light"));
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
