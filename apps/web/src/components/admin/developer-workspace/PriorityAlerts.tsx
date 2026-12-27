import { useMemo, useState } from "react";
import type { PriorityAlert } from "../../../../../../packages/dev-os/src/priorityAlerts";
import type { FixTarget } from "../../../../../../packages/dev-os/src/fixPrompt";

export default function PriorityAlerts({ alerts, onLocate, onFix, open, onToggle }: {
  alerts: readonly PriorityAlert[];
  onLocate: (alert: PriorityAlert) => void;
  onFix: (target: FixTarget) => void;
  open: boolean;
  onToggle: () => void;
}) {
  const [filter, setFilter] = useState<"all" | "critical" | "other">("all");
  const visible = useMemo(() => alerts.filter(alert => filter === "all" || (filter === "critical" ? alert.critical : !alert.critical)), [alerts, filter]);
  return <section className="dev-os-priority" aria-label="Peringatan prioritas">
    <div className="dev-os-priority-strip">
      <strong>Peringatan prioritas · {alerts.length}</strong>
      <div role="group" aria-label="Filter peringatan">
        {(["all", "critical", "other"] as const).map((value, index) => <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>
          {["Semua", "Kritis", "Lainnya"][index]} · {value === "all" ? alerts.length : alerts.filter(alert => value === "critical" ? alert.critical : !alert.critical).length}
        </button>)}
      </div>
      <button type="button" aria-expanded={open} aria-controls="dev-os-alert-list" onClick={onToggle}>{open ? "Tutup daftar" : "Lihat peringatan"}</button>
    </div>
    <div id="dev-os-alert-list" hidden={!open}>
      {visible.length ? <ul>{visible.map(alert => <li key={alert.id} data-tone={alert.critical ? "rose" : "amber"}>
        <small>{alert.label} · <code>{alert.id}</code></small><strong>{alert.title}</strong><p>{alert.impact}</p>
        <div className="dev-os-toolbar"><button type="button" onClick={() => onLocate(alert)}>Lihat Lokasi</button><button type="button" onClick={() => onFix(alert.target)}>🔧 Perbaiki Sekarang</button></div>
      </li>)}</ul> : <p>Tidak ada peringatan pada filter ini.</p>}
    </div>
  </section>;
}
