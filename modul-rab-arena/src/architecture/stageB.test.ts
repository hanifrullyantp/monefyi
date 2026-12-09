import { describe, expect, it } from "vitest";
import { createBuildingModel } from "../data/config";
import type { FurnitureItem, Level, Opening, Room } from "../data/types";
import { rectToPolygon } from "../geometry/polygon";
import { validateLayout } from "../geometry/validate";
import { DENAH_FIXTURES } from "./fixtures/denahFixtures";
import { generateFurnitureForLayout } from "./furniture";
import { searchArchitecturalLayouts } from "./search";
import { validateFloorPlan } from "./validator";
import {
  computeDoorSwingPolygon,
  extractWallSegments,
  placeArchitecturalOpenings,
  slideOpeningOnWall,
} from "./wallsAndOpenings";
import { computeAxisDimensions, computeRoomLabelLayouts, verifyLabelPlacements } from "../viz3d/labelLayout";

const rect = (x: number, y: number, w: number, h: number) => rectToPolygon({ x, y, w, h });

function makeBaseTwoRoomHouse() {
  const fp = rect(0, 0, 8, 8);
  const levels: Level[] = [
    { index: 0, height: 3.2, footprint: { shape: "persegi", width: 8, depth: 8, points: fp } },
  ];
  const rooms: Room[] = [
    { id: "r-teras", name: "Teras", fungsi: "teras", level: 0, polygon: rect(0, 0, 3, 2), wet: false, zone: "depan" },
    { id: "r-tamu", name: "Ruang tamu", fungsi: "ruang_tamu", level: 0, polygon: rect(0, 2, 4, 3), wet: false, zone: "depan" },
    { id: "r-kor", name: "Koridor", fungsi: "koridor", level: 0, polygon: rect(3, 0, 1.2, 8), wet: false, zone: "tengah" },
    { id: "r-kt1", name: "Kamar utama", fungsi: "kamar_utama", level: 0, polygon: rect(4.2, 0, 3.8, 4), wet: false, zone: "belakang" },
    { id: "r-kt2", name: "Kamar tidur 1", fungsi: "kamar_tidur", level: 0, polygon: rect(4.2, 4, 3.8, 4), wet: false, zone: "belakang" },
    { id: "r-km", name: "Kamar mandi", fungsi: "kamar_mandi", level: 0, polygon: rect(0, 5, 3, 3), wet: true, zone: "belakang" },
  ];
  // Gunakan koridor lurus yang terhubung penuh tanpa celah antara tamu/km & kt1/kt2:
  const alignedRooms: Room[] = [
    { id: "r-teras", name: "Teras", fungsi: "teras", level: 0, polygon: rect(0, 0, 3.4, 2), wet: false, zone: "depan" },
    { id: "r-tamu", name: "Ruang tamu", fungsi: "ruang_tamu", level: 0, polygon: rect(0, 2, 3.4, 3.5), wet: false, zone: "depan" },
    { id: "r-km", name: "Kamar mandi", fungsi: "kamar_mandi", level: 0, polygon: rect(0, 5.5, 3.4, 2.5), wet: true, zone: "belakang" },
    { id: "r-kor", name: "Koridor", fungsi: "koridor", level: 0, polygon: rect(3.4, 0, 1.2, 8), wet: false, zone: "tengah" },
    { id: "r-kt1", name: "Kamar utama", fungsi: "kamar_utama", level: 0, polygon: rect(4.6, 0, 3.4, 4), wet: false, zone: "belakang" },
    { id: "r-kt2", name: "Kamar tidur 1", fungsi: "kamar_tidur", level: 0, polygon: rect(4.6, 4, 3.4, 4), wet: false, zone: "belakang" },
  ];
  return { fp, levels, rooms: alignedRooms, unused: rooms };
}

describe("Tahap B — Dinding, Bukaan Terikat, Validator & Label Bebas Tabrakan", () => {
  it("extractWallSegments & placeArchitecturalOpenings mengikat setiap bukaan ke WallSegment valid", () => {
    const { levels, rooms } = makeBaseTwoRoomHouse();
    const { walls, openings } = placeArchitecturalOpenings(rooms, levels);

    expect(walls.length).toBeGreaterThan(5);
    expect(openings.length).toBeGreaterThan(5);

    const wallMap = new Map(walls.map((w) => [w.id, w]));
    for (const op of openings) {
      expect(op.wallId).toBeTruthy();
      expect(typeof op.offsetM).toBe("number");
      const w = wallMap.get(op.wallId!);
      expect(w).toBeTruthy();
      expect(op.offsetM!).toBeGreaterThanOrEqual(0);
      expect(op.offsetM! + op.width).toBeLessThanOrEqual(w!.length + 1e-4);
    }

    const furniture = generateFurnitureForLayout(rooms, openings);
    const val = validateFloorPlan({ rooms, levels, openings, furniture, walls });
    expect(val.metrics.detachedOpenings).toBe(0);
    expect(val.metrics.doorCornerViolations).toBe(0);
    expect(val.metrics.doorSwingCollisions).toBe(0);
    expect(val.metrics.doorFurnitureCollisions).toBe(0);
    expect(val.metrics.doorWallCollisions).toBe(0);
  });

  it("slideOpeningOnWall menjaga clearance sudut >= 0,15 m dan menolak dinding terlalu pendek", () => {
    const { levels, rooms } = makeBaseTwoRoomHouse();
    const walls = extractWallSegments(rooms, levels);
    const longWall = walls.find((w) => w.kind === "interior" && w.length >= 2.0)!;
    const dummyOp: Opening = {
      id: "op-slide",
      width: 0.85,
      type: "pintu",
      kind: "pintu",
      level: 0,
      roomIds: longWall.roomIds,
      wallId: longWall.id,
      offsetM: 0.5,
      swing: "in",
    };

    const slidLeft = slideOpeningOnWall(dummyOp, longWall, 0.01);
    expect(slidLeft).not.toBeNull();
    expect(slidLeft!.offsetM!).toBeGreaterThanOrEqual(0.15 - 1e-4);

    const slidRight = slideOpeningOnWall(dummyOp, longWall, 99);
    expect(slidRight).not.toBeNull();
    expect(longWall.length - (slidRight!.offsetM! + slidRight!.width)).toBeGreaterThanOrEqual(0.15 - 1e-4);

    const tinyWall = { ...longWall, length: 0.5, b: { x: longWall.a.x + 0.5, y: longWall.a.y } };
    expect(slideOpeningOnWall(dummyOp, tinyWall, 0)).toBeNull();
  });

  it("menghindari tabrakan ayunan pada 2 pintu berdekatan di sudut koridor sempit", () => {
    const fp = rect(0, 0, 5, 5);
    const levels: Level[] = [{ index: 0, height: 3.2, footprint: { shape: "persegi", width: 5, depth: 5, points: fp } }];
    const rooms: Room[] = [
      { id: "r-teras", name: "Teras", fungsi: "teras", level: 0, polygon: rect(0, 0, 2, 1.5), wet: false },
      { id: "r-kor", name: "Koridor", fungsi: "koridor", level: 0, polygon: rect(0, 1.5, 1.1, 3.5), wet: false },
      { id: "r-km1", name: "Kamar mandi 1", fungsi: "kamar_mandi", level: 0, polygon: rect(1.1, 1.5, 1.9, 1.7), wet: true },
      { id: "r-km2", name: "Kamar mandi 2", fungsi: "kamar_mandi", level: 0, polygon: rect(1.1, 3.2, 3.9, 1.8), wet: true },
      { id: "r-k1", name: "Kamar utama", fungsi: "kamar_utama", level: 0, polygon: rect(3.0, 0, 2.0, 3.2), wet: false },
    ];
    const { walls, openings } = placeArchitecturalOpenings(rooms, levels);
    const val = validateFloorPlan({ rooms, levels, openings, walls });
    expect(val.metrics.doorSwingCollisions).toBe(0);
    expect(val.metrics.doorWallCollisions).toBe(0);
  });

  it("validator mendeteksi pelanggaran aturan keras dengan kode & pesan Indonesia yang tepat", () => {
    const fp = rect(0, 0, 6, 6);
    const levels: Level[] = [{ index: 0, height: 3.2, footprint: { shape: "persegi", width: 6, depth: 6, points: fp } }];
    const rooms: Room[] = [
      { id: "r-dapur", name: "Dapur", fungsi: "dapur", level: 0, polygon: rect(0, 0, 2, 2), wet: true }, // 4 m² < 4.5 m²
      { id: "r-ku", name: "Kamar utama", fungsi: "kamar_utama", level: 0, polygon: rect(2, 0, 2.2, 3), wet: false }, // 6.6 m² < 9 m² & 2.2 < 2.7
      { id: "r-km", name: "Kamar mandi", fungsi: "kamar_mandi", level: 0, polygon: rect(0, 2, 2, 1.1), wet: true }, // 2.2 m² < 3 m²
      { id: "r-makan", name: "Ruang makan", fungsi: "ruang_makan", level: 0, polygon: rect(0, 3.1, 6, 2.9), wet: false },
    ];
    const badOpenings: Opening[] = [
      // Pintu tabrakan dengan pintu lain + dekat sudut (< 0.15 m) + kamar via dapur
      {
        id: "op-bad-1",
        width: 0.85,
        type: "pintu",
        kind: "pintu",
        level: 0,
        roomIds: ["r-ku", "r-dapur"],
        swingRoomId: "r-ku",
        hingeEnd: "start",
        wallSegment: { x1: 2, y1: 0.02, x2: 2, y2: 0.87 },
        swing: "in",
      },
      {
        id: "op-bad-2",
        width: 0.85,
        type: "pintu",
        kind: "pintu",
        level: 0,
        roomIds: ["r-ku", "r-makan"],
        swingRoomId: "r-ku",
        hingeEnd: "start",
        wallSegment: { x1: 2, y1: 0.1, x2: 2, y2: 0.95 }, // jatuh di dinding salah & bertabrakan
        swing: "in",
      },
      // KM membuka ke ruang makan
      {
        id: "op-km-makan",
        width: 0.75,
        type: "pintu",
        kind: "pintu",
        level: 0,
        roomIds: ["r-km", "r-makan"],
        swingRoomId: "r-km",
        hingeEnd: "start",
        wallSegment: { x1: 0.4, y1: 3.1, x2: 1.15, y2: 3.1 },
        swing: "in",
      },
      // Jendela di dinding kiri dengan setback < 1.5 m
      {
        id: "op-win-nb",
        width: 1.0,
        height: 1.2,
        type: "jendela",
        kind: "jendela",
        level: 0,
        roomIds: ["r-makan"],
        wallSegment: { x1: 0, y1: 3.8, x2: 0, y2: 4.8 },
        toExterior: true,
        swing: "none",
      },
    ];
    const furn: FurnitureItem[] = [
      { id: "f1", roomId: "r-ku", kind: "kasur_queen", x: 2.1, y: 0.2, w: 1.6, d: 2.0, rotation: 0, level: 0 },
    ];

    const res = validateFloorPlan({
      rooms,
      levels,
      openings: badOpenings,
      furniture: furn,
      setbacks: { front: 3, left: 0, right: 0, back: 1 },
    });

    const codes = new Set(res.violations.map((v) => v.code));
    expect(res.passedHard).toBe(false);
    expect(codes.has("min_dapur")).toBe(true);
    expect(codes.has("min_kamar_utama")).toBe(true);
    expect(codes.has("min_kamar_mandi")).toBe(true);
    expect(codes.has("bedroom_via_kitchen")).toBe(true);
    expect(codes.has("km_opens_to_dining_kitchen")).toBe(true);
    expect(codes.has("door_swing_hits_furniture")).toBe(true);
    expect(codes.has("door_too_close_to_corner")).toBe(true);
    expect(codes.has("window_on_neighbor_boundary")).toBe(true);
    expect(codes.has("window_below_10pct")).toBe(true);

    // Pastikan juga validateLayout di editor menyalurkan pelanggaran bukaan/sirkulasi
    const baseModel = createBuildingModel({ area: 36, floors: 1, bedrooms: 1, bathrooms: 1 });
    const editorRes = validateLayout({ ...baseModel, levels, openings: badOpenings, furniture: furn }, rooms);
    expect(editorRes.issues.some((i) => i.code === "door_swing_hits_furniture")).toBe(true);
  });

  it("semua 12 fixture pasca-Tahap-B menghasilkan 0 tabrakan ayunan pintu & 0 label terpotong/timpa furnitur", () => {
    for (const fixture of DENAH_FIXTURES) {
      const alts = searchArchitecturalLayouts(fixture.brief, 1);
      const alt = alts[0];
      expect(alt).toBeTruthy();

      const rooms = alt.rooms;
      const levels = alt.levels;
      const openings = alt.openings ?? [];
      const furniture = alt.furniture ?? generateFurnitureForLayout(rooms, openings);
      const walls = alt.walls ?? extractWallSegments(rooms, levels);

      const val = validateFloorPlan({ rooms, levels, openings, furniture, walls });
      expect(val.metrics.doorSwingCollisions).toBe(0);
      expect(val.metrics.doorFurnitureCollisions).toBe(0);
      expect(val.metrics.detachedOpenings).toBe(0);

      for (const lv of levels) {
        const lvRooms = rooms.filter((r) => r.level === lv.index);
        const lvFurn = furniture.filter((f) => (f.level ?? 0) === lv.index);
        const lvOps = openings.filter((op) => (op.level ?? 0) === lv.index);
        const layouts = computeRoomLabelLayouts(lvRooms, lv.footprint.points, lvFurn, lvOps);
        const lblCheck = verifyLabelPlacements(layouts, lvRooms, lvFurn);
        expect(lblCheck.clippedCount).toBe(0);
        expect(lblCheck.furnitureOverlapCount).toBe(0);

        const dims = computeAxisDimensions(lvRooms, lv.footprint.points);
        expect(dims.totalW).toBeGreaterThan(0);
        expect(dims.totalH).toBeGreaterThan(0);
      }

      // Cek tiap polygon ayunan pintu benar-benar bebas
      for (const op of openings) {
        if (op.type === "pintu" && op.swing !== "none") {
          expect(computeDoorSwingPolygon(op, rooms)).not.toBeNull();
        }
      }
    }
  });
});

