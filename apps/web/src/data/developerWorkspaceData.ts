import workspaceRaw from '@froyek-workspace';
import type { ReadinessLedger, ReadinessModule } from '../components/admin/AdminHelicopterReadinessTab';

export type LayerId = 'L1' | 'L2' | 'L3' | 'L4';
export type IntegrationFlow = 'A' | 'B' | 'C' | 'D' | 'E';
export type IntegrationStatus = 'SIAP' | 'SEBAGIAN' | 'BELUM_RUSAK' | 'BELUM_DICEK';
export type IntegrationPriority = 'P0' | 'P1' | 'P2' | 'P3';
export type GapSeverity = 'KRITIS' | 'TINGGI' | 'SEDANG' | 'RENDAH';
export type DriftSeverity = 'P0' | 'KRITIS' | 'TINGGI' | 'SEDANG' | 'RENDAH';

export interface TruthLayer {
  id: LayerId;
  label: string;
  short: string;
  description: string;
  tone: string;
}

export interface IntegrationArrow {
  id: string;
  alur: IntegrationFlow;
  dari: string;
  ke: string;
  status: IntegrationStatus;
  prioritas: IntegrationPriority;
  tanggalCek: string;
  lapisan: LayerId;
  ringkas: string;
  bukti: string;
  kekurangan: string;
  langkahPerbaikan: string;
  statusDeploy: string;
}

export interface FlowMeta {
  id: IntegrationFlow;
  title: string;
  subtitle: string;
}

export interface DriftItem {
  id: string;
  moduleCode: string;
  title: string;
  layer: LayerId;
  severity: DriftSeverity;
  status: string;
  action: string;
  evidence: string;
}

export interface ReadyNowItem {
  id: string;
  skenario: string;
  verdict: string;
  verdictLabel: string;
  layer: LayerId;
  alasan: string;
  syarat: string[];
}

export interface BacklogTrack {
  id: 'A' | 'B' | 'C' | 'D';
  name: string;
  description: string;
  tone: string;
}

export interface WorkspaceBacklogItem {
  id: string;
  track: 'A' | 'B' | 'C' | 'D';
  priority: IntegrationPriority;
  title: string;
  moduleCode: string;
  arrowIds: string[];
  layer: LayerId;
  impact: string;
  problem: string;
  files: string[];
  definitionOfDone: string[];
  testCommands: string[];
}

export interface GapCategory {
  id: string;
  label: string;
  description: string;
}

export interface GapItem {
  id: string;
  category: string;
  severity: GapSeverity;
  moduleCode: string;
  layer: LayerId;
  title: string;
  detail: string;
  evidence: string;
  impact: string;
  fix: string;
}

export interface WorkflowStage {
  id: string;
  order: number;
  code: string;
  title: string;
  subtitle: string;
  moduleCodes: string[];
}

export interface NodeTechnical {
  route?: string;
  files?: string[];
  mechanism?: string;
  tables?: string[];
  tests?: string[];
}

export interface WorkflowNode {
  id: string;
  stageId: string;
  title: string;
  moduleCode: string;
  status: IntegrationStatus | 'PUTUS';
  lapisan: LayerId;
  human: string;
  technical: NodeTechnical;
  gap: string;
  fix: string;
  arrowIds: string[];
}

export interface WorkflowEdge {
  id: string;
  from: string;
  to: string;
  arrowId?: string | null;
  label?: string;
}

export interface TraceStep {
  nodeId: string;
  arrowId?: string | null;
  title: string;
  narration: string;
  statusNote: string;
}

export interface TraceScenario {
  id: string;
  title: string;
  route: string;
  description: string;
  steps: TraceStep[];
}

export interface WorkspaceDataset {
  schemaVersion: number;
  updatedAt: string;
  preparedBy: string;
  layers: TruthLayer[];
  integrationArrows: IntegrationArrow[];
  driftItems: DriftItem[];
  readyNowMatrix: ReadyNowItem[];
  backlogTracks: BacklogTrack[];
  backlogItems: WorkspaceBacklogItem[];
  gapCategories: GapCategory[];
  gapItems: GapItem[];
  workflowStages: WorkflowStage[];
  workflowNodes: WorkflowNode[];
  workflowEdges: WorkflowEdge[];
  traceScenarios: TraceScenario[];
}

export const WORKSPACE = workspaceRaw as unknown as WorkspaceDataset;

export const TRUTH_LAYERS = WORKSPACE.layers;
export const INTEGRATION_ARROWS: readonly IntegrationArrow[] = WORKSPACE.integrationArrows;
export const DRIFT_ITEMS = WORKSPACE.driftItems;
export const READY_NOW_MATRIX = WORKSPACE.readyNowMatrix;
export const BACKLOG_TRACKS = WORKSPACE.backlogTracks;
export const BACKLOG_ITEMS = WORKSPACE.backlogItems;
export const GAP_CATEGORIES = WORKSPACE.gapCategories;
export const GAP_ITEMS = WORKSPACE.gapItems;
export const WORKFLOW_STAGES = [...WORKSPACE.workflowStages].sort((a, b) => a.order - b.order);
export const WORKFLOW_NODES = WORKSPACE.workflowNodes;
export const WORKFLOW_EDGES = WORKSPACE.workflowEdges;
export const TRACE_SCENARIOS = WORKSPACE.traceScenarios;

export const INTEGRATION_FLOW_META: readonly FlowMeta[] = [
  {
    id: 'A',
    title: 'Alur A — RAB Rumah ke Proyek & Laporan Bisnis',
    subtitle: 'RAB Rumah → 3D Rumah → Jadikan Proyek → RAP → Realisasi → Analisa → Tutup Proyek → Keuangan Bisnis',
  },
  {
    id: 'B',
    title: 'Alur B — Studio 3D Rumah ke RAB & Proyek',
    subtitle: '3D Rumah → Auto RAB Live → Jadikan Proyek & Hilir Proyek',
  },
  {
    id: 'C',
    title: 'Alur C — Estimator ke 3D Kitchen Set & Proyek',
    subtitle: 'Estimator → 3D Kitchen Set → Jadikan Proyek & Hilir Proyek',
  },
  {
    id: 'D',
    title: 'Alur D — Keuangan Satu Sumber Kebenaran (Ledger)',
    subtitle: 'Biaya, Pemasukan, Opex, Transfer, Payroll, Bon, Hutang, Piutang, Stok/Aset, Immutability, & View Proyek',
  },
  {
    id: 'E',
    title: 'Alur E — Agen AI, SDM, Purchasing, Channel, PDF, Pembayaran & Akuisisi',
    subtitle: 'Agen AI, Absensi → Payroll, Purchasing → Stok/Hutang, Channel, PDF, Mayar, dan Form froyek.com',
  },
] as const;

export interface IntegrationFlowSummary {
  flow: IntegrationFlow;
  total: number;
  siap: number;
  sebagian: number;
  belumRusak: number;
  belumDicek: number;
  persentaseSiap: number;
}

export interface IntegrationSummary {
  total: number;
  siap: number;
  sebagian: number;
  belumRusak: number;
  belumDicek: number;
  persentaseSiap: number;
  byFlow: Record<IntegrationFlow, IntegrationFlowSummary>;
}

function summarizeSlice(flow: IntegrationFlow, items: readonly IntegrationArrow[]): IntegrationFlowSummary {
  const total = items.length;
  const siap = items.filter((a) => a.status === 'SIAP').length;
  const sebagian = items.filter((a) => a.status === 'SEBAGIAN').length;
  const belumRusak = items.filter((a) => a.status === 'BELUM_RUSAK').length;
  const belumDicek = items.filter((a) => a.status === 'BELUM_DICEK').length;
  const persentaseSiap = total > 0 ? Math.round((siap / total) * 1000) / 10 : 0;
  return { flow, total, siap, sebagian, belumRusak, belumDicek, persentaseSiap };
}

/** Menghitung ringkasan status dan persentase kesiapan secara otomatis dari daftar panah integrasi. */
export function computeIntegrationSummary(
  arrows: readonly IntegrationArrow[] = INTEGRATION_ARROWS,
): IntegrationSummary {
  const flows: IntegrationFlow[] = ['A', 'B', 'C', 'D', 'E'];
  const byFlow = {} as Record<IntegrationFlow, IntegrationFlowSummary>;
  for (const flow of flows) {
    byFlow[flow] = summarizeSlice(
      flow,
      arrows.filter((a) => a.alur === flow),
    );
  }

  const total = arrows.length;
  const siap = arrows.filter((a) => a.status === 'SIAP').length;
  const sebagian = arrows.filter((a) => a.status === 'SEBAGIAN').length;
  const belumRusak = arrows.filter((a) => a.status === 'BELUM_RUSAK').length;
  const belumDicek = arrows.filter((a) => a.status === 'BELUM_DICEK').length;
  const persentaseSiap = total > 0 ? Math.round((siap / total) * 1000) / 10 : 0;

  return { total, siap, sebagian, belumRusak, belumDicek, persentaseSiap, byFlow };
}

export interface WorkspaceSnapshot {
  moduleScore: number;
  rawWeightedScore: number;
  targetScore: number;
  verdictCode: string;
  verdictLabel: string;
  capReason: string | null;
  criticalBlockers: number;
  integration: IntegrationSummary;
  bottleneckFlow: IntegrationFlow;
  bottleneckFlowTitle: string;
  bottleneckScore: number;
  driftTotal: number;
  driftByLayer: Record<string, number>;
  driftBySeverity: Record<string, number>;
  backlogTotal: number;
  backlogByTrack: Record<string, number>;
  backlogByPriority: Record<string, number>;
  gapTotal: number;
  gapByCategory: Record<string, number>;
  gapBySeverity: Record<string, number>;
  readyNowTotal: number;
  stageTotal: number;
  nodeTotal: number;
  edgeTotal: number;
  scenarioTotal: number;
  latestArrowCheck: string;
  workspaceUpdatedAt: string;
}

function countBy<T>(items: readonly T[], pick: (item: T) => string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of items) {
    const key = pick(item);
    out[key] = (out[key] || 0) + 1;
  }
  return out;
}

export function computeWorkspaceSnapshot(ledger: ReadinessLedger): WorkspaceSnapshot {
  const integration = computeIntegrationSummary(INTEGRATION_ARROWS);
  const flows = Object.values(integration.byFlow);
  const weakest =
    flows.length > 0
      ? flows.reduce((min, cur) => {
          if (cur.persentaseSiap < min.persentaseSiap) return cur;
          if (cur.persentaseSiap === min.persentaseSiap && cur.total > min.total) return cur;
          return min;
        }, flows[0])
      : null;
  const flowMeta = INTEGRATION_FLOW_META.find((f) => f.id === weakest?.flow);
  const latestArrowCheck = INTEGRATION_ARROWS.map((a) => a.tanggalCek).sort().slice(-1)[0] || WORKSPACE.updatedAt;

  return {
    moduleScore: ledger.overall.score,
    rawWeightedScore: ledger.overall.rawWeightedScore,
    targetScore: ledger.overall.targetScore,
    verdictCode: ledger.overall.verdictCode,
    verdictLabel: ledger.overall.verdictLabel,
    capReason: ledger.overall.capReason ?? null,
    criticalBlockers: ledger.overall.criticalBlockers,
    integration,
    bottleneckFlow: weakest?.flow ?? 'A',
    bottleneckFlowTitle: flowMeta?.title ?? 'Alur A',
    bottleneckScore: weakest?.persentaseSiap ?? 0,
    driftTotal: DRIFT_ITEMS.length,
    driftByLayer: countBy(DRIFT_ITEMS, (d) => d.layer),
    driftBySeverity: countBy(DRIFT_ITEMS, (d) => d.severity),
    backlogTotal: BACKLOG_ITEMS.length,
    backlogByTrack: countBy(BACKLOG_ITEMS, (b) => b.track),
    backlogByPriority: countBy(BACKLOG_ITEMS, (b) => b.priority),
    gapTotal: GAP_ITEMS.length,
    gapByCategory: countBy(GAP_ITEMS, (g) => g.category),
    gapBySeverity: countBy(GAP_ITEMS, (g) => g.severity),
    readyNowTotal: READY_NOW_MATRIX.length,
    stageTotal: WORKFLOW_STAGES.length,
    nodeTotal: WORKFLOW_NODES.length,
    edgeTotal: WORKFLOW_EDGES.length,
    scenarioTotal: TRACE_SCENARIOS.length,
    latestArrowCheck,
    workspaceUpdatedAt: WORKSPACE.updatedAt,
  };
}

export function getModuleForCode(ledger: ReadinessLedger, code: string): ReadinessModule | undefined {
  return ledger.modules.find((m) => m.code === code);
}

export function generateBacklogPrompt(item: WorkspaceBacklogItem, ledger?: ReadinessLedger): string {
  const mod = ledger ? getModuleForCode(ledger, item.moduleCode) : undefined;
  const docPath = mod?.docPath || `docs/readiness/modules/${item.moduleCode}-*.md`;
  const relatedArrowText = item.arrowIds.length
    ? item.arrowIds
        .map((id) => {
          const arrow = INTEGRATION_ARROWS.find((a) => a.id === id);
          return arrow ? `${id} (${arrow.dari} → ${arrow.ke}, ${arrow.status})` : id;
        })
        .join(', ')
    : '-';

  return [
    'WAJIB READ-FIRST (AGENTS.md):',
    '1. Baca data/readiness/froyek-readiness.json (skor jujur, blocker, relations[]).',
    `2. Baca ${docPath} dan dokumen kontekstual modul ${item.moduleCode}.`,
    '3. Baca data/readiness/froyek-workspace.json untuk konteks lintas-modul.',
    '',
    `TUGAS: [${item.priority}] ${item.id} — ${item.title}`,
    `Track: ${item.track} | Modul: ${item.moduleCode}${mod ? ` — ${mod.shortName}` : ''} | Lapisan: ${item.layer}`,
    `Dampak: ${item.impact}`,
    `Panah/alur terkait: ${relatedArrowText}`,
    '',
    'Masalah:',
    item.problem,
    '',
    'File target:',
    ...item.files.map((f) => `- ${f}`),
    '',
    'Kriteria Lulus (Definition of Done):',
    ...item.definitionOfDone.map((d, i) => `${i + 1}. ${d}`),
    '',
    'Perintah uji:',
    ...(item.testCommands.length
      ? item.testCommands.map((c) => `- ${c}`)
      : ['- (belum ada perintah uji tercatat — tambahkan sesuai lingkup perubahan)']),
    '',
    'Aturan penutup:',
    '- Jangan menggelembungkan skor. Perubahan DB/Edge Function yang belum dideploy tetap ditulis di remainingItems.',
    '- Catat perubahan pada changelog[] di data/readiness/froyek-readiness.json (Zero-Drift Readiness Gate).',
    '- Jalankan node scripts/sync-readiness.mjs && node scripts/sync-readiness.mjs --check.',
  ].join('\n');
}

const SECRET_PATTERN =
  /(eyJ[A-Za-z0-9_-]{10,}|sk-[A-Za-z0-9]{10,}|AIza[0-9A-Za-z_-]{10,}|sb_secret_[A-Za-z0-9_-]+|SUPABASE_SERVICE_ROLE_KEY\s*=|service_role\s*[:=])/;

export function exportWorkspaceJson(ledger: ReadinessLedger): string {
  const snap = computeWorkspaceSnapshot(ledger);
  const json = JSON.stringify(
    {
      schemaVersion: WORKSPACE.schemaVersion,
      updatedAt: WORKSPACE.updatedAt,
      source: 'data/readiness/froyek-workspace.json',
      moduleReadiness: {
        score: snap.moduleScore,
        rawWeightedScore: snap.rawWeightedScore,
        targetScore: snap.targetScore,
        verdictCode: snap.verdictCode,
        verdictLabel: snap.verdictLabel,
        capReason: snap.capReason,
        criticalBlockers: snap.criticalBlockers,
        modules: ledger.modules.map((m) => ({
          code: m.code,
          name: m.shortName,
          weight: m.weight,
          score: m.score,
          rawScore: m.rawScore,
          status: m.status,
          capReason: m.capReason,
          criticalBlockers: m.remainingItems.filter((r) => r.severity === 'KRITIS').length,
        })),
      },
      integration: snap.integration,
      bottleneck: { flow: snap.bottleneckFlow, title: snap.bottleneckFlowTitle, score: snap.bottleneckScore },
      driftItems: DRIFT_ITEMS,
      readyNowMatrix: READY_NOW_MATRIX,
      backlog: BACKLOG_ITEMS,
      gaps: GAP_ITEMS,
      workflow: {
        stages: WORKFLOW_STAGES,
        nodes: WORKFLOW_NODES,
        edges: WORKFLOW_EDGES,
        scenarios: TRACE_SCENARIOS,
      },
    },
    null,
    2,
  );
  return SECRET_PATTERN.test(json) ? json.replace(new RegExp(SECRET_PATTERN.source, 'g'), '[REDACTED]') : json;
}

export function exportWorkspaceMarkdown(ledger: ReadinessLedger): string {
  const snap = computeWorkspaceSnapshot(ledger);
  const lines: string[] = [];
  lines.push('# Laporan Engineering Workspace & Readiness — Froyek');
  lines.push('');
  lines.push('- Sumber: data/readiness/froyek-readiness.json + data/readiness/froyek-workspace.json');
  lines.push(`- Diperbarui: ${WORKSPACE.updatedAt} (cek panah terakhir ${snap.latestArrowCheck})`);
  lines.push(
    `- Skor Kesiapan ${ledger.modules.length} Modul: ${snap.moduleScore}/100 (${snap.verdictLabel}), raw ${snap.rawWeightedScore}`,
  );
  lines.push(
    `- Kesehatan Sambungan End-to-End: ${snap.integration.siap}/${snap.integration.total} panah SIAP (${snap.integration.persentaseSiap}%)`,
  );
  lines.push(`- Skor Rantai Terlemah (Bottleneck): ${snap.bottleneckFlow} — ${snap.bottleneckFlowTitle} (${snap.bottleneckScore}%)`);
  lines.push(`- Drift deploy: ${snap.driftTotal} item | Backlog: ${snap.backlogTotal} PR | Gap: ${snap.gapTotal} butir`);
  lines.push('');
  lines.push('## Skor Modul');
  lines.push('| Kode | Modul | Bobot | Skor | Mentah | Status | Blocker Kritis |');
  lines.push('|---|---|---|---|---|---|---|');
  for (const m of ledger.modules) {
    const crit = m.remainingItems.filter((r) => r.severity === 'KRITIS').length;
    lines.push(
      `| ${m.code} | ${m.shortName} | ${Math.round((m.weight || 0) * 100)}% | ${m.score} | ${m.rawScore} | ${m.status} | ${crit} |`,
    );
  }
  lines.push('');
  lines.push('## Status Panah Integrasi');
  lines.push('| Alur | Total | SIAP | SEBAGIAN | BELUM/RUSAK | BELUM DICEK | % SIAP |');
  lines.push('|---|---|---|---|---|---|---|');
  for (const flow of Object.values(snap.integration.byFlow)) {
    lines.push(
      `| ${flow.flow} | ${flow.total} | ${flow.siap} | ${flow.sebagian} | ${flow.belumRusak} | ${flow.belumDicek} | ${flow.persentaseSiap}% |`,
    );
  }
  lines.push('');
  lines.push('## Drift Deploy');
  for (const d of DRIFT_ITEMS) {
    lines.push(`- [${d.layer}/${d.severity}] ${d.id} (${d.moduleCode}) ${d.title} — ${d.action}`);
  }
  lines.push('');
  lines.push('## Matriks Siap Dipakai');
  for (const r of READY_NOW_MATRIX) {
    lines.push(`- [${r.layer}] ${r.skenario}: ${r.verdictLabel}`);
  }
  lines.push('');
  lines.push('## Backlog PR');
  for (const item of BACKLOG_ITEMS) {
    lines.push(`- [${item.priority}/${item.track}] ${item.id} ${item.title} (Modul ${item.moduleCode}, ${item.layer})`);
  }
  lines.push('');
  lines.push('## Gap');
  for (const g of GAP_ITEMS) {
    lines.push(`- [${g.severity}/${g.category}] ${g.id} ${g.title} (Modul ${g.moduleCode})`);
  }
  lines.push('');
  const markdown = lines.join('\n');
  return SECRET_PATTERN.test(markdown)
    ? markdown.replace(new RegExp(SECRET_PATTERN.source, 'g'), '[REDACTED]')
    : markdown;
}
