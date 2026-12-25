export interface ScaffoldFileEntry {
  path: string;
  language: string;
  content: string;
}

export const RUST_SCAFFOLD_FILES: ScaffoldFileEntry[] = [
  {
    path: 'Cargo.toml',
    language: 'toml',
    content: `[workspace]
resolver = "2"
members = [
    "crates/vault_core",
    "crates/vault_index",
    "crates/vault_plugins",
    "src-tauri",
]

[profile.release]
opt-level = 3
lto = "thin"
codegen-units = 1
strip = "symbols"`,
  },
  {
    path: 'crates/vault_core/Cargo.toml',
    language: 'toml',
    content: `[package]
name = "vault_core"
version.workspace = true
edition.workspace = true

[dependencies]
pulldown-cmark = "0.13.6"
serde = { version = "1.0", features = ["derive"] }
serde_json = "1.0"
thiserror = "2.0"`,
  },
  {
    path: 'crates/vault_core/src/lib.rs',
    language: 'rust',
    content: `use pulldown_cmark::{Event, Parser, Tag, TagEnd};
use serde::{Deserialize, Serialize};

// Clean-room AST + wikilink + embed + tag extractor built on pulldown-cmark 0.13.6.
// See repository file crates/vault_core/src/lib.rs for the full implementation.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WikiLink {
    pub raw: String,
    pub target: String,
    pub heading: Option<String>,
    pub alias: Option<String>,
    pub is_embed: bool,
}`,
  },
  {
    path: 'crates/vault_index/Cargo.toml',
    language: 'toml',
    content: `[package]
name = "vault_index"
version.workspace = true
edition.workspace = true

[dependencies]
vault_core = { path = "../vault_core" }
notify = "9.0.1"
rayon = "1.10"
rusqlite = { version = "0.44.0", features = ["bundled"] }`,
  },
  {
    path: 'crates/vault_plugins/Cargo.toml',
    language: 'toml',
    content: `[package]
name = "vault_plugins"
version.workspace = true
edition.workspace = true

[dependencies]
serde = { version = "1.0", features = ["derive"] }
serde_json = "1.0"`,
  },
  {
    path: 'src-tauri/Cargo.toml',
    language: 'toml',
    content: `[package]
name = "graphite-desktop"
version.workspace = true
edition.workspace = true

[build-dependencies]
tauri-build = { version = "2.8.1", features = [] }

[dependencies]
tauri = { version = "2.13.1", features = [] }
tokio = { version = "1", features = ["full"] }
vault_core = { path = "../crates/vault_core" }
vault_index = { path = "../crates/vault_index" }
vault_plugins = { path = "../crates/vault_plugins" }`,
  },
  {
    path: 'BUILD_DESKTOP.md',
    language: 'markdown',
    content: `# Building Graphite Desktop (Rust + Tauri v2)

Run:
1. cargo test --workspace
2. npm install && npm run build
3. npx @tauri-apps/cli dev
4. npx @tauri-apps/cli build`,
  },
];
