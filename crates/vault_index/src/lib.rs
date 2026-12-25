use rusqlite::{params, Connection, Result};
use serde::{Deserialize, Serialize};
use std::path::Path;
use vault_core::parse_markdown;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SearchHit {
    pub path: String,
    pub title: String,
    pub snippet: String,
}

pub struct VaultIndexDb {
    conn: Connection,
}

impl VaultIndexDb {
    pub fn open(db_path: &Path) -> Result<Self> {
        let conn = Connection::open(db_path)?;
        conn.execute_batch(
            "
            CREATE TABLE IF NOT EXISTS notes (
                path TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                content TEXT NOT NULL,
                mtime INTEGER NOT NULL
            );
            CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(
                path UNINDEXED,
                title,
                content,
                tokenize = 'unicode61'
            );
            CREATE TABLE IF NOT EXISTS edges (
                source_path TEXT NOT NULL,
                target_name TEXT NOT NULL,
                is_embed INTEGER NOT NULL DEFAULT 0
            );
            CREATE INDEX IF NOT EXISTS idx_edges_target ON edges(target_name);
            ",
        )?;
        Ok(Self { conn })
    }

    pub fn upsert_note(&self, path: &str, content: &str, mtime: i64) -> Result<()> {
        let doc = parse_markdown(path, content);
        self.conn.execute(
            "INSERT INTO notes (path, title, content, mtime)
             VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(path) DO UPDATE SET title=excluded.title, content=excluded.content, mtime=excluded.mtime",
            params![path, doc.title, content, mtime],
        )?;
        self.conn.execute("DELETE FROM notes_fts WHERE path = ?1", params![path])?;
        self.conn.execute(
            "INSERT INTO notes_fts (path, title, content) VALUES (?1, ?2, ?3)",
            params![path, doc.title, content],
        )?;
        self.conn.execute("DELETE FROM edges WHERE source_path = ?1", params![path])?;
        for link in &doc.links {
            self.conn.execute(
                "INSERT INTO edges (source_path, target_name, is_embed) VALUES (?1, ?2, 0)",
                params![path, link.target.to_lowercase()],
            )?;
        }
        for embed in &doc.embeds {
            self.conn.execute(
                "INSERT INTO edges (source_path, target_name, is_embed) VALUES (?1, ?2, 1)",
                params![path, embed.target.to_lowercase()],
            )?;
        }
        Ok(())
    }

    pub fn search_fts(&self, query: &str) -> Result<Vec<SearchHit>> {
        let mut stmt = self.conn.prepare(
            "SELECT path, title, snippet(notes_fts, 2, '[', ']', '…', 12)
             FROM notes_fts WHERE notes_fts MATCH ?1 LIMIT 50",
        )?;
        let rows = stmt.query_map(params![query], |row| {
            Ok(SearchHit {
                path: row.get(0)?,
                title: row.get(1)?,
                snippet: row.get(2)?,
            })
        })?;
        rows.collect()
    }
}
