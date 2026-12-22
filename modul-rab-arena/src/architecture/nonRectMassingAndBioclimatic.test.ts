import { describe, expect, it } from "vitest";
import { createBuildingModel, DEFAULT_SETTINGS } from "../data/config";
import { SEED_CATALOG } from "../data/catalog";
import { computeRab } from "../engine/rab";
import { isOrthogonalPolygon, polygonArea } from "../geometry/polygon";
import { DENAH_FIXTURES } from "./fixtures/denahFixtures";
import { generateMassingCandidates, summarizeMassingDiversity } from "./massingTypologies";
import { planGardens } from "./openingsAndBioclimatic";
import { solveFloorPlanNextGen } from "./solverV2";

const MASSING_INPUT = {
  landWidthM: 10,
  landDepthM: 14,
  floors: 1,
  levelAreaM2: 70,
  gsbFrontM: 3,
  sideSetbackM: 1,
  rearSetbackM: 1.5,
  kdbMaxRatio: 0.6,
  kdhMinRatio: 0.2,
  roadSides: ["front" as const],
  lotShape: "persegi" as const,
  seed: 11,
};

describe("Generator massa denah non-kotak", () => {
  it("menghasilkan beragam tipologi ortogonal yang valid KDB/GSB, deterministik", () => {
    const a = generateMassingCandidates(MASSING_INPUT);
    const b = generateMassingCandidates(MASSING_INPUT);
    expect(a.length).toBeGreaterThanOrEqual(5);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));

    const div = summarizeMassingDiversity(a);
    expect(div.distinctTypologies).toBeGreaterThanOrEqual(5);
    expect(div.validCount).toBeGreaterThanOrEqual(4);
    expect(div.maxReflexVertices).toBeGreaterThanOrEqual(2);

    for (const c of a) {
      expect(c.levels.length).toBe(1);
      const poly = c.levels[0].polygon;
      expect(isOrthogonalPolygon(poly)).toBe(true);
      expect(polygonArea(poly)).toBeGreaterThan(0);
      expect(c.kdbOk).toBe(true);
      expect(c.gsbOk).toBe(true);
      expect(c.perimeterM).toBeGreaterThan(0);
      expect(c.roof.roofAreaM2).toBeGreaterThanOrEqual(c.footprintAreaM2);
      expect(c.columnSites.all.length).toBeGreaterThanOrEqual(4);
      expect(c.score).toBeGreaterThan(0);
    }
    const nonRect = a.filter((c) => c.typology !== "RECTANGULAR");
    expect(nonRect.length).toBeGreaterThanOrEqual(4);
    for (const c of nonRect) expect(c.reflexVertexCount).toBeGreaterThan(0);
  });

  it("merespons lahan sempit dengan tipologi memanjang/inner courtyard, bukan hanya kotak", () => {
    const narrow = generateMassingCandidates({
      ...MASSING_INPUT,
      landWidthM: 6,
      landDepthM: 18,
      levelAreaM2: 54,
      lotShape: "sempit",
      seed: 3,
    });
    expect(narrow.length).toBeGreaterThanOrEqual(3);
    expect(narrow.some((c) => c.kdbOk && c.gsbOk)).toBe(true);
    expect(narrow.some((c) => c.typology !== "RECTANGULAR" && c.kdbOk)).toBe(true);
  });

  it("merencanakan taman dari sisa lahan di luar footprint", () => {
    const ft = [
      { x: 1, y: 3 },
      { x: 7, y: 3 },
      { x: 7, y: 9 },
      { x: 1, y: 9 },
    ];
    const plan = planGardens({ site: { x: 0, y: 0, w: 10, h: 14 }, footprints: [ft], kdhMinRatio: 0.2 });
    expect(plan.gardens.length).toBeGreaterThan(0);
    expect(plan.greenAreaM2).toBeGreaterThan(0);
    expect(plan.kdhRatio).toBeGreaterThanOrEqual(0.2);
    for (const g of plan.gardens) expect(g.areaM2).toBeGreaterThan(0);
  });
});

describe("Solver denah next-gen: bioiklim + MEP + RAB", () => {
  const f02 = DENAH_FIXTURES.find((f) => f.id === "f02-medium-8x12-1l-3kt")!;
  const brief = {
    ...f02.brief,
    ...f02.extendedRequirements,
    strictV2: true,
    nextGen: true,
  } as Parameters<typeof solveFloorPlanNextGen>[0];

  it("melengkapi kandidat dengan bioclimatic report dan takeoff MEP", () => {
    const res = solveFloorPlanNextGen(brief, 2);
    expect(res.feasible).toBe(true);
    expect(res.candidates.length).toBeGreaterThan(0);
    expect(res.massingCandidates.length).toBeGreaterThan(0);
    expect(res.diversity.validCount).toBeGreaterThan(0);
    for (const alt of res.candidates) {
      expect(alt.bioclimatic).toBeDefined();
      expect(alt.bioclimatic!.score.total).toBeGreaterThanOrEqual(0);
      expect(alt.bioclimatic!.score.total).toBeLessThanOrEqual(100);
      expect(alt.mep).toBeDefined();
      expect(alt.mepTakeoff).toBeDefined();
      expect(alt.mep!.takeoff.lines.length).toBeGreaterThan(0);
      expect(alt.gardens).toBeDefined();
      expect(alt.softScoreBreakdown?.bioclimatic?.total).toBe(alt.bioclimatic!.score.total);
      expect(alt.openings!.length).toBeGreaterThan(0);
    }
    expect(res.candidates[0].mep!.lighting.length).toBeGreaterThan(0);
  });

  it("takeoff MEP mengalir ke computeRab sebagai item mep.* tanpa menggandakan item lama", () => {
    const res = solveFloorPlanNextGen(brief, 1);
    const cand = res.candidates[0];
    const model = {
      ...createBuildingModel({
        area: Math.round(cand.area),
        floors: cand.levels.length,
        bedrooms: f02.brief.bedrooms,
        bathrooms: f02.brief.bathrooms,
      }),
      levels: cand.levels,
      rooms: cand.rooms,
      openings: cand.openings ?? [],
      walls: cand.walls ?? [],
      mepTakeoff: cand.mepTakeoff,
    };
    const rab = computeRab({ model, settings: DEFAULT_SETTINGS, catalog: SEED_CATALOG });
    const custom = rab.items.filter((i) => i.custom);
    expect(custom.length).toBe(cand.mepTakeoff!.totalNewItems);
    expect(custom.every((i) => i.relasi === "mep")).toBe(true);
    expect(custom.every((i) => i.volume > 0 && i.amount > 0)).toBe(true);
    const titikListrik = rab.items.find((i) => i.workItemId === "listrik.titik");
    const titikAir = rab.items.find((i) => i.workItemId === "sanitair.air");
    expect(titikListrik?.volume).toBe(cand.mepTakeoff!.electricalPointCount);
    expect(titikAir?.volume).toBe(cand.mepTakeoff!.waterPointCount);
  });
});
