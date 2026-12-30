import { Check, Minus, X } from 'lucide-react';

type CellValue =
  | { kind: 'text'; value: string; accent?: boolean }
  | { kind: 'yes'; label?: string }
  | { kind: 'partial'; label: string }
  | { kind: 'no'; label?: string };

interface ComparisonRow {
  feature: string;
  graphite: CellValue;
  obsidian: CellValue;
  notion: CellValue;
  logseq: CellValue;
  joplin: CellValue;
}

const ROWS: ComparisonRow[] = [
  {
    feature: 'Engine / Stack',
    graphite: { kind: 'text', value: 'Pure Rust + egui', accent: true },
    obsidian: { kind: 'text', value: 'Electron + Chromium' },
    notion: { kind: 'text', value: 'Electron + Cloud Web' },
    logseq: { kind: 'text', value: 'Electron + ClojureScript' },
    joplin: { kind: 'text', value: 'Electron + React' },
  },
  {
    feature: 'Cold Startup',
    graphite: { kind: 'text', value: '~65 ms', accent: true },
    obsidian: { kind: 'text', value: '~950 ms' },
    notion: { kind: 'text', value: '2–5 s' },
    logseq: { kind: 'text', value: '~1.4 s' },
    joplin: { kind: 'text', value: '~1.2 s' },
  },
  {
    feature: 'Idle RAM Usage',
    graphite: { kind: 'text', value: '~28 MB', accent: true },
    obsidian: { kind: 'text', value: '~320 MB' },
    notion: { kind: 'text', value: '450–900 MB' },
    logseq: { kind: 'text', value: '~380 MB' },
    joplin: { kind: 'text', value: '~290 MB' },
  },
  {
    feature: '100% Local Plain .md Files',
    graphite: { kind: 'yes' },
    obsidian: { kind: 'yes' },
    notion: { kind: 'no', label: 'Cloud DB' },
    logseq: { kind: 'yes' },
    joplin: { kind: 'partial', label: 'SQLite DB' },
  },
  {
    feature: 'Offline-First & Zero Telemetry',
    graphite: { kind: 'yes' },
    obsidian: { kind: 'yes' },
    notion: { kind: 'no', label: 'Cloud sync' },
    logseq: { kind: 'yes' },
    joplin: { kind: 'yes' },
  },
  {
    feature: 'Interactive GPU Graph View',
    graphite: { kind: 'yes', label: 'Native GPU' },
    obsidian: { kind: 'partial', label: 'WebGL' },
    notion: { kind: 'no' },
    logseq: { kind: 'partial', label: 'Canvas' },
    joplin: { kind: 'no' },
  },
  {
    feature: 'Open Source & Free',
    graphite: { kind: 'yes' },
    obsidian: { kind: 'no', label: 'Proprietary' },
    notion: { kind: 'no', label: 'Proprietary' },
    logseq: { kind: 'yes' },
    joplin: { kind: 'yes' },
  },
];

function renderCell(cell: CellValue, isGraphite = false) {
  if (cell.kind === 'text') {
    return (
      <span
        className={`tabular-nums text-[length:var(--text-label)] leading-[var(--leading-label)] ${
          cell.accent ? 'font-semibold text-[var(--g-text)]' : 'text-[var(--g-muted)]'
        }`}
      >
        {cell.value}
      </span>
    );
  }

  if (cell.kind === 'yes') {
    return (
      <span
        className={`inline-flex items-center gap-[var(--space-2)] text-[length:var(--text-label)] font-semibold leading-[var(--leading-label)] ${
          isGraphite ? 'text-[var(--g-text)]' : 'text-[var(--g-muted)]'
        }`}
      >
        <span
          className={`inline-flex h-5 w-5 items-center justify-center rounded-full border border-[var(--g-line)] ${
            isGraphite ? 'text-[var(--g-text)]' : 'text-[var(--g-muted)]'
          }`}
        >
          <Check size={12} strokeWidth={2.5} />
        </span>
        {cell.label && <span>{cell.label}</span>}
      </span>
    );
  }

  if (cell.kind === 'partial') {
    return (
      <span className="inline-flex items-center gap-[var(--space-2)] text-[length:var(--text-label)] leading-[var(--leading-label)] text-[var(--g-muted)]">
        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-[var(--g-line)] text-[var(--g-muted)]">
          <Minus size={12} strokeWidth={2.5} />
        </span>
        <span>{cell.label}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-[var(--space-2)] text-[length:var(--text-label)] leading-[var(--leading-label)] text-[var(--g-muted)]">
      <span className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-[var(--g-line)] text-[var(--g-muted)]">
        <X size={12} strokeWidth={2.5} />
      </span>
      {cell.label && <span>{cell.label}</span>}
    </span>
  );
}

export function CompetitorComparison() {
  return (
    <section
      id="compare"
      className="relative border-t border-[var(--g-line)] py-[var(--space-6)]"
    >
      <div className="site-grid">
        <div className="col-span-4 mb-[var(--space-5)] md:col-span-8">
          <p className="mb-[var(--space-3)] text-[length:var(--text-label)] font-semibold leading-[var(--leading-label)] tracking-[var(--tracking-label)] text-[var(--g-muted)] uppercase">
            Competitor Comparison
          </p>
          <h2 className="text-[length:var(--text-h2)] font-bold leading-[var(--leading-heading)] tracking-[var(--tracking-heading)] text-[var(--g-text)]">
            How Graphite stacks up.
          </h2>
          <p className="measure-65 mt-[var(--space-3)] text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--g-muted)]">
            Built from the ground up in Rust to deliver plain-text permanence without the
            memory overhead of browser-wrapped note apps.
          </p>
        </div>

        <div className="ui-card col-span-4 overflow-x-auto rounded-xl border border-[var(--g-line)] md:col-span-12">
          <table className="w-full min-w-[760px] border-collapse text-left">
            <thead>
              <tr className="border-b border-[var(--g-line)]">
                <th className="w-[240px] px-[var(--space-4)] py-[var(--space-3)] text-[length:var(--text-label)] font-semibold leading-[var(--leading-label)] tracking-[var(--tracking-label)] text-[var(--g-muted)] uppercase">
                  Capability
                </th>
                <th className="px-[var(--space-4)] py-[var(--space-3)]">
                  <div className="flex items-center gap-[var(--space-2)]">
                    <span className="text-[length:var(--text-body)] font-bold leading-[var(--leading-body)] text-[var(--g-text)]">Graphite</span>
                    <span className="tabular-nums rounded-full border border-[var(--g-accent)] px-[var(--space-2)] py-[var(--space-1)] text-[length:var(--text-label)] font-semibold leading-[var(--leading-label)] text-[var(--g-accent)]">
                      Native
                    </span>
                  </div>
                </th>
                <th className="px-[var(--space-4)] py-[var(--space-3)] text-[length:var(--text-label)] font-semibold leading-[var(--leading-label)] text-[var(--g-muted)]">
                  Obsidian
                </th>
                <th className="px-[var(--space-4)] py-[var(--space-3)] text-[length:var(--text-label)] font-semibold leading-[var(--leading-label)] text-[var(--g-muted)]">
                  Notion
                </th>
                <th className="px-[var(--space-4)] py-[var(--space-3)] text-[length:var(--text-label)] font-semibold leading-[var(--leading-label)] text-[var(--g-muted)]">
                  Logseq
                </th>
                <th className="px-[var(--space-4)] py-[var(--space-3)] text-[length:var(--text-label)] font-semibold leading-[var(--leading-label)] text-[var(--g-muted)]">
                  Joplin
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--g-line)]">
              {ROWS.map((row) => (
                <tr key={row.feature}>
                  <td className="px-[var(--space-4)] py-[var(--space-3)] text-[length:var(--text-label)] font-semibold leading-[var(--leading-label)] text-[var(--g-text)]">
                    {row.feature}
                  </td>
                  <td className="px-[var(--space-4)] py-[var(--space-3)]">
                    {renderCell(row.graphite, true)}
                  </td>
                  <td className="px-[var(--space-4)] py-[var(--space-3)]">{renderCell(row.obsidian)}</td>
                  <td className="px-[var(--space-4)] py-[var(--space-3)]">{renderCell(row.notion)}</td>
                  <td className="px-[var(--space-4)] py-[var(--space-3)]">{renderCell(row.logseq)}</td>
                  <td className="px-[var(--space-4)] py-[var(--space-3)]">{renderCell(row.joplin)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
