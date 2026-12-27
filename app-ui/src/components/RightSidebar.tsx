import { lazy, memo, Suspense, useEffect, useState } from "react";
import { ArrowUpRight, GitFork, Hash, Link2, ListTree } from "lucide-react";
import type {
  BacklinkHit,
  BacklinksPayload,
  GraphData,
  Heading,
  OutgoingLink,
  RightTab,
  TagCount,
  UnlinkedMention,
} from "../types";

const BACKLINK_PAGE_SIZE = 80;

const LazyGraphView = lazy(() =>
  import("./GraphView").then((m) => ({ default: m.GraphView })),
);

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

const BacklinkRow = memo(function BacklinkRow({
  bl,
  onOpen,
}: {
  bl: BacklinkHit;
  onOpen: (path: string) => void;
}) {
  return (
    <div className="panel-card">
      <div className="panel-card-title" onClick={() => onOpen(bl.source_path)}>
        {bl.source_title}
      </div>
      <div className="panel-card-ctx">{bl.context}</div>
    </div>
  );
});

const UnlinkedMentionRow = memo(function UnlinkedMentionRow({
  um,
  targetTitle,
  onOpen,
  onLink,
}: {
  um: UnlinkedMention;
  targetTitle: string;
  onOpen: (path: string) => void;
  onLink: (sourcePath: string, targetTitle: string) => void;
}) {
  return (
    <div className="panel-card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div className="panel-card-title" onClick={() => onOpen(um.source_path)}>
          {um.source_title}
        </div>
        <button className="copy-btn" onClick={() => onLink(um.source_path, targetTitle)}>
          Link
        </button>
      </div>
      <div className="panel-card-ctx">{um.snippet}</div>
    </div>
  );
});

export const RightSidebar = memo(function RightSidebar({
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
  const [linkedLimit, setLinkedLimit] = useState(BACKLINK_PAGE_SIZE);
  const [unlinkedLimit, setUnlinkedLimit] = useState(BACKLINK_PAGE_SIZE);

  useEffect(() => {
    setLinkedLimit(BACKLINK_PAGE_SIZE);
    setUnlinkedLimit(BACKLINK_PAGE_SIZE);
  }, [activeNotePath]);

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
            <>
              {backlinks.linked.slice(0, linkedLimit).map((bl) => (
                <BacklinkRow key={`${bl.source_path}-${bl.is_embed}`} bl={bl} onOpen={onOpenNote} />
              ))}
              {backlinks.linked.length > linkedLimit && (
                <button
                  className="btn"
                  style={{ width: "100%", justifyContent: "center", marginTop: 4 }}
                  onClick={() => setLinkedLimit((n) => n + BACKLINK_PAGE_SIZE)}
                >
                  Load more ({backlinks.linked.length - linkedLimit} remaining)
                </button>
              )}
            </>
          )}

          <div className="sidebar-toolbar" style={{ paddingLeft: 2, paddingRight: 2, marginTop: 10 }}>
            <span className="sidebar-section-label">Unlinked mentions</span>
            <span className="count-badge">{backlinks.unlinked.length}</span>
          </div>
          {backlinks.unlinked.length === 0 ? (
            <div className="empty-hint">No unlinked mentions.</div>
          ) : (
            <>
              {backlinks.unlinked.slice(0, unlinkedLimit).map((um) => (
                <UnlinkedMentionRow
                  key={um.source_path}
                  um={um}
                  targetTitle={activeNoteTitle}
                  onOpen={onOpenNote}
                  onLink={onLinkMention}
                />
              ))}
              {backlinks.unlinked.length > unlinkedLimit && (
                <button
                  className="btn"
                  style={{ width: "100%", justifyContent: "center", marginTop: 4 }}
                  onClick={() => setUnlinkedLimit((n) => n + BACKLINK_PAGE_SIZE)}
                >
                  Load more ({backlinks.unlinked.length - unlinkedLimit} remaining)
                </button>
              )}
            </>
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
        <Suspense fallback={null}>
          <LazyGraphView
            data={graphData}
            activeNotePath={activeNotePath}
            localOnly
            onOpenNote={onOpenNote}
          />
        </Suspense>
      )}
    </aside>
  );
});
