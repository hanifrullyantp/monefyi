import { ChevronDown, Copy, Terminal } from "lucide-react";
import { useState } from "react";
import type { DeveloperAgentReport } from "../../../../../../packages/dev-os/src/client";

const commands = [
  { label: "Salin perintah cek data", command: "node scripts/sync-readiness.mjs --check" },
  { label: "Lapor & Verifikasi", command: "node scripts/dev-admin-report.mjs --verify-auto" },
] as const;

export default function AutoReportStream({ reports, onCopy }: {
  reports: readonly DeveloperAgentReport[];
  onCopy: (value: string, label: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const recent = [...reports].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 25);
  return <section className="dev-os-terminal" aria-label="Riwayat laporan agen">
    <div className="dev-os-toolbar dev-os-terminal-bar">
      <button type="button" aria-expanded={open} aria-controls="dev-os-report-log" onClick={() => setOpen(!open)}>
        <Terminal size={15} /> Riwayat laporan <span>({recent.length})</span> <ChevronDown size={14} />
      </button>
      {commands.map(({ label, command }) => <button type="button" key={label} title={command} onClick={() => onCopy(command, "Perintah " + label)}>
        <Copy size={13} /> {label}
      </button>)}
    </div>
    <ul id="dev-os-report-log" className="dev-os-mono" hidden={!open}>
      {recent.map(report => <li key={report.source + ":" + report.id}>
        <time dateTime={report.createdAt}>{report.createdAt.replace("T", " ").slice(0, 19)}</time>
        {" "}<strong>[{report.source === "canonical" ? "Kanonik" : "Supabase"} · {report.agentName}]</strong> {report.honestFindings}
      </li>)}
      {!recent.length && <li>Belum ada laporan.</li>}
    </ul>
  </section>;
}
