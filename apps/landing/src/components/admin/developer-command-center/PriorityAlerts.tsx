import type { PriorityAlert } from "../../../../../../packages/dev-os/src/priorityAlerts";
import type { FixTarget } from "../../../../../../packages/dev-os/src/fixPrompt";

export default function PriorityAlerts({ alerts, onLocate, onFix, open, onToggle }: {
  alerts: readonly PriorityAlert[];
  onLocate: (alert: PriorityAlert) => void;
  onFix: (target: FixTarget) => void;
  open: boolean;
  onToggle: () => void;
}) {
  return <section className="dev-os-priority" aria-label="Peringatan prioritas">
    <button type="button" aria-expanded={open} aria-controls="dev-os-alert-list" onClick={onToggle}>
      Peringatan prioritas · {alerts.length}
    </button>
    <div id="dev-os-alert-list" hidden={!open}>
      {alerts.length ? <ul>{alerts.map(alert => <li key={alert.id} data-tone={alert.critical ? "rose" : "amber"}>
        <small>{alert.label} · <code>{alert.id}</code></small>
        <strong>{alert.title}</strong>
        <p>{alert.impact}</p>
        <div className="dev-os-toolbar">
          <button type="button" onClick={() => onLocate(alert)}>Lihat Lokasi</button>
          <button type="button" onClick={() => onFix(alert.target)}>🔧 Perbaiki Sekarang</button>
        </div>
      </li>)}</ul> : <p>Tidak ada peringatan prioritas.</p>}
    </div>
  </section>;
}
