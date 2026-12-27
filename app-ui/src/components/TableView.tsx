import { memo, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Search, Table2 } from "lucide-react";
import { api } from "../lib/ipc";
import type { TableNoteRow, TagCount } from "../types";

type SortKey = "title" | "status" | "word_count" | "mtime";

interface TableViewProps {
  tags: TagCount[];
  onOpenNote: (path: string) => void;
}

function formatDate(unixSecs: number): string {
  if (!unixSecs) return "—";
  const d = new Date(unixSecs * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export const TableView = memo(function TableView({ tags, onOpenNote }: TableViewProps) {
  const [rows, setRows] = useState<TableNoteRow[]>([]);
  const [search, setSearch] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("mtime");
  const [sortAsc, setSortAsc] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const t = window.setTimeout(() => {
      api
        .queryNotesTable(tagFilter || undefined, statusFilter || undefined, search || undefined)
        .then((res) => {
          if (!cancelled) setRows(res);
        })
        .catch(() => {});
    }, 60);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [search, statusFilter, tagFilter]);

  const statuses = useMemo(() => {
    const s = new Set<string>(["note", "draft", "planning", "done"]);
    for (const r of rows) {
      if (r.status) s.add(r.status);
    }
    return Array.from(s).sort();
  }, [rows]);

  const sortedRows = useMemo(() => {
    const copy = [...rows];
    copy.sort((a, b) => {
      let cmp = 0;
      if (sortKey === "title") cmp = a.title.localeCompare(b.title);
      else if (sortKey === "status") cmp = a.status.localeCompare(b.status);
      else if (sortKey === "word_count") cmp = a.word_count - b.word_count;
      else cmp = a.mtime - b.mtime;
      return sortAsc ? cmp : -cmp;
    });
    return copy;
  }, [rows, sortAsc, sortKey]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc((v) => !v);
    else {
      setSortKey(key);
      setSortAsc(key === "title" || key === "status");
    }
  };

  const sortIcon = (key: SortKey) => {
    if (sortKey !== key) return null;
    return sortAsc ? <ArrowUp size={12} /> : <ArrowDown size={12} />;
  };

  return (
    <section className="table-view">
      <div className="table-view-header">
        <div className="table-view-title">
          <Table2 size={16} color="var(--accent)" />
          <span>Vault Table</span>
          <span className="count-badge">{sortedRows.length}</span>
        </div>

        <div className="table-view-filters">
          <div className="search-input-wrap" style={{ width: 220, height: 28 }}>
            <Search size={13} color="var(--text-faint)" />
            <input
              className="search-input"
              placeholder="Filter notes…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            className="table-select"
            value={tagFilter}
            onChange={(e) => setTagFilter(e.target.value)}
          >
            <option value="">All tags</option>
            {tags.map((t) => (
              <option key={t.tag} value={t.tag}>
                #{t.tag} ({t.count})
              </option>
            ))}
          </select>

          <select
            className="table-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All statuses</option>
            {statuses.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="table-view-scroll">
        <table className="db-table">
          <thead>
            <tr>
              <th onClick={() => toggleSort("title")}>
                <span className="th-inner">Title {sortIcon("title")}</span>
              </th>
              <th onClick={() => toggleSort("status")} style={{ width: 120 }}>
                <span className="th-inner">Status {sortIcon("status")}</span>
              </th>
              <th style={{ width: 240 }}>Tags</th>
              <th onClick={() => toggleSort("word_count")} style={{ width: 96 }}>
                <span className="th-inner">Words {sortIcon("word_count")}</span>
              </th>
              <th onClick={() => toggleSort("mtime")} style={{ width: 120 }}>
                <span className="th-inner">Modified {sortIcon("mtime")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {sortedRows.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ textAlign: "center", color: "var(--text-faint)", padding: 28 }}>
                  No notes match the current filters.
                </td>
              </tr>
            ) : (
              sortedRows.map((row) => (
                <tr key={row.path} className="db-table-row" onClick={() => onOpenNote(row.path)}>
                  <td>
                    <div className="db-note-title">{row.title}</div>
                    <div className="db-note-path">{row.path}</div>
                  </td>
                  <td>
                    <span className="status-chip">{row.status}</span>
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                      {row.tags.slice(0, 4).map((t) => (
                        <span key={t} className="tag-pill">
                          #{t}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td style={{ color: "var(--text-muted)", fontVariantNumeric: "tabular-nums" }}>
                    {row.word_count}
                  </td>
                  <td style={{ color: "var(--text-muted)", fontVariantNumeric: "tabular-nums" }}>
                    {formatDate(row.mtime)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
});
