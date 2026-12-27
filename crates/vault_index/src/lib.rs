use notify_debouncer_mini::notify::RecursiveMode;
use notify_debouncer_mini::{new_debouncer, DebounceEventResult, Debouncer};
use rayon::prelude::*;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{self, Receiver};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use thiserror::Error;
use vault_core::{parse_markdown, Heading, ParsedDocument};
use walkdir::WalkDir;

#[derive(Debug, Error)]
pub enum IndexError {
    #[error("SQLite error: {0}")]
    Sql(#[from] rusqlite::Error),
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Watcher error: {0}")]
    Watch(String),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NoteMeta {
    pub path: String,
    pub title: String,
    pub mtime: i64,
    pub word_count: usize,
    pub aliases: Vec<String>,
    pub tags: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SearchHit {
    pub path: String,
    pub title: String,
    pub snippet: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BacklinkHit {
    pub source_path: String,
    pub source_title: String,
    pub context: String,
    pub is_embed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UnlinkedMention {
    pub source_path: String,
    pub source_title: String,
    pub snippet: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TagCount {
    pub tag: String,
    pub count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GraphNode {
    pub path: String,
    pub title: String,
    pub primary_tag: Option<String>,
    pub degree: usize,
    pub is_ghost: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GraphEdge {
    pub source: String,
    pub target: String,
    pub is_embed: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct GraphData {
    pub nodes: Vec<GraphNode>,
    pub edges: Vec<GraphEdge>,
}

#[derive(Debug, Clone)]
pub enum VaultEvent {
    FilesChanged(Vec<PathBuf>),
    RescanNeeded,
    Reindexed(usize),
}

pub struct VaultIndexDb {
    conn: Connection,
}

impl VaultIndexDb {
    pub fn open(db_path: &Path) -> Result<Self, IndexError> {
        if let Some(parent) = db_path.parent() {
            fs::create_dir_all(parent)?;
        }
        let conn = Connection::open(db_path)?;
        let db = Self { conn };
        db.init_schema()?;
        Ok(db)
    }

    pub fn open_in_memory() -> Result<Self, IndexError> {
        let conn = Connection::open_in_memory()?;
        let db = Self { conn };
        db.init_schema()?;
        Ok(db)
    }

    fn init_schema(&self) -> Result<(), IndexError> {
        self.conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;
            PRAGMA temp_store = MEMORY;
            PRAGMA mmap_size = 268435456;
            PRAGMA cache_size = -64000;
            CREATE TABLE IF NOT EXISTS notes (
                path TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                content TEXT NOT NULL,
                mtime INTEGER NOT NULL,
                word_count INTEGER NOT NULL DEFAULT 0,
                aliases TEXT NOT NULL DEFAULT ''
            );
            CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(
                path UNINDEXED,
                title,
                content,
                tokenize = 'unicode61'
            );
            CREATE TABLE IF NOT EXISTS headings (
                path TEXT NOT NULL,
                level INTEGER NOT NULL,
                text TEXT NOT NULL,
                line INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_headings_path ON headings(path);
            CREATE TABLE IF NOT EXISTS tags (
                path TEXT NOT NULL,
                tag TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_tags_tag ON tags(tag);
            CREATE INDEX IF NOT EXISTS idx_tags_path ON tags(path);
            CREATE TABLE IF NOT EXISTS properties (
                path TEXT NOT NULL,
                key TEXT NOT NULL,
                value TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_props_path ON properties(path);
            CREATE TABLE IF NOT EXISTS edges (
                source_path TEXT NOT NULL,
                target_name TEXT NOT NULL,
                is_embed INTEGER NOT NULL DEFAULT 0
            );
            CREATE INDEX IF NOT EXISTS idx_edges_source ON edges(source_path);
            CREATE INDEX IF NOT EXISTS idx_edges_target ON edges(target_name);
            CREATE TABLE IF NOT EXISTS bookmarks (
                path TEXT PRIMARY KEY
            );
            ",
        )?;
        Ok(())
    }

    /// Parallel vault scan using `walkdir` + `rayon`, indexing all `.md` files in a transaction.
    pub fn scan_vault(&mut self, vault_root: &Path) -> Result<usize, IndexError> {
        let md_files: Vec<(String, PathBuf)> = WalkDir::new(vault_root)
            .follow_links(false)
            .into_iter()
            .filter_entry(|e| {
                if e.depth() == 0 {
                    return true;
                }
                !e.file_name().to_string_lossy().starts_with('.')
            })
            .filter_map(Result::ok)
            .filter(|e| e.file_type().is_file() && e.path().extension().and_then(|s| s.to_str()) == Some("md"))
            .filter_map(|e| {
                let rel = e.path().strip_prefix(vault_root).ok()?;
                Some((
                    rel.to_string_lossy().replace('\\', "/"),
                    e.path().to_path_buf(),
                ))
            })
            .collect();

        // Read and parse in parallel across CPU cores
        let parsed: Vec<(String, String, i64, ParsedDocument)> = md_files
            .par_iter()
            .filter_map(|(rel, full)| {
                let content = fs::read_to_string(full).ok()?;
                let mtime = file_mtime_secs(full);
                let doc = parse_markdown(rel, &content);
                Some((rel.clone(), content, mtime, doc))
            })
            .collect();

        let disk_paths: HashSet<String> = parsed.iter().map(|(p, _, _, _)| p.clone()).collect();
        let count = parsed.len();

        let tx = self.conn.transaction()?;
        {
            // Prune deleted files
            let existing: Vec<String> = {
                let mut stmt = tx.prepare("SELECT path FROM notes")?;
                let rows = stmt
                    .query_map([], |row| row.get(0))?
                    .filter_map(Result::ok)
                    .collect();
                rows
            };
            for old in existing {
                if !disk_paths.contains(&old) {
                    remove_note_tx(&tx, &old)?;
                }
            }

            for (path, content, mtime, doc) in &parsed {
                upsert_parsed_tx(&tx, path, content, *mtime, doc)?;
            }
        }
        tx.commit()?;
        Ok(count)
    }

    pub fn upsert_note(&self, path: &str, content: &str, mtime: i64) -> Result<(), IndexError> {
        let doc = parse_markdown(path, content);
        upsert_parsed_tx(&self.conn, path, content, mtime, &doc)
    }

    pub fn remove_note(&self, path: &str) -> Result<(), IndexError> {
        remove_note_tx(&self.conn, path)
    }

    pub fn reindex_single_file(&self, vault_root: &Path, full_path: &Path) -> Result<(), IndexError> {
        let Ok(rel_path) = full_path.strip_prefix(vault_root) else {
            return Ok(());
        };
        let rel = rel_path.to_string_lossy().replace('\\', "/");
        if rel.starts_with('.') || rel.contains("/.") || !rel.ends_with(".md") {
            return Ok(());
        }
        if full_path.exists() {
            if let Ok(content) = fs::read_to_string(full_path) {
                let mtime = file_mtime_secs(full_path);
                self.upsert_note(&rel, &content, mtime)?;
            }
        } else {
            self.remove_note(&rel)?;
        }
        Ok(())
    }

    pub fn list_notes(&self) -> Result<Vec<NoteMeta>, IndexError> {
        let mut tag_map: HashMap<String, Vec<String>> = HashMap::new();
        {
            let mut stmt = self.conn.prepare("SELECT path, tag FROM tags ORDER BY tag")?;
            let rows = stmt.query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })?;
            for (p, t) in rows.flatten() {
                tag_map.entry(p).or_default().push(t);
            }
        }

        let mut stmt = self.conn.prepare(
            "SELECT path, title, mtime, word_count, aliases FROM notes ORDER BY lower(path)",
        )?;
        let rows = stmt.query_map([], |row| {
            let path: String = row.get(0)?;
            let aliases_raw: String = row.get(4)?;
            let aliases = aliases_raw
                .split('\n')
                .filter(|s| !s.is_empty())
                .map(String::from)
                .collect();
            Ok(NoteMeta {
                title: row.get(1)?,
                mtime: row.get(2)?,
                word_count: row.get::<_, i64>(3)? as usize,
                aliases,
                tags: tag_map.remove(&path).unwrap_or_default(),
                path,
            })
        })?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn search_fts(
        &self,
        raw_query: &str,
        path_filter: Option<&str>,
        tag_filter: Option<&str>,
    ) -> Result<Vec<SearchHit>, IndexError> {
        let trimmed = raw_query.trim();
        let path_f = path_filter.map(|s| s.trim().to_lowercase()).filter(|s| !s.is_empty());
        let tag_f = tag_filter
            .map(|s| s.trim().trim_start_matches('#').to_lowercase())
            .filter(|s| !s.is_empty());

        let mut hits = Vec::new();
        if trimmed.is_empty() {
            let mut stmt = self.conn.prepare(
                "SELECT path, title, substr(content, 1, 140) FROM notes ORDER BY mtime DESC LIMIT 100",
            )?;
            let rows = stmt.query_map([], |row| {
                Ok(SearchHit {
                    path: row.get(0)?,
                    title: row.get(1)?,
                    snippet: row.get::<_, String>(2)?.replace('\n', " "),
                })
            })?;
            for h in rows.flatten() {
                hits.push(h);
            }
        } else {
            let fts_query = sanitize_fts_query(trimmed);
            if !fts_query.is_empty() {
                let mut stmt = self.conn.prepare(
                    "SELECT path, title, snippet(notes_fts, 2, '«', '»', '…', 14)
                     FROM notes_fts WHERE notes_fts MATCH ?1 ORDER BY bm25(notes_fts) LIMIT 100",
                )?;
                let rows = stmt.query_map(params![fts_query], |row| {
                    Ok(SearchHit {
                        path: row.get(0)?,
                        title: row.get(1)?,
                        snippet: row.get::<_, String>(2)?.replace('\n', " "),
                    })
                });
                if let Ok(iter) = rows {
                    for h in iter.flatten() {
                        hits.push(h);
                    }
                }
            }
            // Fallback substring scan if FTS returned nothing (e.g. partial symbol search)
            if hits.is_empty() {
                let like_pat = format!("%{}%", trimmed.to_lowercase());
                let mut stmt = self.conn.prepare(
                    "SELECT path, title, substr(content, 1, 140) FROM notes
                     WHERE lower(title) LIKE ?1 OR lower(content) LIKE ?1 OR lower(path) LIKE ?1
                     LIMIT 100",
                )?;
                let rows = stmt.query_map(params![like_pat], |row| {
                    Ok(SearchHit {
                        path: row.get(0)?,
                        title: row.get(1)?,
                        snippet: row.get::<_, String>(2)?.replace('\n', " "),
                    })
                })?;
                for h in rows.flatten() {
                    hits.push(h);
                }
            }
        }

        if let Some(pf) = path_f {
            hits.retain(|h| h.path.to_lowercase().contains(&pf));
        }
        if let Some(tf) = tag_f {
            let tagged_paths: HashSet<String> = {
                let mut stmt = self.conn.prepare(
                    "SELECT path FROM tags WHERE lower(tag) = ?1 OR lower(tag) LIKE ?2",
                )?;
                let sub = format!("{tf}/%");
                let rows = stmt.query_map(params![tf, sub], |r| r.get::<_, String>(0))?;
                rows.filter_map(Result::ok).collect()
            };
            hits.retain(|h| tagged_paths.contains(&h.path));
        }

        Ok(hits)
    }

    pub fn get_backlinks(&self, note_path: &str) -> Result<Vec<BacklinkHit>, IndexError> {
        let title = note_stem(note_path).to_lowercase();
        let rel_no_ext = note_path.trim_end_matches(".md").to_lowercase();
        let mut stmt = self.conn.prepare(
            "SELECT DISTINCT e.source_path, n.title, n.content, e.is_embed
             FROM edges e
             JOIN notes n ON n.path = e.source_path
             WHERE (lower(e.target_name) = ?1 OR lower(e.target_name) = ?2)
               AND e.source_path != ?3
             ORDER BY n.title",
        )?;
        let rows = stmt.query_map(params![title, rel_no_ext, note_path], |row| {
            let source_path: String = row.get(0)?;
            let source_title: String = row.get(1)?;
            let content: String = row.get(2)?;
            let is_embed: i64 = row.get(3)?;
            let context = first_matching_line(&content, &title)
                .unwrap_or_else(|| content.lines().next().unwrap_or_default().to_string());
            Ok(BacklinkHit {
                source_path,
                source_title,
                context,
                is_embed: is_embed != 0,
            })
        })?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn get_unlinked_mentions(&self, note_path: &str) -> Result<Vec<UnlinkedMention>, IndexError> {
        let title = note_stem(note_path);
        if title.len() < 3 {
            return Ok(Vec::new());
        }
        let lower_title = title.to_lowercase();
        let linked_sources: HashSet<String> = self
            .get_backlinks(note_path)?
            .into_iter()
            .map(|b| b.source_path)
            .collect();

        let mut stmt = self.conn.prepare("SELECT path, title, content FROM notes WHERE path != ?1")?;
        let rows = stmt.query_map(params![note_path], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
            ))
        })?;

        let mut mentions = Vec::new();
        for (src_path, src_title, content) in rows.flatten() {
            if linked_sources.contains(&src_path) {
                continue;
            }
            if let Some(line) = find_unlinked_mention_line(&content, &lower_title) {
                mentions.push(UnlinkedMention {
                    source_path: src_path,
                    source_title: src_title,
                    snippet: line,
                });
            }
        }
        Ok(mentions)
    }

    pub fn get_outgoing_links(&self, note_path: &str) -> Result<Vec<(String, bool)>, IndexError> {
        let mut stmt = self.conn.prepare(
            "SELECT DISTINCT target_name, is_embed FROM edges WHERE source_path = ?1 ORDER BY target_name",
        )?;
        let rows = stmt.query_map(params![note_path], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)? != 0))
        })?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn get_tags_with_counts(&self) -> Result<Vec<TagCount>, IndexError> {
        let mut stmt = self.conn.prepare(
            "SELECT tag, COUNT(DISTINCT path) as cnt FROM tags GROUP BY tag ORDER BY cnt DESC, tag ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(TagCount {
                tag: row.get(0)?,
                count: row.get::<_, i64>(1)? as usize,
            })
        })?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn get_headings(&self, note_path: &str) -> Result<Vec<Heading>, IndexError> {
        let mut stmt = self.conn.prepare(
            "SELECT level, text, line FROM headings WHERE path = ?1 ORDER BY line ASC",
        )?;
        let rows = stmt.query_map(params![note_path], |row| {
            Ok(Heading {
                level: row.get::<_, i64>(0)? as u8,
                text: row.get(1)?,
                line: row.get::<_, i64>(2)? as usize,
            })
        })?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn list_all_properties(
        &self,
    ) -> Result<HashMap<String, std::collections::BTreeMap<String, String>>, IndexError> {
        let mut map: HashMap<String, std::collections::BTreeMap<String, String>> = HashMap::new();
        let mut stmt = self
            .conn
            .prepare("SELECT path, key, value FROM properties ORDER BY path, key")?;
        let rows = stmt.query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
            ))
        })?;
        for (path, key, value) in rows.flatten() {
            map.entry(path).or_default().insert(key, value);
        }
        Ok(map)
    }

    pub fn get_graph_data(&self) -> Result<GraphData, IndexError> {
        let notes = self.list_notes()?;
        let mut by_stem: HashMap<String, String> = HashMap::new();
        let mut by_rel_no_ext: HashMap<String, String> = HashMap::new();
        let mut nodes_map: HashMap<String, GraphNode> = HashMap::new();

        for n in &notes {
            let stem = note_stem(&n.path).to_lowercase();
            let rel_no_ext = n.path.trim_end_matches(".md").to_lowercase();
            by_stem.insert(stem, n.path.clone());
            by_rel_no_ext.insert(rel_no_ext, n.path.clone());
            nodes_map.insert(
                n.path.clone(),
                GraphNode {
                    path: n.path.clone(),
                    title: n.title.clone(),
                    primary_tag: n.tags.first().cloned(),
                    degree: 0,
                    is_ghost: false,
                },
            );
        }

        let mut edges = Vec::new();
        let mut seen_edges: HashSet<(String, String)> = HashSet::new();
        let mut stmt = self
            .conn
            .prepare("SELECT source_path, target_name, is_embed FROM edges")?;
        let rows = stmt.query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, i64>(2)? != 0,
            ))
        })?;

        for (src, target_raw, is_embed) in rows.flatten() {
            let key = target_raw.to_lowercase();
            // Skip image/asset embeds from graph clutter
            if is_embed
                && [".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".pdf"]
                    .iter()
                    .any(|ext| key.ends_with(ext))
            {
                continue;
            }
            let target_path = by_rel_no_ext
                .get(&key)
                .or_else(|| by_stem.get(&key))
                .cloned()
                .unwrap_or_else(|| {
                    let ghost_path = format!("{target_raw}.md");
                    nodes_map.entry(ghost_path.clone()).or_insert_with(|| GraphNode {
                        path: ghost_path.clone(),
                        title: note_stem(&ghost_path).to_string(),
                        primary_tag: None,
                        degree: 0,
                        is_ghost: true,
                    });
                    ghost_path
                });

            if src == target_path || !seen_edges.insert((src.clone(), target_path.clone())) {
                continue;
            }
            if let Some(node) = nodes_map.get_mut(&src) {
                node.degree += 1;
            }
            if let Some(node) = nodes_map.get_mut(&target_path) {
                node.degree += 1;
            }
            edges.push(GraphEdge {
                source: src,
                target: target_path,
                is_embed,
            });
        }

        let mut nodes: Vec<GraphNode> = nodes_map.into_values().collect();
        nodes.sort_by(|a, b| a.path.cmp(&b.path));
        Ok(GraphData { nodes, edges })
    }

    pub fn list_bookmarks(&self) -> Result<Vec<String>, IndexError> {
        let mut stmt = self
            .conn
            .prepare("SELECT path FROM bookmarks ORDER BY lower(path)")?;
        let rows = stmt.query_map([], |row| row.get(0))?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn toggle_bookmark(&self, path: &str) -> Result<bool, IndexError> {
        let exists: i64 = self.conn.query_row(
            "SELECT COUNT(*) FROM bookmarks WHERE path = ?1",
            params![path],
            |r| r.get(0),
        )?;
        if exists > 0 {
            self.conn
                .execute("DELETE FROM bookmarks WHERE path = ?1", params![path])?;
            Ok(false)
        } else {
            self.conn
                .execute("INSERT INTO bookmarks (path) VALUES (?1)", params![path])?;
            Ok(true)
        }
    }

    pub fn resolve_wikilink(&self, target: &str) -> Result<Option<String>, IndexError> {
        let key = target.trim().trim_end_matches(".md").to_lowercase();
        let notes = self.list_notes()?;
        if let Some(n) = notes
            .iter()
            .find(|n| n.path.trim_end_matches(".md").to_lowercase() == key)
        {
            return Ok(Some(n.path.clone()));
        }
        if let Some(n) = notes
            .iter()
            .find(|n| note_stem(&n.path).to_lowercase() == key)
        {
            return Ok(Some(n.path.clone()));
        }
        if let Some(n) = notes
            .iter()
            .find(|n| n.aliases.iter().any(|a| a.to_lowercase() == key))
        {
            return Ok(Some(n.path.clone()));
        }
        Ok(None)
    }

    pub fn fuzzy_find_notes(&self, query: &str) -> Result<Vec<NoteMeta>, IndexError> {
        let notes = self.list_notes()?;
        let q = query.trim().to_lowercase();
        if q.is_empty() {
            return Ok(notes);
        }
        let mut scored: Vec<(i32, NoteMeta)> = notes
            .into_iter()
            .filter_map(|n| {
                let mut best = fuzzy_score(&n.title.to_lowercase(), &q);
                if let Some(ps) = fuzzy_score(&n.path.to_lowercase(), &q) {
                    best = best.max(Some(ps - 4));
                }
                for alias in &n.aliases {
                    if let Some(als) = fuzzy_score(&alias.to_lowercase(), &q) {
                        best = best.max(Some(als - 2));
                    }
                }
                best.map(|s| (s, n))
            })
            .collect();
        scored.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.title.cmp(&b.1.title)));
        Ok(scored.into_iter().map(|(_, n)| n).collect())
    }
}

pub fn fuzzy_score(haystack: &str, needle: &str) -> Option<i32> {
    if needle.is_empty() {
        return Some(0);
    }
    if haystack == needle {
        return Some(1000);
    }
    if let Some(pos) = haystack.find(needle) {
        return Some(500 - pos as i32 - (haystack.len() - needle.len()) as i32);
    }
    let mut score = 0i32;
    let mut consecutive = 0i32;
    let mut needle_chars = needle.chars().peekable();
    let mut prev_matched = false;
    for ch in haystack.chars() {
        if let Some(&nc) = needle_chars.peek() {
            if ch == nc {
                needle_chars.next();
                score += if prev_matched { 12 + consecutive * 4 } else { 8 };
                consecutive += 1;
                prev_matched = true;
                continue;
            }
        }
        prev_matched = false;
        consecutive = 0;
    }
    if needle_chars.peek().is_none() {
        Some(score - (haystack.len() as i32 / 3))
    } else {
        None
    }
}

fn upsert_parsed_tx(
    conn: &Connection,
    path: &str,
    content: &str,
    mtime: i64,
    doc: &ParsedDocument,
) -> Result<(), IndexError> {
    let aliases_joined = doc.aliases.join("\n");
    conn.execute(
        "INSERT INTO notes (path, title, content, mtime, word_count, aliases)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(path) DO UPDATE SET
           title=excluded.title,
           content=excluded.content,
           mtime=excluded.mtime,
           word_count=excluded.word_count,
           aliases=excluded.aliases",
        params![path, doc.title, content, mtime, doc.word_count as i64, aliases_joined],
    )?;

    conn.execute("DELETE FROM notes_fts WHERE path = ?1", params![path])?;
    conn.execute(
        "INSERT INTO notes_fts (path, title, content) VALUES (?1, ?2, ?3)",
        params![path, doc.title, content],
    )?;

    conn.execute("DELETE FROM headings WHERE path = ?1", params![path])?;
    for h in &doc.headings {
        conn.execute(
            "INSERT INTO headings (path, level, text, line) VALUES (?1, ?2, ?3, ?4)",
            params![path, h.level as i64, h.text, h.line as i64],
        )?;
    }

    conn.execute("DELETE FROM tags WHERE path = ?1", params![path])?;
    for t in &doc.tags {
        conn.execute("INSERT INTO tags (path, tag) VALUES (?1, ?2)", params![path, t])?;
    }

    conn.execute("DELETE FROM properties WHERE path = ?1", params![path])?;
    for (k, v) in &doc.frontmatter {
        conn.execute(
            "INSERT INTO properties (path, key, value) VALUES (?1, ?2, ?3)",
            params![path, k, v],
        )?;
    }

    conn.execute("DELETE FROM edges WHERE source_path = ?1", params![path])?;
    for link in &doc.links {
        let target = if link.target.is_empty() {
            note_stem(path).to_string()
        } else {
            link.target.clone()
        };
        conn.execute(
            "INSERT INTO edges (source_path, target_name, is_embed) VALUES (?1, ?2, 0)",
            params![path, target],
        )?;
    }
    for embed in &doc.embeds {
        conn.execute(
            "INSERT INTO edges (source_path, target_name, is_embed) VALUES (?1, ?2, 1)",
            params![path, embed.target],
        )?;
    }

    Ok(())
}

fn remove_note_tx(conn: &Connection, path: &str) -> Result<(), IndexError> {
    conn.execute("DELETE FROM notes WHERE path = ?1", params![path])?;
    conn.execute("DELETE FROM notes_fts WHERE path = ?1", params![path])?;
    conn.execute("DELETE FROM headings WHERE path = ?1", params![path])?;
    conn.execute("DELETE FROM tags WHERE path = ?1", params![path])?;
    conn.execute("DELETE FROM properties WHERE path = ?1", params![path])?;
    conn.execute("DELETE FROM edges WHERE source_path = ?1", params![path])?;
    conn.execute("DELETE FROM bookmarks WHERE path = ?1", params![path])?;
    Ok(())
}

fn note_stem(path: &str) -> &str {
    path.rsplit('/').next().unwrap_or(path).trim_end_matches(".md")
}

fn file_mtime_secs(path: &Path) -> i64 {
    fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs() as i64)
        .unwrap_or_else(|| {
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_secs() as i64)
                .unwrap_or(0)
        })
}

fn sanitize_fts_query(raw: &str) -> String {
    let tokens: Vec<String> = raw
        .split_whitespace()
        .filter_map(|word| {
            let clean: String = word
                .chars()
                .filter(|c| c.is_alphanumeric() || *c == '_' || *c == '-')
                .collect();
            if clean.is_empty() {
                None
            } else {
                Some(format!("\"{clean}\"*"))
            }
        })
        .collect();
    tokens.join(" ")
}

fn first_matching_line(content: &str, needle_lower: &str) -> Option<String> {
    content
        .lines()
        .find(|l| l.to_lowercase().contains(needle_lower))
        .map(|l| l.trim().chars().take(120).collect())
}

fn find_unlinked_mention_line(content: &str, lower_target: &str) -> Option<String> {
    for line in content.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with('#') || trimmed.starts_with("---") {
            continue;
        }
        let lower = trimmed.to_lowercase();
        if let Some(pos) = lower.find(lower_target) {
            let end = pos + lower_target.len();
            if end > trimmed.len() || !trimmed.is_char_boundary(pos) || !trimmed.is_char_boundary(end)
            {
                continue;
            }
            let before = trimmed[..pos].chars().next_back();
            let after = trimmed[end..].chars().next();
            let word_ok = !before.is_some_and(|c| c.is_alphanumeric() || c == '_')
                && !after.is_some_and(|c| c.is_alphanumeric() || c == '_');
            let wrapped = trimmed[..pos].ends_with("[[") || trimmed[end..].starts_with("]]");
            if word_ok && !wrapped {
                return Some(trimmed.chars().take(120).collect());
            }
        }
    }
    None
}

pub struct VaultWatcher {
    _debouncer: Debouncer<notify_debouncer_mini::notify::RecommendedWatcher>,
    pub rx: Receiver<VaultEvent>,
}

impl VaultWatcher {
    pub fn start(vault_root: &Path) -> Result<Self, IndexError> {
        let (tx, rx) = mpsc::channel();
        let root_owned = vault_root.to_path_buf();
        let mut debouncer = new_debouncer(
            Duration::from_millis(80),
            move |res: DebounceEventResult| {
                if let Ok(batch) = res {
                    match batch {
                        notify_debouncer_mini::DebouncedEventBatch::Events(events) => {
                            let paths: Vec<PathBuf> = events
                                .into_iter()
                                .map(|e| e.path)
                                .filter(|p| {
                                    let ext = p.extension().and_then(|s| s.to_str());
                                    ext == Some("md") || ext == Some("toml")
                                })
                                .collect();
                            if !paths.is_empty() {
                                let _ = tx.send(VaultEvent::FilesChanged(paths));
                            }
                        }
                        notify_debouncer_mini::DebouncedEventBatch::Rescan => {
                            let _ = tx.send(VaultEvent::RescanNeeded);
                        }
                        _ => {}
                    }
                }
            },
        )
        .map_err(|e| IndexError::Watch(e.to_string()))?;

        debouncer
            .watcher()
            .watch(&root_owned, RecursiveMode::Recursive)
            .map_err(|e| IndexError::Watch(e.to_string()))?;

        Ok(Self {
            _debouncer: debouncer,
            rx,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use vault_core::create_note;

    fn temp_dir(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("graphite_idx_{label}_{nanos}"));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn scans_searches_backlinks_unlinked_and_graph() {
        let dir = temp_dir("full");
        create_note(
            &dir,
            "Core Engine.md",
            "---\ntags: [rust]\naliases: Engine\n---\n# Core Engine\nFast SQLite FTS5 indexing #rust/core",
        )
        .unwrap();
        create_note(
            &dir,
            "Linked.md",
            "Depends on [[Core Engine]] and references [[Missing Ghost]].",
        )
        .unwrap();
        create_note(
            &dir,
            "Mention.md",
            "Yesterday we benchmarked Core Engine startup latency.",
        )
        .unwrap();

        let mut db = VaultIndexDb::open_in_memory().unwrap();
        let count = db.scan_vault(&dir).unwrap();
        assert_eq!(count, 3);

        let hits = db.search_fts("SQLite", None, Some("rust")).unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].title, "Core Engine");

        let backlinks = db.get_backlinks("Core Engine.md").unwrap();
        assert_eq!(backlinks.len(), 1);
        assert_eq!(backlinks[0].source_title, "Linked");

        let unlinked = db.get_unlinked_mentions("Core Engine.md").unwrap();
        assert_eq!(unlinked.len(), 1);
        assert_eq!(unlinked[0].source_title, "Mention");

        let graph = db.get_graph_data().unwrap();
        assert_eq!(graph.edges.len(), 2);
        assert!(graph.nodes.iter().any(|n| n.is_ghost));

        assert_eq!(db.resolve_wikilink("Engine").unwrap().as_deref(), Some("Core Engine.md"));
        assert!(db.toggle_bookmark("Core Engine.md").unwrap());
        assert_eq!(db.list_bookmarks().unwrap(), vec!["Core Engine.md"]);

        let _ = fs::remove_dir_all(dir);
    }
}
