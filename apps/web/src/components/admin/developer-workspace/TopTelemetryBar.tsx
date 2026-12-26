import { BookOpen, GitBranch, KanbanSquare, Network, PanelRight, Search, Terminal, TreePine } from "lucide-react";
import type { RefObject } from "react";

export const views = [
  { id: "tree", label: "Pohon Fitur & Matriks", Icon: TreePine },
  { id: "graph", label: "Peta Koneksi Pipa", Icon: Network },
  { id: "kanban", label: "Kanban 2 Tim & AI", Icon: KanbanSquare },
  { id: "docs", label: "Pustaka Dokumen", Icon: BookOpen },
] as const;
export type ViewId = typeof views[number]["id"];
export const guides: Record<ViewId, string> = {
  tree: "Buka cabang dari area bisnis (L0) sampai pekerjaan yang bisa dicek satu per satu (L4). Lima titik menunjukkan bukti tampilan, server, keamanan data, versi tayang, dan tes.",
  graph: "Pilih rantai untuk melihat sambungannya. Hijau berarti tercatat siap, kuning baru sebagian, merah belum tersambung, dan abu-abu belum dicek.",
  kanban: "Baca dari kiri ke kanan. TARGET MVP berisi pekerjaan awal. Kolom IN PROGRESS mencakup pekerjaan yang baru direncanakan dan yang sedang dikerjakan.",
  docs: "Cari berdasarkan judul, lokasi, kategori, atau isi dokumen. Pilih berkas di kiri untuk membaca isi dan melihat bukti terkait.",
};

interface Props {
  overall: { score: number; rawWeightedScore: number; capReason?: string | null; criticalBlockers: number };
  updatedAt: string;
  branch?: string | null;
  sha?: string | null;
  report?: { generatedAt: string; summary: string } | null;
  environment?: string;
  view: ViewId;
  onView: (view: ViewId) => void;
  query: string;
  onQuery: (query: string) => void;
  searchRef: RefObject<HTMLInputElement | null>;
  docsCount: number;
  connection: string;
  collapsed: boolean;
  onToggle: () => void;
  onBlockers: () => void;
}

export default function TopTelemetryBar(props: Props) {
  const { overall, branch, sha, updatedAt } = props;
  const gitLabel = branch || sha
    ? `${branch ?? "Branch belum tersedia"} ${sha?.slice(0, 7) ?? ""}`.trim()
    : props.report
      ? `snapshot · ${props.report.generatedAt}`
      : "Git deploy belum tersedia";
  const provenanceTitle = branch || sha
    ? "Provenance deployment tersedia"
    : props.report
      ? `Snapshot laporan ${props.report.generatedAt.slice(0, 10)}: ${props.report.summary}`
      : "Branch dan SHA deployment belum tersedia";
  return <>
    <header className="dev-os-top">
      <div className="dev-os-brand"><Terminal size={19} /><h1>froyek <span>// dev-os</span></h1></div>
      <span className="dev-os-pill dev-os-mono" title={provenanceTitle}><GitBranch size={13} />
        {gitLabel}
      </span>
      <div className="dev-os-toolbar dev-os-telemetry">
        <span className="dev-os-pill" data-tone={overall.capReason ? "amber" : undefined} title={overall.capReason ?? undefined}>
          Skor Ekosistem Jujur <strong>{overall.score}/100</strong>
          <span className="dev-os-mono">(Raw {overall.rawWeightedScore} · {overall.capReason ? "Cap Aktif" : "Tanpa Cap"})</span>
        </span>
        <button type="button" data-tone="rose" onClick={props.onBlockers}>{overall.criticalBlockers} Blocker Kritis</button>
        <label className="dev-os-search"><Search size={15} />
          <input ref={props.searchRef} aria-label="Pencarian global" placeholder="Cari fitur, pipa, kartu, dokumen…" value={props.query} onChange={event => props.onQuery(event.target.value)} />
          <kbd>Ctrl/⌘ K</kbd>
        </label>
      </div>
    </header>
    <nav className="dev-os-nav" aria-label="Tampilan Dev OS">
      {views.map(({ id, label, Icon }) => <button type="button" aria-current={props.view === id ? "page" : undefined}
        key={id} onClick={() => props.onView(id)}><Icon size={15} />{label}{id === "docs" && <span className="dev-os-mono">{props.docsCount}</span>}</button>)}
      <time dateTime={updatedAt}>Sinkron ledger {updatedAt.slice(0, 10)}</time>
    </nav>
    <div className="dev-os-index">
      <span className="dev-os-mono">{props.connection}</span>
      <span className="dev-os-mono">{props.environment ? "Deploy API · " + props.environment : "Bukti deploy API belum tersedia"}</span>
      <button type="button" onClick={props.onToggle} aria-expanded={!props.collapsed} aria-controls="dev-os-inspector">
        <PanelRight size={15} /> {props.collapsed ? "Buka inspector" : "Tutup inspector"}
      </button>
    </div>
  </>;
}
