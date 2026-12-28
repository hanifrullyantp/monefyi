import { Activity, Bell, BookOpen, GitBranch, KanbanSquare, LayoutDashboard, Network, PanelRight, Search, TreePine, X, Zap } from "lucide-react";
import React, { useId, useRef, type ReactNode, type RefObject } from "react";
import type { MasterPromptScope } from "../../../../../../packages/dev-os/src/fixPrompt";
import SidebarButton from "./SidebarButton";

export const views = [
  { id: "summary", label: "Ringkasan", Icon: LayoutDashboard },
  { id: "tree", label: "Fitur", Icon: TreePine },
  { id: "graph", label: "Alur", Icon: Network },
  { id: "kanban", label: "Tugas", Icon: KanbanSquare },
  { id: "docs", label: "Dokumen", Icon: BookOpen },
] as const;
export type ViewId = typeof views[number]["id"];
interface Props {
  criticalBlockers: number;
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
  connection: string;
  collapsed: boolean;
  onToggle: () => void;
  alerts?: { open: boolean; onToggle: () => void; content: ReactNode };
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
  const { criticalBlockers, branch, sha, updatedAt } = props;
  const promptDialog = useRef<HTMLDialogElement>(null);
  const promptTitle = useId();
  const { alerts, prompt } = props;
  const gitLabel = branch || sha
    ? `${branch ?? "Cabang belum tersedia"} ${sha?.slice(0, 7) ?? ""}`.trim()
    : props.report
      ? `Cuplikan · ${props.report.generatedAt}`
      : "Metadata Git belum tersedia";
  const provenanceTitle = branch || sha
    ? "Metadata Git tersedia"
    : props.report
      ? `Cuplikan laporan ${props.report.generatedAt.slice(0, 10)}: ${props.report.summary}`
      : "Cabang dan SHA Git belum tersedia";
  return <header className="dev-os-top">
    <div className="dev-os-top-row">
      <div className="dev-os-brand"><SidebarButton /><h1>Kesiapan Froyek</h1></div>
      <label className="dev-os-search"><Search size={15} aria-hidden="true" />
        <input ref={props.searchRef} aria-label="Pencarian global" placeholder="Cari di tab aktif…" value={props.query ?? ""} onChange={event => props.onQuery(event.target.value)} />
        <kbd>Ctrl/⌘ K</kbd>
      </label>
      <div className="dev-os-toolbar dev-os-telemetry">
        <span className="dev-os-provenance" title={`${provenanceTitle} · ${props.connection} · ${props.environment ?? "Bukti penerapan API belum tersedia"} · ${updatedAt.slice(0, 10)}`}><GitBranch size={13} />{gitLabel}</span>
        <span className="dev-os-status" title={`Status data: ${props.connection}`}><Activity size={14} aria-hidden="true" />{props.connection}</span>
        {alerts && <div className="dev-os-notifications">
          <button type="button" aria-label={`Peringatan prioritas: ${criticalBlockers} penghambat kritis`}
            aria-expanded={alerts.open} aria-controls="dev-os-alert-list" data-tone={criticalBlockers ? "rose" : undefined}
            onClick={alerts.onToggle}><Bell size={15} aria-hidden="true" /><span>{criticalBlockers}</span></button>
          {alerts.content}
        </div>}
        {prompt && <button type="button" aria-label="Buka instruksi utama" title="Buka instruksi utama" onClick={() => promptDialog.current?.showModal()}><Zap size={15} aria-hidden="true" /></button>}
        <button type="button" onClick={props.onToggle} aria-expanded={!props.collapsed} aria-controls="dev-os-inspector"
          aria-label={props.collapsed ? "Buka panel detail" : "Tutup panel detail"} title={props.collapsed ? "Buka panel detail" : "Tutup panel detail"}><PanelRight size={15} aria-hidden="true" /></button>
      </div>
    </div>
    <nav className="dev-os-nav" aria-label="Bagian kesiapan">
      {views.map(({ id, label, Icon }) => <button type="button" aria-current={props.view === id ? "page" : undefined}
        key={id} onClick={() => props.onView(id)}><Icon size={15} aria-hidden="true" /><span className="dev-os-nav-label">{label}</span></button>)}
    </nav>
    {prompt && <dialog ref={promptDialog} className="dev-os-dialog dev-os-master-prompt" aria-labelledby={promptTitle}>
      <header className="dev-os-toolbar"><h2 id={promptTitle}>Instruksi utama untuk agen</h2>
        <button type="button" aria-label="Tutup instruksi utama" onClick={() => promptDialog.current?.close()}><X size={15} aria-hidden="true" /></button>
      </header>
      <div className="dev-os-toolbar dev-os-prompt-filters">
        <label>Cakupan <select value={prompt.scope} onChange={event => prompt.onScope(event.target.value as MasterPromptScope)}>
          <option value="all">Semua modul dan alur</option>
          <option value="broken_pipeline">Alur belum tersambung</option>
          <option value="critical_blockers">Penghambat kritis</option>
          <option value="module">Satu modul</option>
        </select></label>
        {prompt.scope === "module" && <label>Modul <select value={prompt.moduleCode} onChange={event => prompt.onModule(event.target.value)}>
          {prompt.modules.map(module => <option key={module.code} value={module.code}>{module.code} · {module.name}</option>)}
        </select></label>}
      </div>
      <pre>{prompt.text}</pre>
      <button type="button" className="dev-os-primary" onClick={prompt.onCopy}>Salin instruksi utama</button>
    </dialog>}
  </header>;
}
