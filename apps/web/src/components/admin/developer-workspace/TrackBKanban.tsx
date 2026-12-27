"use client";

import { useEffect, useMemo, useState } from "react";
import { assignedTeams, kanbanColumns, kanbanStatuses, mergeKanbanCards, type KanbanCard, type KanbanCreate, type KanbanStatus } from "../../../../../../packages/dev-os/src/kanban";
import type { ReadinessLedger } from "../AdminHelicopterReadinessTab";
import snapshot from "@froyek-kanban-snapshot";
import { loadDeveloperActions, saveDeveloperAction } from "../../../services/developerWorkspaceTrackBService";

type Target = { id: string; title: string; moduleCode: string };
export default function TrackBKanban({ ledger, initialItem }: { ledger: ReadinessLedger; initialItem?: Target | null }) {
  const canonical = useMemo(() => mergeKanbanCards(ledger.modules, snapshot.cards as Parameters<typeof mergeKanbanCards>[1], []), [ledger]);
  const [cards, setCards] = useState(canonical);
  const [query, setQuery] = useState("");
  const [filterTeam, setFilterTeam] = useState("");
  const [title, setTitle] = useState(initialItem?.title ?? "");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [connection, setConnection] = useState("ledger + snapshot");

  useEffect(() => {
    let active = true;
    void loadDeveloperActions().then(result => {
      if (!active) return;
      setCards(result.cards);
      setConnection(result.connection);
    }).catch(error => { if (active) setMessage(String(error.message)); });
    return () => { active = false; };
  }, []);

  useEffect(() => { if (initialItem) setTitle(initialItem.title); }, [initialItem]);

  async function persist(input: Parameters<typeof saveDeveloperAction>[0]) {
    setPending(true);
    setMessage("");
    try {
      const result = await saveDeveloperAction(input);
      setCards(items => [...items.filter(card => card.cardCode !== result.card.cardCode), result.card]);
      setMessage(result.connection === "local" ? "Kartu tersimpan lokal." : "Kartu tersimpan di Supabase.");
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Kartu gagal disimpan.");
      return false;
    } finally { setPending(false); }
  }

  async function add() {
    const cardCode = initialItem ? `feature-${initialItem.id}` : `manual-${crypto.randomUUID()}`;
    const card: KanbanCreate = {
      cardCode, featureNodeId: initialItem?.id ?? cardCode, moduleCode: initialItem?.moduleCode ?? "custom",
      title: title.trim(), layer: "product", description: "", acceptanceCriteria: [], targetPaths: [], docPaths: [],
      columnStatus: "mvp_target", assignedTeam: "unassigned", priority: "P2_POLISH", agentExecutionPrompt: "",
    };
    if (await persist(card)) setTitle("");
  }

  function move(card: KanbanCard, columnStatus: KanbanStatus) {
    if (card.source === "supabase" && card.updatedAt) {
      return persist({ cardCode: card.cardCode, expectedUpdatedAt: card.updatedAt, columnStatus });
    }
    const { source, updatedAt, lastAgentSummary, ...input } = card;
    return persist({ ...input, moduleCode: input.moduleCode || "custom", columnStatus });
  }

  const visible = cards.filter(card => (!filterTeam || card.assignedTeam === filterTeam) &&
    `${card.cardCode} ${card.title}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <section className="rounded-xl border border-slate-200 p-4">
    <h2 className="text-lg font-bold">Kanban Developer</h2>
    <p className="text-xs">Sumber kartu {connection}</p>
    <div className="my-3 flex flex-wrap gap-2">
      <input aria-label="Cari kartu" placeholder="Cari kartu" value={query} onChange={event => setQuery(event.target.value)} />
      <select aria-label="Filter tim" value={filterTeam} onChange={event => setFilterTeam(event.target.value)}>
        <option value="">Semua tim</option>
        {assignedTeams.map(team => <option key={team}>{team}</option>)}
      </select>
      <input aria-label="Judul kartu" placeholder="Judul kartu" value={title} onChange={event => setTitle(event.target.value)} />
      <button type="button" disabled={pending || !title.trim()} onClick={() => void add()}>Tambah kartu</button>
    </div>
    <p role="status" className="text-xs">{message}</p>
    <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-5">
      {kanbanColumns.map(column => <section key={column.label} className="min-w-0 rounded-lg bg-slate-100 p-2">
        <h3 className="text-xs font-bold text-slate-900">{column.label}</h3>
        {visible.filter(card => column.statuses.includes(card.columnStatus)).map(card => <article key={card.cardCode} className="mt-2 rounded-lg bg-white p-2 text-slate-900">
          <h4 className="text-sm font-semibold">{card.title}</h4>
          <p className="text-xs">{card.cardCode} · {card.columnStatus} · {card.source}</p>
          <select aria-label={`Status ${card.title}`} disabled={pending} value={card.columnStatus} onChange={event => void move(card, event.target.value as KanbanStatus)}>
            {kanbanStatuses.map(status => <option key={status}>{status}</option>)}
          </select>
        </article>)}
      </section>)}
    </div>
  </section>;
}
