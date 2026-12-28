import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import tree from "@froyek-feature-tree";
import ledger from "@froyek-readiness";
import workspace from "@froyek-workspace";
import systemIndex from "@froyek-system-index";
import docs from "@froyek-docs-bundle";
import { appArtboards, buildPipeGraphs, indexedPaths } from "../../../../../../packages/dev-os/src/pipeGraph";
import { buildFixPrompt, commandsForDraft, draftForTarget, promptCardCode } from "../../../../../../packages/dev-os/src/fixPrompt";
import { buildPriorityAlerts } from "../../../../../../packages/dev-os/src/priorityAlerts";
import { describeSelection, filterDocuments, getActivePipeNodes, getVisibleFeatureRows, type DocumentItem, type FeatureNode } from "../../../../../../packages/dev-os/src/views";
import KanbanBoardView from "./KanbanBoardView";
import { MarkdownBlocks } from "../ReadinessDocViewerModal";
import { isWritablePath, mergeKanbanCards } from "../../../../../../packages/dev-os/src/kanban";

describe("Dev OS phase 2 views", () => {
  it("defines nine non-overlapping application artboards and routes every connector outside unrelated frames", () => {
    expect(appArtboards).toHaveLength(9);
    for (const [index, board] of appArtboards.entries()) {
      for (const other of appArtboards.slice(index + 1)) {
        const overlap = board.x < other.x + other.w && board.x + board.w > other.x && board.y < other.y + other.h && board.y + board.h > other.y;
        expect(overlap, `${board.id} overlaps ${other.id}`).toBe(false);
      }
    }
    const connections = buildPipeGraphs({ arrows: workspace.integrationArrows, workflow: workspace.workflowEdges,
      relations: ledger.relations, modules: ledger.modules, index: systemIndex }).connections;
    expect(connections).toHaveLength(11);
    for (const connection of connections) {
      expect(connection.feStatus).toBeTruthy();
      expect(connection.beStatus).toBeTruthy();
      for (const path of connection.paths) expect(indexedPaths(systemIndex).has(path)).toBe(true);
    }
  });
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

describe("Dev OS phase 3 repair prompts and alerts", () => {
  const roots = tree.domains as FeatureNode[];
  const graphs = buildPipeGraphs({
    arrows: workspace.integrationArrows, workflow: workspace.workflowEdges, workflowNodes: workspace.workflowNodes,
    relations: ledger.relations, modules: ledger.modules, index: systemIndex,
  });
  const alerts = buildPriorityAlerts({ modules: ledger.modules, roots }, graphs, workspace.driftItems);

  it("deduplicates by source and keeps explicit evidence and navigation targets", () => {
    expect(new Set(alerts.map(alert => alert.id)).size).toBe(alerts.length);
    expect(alerts.find(alert => alert.id === "03-R4")).toMatchObject({ critical: true, target: { selection: { kind: "card" } } });
    expect(alerts.find(alert => alert.id === "n-payroll")).toMatchObject({ label: "PUTUS", target: { selection: { kind: "pipe" } } });
    expect(alerts.find(alert => alert.id === "DRIFT-02")).toMatchObject({ label: "Belum deploy", target: { selection: { kind: "feature" } } });
    expect(alerts.some(alert => alert.id === "DRIFT-06")).toBe(false);
    expect(alerts.some(alert => alert.label === "Honest Cap" || alert.label === "Penahan Launch")).toBe(true);
  });

  it("builds a deterministic, scoped prompt from the selected evidence", () => {
    const alert = alerts.find(alert => alert.id === "DRIFT-02")!;
    const draft = draftForTarget(alert.target, ledger.modules, indexedPaths(systemIndex), new Set(docs.docs.map(doc => doc.path)), "team_2", roots);
    const prompt = buildFixPrompt(draft);
    expect(buildFixPrompt({ ...draft })).toBe(prompt);
    expect(prompt).toContain("Penanggung jawab: Tim 2");
    expect(prompt).toContain("20261209150000_keuangan_wiring_single_ledger.sql");
    expect(prompt).toContain("Review lalu terapkan migrasi");
    expect(prompt).toContain("AGENTS.md");
    expect(prompt).toMatch(/node scripts\/dev-admin-report\.mjs --verify-auto$/);
    expect(buildFixPrompt({ ...draft, mode: "Debug", notes: "Uji terbaru" })).toContain("Uji terbaru");
    expect(promptCardCode(alert.target)).toBe("fix-DRIFT-02");
  });

  it("selects CLI commands from the registry and never inserts edited values", () => {
    const target = alerts.find(alert => alert.id === "03-R4")!.target;
    const draft = draftForTarget(target, ledger.modules, indexedPaths(systemIndex), new Set(docs.docs.map(doc => doc.path)), "unassigned", roots);
    const commands = commandsForDraft({ ...draft, targetPaths: ["apps/web/edited-path"], notes: "owner note" });
    expect(commands).toContain("npm --prefix apps/web run typecheck");
    expect(commands).not.toContain("edited-path");
    expect(commands).not.toContain("owner note");
  });
});
