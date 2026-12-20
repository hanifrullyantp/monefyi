import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { computeWorkspaceIntegration, INTEGRATION_FLOW_META, type FroyekWorkspace } from "./workspaceSummary.ts";

const canonical = JSON.parse(
  readFileSync(new URL("../../../../../data/readiness/froyek-workspace.json", import.meta.url), "utf8"),
) as FroyekWorkspace;
const landingCopy = JSON.parse(
  readFileSync(new URL("../../data/froyek-workspace.generated.json", import.meta.url), "utf8"),
) as FroyekWorkspace;

test("salinan landing froyek-workspace.generated.json identik dengan dataset kanonik", () => {
  assert.deepEqual(landingCopy, canonical);
});

test("ringkasan integrasi dihitung dari data kanonik (bukan angka hardcode)", () => {
  const arrows = canonical.integrationArrows;
  const summary = computeWorkspaceIntegration(canonical);

  assert.equal(summary.total, arrows.length);
  assert.equal(summary.siap, arrows.filter((a) => a.status === "SIAP").length);
  assert.equal(summary.sebagian, arrows.filter((a) => a.status === "SEBAGIAN").length);
  assert.equal(summary.belumRusak, arrows.filter((a) => a.status === "BELUM_RUSAK").length);
  assert.equal(summary.belumDicek, arrows.filter((a) => a.status === "BELUM_DICEK").length);
  assert.equal(summary.siap + summary.sebagian + summary.belumRusak + summary.belumDicek, summary.total);
  assert.equal(summary.persentaseSiap, Math.round((summary.siap / summary.total) * 1000) / 10);

  assert.equal(summary.byFlow.length, INTEGRATION_FLOW_META.length);
  assert.equal(summary.byFlow.reduce((n, f) => n + f.total, 0), arrows.length);
  for (const flow of summary.byFlow) {
    assert.equal(flow.siap, arrows.filter((a) => a.alur === flow.flow && a.status === "SIAP").length);
    assert.equal(flow.persentaseSiap, flow.total > 0 ? Math.round((flow.siap / flow.total) * 1000) / 10 : 0);
  }

  const weakest = summary.byFlow.reduce((min, cur) => {
    if (cur.persentaseSiap < min.persentaseSiap) return cur;
    if (cur.persentaseSiap === min.persentaseSiap && cur.total > min.total) return cur;
    return min;
  });
  assert.equal(summary.bottleneckFlow, weakest.flow);
  assert.equal(summary.bottleneckScore, weakest.persentaseSiap);
  assert.equal(summary.latestArrowCheck, arrows.map((a) => a.tanggalCek).sort().at(-1));
});

test("ringkasan memuat hitungan drift, gap, backlog, dan matriks siap-dipakai dari kanonik", () => {
  const summary = computeWorkspaceIntegration(canonical);
  assert.equal(summary.driftTotal, canonical.driftItems.length);
  assert.equal(summary.gapTotal, canonical.gapItems.length);
  assert.equal(summary.backlogTotal, canonical.backlogItems.length);
  assert.equal(summary.readyNowTotal, canonical.readyNowMatrix.length);
  assert.equal(summary.driftCritical, canonical.driftItems.filter((d) => d.severity === "KRITIS").length);
  assert.equal(summary.gapCritical, canonical.gapItems.filter((g) => g.severity === "KRITIS").length);
});

test("setiap panah integrasi punya status valid, alur A–E, dan bukti + langkah perbaikan", () => {
  const validStatus = new Set(["SIAP", "SEBAGIAN", "BELUM_RUSAK", "BELUM_DICEK"]);
  const validFlow = new Set(INTEGRATION_FLOW_META.map((f) => f.id));
  for (const arrow of canonical.integrationArrows) {
    assert.ok(validStatus.has(arrow.status), `${arrow.id}: status ${arrow.status}`);
    assert.ok(validFlow.has(arrow.alur), `${arrow.id}: alur ${arrow.alur}`);
    assert.ok(arrow.bukti.trim().length > 0, `${arrow.id}: bukti kosong`);
    assert.ok(arrow.langkahPerbaikan.trim().length > 0, `${arrow.id}: langkahPerbaikan kosong`);
  }
});
