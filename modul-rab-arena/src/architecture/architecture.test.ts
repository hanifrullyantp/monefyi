import { describe, expect, it } from "vitest";
import type { BuildingModel, LayoutBrief, Opening } from "../data/types";
import { SEED_CATALOG } from "../data/catalog";
import { DEFAULT_SETTINGS } from "../data/config";
import { SEED_PROJECTS } from "../data/seed";
import { validateProject } from "../data/schema";
import { computeRab } from "../engine/rab";
import { deriveGeometry, formulaVariables } from "../geometry/derived";
import { boundingBox, overlapAreaConcave, rectToPolygon, sharedEdgeLength } from "../geometry/polygon";
import { generateLayouts } from "../geometry/solver";
import { evaluateLayout } from "./evaluate";
import { assessFeasibility } from "./feasibility";
import {
  FURNITURE_SPECS,
  generateFurnitureForLayout,
  hasDoorClearanceViolation,
} from "./furniture";

const AREAS = [36, 45, 54, 70, 90, 120, 150] as const;
const FLOORS = [1, 2] as const;
const BEDROOMS = [2, 3, 4] as const;
const BATHROOMS = [1, 2, 3] as const;
const ROAD_BEARINGS = [0, 90, 180, 270] as const;
const SEEDS = [1, 2, 3, 4, 5] as const;

describe("Arsitektur Denah, Bukaan, Furnitur, & RAB (Fase 1C+1D)", () => {
  it("memetakan kelayakan 2.520 brief secara tepat (1.120 layak vs 1.400 tak layak)", () => {
    let feasible = 0;
    let infeasible = 0;
    for (const area of AREAS) {
      for (const floors of FLOORS) {
        for (const bedrooms of BEDROOMS) {
          for (const bathrooms of BATHROOMS) {
            for (const roadDirection of ROAD_BEARINGS) {
              for (const seed of SEEDS) {
                const res = assessFeasibility({ area, floors, bedrooms, bathrooms, roadDirection, seed });
                if (res.feasible) feasible++;
                else infeasible++;
              }
            }
          }
        }
      }
    }
    expect(feasible + infeasible).toBe(2520);
    expect(feasible).toBe(1120);
    expect(infeasible).toBe(1400);
  });

  it.each(AREAS)(
    "properti 2.520 brief (luas %i m²): semua brief layak lolos 0 pelanggaran keras & furnitur bebas pintu",
    (area) => {
      let feasibleCount = 0;
      let infeasibleCount = 0;
      let checkedFurniture = 0;

      for (const floors of FLOORS) {
        for (const bedrooms of BEDROOMS) {
          for (const bathrooms of BATHROOMS) {
            for (const roadDirection of ROAD_BEARINGS) {
              for (const seed of SEEDS) {
                const brief: LayoutBrief = { area, floors, bedrooms, bathrooms, roadDirection, seed };
                const feas = assessFeasibility(brief);
                if (!feas.feasible) {
                  infeasibleCount++;
                  continue;
                }
                feasibleCount++;

                const alts = generateLayouts(brief, 3);
                expect(alts.length).toBeGreaterThanOrEqual(1);
                const best = alts[0];
                const ev = evaluateLayout(best, brief);

                expect(ev.hard).toEqual([]);
                expect(ev.passedHard).toBe(true);
                expect((best.openings ?? []).length).toBeGreaterThan(0);
                expect((best.furniture ?? []).length).toBeGreaterThan(0);

                const roomMap = new Map(best.rooms.map((r) => [r.id, r]));
                for (const item of best.furniture ?? []) {
                  checkedFurniture++;
                  const room = roomMap.get(item.roomId);
                  expect(room).toBeTruthy();
                  expect(hasDoorClearanceViolation(item, room!, best.openings ?? [])).toBe(false);
                  const itemPoly = rectToPolygon({ x: item.x, y: item.y, w: item.w, h: item.d });
                  expect(overlapAreaConcave(itemPoly, room!.polygon)).toBeGreaterThanOrEqual(
                    item.w * item.d - 0.02,
                  );
                }
              }
            }
          }
        }
      }

      expect(feasibleCount + infeasibleCount).toBe(360);
      if (feasibleCount > 0) {
        expect(checkedFurniture).toBeGreaterThan(0);
      }
    },
    90000,
  );

  it("determinisme: >= 20 brief dijalankan 2× menghasilkan JSON identik", () => {
    const briefs: LayoutBrief[] = [];
    for (const area of [36, 45, 70, 90, 120, 150]) {
      for (const floors of [1, 2]) {
        for (const roadDirection of [0, 90]) {
          briefs.push({
            area,
            floors,
            bedrooms: area >= 90 ? 3 : 2,
            bathrooms: area >= 70 ? 2 : 1,
            roadDirection,
            seed: area + floors * 7 + roadDirection,
          });
        }
      }
    }
    expect(briefs.length).toBeGreaterThanOrEqual(20);

    for (const brief of briefs) {
      const a = generateLayouts(brief, 3);
      const b = generateLayouts(brief, 3);
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    }
  });

  it("kasus spesifik: carport y=0, KM umum tidak lewat kamar tidur, KT dinding luar >= 1.2m, tangga L1-L2 sejajar, & furnitur bebas pintu", () => {
    const cases: LayoutBrief[] = [
      { area: 70, floors: 2, bedrooms: 3, bathrooms: 2, roadDirection: 0, seed: 3 },
      { area: 90, floors: 1, bedrooms: 4, bathrooms: 3, roadDirection: 90, seed: 2 },
      { area: 120, floors: 2, bedrooms: 4, bathrooms: 3, roadDirection: 180, seed: 5 },
      { area: 150, floors: 2, bedrooms: 4, bathrooms: 3, roadDirection: 270, seed: 1 },
    ];

    for (const brief of cases) {
      const alt = generateLayouts(brief, 3)[0];
      const ev = evaluateLayout(alt, brief);
      expect(ev.hard).toEqual([]);

      // Carport menempel y = 0
      const fp0 = alt.levels[0].footprint.points;
      const fp0Box = boundingBox(fp0);
      const carport = alt.rooms.find((r) => r.fungsi === "carport");
      if (carport) {
        const cb = boundingBox(carport.polygon);
        expect(Math.abs(cb.y - fp0Box.y)).toBeLessThanOrEqual(0.05);
      }

      // Kamar tidur punya dinding luar >= 1.2 m
      for (const lv of alt.levels) {
        const fp = lv.footprint.points;
        const bedrooms = alt.rooms.filter(
          (r) => r.level === lv.index && (r.fungsi === "kamar_utama" || r.fungsi === "kamar_tidur"),
        );
        for (const bed of bedrooms) {
          expect(sharedEdgeLength(bed.polygon, fp)).toBeGreaterThanOrEqual(1.2 - 0.01);
        }
      }

      // Rumah 2 lantai punya tangga sejajar L1-L2
      if (brief.floors > 1) {
        expect(ev.metrics.tanggaAligned).toBe(true);
      }

      // KM umum tidak lewat kamar tidur
      expect(ev.hard.some((h) => h.code === "km_via_bedroom")).toBe(false);

      // Furnitur menghormati ruang bebas pintu (0.75 m min) & berada di dalam ruangan
      const roomMap = new Map(alt.rooms.map((r) => [r.id, r]));
      const furn = generateFurnitureForLayout(alt.rooms, alt.openings ?? []);
      expect(furn.length).toBeGreaterThan(0);
      for (const fi of furn) {
        const room = roomMap.get(fi.roomId)!;
        expect(hasDoorClearanceViolation(fi, room, alt.openings ?? [])).toBe(false);
        expect(overlapAreaConcave(rectToPolygon({ x: fi.x, y: fi.y, w: fi.w, h: fi.d }), room.polygon)).toBeGreaterThanOrEqual(
          fi.w * fi.d - 0.02,
        );
      }
    }
  });

  it("library furnitur mencantumkan sumber resmi wastafel & parkir Permen PUPR 14/2017 serta aturan praktis", () => {
    const requiredKinds = [
      "kasur_single", "kasur_queen", "kasur_king", "lemari", "sofa", "meja_tamu",
      "meja_makan", "kitchen_set_i", "kitchen_set_l", "kulkas", "kloset", "wastafel",
      "shower", "bak_mandi", "mobil", "tanaman", "pohon", "paving",
    ];
    for (const kind of requiredKinds) {
      expect(FURNITURE_SPECS[kind]).toBeDefined();
    }
    expect(FURNITURE_SPECS.wastafel.w).toBeCloseTo(0.45, 2);
    expect(FURNITURE_SPECS.wastafel.d).toBeCloseTo(0.6, 2);
    expect(FURNITURE_SPECS.wastafel.source).toMatch(/Permen PUPR 14/i);
    expect(FURNITURE_SPECS.mobil.d).toBeCloseTo(5.0, 2);
    expect(FURNITURE_SPECS.mobil.source).toMatch(/Permen PUPR 14/i);
    expect(FURNITURE_SPECS.kasur_queen.source).toMatch(/aturan praktis \(tidak diatur eksplisit di regulasi\)/);
  });

  it("RAB proyek SEED_PROJECTS tanpa openings 100% identik, dan menambah furniture tidak mengubah 1 Rupiah pun", () => {
    for (const proj of SEED_PROJECTS) {
      expect(proj.model.openings).toBeUndefined();
      const baseRab = computeRab({
        model: proj.model,
        settings: DEFAULT_SETTINGS,
        catalog: SEED_CATALOG,
        spec: proj.spec,
        facade: proj.facade,
        scope: proj.scope,
        ppnEnabled: proj.ppnEnabled,
      });

      const alt = generateLayouts(
        {
          area: proj.model.area,
          floors: proj.model.floors,
          bedrooms: proj.model.bedrooms,
          bathrooms: proj.model.bathrooms,
          roadDirection: 0,
          seed: 45,
        },
        1,
      )[0];
      const withFurnitureOnly: BuildingModel = {
        ...proj.model,
        furniture: alt.furniture,
      };
      const rabWithFurniture = computeRab({
        model: withFurnitureOnly,
        settings: DEFAULT_SETTINGS,
        catalog: SEED_CATALOG,
        spec: proj.spec,
        facade: proj.facade,
        scope: proj.scope,
        ppnEnabled: proj.ppnEnabled,
      });

      expect(rabWithFurniture.total).toBe(baseRab.total);
      expect(rabWithFurniture.subtotal).toBe(baseRab.subtotal);
      expect(rabWithFurniture.rap.rap).toBe(baseRab.rap.rap);
    }
  });

  it("proyek dengan openings menyinkronkan jumlah_pintu, jumlah_jendela, luas_bukaan, luas_dinding_bersih, & total RAB + lolos validasi Zod", () => {
    const baseProj = SEED_PROJECTS[0];
    const baseVars = formulaVariables(baseProj.model);
    const baseRab = computeRab({
      model: baseProj.model,
      settings: DEFAULT_SETTINGS,
      catalog: SEED_CATALOG,
    });

    const customOpenings: Opening[] = [
      { id: "d1", roomIds: ["r1"], wallSegment: { x1: 0, y1: 0, x2: 1.0, y2: 0 }, type: "pintu", width: 1.0, height: 2.1, swing: "in", level: 0 },
      { id: "d2", roomIds: ["r1", "r2"], wallSegment: { x1: 2, y1: 0, x2: 2.9, y2: 0 }, type: "pintu_geser", width: 0.9, swing: "none", level: 0 },
      { id: "d3", roomIds: ["r2", "r3"], wallSegment: { x1: 3, y1: 0, x2: 3.8, y2: 0 }, type: "pintu", width: 0.8, swing: "in", level: 0 },
      { id: "w1", roomIds: ["r1"], wallSegment: { x1: 0, y1: 2, x2: 1.5, y2: 2 }, type: "jendela", width: 1.5, level: 0 },
      { id: "w2", roomIds: ["r2"], wallSegment: { x1: 2, y1: 2, x2: 3.2, y2: 2 }, type: "jendela", width: 1.2, height: 1.4, level: 0 },
      { id: "b1", roomIds: ["r3"], wallSegment: { x1: 4, y1: 2, x2: 4.6, y2: 2 }, type: "bouvenlight", width: 0.6, level: 0 },
    ];
    // Luas bukaan = 1.0*2.1 + 0.9*2.0 + 0.8*2.0 + 1.5*1.2 + 1.2*1.4 + 0.6*0.5 = 2.1 + 1.8 + 1.6 + 1.8 + 1.68 + 0.3 = 9.28 m2
    const alt = generateLayouts(
      { area: 45, floors: 1, bedrooms: 2, bathrooms: 1, roadDirection: 0, seed: 45 },
      1,
    )[0];

    const updatedProj = {
      ...baseProj,
      model: {
        ...baseProj.model,
        openings: customOpenings,
        furniture: alt.furniture,
      },
    };
    const schemaCheck = validateProject(updatedProj);
    expect(schemaCheck.ok).toBe(true);

    const g = deriveGeometry(updatedProj.model);
    expect(g.doorCount).toBe(3);
    expect(g.windowCount).toBe(3);
    expect(g.openingArea).toBeCloseTo(9.28, 2);

    const vars = formulaVariables(updatedProj.model);
    expect(vars.jumlah_pintu).toBe(3);
    expect(vars.jumlah_jendela).toBe(3);
    expect(vars.luas_bukaan).toBeCloseTo(9.28, 2);
    expect(vars.luas_dinding_bersih).not.toBe(baseVars.luas_dinding_bersih);

    const updatedRab = computeRab({
      model: updatedProj.model,
      settings: DEFAULT_SETTINGS,
      catalog: SEED_CATALOG,
    });
    expect(updatedRab.total).not.toBe(baseRab.total);
  });
});
