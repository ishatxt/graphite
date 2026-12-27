import { memo } from "react";
import type { EditorMode } from "../types";

interface StatusBarProps {
  backlinkCount: number;
  wordCount: number;
  charCount: number;
  mode: EditorMode;
  saving: boolean;
  notice?: string | null;
  onToggleMode: () => void;
}

export const StatusBar = memo(function StatusBar({
  backlinkCount,
  wordCount,
  charCount,
  mode,
  saving,
  notice,
  onToggleMode,
}: StatusBarProps) {
  return (
    <footer className="statusbar">
      <div className="statusbar-group">
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span className={`sync-dot ${saving ? "saving" : ""}`} />
          <span>{saving ? "Saving…" : "Synced"}</span>
        </span>
        {notice && (
          <span style={{ color: "var(--accent)", fontWeight: 500 }}>{notice}</span>
        )}
      </div>

      <div className="statusbar-group">
        <span>{backlinkCount} backlinks</span>
        <span>{wordCount} words</span>
        <span>{charCount} chars</span>
        <button
          onClick={onToggleMode}
          style={{
            border: "none",
            background: "transparent",
            color: "var(--accent)",
            cursor: "pointer",
            fontSize: 11.5,
            padding: 0,
          }}
          title="Toggle Live Preview / Reading View (Ctrl+E)"
        >
          {mode === "live" ? "Live Preview" : "Reading"}
        </button>
      </div>
    </footer>
  );
});
