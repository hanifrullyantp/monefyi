import { describe, expect, it } from "vitest";
import { searchArchitecturalLayouts } from "./search";
import { evaluateLayout } from "./evaluate";
import { assessFeasibility } from "./feasibility";
import { generateLayouts, generateLayoutsLegacy } from "../geometry/solver";
import { rectToPolygon } from "../geometry/polygon";
import type { LayoutBrief } from "../data/types";

describe("Mesin Pencari Denah Arsitektur (Fase 1B)", () => {
  it("menghasilkan 0 pelanggaran keras pada brief layak 1 lantai & 2 lantai serta L1-L2 tangga sejajar", () => {
    const briefs: LayoutBrief[] = [
      { area: 70, floors: 2, bedrooms: 3, bathrooms: 2, roadDirection: 0, seed: 1 },
      { area: 90, floors: 1, bedrooms: 3, bathrooms: 2, roadDirection: 90, seed: 1 },
      { area: 120, floors: 2, bedrooms: 4, bathrooms: 3, roadDirection: 180, seed: 1 },
      { area: 150, floors: 1, bedrooms: 4, bathrooms: 3, roadDirection: 270, seed: 1 },
    ];

    for (const brief of briefs) {
      expect(assessFeasibility(brief).feasible).toBe(true);
      const alts = searchArchitecturalLayouts(brief, 3);
      expect(alts.length).toBe(3);
      const best = alts[0];
      expect(best.feasible).toBe(true);
      expect(best.roadBearing).toBe(brief.roadDirection);
      expect(best.openings && best.openings.length).toBeGreaterThan(0);
      expect(best.architectNotes && best.architectNotes.length).toBeGreaterThanOrEqual(3);

      const ev = evaluateLayout(best, brief);
      expect(ev.hard).toEqual([]);
      expect(ev.passedHard).toBe(true);
      if (brief.floors > 1) {
        expect(ev.metrics.tanggaAligned).toBe(true);
      }
    }
  });

  it("tetap menghasilkan layout fallback + alasan defisit pada brief tak layak", () => {
    const tightBrief: LayoutBrief = { area: 45, floors: 1, bedrooms: 3, bathrooms: 2, roadDirection: 0, seed: 45 };
    const alts = generateLayouts(tightBrief, 3);
    expect(alts.length).toBe(3);
    expect(alts[0].feasible).toBe(false);
    expect(alts[0].feasibilityReasons?.length).toBeGreaterThan(0);
    expect(alts[0].architectNotes?.some((n) => /defisit|standar|luas/i.test(n))).toBe(true);
    expect(alts[0].rooms.filter((r) => r.fungsi === "kamar_utama" || r.fungsi === "kamar_tidur").length).toBe(3);
  });

  it("menjaga roadBearing kanonik tanpa memutar poligon, tetap merespons orientasi barat", () => {
    const north = searchArchitecturalLayouts({ area: 90, floors: 1, bedrooms: 3, bathrooms: 2, roadDirection: 0, seed: 7 }, 1)[0];
    const east = searchArchitecturalLayouts({ area: 90, floors: 1, bedrooms: 3, bathrooms: 2, roadDirection: 90, seed: 7 }, 1)[0];
    expect(north.roadBearing).toBe(0);
    expect(east.roadBearing).toBe(90);
    // Kedua denah menjaga konvensi teras/carport di y = 0
    for (const alt of [north, east]) {
      const frontRooms = alt.rooms.filter((r) => r.fungsi === "teras" || r.fungsi === "carport");
      expect(frontRooms.some((r) => r.polygon.some((p) => Math.abs(p.y) < 0.05))).toBe(true);
    }
  });

  it("mendukung fixedLevels & koeksistensi generateLayoutsLegacy", () => {
    const fixedFp = rectToPolygon({ x: 0, y: 0, w: 10, h: 9 });
    const brief: LayoutBrief = { area: 90, floors: 1, bedrooms: 3, bathrooms: 2, roadDirection: 0, seed: 12 };
    const alts = generateLayouts(brief, 2, [
      { index: 0, height: 3.2, footprint: { shape: "persegi", width: 10, depth: 9, points: fixedFp } },
    ]);
    expect(alts[0].levels[0].footprint.points).toEqual(fixedFp);

    const legacy = generateLayoutsLegacy(brief, 2);
    expect(legacy.length).toBe(2);
    expect(legacy[0].rooms.length).toBeGreaterThanOrEqual(6);
  });

  it("nextGen search opt-in mengembalikan metadata MEP/taman, sedangkan default tetap legacy", () => {
    const brief: LayoutBrief = { area: 70, floors: 1, bedrooms: 3, bathrooms: 2, roadDirection: 0, seed: 45 };
    const legacy = searchArchitecturalLayouts(brief, 1);
    const nextGen = searchArchitecturalLayouts(brief, 1, undefined, { nextGen: true });
    expect(legacy[0]?.mep).toBeUndefined();
    expect(nextGen[0]?.mep).toBeDefined();
    expect(nextGen[0]?.mepTakeoff).toBeDefined();
    expect(nextGen[0]?.gardens).toBeDefined();
    expect(nextGen[0]?.bioclimatic).toBeDefined();
  });
});
