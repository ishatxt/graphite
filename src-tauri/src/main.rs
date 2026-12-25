use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::State;

#[derive(Default)]
struct AppState {
    vault_root: Mutex<PathBuf>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultFileDto {
    pub path: String,
    pub content: String,
    pub mtime: u64,
    pub ctime: u64,
}

#[tauri::command]
fn list_files(state: State<'_, AppState>) -> Result<Vec<VaultFileDto>, String> {
    let root = state.vault_root.lock().map_err(|e| e.to_string())?.clone();
    let mut files = Vec::new();
    collect_files(&root, &root, &mut files).map_err(|e| e.to_string())?;
    Ok(files)
}

#[tauri::command]
fn read_file(state: State<'_, AppState>, path: String) -> Result<Option<VaultFileDto>, String> {
    let root = state.vault_root.lock().map_err(|e| e.to_string())?.clone();
    let full = safe_join(&root, &path)?;
    if !full.exists() {
        return Ok(None);
    }
    let content = fs::read_to_string(&full).map_err(|e| e.to_string())?;
    Ok(Some(VaultFileDto {
        path,
        content,
        mtime: 0,
        ctime: 0,
    }))
}

#[tauri::command]
fn write_file(state: State<'_, AppState>, path: String, content: String) -> Result<VaultFileDto, String> {
    let root = state.vault_root.lock().map_err(|e| e.to_string())?.clone();
    let full = safe_join(&root, &path)?;
    if let Some(parent) = full.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(&full, &content).map_err(|e| e.to_string())?;
    Ok(VaultFileDto {
        path,
        content,
        mtime: 0,
        ctime: 0,
    })
}

#[tauri::command]
fn rename_file(state: State<'_, AppState>, old_path: String, new_path: String) -> Result<(), String> {
    let root = state.vault_root.lock().map_err(|e| e.to_string())?.clone();
    let src = safe_join(&root, &old_path)?;
    let dst = safe_join(&root, &new_path)?;
    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::rename(src, dst).map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_file(state: State<'_, AppState>, path: String) -> Result<(), String> {
    let root = state.vault_root.lock().map_err(|e| e.to_string())?.clone();
    let full = safe_join(&root, &path)?;
    if full.exists() {
        fs::remove_file(full).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn safe_join(root: &PathBuf, rel: &str) -> Result<PathBuf, String> {
    if rel.contains("..") || rel.starts_with('/') || rel.starts_with('\\') {
        return Err("Invalid vault-relative path".into());
    }
    Ok(root.join(rel))
}

fn collect_files(root: &PathBuf, dir: &PathBuf, out: &mut Vec<VaultFileDto>) -> std::io::Result<()> {
    if !dir.exists() {
        return Ok(());
    }
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let p = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') || name == "attachments" {
            continue;
        }
        if p.is_dir() {
            collect_files(root, &p, out)?;
        } else if name.ends_with(".md") || name.ends_with(".canvas") {
            let rel = p.strip_prefix(root).unwrap_or(&p).to_string_lossy().replace('\\', "/");
            let content = fs::read_to_string(&p)?;
            out.push(VaultFileDto {
                path: rel,
                content,
                mtime: 0,
                ctime: 0,
            });
        }
    }
    Ok(())
}

fn main() {
    let default_vault = dirs_fallback();
    tauri::Builder::default()
        .manage(AppState {
            vault_root: Mutex::new(default_vault),
        })
        .invoke_handler(tauri::generate_handler![
            list_files,
            read_file,
            write_file,
            rename_file,
            delete_file,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Graphite desktop");
}

fn dirs_fallback() -> PathBuf {
    std::env::var("HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|_| PathBuf::from("."))
        .join("GraphiteVault")
}
