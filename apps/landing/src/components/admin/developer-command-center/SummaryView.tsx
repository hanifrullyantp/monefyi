import React from "react";
import { kanbanStatuses, type KanbanCard } from "../../../../../../packages/dev-os/src/kanban";
import type { DeveloperAgentReport } from "../../../../../../packages/dev-os/src/client";
import type { PriorityAlert } from "../../../../../../packages/dev-os/src/priorityAlerts";
import type { FixTarget } from "../../../../../../packages/dev-os/src/fixPrompt";
import { matchesText } from "../../../../../../packages/dev-os/src/views";
import type { CommandCenterData } from "@/lib/readiness/commandCenter";
import AutoReportStream from "./AutoReportStream";
import { taskStatusLabels } from "./labels";
import type { ViewId } from "./TopTelemetryBar";

export default function SummaryView({ data, cards, reports, alerts, query, onLocate, onFix, onView, onCopy }: {
  data: CommandCenterData;
  cards: readonly KanbanCard[];
  reports: readonly DeveloperAgentReport[];
  alerts: readonly PriorityAlert[];
  query: string;
  onLocate: (alert: PriorityAlert) => void;
  onFix: (target: FixTarget) => void;
  onView: (view: ViewId) => void;
  onCopy: (value: string, label: string) => void;
}) {
  const { ledger: { overall, modules }, integration, docs, tree } = data;
  type Item = CommandCenterData["ledger"]["modules"][number]["remainingItems"][number];
  const remaining = modules.flatMap<Item>(module => module.remainingItems);
  const critical = remaining.filter(item => item.severity === "KRITIS");
  const next = critical.filter(item => item.nextAction);
  const nextSteps = next.length ? next : remaining.filter(item => item.nextAction).slice(0, 3);
  const visible = critical.filter(item => matchesText([query], [item.id, item.title, item.impact, item.nextAction]));
  const latest = reports.reduce<DeveloperAgentReport | undefined>((first, report) =>
    !first || report.createdAt > first.createdAt ? report : first, undefined);

  return <section className="readiness-summary" aria-label="Ringkasan kesiapan">
    <article className="readiness-summary-card readiness-score">
      <h2>Skor jujur</h2>
      <strong className="readiness-number">{overall.score}<span>/100</span></strong>
      <p>Skor sebelum pembatas: {overall.rawWeightedScore}/100 · Target: {overall.targetScore}/100</p>
      <p>{overall.capReason ? overall.capReason.replace(/blocker kritis/gi, "penghambat kritis") : "Tidak ada pembatas skor aktif."}</p>
      <button type="button" onClick={() => onView("tree")}>Lihat {tree.domains.length} kelompok fitur</button>
    </article>
    <article className="readiness-summary-card">
      <h2>Sambungan siap</h2>
      <strong className="readiness-number">{integration.siap}<span>/{integration.total}</span></strong>
      <p>{integration.persentaseSiap.toLocaleString("id-ID")}% sambungan tercatat siap.</p>
      <button type="button" onClick={() => onView("graph")}>Lihat alur</button>
    </article>
    <article className="readiness-summary-card readiness-blockers">
      <h2>Penghambat kritis · {overall.criticalBlockers}</h2>
      {visible.length ? <ul>{visible.map(item => {
        const alert = alerts.find(candidate => candidate.id === item.id);
        return <li key={item.id}>
          <small>{item.id}</small><strong>{item.title}</strong>
          {item.impact && <details><summary>Dampak dan bukti</summary><p>{item.impact}</p></details>}
          {alert && <div className="dev-os-toolbar">
            <button type="button" onClick={() => onLocate(alert)}>Lihat lokasi</button>
            <button type="button" onClick={() => onFix(alert.target)}>Perbaiki</button>
          </div>}
        </li>;
      })}</ul> : <p>{critical.length ? "Tidak ada penghambat yang cocok dengan pencarian." : "Tidak ada penghambat kritis terbuka."}</p>}
    </article>
    <article className="readiness-summary-card">
      <h2>Tugas · {cards.length}</h2>
      <dl className="readiness-status-totals">{kanbanStatuses.map(status => <div key={status}>
        <dt>{taskStatusLabels[status]}</dt><dd>{cards.filter(card => card.columnStatus === status).length}</dd>
      </div>)}</dl>
      <button type="button" onClick={() => onView("kanban")}>Buka papan tugas</button>
    </article>
    <article className="readiness-summary-card">
      <h2>Langkah berikutnya</h2>
      {nextSteps.length ? <ul>{nextSteps.map(item => <li key={item.id}><strong>{item.id}</strong> · {item.nextAction}</li>)}</ul> : <p>Belum ada langkah lanjutan tercatat.</p>}
      <button type="button" onClick={() => onView("docs")}>Buka pustaka · {docs.length} dokumen</button>
    </article>
    <article className="readiness-summary-card readiness-latest-report">
      <h2>Laporan agen terakhir</h2>
      {latest ? <><div><strong>{latest.agentName}</strong> · <time dateTime={latest.createdAt}>{latest.createdAt.slice(0, 10)}</time></div>
        <p>{latest.honestFindings}</p></> : <p>Belum ada laporan agen.</p>}
      <AutoReportStream reports={reports} onCopy={onCopy} />
    </article>
  </section>;
}
