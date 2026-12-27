import {
  CalendarDays,
  FileCode2,
  GitFork,
  LayoutGrid,
  Search,
  Settings,
  Table2,
  Terminal,
} from "lucide-react";

interface RibbonProps {
  graphActive: boolean;
  tableActive: boolean;
  canvasActive: boolean;
  canvasEnabled: boolean;
  tableEnabled: boolean;
  templatesEnabled: boolean;
  onQuickSwitcher: () => void;
  onOpenGraph: () => void;
  onOpenCanvas: () => void;
  onOpenTable: () => void;
  onInsertTemplate: () => void;
  onOpenDaily: () => void;
  onCommandPalette: () => void;
  onSwitchVault: () => void;
  onOpenSettings: () => void;
}

export function GraphiteLogo({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect
        x="1"
        y="1"
        width="30"
        height="30"
        rx="7"
        fill="var(--bg-editor)"
        stroke="var(--border-strong)"
        strokeWidth="1.2"
      />
      <path
        d="M16 6L24.5 11V21L16 26L7.5 21V11L16 6Z"
        stroke="var(--accent)"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M16 6V16M16 16L24.5 11M16 16L7.5 11M16 16V26"
        stroke="var(--accent-strong)"
        strokeWidth="1.25"
        strokeOpacity="0.85"
      />
      <circle cx="16" cy="16" r="2.2" fill="var(--accent)" />
    </svg>
  );
}

export function Ribbon({
  graphActive,
  tableActive,
  canvasActive,
  canvasEnabled,
  tableEnabled,
  templatesEnabled,
  onQuickSwitcher,
  onOpenGraph,
  onOpenCanvas,
  onOpenTable,
  onInsertTemplate,
  onOpenDaily,
  onCommandPalette,
  onSwitchVault,
  onOpenSettings,
}: RibbonProps) {
  return (
    <nav className="ribbon" aria-label="Workspace actions">
      <div className="ribbon-stack">
        <button className="ribbon-btn" title="Quick switcher (Ctrl+O)" onClick={onQuickSwitcher}>
          <Search size={18} strokeWidth={1.5} />
        </button>
        <button
          className={`ribbon-btn ${graphActive ? "active" : ""}`}
          title="Graph view (Ctrl+G)"
          onClick={onOpenGraph}
        >
          <GitFork size={18} strokeWidth={1.5} />
        </button>
        {canvasEnabled && (
          <button
            className={`ribbon-btn ${canvasActive ? "active" : ""}`}
            title="New or open Canvas board"
            onClick={onOpenCanvas}
          >
            <LayoutGrid size={18} strokeWidth={1.5} />
          </button>
        )}
        {tableEnabled && (
          <button
            className={`ribbon-btn ${tableActive ? "active" : ""}`}
            title="Vault Table view"
            onClick={onOpenTable}
          >
            <Table2 size={18} strokeWidth={1.5} />
          </button>
        )}
        <button className="ribbon-btn" title="Open today's daily note" onClick={onOpenDaily}>
          <CalendarDays size={18} strokeWidth={1.5} />
        </button>
        {templatesEnabled && (
          <button
            className="ribbon-btn"
            title="Insert template (Ctrl+P)"
            onClick={onInsertTemplate}
          >
            <FileCode2 size={18} strokeWidth={1.5} />
          </button>
        )}
        <button className="ribbon-btn" title="Command palette (Ctrl+P)" onClick={onCommandPalette}>
          <Terminal size={18} strokeWidth={1.5} />
        </button>
      </div>

      <div className="ribbon-stack">
        <button className="ribbon-btn" title="Switch vault folder" onClick={onSwitchVault}>
          <GraphiteLogo size={20} />
        </button>
        <button className="ribbon-btn" title="Settings (Ctrl+,)" onClick={onOpenSettings}>
          <Settings size={18} strokeWidth={1.5} />
        </button>
      </div>
    </nav>
  );
}
