import { mergeKanbanCards } from "./kanban";
import type { FixTarget } from "./fixPrompt";
import { getVisibleFeatureRows, type FeatureNode, type LedgerModule, type PipeChain } from "./views";

export interface DeploymentEvidence {
  id: string;
  moduleCode: string;
  title: string;
  severity: string;
  status: string;
  action: string;
  evidence: string;
}

export interface PriorityAlert {
  id: string;
  title: string;
  impact: string;
  critical: boolean;
  label: string;
  target: FixTarget;
}

export const needsPipeRepair = (chain: PipeChain) => chain.status === "BELUM NYAMBUNG" || chain.status === "SEBAGIAN";

export function shouldAutoOpenPriorityAlerts(alerts: readonly PriorityAlert[], hasInteracted: boolean): boolean {
  return !hasInteracted && alerts.some(alert => alert.critical);
}

export function buildPriorityAlerts(
  ledger: { modules: readonly LedgerModule[]; roots: readonly FeatureNode[] },
  graph: { business: readonly PipeChain[]; technical: readonly PipeChain[] },
  deploymentEvidence: readonly DeploymentEvidence[],
): PriorityAlert[] {
  const alerts = new Map<string, PriorityAlert>();
  function add(alert: PriorityAlert) {
    if (!alerts.has(alert.id)) alerts.set(alert.id, alert);
  }
  const rows = getVisibleFeatureRows(ledger.roots, { queries: [], status: "capped" }, new Set());
  for (const card of mergeKanbanCards(ledger.modules, [], [])) {
    if (card.priority !== "P0_BLOCKER") continue;
    const item = ledger.modules.find(module => module.code === card.moduleCode)?.remainingItems.find(item => item.id === card.featureNodeId);
    const impact = item?.impact || card.description || card.title;
    add({ id: card.featureNodeId, title: card.title, impact, critical: true, label: "KRITIS",
      target: { selection: { kind: "card", item: card }, issue: {
        id: card.featureNodeId, title: card.title, context: impact, evidence: item?.evidence, action: item?.nextAction, critical: true,
      } } });
  }
  for (const item of [...graph.business, ...graph.technical]) {
    if (!needsPipeRepair(item)) continue;
    const critical = item.status === "BELUM NYAMBUNG";
    add({ id: item.id, title: item.title, impact: item.impact || item.description || item.checks.find(check => !check.pass)?.title || item.title,
      critical, label: item.sourceStatus || item.status, target: { selection: { kind: "pipe", item } } });
  }
  for (const item of deploymentEvidence) {
    // The workspace records both deployment and verification gaps. Require explicit deployment evidence.
    if (!item.evidence || !/(?:\/migrations\/|\/functions\/)/i.test(item.evidence) ||
      !/belum (?:di-?deploy|diterapkan|aktif)|fallback sampai/i.test(item.title + " " + item.status)) continue;
    const node = ledger.roots.find(root => root.moduleCode === item.moduleCode);
    if (!node) continue;
    const critical = item.severity === "KRITIS";
    add({ id: item.id, title: item.title, impact: item.status, critical, label: "Belum deploy",
      target: { selection: { kind: "feature", item: node, moduleCode: item.moduleCode }, issue: {
        id: item.id, title: item.title, context: item.status, evidence: item.evidence, action: item.action, critical, layer: "system",
      } } });
  }
  for (const { node, moduleCode } of rows) {
    if (!node.capReason) continue;
    const module = ledger.modules.find(item => item.code === moduleCode);
    const critical = /\bKRITIS\b/i.test(node.capReason);
    add({ id: node.id, title: node.name, impact: node.mvpTarget ? `${node.mvpTarget} tertahan: ${node.capReason}` : node.capReason,
      critical, label: critical ? "Penahan Launch" : "Honest Cap",
      target: { selection: { kind: "feature", item: node, moduleCode }, issue: {
        id: node.id, title: node.name, context: node.capReason, evidence: module?.honestSummary, critical,
      } } });
  }
  return [...alerts.values()].sort((a, b) => Number(b.critical) - Number(a.critical));
}
