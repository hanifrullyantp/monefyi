import { useEffect, useMemo, useRef, useState } from "react";
import { isWritablePath, mergeKanbanCards, type AssignedTeam, type KanbanCard, type KanbanCreate, type KanbanPatch } from "../../../../../../packages/dev-os/src/kanban";
import { appArtboards, buildPipeGraphs, indexedPaths } from "../../../../../../packages/dev-os/src/pipeGraph";
import { cardUpdate, type Selection } from "../../../../../../packages/dev-os/src/views";
import { getCanonicalReports } from "../../../../../../packages/dev-os/src/client";
import TopTelemetryBar, { type ViewId } from "./TopTelemetryBar";
import SummaryView from "./SummaryView";
import FeatureTreeView from "./FeatureTreeView";
import PipeGraphView from "./PipeGraphView";
import KanbanBoardView from "./KanbanBoardView";
import DocsLibraryView from "./DocsLibraryView";
import InspectorDrawer from "./InspectorDrawer";
import FixPromptModal from "./FixPromptModal";
import PriorityAlerts from "./PriorityAlerts";
import { buildMasterMvpOrchestratorPrompt, draftForTarget, promptCard, promptCardCode, type FixPromptDraft, type FixTarget, type MasterPromptScope } from "../../../../../../packages/dev-os/src/fixPrompt";
import { buildPriorityAlerts, type PriorityAlert } from "../../../../../../packages/dev-os/src/priorityAlerts";

import type { CommandCenterData, CommandCenterDocument } from "@/lib/readiness/commandCenter";
import { createDevKanbanClient } from "@/lib/readiness/devKanbanClient";

const viewBySelection = { feature: "tree", pipe: "graph", card: "kanban", doc: "docs" } as const;

export default function DeveloperCommandCenter({ data }: { data: CommandCenterData }) {
  const { ledger, docs, tree, workspace, snapshot, index, report } = data;
  const repoPaths = useMemo(() => indexedPaths(index), [index]);
  const { loadDeveloperActions, loadDeveloperTelemetry, saveDeveloperAction } = useMemo(() => createDevKanbanClient({
    modules: ledger.modules, snapshot, reports: report,
  }), [ledger.modules, snapshot, report]);
  const [view, setView] = useState<ViewId>("summary");
  const [query, setQuery] = useState("");
  const [selections, setSelections] = useState<Partial<Record<ViewId, Selection>>>({});
  const [collapsed, setCollapsed] = useState(true);
  const [promptScope, setPromptScope] = useState<MasterPromptScope>("all");
  const [promptModuleCode, setPromptModuleCode] = useState(ledger.modules[0]?.code ?? "");
  const [draftTeam, setDraftTeam] = useState<AssignedTeam>("unassigned");
  const [cards, setCards] = useState(() => mergeKanbanCards(ledger.modules, snapshot, []));
  const [reports, setReports] = useState(() => getCanonicalReports(report));
  const [connection, setConnection] = useState<"local" | "supabase">();
  const [telemetry, setTelemetry] = useState<Awaited<ReturnType<typeof loadDeveloperTelemetry>>>(null);
  const [toast, setToast] = useState("");
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const pending = saving || loading;
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [alertFilter, setAlertFilter] = useState<"all" | "critical" | "other">("all");
  const [location, setLocation] = useState<{ revision: number; selection: Selection }>();
  const locationRevision = useRef(0);
  const [fix, setFix] = useState<{ initial: FixPromptDraft; code: string; card?: KanbanCard }>();
  const pendingRef = useRef(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const graphs = useMemo(() => buildPipeGraphs({
    arrows: workspace.integrationArrows, workflow: workspace.workflowEdges, workflowNodes: workspace.workflowNodes,
    relations: ledger.relations ?? [], modules: ledger.modules, index,
  }), [ledger, workspace, index]);
  const rawSelection = selections[view];
  const selection = rawSelection?.kind === "card" ?
    { kind: "card" as const, item: cards.find(card => card.cardCode === rawSelection.item.cardCode) ?? rawSelection.item } :
    rawSelection ?? null;
  const alerts = useMemo(() => buildPriorityAlerts({ modules: ledger.modules, roots: tree.domains }, graphs, workspace.driftItems), [ledger, tree, graphs, workspace.driftItems]);
  const promptNodes = graphs.business.flatMap(chain => chain.nodes.map(node => ({ ...node, id: `${chain.id}/${node.id}` })));
  const promptEdges = graphs.business.flatMap(chain => chain.edges.map(edge => ({ ...edge,
    id: `${chain.id}/${edge.id}`, from: `${chain.id}/${edge.from}`, to: `${chain.id}/${edge.to}`,
  })));
  const masterPrompt = useMemo(() => buildMasterMvpOrchestratorPrompt({
    scope: promptScope, moduleCode: promptModuleCode, modules: ledger.modules, nodes: promptNodes, edges: promptEdges,
    cards: cards.map(card => ({ cardCode: card.cardCode, id: card.cardCode, title: card.title, columnStatus: card.columnStatus, moduleCode: card.moduleCode, targetPaths: card.targetPaths })),
  }), [promptScope, promptModuleCode, promptNodes, promptEdges, cards]);

  useEffect(() => {
    let active = true;
    loadDeveloperActions().then(result => {
      if (!active) return;
      setCards(result.cards);
      setReports(result.reports);
      setConnection(result.connection);
    }).catch(error => { if (active) setLoadError(error instanceof Error ? error.message : "Gagal memuat tugas."); })
      .finally(() => { if (active) setLoading(false); });
    loadDeveloperTelemetry().then(result => { if (active && result) setTelemetry(result); }).catch(() => {});
    return () => { active = false; };
  }, [loadDeveloperActions, loadDeveloperTelemetry]);

  useEffect(() => {
    function keyboard(event: KeyboardEvent) {
      const dialog = document.querySelector("dialog[open], [role='dialog'][aria-modal='true']");
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k" && !dialog) {
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (event.key === "Escape" && !dialog && query) {
        event.preventDefault();
        setQuery("");
      }
    }
    document.addEventListener("keydown", keyboard);
    return () => document.removeEventListener("keydown", keyboard);
  }, [query]);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(""), 5000);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  function select(next: Selection, openDetails = true) {
    const nextView = viewBySelection[next.kind];
    setSelections(previous => ({ ...previous, [nextView]: next }));
    setView(nextView);
    if (openDetails) setCollapsed(false);
    setDraftTeam("unassigned");
  }

  function selectDoc(doc: CommandCenterDocument) {
    select({ kind: "doc", item: { ...doc, content: "" } }, false);
    setCollapsed(true);
  }

  function openDoc(doc: CommandCenterDocument) {
    setQuery("");
    selectDoc(doc);
  }

  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setToast(label + " disalin.");
    } catch {
      setToast(label + " gagal disalin.");
    }
  }

  async function persist(input: KanbanCreate | KanbanPatch, action: string, base?: KanbanCard) {
    if (loading || pendingRef.current) return null;
    pendingRef.current = true;
    setSaving(true);
    setSaveError("");
    try {
      const result = await saveDeveloperAction(input, base ? { base } : undefined);
      setCards(previous => [...previous.filter(card => card.cardCode !== result.card.cardCode), result.card]);
      setConnection(result.connection);
      setToast((result.created === false ? "Tiket yang sudah ada dibuka" : action) +
        (result.connection === "local" ? " · lokal." : " · Supabase."));
      return result.card;
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Kartu gagal disimpan.");
      return null;
    } finally {
      pendingRef.current = false;
      setSaving(false);
    }
  }

  async function create(title: string, acceptanceCriteria: string[], context?: KanbanCreate) {
    if (acceptanceCriteria.length > 48 || acceptanceCriteria.some(item => item.length > 2000)) {
      setToast("Maksimal 48 kriteria, masing-masing hingga 2.000 karakter.");
      return false;
    }
    const id = context?.cardCode ?? "manual-" + crypto.randomUUID();
    const existing = cards.find(card => card.cardCode === id);
    if (existing) {
      setQuery("");
      select({ kind: "card", item: existing });
      setToast("Tiket yang sudah ada dibuka.");
      return true;
    }
    const result = await persist(context ?? {
      cardCode: id, featureNodeId: id, moduleCode: "custom", layer: "product", title,
      description: "", acceptanceCriteria, targetPaths: [], docPaths: [],
      columnStatus: "mvp_target", assignedTeam: "unassigned", priority: "P2_POLISH", agentExecutionPrompt: "",
    }, "Tiket dibuat");
    if (result) {
      setQuery("");
      select({ kind: "card", item: result });
    }
    return Boolean(result);
  }

  function sendToKanban() {
    if (!selection || selection.kind === "card" || selection.kind === "doc") return;
    const target: FixTarget = { selection };
    const draft = draftForTarget(target, ledger.modules, repoPaths, docsPaths, draftTeam, tree.domains);
    const ticket = promptCard(draft, selection.kind + "-" + draft.id);
    void create(ticket.title, ticket.acceptanceCriteria, ticket);
  }

  const docsPaths = useMemo(() => new Set(docs.map(doc => doc.path)), [docs]);
  function originalCard(item: KanbanCard) {
    return cards.find(card => card.cardCode === item.cardCode) ??
      cards.find(card => card.featureNodeId === item.featureNodeId) ?? item;
  }
  function openFix(target: FixTarget) {
    const resolved: FixTarget = target.selection.kind === "card"
      ? { ...target, selection: { kind: "card", item: originalCard(target.selection.item) } }
      : target;
    const code = promptCardCode(resolved);
    const card = cards.find(item => item.cardCode === code);
    setFix({ code, card, initial: {
      ...draftForTarget(resolved, ledger.modules, repoPaths, docsPaths, draftTeam, tree.domains),
      branch: telemetry?.git.branch ?? undefined, sha: telemetry?.git.sha ?? undefined,
    } });
  }
  async function saveFix(draft: FixPromptDraft) {
    if (!fix || loading || pendingRef.current) throw new Error("Tunggu hingga tugas selesai dimuat atau disimpan.");
    pendingRef.current = true;
    setSaving(true);
    setSaveError("");
    try {
      const { cardCode, featureNodeId, moduleCode, ...changes } = promptCard(draft, fix.code, fix.card);
      const input = fix.card?.updatedAt && (fix.card.source === "supabase" || fix.card.source === "local")
        ? { cardCode, expectedUpdatedAt: fix.card.updatedAt, ...changes }
        : { cardCode, featureNodeId, moduleCode, ...changes };
      const result = await saveDeveloperAction(input, { base: fix.card });
      setCards(previous => [...previous.filter(card => card.cardCode !== result.card.cardCode), result.card]);
      setConnection(result.connection);
      setFix(current => current ? { ...current, card: result.card } : current);
      return result.connection === "local" ? "Prompt tersimpan lokal." : "Prompt tersimpan di Kanban Supabase.";
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Instruksi perbaikan gagal disimpan.");
      throw error;
    } finally {
      pendingRef.current = false;
      setSaving(false);
    }
  }
  function locate(alert: PriorityAlert) {
    const item = alert.target.selection;
    const target = item.kind === "card" ? { kind: "card" as const, item: originalCard(item.item) } : item;
    setQuery("");
    setAlertsOpen(false);
    setLocation({ revision: ++locationRevision.current, selection: target });
    select(target);
  }
  const reveal = location?.selection;
  function changeView(next: ViewId) {
    if (next === view) return;
    setQuery("");
    setAlertsOpen(false);
    setLocation(undefined);
    setDraftTeam("unassigned");
    setCollapsed(true);
    setView(next);
  }
  function assign(team: AssignedTeam) {
    if (selection?.kind === "card") void persist(cardUpdate(selection.item, { assignedTeam: team }), "Penanggung jawab disimpan", selection.item);
    else setDraftTeam(team);
  }
  const connectionLabel = connection === "supabase" ? "Supabase" : connection === "local" ? "Data lokal" : "Cuplikan data";
  const hasLocalCards = cards.some(card => card.source === "local");

  return <section className="dev-os landing-readiness" aria-label="Kesiapan Froyek">
    <TopTelemetryBar criticalBlockers={ledger.overall.criticalBlockers} updatedAt={ledger.updatedAt} branch={telemetry?.git.branch} sha={telemetry?.git.sha} report={telemetry?.report}
      environment={telemetry?.deployment?.environment}
      view={view} onView={changeView} query={query} onQuery={setQuery} searchRef={searchRef}
       connection={connectionLabel} collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)}
       prompt={{ text: masterPrompt, scope: promptScope, moduleCode: promptModuleCode, modules: ledger.modules,
         onScope: setPromptScope, onModule: setPromptModuleCode, onCopy: () => void copy(masterPrompt, "Instruksi utama") }}
       alerts={{ open: alertsOpen, onToggle: () => setAlertsOpen(value => !value),
          content: <PriorityAlerts alerts={alerts} onLocate={locate} onFix={openFix} open={alertsOpen} pending={pending} filter={alertFilter}
            onFilter={setAlertFilter}
           onClose={() => setAlertsOpen(false)}
           onKanban={alert => { const code = promptCardCode(alert.target); const existing = cards.find(card => card.cardCode === code); if (existing) { select({ kind: "card", item: existing }); return; } const draft = draftForTarget(alert.target, ledger.modules, repoPaths, docsPaths, draftTeam, tree.domains); const ticket = promptCard(draft, code); void create(ticket.title, ticket.acceptanceCriteria, ticket); }} /> }} />
    {(loadError || saveError || connection === "local" || hasLocalCards) && <div className="readiness-notices">
      {loadError && <p role="alert">Gagal memuat tugas: {loadError}</p>}
      {saveError && <p role="alert">Gagal menyimpan: {saveError} <button type="button" onClick={() => setSaveError("")}>Tutup</button></p>}
      {(connection === "local" || hasLocalCards) && <p role="status">{connection === "local" ? "Perubahan tugas hanya tersimpan di peramban ini dan belum tersinkron ke Supabase." : "Ada perubahan tugas yang hanya tersimpan di peramban ini dan belum tersinkron ke Supabase."}</p>}
    </div>}
    <div className="dev-os-frame" data-collapsed={collapsed}>
      <div className="dev-os-main" data-view={view}>
        <details className="dev-os-guide">
          <summary>Cara baca tampilan ini</summary>
          <p>Skor jujur memperhitungkan penghambat dan batas tahap. Bukti fitur mencakup tampilan, server, data/RLS, deploy, dan tes.</p>
        </details>
        {view === "summary" && <SummaryView data={data} cards={cards} reports={reports} alerts={alerts} query={query}
          onLocate={locate} onFix={openFix} onView={changeView} onCopy={copy} />}
        {view === "tree" && <FeatureTreeView key={location?.revision} roots={tree.domains} query={query} selection={selection}
          revealId={reveal?.kind === "feature" ? reveal.item.id : undefined} onSelect={select} onFix={openFix} />}
        {view === "graph" && <PipeGraphView key={location?.revision} graphs={graphs} query={query} selectedId={selection?.kind === "pipe" ? selection.item.id : undefined}
          reveal={reveal?.kind === "pipe"} initialMode={selection?.kind === "pipe" && !graphs.business.some(chain => chain.id === selection.item.id) ? "technical" : "business"}
          onSelect={item => select({ kind: "pipe", item })} onFix={openFix} onCopy={copy} pending={pending} connections={graphs.connections} onKanban={(connection, artboardId) => {
            const board = appArtboards.find(item => item.id === (artboardId ?? connection?.from));
            const id = connection?.id ?? board?.id ?? "modul";
            const title = connection?.title ?? board?.title ?? "Modul";
            const targetPaths = [...new Set(connection?.paths ?? [])].filter(path => repoPaths.has(path) && isWritablePath(path)).slice(0, 48);
            return create(title, [], { cardCode: `canvas-${id}`, featureNodeId: `canvas-${id}`, moduleCode: board?.moduleCode ?? "08", layer: "product", title, description: connection?.evidence ?? `Inspeksi modul ${board?.title ?? "aplikasi"}`, acceptanceCriteria: [], targetPaths, docPaths: [], columnStatus: "mvp_target", assignedTeam: draftTeam, priority: "P1_MVP", agentExecutionPrompt: "" });
          }} />}
        {view === "kanban" && <KanbanBoardView key={location?.revision} cards={cards} query={query} pending={pending} onCreate={create}
          reveal={reveal?.kind === "card"} onFix={openFix}
          selectedCode={selection?.kind === "card" ? selection.item.cardCode : undefined}
          onSelect={item => select({ kind: "card", item })}
          onMove={(card, columnStatus) => { void persist(cardUpdate(card, { columnStatus }), "Status kartu diperbarui", card); }}
          notice={saveError || toast} />}
        {view === "docs" && <DocsLibraryView docs={docs} query={query}
          selectedPath={selection?.kind === "doc" ? selection.item.path : undefined}
          onSelect={selectDoc} onCopy={copy} />}
      </div>
      <InspectorDrawer selection={selection} collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)} modules={ledger.modules}
        documents={docs} paths={repoPaths} team={selection?.kind === "card" ? selection.item.assignedTeam : draftTeam} pending={pending}
        onDoc={openDoc} onCopy={copy} onAssign={assign} onSendToKanban={sendToKanban} onFix={openFix}
        onCriteria={(card: KanbanCard, acceptanceCriteria) => {
          if (acceptanceCriteria.length > 48 || acceptanceCriteria.some(item => item.length > 2000)) {
            setToast("Maksimal 48 kriteria, masing-masing hingga 2.000 karakter.");
            return;
          }
          void persist(cardUpdate(card, { acceptanceCriteria }), "Kriteria kartu disimpan", card);
        }} />
    </div>
    <div className="dev-os-toast" role="status" hidden={!toast}>{toast}</div>
    {fix && <FixPromptModal initial={fix.initial} repoPaths={repoPaths} docsPaths={docsPaths} onClose={() => setFix(undefined)} onSave={saveFix} />}
  </section>;
}
