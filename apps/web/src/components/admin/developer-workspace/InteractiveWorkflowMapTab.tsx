import { useMemo, useState } from 'react';
import { ArrowRight, Download, Image as ImageIcon, RotateCcw } from 'lucide-react';
import { ALUR_KERJA_SVG_DATA_URI } from '../workflowDiagramUri';
import {
  INTEGRATION_ARROWS,
  TRACE_SCENARIOS,
  TRUTH_LAYERS,
  WORKFLOW_EDGES,
  WORKFLOW_NODES,
  WORKFLOW_STAGES,
  type IntegrationArrow,
  type WorkflowEdge,
  type WorkflowNode,
} from '../../../data/developerWorkspaceData';
import {
  Card,
  LayerBadge,
  PriorityBadge,
  SectionTitle,
  StatusBadge,
} from './workspaceUi';

interface InteractiveWorkflowMapTabProps {
  initialScenarioId?: string;
}

export default function InteractiveWorkflowMapTab({ initialScenarioId }: InteractiveWorkflowMapTabProps) {
  const firstScenario = TRACE_SCENARIOS.find((s) => s.id === initialScenarioId) ?? TRACE_SCENARIOS[0];
  const [scenarioId, setScenarioId] = useState<string>(firstScenario?.id ?? '');
  const [activeStepIndex, setActiveStepIndex] = useState<number>(0);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedArrowId, setSelectedArrowId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [showPoster, setShowPoster] = useState(false);

  const activeScenario = TRACE_SCENARIOS.find((s) => s.id === scenarioId) ?? firstScenario;

  const nodeById = useMemo(() => {
    const map = new Map<string, WorkflowNode>();
    for (const n of WORKFLOW_NODES) map.set(n.id, n);
    return map;
  }, []);

  const arrowById = useMemo(() => {
    const map = new Map<string, IntegrationArrow>();
    for (const a of INTEGRATION_ARROWS) map.set(a.id, a);
    return map;
  }, []);

  const edgeById = useMemo(() => {
    const map = new Map<string, WorkflowEdge>();
    for (const e of WORKFLOW_EDGES) map.set(e.id, e);
    return map;
  }, []);

  const scenarioNodeIds = useMemo(() => {
    const set = new Set<string>();
    if (!activeScenario) return set;
    for (const step of activeScenario.steps) set.add(step.nodeId);
    return set;
  }, [activeScenario]);

  const activeStep = activeScenario && activeStepIndex < activeScenario.steps.length ? activeScenario.steps[activeStepIndex] : null;
  const selectedNode = selectedNodeId ? nodeById.get(selectedNodeId) ?? null : null;
  const selectedArrow = selectedArrowId ? arrowById.get(selectedArrowId) ?? null : null;
  const selectedEdge = selectedEdgeId ? edgeById.get(selectedEdgeId) ?? null : null;

  const selectScenario = (id: string) => {
    const sc = TRACE_SCENARIOS.find((s) => s.id === id);
    setScenarioId(id);
    setActiveStepIndex(0);
    setSelectedEdgeId(null);
    if (sc && sc.steps.length > 0) {
      setSelectedNodeId(sc.steps[0].nodeId);
      setSelectedArrowId(sc.steps[0].arrowId ?? null);
    } else {
      setSelectedNodeId(null);
      setSelectedArrowId(null);
    }
  };

  const selectStep = (index: number) => {
    if (!activeScenario) return;
    const step = activeScenario.steps[index];
    if (!step) return;
    setActiveStepIndex(index);
    setSelectedNodeId(step.nodeId);
    setSelectedArrowId(step.arrowId ?? null);
    setSelectedEdgeId(null);
  };

  const resetSelection = () => {
    setSelectedNodeId(null);
    setSelectedArrowId(null);
    setSelectedEdgeId(null);
    setActiveStepIndex(0);
  };

  return (
    <div className="space-y-5">
      <SectionTitle
        title="Peta Alur Kerja Interaktif — Cara Data Benar-Benar Bergerak"
        subtitle={`${WORKFLOW_STAGES.length} tahap ber-swimlane · ${WORKFLOW_NODES.length} node · ${WORKFLOW_EDGES.length} edge · ${TRACE_SCENARIOS.length} skenario. Klik node, panah, atau jalankan skenario untuk melihat penjelasan manusiawi, teknis, bukti, dan titik putusnya. Poster SVG klasik tetap tersedia sebagai opsi sekunder.`}
        right={
          <button
            type="button"
            onClick={resetSelection}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Reset pilihan
          </button>
        }
      />

      <Card className="border-indigo-200 bg-indigo-50/40">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wide text-indigo-900">Skenario telusur</span>
          {TRACE_SCENARIOS.map((sc) => {
            const active = sc.id === activeScenario?.id;
            return (
              <button
                key={sc.id}
                type="button"
                aria-pressed={active}
                onClick={() => selectScenario(sc.id)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'border-indigo-900 bg-indigo-900 text-white'
                    : 'border-indigo-300 bg-white text-indigo-900 hover:bg-indigo-100'
                }`}
              >
                {sc.title}
              </button>
            );
          })}
        </div>

        {activeScenario ? (
          <div className="mt-4 grid gap-3 lg:grid-cols-[1fr_1.3fr]">
            <div className="rounded-xl border border-indigo-200 bg-white p-3">
              <p className="text-[11px] font-bold uppercase tracking-wide text-indigo-700">Rute {activeScenario.route}</p>
              <h3 className="mt-1 text-base font-bold text-slate-900">{activeScenario.title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-slate-700">{activeScenario.description}</p>
            </div>
            <ol className="space-y-1.5">
              {activeScenario.steps.map((step, index) => {
                const active = index === activeStepIndex;
                const node = nodeById.get(step.nodeId);
                return (
                  <li key={`${step.nodeId}-${index}`}>
                    <button
                      type="button"
                      onClick={() => selectStep(index)}
                      aria-current={active ? 'step' : undefined}
                      className={`flex w-full items-start gap-2 rounded-xl border p-2.5 text-left transition ${
                        active ? 'border-indigo-500 bg-white shadow-sm' : 'border-indigo-200/70 bg-white/70 hover:bg-white'
                      }`}
                    >
                      <span
                        className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                          active ? 'bg-indigo-700 text-white' : 'bg-indigo-100 text-indigo-900'
                        }`}
                      >
                        {index + 1}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-bold text-slate-900">
                          {step.title}
                          {node ? (
                            <span className="ml-1 font-medium text-slate-500">· {node.moduleCode} · {node.lapisan}</span>
                          ) : null}
                        </span>
                        <span className="mt-0.5 block text-xs leading-relaxed text-slate-700">{step.narration}</span>
                        <span className="mt-1 block text-[11px] font-semibold text-amber-800">{step.statusNote}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        ) : null}
      </Card>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-4">
          {WORKFLOW_STAGES.map((stage) => {
            const stageNodes = WORKFLOW_NODES.filter((n) => n.stageId === stage.id);
            const stageEdges = WORKFLOW_EDGES.filter((e) => nodeById.get(e.from)?.stageId === stage.id);
            return (
              <section key={stage.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-slate-900 px-1.5 text-xs font-bold text-white">
                        {stage.order}
                      </span>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">{stage.code}</span>
                      <h3 className="text-base font-bold text-slate-900">{stage.title}</h3>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">{stage.subtitle}</p>
                  </div>
                  <span className="shrink-0 text-[11px] font-semibold text-slate-500">
                    {stageNodes.length} node · {stageEdges.length} edge
                  </span>
                </div>

                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {stageNodes.map((node) => {
                    const inScenario = scenarioNodeIds.has(node.id);
                    const selected = selectedNodeId === node.id;
                    return (
                      <button
                        key={node.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          setSelectedNodeId(node.id);
                          setSelectedArrowId(null);
                          setSelectedEdgeId(null);
                        }}
                        className={`min-w-0 rounded-xl border p-3 text-left transition ${
                          selected
                            ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                            : inScenario
                              ? 'border-indigo-400 bg-indigo-50/70 hover:border-indigo-600'
                              : 'border-slate-200 bg-slate-50/60 hover:border-slate-400'
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`text-[11px] font-bold ${selected ? 'text-white' : 'text-slate-600'}`}>
                            {node.id}
                          </span>
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                              selected ? 'bg-white/15 text-white' : 'bg-white text-slate-800 border border-slate-200'
                            }`}
                          >
                            Modul {node.moduleCode}
                          </span>
                          {!selected ? (
                            <>
                              <LayerBadge layer={node.lapisan} />
                              <StatusBadge status={node.status} />
                            </>
                          ) : (
                            <span className="text-[10px] font-semibold text-slate-300">
                              {node.lapisan} · {node.status.replace(/_/g, ' ')}
                            </span>
                          )}
                        </div>
                        <p className={`mt-1.5 text-sm font-bold leading-snug ${selected ? 'text-white' : 'text-slate-900'}`}>
                          {node.title}
                        </p>
                        <p className={`mt-1 line-clamp-2 text-[11px] leading-relaxed ${selected ? 'text-slate-200' : 'text-slate-600'}`}>
                          {node.human}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {stageEdges.length ? (
                  <div className="mt-3 border-t border-slate-100 pt-3">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Panah keluar tahap ini</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {stageEdges.map((edge) => {
                        const arrow = edge.arrowId ? arrowById.get(edge.arrowId) : null;
                        const activeEdge = selectedEdgeId === edge.id || (!!edge.arrowId && selectedArrowId === edge.arrowId);
                        const fromTitle = nodeById.get(edge.from)?.title ?? edge.from;
                        const toTitle = nodeById.get(edge.to)?.title ?? edge.to;
                        return (
                          <button
                            key={edge.id}
                            type="button"
                            aria-pressed={activeEdge}
                            onClick={() => {
                              setSelectedEdgeId(edge.id);
                              setSelectedNodeId(null);
                              setSelectedArrowId(edge.arrowId ?? null);
                            }}
                            className={`inline-flex max-w-full items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left text-[11px] font-semibold transition ${
                              activeEdge ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                            }`}
                          >
                            <span className={activeEdge ? 'text-slate-200' : 'text-slate-500'}>
                              {fromTitle} → {toTitle}
                            </span>
                            <span className={`rounded px-1 py-0.5 text-[10px] font-bold ${activeEdge ? 'bg-white/15 text-white' : 'bg-slate-100 text-slate-800'}`}>
                              {edge.label || arrow?.id || edge.id}
                            </span>
                            {arrow ? <StatusBadge status={arrow.status} /> : null}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </section>
            );
          })}

          <Card>
            <div className="flex flex-wrap items-center gap-2">
              {TRUTH_LAYERS.map((layer) => (
                <span key={layer.id} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-800">
                  <LayerBadge layer={layer.id} /> {layer.label} — {layer.description}
                </span>
              ))}
            </div>
          </Card>

          <details className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <summary className="cursor-pointer text-sm font-bold text-slate-800">
              Poster SVG Klasik (sekunder — tidak dipakai sebagai tampilan utama)
            </summary>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowPoster((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" /> {showPoster ? 'Sembunyikan Poster' : 'Tampilkan Poster'}
              </button>
              <a
                href={ALUR_KERJA_SVG_DATA_URI}
                download="alur-kerja-froyek.svg"
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" /> Unduh SVG
              </a>
            </div>
            {showPoster ? (
              <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-white p-2">
                <img src={ALUR_KERJA_SVG_DATA_URI} alt="Poster alur kerja Froyek (versi klasik)" className="h-auto w-full max-w-full" />
              </div>
            ) : null}
          </details>
        </div>

        <aside className="min-w-0">
          <div className="space-y-4 xl:sticky xl:top-4">
            <Card className="border-slate-300">
              {selectedArrow ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-black text-slate-900">Panah {selectedArrow.id}</span>
                    <StatusBadge status={selectedArrow.status} />
                    <PriorityBadge priority={selectedArrow.prioritas} />
                    <LayerBadge layer={selectedArrow.lapisan} />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-900">
                      {selectedArrow.dari} <ArrowRight className="inline h-3.5 w-3.5" aria-hidden="true" /> {selectedArrow.ke}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-700">{selectedArrow.ringkas}</p>
                  </div>
                  <DetailBlock label="Bukti" value={selectedArrow.bukti} />
                  <DetailBlock label="Kekurangan / titik putus" value={selectedArrow.kekurangan} tone="rose" />
                  <DetailBlock label="Langkah perbaikan" value={selectedArrow.langkahPerbaikan} tone="emerald" />
                  <DetailBlock label="Status deploy" value={selectedArrow.statusDeploy} />
                  <p className="text-[11px] text-slate-500">Tanggal cek: {selectedArrow.tanggalCek} · Alur {selectedArrow.alur}</p>
                </div>
              ) : selectedNode ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-black text-slate-900">Node {selectedNode.id}</span>
                    <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold text-slate-800">Modul {selectedNode.moduleCode}</span>
                    <LayerBadge layer={selectedNode.lapisan} />
                    <StatusBadge status={selectedNode.status} />
                  </div>
                  <div>
                    <h3 className="text-base font-bold leading-snug text-slate-900">{selectedNode.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-slate-700">{selectedNode.human}</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Detail teknis</p>
                    {selectedNode.technical?.route ? (
                      <p className="mt-1 break-all text-xs text-slate-800">
                        <span className="font-semibold">Rute:</span> {selectedNode.technical.route}
                      </p>
                    ) : null}
                    {selectedNode.technical?.mechanism ? (
                      <p className="mt-1 text-xs leading-relaxed text-slate-800">
                        <span className="font-semibold">Mekanisme:</span> {selectedNode.technical.mechanism}
                      </p>
                    ) : null}
                    {selectedNode.technical?.files?.length ? (
                      <div className="mt-1.5">
                        <p className="text-[11px] font-semibold text-slate-600">File:</p>
                        <ul className="mt-0.5 space-y-0.5">
                          {selectedNode.technical.files.map((f) => (
                            <li key={f} className="break-all font-mono text-[11px] text-slate-800">
                              {f}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                    {selectedNode.technical?.tables?.length ? (
                      <div className="mt-1.5">
                        <p className="text-[11px] font-semibold text-slate-600">Tabel / data:</p>
                        <ul className="mt-0.5 list-disc pl-4 text-[11px] text-slate-800">
                          {selectedNode.technical.tables.map((t) => (
                            <li key={t} className="break-all">{t}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                    {selectedNode.technical?.tests?.length ? (
                      <div className="mt-1.5">
                        <p className="text-[11px] font-semibold text-slate-600">Perintah uji:</p>
                        <ul className="mt-0.5 space-y-0.5">
                          {selectedNode.technical.tests.map((t) => (
                            <li key={t} className="break-all font-mono text-[11px] text-slate-800">
                              {t}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                  <DetailBlock label="Gap" value={selectedNode.gap} tone="rose" />
                  <DetailBlock label="Perbaikan" value={selectedNode.fix} tone="emerald" />
                  {selectedNode.arrowIds?.length ? (
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Panah terkait</p>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {selectedNode.arrowIds.map((id) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => {
                              setSelectedArrowId(id);
                              setSelectedEdgeId(null);
                            }}
                            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-slate-800 hover:border-slate-600"
                          >
                            {id}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : selectedEdge ? (
                <div className="space-y-2">
                  <p className="text-sm font-black text-slate-900">Edge {selectedEdge.id}</p>
                  <p className="text-sm font-semibold text-slate-800">
                    {nodeById.get(selectedEdge.from)?.title ?? selectedEdge.from} → {nodeById.get(selectedEdge.to)?.title ?? selectedEdge.to}
                  </p>
                  <p className="text-xs text-slate-600">{selectedEdge.label || 'Tanpa label'}</p>
                  <p className="text-xs text-slate-600">
                    {selectedEdge.arrowId ? `Dirujuk oleh panah ${selectedEdge.arrowId}.` : 'Edge konseptual (belum punya panah integrasi).'}
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <h3 className="text-sm font-bold text-slate-900">Inspektur Node & Panah</h3>
                  <p className="text-xs leading-relaxed text-slate-600">
                    Klik salah satu node (kartu) atau panah (chip) untuk melihat penjelasan manusiawi, detail teknis, bukti,
                    kekurangan, dan langkah perbaikan.
                  </p>
                  {activeStep ? (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                      <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Langkah skenario aktif</p>
                      <p className="mt-1 text-xs font-bold text-slate-900">{activeStep.title}</p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-700">{activeStep.narration}</p>
                    </div>
                  ) : null}
                </div>
              )}
            </Card>

            <Card>
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Ringkasan cakupan peta</p>
              <dl className="mt-2 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg bg-slate-50 p-2">
                  <dt className="text-slate-500">Tahap</dt>
                  <dd className="text-base font-black text-slate-900">{WORKFLOW_STAGES.length}</dd>
                </div>
                <div className="rounded-lg bg-slate-50 p-2">
                  <dt className="text-slate-500">Node</dt>
                  <dd className="text-base font-black text-slate-900">{WORKFLOW_NODES.length}</dd>
                </div>
                <div className="rounded-lg bg-slate-50 p-2">
                  <dt className="text-slate-500">Edge</dt>
                  <dd className="text-base font-black text-slate-900">{WORKFLOW_EDGES.length}</dd>
                </div>
                <div className="rounded-lg bg-slate-50 p-2">
                  <dt className="text-slate-500">Skenario</dt>
                  <dd className="text-base font-black text-slate-900">{TRACE_SCENARIOS.length}</dd>
                </div>
              </dl>
            </Card>
          </div>
        </aside>
      </div>
    </div>
  );
}

function DetailBlock({ label, value, tone = 'slate' }: { label: string; value?: string; tone?: 'slate' | 'rose' | 'emerald' }) {
  if (!value) return null;
  const toneClass =
    tone === 'rose'
      ? 'border-rose-200 bg-rose-50 text-rose-950'
      : tone === 'emerald'
        ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
        : 'border-slate-200 bg-slate-50 text-slate-800';
  return (
    <div className={`rounded-xl border p-2.5 ${toneClass}`}>
      <p className="text-[11px] font-bold uppercase tracking-wide opacity-70">{label}</p>
      <p className="mt-1 text-xs leading-relaxed">{value}</p>
    </div>
  );
}
