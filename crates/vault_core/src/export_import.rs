use crate::fs_ops::{atomic_write, normalize_rel_path, CoreError};
use std::fs;
use std::path::Path;
use walkdir::WalkDir;

#[derive(Debug, Clone, Default)]
pub struct TransferReport {
    pub exported_files: usize,
    pub imported_notes: usize,
    pub imported_attachments: usize,
}

/// Export a single `.md` or `.canvas` file to a destination path on disk.
pub fn export_single_file(vault_root: &Path, rel_path: &str, dest_path: &Path) -> Result<(), CoreError> {
    let src = vault_root.join(normalize_rel_path(rel_path));
    let content = fs::read_to_string(&src)?;
    atomic_write(dest_path, &content)
}

/// Copy all notes, `.canvas` boards, attachments, and `.vault` configs into a backup directory.
pub fn export_vault_backup(vault_root: &Path, dest_dir: &Path) -> Result<TransferReport, CoreError> {
    fs::create_dir_all(dest_dir)?;
    let mut report = TransferReport::default();

    for entry in WalkDir::new(vault_root)
        .follow_links(false)
        .into_iter()
        .filter_entry(|e| {
            if e.depth() == 0 {
                return true;
            }
            let name = e.file_name().to_string_lossy();
            // Include `.vault` config files, skip SQLite WAL/SHM transient files
            if name.ends_with(".db-wal") || name.ends_with(".db-shm") || name.ends_with(".tmp") {
                return false;
            }
            true
        })
        .filter_map(Result::ok)
    {
        if !entry.file_type().is_file() {
            continue;
        }
        let Ok(rel) = entry.path().strip_prefix(vault_root) else {
            continue;
        };
        let target = dest_dir.join(rel);
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::copy(entry.path(), &target)?;
        report.exported_files += 1;
    }

    Ok(report)
}

/// Import selected `.md`, `.canvas`, or image files into a vault directory.
pub fn import_files_into_vault(
    vault_root: &Path,
    sources: &[std::path::PathBuf],
) -> Result<TransferReport, CoreError> {
    let mut report = TransferReport::default();

    for src in sources {
        let Some(file_name) = src.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        let lower = file_name.to_lowercase();
        if lower.ends_with(".md") || lower.ends_with(".canvas") {
            let content = fs::read_to_string(src)?;
            let dest = vault_root.join(normalize_rel_path(file_name));
            atomic_write(&dest, &content)?;
            report.imported_notes += 1;
        } else if is_image_extension(&lower) {
            let att_dir = vault_root.join("attachments");
            fs::create_dir_all(&att_dir)?;
            let dest = att_dir.join(file_name);
            fs::copy(src, &dest)?;
            report.imported_attachments += 1;
        }
    }

    Ok(report)
}

pub fn guess_mime_type(path: &str) -> &'static str {
    let lower = path.to_lowercase();
    if lower.ends_with(".png") {
        "image/png"
    } else if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
        "image/jpeg"
    } else if lower.ends_with(".gif") {
        "image/gif"
    } else if lower.ends_with(".webp") {
        "image/webp"
    } else if lower.ends_with(".svg") {
        "image/svg+xml"
    } else if lower.ends_with(".canvas") {
        "application/json"
    } else if lower.ends_with(".md") {
        "text/markdown"
    } else {
        "application/octet-stream"
    }
}

fn is_image_extension(lower: &str) -> bool {
    [".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".bmp"]
        .iter()
        .any(|ext| lower.ends_with(ext))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_dir(label: &str) -> std::path::PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("graphite_exp_{label}_{nanos}"));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn imports_and_exports_vault_files() {
        let src_dir = temp_dir("src");
        let vault_dir = temp_dir("vault");
        let backup_dir = temp_dir("backup");

        let note = src_dir.join("Imported.md");
        fs::write(&note, "# Imported\nHello Rust").unwrap();
        let board = src_dir.join("Board.canvas");
        fs::write(&board, "{\"nodes\":[],\"edges\":[]}").unwrap();

        let imp = import_files_into_vault(&vault_dir, &[note, board]).unwrap();
        assert_eq!(imp.imported_notes, 2);
        assert!(vault_dir.join("Imported.md").exists());
        assert!(vault_dir.join("Board.canvas").exists());

        let exp = export_vault_backup(&vault_dir, &backup_dir).unwrap();
        assert_eq!(exp.exported_files, 2);
        assert_eq!(guess_mime_type("photo.webp"), "image/webp");
        assert_eq!(guess_mime_type("board.canvas"), "application/json");

        let _ = fs::remove_dir_all(src_dir);
        let _ = fs::remove_dir_all(vault_dir);
        let _ = fs::remove_dir_all(backup_dir);
    }
}
