import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import AdminReadinessPage from "./page";
import { computeWorkspaceIntegration, type FroyekWorkspace } from "@/lib/readiness/workspaceSummary";
import DeveloperCommandCenter from "@/components/admin/developer-command-center/DeveloperCommandCenter";
import KanbanBoardView from "@/components/admin/developer-command-center/KanbanBoardView";
import { buildCommandCenterData } from "@/lib/readiness/commandCenter";
import { mergeKanbanCards } from "../../../../../../packages/dev-os/src/kanban";

const workspace = JSON.parse(
  readFileSync(new URL("../../../data/froyek-workspace.generated.json", import.meta.url), "utf8"),
) as FroyekWorkspace;

const data = buildCommandCenterData();

test("SSR /admin/readiness hanya menampilkan loader sebelum autentikasi data", () => {
  const html = renderToStaticMarkup(createElement(AdminReadinessPage));
  assert.match(html, /Memuat data Developer OS/);
  assert.doesNotMatch(html, /03-R4|07-R2|dev-os-report-log/);
});

test("Ringkasan adalah tab awal dan menampilkan bukti kesiapan, penghambat, serta tindakan", () => {
  const html = renderToStaticMarkup(createElement(DeveloperCommandCenter, { data }));
  const summary = computeWorkspaceIntegration(workspace);

  assert.match(html, /aria-current="page"[^>]*>.*?<span class="dev-os-nav-label">Ringkasan<\/span>/);
  assert.doesNotMatch(html, /dev-os-kpi-button/);
  assert.match(html, /aria-label="Peringatan prioritas: 2 penghambat kritis"/);
  assert.ok(html.includes(`<strong class="readiness-number">${data.ledger.overall.score}<span>/100`));
  assert.ok(html.includes(`<strong class="readiness-number">${summary.siap}<span>/${summary.total}`));
  assert.equal(summary.persentaseSiap, Math.round((summary.siap / summary.total) * 1000) / 10, "persentase SIAP tidak cocok dengan dataset kanonik");
  assert.ok(summary.bottleneckFlow.length > 0, "alur terlemah tidak dihitung dari dataset kanonik");
  assert.ok(html.includes("03-R4") && html.includes("07-R2"), "blocker KRITIS aktif tidak ditampilkan");
  assert.ok(html.includes("Peringatan prioritas"), "peringatan prioritas hilang");
  for (const id of ["dev-os-alert-list", "dev-os-inspector", "dev-os-report-log"]) {
    assert.ok(html.includes(`id="${id}"`), `Bagian dashboard ${id} hilang`);
  }
  for (const label of ["Instruksi utama untuk agen", "Alur", "Langkah berikutnya", "Laporan agen terakhir", "Lihat lokasi", "Perbaiki", "Menunggu pemilik", "Selesai &amp; tayang"]) {
    assert.ok(html.includes(label), `Bagian dashboard ${label} hilang`);
  }
});

test("SSR Kanban menampilkan kartu terbuka dari ledger dan snapshot", () => {
  const html = renderToStaticMarkup(createElement(KanbanBoardView, {
    cards: mergeKanbanCards(data.ledger.modules, data.snapshot, []),
    query: "", pending: false, notice: "", onSelect: () => {}, onMove: () => {}, onCreate: async () => false,
  }));
  assert.ok(!html.includes('data-card-code="03-R1"'), "kartu lama 03-R1 masih tampil di papan");
  assert.ok(html.includes('data-card-code="03-R1-DB"'), "kartu aktif 03-R1-DB hilang dari papan");
});
