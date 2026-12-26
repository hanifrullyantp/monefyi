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

  assert.ok(html.includes("Skor Ekosistem Jujur"), "KPI skor jujur hilang");
  assert.ok(html.includes("Kesiapan Sambungan End-to-End"), "KPI kesiapan end-to-end hilang");
  assert.ok(html.includes(`${summary.siap}/${summary.total}`), "rasio panah SIAP tidak cocok dengan dataset kanonik");
  assert.ok(html.includes(`${summary.persentaseSiap}%`), "persentase SIAP tidak cocok dengan dataset kanonik");
  assert.ok(html.includes(`Alur terlemah ${summary.bottleneckFlow}`), "alur terlemah tidak cocok dengan dataset kanonik");
  assert.ok(html.includes("03-R4") && html.includes("07-R2"), "blocker KRITIS aktif tidak ditampilkan");
  assert.ok(html.includes("Pohon Fitur &amp; Matriks"), "view default pohon fitur hilang");
  assert.ok(html.includes("Checklist Bukti Kesiapan"), "Inspector readiness hilang");
  for (const label of ["Peta Koneksi Pipa", "Kanban 2 Tim &amp; AI", "Pustaka Dokumen"]) {
    assert.ok(html.includes(label), `Navigasi ${label} hilang`);
  }
  const checklist = html.indexOf("Checklist Bukti Kesiapan");
  const attachments = html.indexOf("Dokumen &amp; Kode Terkait");
  const assignment = html.indexOf("Penanggung jawab", attachments);
  assert.ok(checklist < attachments && attachments < assignment, "Urutan bagian Inspector berubah");
});

test("SSR Kanban menampilkan kartu terbuka dari ledger dan snapshot", () => {
  const html = renderToStaticMarkup(createElement(KanbanBoardView, {
    cards: mergeKanbanCards(DATA.modules, KANBAN.cards, []),
    query: "", pending: false, notice: "", onSelect: () => {}, onMove: () => {}, onCreate: async () => false,
  }));
  assert.ok(!html.includes('data-card-code="03-R1"'), "kartu lama 03-R1 masih tampil di papan");
  assert.ok(html.includes('data-card-code="03-R1-DB"'), "kartu aktif 03-R1-DB hilang dari papan");
});
