use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PluginManifest {
    pub id: String,
    pub name: String,
    pub version: String,
    pub author: String,
    pub description: String,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CssSnippetInfo {
    pub id: String,
    pub name: String,
    pub css: String,
    pub enabled: bool,
}

pub fn load_css_snippets(vault_root: &Path) -> Vec<CssSnippetInfo> {
    let dir = vault_root.join(".vault").join("snippets");
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) == Some("css") {
            let id = path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("snippet")
                .to_string();
            if let Ok(css) = fs::read_to_string(&path) {
                out.push(CssSnippetInfo {
                    name: id.replace('-', " "),
                    id,
                    css,
                    enabled: false,
                });
            }
        }
    }
    out
}
