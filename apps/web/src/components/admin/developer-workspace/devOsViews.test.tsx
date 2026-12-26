import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import tree from "@froyek-feature-tree";
import ledger from "@froyek-readiness";
import workspace from "@froyek-workspace";
import systemIndex from "@froyek-system-index";
import docs from "@froyek-docs-bundle";
import { buildPipeGraphs } from "../../../../../../packages/dev-os/src/pipeGraph";
import { describeSelection, filterDocuments, getActivePipeNodes, getVisibleFeatureRows, type DocumentItem, type FeatureNode } from "../../../../../../packages/dev-os/src/views";
import KanbanBoardView from "./KanbanBoardView";
import { MarkdownBlocks } from "../ReadinessDocViewerModal";
import { isWritablePath, mergeKanbanCards } from "../../../../../../packages/dev-os/src/kanban";

describe("Dev OS phase 2 views", () => {
  it("keeps normal indexed paths including route groups, but rejects traversal and shell paths", () => {
    for (const path of ["apps/web/src/pages/Dashboard.tsx", "apps/landing/src/app/(admin)/[id]/page.tsx", "docs/Brand Guide.md"]) {
      expect(isWritablePath(path)).toBe(true);
    }
    for (const path of ["/etc/hosts", "app/../secret", "app//x", "app\\x", "app/$(pwd)", "app/a\n"]) {
      expect(isWritablePath(path)).toBe(false);
    }
  });
  it("opens ancestors for an L4 match under both search fields", () => {
    const roots = tree.domains as FeatureNode[];
    const paths = getVisibleFeatureRows(roots, { queries: ["hero scrollytelling", "01.mvp.01"] }, new Set());
    expect(paths.map(row => row.node.level)).toEqual(["L0", "L1", "L2", "L3", "L4"]);
    expect(paths.at(-1)?.moduleCode).toBe("01");
    expect(getVisibleFeatureRows(roots, { queries: ["tidak-ada-id-ini"] }, new Set())).toEqual([]);
  });

  it("searches bundled full text and escapes Markdown HTML and link destinations", () => {
    const doc: DocumentItem = { ...docs.docs[0], content: "# Narasi\n<script>alert(1)</script>\n[tautan](javascript:alert(1))" };
    expect(filterDocuments([doc], ["alert(1)", "Narasi"], "")).toEqual([doc]);
    const markup = renderToStaticMarkup(createElement(MarkdownBlocks, { content: doc.content, query: "" }));
    expect(markup).toContain("&lt;script&gt;");
    expect(markup).not.toContain("<script");
    expect(markup).not.toContain("href=");
  });

  it("includes every explicit workspace/ledger connection and retains all selected endpoints", () => {
    const { business, technical } = buildPipeGraphs({
      arrows: workspace.integrationArrows, workflow: workspace.workflowEdges,
      relations: ledger.relations, modules: ledger.modules, index: systemIndex,
    });
    expect(business.filter(chain => chain.group.startsWith("Workspace")).map(chain => chain.id)).toEqual(workspace.integrationArrows.map(arrow => arrow.id));
    expect(technical).toHaveLength(ledger.relations.length);
    const estimating = business.find(chain => chain.id === "estimasi")!;
    expect([...getActivePipeNodes(estimating)].sort()).toEqual(["closing", "estimator", "quote", "rab", "studio"]);
    expect(estimating.edges.some(edge => edge.from === "dashboard" || edge.to === "dashboard")).toBe(false);
    expect(business.find(chain => chain.id === "operasi")?.edges.some(edge => edge.from === "dashboard" || edge.to === "dashboard")).toBe(false);
    expect(business.find(chain => chain.id === "operasi")?.edges).toContainEqual(expect.objectContaining({ from: "closing", to: "project" }));
    expect(business.find(chain => chain.id === "D5")?.status).toBe("BELUM NYAMBUNG");
    const catalog = technical.find(chain => chain.id === "rel-07-03")!;
    expect(catalog.status).toBe("SEBAGIAN");
    expect(catalog.edges).toContainEqual(expect.objectContaining({ from: "protocol:rel-07-03", to: "data/katalog/se-47-2026/katalog.json" }));
    expect(catalog.checks.some(check => !check.pass)).toBe(true);
    const definitions = technical.flatMap(chain => chain.edges.filter(edge => edge.id.startsWith("definition:")));
    expect(definitions.length).toBeGreaterThan(0);
    for (const edge of definitions) {
      expect(edge.status).toBe("BELUM DICEK");
      expect(systemIndex.paths.migrations).toContain(edge.to);
    }
    const routeEdges = technical.flatMap(chain => chain.edges.flatMap(edge => {
      const route = systemIndex.routes.find(route => route.file === edge.to);
      return route ? [{ edge, route }] : [];
    }));
    expect(routeEdges.length).toBeGreaterThan(0);
    for (const { edge, route } of routeEdges) {
      expect(edge.status).toBe("BELUM DICEK");
      expect(edge.from.startsWith("protocol:") || systemIndex.modules.some(module => module.id === edge.from &&
        (module.id === route.moduleId || module.paths.files.includes(route.file)))).toBe(true);
    }
  });

  it("keeps readiness proof separate from editable draft criteria", () => {
    const [card] = mergeKanbanCards(ledger.modules, [], []);
    const editedCard = { ...card, acceptanceCriteria: ["editable draft"] };
    const original = describeSelection({ kind: "card", item: card }, ledger.modules);
    const edited = describeSelection({ kind: "card", item: editedCard }, ledger.modules);
    expect(edited.checks).toEqual(original.checks);
    expect(edited.checks.some(check => check.pass)).toBe(true);
    expect(edited.checks.some(check => !check.pass)).toBe(true);
  });

  it("renders planned and in_progress in the same column with separate statuses", () => {
    const [card] = mergeKanbanCards(ledger.modules, [], []);
    const html = renderToStaticMarkup(createElement(KanbanBoardView, {
      cards: [{ ...card, cardCode: "TEST-PLAN", columnStatus: "planned" }, { ...card, cardCode: "TEST-WORK", columnStatus: "in_progress" }],
      query: "", pending: false, notice: "", onSelect: () => {}, onMove: () => {}, onCreate: async () => false,
    }));
    const progress = html.slice(html.indexOf("IN PROGRESS"), html.indexOf("BUTUH AUDIT"));
    expect(progress).toContain('data-card-code="TEST-PLAN"');
    expect(progress).toContain('data-card-code="TEST-WORK"');
    expect(progress).toContain(">planned</span>");
    expect(progress).toContain(">in_progress</span>");
  });
});
