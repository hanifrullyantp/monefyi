import React, { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { DndContext, DragOverlay, MouseSensor, TouchSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import type { FixTarget } from "../../../../../../packages/dev-os/src/fixPrompt";
import { ChevronDown, GripVertical, Plus, X, Wrench } from "lucide-react";
import { assignedTeams, kanbanColumns, kanbanLayers, kanbanStatuses, type KanbanCard, type KanbanStatus } from "../../../../../../packages/dev-os/src/kanban";
import { matchesText } from "../../../../../../packages/dev-os/src/views";
import { teamLabels } from "../../../../../../packages/dev-os/src/fixPrompt";
import { taskLayerLabels, taskStatusLabels } from "./labels";

const tones = ["muted", "amber", "rose", "amber", "emerald"];

function TaskColumn({ status, tone, count, children }: { status: KanbanStatus; tone: string; count: number; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: status, disabled: status === "done_live" });
  return <section ref={setNodeRef} className="dev-os-board-column" data-tone={tone} data-drop-target={isOver}>
    <h3>{taskStatusLabels[status]} <span className="dev-os-mono">{count}</span></h3>
    {children}
  </section>;
}

function TaskCard({ card, selected, pending, summary, children }: { card: KanbanCard; selected: boolean; pending: boolean; summary: ReactNode; children: ReactNode }) {
  const { attributes, listeners, isDragging, setNodeRef, setActivatorNodeRef } = useDraggable({ id: card.cardCode, disabled: pending });
  return <article ref={setNodeRef} data-card-code={card.cardCode} data-selected={selected} data-dragging={isDragging}>
    <div className="readiness-task-heading">
      <button className="readiness-task-grip" ref={setActivatorNodeRef} type="button" disabled={pending}
        {...attributes} {...listeners} tabIndex={-1} aria-describedby={undefined} aria-label={`Seret ${card.title}`}>
        <GripVertical size={17} aria-hidden="true" />
      </button>
      {summary}
    </div>
    {children}
  </article>;
}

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
  const [expandedCode, setExpandedCode] = useState(reveal ? selectedCode : undefined);
  const [dragging, setDragging] = useState<KanbanCard>();
  const dndId = useId();
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }));
  const dialog = useRef<HTMLDialogElement>(null);
  const titleField = useRef<HTMLInputElement>(null);
  const selectedButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (reveal) selectedButton.current?.focus(); }, [reveal]);
  const visible = cards.filter(card => (!team || card.assignedTeam === team) && (!layer || card.layer === layer) &&
    matchesText([query], [card.cardCode, card.title, card.description, card.columnStatus, taskStatusLabels[card.columnStatus], card.moduleCode]));

  return <section className="dev-os-view readiness-tasks" aria-label="Papan tugas">
    <div className="dev-os-toolbar dev-os-viewbar dev-os-kanban-toolbar">
      <div className="dev-os-toolbar-zone dev-os-toolbar-zone-filters">
      <select aria-label="Filter tim Kanban" value={team} onChange={event => setTeam(event.target.value)}>
        <option value="">Semua tim</option>{assignedTeams.map(item => <option key={item} value={item}>{teamLabels[item]}</option>)}
      </select>
      <select aria-label="Saring lapisan tugas" value={layer} onChange={event => setLayer(event.target.value)}>
        <option value="">Semua lapisan</option>{kanbanLayers.map(item => <option key={item} value={item}>{taskLayerLabels[item]}</option>)}
      </select>
      </div>
      <div className="dev-os-toolbar-zone dev-os-toolbar-zone-actions">
      <button className="dev-os-primary" type="button" onClick={() => { dialog.current?.showModal(); titleField.current?.focus(); }}><Plus size={15} /> Buat tiket</button>
      </div>
    </div>
    {!visible.length && <p className="dev-os-empty">Tidak ada kartu yang cocok.</p>}
    <DndContext id={dndId} sensors={sensors} collisionDetection={pointerWithin}
      onDragStart={({ active }) => setDragging(cards.find(card => card.cardCode === active.id))}
      onDragCancel={() => setDragging(undefined)}
      onDragEnd={({ active, over }) => {
        setDragging(undefined);
        const card = cards.find(item => item.cardCode === active.id);
        const column = kanbanColumns.find(item => item.statuses.at(-1) === over?.id);
        const status = column?.statuses.at(-1);
        if (!pending && card && status && !column?.statuses.includes(card.columnStatus)) onMove(card, status);
      }}>
    <div className="dev-os-scroll readiness-board-scroll" tabIndex={0} aria-label="Gulir kolom tugas">
      <div className="dev-os-board">
        {kanbanColumns.map((column, i) => {
          const items = visible.filter(card => column.statuses.includes(card.columnStatus));
          return <TaskColumn key={column.label} status={column.statuses[column.statuses.length - 1]} tone={tones[i]} count={items.length}>
            {items.map(card => {
              const open = expandedCode === card.cardCode;
              const statusLocked = card.columnStatus === "done_live";
              return <TaskCard key={card.cardCode} card={card} selected={selectedCode === card.cardCode} pending={pending || statusLocked} summary={
                <button className="dev-os-card-summary" type="button" ref={selectedCode === card.cardCode ? selectedButton : undefined}
                  aria-expanded={open} onClick={() => setExpandedCode(open ? undefined : card.cardCode)}>
                  <span><small className="dev-os-mono">{card.cardCode} · {card.priority}</small><strong>{card.title}</strong></span>
                  <ChevronDown size={14} aria-hidden="true" />
                </button>}>
                <div className="dev-os-toolbar">
                  <span className="dev-os-pill" data-tone={card.columnStatus === "in_progress" ? "amber" : undefined}>{taskStatusLabels[card.columnStatus]}</span>
                  <small>{teamLabels[card.assignedTeam]}</small>
                </div>
                {open && <div className="dev-os-card-details">
                  {card.description && <p>{card.description}</p>}
                  {card.lastAgentSummary && <small>Laporan agen: {card.lastAgentSummary}</small>}
                  <small>Sumber: {card.source === "local" ? "Tersimpan di peramban ini" : card.source === "supabase" ? "Supabase" : "Catatan kesiapan"}</small>
                  <select aria-label={"Status " + card.title} value={card.columnStatus} disabled={pending || statusLocked}
                    onChange={event => onMove(card, event.target.value as KanbanStatus)}>
                    {kanbanStatuses.map(status => <option key={status} value={status} disabled={status === "done_live"}>{taskStatusLabels[status]}</option>)}
                  </select>
                  <div className="dev-os-toolbar">
                    <button type="button" onClick={() => onSelect(card)}>Buka detail</button>
                    {onFix && <button className="dev-os-fix-trigger" type="button"
                      onClick={() => onFix({ selection: { kind: "card", item: card } })}><Wrench size={13} aria-hidden="true" /> Perbaiki</button>}
                  </div>
                </div>}
              </TaskCard>;
            })}
          </TaskColumn>;
        })}
      </div>
    </div>
    <DragOverlay dropAnimation={null}>{dragging && <div className="readiness-task-overlay">{dragging.title}</div>}</DragOverlay>
    </DndContext>
    <dialog ref={dialog} className="dev-os-dialog" aria-label="Buat tiket tugas">
      <form onSubmit={async event => {
        event.preventDefault();
        const items = criteria.split("\n").map(line => line.trim()).filter(Boolean);
        if (await onCreate(title.trim(), items)) {
          setTitle(""); setCriteria(""); dialog.current?.close();
        }
      }}>
        <header className="dev-os-toolbar"><h2>Buat tiket tugas</h2><button type="button" aria-label="Tutup dialog" onClick={() => dialog.current?.close()}><X size={16} /></button></header>
        <label>Judul<input ref={titleField} value={title} onChange={event => setTitle(event.target.value)} maxLength={300} required /></label>
        <label>Kriteria penerimaan<textarea value={criteria} onChange={event => setCriteria(event.target.value)} rows={4} placeholder="Satu kriteria per baris" /></label>
        {notice && <p role="status">{notice}</p>}
        <button className="dev-os-primary" type="submit" disabled={pending || !title.trim()}>Simpan tiket</button>
      </form>
    </dialog>
  </section>;
}
