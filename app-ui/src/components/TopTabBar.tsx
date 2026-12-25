import { Columns2, FileText, Network, PanelLeft, PanelRight, Plus, X } from "lucide-react";
import { GRAPH_TAB_ID } from "../types";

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
  const name = path.split("/").pop() ?? path;
  return name.replace(/\.md$/i, "");
}

export function TopTabBar({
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
        {tabs.map((tab) => {
          const isActive = tab === activeTab;
          const isGraph = tab === GRAPH_TAB_ID;
          return (
            <div
              key={tab}
              role="tab"
              aria-selected={isActive}
              className={`tab-item ${isActive ? "active" : ""}`}
              onClick={() => onSelectTab(tab)}
              onAuxClick={(e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  onCloseTab(tab);
                }
              }}
              title={isGraph ? "Global Graph" : tab}
            >
              {isGraph ? (
                <Network size={13} strokeWidth={1.6} />
              ) : (
                <FileText size={13} strokeWidth={1.6} />
              )}
              <span className="tab-title">{tabLabel(tab)}</span>
              <button
                className="tab-close"
                aria-label={`Close ${tabLabel(tab)}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onCloseTab(tab);
                }}
              >
                <X size={12} strokeWidth={1.8} />
              </button>
            </div>
          );
        })}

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
}
