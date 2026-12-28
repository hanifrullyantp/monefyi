import { useEffect, useMemo, useRef, useState } from "react";
import { Lightbulb } from "lucide-react";
import { isWritablePath, mergeKanbanCards, type AssignedTeam, type KanbanCard, type KanbanCreate, type KanbanPatch } from "../../../../../../packages/dev-os/src/kanban";
import { appArtboards, buildPipeGraphs, indexedPaths } from "../../../../../../packages/dev-os/src/pipeGraph";
import { cardUpdate, type DocumentItem, type Selection } from "../../../../../../packages/dev-os/src/views";
import { getCanonicalReports } from "../../../../../../packages/dev-os/src/client";
import TopTelemetryBar, { guides, type ViewId } from "./TopTelemetryBar";
import AutoReportStream from "./AutoReportStream";
import FeatureTreeView from "./FeatureTreeView";
import PipeGraphView from "./PipeGraphView";
import KanbanBoardView from "./KanbanBoardView";
import DocsLibraryView from "./DocsLibraryView";
import InspectorDrawer from "./InspectorDrawer";
import FixPromptModal from "./FixPromptModal";
import PriorityAlerts from "./PriorityAlerts";
import { buildMasterMvpOrchestratorPrompt, draftForTarget, promptCard, promptCardCode, type FixPromptDraft, type FixTarget, type MasterPromptScope } from "../../../../../../packages/dev-os/src/fixPrompt";
import { buildPriorityAlerts, shouldAutoOpenPriorityAlerts, type PriorityAlert } from "../../../../../../packages/dev-os/src/priorityAlerts";

import type { BundledDocItem } from "../ReadinessDocViewerModal";
import type { ReadinessLedger } from "../AdminHelicopterReadinessTab";
import { FEATURE_TREE as tree } from "../../../data/developerWorkspaceTrackB";
import workspace from "@froyek-workspace";
import rawIndex from "@froyek-system-index";
import snapshotRaw from "@froyek-kanban-snapshot";
import report from "@froyek-dev-report";
import { loadDeveloperActions, loadDeveloperTelemetry, saveDeveloperAction } from "../../../services/developerWorkspaceTrackBService";

const snapshot = snapshotRaw.cards;
const index = rawIndex;
const repoPaths = indexedPaths(index);
const viewBySelection = { feature: "tree", pipe: "graph", card: "kanban", doc: "docs" } as const;

export default function TrackBCommandCenter({ ledger, docs }: {
  ledger: ReadinessLedger;
  docs: BundledDocItem[];
  onOpenDoc: (path: string, title?: string, category?: string) => void;
}) {
  const [view, setView] = useState<ViewId>("tree");
  const [query, setQuery] = useState("");
  const [selections, setSelections] = useState<Partial<Record<ViewId, Selection>>>({});
  const [collapsed, setCollapsed] = useState(true);
  const [promptScope, setPromptScope] = useState<MasterPromptScope>("all");
  const [promptModuleCode, setPromptModuleCode] = useState(ledger.modules[0]?.code ?? "");
  const [draftTeam, setDraftTeam] = useState<AssignedTeam>("unassigned");
  const [cards, setCards] = useState(() => mergeKanbanCards(ledger.modules, snapshot as Parameters<typeof mergeKanbanCards>[1], []));
  const [reports, setReports] = useState(() => getCanonicalReports(report));
  const [connection, setConnection] = useState("Ledger + snapshot");
  const [telemetry, setTelemetry] = useState<Awaited<ReturnType<typeof loadDeveloperTelemetry>>>(null);
  const [toast, setToast] = useState("");
  const [loadError, setLoadError] = useState("");
  const [pending, setPending] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [alertsInteracted, setAlertsInteracted] = useState(false);
  const [alertFilter, setAlertFilter] = useState<"all" | "critical" | "other">("all");
  const [location, setLocation] = useState<{ revision: number; selection: Selection }>();
  const locationRevision = useRef(0);
  const [fix, setFix] = useState<{ initial: FixPromptDraft; code: string; card?: KanbanCard }>();
  const pendingRef = useRef(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const graphs = useMemo(() => buildPipeGraphs({
    arrows: workspace.integrationArrows, workflow: workspace.workflowEdges, workflowNodes: workspace.workflowNodes,
    relations: ledger.relations ?? [], modules: ledger.modules, index,
  }), [ledger]);
  const rawSelection = selections[view];
  const selection = rawSelection?.kind === "card" ?
    { kind: "card" as const, item: cards.find(card => card.cardCode === rawSelection.item.cardCode) ?? rawSelection.item } :
    rawSelection ?? null;
  const alerts = useMemo(() => buildPriorityAlerts({ modules: ledger.modules, roots: tree.domains }, graphs, workspace.driftItems), [ledger, graphs]);
  const promptNodes = graphs.business.flatMap(chain => chain.nodes.map(node => ({ ...node, id: `${chain.id}/${node.id}` })));
  const promptEdges = graphs.business.flatMap(chain => chain.edges.map(edge => ({ ...edge,
    id: `${chain.id}/${edge.id}`, from: `${chain.id}/${edge.from}`, to: `${chain.id}/${edge.to}`,
  })));
  const masterPrompt = useMemo(() => buildMasterMvpOrchestratorPrompt({
    scope: promptScope, moduleCode: promptModuleCode, modules: ledger.modules, nodes: promptNodes, edges: promptEdges,
    cards: cards.map(card => ({ cardCode: card.cardCode, id: card.cardCode, title: card.title, columnStatus: card.columnStatus, moduleCode: card.moduleCode, targetPaths: card.targetPaths })),
  }), [promptScope, promptModuleCode, promptNodes, promptEdges, cards]);

  useEffect(() => {
    if (shouldAutoOpenPriorityAlerts(alerts, alertsInteracted)) setAlertsOpen(true);
  }, [alerts, alertsInteracted]);

  useEffect(() => {
    let active = true;
    loadDeveloperActions().then(result => {
      if (!active) return;
      setCards(result.cards);
      setReports(result.reports);
      setConnection(result.connection === "local" ? "Penyimpanan lokal" : "Supabase");
    }).catch(error => { if (active) setLoadError(error instanceof Error ? error.message : "Gagal memuat Kanban."); });
    loadDeveloperTelemetry().then(result => { if (active && result) setTelemetry(result); }).catch(() => {});
    return () => { active = false; };
  }, []);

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

  function select(next: Selection) {
    const nextView = viewBySelection[next.kind];
    setSelections(previous => ({ ...previous, [nextView]: next }));
    setView(nextView);
    if (typeof window === "undefined" || window.matchMedia("(min-width: 801px)").matches) setCollapsed(false);
    setDraftTeam("unassigned");
  }

  function openDoc(doc: DocumentItem) {
    setQuery("");
    select({ kind: "doc", item: doc });
  }

  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setToast(label + " disalin.");
    } catch {
      setToast(label + " gagal disalin.");
    }
  }

  async function persist(input: KanbanCreate | KanbanPatch, action: string) {
    if (pendingRef.current) return null;
    pendingRef.current = true;
    setPending(true);
    try {
      const result = await saveDeveloperAction(input);
      setCards(previous => [...previous.filter(card => card.cardCode !== result.card.cardCode), result.card]);
      setConnection(result.connection === "local" ? "Penyimpanan lokal" : "Supabase");
      setToast((result.created === false ? "Tiket yang sudah ada dibuka" : action) +
        (result.connection === "local" ? " · lokal." : " · Supabase."));
      return result.card;
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Kartu gagal disimpan.");
      return null;
    } finally {
      pendingRef.current = false;
      setPending(false);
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
    if (!fix || pendingRef.current) throw new Error("Penyimpanan Kanban sedang berlangsung.");
    pendingRef.current = true;
    setPending(true);
    try {
      const { cardCode, featureNodeId, moduleCode, ...changes } = promptCard(draft, fix.code, fix.card);
      const input = fix.card?.updatedAt && (fix.card.source === "supabase" || fix.card.source === "local")
        ? { cardCode, expectedUpdatedAt: fix.card.updatedAt, ...changes }
        : { cardCode, featureNodeId, moduleCode, ...changes };
      const result = await saveDeveloperAction(input, { base: fix.card });
      setCards(previous => [...previous.filter(card => card.cardCode !== result.card.cardCode), result.card]);
      setConnection(result.connection === "local" ? "Penyimpanan lokal" : "Supabase");
      setFix(current => current ? { ...current, card: result.card } : current);
      return result.connection === "local" ? "Prompt tersimpan lokal." : "Prompt tersimpan di Kanban Supabase.";
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }
  function locate(alert: PriorityAlert) {
    const item = alert.target.selection;
    const target = item.kind === "card" ? { kind: "card" as const, item: originalCard(item.item) } : item;
    setQuery("");
    setLocation({ revision: ++locationRevision.current, selection: target });
    select(target);
  }
  const reveal = location?.selection;
  function changeView(next: ViewId) {
    setLocation(undefined);
    setDraftTeam("unassigned");
    setView(next);
  }
  function assign(team: AssignedTeam) {
    if (selection?.kind === "card") void persist(cardUpdate(selection.item, { assignedTeam: team }), "Penanggung jawab disimpan");
    else setDraftTeam(team);
  }
  function onKpi(filter: string) {
    if (filter === "blockers") { setAlertsInteracted(true); setAlertsOpen(true); return; }
    if (filter === "pipeline") { changeView("graph"); return; }
    if (filter === "kanban") { changeView("kanban"); return; }
    if (filter === "docs") { changeView("docs"); return; }
    setQuery(filter === "capped" ? "cap" : "");
    changeView("tree");
  }

  return <section className="dev-os" aria-label="Developer Command Center">
    <TopTelemetryBar overall={ledger.overall} updatedAt={ledger.updatedAt} branch={telemetry?.git.branch} sha={telemetry?.git.sha} report={telemetry?.report}
      environment={telemetry?.deployment?.environment}
      view={view} onView={changeView} query={query} onQuery={setQuery} searchRef={searchRef}
       docsCount={docs.length} connection={connection} collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)}
       onBlockers={() => { setAlertsInteracted(true); setAlertsOpen(true); }}
       kpiSummary={`${workspace.integrationArrows.length} koneksi workspace`}
       kpis={[
         { label: "Skor", value: `${ledger.overall.score}/100`, tone: ledger.overall.capReason ? "amber" : "emerald", onClick: () => onKpi("capped") },
         { label: "Fitur", value: String(tree.domains.length), onClick: () => onKpi("features") },
         { label: "Pipeline", value: String(workspace.integrationArrows.length), onClick: () => onKpi("pipeline") },
         { label: "Kanban", value: String(cards.length), onClick: () => onKpi("kanban") },
         { label: "Kritis", value: String(ledger.overall.criticalBlockers), tone: ledger.overall.criticalBlockers ? "rose" : "emerald", onClick: () => onKpi("blockers") },
       ]}
       prompt={{ text: masterPrompt, scope: promptScope, moduleCode: promptModuleCode, modules: ledger.modules,
         onScope: setPromptScope, onModule: setPromptModuleCode, onCopy: () => void copy(masterPrompt, "Master prompt") }}
       alerts={{ open: alertsOpen, count: alerts.length, onToggle: () => { setAlertsInteracted(true); setAlertsOpen(value => !value); },
          content: <PriorityAlerts alerts={alerts} onLocate={locate} onFix={openFix} open={alertsOpen} pending={pending} filter={alertFilter}
            onFilter={setAlertFilter}
           onToggle={() => { setAlertsInteracted(true); setAlertsOpen(value => !value); }}
           onKanban={alert => { const code = promptCardCode(alert.target); const existing = cards.find(card => card.cardCode === code); if (existing) { select({ kind: "card", item: existing }); return; } const draft = draftForTarget(alert.target, ledger.modules, repoPaths, docsPaths, draftTeam, tree.domains); const ticket = promptCard(draft, code); void create(ticket.title, ticket.acceptanceCriteria, ticket); }} /> }} />
    <div className="dev-os-frame" data-collapsed={collapsed}>
      <main className="dev-os-main">
        <details className="dev-os-guide">
          <summary><Lightbulb size={14} aria-hidden="true" /> Cara baca tampilan ini</summary>
          <p>{guides[view]} Titik bukti mewakili tampilan, server, data/RLS, deploy, dan tes.</p>
        </details>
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
          onMove={(card, columnStatus) => { void persist(cardUpdate(card, { columnStatus }), "Status kartu diperbarui"); }}
          notice={toast} />}
        {view === "docs" && <DocsLibraryView docs={docs} query={query}
          selectedPath={selection?.kind === "doc" ? selection.item.path : undefined}
          onSelect={item => select({ kind: "doc", item })} onCopy={copy} />}
        {loadError && view === "kanban" && <p className="dev-os-load-error" role="status">{loadError}</p>}
        <AutoReportStream reports={reports} onCopy={copy} />
      </main>
      <InspectorDrawer selection={selection} collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)} modules={ledger.modules}
        documents={docs} paths={repoPaths} team={selection?.kind === "card" ? selection.item.assignedTeam : draftTeam} pending={pending}
        onDoc={openDoc} onCopy={copy} onAssign={assign} onSendToKanban={sendToKanban} onFix={openFix}
        onCriteria={(card: KanbanCard, acceptanceCriteria) => {
          if (acceptanceCriteria.length > 48 || acceptanceCriteria.some(item => item.length > 2000)) {
            setToast("Maksimal 48 kriteria, masing-masing hingga 2.000 karakter.");
            return;
          }
          void persist(cardUpdate(card, { acceptanceCriteria }), "Kriteria kartu disimpan");
        }} />
    </div>
    <div className="dev-os-toast" role="status" hidden={!toast}>{toast}</div>
    {fix && <FixPromptModal initial={fix.initial} repoPaths={repoPaths} docsPaths={docsPaths} onClose={() => setFix(undefined)} onSave={saveFix} />}
  </section>;
}
