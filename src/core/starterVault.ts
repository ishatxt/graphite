import type {
  AttachmentRecord,
  VaultConfig,
  VaultFile,
} from '../types/graphite';

export const STARTER_IMAGE_PATH = 'attachments/graphite-studio.jpg';
export const STARTER_IMAGE_URL = '/src/assets/images/graphite_workspace_desk_1798145131049.jpg';

export function createDefaultConfig(): VaultConfig {
  return {
    appearance: {
      themeMode: 'dark',
      preset: 'obsidian',
      accentColor: '#7c3aed',
      editorFont: 'sans',
      editorFontSize: 15,
      lineWidth: 740,
      translucency: false,
      showRibbon: true,
      showLineNumbers: false,
      readableLineLength: true,
    },
    editor: {
      defaultMode: 'live',
      outlinerMode: false,
      vimMode: false,
      focusMode: false,
      spellcheck: false,
      tabSize: 2,
    },
    dailyNotes: {
      folder: 'Daily Notes',
      templatePath: 'Templates/Daily Template.md',
      dateFormat: 'YYYY-MM-DD',
    },
    hotkeys: [],
    snippets: [
      {
        id: 'snippet-serif-headings',
        name: 'Editorial Serif Headings',
        enabled: false,
        css: `.cm-live-h1, .cm-live-h2, .graphite-reading h1, .graphite-reading h2 {\n  font-family: "Source Serif 4", Georgia, serif;\n  letter-spacing: -0.015em;\n}`,
      },
      {
        id: 'snippet-compact-explorer',
        name: 'Compact File Tree',
        enabled: false,
        css: `.graphite-tree-row {\n  padding-top: 2px !important;\n  padding-bottom: 2px !important;\n  font-size: 12px !important;\n}`,
      },
    ],
    customThemes: [],
    activeCustomThemeId: null,
    plugins: [
      {
        id: 'word-goal-notice',
        name: 'Reading Time Estimator',
        version: '1.0.0',
        author: 'Graphite Core',
        description: 'Registers a command palette action to calculate reading time for the active note.',
        enabled: true,
        code: `api.registerCommand({\n  id: 'reading-time',\n  name: 'Show Estimated Reading Time',\n  category: 'Plugin',\n  action: () => api.notifyReadingTime()\n});`,
      },
      {
        id: 'callout-helper',
        name: 'Quick Callout Inserter',
        version: '1.0.0',
        author: 'Graphite Core',
        description: 'Adds a command to insert a structured tip callout block at the cursor.',
        enabled: false,
        code: `api.registerCommand({\n  id: 'insert-tip-callout',\n  name: 'Insert Tip Callout',\n  category: 'Plugin',\n  action: () => api.insertSnippet('> [!tip] Key Insight\\n> Write your takeaway here.')\n});`,
      },
    ],
    graph: {
      showOrphans: true,
      showAttachments: false,
      showTags: false,
      repelStrength: 950,
      linkDistance: 170,
      linkStrength: 0.035,
      centerStrength: 0.009,
      nodeSize: 6,
      colorGroups: [
        { id: 'cg-arch', query: 'path:Architecture/', color: '#a882ff' },
        { id: 'cg-daily', query: 'path:Daily Notes/', color: '#4ea8de' },
        { id: 'cg-tag', query: '#knowledge', color: '#52b788' },
      ],
    },
    bookmarks: ['Welcome.md', 'Architecture Canvas.canvas'],
    emptyFolders: [],
    sortOrder: 'alpha-asc',
  };
}

export function getStarterAttachments(): AttachmentRecord[] {
  return [
    {
      path: STARTER_IMAGE_PATH,
      mimeType: 'image/jpeg',
      size: 245000,
      staticUrl: STARTER_IMAGE_URL,
      mtime: Date.now(),
    },
  ];
}

export function getStarterFiles(): VaultFile[] {
  const now = Date.now();
  const day = 86_400_000;
  const today = new Date().toISOString().slice(0, 10);

  return [
    {
      path: 'Welcome.md',
      mtime: now,
      ctime: now - 5 * day,
      content: `---
aliases:
  - Home Page
tags:
  - knowledge/workspace
  - getting-started
status: evergreen
---
# Welcome to Graphite

Graphite is a local-first Markdown knowledge base built for calm, linked thinking. Every note lives as plain Markdown with YAML properties, bidirectional \`[[wikilinks]]\`, live \`![[embeds]]\`, math, diagrams, and an infinite JSON Canvas board.

![[graphite-studio.jpg]]

> [!info] Live Preview Mode
> Click any line to reveal raw Markdown syntax. Move your cursor away and headings, callouts, math, Mermaid diagrams, and transclusions render cleanly inline.

## Core Capabilities

- **Linked Thinking**: Connect ideas with [[Architecture Overview]], [[Outliner Guide]], and [[Technical Writing]] — Ctrl+Hover any link to peek inside.
- **Spatial Boards**: Open [[Architecture Canvas.canvas]] to arrange notes and cards on an infinite pan-and-zoom canvas.
- **Graph Exploration**: Press \`Ctrl+G\` to inspect the force-directed knowledge graph or open the Local Graph in the right sidebar.
- **Keyboard Workflows**: Quick Switcher (\`Ctrl+O\`), Command Palette (\`Ctrl+P\`), Global Search (\`Ctrl+Shift+F\`), and optional Vim keybindings under Settings → Editor.

## Live Transclusion

Embedded notes and sections stay synchronized with their source files:

![[Outliner Guide#Task States]]

## Technical Notation

Inline math renders seamlessly: $E = mc^2$ and $\\nabla \\cdot \\mathbf{E} = \\frac{\\rho}{\\varepsilon_0}$.

$$
H(X) = -\\sum_{i=1}^{n} p(x_i) \\log_2 p(x_i)
$$

\`\`\`mermaid
flowchart LR
  A[Markdown Files] --> B[VaultAdapter]
  B -->|Browser| C[IndexedDB Engine]
  B -->|Tauri v2| D[Rust + SQLite FTS5]
  C --> E[Live Graph & Search]
  D --> E
\`\`\`

## Quick Reference

| Action | Shortcut | Notes |
| --- | --- | --- |
| Quick Switcher | \`Ctrl+O\` | Fuzzy jump or create a note |
| Command Palette | \`Ctrl+P\` | Run any workspace action |
| Global Search | \`Ctrl+Shift+F\` | Regex, case-sensitive, tags |
| Focus / Zen Mode | \`Ctrl+Shift+Z\` | Hide sidebars and chrome |

Explore [[Daily Notes/${today}]] for an example journal entry, or open Settings → Desktop Scaffold to inspect and export the Rust + Tauri v2 source workspace. ^welcome-anchor
`,
    },
    {
      path: 'Architecture/Architecture Overview.md',
      mtime: now - 3600_000,
      ctime: now - 4 * day,
      content: `---
aliases:
  - System Architecture
  - VaultAdapter
tags:
  - architecture/core
  - engineering/tauri
cssclasses: []
---
# Architecture Overview

Graphite separates its React + CodeMirror 6 workspace UI from storage through a unified \`VaultAdapter\` interface. At boot it checks for \`window.__TAURI_INTERNALS__\`:

- **Browser runtime**: Stores Markdown files, \`.canvas\` boards, binary \`attachments/\`, and vault settings inside IndexedDB with an incremental in-memory index.
- **Tauri v2 desktop runtime**: Delegates to Rust crates (\`vault_core\`, \`vault_index\`, \`vault_plugins\`) using \`pulldown-cmark\`, \`notify\` v9, \`rayon\`, and bundled SQLite FTS5.

## Data Flow

See the spatial diagram in [[Architecture Canvas.canvas]] or check the anchor block from [[Welcome]] via ((welcome-anchor)).

> [!tip] Plain-Text Ownership
> Use **Export Vault (.zip)** in Settings to download every Markdown note, \`.canvas\` file, attachment, snippet, and plugin manifest in one portable archive.

## Indexing Performance

For a vault of $N$ documents and average length $L$, incremental single-file re-indexing updates outgoing edges, backlinks, tags, and FTS entries in $O(L)$ rather than rebuilding the whole vault.

- Backlink resolution normalizes paths, filenames, and frontmatter \`aliases\`.
- Unlinked mentions scan plain prose while skipping fenced code blocks and existing \`[[wikilinks]]\`.
- Renaming any note automatically rewrites incoming \`[[wikilinks]]\` and \`![[embeds]]\` across the vault.
`,
    },
    {
      path: 'Outliner Guide.md',
      mtime: now - 2 * 3600_000,
      ctime: now - 3 * day,
      content: `---
aliases:
  - Outliner
tags:
  - knowledge/outliner
  - workflows
---
# Outliner Guide

Graphite blends document-style Markdown writing with clean-room outliner workflows inspired by modern networked journals. Toggle **Outliner Mode** in Settings → Editor or the Command Palette to enable bullet folding, indentation controls, and task state cycling.

## Task States

- NOW [#A] Review [[Architecture Overview]] before cutting desktop alpha ^task-now
- TODO [#B] Add custom keyboard shortcuts for split panes
- DOING Draft weekly synthesis in [[Research Notes]]
- LATER Explore additional CSS snippets for reading typography
- DONE Set up [[Architecture Canvas.canvas]] with core nodes

## Block Properties & References

Inline properties use double-colon syntax for structured notes:

status:: active
topic:: personal-knowledge-management

Any line ending with \`^block-id\` can be referenced with \`((block-id))\` or embedded with \`![[Outliner Guide#Task States]]\`.

- Standard Markdown checkboxes also work natively:
  - [x] Verify bidirectional backlink updates
  - [ ] Export vault backup before major reorganizations
`,
    },
    {
      path: 'Concepts/Technical Writing.md',
      mtime: now - 5 * 3600_000,
      ctime: now - 3 * day,
      content: `---
tags:
  - writing
  - knowledge/evergreen
---
# Technical Writing

Clear technical notes favor concrete mechanisms, short paragraphs, and direct links to supporting concepts like [[Architecture Overview]] and [[Research Notes]].

## Checklist for Evergreen Notes

1. Title each note as a crisp concept or claim.
2. Link upward to an index such as [[Welcome]] and sideways to related notes.
3. Prefer embedded diagrams or equations over long narrative descriptions.

\`\`\`mermaid
sequenceDiagram
  participant User
  participant Editor as CodeMirror 6
  participant Adapter as VaultAdapter
  participant Index as Vault Index
  User->>Editor: Type [[link]]
  Editor->>Adapter: Debounced save
  Adapter->>Index: Incremental re-index
  Index-->>Editor: Updated backlinks
\`\`\`

> [!warning] Avoid Orphan Islands
> Check the **Local Graph** in the right sidebar or run the Global Graph view (\`Ctrl+G\`) periodically to connect isolated ideas.
`,
    },
    {
      path: 'Concepts/Research Notes.md',
      mtime: now - 8 * 3600_000,
      ctime: now - 2 * day,
      content: `---
tags:
  - research
  - knowledge/synthesis
---
# Research Notes

Notes collected here feed into long-form writing inside [[Technical Writing]] and weekly planning.

## Key Questions

- How does local-first storage change long-term note trust?
- Where do spatial boards like [[Architecture Canvas.canvas]] outperform linear outlines?

Unlinked mention example: Graphite makes it straightforward to turn plain references to Outliner Guide into real links from the Backlinks pane.

## Reading Queue

- [ ] Review JSON Canvas v1.0 specification notes
- [x] Compare KaTeX inline vs display rendering metrics
`,
    },
    {
      path: `Daily Notes/${today}.md`,
      mtime: now - 1800_000,
      ctime: now - 1800_000,
      content: `---
tags:
  - daily
date: ${today}
---
# ${today}

## Focus

- [x] Open [[Welcome]] and inspect Live Preview rendering
- [ ] Sketch next feature ideas on [[Architecture Canvas.canvas]]
- [ ] Capture follow-up thoughts under [[Research Notes]]

## Log

- Explored [[Outliner Guide]] task cycling and YAML property editing.
- Verified force-directed graph clusters with color groups for \`path:Architecture/\` and \`#knowledge\`.
`,
    },
    {
      path: 'Templates/Daily Template.md',
      mtime: now - 2 * day,
      ctime: now - 2 * day,
      content: `---
tags:
  - daily
date: "{{date}}"
---
# {{date}}

## Focus

- [ ] Top priority for today
- [ ] Secondary task

## Notes

- Capture quick links and observations here.
`,
    },
    {
      path: 'Architecture Canvas.canvas',
      mtime: now - 900_000,
      ctime: now - 2 * day,
      content: JSON.stringify(
        {
          nodes: [
            {
              id: 'n-welcome',
              type: 'file',
              x: -340,
              y: -120,
              width: 260,
              height: 150,
              file: 'Welcome.md',
              color: '6',
            },
            {
              id: 'n-adapter',
              type: 'text',
              x: 40,
              y: -120,
              width: 270,
              height: 150,
              text: '### VaultAdapter Bridge\n\nSingle typed API switching cleanly between **IndexedDB** (browser) and **Rust + Tauri v2** (desktop).',
              color: '5',
            },
            {
              id: 'n-arch',
              type: 'file',
              x: 420,
              y: -120,
              width: 260,
              height: 150,
              file: 'Architecture/Architecture Overview.md',
              color: '4',
            },
            {
              id: 'n-outliner',
              type: 'file',
              x: -140,
              y: 130,
              width: 260,
              height: 140,
              file: 'Outliner Guide.md',
              color: '3',
            },
            {
              id: 'n-writing',
              type: 'file',
              x: 220,
              y: 130,
              width: 260,
              height: 140,
              file: 'Concepts/Technical Writing.md',
              color: '2',
            },
          ],
          edges: [
            {
              id: 'e-1',
              fromNode: 'n-welcome',
              fromSide: 'right',
              toNode: 'n-adapter',
              toSide: 'left',
              toEnd: 'arrow',
              label: 'reads / writes',
            },
            {
              id: 'e-2',
              fromNode: 'n-adapter',
              fromSide: 'right',
              toNode: 'n-arch',
              toSide: 'left',
              toEnd: 'arrow',
              label: 'indexes',
            },
            {
              id: 'e-3',
              fromNode: 'n-welcome',
              fromSide: 'bottom',
              toNode: 'n-outliner',
              toSide: 'left',
              toEnd: 'arrow',
            },
            {
              id: 'e-4',
              fromNode: 'n-adapter',
              fromSide: 'bottom',
              toNode: 'n-writing',
              toSide: 'top',
              toEnd: 'arrow',
            },
          ],
        },
        null,
        2
      ),
    },
  ];
}
