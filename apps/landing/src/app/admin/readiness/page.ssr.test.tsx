import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import AdminHelicopterReadinessPage from "./page";
import { computeWorkspaceIntegration, type FroyekWorkspace } from "@/lib/readiness/workspaceSummary";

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
  assert.ok(!html.includes('data-card-code="03-R1"'), "kartu lama 03-R1 masih tampil di halaman");
  assert.ok(html.includes('data-card-code="03-R1-DB"'), "kartu aktif 03-R1-DB hilang dari papan");
});
