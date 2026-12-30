import { useState } from 'react';
import {
  FileText,
  FolderOpen,
  GitFork,
  Hash,
  LayoutGrid,
  Link2,
  Search,
  Settings,
} from 'lucide-react';

export interface ThemePalette {
  id: 'graphite-dark' | 'graphite-light' | 'nord' | 'dracula';
  label: string;
  bgPrimary: string;
  bgSecondary: string;
  ribbon: string;
  border: string;
  text: string;
  muted: string;
  faint: string;
  accent: string;
  accentSoft: string;
  glow: string;
  codeBg: string;
}

export const THEME_PALETTES: ThemePalette[] = [
  {
    id: 'graphite-dark',
    label: 'Graphite Dark',
    bgPrimary: '#131217',
    bgSecondary: '#131217',
    ribbon: '#131217',
    border: '#2f2c3a',
    text: '#e6e4ee',
    muted: '#9d97b0',
    faint: '#9d97b0',
    accent: '#a882ff',
    accentSoft: 'rgba(168, 130, 255, 0.12)',
    glow: 'transparent',
    codeBg: '#131217',
  },
  {
    id: 'graphite-light',
    label: 'Graphite Light',
    bgPrimary: '#ffffff',
    bgSecondary: '#f6f6f6',
    ribbon: '#fcfcfc',
    border: '#e4e4e4',
    text: '#222222',
    muted: '#707070',
    faint: '#9a9a9a',
    accent: '#7852ee',
    accentSoft: 'rgba(120, 82, 238, 0.10)',
    glow: 'rgba(120, 82, 238, 0.15)',
    codeBg: '#f6f6f6',
  },
  {
    id: 'nord',
    label: 'Nord',
    bgPrimary: '#2e3440',
    bgSecondary: '#292e39',
    ribbon: '#242933',
    border: '#3f4756',
    text: '#e5e9f0',
    muted: '#9aa5b6',
    faint: '#6c7789',
    accent: '#88c0d0',
    accentSoft: 'rgba(136, 192, 208, 0.15)',
    glow: 'rgba(136, 192, 208, 0.24)',
    codeBg: '#242933',
  },
  {
    id: 'dracula',
    label: 'Dracula',
    bgPrimary: '#282a36',
    bgSecondary: '#21222c',
    ribbon: '#1c1d26',
    border: '#3a3d4e',
    text: '#f8f8f2',
    muted: '#a6adc8',
    faint: '#6272a4',
    accent: '#bd93f9',
    accentSoft: 'rgba(189, 147, 249, 0.16)',
    glow: 'rgba(189, 147, 249, 0.25)',
    codeBg: '#21222c',
  },
];

interface AppShowcaseFrameProps {
  theme?: ThemePalette;
  interactiveNoteSwitch?: boolean;
}

const NOTES = [
  {
    id: 'architecture',
    title: 'Rust Core Engine',
    folder: 'Architecture',
    tags: '#rust/core · #egui',
    backlinks: 7,
    body: [
      'Every Markdown file stays yours in plain UTF-8 text. Graphite indexes AST nodes, headings, and backlinks with ',
      'zero background browser runtimes.',
    ],
    links: ['vault_index', 'SQLite FTS5'],
    tasks: [
      { state: 'DONE', text: 'Wire pulldown-cmark AST parser in vault_core', done: true },
      { state: 'DOING', text: 'Benchmark incremental notify file watcher', done: false },
      { state: 'TODO', text: 'Ship signed Linux AppImage & macOS binary', done: false },
    ],
  },
  {
    id: 'outliner',
    title: 'Outliner Workflows',
    folder: 'Concepts',
    tags: '#knowledge · #outliner',
    backlinks: 4,
    body: [
      'Mix document-style Live Preview with nested bullet folding, block references, and instant keyboard cycling across ',
      'structured daily journals.',
    ],
    links: ['Daily Notes', 'Block Refs'],
    tasks: [
      { state: 'NOW', text: 'Draft Q1 architecture synthesis in vault', done: false },
      { state: 'DONE', text: 'Connect unlinked mentions from sidebar', done: true },
      { state: 'LATER', text: 'Explore custom Serif reading snippet', done: false },
    ],
  },
];

export function AppShowcaseFrame({
  theme = THEME_PALETTES[0],
  interactiveNoteSwitch = true,
}: AppShowcaseFrameProps) {
  const [activeNoteId, setActiveNoteId] = useState('architecture');
  const activeNote = NOTES.find((n) => n.id === activeNoteId) ?? NOTES[0];

  return (
    <div
      className="theme-morph w-full overflow-hidden rounded-xl border"
      style={{
        backgroundColor: theme.bgPrimary,
        borderColor: theme.border,
        color: theme.text,
      }}
    >
      {/* Window chrome */}
      <div
        className="theme-morph flex h-9 items-center justify-between border-b px-3.5"
        style={{ backgroundColor: theme.ribbon, borderColor: theme.border }}
      >
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: theme.border }} />
          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: theme.border }} />
          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: theme.border }} />
        </div>
        <div
          className="tabular-nums text-[length:var(--text-label)] leading-[var(--leading-label)]"
          style={{ color: theme.muted }}
        >
          {activeNote.folder}/{activeNote.title}.md
        </div>
        <div
          className="tabular-nums text-[length:var(--text-label)] leading-[var(--leading-label)]"
          style={{ color: theme.faint }}
        >
          Live Preview
        </div>
      </div>

      {/* App layout */}
      <div className="grid min-h-[380px] grid-cols-[40px_1fr] md:grid-cols-[42px_200px_1fr_210px]">
        {/* Left Ribbon */}
        <div
          className="theme-morph flex flex-col items-center justify-between border-r py-3"
          style={{ backgroundColor: theme.ribbon, borderColor: theme.border }}
        >
          <div className="flex flex-col items-center gap-3" style={{ color: theme.muted }}>
            <FolderOpen size={14} style={{ color: theme.accent }} />
            <Search size={14} />
            <GitFork size={14} />
            <LayoutGrid size={14} />
          </div>
          <Settings size={14} style={{ color: theme.faint }} />
        </div>

        {/* File Tree */}
        <div
          className="theme-morph hidden border-r p-3 md:block"
          style={{ backgroundColor: theme.bgSecondary, borderColor: theme.border }}
        >
          <div
            className="mb-2.5 px-1.5 text-[length:var(--text-label)] font-semibold leading-[var(--leading-label)]"
            style={{ color: theme.muted }}
          >
            Personal Vault
          </div>
          <div className="space-y-0.5 text-[length:var(--text-label)] leading-[var(--leading-label)]">
            {NOTES.map((n) => {
              const selected = n.id === activeNoteId;
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => interactiveNoteSwitch && setActiveNoteId(n.id)}
                  className="ui-interactive flex w-full origin-left items-center gap-2 rounded px-2 py-1.5 text-left hover:opacity-90"
                  style={{
                    backgroundColor: selected ? theme.accentSoft : 'transparent',
                    color: selected ? theme.text : theme.muted,
                  }}
                >
                  <FileText
                    size={12.5}
                    style={{ color: selected ? theme.accent : theme.faint }}
                  />
                  <span className="truncate">{n.title}</span>
                </button>
              );
            })}
            <div
              className="flex items-center gap-2 rounded px-2 py-1.5"
              style={{ color: theme.muted }}
            >
              <LayoutGrid size={12.5} style={{ color: theme.faint }} />
              <span className="truncate">Architecture.canvas</span>
            </div>
            <div
              className="flex items-center gap-2 rounded px-2 py-1.5"
              style={{ color: theme.muted }}
            >
              <FileText size={12.5} style={{ color: theme.faint }} />
              <span className="truncate">2026-12-24</span>
            </div>
          </div>

          <div
            className="mt-6 border-t pt-3 text-[length:var(--text-label)] leading-[var(--leading-label)]"
            style={{ borderColor: theme.border, color: theme.faint }}
          >
            <div className="mb-1.5 flex items-center gap-1.5" style={{ color: theme.muted }}>
              <Hash size={11} />
              <span>Tags</span>
            </div>
            <div className="tabular-nums space-y-1 pl-1 text-[length:var(--text-label)] leading-[var(--leading-label)]">
              <div className="flex justify-between">
                <span>#rust/core</span>
                <span>14</span>
              </div>
              <div className="flex justify-between">
                <span>#knowledge</span>
                <span>42</span>
              </div>
            </div>
          </div>
        </div>

        {/* Editor Canvas */}
        <div
          className="theme-morph p-6 text-left md:p-8"
          style={{ backgroundColor: theme.bgPrimary }}
        >
          <div
            className="theme-morph mb-4 rounded-md border px-3 py-2 text-[length:var(--text-label)] leading-[var(--leading-label)]"
            style={{ backgroundColor: theme.bgSecondary, borderColor: theme.border }}
          >
            <div className="flex items-center justify-between" style={{ color: theme.muted }}>
              <span>Properties · 2</span>
              <span className="tabular-nums text-[length:var(--text-label)]">{activeNote.tags}</span>
            </div>
          </div>

          <h3 className="mb-2.5 text-[length:var(--text-h3)] font-bold leading-[var(--leading-heading)] tracking-[var(--tracking-heading)]">
            {activeNote.title}
          </h3>
          <p className="mb-4 text-[length:var(--text-body)] leading-[var(--leading-body)]" style={{ color: theme.muted }}>
            {activeNote.body[0]}
            <span style={{ color: theme.accent }} className="underline underline-offset-4">
              [[{activeNote.links[0]}]]
            </span>
            {' · '}
            <span style={{ color: theme.accent }} className="underline underline-offset-4">
              [[{activeNote.links[1]}]]
            </span>{' '}
            — {activeNote.body[1]}
          </p>

          <div
            className="theme-morph mb-4 rounded-md border p-3.5 text-[length:var(--text-label)] leading-[var(--leading-label)]"
            style={{
              backgroundColor: theme.accentSoft,
              borderColor: theme.border,
            }}
          >
            <div className="mb-1 font-semibold" style={{ color: theme.text }}>
              Zero-latency Local Index
            </div>
            <div style={{ color: theme.muted }}>
              SQLite FTS5 mirrors every file write asynchronously via{' '}
              <code
                className="tabular-nums rounded px-1.5 py-0.5 text-[length:var(--text-label)]"
                style={{ backgroundColor: theme.codeBg, color: theme.accent }}
              >
                notify
              </code>
              .
            </div>
          </div>

          <div className="space-y-1.5 text-[length:var(--text-label)] leading-[var(--leading-label)]">
            {activeNote.tasks.map((t) => (
              <div key={t.text} className="flex items-center gap-2.5">
                <span
                  className="tabular-nums rounded border px-1.5 py-0.5 text-[length:var(--text-label)] font-semibold"
                  style={{
                    borderColor: theme.border,
                    backgroundColor: theme.bgSecondary,
                    color: theme.accent,
                  }}
                >
                  {t.state}
                </span>
                <span
                  style={{
                    color: t.done ? theme.faint : theme.text,
                    textDecoration: t.done ? 'line-through' : 'none',
                  }}
                >
                  {t.text}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Right Inspector & Mini Graph */}
        <div
          className="theme-morph hidden border-l p-3 md:flex md:flex-col md:justify-between"
          style={{ backgroundColor: theme.bgSecondary, borderColor: theme.border }}
        >
          <div>
            <div
              className="mb-2 flex items-center justify-between text-[length:var(--text-label)] font-semibold leading-[var(--leading-label)]"
              style={{ color: theme.muted }}
            >
              <span className="flex items-center gap-1">
                <Link2 size={11.5} />
                Backlinks
              </span>
              <span className="tabular-nums">{activeNote.backlinks}</span>
            </div>
            <div className="space-y-1.5">
              {['Welcome.md', 'Architecture.canvas'].map((ref) => (
                <div
                  key={ref}
                  className="theme-morph rounded border p-2 text-[length:var(--text-label)] leading-[var(--leading-label)]"
                  style={{
                    backgroundColor: theme.bgPrimary,
                    borderColor: theme.border,
                    color: theme.muted,
                  }}
                >
                  <div className="font-semibold" style={{ color: theme.text }}>
                    {ref}
                  </div>
                  <div className="mt-0.5 truncate">links to [[{activeNote.title}]]</div>
                </div>
              ))}
            </div>
          </div>

          <div
            className="theme-morph mt-4 rounded-md border p-2"
            style={{ backgroundColor: theme.bgPrimary, borderColor: theme.border }}
          >
            <div className="mb-1 text-[length:var(--text-label)] leading-[var(--leading-label)]" style={{ color: theme.faint }}>
              Local Graph
            </div>
            <svg viewBox="0 0 180 96" className="h-24 w-full">
              <g stroke={theme.border} strokeWidth="1.2">
                <line x1="90" y1="48" x2="36" y2="28" />
                <line x1="90" y1="48" x2="146" y2="26" />
                <line x1="90" y1="48" x2="46" y2="76" />
                <line x1="90" y1="48" x2="138" y2="74" />
                <line x1="36" y1="28" x2="46" y2="76" />
              </g>
              <circle cx="90" cy="48" r="8" fill={theme.accent} />
              <circle cx="36" cy="28" r="4.5" fill={theme.muted} />
              <circle cx="146" cy="26" r="4.5" fill={theme.muted} />
              <circle cx="46" cy="76" r="4" fill={theme.faint} />
              <circle cx="138" cy="74" r="4.5" fill={theme.accent} opacity="0.7" />
            </svg>
          </div>
        </div>
      </div>

      {/* Status Bar */}
      <div
        className="theme-morph flex h-6 items-center justify-between border-t px-3 tabular-nums text-[length:var(--text-label)] leading-[var(--leading-label)]"
        style={{
          backgroundColor: theme.ribbon,
          borderColor: theme.border,
          color: theme.faint,
        }}
      >
        <span>Personal Vault · Pure Rust (eframe/egui)</span>
        <span>
          {activeNote.backlinks} backlinks · 312 words · UTF-8
        </span>
      </div>
    </div>
  );
}
