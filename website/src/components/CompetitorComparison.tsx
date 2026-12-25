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
        className={`font-mono-tabular text-[12.5px] ${
          cell.accent ? 'font-semibold text-[#a882ff]' : 'text-[#999999]'
        }`}
      >
        {cell.value}
      </span>
    );
  }

  if (cell.kind === 'yes') {
    return (
      <span
        className={`inline-flex items-center gap-1.5 text-[12.5px] font-medium ${
          isGraphite ? 'text-[#dadada]' : 'text-[#999999]'
        }`}
      >
        <span
          className={`inline-flex h-5 w-5 items-center justify-center rounded-full ${
            isGraphite
              ? 'bg-[#7c3aed]/25 text-[#a882ff] ring-1 ring-[#7c3aed]/60'
              : 'bg-[#26262a] text-[#44cf6e]'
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
      <span className="inline-flex items-center gap-1.5 text-[12.5px] text-[#999999]">
        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#26262a] text-[#e9973f]">
          <Minus size={12} strokeWidth={2.5} />
        </span>
        <span>{cell.label}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-[12.5px] text-[#666666]">
      <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#222226] text-[#fb464c]/85">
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
      className="relative border-t border-[#232327] bg-[#141416] py-24 md:py-32"
    >
      <div className="mx-auto max-w-[1200px] px-6">
        <div className="mb-12 max-w-2xl">
          <p className="font-mono-tabular mb-3 text-[12px] font-medium tracking-wider text-[#a882ff] uppercase">
            Competitor Comparison
          </p>
          <h2 className="text-[32px] font-bold tracking-tight text-[#dadada] md:text-[42px] md:leading-[1.12]">
            How Graphite stacks up.
          </h2>
          <p className="mt-3 text-[15px] leading-relaxed text-[#999999]">
            Built from the ground up in Rust to deliver plain-text permanence without the
            memory overhead of browser-wrapped note apps.
          </p>
        </div>

        <div className="overflow-x-auto rounded-xl border border-[#333333] bg-[#1a1a1d]">
          <table className="w-full min-w-[760px] border-collapse text-left">
            <thead>
              <tr className="border-b border-[#2e2e34] bg-[#212124]">
                <th className="w-[240px] px-5 py-4 text-[12px] font-semibold tracking-wider text-[#999999] uppercase">
                  Capability
                </th>
                <th className="border-x border-[#7c3aed]/60 bg-[#7c3aed]/14 px-5 py-4 shadow-[inset_0_2px_0_#a882ff]">
                  <div className="flex items-center gap-2">
                    <span className="text-[14px] font-bold text-[#f4f4f6]">Graphite</span>
                    <span className="font-mono-tabular rounded-full bg-[#7c3aed]/30 px-2 py-0.5 text-[10px] font-semibold text-[#a882ff]">
                      Native
                    </span>
                  </div>
                </th>
                <th className="px-5 py-4 text-[13.5px] font-semibold text-[#b3b3b3]">
                  Obsidian
                </th>
                <th className="px-5 py-4 text-[13.5px] font-semibold text-[#b3b3b3]">
                  Notion
                </th>
                <th className="px-5 py-4 text-[13.5px] font-semibold text-[#b3b3b3]">
                  Logseq
                </th>
                <th className="px-5 py-4 text-[13.5px] font-semibold text-[#b3b3b3]">
                  Joplin
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#26262b]">
              {ROWS.map((row) => (
                <tr key={row.feature} className="transition-colors hover:bg-[#1f1f24]">
                  <td className="px-5 py-4 text-[13.5px] font-medium text-[#dadada]">
                    {row.feature}
                  </td>
                  <td className="border-x border-[#7c3aed]/45 bg-[#7c3aed]/8 px-5 py-4">
                    {renderCell(row.graphite, true)}
                  </td>
                  <td className="px-5 py-4">{renderCell(row.obsidian)}</td>
                  <td className="px-5 py-4">{renderCell(row.notion)}</td>
                  <td className="px-5 py-4">{renderCell(row.logseq)}</td>
                  <td className="px-5 py-4">{renderCell(row.joplin)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
