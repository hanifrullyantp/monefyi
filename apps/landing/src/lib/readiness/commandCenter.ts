import readinessRaw from "@/data/froyek-readiness.generated.json";
import docsBundleRaw from "@/data/froyek-docs-bundle.generated.json";
import workspaceRaw from "@/data/froyek-workspace.generated.json";
import featureTreeRaw from "@/data/froyek-feature-tree.generated.json";
import systemIndexRaw from "@/data/froyek-system-index.generated.json";
import kanbanSnapshotRaw from "@/data/froyek-kanban-snapshot.generated.json";
import type { BundledDocItem } from "@/components/admin/ReadinessDocViewerModal";
import { computeWorkspaceIntegration, type FroyekWorkspace } from "@/lib/readiness/workspaceSummary";

export type Severity = "KRITIS" | "TINGGI" | "SEDANG" | "RENDAH";
export type ModuleStatus = "SIAP_PAKAI" | "SIAP_TERBATAS" | "INDIKATIF_BETA" | "BELUM_LAYAK";
export type RelationKind = "flow" | "sync_2way" | "feedback" | "foundation";
export type LayerId = "L0" | "L1" | "L2" | "L3" | "L4";
export type KanbanStatus = "backlog" | "planned" | "in_progress" | "needs_audit" | "human_gate" | "done";

export interface ReadinessModule {
  id: string; code: string; stageGroup: string; name: string; shortName: string; domainRoute: string;
  repoPaths: string[]; docPath: string; contextualDocs?: Array<{ path: string; title: string; category: string }>;
  score: number; rawScore: number; targetScore: number; status: ModuleStatus; honestSummary: string; capReason?: string | null;
  subScores?: { stabilitas: number; akurasiData: number; kelengkapanFitur: number; keamananDeploy: number; pengujianOtomatis: number };
  doneItems: Array<{ id: string; title: string; evidence: string }>;
  remainingItems: Array<{ id: string; severity: Severity; title: string; impact: string; nextAction: string }>;
  agentHistory?: Array<{ date: string; agent: string; summary: string; scoreAfter: number }>;
}
export interface ReadinessLedger {
  updatedAt: string; updatedBy: string; stageGroups?: Array<{ id: string; title: string; layout: "grid" | "banner" }>;
  relations?: Array<{ id: string; from: string; to: string; kind: RelationKind; label: string; protocol?: string; description?: string }>;
  globalDocs?: Array<{ path: string; title: string; category: string }>;
  changelog?: Array<{ date: string; moduleCode: string; agent: string; summary: string; scoreAfter: number }>;
  overall: { score: number; rawWeightedScore: number; targetScore: number; verdictLabel: string; honestSummary: string; totalDone: number; totalRemaining: number; criticalBlockers: number; capReason?: string | null };
  modules: ReadinessModule[];
}
export interface WorkspaceDataset { layers: Array<{ id: "L1" | "L2" | "L3" | "L4"; label: string; short: string; description: string }>; integrationArrows: Array<{ id: string; alur: string; dari: string; ke: string; status: "SIAP" | "SEBAGIAN" | "BELUM_RUSAK" | "BELUM_DICEK"; prioritas: "P0" | "P1" | "P2" | "P3"; lapisan: "L1" | "L2" | "L3" | "L4"; ringkas: string; kekurangan: string; langkahPerbaikan: string }>; backlogItems?: Array<{ id: string; track: string; priority: string; title: string; moduleCode: string; layer: "L1" | "L2" | "L3" | "L4"; impact: string; problem: string; files: string[]; definitionOfDone: string[]; testCommands: string[] }>; }
export interface FeatureNode { id: string; level: LayerId; name: string; moduleCode?: string; score?: number; rawScore?: number; capReason?: string | null; mvpTarget?: string; checks?: string[]; codePaths?: string[]; docPaths?: string[]; evidence?: Array<{ kind: string; path: string; status: string }>; children?: FeatureNode[]; layerScores?: Record<string, { score: number }> }
export interface GraphRelation { id: string; from: string; to: string; kind: string; label: string; protocol?: string; description?: string; status?: string; missingEndpoints?: string[]; missingDeclaredPaths?: string[]; }
export interface GraphModule { id: string; code: string; name: string; roots?: string[]; counts?: { files: number; routes: number; connections: number; documents: number; tests: number }; paths?: { routes?: string[]; routeEntries?: unknown[] }; }
export interface KanbanCard { id: string; cardCode?: string; featureNodeId?: string; moduleCode: string; layer: string; title: string; description: string; acceptanceCriteria: string[]; targetPaths: string[]; docPaths: string[]; columnStatus: KanbanStatus; assignedTeam: string; assigneeName?: string; priority: string; agentExecutionPrompt: string; lastAgentSummary?: string; sortOrder?: number; }

export const DATA = readinessRaw as ReadinessLedger;
export const WORKSPACE = workspaceRaw as unknown as WorkspaceDataset;
export const INTEGRATION = computeWorkspaceIntegration(WORKSPACE as unknown as FroyekWorkspace);
const criticalBlockerIds = DATA.modules.flatMap((module) => module.remainingItems.filter((item) => item.severity === "KRITIS").map((item) => item.id));
DATA.overall.honestSummary = `${DATA.overall.honestSummary} Skor Ekosistem Jujur ${DATA.overall.score}/100. Kesiapan Sambungan End-to-End ${INTEGRATION.siap}/${INTEGRATION.total} SIAP, ${INTEGRATION.persentaseSiap}%, Alur terlemah ${INTEGRATION.bottleneckFlow}. Blocker KRITIS: ${criticalBlockerIds.join(" · ")}.`;
export const DOCS_BUNDLE = docsBundleRaw as { docs: BundledDocItem[] };
export const FEATURE_TREE = featureTreeRaw as { domains: FeatureNode[]; layerMatrix: Record<LayerId, string> };
export const SYSTEM_INDEX = systemIndexRaw as unknown as { modules: GraphModule[]; relations: GraphRelation[]; brokenConnections?: GraphRelation[] };
// The canonical snapshot is copied by readiness sync when available. The component falls back to remainingItems otherwise.
export const KANBAN = kanbanSnapshotRaw as { cards: KanbanCard[] };

export function allFeatureNodes(nodes: FeatureNode[] = FEATURE_TREE.domains): FeatureNode[] {
  return nodes.flatMap((node) => [node, ...allFeatureNodes(node.children ?? [])]);
}

export function featureAtomsForModule(code: string): FeatureNode[] {
  return allFeatureNodes().filter((node) => node.level === "L4" && node.id.startsWith(`${code}.`));
}

export const AGENT_BOOTSTRAP_PROMPT = `WAJIB READ-FIRST & UPDATE-AFTER (AGENTS.md):
1. Sebelum coding: baca data/readiness/froyek-readiness.json dan docs/readiness/modules/*.md yang relevan.
2. Jika membuat fitur, relasi, atau dokumen baru: perbarui modules[], relations[], atau contextualDocs[] sesuai aturan.
3. Setelah selesai dan terverifikasi: update readiness secara jujur, lalu jalankan:
   node scripts/sync-readiness.mjs && node scripts/sync-readiness.mjs --check`;

export function collectDocs(): Array<{ path: string; title: string; category: string; moduleCodes: string[] }> {
  const docs = new Map<string, { path: string; title: string; category: string; moduleCodes: string[] }>();
  for (const doc of DATA.globalDocs ?? []) docs.set(doc.path, { ...doc, moduleCodes: [] });
  for (const mod of DATA.modules) for (const ref of mod.contextualDocs?.length ? mod.contextualDocs : [{ path: mod.docPath, title: `Dokumen Modul ${mod.code}`, category: "modul" }]) {
    const current = docs.get(ref.path);
    if (current) { if (!current.moduleCodes.includes(mod.code)) current.moduleCodes.push(mod.code); }
    else docs.set(ref.path, { ...ref, moduleCodes: [mod.code] });
  }
  return [...docs.values()];
}
export function moduleForCode(code: string): ReadinessModule | undefined { return DATA.modules.find((module) => module.code === code || module.id.startsWith(`${code}-`)); }
export function layerForModule(module: ReadinessModule): LayerId { if (module.code === "07") return "L0"; if (module.score >= 90) return "L4"; if (module.score >= 80) return "L3"; if (module.score >= 65) return "L2"; return "L1"; }
export function docFallback(path: string, title: string, category: string): BundledDocItem { return { path, title, category, moduleIds: [], exists: false, lineCount: 0, sizeBytes: 0, content: `Dokumen \`${path}\` belum dibundel atau belum tersedia di branch aktif.` }; }
