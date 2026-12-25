# Building Graphite Desktop (Rust + Tauri v2)

This workspace pairs the live Graphite React + CodeMirror 6 frontend with a clean-room multi-crate Rust + Tauri v2 backend.

## Prerequisites

- Rust toolchain (`rustup`, stable 1.85+)
- Node.js 20+ and npm
- Platform WebView dependencies for Tauri v2 (WebKitGTK on Linux, WebView2 on Windows, Xcode CLT on macOS)

## Workspace Crates

- `crates/vault_core` — Clean-room Markdown, heading, wikilink, embed, and tag parser (`pulldown-cmark 0.13.6`)
- `crates/vault_index` — Incremental SQLite FTS5 search & bidirectional link graph (`rusqlite 0.44.0`, `notify 9.0.1`, `rayon`)
- `crates/vault_plugins` — Plugin manifest & CSS snippet loader
- `src-tauri` — Tauri v2 (`2.13.1`) native IPC bridge matching `src/core/vaultAdapter.ts`

## Local Build Commands

```bash
# Run Rust unit tests
cargo test --workspace

# Build web frontend bundle
npm install
npm run build

# Run native desktop app in dev mode
npx @tauri-apps/cli dev

# Build optimized native desktop binary
npx @tauri-apps/cli build
```
