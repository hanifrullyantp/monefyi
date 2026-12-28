import type { KanbanCard, KanbanChanges, KanbanCreate, KanbanPatch } from "./kanban";

export const evidenceLayers = [
  ["frontend", "FE"], ["backend", "BE"], ["database", "DB/RLS"],
  ["systemInfra", "DEPLOY"], ["testing", "TEST"],
] as const;

export interface FeatureNode {
  id: string;
  name: string;
  level: "L0" | "L1" | "L2" | "L3" | "L4";
  moduleCode?: string;
  score?: number;
  rawScore?: number;
  capReason?: string | null;
  mvpTarget?: string;
  mvpStatus?: string;
  stage?: string;
  mvpReady?: boolean;
  layerScores?: Record<string, { score: number | null; rawScore?: number | null; capReason?: string | null; criticalBlocker?: boolean }>;
  codePaths?: string[];
  docPaths?: string[];
  evidence?: Array<{ kind?: string; path?: string; status?: string; claim?: string }>;
  checks?: Array<string | { id?: string; title: string; detail?: string; pass?: boolean }>;
  children?: FeatureNode[];
}

export interface DocumentItem {
  path: string;
  title: string;
  category: string;
  moduleIds: string[];
  exists: boolean;
  lineCount: number;
  sizeBytes: number;
  content: string;
}

export interface EvidenceCheck { id: string; title: string; detail?: string; pass: boolean }
export interface LedgerModule {
  id: string;
  code: string;
  shortName: string;
  docPath: string;
  honestSummary: string;
  capReason?: string | null;
  contextualDocs?: Array<{ path: string }>;
  doneItems: Array<{ id: string; title: string; evidence: string }>;
  remainingItems: Array<{ id: string; title: string; severity: string; impact?: string; evidence?: string; nextAction?: string; acceptanceCriteria?: string | string[] }>;
}

export interface SelectionDetails {
  id: string;
  title: string;
  description?: string;
  moduleCode?: string;
  checks: readonly EvidenceCheck[];
  codePaths: readonly string[];
  docPaths: readonly string[];
}
export interface PipeNode { id: string; label: string; column: number; detail?: string; path?: string }
export type PipeStatus = "SIAP" | "SEBAGIAN" | "BELUM NYAMBUNG" | "BELUM DICEK";
export interface PipeEdge { id: string; from: string; to: string; status: PipeStatus; both?: boolean; mechanism?: string; missing?: string }
export interface PipeChain extends SelectionDetails {
  group: string;
  sourceStatus?: string;
  impact?: string;
  nextAction?: string;
  status: PipeStatus;
  nodes: PipeNode[];
  edges: PipeEdge[];
}
export type Selection =
  | { kind: "feature"; item: FeatureNode; moduleCode: string }
  | { kind: "pipe"; item: PipeChain }
  | { kind: "card"; item: KanbanCard }
  | { kind: "doc"; item: DocumentItem };

export function matchesText(queries: readonly string[], values: readonly (string | undefined)[]): boolean {
  const haystack = values.join(" ").toLocaleLowerCase();
  return queries.every(query => haystack.includes(query.trim().toLocaleLowerCase()));
}

export function getVisibleFeatureRows(
  roots: readonly FeatureNode[],
  filters: { queries: readonly string[]; status?: "capped" | "ready" },
  expandedIds: ReadonlySet<string>,
) {
  const filtering = Boolean(filters.status || filters.queries.some(query => query.trim()));
  function walk(node: FeatureNode, depth: number, inheritedCode: string): Array<{
    node: FeatureNode; depth: number; moduleCode: string; expanded: boolean;
  }> {
    const moduleCode = node.moduleCode ?? inheritedCode;
    const expanded = filtering || expandedIds.has(node.id);
    const descendants = expanded ? (node.children ?? []).flatMap(child => walk(child, depth + 1, moduleCode)) : [];
    const statusMatches = filters.status === "capped" ? Boolean(node.capReason) :
      filters.status === "ready" ? node.mvpReady === true : true;
    const matches = statusMatches && matchesText(filters.queries, [
      node.name, node.id, node.level, node.capReason ?? undefined, node.mvpTarget, node.mvpStatus,
      ...(node.codePaths ?? []), ...(node.docPaths ?? []),
    ]);
    return filtering && !matches && !descendants.length ? [] : [{ node, depth, moduleCode, expanded }, ...descendants];
  }
  return roots.flatMap(root => walk(root, 0, ""));
}

export function getActivePipeNodes(chain?: Pick<PipeChain, "nodes" | "edges">): ReadonlySet<string> {
  return new Set(chain?.edges.flatMap(edge => [edge.from, edge.to]) ?? []);
}

export function getQuickPipeChains(mode: "business" | "technical", chains: readonly PipeChain[]): PipeChain[] {
  const preferred = mode === "business"
    ? ["akuisisi", "estimasi", "operasi", "manajer", "konten"]
    : ["rel-01-02", "rel-02-03", "rel-03-04", "rel-04-05"];
  return preferred.map(id => chains.find(chain => chain.id === id)).filter((chain): chain is PipeChain => Boolean(chain));
}

export function getIsolatedPipeNodes(chain?: Pick<PipeChain, "nodes" | "edges">): PipeNode[] {
  const active = getActivePipeNodes(chain);
  return (chain?.nodes ?? []).filter(node => !active.has(node.id));
}

export function getBrokenPipeChains(chains: readonly PipeChain[]): PipeChain[] {
  return chains.filter(chain => chain.status === "BELUM NYAMBUNG" || chain.status === "SEBAGIAN" || chain.sourceStatus === "PUTUS");
}

export function filterDocuments(docs: readonly DocumentItem[], queries: readonly string[], category: string) {
  return docs.filter(doc => (!category || doc.category === category) &&
    matchesText(queries, [doc.title, doc.path, doc.category, doc.content]));
}

export function moduleChecks(module?: LedgerModule): EvidenceCheck[] {
  if (!module) return [];
  return [
    ...module.doneItems.map(item => ({ id: item.id, title: item.title, detail: item.evidence, pass: true })),
    ...module.remainingItems.map(item => ({ id: item.id, title: item.title, detail: item.impact ?? item.evidence ?? item.nextAction, pass: false })),
    ...capCheck(module.capReason, module.id),
  ];
}

function nodeChecks(node: FeatureNode): EvidenceCheck[] {
  return (node.checks ?? []).map((check, index) => typeof check === "string"
    ? { id: `${node.id}-check-${index}`, title: check, pass: false }
    : { id: check.id ?? `${node.id}-check-${index}`, title: check.title, detail: check.detail, pass: check.pass === true });
}

function nodeEvidenceChecks(node: FeatureNode): EvidenceCheck[] {
  return (node.evidence ?? []).map((item, index) => ({
    id: `${node.id}-evidence-${index}`,
    title: `${item.kind ?? "evidence"}: ${item.path ?? "path unavailable"}`,
    detail: item.status ?? item.claim,
    pass: /TERHUBUNG|LIVE|PASS/i.test(item.status ?? ""),
  }));
}

function relevantRemaining(module: LedgerModule | undefined, node: FeatureNode): EvidenceCheck[] {
  if (!module) return [];
  const terms = [node.id, node.name, ...(node.codePaths ?? []), ...(node.docPaths ?? [])].filter(Boolean).map(value => value.toLocaleLowerCase());
  const matches = module.remainingItems.filter(item => {
    const metadata = [item.id, item.title, item.impact, item.evidence, item.nextAction,
      ...(Array.isArray(item.acceptanceCriteria) ? item.acceptanceCriteria : [item.acceptanceCriteria])]
      .filter(Boolean).join(" ").toLocaleLowerCase();
    return terms.some(term => metadata.includes(term));
  });
  return matches.map(item => ({ id: item.id, title: item.title, detail: item.impact ?? item.evidence ?? item.nextAction, pass: false }));
}

function featureChecks(node: FeatureNode, module?: LedgerModule): EvidenceCheck[] {
  const childChecks = node.level === "L1" || node.level === "L2" ? (node.children ?? []).map(child => ({
    id: `${node.id}-child-${child.id}`,
    title: child.name,
    detail: child.capReason ?? child.mvpStatus ?? child.mvpTarget,
    pass: child.mvpReady === true,
  })) : [];
  return [
    ...nodeChecks(node),
    ...capCheck(node.capReason, node.id),
    ...nodeEvidenceChecks(node),
    ...childChecks,
    ...(node.level === "L0" ? moduleChecks(module) : relevantRemaining(module, node)),
  ];
}

function capCheck(cap: string | null | undefined, id: string): EvidenceCheck[] {
  return cap ? [{ id: `${id}-cap`, title: cap, pass: false }] : [];
}

export function describeSelection(selection: Selection, modules: readonly LedgerModule[]): SelectionDetails {
  switch (selection.kind) {
    case "pipe": return selection.item;
    case "feature": {
      const node = selection.item;
      const module = modules.find(item => item.code === selection.moduleCode);
      return {
        id: node.id, title: node.name, description: node.mvpTarget ?? module?.honestSummary,
        moduleCode: selection.moduleCode, codePaths: node.codePaths ?? [],
        docPaths: [...new Set([...(node.docPaths ?? []), ...(module ? [module.docPath] : [])])],
        checks: featureChecks(node, module),
      };
    }
    case "card": {
      const card = selection.item;
      return {
        id: card.cardCode, title: card.title, description: card.description, moduleCode: card.moduleCode,
        codePaths: card.targetPaths, docPaths: card.docPaths,
        checks: moduleChecks(modules.find(module => module.code === card.moduleCode)),
      };
    }
    case "doc": {
      const doc = selection.item;
      const linked = modules.filter(module => doc.moduleIds.includes(module.id));
      return {
        id: doc.path, title: doc.title, moduleCode: linked[0]?.code, codePaths: [],
        docPaths: [doc.path], checks: linked.flatMap(moduleChecks),
      };
    }
  }
}

export function cardUpdate(card: KanbanCard, changes: KanbanChanges): KanbanCreate | KanbanPatch {
  if (card.updatedAt && (card.source === "supabase" || card.source === "local")) {
    return { cardCode: card.cardCode, expectedUpdatedAt: card.updatedAt, ...changes };
  }
  const { source: _source, updatedAt: _updatedAt, lastAgentSummary: _summary, ...fields } = card;
  // Snapshot records may carry canonical metadata outside the API's strict create schema.
  const { cardCode, featureNodeId, layer, title, description, acceptanceCriteria, targetPaths, docPaths,
    columnStatus, assignedTeam, priority, agentExecutionPrompt } = fields;
  return { cardCode, featureNodeId, moduleCode: fields.moduleCode || "custom", layer, title, description,
    acceptanceCriteria, targetPaths, docPaths, columnStatus, assignedTeam, priority, agentExecutionPrompt, ...changes };
}
