use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use thiserror::Error;
use walkdir::WalkDir;

#[derive(Debug, Error)]
pub enum CoreError {
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Invalid path: {0}")]
    InvalidPath(String),
    #[error("Target already exists: {0}")]
    AlreadyExists(String),
}

#[derive(Debug, Clone)]
pub struct RenameReport {
    pub old_rel_path: String,
    pub new_rel_path: String,
    pub updated_files: Vec<String>,
    pub rewritten_links: usize,
}

/// Normalize a relative vault path using forward slashes.
pub fn normalize_rel_path(rel: &str) -> String {
    rel.replace('\\', "/").trim_start_matches('/').to_string()
}

/// Write `content` atomically to `target` (write temp file in same directory, fsync, rename).
pub fn atomic_write(target: &Path, content: &str) -> Result<(), CoreError> {
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)?;
    }
    let file_name = target
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("note");
    let pid = std::process::id();
    let tmp_path = target.with_file_name(format!(".{file_name}.{pid}.tmp"));

    {
        let mut file = File::create(&tmp_path)?;
        file.write_all(content.as_bytes())?;
        file.sync_all()?;
    }

    fs::rename(&tmp_path, target)?;
    Ok(())
}

/// Return sorted list of all relative `.md` paths inside `vault_root` (ignoring hidden folders).
pub fn list_vault_markdown_files(vault_root: &Path) -> Vec<String> {
    let mut files = Vec::new();
    for entry in WalkDir::new(vault_root)
        .follow_links(false)
        .into_iter()
        .filter_entry(|e| {
            if e.depth() == 0 {
                return true;
            }
            let name = e.file_name().to_string_lossy();
            !name.starts_with('.')
        })
        .filter_map(Result::ok)
    {
        if entry.file_type().is_file() {
            let path = entry.path();
            if path.extension().and_then(|s| s.to_str()) == Some("md") {
                if let Ok(rel) = path.strip_prefix(vault_root) {
                    files.push(normalize_rel_path(&rel.to_string_lossy()));
                }
            }
        }
    }
    files.sort();
    files
}

/// Return sorted list of all relative `.canvas` paths inside `vault_root` (ignoring hidden folders).
pub fn list_vault_canvas_files(vault_root: &Path) -> Vec<String> {
    let mut files = Vec::new();
    for entry in WalkDir::new(vault_root)
        .follow_links(false)
        .into_iter()
        .filter_entry(|e| {
            if e.depth() == 0 {
                return true;
            }
            let name = e.file_name().to_string_lossy();
            !name.starts_with('.')
        })
        .filter_map(Result::ok)
    {
        if entry.file_type().is_file() {
            let path = entry.path();
            if path.extension().and_then(|s| s.to_str()) == Some("canvas") {
                if let Ok(rel) = path.strip_prefix(vault_root) {
                    files.push(normalize_rel_path(&rel.to_string_lossy()));
                }
            }
        }
    }
    files.sort();
    files
}

pub fn create_canvas(vault_root: &Path, rel_path: &str, json: &str) -> Result<PathBuf, CoreError> {
    let mut rel = normalize_rel_path(rel_path);
    if !rel.ends_with(".canvas") {
        rel.push_str(".canvas");
    }
    let full = vault_root.join(&rel);
    if full.exists() {
        return Err(CoreError::AlreadyExists(rel));
    }
    atomic_write(&full, json)?;
    Ok(full)
}

/// Return sorted list of relative directory paths inside `vault_root`.
pub fn list_vault_folders(vault_root: &Path) -> Vec<String> {
    let mut folders = Vec::new();
    for entry in WalkDir::new(vault_root)
        .follow_links(false)
        .into_iter()
        .filter_entry(|e| {
            if e.depth() == 0 {
                return true;
            }
            let name = e.file_name().to_string_lossy();
            !name.starts_with('.')
        })
        .filter_map(Result::ok)
    {
        if entry.depth() > 0 && entry.file_type().is_dir() {
            if let Ok(rel) = entry.path().strip_prefix(vault_root) {
                folders.push(normalize_rel_path(&rel.to_string_lossy()));
            }
        }
    }
    folders.sort();
    folders
}

pub fn create_note(vault_root: &Path, rel_path: &str, content: &str) -> Result<PathBuf, CoreError> {
    let mut rel = normalize_rel_path(rel_path);
    if !rel.ends_with(".md") {
        rel.push_str(".md");
    }
    let full = vault_root.join(&rel);
    if full.exists() {
        return Err(CoreError::AlreadyExists(rel));
    }
    atomic_write(&full, content)?;
    Ok(full)
}

pub fn create_folder(vault_root: &Path, rel_path: &str) -> Result<PathBuf, CoreError> {
    let rel = normalize_rel_path(rel_path);
    if rel.is_empty() {
        return Err(CoreError::InvalidPath("Empty folder name".to_string()));
    }
    let full = vault_root.join(&rel);
    fs::create_dir_all(&full)?;
    Ok(full)
}

pub fn delete_note(vault_root: &Path, rel_path: &str) -> Result<(), CoreError> {
    let full = vault_root.join(normalize_rel_path(rel_path));
    if full.exists() {
        fs::remove_file(full)?;
    }
    Ok(())
}

pub fn move_note(
    vault_root: &Path,
    old_rel_path: &str,
    target_folder_rel: &str,
) -> Result<RenameReport, CoreError> {
    let old_norm = normalize_rel_path(old_rel_path);
    let file_name = old_norm
        .rsplit('/')
        .next()
        .ok_or_else(|| CoreError::InvalidPath(old_norm.clone()))?;
    let folder = normalize_rel_path(target_folder_rel);
    let new_rel = if folder.is_empty() {
        file_name.to_string()
    } else {
        format!("{folder}/{file_name}")
    };
    rename_note_and_update_links(vault_root, &old_norm, &new_rel)
}

fn note_stem(rel_path: &str) -> &str {
    rel_path
        .rsplit('/')
        .next()
        .unwrap_or(rel_path)
        .trim_end_matches(".md")
}

/// Rename a note on disk and rewrite every incoming `[[wikilink]]` / `![[embed]]` across the vault.
pub fn rename_note_and_update_links(
    vault_root: &Path,
    old_rel_path: &str,
    new_rel_path: &str,
) -> Result<RenameReport, CoreError> {
    let old_rel = normalize_rel_path(old_rel_path);
    let mut new_rel = normalize_rel_path(new_rel_path);
    if !new_rel.ends_with(".md") {
        new_rel.push_str(".md");
    }

    let old_full = vault_root.join(&old_rel);
    let new_full = vault_root.join(&new_rel);

    if !old_full.exists() {
        return Err(CoreError::InvalidPath(format!("Missing note: {old_rel}")));
    }
    if old_rel == new_rel {
        return Ok(RenameReport {
            old_rel_path: old_rel,
            new_rel_path: new_rel,
            updated_files: Vec::new(),
            rewritten_links: 0,
        });
    }
    if new_full.exists() {
        return Err(CoreError::AlreadyExists(new_rel));
    }

    if let Some(parent) = new_full.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::rename(&old_full, &new_full)?;

    let old_title = note_stem(&old_rel);
    let new_title = note_stem(&new_rel);
    let mut updated_files = Vec::new();
    let mut rewritten_links = 0usize;

    if !old_title.eq_ignore_ascii_case(new_title) || old_rel != new_rel {
        let all_files = list_vault_markdown_files(vault_root);
        for file_rel in all_files {
            let full = vault_root.join(&file_rel);
            let Ok(content) = fs::read_to_string(&full) else {
                continue;
            };
            let (updated, count) = rewrite_wikilinks_in_text(&content, old_title, &old_rel, new_title);
            if count > 0 {
                atomic_write(&full, &updated)?;
                updated_files.push(file_rel);
                rewritten_links += count;
            }
        }
    }

    Ok(RenameReport {
        old_rel_path: old_rel,
        new_rel_path: new_rel,
        updated_files,
        rewritten_links,
    })
}

fn rewrite_wikilinks_in_text(
    content: &str,
    old_title: &str,
    old_rel: &str,
    new_title: &str,
) -> (String, usize) {
    let old_rel_no_ext = old_rel.trim_end_matches(".md");
    let mut out = String::with_capacity(content.len());
    let mut count = 0usize;
    let bytes = content.as_bytes();
    let mut i = 0;

    while i < bytes.len() {
        let is_embed =
            bytes[i] == b'!' && i + 4 < bytes.len() && bytes[i + 1] == b'[' && bytes[i + 2] == b'[';
        let is_link = bytes[i] == b'[' && i + 3 < bytes.len() && bytes[i + 1] == b'[';

        if is_embed || is_link {
            let open_len = if is_embed { 3 } else { 2 };
            let start = i + open_len;
            if let Some(rel_end) = content[start..].find("]]") {
                let inner = &content[start..start + rel_end];
                if !inner.contains('\n') {
                    let (target_part, alias_part) = match inner.split_once('|') {
                        Some((t, a)) => (t, Some(a)),
                        None => (inner, None),
                    };
                    let (target, heading_part) = match target_part.split_once('#') {
                        Some((t, h)) => (t.trim(), Some(h)),
                        None => (target_part.trim(), None),
                    };
                    if target.eq_ignore_ascii_case(old_title)
                        || target.eq_ignore_ascii_case(old_rel_no_ext)
                    {
                        out.push_str(&content[i..start]);
                        out.push_str(new_title);
                        if let Some(h) = heading_part {
                            out.push('#');
                            out.push_str(h);
                        }
                        if let Some(a) = alias_part {
                            out.push('|');
                            out.push_str(a);
                        }
                        out.push_str("]]");
                        count += 1;
                        i = start + rel_end + 2;
                        continue;
                    }
                }
            }
        }

        let ch = content[i..].chars().next().unwrap();
        out.push(ch);
        i += ch.len_utf8();
    }

    (out, count)
}

/// Convert the first bare occurrence of `target_title` in `source_rel_path` into `[[target_title]]`.
pub fn link_unlinked_mention(
    vault_root: &Path,
    source_rel_path: &str,
    target_title: &str,
) -> Result<bool, CoreError> {
    let full = vault_root.join(normalize_rel_path(source_rel_path));
    let content = fs::read_to_string(&full)?;
    let lower_content = content.to_lowercase();
    let lower_target = target_title.to_lowercase();
    if lower_target.is_empty() {
        return Ok(false);
    }

    let mut search_from = 0usize;
    while let Some(rel_pos) = lower_content[search_from..].find(&lower_target) {
        let pos = search_from + rel_pos;
        let end = pos + target_title.len();
        if end > content.len() || !content.is_char_boundary(pos) || !content.is_char_boundary(end) {
            break;
        }
        let before = content[..pos].chars().next_back();
        let after = content[end..].chars().next();
        let is_word_boundary = !before.is_some_and(|c| c.is_alphanumeric() || c == '_')
            && !after.is_some_and(|c| c.is_alphanumeric() || c == '_');
        let already_linked = content[..pos].ends_with("[[")
            || content[end..].starts_with("]]");
        if is_word_boundary && !already_linked {
            let mut updated = String::with_capacity(content.len() + 4);
            updated.push_str(&content[..pos]);
            updated.push_str("[[");
            updated.push_str(target_title);
            updated.push_str("]]");
            updated.push_str(&content[end..]);
            atomic_write(&full, &updated)?;
            return Ok(true);
        }
        search_from = end;
    }

    Ok(false)
}

/// Seed a clean initial vault only when the directory has no Markdown files yet.
pub fn ensure_sample_vault(vault_root: &Path) -> Result<bool, CoreError> {
    fs::create_dir_all(vault_root)?;
    if !list_vault_markdown_files(vault_root).is_empty() {
        return Ok(false);
    }

    create_folder(vault_root, "Architecture")?;
    create_folder(vault_root, "Daily")?;

    create_note(
        vault_root,
        "Welcome.md",
        "---\ntags: [welcome, graphite]\naliases: Home, Start Here\nstatus: evergreen\n---\n# Welcome to Graphite\n\nGraphite is a **100% pure Rust** local-first Markdown knowledge base built with `eframe`, `egui`, `pulldown-cmark`, and SQLite FTS5.\n\n> [!tip] Fast Navigation\n> Press `Ctrl+O` for Quick Switcher, `Ctrl+P` for Command Palette, and `Ctrl+G` for the GPU Graph View.\n\n## Explore Your Vault\n- [[Rust Core Engine]] — AST parser, atomic saves, and link-safe renaming\n- [[Outliner Workflows]] — Logseq-style task cycling and bullet folding\n- [[Architecture/Search Index]] — Parallel scanning and live filesystem watching\n\n## Quick Tasks\n- TODO [#A] Add your own notes or open an existing vault folder\n- DOING Explore [[Graph View]] neighbor highlighting\n- DONE Launch Graphite native binary\n\n#knowledge/local-first #rust\n",
    )?;

    create_note(
        vault_root,
        "Rust Core Engine.md",
        "---\ntags: [rust, architecture]\nstatus: active\n---\n# Rust Core Engine\n\nEvery note in Graphite stays plain UTF-8 Markdown on disk. Writes are performed atomically via temp file + `fs::rename` so your vault stays safe even during crashes.\n\n> [!info] Safe Renaming\n> Renaming a note automatically rewrites every incoming `[[wikilink]]` across the entire vault.\n\n## Key Links\n- Connects with [[Welcome]]\n- Indexed by [[Architecture/Search Index]]\n- Mentioned in Outliner Workflows\n\n## Milestones\n- DONE Implement `pulldown-cmark` AST parser\n- DONE Add YAML frontmatter bidirectional editor\n- TODO [#B] Add custom TOML theme overrides\n\n#rust/core #architecture\n",
    )?;

    create_note(
        vault_root,
        "Outliner Workflows.md",
        "---\ntags: [workflows, outliner]\nstatus: active\n---\n# Outliner Workflows\n\nCombine Obsidian-style Markdown notes with Logseq-style outliner blocks and task states.\n\n- NOW [#A] Review [[Rust Core Engine]] architecture notes\n  - TODO Test `Tab` / `Shift+Tab` bullet nesting\n  - DONE Wire `TODO -> DOING -> DONE` cycling\n- LATER Draft weekly synthesis referencing [[Welcome]]\n\n## Block References\nEvery important idea can carry a stable block marker ((workflow-01)).\n\n#workflows/logseq\n",
    )?;

    create_note(
        vault_root,
        "Architecture/Search Index.md",
        "---\ntags: [sqlite, fts5, rust]\nstatus: evergreen\n---\n# Search Index\n\nGraphite scans vaults in parallel with `rayon` + `walkdir` and stores notes, headings, tags, YAML properties, and edges in an embedded **SQLite FTS5** database.\n\n> [!warning] Incremental Sync\n> A background `notify` watcher re-indexes modified `.md` files automatically and notifies the UI thread over a lock-free channel.\n\n## Related\n- [[Welcome]]\n- [[Rust Core Engine]]\n\n#rust/index #sqlite\n",
    )?;

    create_folder(vault_root, "Templates")?;
    create_note(
        vault_root,
        "Templates/Daily Template.md",
        "---\ntags: [daily]\ndate: \"{{date}}\"\n---\n# {{date}}\n\n## Focus\n- TODO [#A] Top priority for today\n- TODO Secondary task\n\n## Notes\n- \n",
    )?;

    let canvas_path = vault_root.join("Architecture Canvas.canvas");
    if !canvas_path.exists() {
        atomic_write(&canvas_path, &crate::canvas::starter_canvas_json())?;
    }

    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_vault_dir(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("graphite_core_{label}_{nanos}"));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn atomic_rename_rewrites_incoming_wikilinks() {
        let dir = temp_vault_dir("rename");
        create_note(&dir, "Alpha.md", "# Alpha\nCore concept.").unwrap();
        create_note(
            &dir,
            "Beta.md",
            "See [[Alpha]] and [[Alpha#Details|Custom Label]].",
        )
        .unwrap();

        let report = rename_note_and_update_links(&dir, "Alpha.md", "Gamma.md").unwrap();
        assert_eq!(report.rewritten_links, 2);
        assert_eq!(report.updated_files, vec!["Beta.md"]);

        let beta = fs::read_to_string(dir.join("Beta.md")).unwrap();
        assert!(beta.contains("[[Gamma]]"));
        assert!(beta.contains("[[Gamma#Details|Custom Label]]"));
        assert!(!dir.join("Alpha.md").exists());
        assert!(dir.join("Gamma.md").exists());

        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn links_bare_unlinked_mention() {
        let dir = temp_vault_dir("unlinked");
        create_note(&dir, "Target Note.md", "# Target Note").unwrap();
        create_note(&dir, "Source.md", "We discussed Target Note yesterday.").unwrap();

        let changed = link_unlinked_mention(&dir, "Source.md", "Target Note").unwrap();
        assert!(changed);
        let text = fs::read_to_string(dir.join("Source.md")).unwrap();
        assert_eq!(text, "We discussed [[Target Note]] yesterday.");

        let _ = fs::remove_dir_all(dir);
    }
}
