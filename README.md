# Graphite

A fast, local-first Markdown knowledge base with Live Preview editing, bidirectional wikilinks, infinite JSON Canvas boards, a force-directed graph view, KaTeX math, Mermaid diagrams, and a clean-room Rust + Tauri v2 desktop scaffold.

## Features

- **Editor Modes**: Live Preview (cursor-aware inline Markdown rendering), Source Mode, and Reading View built on CodeMirror 6.
- **Linked Thinking**: Bidirectional `[[wikilinks]]`, `aliases`, backlinks, unlinked mentions with one-click linking, hierarchical `#tags`, outline TOC, and `Ctrl+Hover` previews.
- **Live Transclusions & Attachments**: Inline `![[Note]]`, `![[Note#Heading]]`, `![[Note#^block]]`, and `![[image.png]]` embeds with paste/drag-and-drop uploads stored under `attachments/`.
- **Outliner Workflows**: `TODO` / `DOING` / `DONE` / `LATER` / `NOW` task state cycling, `[#A]` priority tags, `((block-id))` references, `key:: value` properties, and daily notes with templates.
- **Technical Publishing**: Inline & display KaTeX math (`$...$`, `$$...$$`), theme-synced Mermaid diagrams, copyable fenced code blocks, callouts, and Markdown tables.
- **Infinite Canvas & Graph**: Obsidian-compatible JSON Canvas (`.canvas`) pan-and-zoom spatial boards plus a 60fps high-DPI force-directed Global & Local Graph view with color groups and force sliders.
- **Workspace & Customization**: Recursive split panes, pinned tabs, navigation history, right-click context menus, Quick Switcher (`Ctrl+O`), Command Palette (`Ctrl+P`), Global Search (`Ctrl+Shift+F`), Focus/Zen Mode (`Ctrl+Shift+Z`), optional Vim keybindings, themes (Obsidian Dark/Light, Minimal, Nord, Dracula), hot-reloading CSS snippets, rebindable hotkeys with conflict detection, and a constrained plugin host.
- **Local-First & Portable**: Multi-vault IndexedDB persistence in the browser via a unified `VaultAdapter` runtime bridge, with `.md`, `.canvas`, and full `.zip` vault export/import (including `attachments/`, snippets, and configs).

## Quick Start (Web App)

### Prerequisites

- Node.js 20+
- npm (or Bun)

### Install & Run

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server on port 3000 |
| `npm run build` | Build the production web bundle into `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Run TypeScript type checking (`tsc --noEmit`) |
| `npx tsx --test src/core/*.test.ts` | Run unit tests for parser, indexer, layout, and canvas logic |

## Keyboard Shortcuts

| Action | Shortcut |
| --- | --- |
| Quick Switcher | `Ctrl+O` |
| Command Palette | `Ctrl+P` |
| Global Search | `Ctrl+Shift+F` |
| New Note | `Ctrl+N` |
| Open Graph View | `Ctrl+G` |
| Daily Note | `Ctrl+Alt+D` |
| Focus / Zen Mode | `Ctrl+Shift+Z` |
| Settings | `Ctrl+,` |

## Desktop App (Rust + Tauri v2 Scaffold)

All vault I/O routes through `src/core/vaultAdapter.ts`, which detects `window.__TAURI_INTERNALS__` at startup and switches between the browser IndexedDB engine and native Tauri v2 IPC commands.

See [BUILD_DESKTOP.md](./BUILD_DESKTOP.md) for full prerequisites and build instructions:

```bash
# Run Rust workspace tests
cargo test --workspace

# Build web frontend
npm run build

# Run or package the desktop app locally
npx @tauri-apps/cli dev
npx @tauri-apps/cli build
```

You can also browse and download the Rust + Tauri v2 scaffold as a `.zip` directly inside the app under **Settings → Desktop Scaffold**.

## Project Structure

```text
.
├── src/
│   ├── components/         # Editor, Reading View, Canvas, Graph, Sidebars, Modals, Settings
│   ├── core/               # Pure parser, indexer, layout tree, canvas math, VaultAdapter, tests
│   ├── types/              # Shared TypeScript domain interfaces
│   ├── assets/             # Bundled starter assets
│   ├── App.tsx             # Main workspace shell & keyboard/plugin host
│   └── index.css           # Tailwind v4 setup & Obsidian-compatible theme tokens
├── crates/
│   ├── vault_core/         # Rust Markdown, heading, wikilink, embed & tag parser (pulldown-cmark)
│   ├── vault_index/        # Rust SQLite FTS5 & edge indexer (rusqlite, notify, rayon)
│   └── vault_plugins/      # Rust CSS snippet & plugin manifest loader
├── src-tauri/              # Tauri v2 IPC command bridge
├── Cargo.toml              # Rust workspace manifest
├── BUILD_DESKTOP.md        # Local native desktop build guide
└── package.json            # Frontend dependencies & scripts
```

## License

MIT
