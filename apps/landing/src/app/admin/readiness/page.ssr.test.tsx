import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import AdminHelicopterReadinessPage from "./page";
import { computeWorkspaceIntegration, type FroyekWorkspace } from "@/lib/readiness/workspaceSummary";
import KanbanBoardView from "@/components/admin/developer-command-center/KanbanBoardView";
import { DATA, KANBAN } from "@/lib/readiness/commandCenter";
import { mergeKanbanCards } from "../../../../../../packages/dev-os/src/kanban";

const workspace = JSON.parse(
  readFileSync(new URL("../../../data/froyek-workspace.generated.json", import.meta.url), "utf8"),
) as FroyekWorkspace;

test("SSR /admin/readiness menampilkan skor modul jujur berdampingan dengan kesiapan sambungan end-to-end", () => {
  const html = renderToStaticMarkup(createElement(AdminHelicopterReadinessPage));
  const summary = computeWorkspaceIntegration(workspace);

  assert.ok(html.includes('aria-label="Filter readiness"') && html.includes("Skor"), "KPI skor jujur hilang");
  assert.ok(html.includes('aria-label="Peringatan prioritas: 2 blocker kritis"'), "popover blocker prioritas hilang");
  assert.ok(html.includes('aria-label="Filter readiness"') && html.includes("Pipeline"), "KPI kesiapan end-to-end hilang");
  assert.equal(summary.persentaseSiap, Math.round((summary.siap / summary.total) * 1000) / 10, "persentase SIAP tidak cocok dengan dataset kanonik");
  assert.ok(summary.bottleneckFlow.length > 0, "alur terlemah tidak dihitung dari dataset kanonik");
  assert.ok(html.includes("03-R4") && html.includes("07-R2"), "blocker KRITIS aktif tidak ditampilkan");
  assert.ok(html.includes("Peringatan prioritas"), "peringatan prioritas hilang");
  for (const id of ["dev-os-alert-list", "dev-os-inspector", "dev-os-report-log"]) {
    assert.ok(html.includes(`id="${id}"`), `Bagian dashboard ${id} hilang`);
  }
  for (const label of ["Master prompt developer", "Pipeline", "Peringatan prioritas"]) {
    assert.ok(html.includes(label), `Bagian dashboard ${label} hilang`);
  }
});

test("SSR Kanban menampilkan kartu terbuka dari ledger dan snapshot", () => {
  const html = renderToStaticMarkup(createElement(KanbanBoardView, {
    cards: mergeKanbanCards(DATA.modules, KANBAN.cards, []),
    query: "", pending: false, notice: "", onSelect: () => {}, onMove: () => {}, onCreate: async () => false,
  }));
  assert.ok(!html.includes('data-card-code="03-R1"'), "kartu lama 03-R1 masih tampil di papan");
  assert.ok(html.includes('data-card-code="03-R1-DB"'), "kartu aktif 03-R1-DB hilang dari papan");
});
