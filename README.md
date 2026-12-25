<p align="center">
  <img src="assets/graphite-logo.svg" width="96" alt="Graphite Logo" />
</p>

<h1 align="center">Graphite</h1>

<p align="center">
  <em>Local-first Markdown knowledge base forged in 100% pure Rust</em>
</p>

<p align="center">
  <a href="https://github.com/ishatxt/graphite/releases/latest">
    <img src="https://img.shields.io/github/v/release/ishatxt/graphite?style=flat-square&color=7c3aed&label=release" alt="Latest Release" />
  </a>
  <img src="https://img.shields.io/badge/100%25-Pure%20Rust-a882ff?style=flat-square&logo=rust&logoColor=white" alt="Pure Rust" />
  <a href="https://ishatxt.github.io/graphite/">
    <img src="https://img.shields.io/badge/website-live-52b788?style=flat-square" alt="Live Website" />
  </a>
  <img src="https://img.shields.io/badge/license-MIT-333333?style=flat-square" alt="MIT License" />
</p>

<p align="center">
  <a href="https://github.com/ishatxt/graphite/releases/latest"><strong>Downloads (Releases)</strong></a>
  &nbsp;·&nbsp;
  <a href="https://ishatxt.github.io/graphite/"><strong>Live Showcase Website</strong></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/ishatxt/graphite"><strong>GitHub Repository</strong></a>
</p>

---

## Quick Install

Install the latest pre-built binary to `~/.local/bin/graphite` (no `sudo` required):

```bash
curl -fsSL https://raw.githubusercontent.com/ishatxt/graphite/main/install.sh | sh
```

Prefer manual downloads? Grab **Linux (`.AppImage` / `.tar.gz`)**, **Windows (`.zip`)**, or **macOS Apple Silicon (`.tar.gz`)** from [GitHub Releases](https://github.com/ishatxt/graphite/releases/latest), or explore the showcase at [ishatxt.github.io/graphite](https://ishatxt.github.io/graphite/).

## Features

- **Native GPU-Accelerated Desktop App (`eframe` + `egui`)** — Zero Electron or webview overhead; instant startup and plain UTF-8 Markdown files on disk.
- **Edit, Split & Reading Modes** — Inline syntax highlighting, collapsible YAML `Properties` editor, outliner tab nesting, interactive checkboxes, and `TODO` / `DOING` / `DONE` / `LATER` / `NOW` task cycling.
- **Linked Thinking** — Bidirectional `[[wikilinks]]`, `![[embeds]]` rendered as transclusion cards, hover previews, linked & unlinked mentions with one-click linking, hierarchical `#tags`, outline TOC, and link-rewriting atomic renames.
- **Embedded SQLite FTS5 & Live Watcher** — Parallel vault scanning (`walkdir` + `rayon`), instant `rusqlite` FTS5 search with `path:` and `#tag` filters, and live filesystem watching (`notify-debouncer-mini`) for notes and `.toml` themes.
- **JSON Canvas & Graph Views** — Obsidian-compatible `.canvas` spatial boards with draggable text/file cards, preset colors, pan/zoom, and Bezier edges, plus Global and Local force-directed graph views.
- **TOML Themes & Hotkeys** — Hot-reloading `<vault>/.vault/themes/*.toml` presets (**Obsidian Dark**, **Obsidian Light**, **Nord**, **Dracula**), accent picker, font/width sliders, and editable `<vault>/.vault/hotkeys.toml`.
- **Pure-Rust Plugins** — Trait-based `vault_plugins` registry (commands, ribbon actions, Reading View badges) persisted in `<vault>/.vault/plugins.json`.
- **Safe Vault I/O & Transfer** — Atomic saves (temp file + rename), right-click single-note export, full vault backup export, and `.md`/`.canvas`/image import via native file dialogs (`rfd`).

## Workspace Architecture

```text
.
├── Cargo.toml                  # Rust workspace manifest (LTO + strip release profile)
├── install.sh                  # POSIX one-line installer (~/.local/bin/graphite)
├── assets/
│   └── graphite-logo.svg       # Unified vector logo used in README & Linux AppImage
├── crates/
│   ├── vault_core/             # Markdown/outliner parser, YAML frontmatter, atomic fs ops, JSON Canvas, export/import
│   ├── vault_index/            # Bundled SQLite FTS5 index, rayon parallel scanner, notify watcher, graph edges
│   ├── vault_theme/            # TOML theme loader, built-in presets, hotkeys, workspace state persistence
│   ├── vault_plugins/          # Pure-Rust plugin trait, built-in plugins, and JSON toggle persistence
│   └── graphite_app/           # eframe + egui desktop binary (`graphite`)
├── website/                    # Isolated GitHub Pages showcase (GSAP + Lenis + HTML5 Canvas)
└── .github/workflows/
    ├── deploy-pages.yml        # Builds & deploys website/dist to GitHub Pages
    └── release.yml             # Parallel Linux/Windows/macOS release builds
```

## Build from Source

### Prerequisites

- **Rust `1.89.0+`** (required by `rusqlite 0.44.0` / edition 2024 dependency support)
- **Linux system libraries** (`eframe`/`egui` + `rfd`):
  ```bash
  sudo apt-get install -y libxcb-render0-dev libxcb-shape0-dev libxcb-xfixes0-dev libxkbcommon-dev libssl-dev libgtk-3-dev libfontconfig1-dev pkg-config
  ```

### Run & Test

```bash
cargo run --release -p graphite_app
cargo run --release -p graphite_app -- --vault /path/to/your/vault
cargo test --workspace
```

## License

MIT
