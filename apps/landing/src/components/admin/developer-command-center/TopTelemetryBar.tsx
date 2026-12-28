import { Activity, Bell, BookOpen, ClipboardCopy, GitBranch, KanbanSquare, Network, PanelRight, Search, Terminal, TreePine, X, Zap } from "lucide-react";
import React, { useId, useRef, type ReactNode, type RefObject } from "react";
import type { MasterPromptScope } from "../../../../../../packages/dev-os/src/fixPrompt";

export const views = [
  { id: "tree", label: "Fitur", Icon: TreePine },
  { id: "graph", label: "Pipeline", Icon: Network },
  { id: "kanban", label: "Kanban", Icon: KanbanSquare },
  { id: "docs", label: "Docs", Icon: BookOpen },
] as const;
export type ViewId = typeof views[number]["id"];
export const guides: Record<ViewId, string> = {
  tree: "Pohon fitur dan lima bukti layer.", graph: "Pipeline produk dan status sambungannya.",
  kanban: "Pekerjaan MVP per kolom Kanban.", docs: "Dokumen kontekstual dan bukti file.",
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
  query?: string;
  onQuery: (query: string) => void;
  searchRef: RefObject<HTMLInputElement | null>;
  docsCount: number;
  connection: string;
  collapsed: boolean;
  onToggle: () => void;
  onBlockers: () => void;
  alerts?: { open: boolean; count: number; onToggle: () => void; content: ReactNode };
  kpiSummary?: string;
  kpis?: readonly { label: string; value: string; tone?: string; onClick: () => void }[];
  prompt?: {
    text: string;
    scope: MasterPromptScope;
    moduleCode: string;
    modules: readonly { code: string; name: string }[];
    onScope: (scope: MasterPromptScope) => void;
    onModule: (code: string) => void;
    onCopy: () => void;
  };
}

export default function TopTelemetryBar(props: Props) {
  const { overall, branch, sha, updatedAt } = props;
  const promptDialog = useRef<HTMLDialogElement>(null);
  const promptTitle = useId();
  const { alerts, prompt } = props;
  const gitLabel = branch || sha
    ? `${branch ?? "Branch belum tersedia"} ${sha?.slice(0, 7) ?? ""}`.trim()
    : props.report
      ? `snapshot · ${props.report.generatedAt}`
      : "Metadata Git belum tersedia";
  const provenanceTitle = branch || sha
    ? "Metadata Git tersedia"
    : props.report
      ? `Snapshot laporan ${props.report.generatedAt.slice(0, 10)}: ${props.report.summary}`
      : "Branch dan SHA Git belum tersedia";
  return <header className="dev-os-top">
    <div className="dev-os-top-row">
      <div className="dev-os-brand"><Terminal size={19} /><h1>froyek <span>// dev-os</span></h1></div>
      <nav className="dev-os-nav" aria-label="Tampilan Dev OS">
        {views.map(({ id, label, Icon }) => <button type="button" aria-label={label} title={label} aria-current={props.view === id ? "page" : undefined}
          key={id} onClick={() => props.onView(id)}><Icon size={15} aria-hidden="true" /><span className="dev-os-nav-label">{label}</span>{id === "docs" && <span className="dev-os-mono">{props.docsCount}</span>}</button>)}
      </nav>
      <label className="dev-os-search"><Search size={15} aria-hidden="true" />
        <input ref={props.searchRef} aria-label="Pencarian global" placeholder="Cari fitur, pipa, kartu, dokumen…" value={props.query ?? ""} onChange={event => props.onQuery(event.target.value)} />
        <kbd>Ctrl/⌘ K</kbd>
      </label>
      <div className="dev-os-toolbar dev-os-telemetry">
        <span className="dev-os-provenance" title={`${provenanceTitle} · ${props.connection} · ${props.environment ?? "Bukti deploy API belum tersedia"} · ${updatedAt.slice(0, 10)}`}><GitBranch size={13} />{gitLabel}</span>
        <span className="dev-os-status" title={`${props.connection} · ${props.environment ? `Deploy API · ${props.environment}` : "Bukti deploy API belum tersedia"}`}><Activity size={14} />{props.connection}</span>
        {alerts ? <div className="dev-os-notifications">
          <button type="button" aria-label={`Peringatan prioritas: ${overall.criticalBlockers} blocker kritis`}
            aria-expanded={alerts.open} aria-controls="dev-os-alert-list" data-tone={overall.criticalBlockers ? "rose" : undefined}
            onClick={alerts.onToggle}><Bell size={15} aria-hidden="true" /><span>{overall.criticalBlockers}</span></button>
          {alerts.content}
        </div> : <button type="button" data-tone="rose" onClick={props.onBlockers}>{overall.criticalBlockers} Blocker Kritis</button>}
        {prompt && <button type="button" aria-label="Master prompt" title="Buka master prompt" onClick={() => promptDialog.current?.showModal()}><Zap size={15} aria-hidden="true" /></button>}
        <button type="button" onClick={props.onToggle} aria-expanded={!props.collapsed} aria-controls="dev-os-inspector"
          aria-label={props.collapsed ? "Buka inspector" : "Tutup inspector"} title={props.collapsed ? "Buka inspector" : "Tutup inspector"}><PanelRight size={15} aria-hidden="true" /></button>
      </div>
    </div>
    <div className="dev-os-kpi-row" aria-label="Filter readiness">
      {(props.kpis ?? [
        { label: "Skor", value: `${overall.score}/100`, tone: overall.capReason ? "amber" : "emerald", onClick: props.onBlockers },
        { label: "Skor raw", value: `${overall.rawWeightedScore}/100`, onClick: props.onBlockers },
        { label: "Blocker kritis", value: String(overall.criticalBlockers), tone: overall.criticalBlockers ? "rose" : "emerald", onClick: props.onBlockers },
        { label: "Koneksi", value: props.kpiSummary ?? "Pipeline", onClick: () => props.onView("graph") },
        { label: "Dokumen", value: String(props.docsCount), onClick: () => props.onView("docs") },
      ]).map((kpi, index) => <button type="button" className="dev-os-kpi-button" data-tone={kpi.tone} key={`${kpi.label}-${index}`} onClick={kpi.onClick}>
        <span>{kpi.label}</span><strong>{kpi.value}</strong>
      </button>)}
    </div>
    {prompt && <dialog ref={promptDialog} className="dev-os-dialog dev-os-master-prompt" aria-labelledby={promptTitle}>
      <header className="dev-os-toolbar"><h2 id={promptTitle}>Master prompt developer</h2>
        <button type="button" aria-label="Tutup master prompt" onClick={() => promptDialog.current?.close()}><X size={15} aria-hidden="true" /></button>
      </header>
      <div className="dev-os-toolbar dev-os-prompt-filters">
        <label>Cakupan <select value={prompt.scope} onChange={event => prompt.onScope(event.target.value as MasterPromptScope)}>
          <option value="all">Semua modul dan pipeline</option>
          <option value="broken_pipeline">Pipeline belum tersambung</option>
          <option value="critical_blockers">Blocker kritis</option>
          <option value="module">Satu modul</option>
        </select></label>
        {prompt.scope === "module" && <label>Modul <select value={prompt.moduleCode} onChange={event => prompt.onModule(event.target.value)}>
          {prompt.modules.map(module => <option key={module.code} value={module.code}>{module.code} · {module.name}</option>)}
        </select></label>}
      </div>
      <pre>{prompt.text}</pre>
      <button type="button" className="dev-os-primary" onClick={prompt.onCopy}>Salin master prompt</button>
    </dialog>}
  </header>;
}
