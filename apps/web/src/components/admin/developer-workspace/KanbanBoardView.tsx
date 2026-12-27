import { useEffect, useRef, useState } from "react";
import { fixLabel, type FixTarget } from "../../../../../../packages/dev-os/src/fixPrompt";
import { Plus, X, Wrench } from "lucide-react";
import { assignedTeams, kanbanColumns, kanbanLayers, kanbanStatuses, type KanbanCard, type KanbanStatus } from "../../../../../../packages/dev-os/src/kanban";
import { matchesText } from "../../../../../../packages/dev-os/src/views";

const columnLabels = ["TARGET MVP", "IN PROGRESS", "BUTUH AUDIT", "OWNER GATE", "DONE & LIVE"];
const tones = ["muted", "amber", "rose", "amber", "emerald"];

export default function KanbanBoardView({ cards, query, selectedCode, pending, onSelect, onMove, onCreate, notice, onFix, reveal }: {
  cards: readonly KanbanCard[];
  query: string;
  selectedCode?: string;
  pending: boolean;
  notice: string;
  reveal?: boolean;
  onFix?: (target: FixTarget) => void;
  onSelect: (card: KanbanCard) => void;
  onMove: (card: KanbanCard, status: KanbanStatus) => void;
  onCreate: (title: string, acceptanceCriteria: string[]) => Promise<boolean>;
}) {
  const [team, setTeam] = useState("");
  const [layer, setLayer] = useState("");
  const [title, setTitle] = useState("");
  const [criteria, setCriteria] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const selectedButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (reveal) selectedButton.current?.focus(); }, [reveal]);
  const visible = cards.filter(card => (!team || card.assignedTeam === team) && (!layer || card.layer === layer) &&
    matchesText([query], [card.cardCode, card.title, card.description, card.columnStatus, card.moduleCode]));
  return <section className="dev-os-view" aria-label="Kanban 2 Tim & AI">
    <div className="dev-os-toolbar dev-os-viewbar dev-os-kanban-toolbar">
      <div className="dev-os-toolbar-zone dev-os-toolbar-zone-filters">
      <select aria-label="Filter tim Kanban" value={team} onChange={event => setTeam(event.target.value)}>
        <option value="">Semua tim</option>{assignedTeams.map(item => <option key={item}>{item}</option>)}
      </select>
      <select aria-label="Filter layer Kanban" value={layer} onChange={event => setLayer(event.target.value)}>
        <option value="">Semua layer</option>{kanbanLayers.map(item => <option key={item}>{item}</option>)}
      </select>
      </div>
      <div className="dev-os-toolbar-zone dev-os-toolbar-zone-actions">
      <button className="dev-os-primary" type="button" onClick={() => dialog.current?.showModal()}><Plus size={15} /> Buat tiket</button>
      </div>
    </div>
    {!visible.length && <p className="dev-os-empty">Tidak ada kartu yang cocok.</p>}
    <div className="dev-os-scroll">
      <div className="dev-os-board">
        {kanbanColumns.map((column, i) => {
          const items = visible.filter(card => column.statuses.includes(card.columnStatus));
          return <section key={column.label} className="dev-os-board-column" data-tone={tones[i]}>
            <h3>{columnLabels[i]} <span className="dev-os-mono">{items.length}</span></h3>
            {items.map(card => <article key={card.cardCode} data-card-code={card.cardCode} data-selected={selectedCode === card.cardCode}>
              <button type="button" ref={selectedCode === card.cardCode ? selectedButton : undefined} aria-pressed={selectedCode === card.cardCode} onClick={() => onSelect(card)}>
                <small className="dev-os-mono">{card.cardCode} · {card.priority}</small>
                <strong>{card.title}</strong>
              </button>
              <div className="dev-os-toolbar">
                <span className="dev-os-pill dev-os-mono" data-tone={card.columnStatus === "in_progress" ? "amber" : undefined}>{card.columnStatus}</span>
                <span className="dev-os-pill">{card.source}</span>
                <span>{card.assignedTeam}</span>
              </div>
              <select aria-label={"Status " + card.title} value={card.columnStatus} disabled={pending}
                onChange={event => onMove(card, event.target.value as KanbanStatus)}>
                {kanbanStatuses.map(status => <option key={status}>{status}</option>)}
              </select>
              {onFix && <button className="dev-os-fix-trigger" type="button"
                onClick={() => onFix({ selection: { kind: "card", item: card } })}><Wrench size={13} aria-hidden="true" /> Perbaiki</button>}
            </article>)}
          </section>;
        })}
      </div>
    </div>
    <dialog ref={dialog} className="dev-os-dialog" aria-label="Buat tiket Kanban">
      <form onSubmit={async event => {
        event.preventDefault();
        const items = criteria.split("\n").map(line => line.trim()).filter(Boolean);
        if (await onCreate(title.trim(), items)) {
          setTitle(""); setCriteria(""); dialog.current?.close();
        }
      }}>
        <header className="dev-os-toolbar"><h2>Buat tiket Kanban</h2><button type="button" aria-label="Tutup dialog" onClick={() => dialog.current?.close()}><X size={16} /></button></header>
        <label>Judul<input value={title} onChange={event => setTitle(event.target.value)} maxLength={300} required /></label>
        <label>Acceptance criteria draf<textarea value={criteria} onChange={event => setCriteria(event.target.value)} rows={4} placeholder="Satu kriteria per baris" /></label>
        {notice && <p role="status">{notice}</p>}
        <button className="dev-os-primary" type="submit" disabled={pending || !title.trim()}>Simpan tiket</button>
      </form>
    </dialog>
  </section>;
}
