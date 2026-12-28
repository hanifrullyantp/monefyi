import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import type { PriorityAlert } from "../../../../../../packages/dev-os/src/priorityAlerts";
import type { FixTarget } from "../../../../../../packages/dev-os/src/fixPrompt";

export type AlertFilter = "all" | "critical" | "other";

export default function PriorityAlerts({ alerts, onLocate, onFix, onKanban = () => {}, pending = false, open, onClose, filter = "all", onFilter = () => {}, onToggle }: {
  alerts: readonly PriorityAlert[];
  onLocate: (alert: PriorityAlert) => void;
  onFix: (target: FixTarget) => void;
  onKanban?: (alert: PriorityAlert) => void;
  pending?: boolean;
  open: boolean;
  onClose?: () => void;
  filter?: AlertFilter;
  onFilter?: (filter: AlertFilter) => void;
  onToggle?: () => void;
}) {
  const close = onClose ?? onToggle ?? (() => {});
  const popup = useRef<HTMLElement>(null);
  const visible = alerts.filter(alert => filter === "all" || (filter === "critical" ? alert.critical : !alert.critical));

  function closeAndRestoreFocus() {
    popup.current?.parentElement?.querySelector<HTMLButtonElement>("button")?.focus();
    close();
  }

  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      const toggle = popup.current?.parentElement?.querySelector<HTMLButtonElement>("button");
      if (event.target instanceof Node && !popup.current?.parentElement?.contains(event.target) && !toggle?.contains(event.target)) close();
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open, close]);

  return <section id="dev-os-alert-list" className="dev-os-priority" aria-label="Peringatan prioritas" ref={popup} hidden={!open}
    onKeyDown={event => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      closeAndRestoreFocus();
    }}>
    <div className="dev-os-priority-strip">
      <strong>Peringatan prioritas · {alerts.length}</strong>
      <button type="button" aria-label="Tutup peringatan" onClick={closeAndRestoreFocus}><X size={15} aria-hidden="true" /></button>
    </div>
      <div role="group" aria-label="Filter peringatan">
        {(["all", "critical", "other"] as const).map((value, index) => <button key={value} type="button" aria-pressed={filter === value} onClick={() => onFilter(value)}>
          {["Semua", "Kritis", "Lainnya"][index]} · {value === "all" ? alerts.length : alerts.filter(alert => value === "critical" ? alert.critical : !alert.critical).length}
        </button>)}
      </div>
      {visible.length ? <ul>{visible.map(alert => <li key={alert.id} data-tone={alert.critical ? "rose" : "amber"}>
      <small>{alert.critical ? "Kritis" : "Perlu perhatian"} · <code>{alert.id}</code></small><strong>{alert.title}</strong><p>{alert.impact}</p>
        <div className="dev-os-toolbar">
          <button type="button" onClick={() => onLocate(alert)}>Lihat lokasi</button>
          <button type="button" onClick={() => onFix(alert.target)}>Perbaiki</button>
          <button type="button" disabled={pending} onClick={() => onKanban(alert)}>Jadikan tugas</button>
        </div>
      </li>)}</ul> : <p>Tidak ada peringatan pada filter ini.</p>}
  </section>;
}
