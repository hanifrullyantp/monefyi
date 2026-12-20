export type IntegrationArrowStatus = "SIAP" | "SEBAGIAN" | "BELUM_RUSAK" | "BELUM_DICEK";
export type IntegrationFlow = "A" | "B" | "C" | "D" | "E";

export interface IntegrationArrow {
  id: string;
  alur: IntegrationFlow;
  dari: string;
  ke: string;
  status: IntegrationArrowStatus;
  prioritas: string;
  tanggalCek: string;
  lapisan: string;
  ringkas: string;
  bukti: string;
  kekurangan: string;
  langkahPerbaikan: string;
  statusDeploy: string;
}

export interface WorkspaceDriftItem {
  id: string;
  moduleCode: string;
  title: string;
  layer: string;
  severity: string;
  status: string;
  action: string;
  evidence: string;
}

export interface WorkspaceGapItem {
  id: string;
  category: string;
  severity: string;
  moduleCode: string;
  layer: string;
  title: string;
  detail: string;
  evidence: string;
  impact: string;
  fix: string;
}

export interface WorkspaceReadyNowItem {
  id: string;
  skenario: string;
  verdict: string;
  verdictLabel: string;
  layer: string;
  alasan: string;
  syarat: string[];
}

export interface WorkspaceBacklogItem {
  id: string;
  track: string;
  priority: string;
  title: string;
  moduleCode: string;
  layer: string;
}

export interface FroyekWorkspace {
  schemaVersion: number;
  updatedAt: string;
  preparedBy?: string;
  integrationArrows: IntegrationArrow[];
  driftItems: WorkspaceDriftItem[];
  gapItems: WorkspaceGapItem[];
  readyNowMatrix: WorkspaceReadyNowItem[];
  backlogItems: WorkspaceBacklogItem[];
}

export const INTEGRATION_FLOW_META: ReadonlyArray<{ id: IntegrationFlow; title: string }> = [
  { id: "A", title: "Alur A — RAB Rumah ke Proyek & Laporan Bisnis" },
  { id: "B", title: "Alur B — Studio 3D Rumah ke RAB & Proyek" },
  { id: "C", title: "Alur C — Estimator ke 3D Kitchen Set & Proyek" },
  { id: "D", title: "Alur D — Keuangan Satu Sumber Kebenaran (Ledger)" },
  { id: "E", title: "Alur E — Agen AI, SDM, Purchasing, Channel, PDF, Pembayaran & Akuisisi" },
];

const FLOWS: IntegrationFlow[] = ["A", "B", "C", "D", "E"];

export interface IntegrationFlowSummary {
  flow: IntegrationFlow;
  title: string;
  total: number;
  siap: number;
  sebagian: number;
  belumRusak: number;
  belumDicek: number;
  persentaseSiap: number;
}

export interface WorkspaceIntegrationSummary {
  total: number;
  siap: number;
  sebagian: number;
  belumRusak: number;
  belumDicek: number;
  persentaseSiap: number;
  byFlow: IntegrationFlowSummary[];
  bottleneckFlow: IntegrationFlow;
  bottleneckTitle: string;
  bottleneckScore: number;
  latestArrowCheck: string;
  driftTotal: number;
  driftCritical: number;
  gapTotal: number;
  gapCritical: number;
  backlogTotal: number;
  readyNowTotal: number;
  readyNow: WorkspaceReadyNowItem[];
}

function summarizeFlow(flow: IntegrationFlow, items: readonly IntegrationArrow[]): IntegrationFlowSummary {
  const total = items.length;
  const siap = items.filter((a) => a.status === "SIAP").length;
  const persentaseSiap = total > 0 ? Math.round((siap / total) * 1000) / 10 : 0;
  return {
    flow,
    title: INTEGRATION_FLOW_META.find((f) => f.id === flow)?.title ?? `Alur ${flow}`,
    total,
    siap,
    sebagian: items.filter((a) => a.status === "SEBAGIAN").length,
    belumRusak: items.filter((a) => a.status === "BELUM_RUSAK").length,
    belumDicek: items.filter((a) => a.status === "BELUM_DICEK").length,
    persentaseSiap,
  };
}

/**
 * Ringkasan kesiapan sambungan end-to-end dari dataset kanonik `data/readiness/froyek-workspace.json`.
 * Rumus sama dengan `computeIntegrationSummary` di apps/web agar angka kedua permukaan admin identik.
 */
export function computeWorkspaceIntegration(workspace: FroyekWorkspace): WorkspaceIntegrationSummary {
  const arrows = workspace.integrationArrows || [];
  const byFlow = FLOWS.map((flow) => summarizeFlow(flow, arrows.filter((a) => a.alur === flow)));
  const weakest = byFlow.reduce((min, cur) => {
    if (cur.persentaseSiap < min.persentaseSiap) return cur;
    if (cur.persentaseSiap === min.persentaseSiap && cur.total > min.total) return cur;
    return min;
  }, byFlow[0]);
  const total = arrows.length;
  const siap = arrows.filter((a) => a.status === "SIAP").length;
  const latestArrowCheck =
    arrows
      .map((a) => a.tanggalCek)
      .sort()
      .slice(-1)[0] || workspace.updatedAt;

  return {
    total,
    siap,
    sebagian: arrows.filter((a) => a.status === "SEBAGIAN").length,
    belumRusak: arrows.filter((a) => a.status === "BELUM_RUSAK").length,
    belumDicek: arrows.filter((a) => a.status === "BELUM_DICEK").length,
    persentaseSiap: total > 0 ? Math.round((siap / total) * 1000) / 10 : 0,
    byFlow,
    bottleneckFlow: weakest?.flow ?? "A",
    bottleneckTitle: weakest?.title ?? INTEGRATION_FLOW_META[0].title,
    bottleneckScore: weakest?.persentaseSiap ?? 0,
    latestArrowCheck,
    driftTotal: (workspace.driftItems || []).length,
    driftCritical: (workspace.driftItems || []).filter((d) => d.severity === "KRITIS").length,
    gapTotal: (workspace.gapItems || []).length,
    gapCritical: (workspace.gapItems || []).filter((g) => g.severity === "KRITIS").length,
    backlogTotal: (workspace.backlogItems || []).length,
    readyNowTotal: (workspace.readyNowMatrix || []).length,
    readyNow: workspace.readyNowMatrix || [],
  };
}
