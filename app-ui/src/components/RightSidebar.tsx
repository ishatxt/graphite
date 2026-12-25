import { ArrowUpRight, GitFork, Hash, Link2, ListTree } from "lucide-react";
import type {
  BacklinksPayload,
  GraphData,
  Heading,
  OutgoingLink,
  RightTab,
  TagCount,
} from "../types";
import { GraphView } from "./GraphView";

interface RightSidebarProps {
  width: number;
  activeTab: RightTab;
  activeNotePath: string | null;
  activeNoteTitle: string;
  backlinks: BacklinksPayload;
  outgoing: OutgoingLink[];
  tags: TagCount[];
  headings: Heading[];
  graphData: GraphData;
  onTabChange: (tab: RightTab) => void;
  onOpenNote: (path: string) => void;
  onOpenOrCreateLink: (target: string) => void;
  onLinkMention: (sourcePath: string, targetTitle: string) => void;
  onFilterTag: (tag: string) => void;
  onJumpHeading: (line: number) => void;
}

export function RightSidebar({
  width,
  activeTab,
  activeNotePath,
  activeNoteTitle,
  backlinks,
  outgoing,
  tags,
  headings,
  graphData,
  onTabChange,
  onOpenNote,
  onOpenOrCreateLink,
  onLinkMention,
  onFilterTag,
  onJumpHeading,
}: RightSidebarProps) {
  return (
    <aside className="sidebar sidebar-right" style={{ width }}>
      <div className="sidebar-tabs">
        <button
          className={`icon-btn ${activeTab === "backlinks" ? "active" : ""}`}
          title="Backlinks"
          onClick={() => onTabChange("backlinks")}
        >
          <Link2 size={15} strokeWidth={1.5} />
        </button>
        <button
          className={`icon-btn ${activeTab === "outgoing" ? "active" : ""}`}
          title="Outgoing links"
          onClick={() => onTabChange("outgoing")}
        >
          <ArrowUpRight size={15} strokeWidth={1.5} />
        </button>
        <button
          className={`icon-btn ${activeTab === "tags" ? "active" : ""}`}
          title="Tags"
          onClick={() => onTabChange("tags")}
        >
          <Hash size={15} strokeWidth={1.5} />
        </button>
        <button
          className={`icon-btn ${activeTab === "outline" ? "active" : ""}`}
          title="Outline"
          onClick={() => onTabChange("outline")}
        >
          <ListTree size={15} strokeWidth={1.5} />
        </button>
        <button
          className={`icon-btn ${activeTab === "graph" ? "active" : ""}`}
          title="Local graph"
          onClick={() => onTabChange("graph")}
        >
          <GitFork size={15} strokeWidth={1.5} />
        </button>
      </div>

      {activeTab === "backlinks" && (
        <div className="sidebar-scroll">
          <div className="sidebar-toolbar" style={{ paddingLeft: 2, paddingRight: 2 }}>
            <span className="sidebar-section-label">Linked mentions</span>
            <span className="count-badge">{backlinks.linked.length}</span>
          </div>
          {backlinks.linked.length === 0 ? (
            <div className="empty-hint">No linked mentions yet.</div>
          ) : (
            backlinks.linked.map((bl) => (
              <div key={`${bl.source_path}-${bl.is_embed}`} className="panel-card">
                <div className="panel-card-title" onClick={() => onOpenNote(bl.source_path)}>
                  {bl.source_title}
                </div>
                <div className="panel-card-ctx">{bl.context}</div>
              </div>
            ))
          )}

          <div className="sidebar-toolbar" style={{ paddingLeft: 2, paddingRight: 2, marginTop: 10 }}>
            <span className="sidebar-section-label">Unlinked mentions</span>
            <span className="count-badge">{backlinks.unlinked.length}</span>
          </div>
          {backlinks.unlinked.length === 0 ? (
            <div className="empty-hint">No unlinked mentions.</div>
          ) : (
            backlinks.unlinked.map((um) => (
              <div key={um.source_path} className="panel-card">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div className="panel-card-title" onClick={() => onOpenNote(um.source_path)}>
                    {um.source_title}
                  </div>
                  <button
                    className="copy-btn"
                    onClick={() => onLinkMention(um.source_path, activeNoteTitle)}
                  >
                    Link
                  </button>
                </div>
                <div className="panel-card-ctx">{um.snippet}</div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === "outgoing" && (
        <div className="sidebar-scroll">
          <div className="sidebar-toolbar" style={{ paddingLeft: 2, paddingRight: 2 }}>
            <span className="sidebar-section-label">Outgoing links</span>
            <span className="count-badge">{outgoing.length}</span>
          </div>
          {outgoing.length === 0 ? (
            <div className="empty-hint">No outgoing links in this note.</div>
          ) : (
            outgoing.map((link) => (
              <div
                key={`${link.target}-${link.is_embed}`}
                className="tag-row"
                onClick={() =>
                  link.resolved_path ? onOpenNote(link.resolved_path) : onOpenOrCreateLink(link.target)
                }
              >
                <span style={{ color: link.resolved_path ? "var(--accent)" : "var(--text-faint)" }}>
                  {link.is_embed ? "![[" : "[["}
                  {link.target}
                  {"]]"}
                </span>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === "tags" && (
        <div className="sidebar-scroll">
          <div className="sidebar-toolbar" style={{ paddingLeft: 2, paddingRight: 2 }}>
            <span className="sidebar-section-label">Tags</span>
            <span className="count-badge">{tags.length}</span>
          </div>
          {tags.length === 0 ? (
            <div className="empty-hint">No tags found in vault.</div>
          ) : (
            tags.map((t) => {
              const depth = t.tag.split("/").length - 1;
              return (
                <div
                  key={t.tag}
                  className="tag-row"
                  style={{ paddingLeft: 8 + depth * 12 }}
                  onClick={() => onFilterTag(t.tag)}
                >
                  <span>#{t.tag}</span>
                  <span className="count-badge">{t.count}</span>
                </div>
              );
            })
          )}
        </div>
      )}

      {activeTab === "outline" && (
        <div className="sidebar-scroll">
          <div className="sidebar-toolbar" style={{ paddingLeft: 2, paddingRight: 2 }}>
            <span className="sidebar-section-label">Outline</span>
            <span className="count-badge">{headings.length}</span>
          </div>
          {headings.length === 0 ? (
            <div className="empty-hint">No headings in this note.</div>
          ) : (
            headings.map((h, i) => (
              <div
                key={`${h.line}-${i}`}
                className="outline-row"
                style={{ paddingLeft: 8 + Math.max(0, h.level - 1) * 12 }}
                onClick={() => onJumpHeading(h.line)}
              >
                {h.text}
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === "graph" && (
        <GraphView
          data={graphData}
          activeNotePath={activeNotePath}
          localOnly
          onOpenNote={onOpenNote}
        />
      )}
    </aside>
  );
}
