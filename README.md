# Graphite

A pure-Rust, GPU-accelerated, local-first Markdown knowledge base built with `eframe` and `egui`, embedded **SQLite FTS5** search, bidirectional `[[wikilinks]]`, JSON Canvas (`.canvas`) boards, force-directed graph views, TOML themes/hotkeys, and a pure-Rust plugin registry.

> **GitHub Pages Showcase:** The standalone marketing/showcase site lives completely isolated inside [`website/`](./website/) and deploys automatically via [`.github/workflows/deploy-pages.yml`](./.github/workflows/deploy-pages.yml).

## Features

- **Native Pure-Rust Desktop App (`eframe` + `egui`)**: Zero webview overhead, GPU-accelerated UI, fast startup, and plain UTF-8 Markdown files on disk.
- **Editor & Reading Modes**: Edit, Split, and Reading views with inline syntax highlighting, collapsible YAML `Properties` editor, tab/shift-tab outliner nesting, interactive checkboxes, and `TODO` / `DOING` / `DONE` / `LATER` / `NOW` task cycling.
- **Linked Thinking**: Bidirectional `[[wikilinks]]`, `![[embeds]]` rendered as transclusion cards, hover previews on links, linked & unlinked mentions with one-click linking, hierarchical `#tags`, document outline, and link-rewriting atomic renames.
- **Embedded SQLite FTS5 Search & Live Watcher**: Parallel vault scanning (`walkdir` + `rayon`), `rusqlite` (bundled + FTS5) full-text search with `path:` and `#tag` filters, and live filesystem watching (`notify-debouncer-mini`) that refreshes notes and `.toml` themes automatically.
- **JSON Canvas (`.canvas`) & Graph Views**: Obsidian-compatible `.canvas` spatial boards with draggable text/file cards, preset colors, pan/zoom, and cubic Bezier edges, plus Global and Local GPU-painted force-directed graphs.
- **TOML Themes & Hotkeys**: Hot-reloading `<vault>/.vault/themes/*.toml` presets (**Obsidian Dark**, **Obsidian Light**, **Nord**, **Dracula**), live accent color picker, font/line-width sliders, and editable `<vault>/.vault/hotkeys.toml`.
- **Pure-Rust Plugins**: Trait-based `vault_plugins` hook registry (commands, ribbon actions, Reading View badges) with persistent enable/disable toggles in `<vault>/.vault/plugins.json`.
- **Safe Vault I/O & Transfer**: Atomic writes (temp file + rename), single-note export from the right-click context menu, full vault backup export, and `.md`/`.canvas`/image import via native file dialogs (`rfd`).

## Workspace Structure

```text
.
├── Cargo.toml                  # Rust workspace manifest (LTO + strip release profile)
├── crates/
│   ├── vault_core/             # Markdown/outliner parser, YAML frontmatter, atomic fs ops, JSON Canvas, export/import
│   ├── vault_index/            # Bundled SQLite FTS5 index, rayon parallel scanner, notify live watcher, graph edges
│   ├── vault_theme/            # TOML theme loader, built-in presets, hotkeys, workspace state persistence
│   ├── vault_plugins/          # Pure-Rust plugin trait, built-in plugins, and JSON toggle persistence
│   └── graphite_app/           # eframe + egui desktop binary (`graphite`)
├── website/                    # Isolated GitHub Pages showcase site (GSAP + Lenis + HTML5 Canvas)
└── .github/workflows/
    └── deploy-pages.yml        # Builds and deploys website/dist to GitHub Pages
```

## Build & Run Locally

### Prerequisites

- **Rust `1.89.0+`** (required by `rusqlite 0.44.0` / edition 2024 dependency support)
- **Linux system libraries** (for `eframe` + `rfd` GTK/X11/Wayland):
  ```bash
  sudo apt-get install -y libgtk-3-dev libxcb-render0-dev libxcb-shape0-dev libxcb-xfixes0-dev libxkbcommon-dev libssl-dev libfontconfig1-dev
  ```

### Compile, Test, and Launch

```bash
# Run all workspace unit tests
cargo test --workspace

# Build optimized release binary (LTO, stripped)
cargo build --release --bin graphite

# Launch Graphite (uses ~/GraphiteVault by default, or pass --vault)
cargo run --release --bin graphite
cargo run --release --bin graphite -- --vault /path/to/your/vault
```

## Keyboard Shortcuts

| Action | Shortcut |
| --- | --- |
| Quick Switcher | `Ctrl+O` |
| Command Palette | `Ctrl+P` |
| Global Graph View | `Ctrl+G` |
| Daily Note | `Ctrl+D` |
| New Note | `Ctrl+N` |
| Global Search | `Ctrl+Shift+F` |
| Cycle Edit / Split / Read | `Ctrl+E` |
| Toggle Left Sidebar | `Ctrl+B` |
| Save Immediately | `Ctrl+S` |
| Settings | `Ctrl+,` |

## Showcase Website

The GitHub Pages site in `website/` is completely separate from the Rust application:

```bash
npm --prefix website ci
NODE_ENV=production npm --prefix website run build
```

## License

MIT
