import { describe, expect, it } from "vitest";
import { createBuildingModel, DEFAULT_SETTINGS } from "../data/config";
import { SEED_CATALOG } from "../data/catalog";
import type { LayoutAlternative, Opening, Room, WallSegment } from "../data/types";
import { deriveGeometry } from "../geometry/derived";
import { computeRab } from "../engine/rab";
import { computeRoomLabelLayouts, verifyLabelPlacements } from "../viz3d/labelLayout";
import { DENAH_FIXTURES, type DenahFixture } from "./fixtures/denahFixtures";
import { evaluateLayout } from "./evaluate";
import { solveFloorPlanV2 } from "./solverV2";
import { validateFloorPlan } from "./validator";
import { findHostWallForOpening } from "./wallsAndOpenings";

function fixtureBrief(f: DenahFixture, seedOverride?: number) {
  return {
    ...f.brief,
    ...f.extendedRequirements,
    strictV2: true,
    seed: seedOverride ?? f.brief.seed,
  };
}

function minDoorCornerDist(op: Opening, levelWalls: WallSegment[]): number {
  if (!op.wallSegment) return 0;
  const hw = findHostWallForOpening(op, levelWalls);
  if (!hw) return 0;
  const dA = Math.min(
    Math.hypot(op.wallSegment.x1 - hw.a.x, op.wallSegment.y1 - hw.a.y),
    Math.hypot(op.wallSegment.x2 - hw.a.x, op.wallSegment.y2 - hw.a.y),
  );
  const dB = Math.min(
    Math.hypot(op.wallSegment.x1 - hw.b.x, op.wallSegment.y1 - hw.b.y),
    Math.hypot(op.wallSegment.x2 - hw.b.x, op.wallSegment.y2 - hw.b.y),
  );
  return Math.min(dA, dB);
}

function candidateConfigSignature(c: LayoutAlternative): string {
  const fpPts = c.levels[0]?.footprint.points.length ?? 0;
  const roomSig = c.rooms
    .map((r) => `${r.id}:${r.polygon.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(";")}`)
    .join("|");
  return `${c.typology}-${fpPts}-${roomSig}`;
}

describe("Tahap C — Solver Arsitektural, Skor 8 Dimensi, Validator & Integrasi RAB", () => {
  it.each(DENAH_FIXTURES)(
    "properti 200 seed: $id ($category)",
    (fixture) => {
      const SEEDS = 200;
      for (let s = 0; s < SEEDS; s++) {
        const brief = fixtureBrief(fixture, fixture.brief.seed + s);
        const t0 = performance.now();
        const res = solveFloorPlanV2(brief, 3);
        const elapsedMs = performance.now() - t0;

        if (fixture.category === "feasible") {
          expect(res.feasible, `${fixture.id} seed=${brief.seed}`).toBe(true);
          expect(res.candidates.length, `${fixture.id} seed=${brief.seed}`).toBe(3);
          expect(elapsedMs, `${fixture.id} seed=${brief.seed}`).toBeLessThan(3000);

          const distinctConfigs = new Set(res.candidates.map((c) => candidateConfigSignature(c)));
          expect(distinctConfigs.size, `${fixture.id} seed=${brief.seed}`).toBeGreaterThanOrEqual(2);

          for (const cand of res.candidates) {
            const evalRes = evaluateLayout(cand, brief);
            expect(
              evalRes.passedHard,
              `${fixture.id} seed=${brief.seed} cand=${cand.id}: ${evalRes.hard.map((h) => h.code).join(",")}`,
            ).toBe(true);

            const walls = cand.walls ?? [];
            const openings = cand.openings ?? [];
            const furniture = cand.furniture ?? [];

            const val = validateFloorPlan({
              rooms: cand.rooms,
              levels: cand.levels,
              walls,
              openings,
              furniture,
              brief,
              setbacks: res.program.setbacks,
            });
            expect(
              val.passedHard,
              `${fixture.id} seed=${brief.seed} cand=${cand.id}: ${val.violations.filter((v) => v.severity === "error").map((v) => v.message).join("; ")}`,
            ).toBe(true);
            expect(val.metrics.doorSwingCollisions).toBe(0);
            expect(val.metrics.doorFurnitureCollisions).toBe(0);
            expect(val.metrics.detachedOpenings).toBe(0);
            expect(val.metrics.doorCornerViolations).toBe(0);
            expect(val.metrics.windowRatioViolations).toBe(0);

            for (const op of openings) {
              if (op.type !== "pintu" && op.type !== "pintu_geser") continue;
              const lvWalls = walls.filter((w) => w.level === (op.level ?? 0));
              expect(
                minDoorCornerDist(op, lvWalls) + 1e-3,
                `${fixture.id} seed=${brief.seed} cand=${cand.id} op=${op.id}`,
              ).toBeGreaterThanOrEqual(0.15);
            }

            for (const lv of cand.levels) {
              const lvRooms = cand.rooms.filter((r) => r.level === lv.index);
              const lvFurn = furniture.filter((f) => (f.level ?? 0) === lv.index);
              const lvOps = openings.filter((op) => (op.level ?? 0) === lv.index);
              const layouts = computeRoomLabelLayouts(lvRooms, lv.footprint.points, lvFurn, lvOps);
              const chk = verifyLabelPlacements(layouts, lvRooms, lvFurn);
              expect(chk.clippedCount).toBe(0);
              expect(chk.furnitureOverlapCount).toBe(0);
            }
          }
        } else {
          expect(res.feasible, `${fixture.id} seed=${brief.seed}`).toBe(false);
          expect(res.candidates).toEqual([]);
          expect(res.infeasibleReasons.length).toBeGreaterThanOrEqual(1);
          expect(res.compromiseOptions.length).toBeGreaterThanOrEqual(2);
        }
      }
    },
    180_000,
  );

  it("opsi kompromi dari setiap fixture mustahil (f05, f11, f12) menghasilkan denah layak yang valid", () => {
    const infeasibles = DENAH_FIXTURES.filter((f) => f.category === "infeasible");
    expect(infeasibles.length).toBe(3);

    for (const f of infeasibles) {
      const rejected = solveFloorPlanV2(fixtureBrief(f), 3);
      expect(rejected.feasible).toBe(false);
      expect(rejected.compromiseOptions.length).toBeGreaterThanOrEqual(2);

      let resolvedCount = 0;
      for (const opt of rejected.compromiseOptions) {
        const retried = solveFloorPlanV2({ ...opt.patchedBrief, strictV2: true }, 3);
        if (retried.feasible && retried.candidates.length >= 1) {
          resolvedCount++;
        }
      }
      expect(resolvedCount, `${f.id} compromiseOptions must yield >= 1 feasible layout`).toBeGreaterThanOrEqual(1);
    }
  });

  it("determinisme penuh: brief & seed sama menghasilkan kandidat, bukaan, furnitur, dan skor identik", () => {
    for (const f of DENAH_FIXTURES.slice(0, 6)) {
      const brief = fixtureBrief(f, 777);
      const a = solveFloorPlanV2(brief, 3);
      const b = solveFloorPlanV2(brief, 3);
      expect(a.feasible).toBe(b.feasible);
      expect(a.candidates.length).toBe(b.candidates.length);
      for (let i = 0; i < a.candidates.length; i++) {
        expect(a.candidates[i].rooms).toEqual(b.candidates[i].rooms);
        expect(a.candidates[i].walls).toEqual(b.candidates[i].walls);
        expect(a.candidates[i].openings).toEqual(b.candidates[i].openings);
        expect(a.candidates[i].furniture).toEqual(b.candidates[i].furniture);
        expect(a.candidates[i].softScoreBreakdown).toEqual(b.candidates[i].softScoreBreakdown);
      }
    }
  });

  it("integrasi RAB: luas, keliling dinding, jumlah bukaan mengalir ke deriveGeometry & computeRab dan perubahan denah mengubah harga", () => {
    const f02 = DENAH_FIXTURES.find((f) => f.id === "f02-medium-8x12-1l-3kt")!;
    const f04 = DENAH_FIXTURES.find((f) => f.id === "f04-carport2-10x15-1l-3kt")!;

    const resA = solveFloorPlanV2(fixtureBrief(f02), 3);
    const resB = solveFloorPlanV2(fixtureBrief(f04), 3);
    expect(resA.feasible).toBe(true);
    expect(resB.feasible).toBe(true);

    const candA = resA.candidates[0];
    const candB = resB.candidates[0];

    const toModel = (
      f: DenahFixture,
      c: LayoutAlternative,
      overrides?: { rooms?: Room[]; levels?: LayoutAlternative["levels"]; walls?: WallSegment[]; openings?: Opening[] },
    ) => ({
      ...createBuildingModel({
        area: Math.round(c.area),
        floors: c.levels.length,
        bedrooms: f.brief.bedrooms,
        bathrooms: f.brief.bathrooms,
      }),
      levels: overrides?.levels ?? c.levels,
      rooms: overrides?.rooms ?? c.rooms,
      openings: overrides?.openings ?? c.openings ?? [],
      walls: overrides?.walls ?? c.walls ?? [],
    });

    const modelA = toModel(f02, candA);
    const geomA = deriveGeometry(modelA);
    const rabA = computeRab({ model: modelA, settings: DEFAULT_SETTINGS, catalog: SEED_CATALOG });

    expect(geomA.openingSource).toBe("denah");
    expect(geomA.doorCount).toBeGreaterThan(0);
    expect(geomA.windowCount).toBeGreaterThan(0);
    expect(geomA.outerWallLength).toBeGreaterThan(0);
    expect(rabA.total).toBeGreaterThan(0);

    // Simulasi ubah denah langsung (perbesar footprint & koordinat ruang 12% + bandingkan dengan denah f04)
    const scalePt = (n: number) => Math.round(n * 1.12 * 100) / 100;
    const scaledLevels = candA.levels.map((lv) => ({
      ...lv,
      footprint: {
        ...lv.footprint,
        width: scalePt(lv.footprint.width),
        depth: scalePt(lv.footprint.depth),
        points: lv.footprint.points.map((p) => ({ x: scalePt(p.x), y: scalePt(p.y) })),
      },
    }));
    const scaledRooms: Room[] = candA.rooms.map((r) => ({
      ...r,
      polygon: r.polygon.map((p) => ({ x: scalePt(p.x), y: scalePt(p.y) })),
    }));
    const modelAScaled = toModel(f02, candA, { rooms: scaledRooms, levels: scaledLevels });
    const geomAScaled = deriveGeometry(modelAScaled);
    const rabAScaled = computeRab({ model: modelAScaled, settings: DEFAULT_SETTINGS, catalog: SEED_CATALOG });

    expect(geomAScaled.totalFloorArea).toBeGreaterThan(geomA.totalFloorArea);
    expect(geomAScaled.netWallArea).toBeGreaterThan(geomA.netWallArea);
    expect(rabAScaled.total).toBeGreaterThan(rabA.total);

    const modelB = toModel(f04, candB);
    const geomB = deriveGeometry(modelB);
    const rabB = computeRab({ model: modelB, settings: DEFAULT_SETTINGS, catalog: SEED_CATALOG });
    expect(geomB.totalFloorArea).not.toBe(geomA.totalFloorArea);
    expect(rabB.total).toBeGreaterThan(rabA.total);
  });
});
