import { memo } from "react";
import { Columns2, FileText, LayoutGrid, Network, PanelLeft, PanelRight, Plus, Table2, X } from "lucide-react";
import { canvasPathFromTab, GRAPH_TAB_ID, isCanvasTab, TABLE_TAB_ID } from "../types";

interface TopTabBarProps {
  tabs: string[];
  activeTab: string | null;
  leftOpen: boolean;
  rightOpen: boolean;
  splitOpen: boolean;
  onToggleLeft: () => void;
  onToggleRight: () => void;
  onToggleSplit: () => void;
  onSelectTab: (tab: string) => void;
  onCloseTab: (tab: string) => void;
  onNewTab: () => void;
}

function tabLabel(path: string): string {
  if (path === GRAPH_TAB_ID) return "Graph view";
  if (path === TABLE_TAB_ID) return "Table view";
  if (isCanvasTab(path)) {
    const rel = canvasPathFromTab(path);
    const name = rel.split("/").pop() ?? rel;
    return name.replace(/\.canvas$/i, "");
  }
  const name = path.split("/").pop() ?? path;
  return name.replace(/\.md$/i, "");
}

const TabItem = memo(function TabItem({
  tab,
  isActive,
  onSelect,
  onClose,
}: {
  tab: string;
  isActive: boolean;
  onSelect: (tab: string) => void;
  onClose: (tab: string) => void;
}) {
  const isGraph = tab === GRAPH_TAB_ID;
  const isTable = tab === TABLE_TAB_ID;
  const isCanvas = isCanvasTab(tab);
  const label = tabLabel(tab);
  return (
    <div
      role="tab"
      aria-selected={isActive}
      className={`tab-item ${isActive ? "active" : ""}`}
      onClick={() => onSelect(tab)}
      onAuxClick={(e) => {
        if (e.button === 1) {
          e.preventDefault();
          onClose(tab);
        }
      }}
      title={isGraph ? "Global Graph" : isTable ? "Vault Table" : isCanvas ? canvasPathFromTab(tab) : tab}
    >
      {isGraph ? (
        <Network size={13} strokeWidth={1.6} />
      ) : isTable ? (
        <Table2 size={13} strokeWidth={1.6} />
      ) : isCanvas ? (
        <LayoutGrid size={13} strokeWidth={1.6} />
      ) : (
        <FileText size={13} strokeWidth={1.6} />
      )}
      <span className="tab-title">{label}</span>
      <button
        className="tab-close"
        aria-label={`Close ${label}`}
        onClick={(e) => {
          e.stopPropagation();
          onClose(tab);
        }}
      >
        <X size={12} strokeWidth={1.8} />
      </button>
    </div>
  );
});

export const TopTabBar = memo(function TopTabBar({
  tabs,
  activeTab,
  leftOpen,
  rightOpen,
  splitOpen,
  onToggleLeft,
  onToggleRight,
  onToggleSplit,
  onSelectTab,
  onCloseTab,
  onNewTab,
}: TopTabBarProps) {
  return (
    <header className="topbar">
      <div className="topbar-group">
        <button
          className={`icon-btn ${leftOpen ? "active" : ""}`}
          title="Toggle left sidebar (Ctrl+B)"
          onClick={onToggleLeft}
        >
          <PanelLeft size={16} strokeWidth={1.6} />
        </button>
      </div>

      <div className="tabs-strip" role="tablist">
        {tabs.map((tab) => (
          <TabItem
            key={tab}
            tab={tab}
            isActive={tab === activeTab}
            onSelect={onSelectTab}
            onClose={onCloseTab}
          />
        ))}

        <button
          className="icon-btn"
          title="New note tab (Ctrl+T)"
          onClick={onNewTab}
          style={{ marginLeft: 2, marginBottom: 2 }}
        >
          <Plus size={15} strokeWidth={1.7} />
        </button>
      </div>

      <div className="topbar-group">
        <button
          className={`icon-btn ${splitOpen ? "active" : ""}`}
          title="Toggle split pane (Ctrl+\\)"
          onClick={onToggleSplit}
        >
          <Columns2 size={16} strokeWidth={1.6} />
        </button>
        <button
          className={`icon-btn ${rightOpen ? "active" : ""}`}
          title="Toggle right sidebar"
          onClick={onToggleRight}
        >
          <PanelRight size={16} strokeWidth={1.6} />
        </button>
      </div>
    </header>
  );
});
