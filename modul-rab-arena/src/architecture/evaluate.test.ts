import { describe, expect, it } from "vitest";
import type { LayoutBrief, Level, Room, RoomFunction } from "../data/types";
import { rectToPolygon } from "../geometry/polygon";
import { EVALUATE_THRESHOLDS, evaluateLayout, type EvaluatableLayout, type LayoutOpening } from "./evaluate";

function makeRoom(
  id: string,
  fungsi: RoomFunction,
  rect: { x: number; y: number; w: number; h: number },
  level = 0,
): Room {
  return {
    id,
    name: `${fungsi}-${id}`,
    fungsi,
    level,
    polygon: rectToPolygon(rect),
    wet: fungsi === "kamar_mandi" || fungsi === "dapur" || fungsi === "cuci",
  };
}

function makeRectLevel(index: number, w: number, h: number): Level {
  return {
    index,
    height: 3.2,
    footprint: {
      shape: "persegi",
      width: w,
      depth: h,
      points: rectToPolygon({ x: 0, y: 0, w, h }),
    },
  };
}

const baseBrief1F: LayoutBrief = {
  area: 60,
  floors: 1,
  bedrooms: 2,
  bathrooms: 1,
  roadDirection: 0,
  seed: 1,
};

function makeGood1FLayout(openings?: LayoutOpening[]): EvaluatableLayout {
  // Footprint 10 x 6 (60 m2):
  // Depan (y=0..2.5): teras (0,0,2.5,2.5) [6.25? -> wait: minSide 1.2, area 2.5], ruang_tamu (2.5,0,3.5,2.5)=8.75, kamar_utama (6,0,4,2.5)=10 (Wait: zoning prefers kamar_utama at back, let's put carport/ruang_tamu/teras at front!)
  // Let's use 8 x 9 = 72 m2:
  // Front y=0..3: teras (0,0,2.5,1.5)=3.75, ruang_tamu (2.5,0,3.5,3)=10.5, ruang_keluarga (0,1.5,2.5,4)=10 -> wait fill cleanly!
  // 8 x 8 = 64 m2:
  // y=0..3: teras (0,0,2,3)=6, ruang_tamu (2,0,3,3)=9, dapur (5,0,3,3)=9 -> dapur at front lowers zoning but passes hard rules; or put kamar_tidur at back!
  // Better 8 x 8 = 64 m2:
  // y=0..2.5 (h=2.5): teras (0,0,2.5,2.5)=6.25, ruang_tamu (2.5,0,5.5,2.5)=13.75
  // y=2.5..5.0 (h=2.5): ruang_keluarga (0,2.5,4,2.5)=10, dapur (4,2.5,2.5,2.5)=6.25, kamar_mandi (6.5,2.5,1.5,2.5)=3.75
  // y=5.0..8.0 (h=3.0): kamar_utama (0,5,4,3)=12, kamar_tidur (4,5,4,3)=12
  return {
    id: "good-1f",
    typology: "linear",
    label: "Good 1F",
    seed: 1,
    area: 64,
    levels: [makeRectLevel(0, 8, 8)],
    rooms: [
      makeRoom("teras", "teras", { x: 0, y: 0, w: 2.5, h: 2.5 }),
      makeRoom("tamu", "ruang_tamu", { x: 2.5, y: 0, w: 5.5, h: 2.5 }),
      makeRoom("keluarga", "ruang_keluarga", { x: 0, y: 2.5, w: 4, h: 2.5 }),
      makeRoom("km", "kamar_mandi", { x: 4, y: 2.5, w: 1.5, h: 2.5 }),
      makeRoom("dapur", "dapur", { x: 5.5, y: 2.5, w: 2.5, h: 2.5 }),
      makeRoom("ku", "kamar_utama", { x: 0, y: 5, w: 4, h: 3 }),
      makeRoom("kt", "kamar_tidur", { x: 4, y: 5, w: 4, h: 3 }),
    ],
    score: { total: 100, areaFit: 100, circulation: 100, plumbing: 100, daylight: 100, notes: [] },
    openings,
  };
}

describe("architecture/evaluate", () => {
  it("meloloskan denah 1 lantai yang memenuhi semua aturan keras", () => {
    const res = evaluateLayout(makeGood1FLayout(), baseBrief1F);
    expect(res.hard).toEqual([]);
    expect(res.passedHard).toBe(true);
    expect(res.metrics.doorGraphMode).toBe("inferred_optimistic");
    expect(res.soft.total).toBeGreaterThan(70);
    expect(res.circulationRatio).toBeGreaterThan(0);
    expect(res.circulationRatio).toBeLessThan(1);
  });

  it("memakai graf pintu eksplisit bila `openings` tersedia dan mendeteksi unreachable", () => {
    // Dengan openings eksplisit, jika kt tidak diberi pintu maka harus unreachable
    const openings: LayoutOpening[] = [
      { kind: "pintu", level: 0, roomIds: ["teras"], toExterior: true, isEntry: true },
      { kind: "pintu", level: 0, roomIds: ["teras", "tamu"] },
      { kind: "pintu", level: 0, roomIds: ["tamu", "keluarga"] },
      { kind: "pintu", level: 0, roomIds: ["keluarga", "dapur"] },
      { kind: "pintu", level: 0, roomIds: ["keluarga", "km"] },
      { kind: "pintu", level: 0, roomIds: ["keluarga", "ku"] },
      // sengaja tidak ada pintu ke "kt"
    ];
    const res = evaluateLayout(makeGood1FLayout(openings), baseBrief1F);
    expect(res.metrics.doorGraphMode).toBe("explicit");
    expect(res.hard.some((v) => v.code === "unreachable" && v.roomIds.includes("kt"))).toBe(true);
  });

  it("mendeteksi bedroom_passthrough ketika ruang non-tidur hanya bisa dicapai lewat kamar tidur", () => {
    const openings: LayoutOpening[] = [
      { kind: "pintu", level: 0, roomIds: ["teras"], isEntry: true, toExterior: true },
      { kind: "pintu", level: 0, roomIds: ["teras", "tamu"] },
      { kind: "pintu", level: 0, roomIds: ["tamu", "ku"] },
      { kind: "pintu", level: 0, roomIds: ["ku", "dapur"] },
      { kind: "pintu", level: 0, roomIds: ["tamu", "keluarga"] },
      { kind: "pintu", level: 0, roomIds: ["keluarga", "km"] },
      { kind: "pintu", level: 0, roomIds: ["keluarga", "kt"] },
    ];
    const res = evaluateLayout(makeGood1FLayout(openings), baseBrief1F);
    expect(res.hard.some((v) => v.code === "bedroom_passthrough" && v.roomIds.includes("dapur"))).toBe(true);
  });

  it("mendeteksi km_via_bedroom jika KM satu-satunya hanya bisa dicapai lewat kamar tidur", () => {
    const openings: LayoutOpening[] = [
      { kind: "pintu", level: 0, roomIds: ["teras"], isEntry: true, toExterior: true },
      { kind: "pintu", level: 0, roomIds: ["teras", "tamu"] },
      { kind: "pintu", level: 0, roomIds: ["tamu", "keluarga"] },
      { kind: "pintu", level: 0, roomIds: ["keluarga", "dapur"] },
      { kind: "pintu", level: 0, roomIds: ["keluarga", "ku"] },
      { kind: "pintu", level: 0, roomIds: ["keluarga", "kt"] },
      { kind: "pintu", level: 0, roomIds: ["ku", "km"] },
    ];
    const res = evaluateLayout(makeGood1FLayout(openings), baseBrief1F);
    expect(res.hard.some((v) => v.code === "km_via_bedroom" && v.roomIds.includes("km"))).toBe(true);
  });

  it("mengizinkan KM dalam di kamar_utama L2 bila sudah ada KM umum di L1", () => {
    const brief2F: LayoutBrief = { area: 96, floors: 2, bedrooms: 2, bathrooms: 2, roadDirection: 0, seed: 1 };
    const layout2F: EvaluatableLayout = {
      id: "2f-ensuite",
      typology: "linear",
      label: "2F",
      seed: 1,
      area: 96,
      levels: [makeRectLevel(0, 8, 6), makeRectLevel(1, 8, 6)],
      rooms: [
        // L1
        makeRoom("teras", "teras", { x: 0, y: 0, w: 2.5, h: 2 }, 0),
        makeRoom("tamu", "ruang_tamu", { x: 2.5, y: 0, w: 3.5, h: 3 }, 0),
        makeRoom("tangga1", "tangga", { x: 6, y: 0, w: 2, h: 3 }, 0),
        makeRoom("dapur", "dapur", { x: 0, y: 3, w: 4, h: 3 }, 0),
        makeRoom("km1", "kamar_mandi", { x: 4, y: 3, w: 2, h: 3 }, 0),
        // L2
        makeRoom("tangga2", "tangga", { x: 6, y: 0, w: 2, h: 3 }, 1),
        makeRoom("kel2", "ruang_keluarga", { x: 3, y: 0, w: 3, h: 3 }, 1),
        makeRoom("ku", "kamar_utama", { x: 0, y: 0, w: 3, h: 4 }, 1),
        makeRoom("km2", "kamar_mandi", { x: 0, y: 4, w: 3, h: 2 }, 1),
        makeRoom("kt", "kamar_tidur", { x: 3, y: 3, w: 5, h: 3 }, 1),
      ],
      score: { total: 90, areaFit: 90, circulation: 90, plumbing: 90, daylight: 90, notes: [] },
      openings: [
        { kind: "pintu", level: 0, roomIds: ["teras"], isEntry: true, toExterior: true },
        { kind: "pintu", level: 0, roomIds: ["teras", "tamu"] },
        { kind: "pintu", level: 0, roomIds: ["tamu", "tangga1"] },
        { kind: "pintu", level: 0, roomIds: ["tamu", "dapur"] },
        { kind: "pintu", level: 0, roomIds: ["tamu", "km1"] },
        { kind: "pintu", level: 1, roomIds: ["tangga2", "kel2"] },
        { kind: "pintu", level: 1, roomIds: ["kel2", "ku"] },
        { kind: "pintu", level: 1, roomIds: ["kel2", "kt"] },
        { kind: "pintu", level: 1, roomIds: ["ku", "km2"] },
      ],
    };
    const res = evaluateLayout(layout2F, brief2F);
    expect(res.hard.some((v) => v.code === "km_via_bedroom")).toBe(false);
    expect(res.hard.some((v) => v.code === "unreachable")).toBe(false);
  });

  it("mendeteksi no_exterior_wall, below_min_size, overlap, outside_footprint, carport_not_front, teras_not_front, dan tangga hilang L2", () => {
    const brief2F: LayoutBrief = { area: 80, floors: 2, bedrooms: 2, bathrooms: 1, roadDirection: 0, seed: 2 };
    const bad: EvaluatableLayout = {
      id: "bad",
      typology: "linear",
      label: "Bad",
      seed: 2,
      area: 80,
      levels: [makeRectLevel(0, 8, 5), makeRectLevel(1, 8, 5)],
      rooms: [
        // Teras di belakang (y=3..5, bukan y=0)
        makeRoom("teras", "teras", { x: 0, y: 3, w: 2, h: 2 }, 0),
        // Carport di belakang
        makeRoom("carport", "carport", { x: 2, y: 3, w: 6, h: 2 }, 0),
        // Ruang tamu menempel depan sebagai entri
        makeRoom("tamu", "ruang_tamu", { x: 0, y: 0, w: 4, h: 3 }, 0),
        // Kamar tidur kekecilan (< 9.0 m2) dan keluar footprint (x=7..10)
        makeRoom("kt1", "kamar_tidur", { x: 7, y: 0, w: 3, h: 2.5 }, 0),
        // Ruang keluarga di tengah tanpa dinding luar (dikelilingi) & overlap dengan tamu
        makeRoom("kel", "ruang_keluarga", { x: 2, y: 1.5, w: 3, h: 2 }, 0),
        // KM kecil (< 1.8 m2)
        makeRoom("km", "kamar_mandi", { x: 5, y: 1, w: 1.2, h: 1.2 }, 0),
        // L2 tanpa tangga
        makeRoom("ku2", "kamar_utama", { x: 0, y: 0, w: 4, h: 3 }, 1),
      ],
      score: { total: 50, areaFit: 50, circulation: 50, plumbing: 50, daylight: 50, notes: [] },
    };

    const res = evaluateLayout(bad, brief2F);
    const codes = new Set(res.hard.map((v) => v.code));
    expect(codes.has("teras_not_front")).toBe(true);
    expect(codes.has("carport_not_front")).toBe(true);
    expect(codes.has("below_min_size")).toBe(true);
    expect(codes.has("outside_footprint")).toBe(true);
    expect(codes.has("overlap")).toBe(true);
    expect(codes.has("no_exterior_wall")).toBe(true);
    expect(codes.has("unreachable")).toBe(true);
    expect(res.metrics.tanggaAligned).toBe(false);
  });

  it("menghukum proporsi ruangan sempit memanjang (> 2.5) pada skor proportion", () => {
    const elongated: EvaluatableLayout = {
      id: "elongated",
      typology: "linear",
      label: "Elongated",
      seed: 3,
      area: 45,
      levels: [makeRectLevel(0, 9, 5)],
      rooms: [
        makeRoom("teras", "teras", { x: 0, y: 0, w: 2, h: 1.5 }),
        makeRoom("tamu", "ruang_tamu", { x: 2, y: 0, w: 7, h: 1.5 }), // rasio 4.67 > 2.5
        makeRoom("ku", "kamar_utama", { x: 0, y: 1.5, w: 7, h: 1.5 }), // rasio 4.67 > 2.5
        makeRoom("dapur", "dapur", { x: 0, y: 3, w: 6, h: 2 }), // rasio 3.0 > 2.5
        makeRoom("km", "kamar_mandi", { x: 7, y: 1.5, w: 2, h: 3.5 }),
      ],
      score: { total: 80, areaFit: 80, circulation: 80, plumbing: 80, daylight: 80, notes: [] },
    };
    const res = evaluateLayout(elongated, baseBrief1F);
    expect(res.metrics.elongatedRoomCount).toBeGreaterThanOrEqual(3);
    expect(res.soft.proportion).toBeLessThan(70);
    expect(EVALUATE_THRESHOLDS.maxRoomAspectRatio).toBe(2.5);
  });
});
