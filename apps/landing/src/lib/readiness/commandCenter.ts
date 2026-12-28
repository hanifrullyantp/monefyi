import readiness from "@/data/froyek-readiness.generated.json";
import docsBundle from "@/data/froyek-docs-bundle.generated.json";
import workspace from "@/data/froyek-workspace.generated.json";
import featureTree from "@/data/froyek-feature-tree.generated.json";
import systemIndex from "@/data/froyek-system-index.generated.json";
import snapshot from "@/data/froyek-kanban-snapshot.generated.json";
import report from "@/data/dev-admin-report.generated.json";
import { computeWorkspaceIntegration, type FroyekWorkspace } from "@/lib/readiness/workspaceSummary";
import { kanbanLayers, kanbanPriorities, type AssignedTeam, type KanbanStatus } from "../../../../../packages/dev-os/src/kanban";
import type { SystemIndex } from "../../../../../packages/dev-os/src/pipeGraph";
import { filterDocuments, type FeatureNode } from "../../../../../packages/dev-os/src/views";

export type CommandCenterData = ReturnType<typeof buildCommandCenterData>;
export type CommandCenterDocument = CommandCenterData["docs"][number];

export function buildCommandCenterData() {
  const { siap, total, persentaseSiap } = computeWorkspaceIntegration(workspace as FroyekWorkspace);
  const index: SystemIndex = {
    paths: systemIndex.paths,
    modules: systemIndex.modules.map(({ id, paths: { files } }) => ({ id, paths: { files } })),
    routes: systemIndex.routes.map(({ file, path, status, moduleId }) => ({ file, path, status, moduleId })),
    relations: systemIndex.relations.map(({ id, status, codePaths, missingEndpoints, missingDeclaredPaths, tableDefinitions }) => ({
      id, status, codePaths, missingEndpoints, missingDeclaredPaths, tableDefinitions,
    })),
  };
  return {
    ledger: { modules: readiness.modules, relations: readiness.relations, overall: readiness.overall, updatedAt: readiness.updatedAt },
    docs: docsBundle.docs.map(({ content: _content, ...doc }) => doc),
    tree: { domains: featureTree.domains as FeatureNode[] },
    integration: { siap, total, persentaseSiap },
    workspace: {
      integrationArrows: workspace.integrationArrows, workflowEdges: workspace.workflowEdges,
      workflowNodes: workspace.workflowNodes, driftItems: workspace.driftItems,
    },
    snapshot: snapshot.cards.map(card => ({
      ...card,
      cardCode: card.cardCode ?? ("id" in card ? String(card.id) : ""),
      layer: kanbanLayers.find(layer => layer === card.layer) ?? "product",
      priority: kanbanPriorities.find(priority => priority === card.priority) ?? "P2_POLISH",
      columnStatus: card.columnStatus as KanbanStatus,
      assignedTeam: card.assignedTeam as AssignedTeam,
    })),
    index,
    report: { reports: report.reports.map(({ id, actor, team, summary, generatedAt }) => ({ id, actor, team, summary, generatedAt })) },
  };
}

export function readCommandCenterDocument(path: string) {
  return docsBundle.docs.find(doc => doc.path === path && doc.exists)?.content;
}

export function searchCommandCenterDocuments(queries: readonly string[]) {
  return filterDocuments(docsBundle.docs, queries, "").map(doc => doc.path);
}
