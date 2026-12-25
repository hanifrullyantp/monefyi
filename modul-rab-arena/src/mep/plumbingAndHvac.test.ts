import { describe, expect, it } from "vitest";
import type { Room } from "../data/types";
import { pointInPolygon } from "../geometry/polygon";
import { planPlumbingAndHvac } from "./plumbingAndHvac";

function rectRoom(id: string, name: string, fungsi: Room["fungsi"], w: number, h: number): Room {
  return {
    id,
    name,
    fungsi,
    level: 1,
    polygon: [
      { x: 0, y: 0 },
      { x: w, y: 0 },
      { x: w, y: h },
      { x: 0, y: h },
    ],
    wet: fungsi === "kamar_mandi" || fungsi === "dapur" || fungsi === "cuci",
  };
}

function levelRoom(id: string, level: number, fungsi: Room["fungsi"], x: number, y: number): Room {
  return {
    ...rectRoom(id, id, fungsi, 2, 2),
    level,
    polygon: [{ x, y }, { x: x + 2, y }, { x: x + 2, y: y + 2 }, { x, y: y + 2 }],
  };
}

function bathroomFixtures(room: Room) {
  const bathroomKinds = ["closet", "shower", "washbasin", "floor_drain"];
  return planPlumbingAndHvac({ rooms: [room], seed: 7 }).plumbing.fixtures.filter((f) =>
    bathroomKinds.includes(f.kind),
  );
}

describe("planPlumbingAndHvac — fixture kamar mandi", () => {
  it("kamar mandi kecil (<= 5 m²) punya 4 fixture standar", () => {
    const fixtures = bathroomFixtures(rectRoom("km1", "KM 1", "kamar_mandi", 2, 2));
    expect(fixtures.map((f) => f.kind)).toEqual(["closet", "shower", "washbasin", "floor_drain"]);
    expect(fixtures.some((f) => f.label.includes("(basah)"))).toBe(false);
  });

  it("kamar mandi luas (> 5 m²) mendapat floor drain basah tambahan", () => {
    const fixtures = bathroomFixtures(rectRoom("km2", "KM 2", "kamar_mandi", 2, 3));
    expect(fixtures.map((f) => f.kind)).toEqual([
      "closet",
      "shower",
      "washbasin",
      "floor_drain",
      "floor_drain",
    ]);
    expect(fixtures.filter((f) => f.label.includes("(basah)"))).toHaveLength(1);
  });

  it("deterministik untuk seed dan input yang sama", () => {
    const room = rectRoom("km3", "KM 3", "kamar_mandi", 2.6, 2.2);
    const a = planPlumbingAndHvac({ rooms: [room], seed: 11 });
    const b = planPlumbingAndHvac({ rooms: [room], seed: 11 });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it.each([
    {
      name: "lahan cukup",
      site: { landWidthM: 10, landDepthM: 14 },
      footprint: [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 8 }, { x: 0, y: 8 }],
      expectsOutside: true,
    },
    {
      name: "lahan sempit",
      site: { landWidthM: 6, landDepthM: 8 },
      footprint: [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 8 }, { x: 0, y: 8 }],
      expectsOutside: false,
    },
    {
      name: "rumah L",
      site: { landWidthM: 10, landDepthM: 10 },
      footprint: [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 4 }, { x: 4, y: 4 }, { x: 4, y: 8 }, { x: 0, y: 8 }],
      expectsOutside: true,
    },
  ] as const)("menempatkan titik luar untuk $name berdasarkan point-in-polygon", ({ site, footprint, expectsOutside }) => {
    const result = planPlumbingAndHvac({
      rooms: [rectRoom("km-site", "KM Site", "kamar_mandi", 2, 2)],
      ...site,
      footprint: [...footprint],
      seed: 7,
    });
    const outside = result.plumbing.fixtures.filter((fixture) =>
      ["water_meter", "bio_septic_tank", "control_tank", "soakaway", "ac_outdoor"].includes(fixture.kind),
    );
    const outsideCount = outside.filter((fixture) => !pointInPolygon({ x: fixture.x, y: fixture.y }, [...footprint])).length;
    if (expectsOutside) {
      expect(outsideCount).toBeGreaterThan(0);
      expect(outside.some((fixture) => fixture.note === undefined && !pointInPolygon({ x: fixture.x, y: fixture.y }, [...footprint]))).toBe(true);
    } else {
      expect(outside.some((fixture) => fixture.note?.includes("lahan tidak diketahui atau ruang di luar footprint tidak cukup"))).toBe(true);
    }
  });

  it("memakai baseLevel untuk semua pipa tujuan luar dan hasil level 0/1 identik selain pergeseran level", () => {
    const makeInput = (baseLevel: number) => ({
      rooms: [levelRoom("km", baseLevel, "kamar_mandi", 0, 0), levelRoom("kamar", baseLevel + 1, "kamar_tidur", 0, 4)],
      landWidthM: 12,
      landDepthM: 16,
      footprint: [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 8 }, { x: 0, y: 8 }],
      seed: 13,
    });
    const zero = planPlumbingAndHvac(makeInput(0)).plumbing;
    const one = planPlumbingAndHvac(makeInput(1)).plumbing;
    const normalize = (value: typeof zero) => ({
      fixtures: value.fixtures.map(({ level, ...fixture }) => fixture),
      pipes: value.pipes.map(({ level, points, ...pipe }) => ({ ...pipe, points })),
      cleanWaterTrunkM: value.cleanWaterTrunkM,
      cleanWaterBranchM: value.cleanWaterBranchM,
      blackwaterTrunkM: value.blackwaterTrunkM,
      blackwaterBranchM: value.blackwaterBranchM,
      greywaterTrunkM: value.greywaterTrunkM,
      greywaterBranchM: value.greywaterBranchM,
      rainwaterM: value.rainwaterM,
      condensateM: value.condensateM,
    });
    expect(normalize(zero)).toEqual(normalize(one));
    const outsideIds = new Set(zero.fixtures.filter((f) => ["bio_septic_tank", "control_tank", "soakaway"].includes(f.kind)).map((f) => f.id));
    expect(zero.pipes.filter((p) => outsideIds.has(p.to)).every((p) => p.level === 0)).toBe(true);
    expect(one.pipes.filter((p) => outsideIds.has(p.to)).every((p) => p.level === 1)).toBe(true);
  });

  it("menghindari tumpang tindih titik luar, memberi label meter dari titik resolved, dan mempertahankan AC lantai atas di dinding", () => {
    const result = planPlumbingAndHvac({
      rooms: [levelRoom("utama", 0, "kamar_utama", 0, 0), levelRoom("atas", 1, "kamar_tidur", 0, 4)],
      landWidthM: 14,
      landDepthM: 18,
      footprint: [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 8 }, { x: 0, y: 8 }],
      seed: 5,
    });
    const outside = result.plumbing.fixtures.filter((fixture) =>
      ["water_meter", "bio_septic_tank", "control_tank", "soakaway", "ac_outdoor"].includes(fixture.kind),
    );
    const coordinates = outside.map((fixture) => `${fixture.x},${fixture.y}`);
    expect(new Set(coordinates).size).toBe(coordinates.length);
    for (let i = 0; i < outside.length; i++) {
      for (let j = i + 1; j < outside.length; j++) {
        expect(Math.hypot(outside[i].x - outside[j].x, outside[i].y - outside[j].y)).toBeGreaterThanOrEqual(0.5);
      }
    }
    const meter = outside.find((fixture) => fixture.kind === "water_meter")!;
    expect(meter.label.includes("PERLU VERIFIKASI")).toBe(meter.note !== undefined);
    const upperAc = outside.find((fixture) => fixture.kind === "ac_outdoor" && fixture.label.includes("atas"));
    expect(upperAc).toBeDefined();
    expect(upperAc!.note).toContain("Posisi luar tidak dapat dipastikan");
  });
});
