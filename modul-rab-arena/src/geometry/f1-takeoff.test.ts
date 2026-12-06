import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createBuildingModel, DEFAULT_SETTINGS, rectFootprint } from "../data/config";
import type { BuildingModel, Catalog, Room } from "../data/types";
import { computeRab } from "../engine/rab";
import { deriveGeometry, formulaVariables } from "./derived";
import { buildAutoRooms } from "./layout";
import { rectToPolygon, round2 } from "./polygon";
import { computeStructuralTakeoff } from "./structuralTakeoff";

const REPO_ROOT = path.resolve(__dirname, "../../..");
const KATALOG_PATH = path.join(REPO_ROOT, "data/katalog/se-47-2026/katalog.json");
const KATALOG = JSON.parse(fs.readFileSync(KATALOG_PATH, "utf8")) as Catalog;

const rect = (x: number, y: number, w: number, h: number) => rectToPolygon({ x, y, w, h });

describe("F1 — Takeoff geometri jujur, anti-hitung-ganda & bekisting 1 lantai", () => {
  it("mengecualikan sisi terbuka teras/carport dan sekat open-plan dari dinding bata tanpa mengurangi grid struktur 2 lantai", () => {
    const rooms: Room[] = [
      { id: "r-teras", name: "Teras", fungsi: "teras", level: 0, polygon: rect(0, 0, 3, 1.5), wet: false },
      { id: "r-tamu", name: "Ruang Tamu", fungsi: "ruang_tamu", level: 0, polygon: rect(3, 0, 3, 2.5), wet: false },
      { id: "r-dapur", name: "Dapur", fungsi: "dapur", level: 0, polygon: rect(0, 1.5, 3, 2.5), wet: true },
      { id: "r-kt", name: "Kamar Tidur", fungsi: "kamar_tidur", level: 0, polygon: rect(0, 4, 4, 3), wet: false },
      { id: "r-km", name: "Kamar Mandi", fungsi: "kamar_mandi", level: 0, polygon: rect(4, 4, 2, 3), wet: true },
    ];
    // Tata letak 6x6 rapat (tanpa overlap, rasio ruangan kompak): teras 2x1.5, tamu 4x1.5, dapur 3.5x1.5, makan 2.5x1.5, KT 4x3, KM 2x3
    const roomsOpen: Room[] = [
      { id: "r-teras", name: "Teras", fungsi: "teras", level: 0, polygon: rect(0, 0, 2, 1.5), wet: false },
      { id: "r-tamu", name: "Ruang Tamu", fungsi: "ruang_tamu", level: 0, polygon: rect(2, 0, 4, 1.5), wet: false },
      { id: "r-dapur", name: "Dapur", fungsi: "dapur", level: 0, polygon: rect(0, 1.5, 3.5, 1.5), wet: true },
      { id: "r-makan", name: "Ruang Makan", fungsi: "ruang_makan", level: 0, polygon: rect(3.5, 1.5, 2.5, 1.5), wet: false },
      { id: "r-kt", name: "Kamar Tidur", fungsi: "kamar_tidur", level: 0, polygon: rect(0, 3, 4, 3), wet: false },
      { id: "r-km", name: "Kamar Mandi", fungsi: "kamar_mandi", level: 0, polygon: rect(4, 3, 2, 3), wet: true },
    ];
    void rooms;

    const base1lt = createBuildingModel({ area: 36, floors: 1, bedrooms: 1, bathrooms: 1 });
    const m1: BuildingModel = {
      ...base1lt,
      levels: [{ index: 0, height: 3.2, footprint: rectFootprint(6, 6) }],
      rooms: roomsOpen,
    };
    const g1 = deriveGeometry(m1);
    // Tinggi dinding netto = 3.2 - 0.2 = 3.0 m
    // Sisi teras luar (2 + 1.5 = 3.5) digantikan bidang temu teras<->tamu/dapur (3.5), bukan dihitung 2x di inner!
    // Sekat open-plan tamu<->dapur (3.0 m) tidak dihitung dinding bata; hanya dapur<->KT/KM (6 m) + KT<->KM (3 m) = 9 m.
    expect(g1.wallOuterArea).toBeCloseTo(24 * 3.0, 2);
    expect(g1.wallInnerArea).toBeCloseTo(9 * 3.0, 2);
    expect(g1.netWallArea).toBe(round2(Math.max(0, g1.wallOuterArea + g1.wallInnerArea - g1.openingArea)));

    // Untuk 2 lantai, grid struktur menjaga kontinuitas balok di zona open-plan (> masonry inner)
    const m2Base = createBuildingModel({ area: 72, floors: 2, bedrooms: 2, bathrooms: 1 });
    const roomsL1 = roomsOpen.map((r) => ({ ...r, id: `${r.id}-L1`, level: 1 }));
    const m2: BuildingModel = {
      ...m2Base,
      levels: [
        { index: 0, height: 3.2, footprint: rectFootprint(6, 6) },
        { index: 1, height: 3.2, footprint: rectFootprint(6, 6) },
      ],
      rooms: [...roomsOpen, ...roomsL1],
    };
    const g2 = deriveGeometry(m2);
    expect(g2.interiorWallLength).toBeGreaterThan(g1.interiorWallLength * 2);
  });

  it("tidak menghitung ganda carport pada lantai.keramik vs eksterior.carport dan menyesuaikan keramik basah per kelas finishing", () => {
    const rooms: Room[] = [
      { id: "r-car", name: "Carport", fungsi: "carport", level: 0, polygon: rect(0, 0, 3, 5), wet: false },
      { id: "r-ter", name: "Teras", fungsi: "teras", level: 0, polygon: rect(3, 0, 3, 1.5), wet: false },
      { id: "r-tamu", name: "Ruang Tamu", fungsi: "ruang_tamu", level: 0, polygon: rect(3, 1.5, 3, 3.5), wet: false },
      { id: "r-km", name: "Kamar Mandi", fungsi: "kamar_mandi", level: 0, polygon: rect(0, 5, 6, 0.7), wet: true },
      { id: "r-dpr", name: "Dapur", fungsi: "dapur", level: 0, polygon: rect(0, 5.7, 6, 2.3), wet: true },
    ];
    const baseStd = createBuildingModel({ area: 48, floors: 1, finishing: "standar", carport: true });
    const mStd: BuildingModel = {
      ...baseStd,
      area: 48,
      levels: [{ index: 0, height: 3.2, footprint: rectFootprint(6, 8) }],
      rooms,
    };
    const mMen: BuildingModel = { ...mStd, finishing: "menengah" };

    const g = deriveGeometry(mStd);
    // Kamar mandi 6 x 0.7 (area = 4.2, perim = 13.4) dikap ke keliling kompak 4.4*sqrt(4.2) = ~9.02 m
    expect(g.bathroomPerimeter).toBeLessThan(10);

    const rabStd = computeRab({ model: mStd, settings: DEFAULT_SETTINGS, catalog: KATALOG, iterations: 10 });
    const rabMen = computeRab({ model: mMen, settings: DEFAULT_SETTINGS, catalog: KATALOG, iterations: 10 });

    const keramikLantai = rabStd.items.find((i) => i.workItemId === "lantai.keramik")!;
    const eksteriorCarport = rabStd.items.find((i) => i.workItemId === "eksterior.carport")!;
    expect(keramikLantai.volume).toBeCloseTo(g.enclosedFloorArea + g.terraceArea, 2);
    expect(eksteriorCarport.volume).toBeCloseTo(g.carportArea, 2);
    expect(keramikLantai.volume + eksteriorCarport.volume).toBeCloseTo(g.totalFloorArea, 2);

    const kerBasahStd = rabStd.items.find((i) => i.workItemId === "dinding.keramik_basah")!;
    const kerBasahMen = rabMen.items.find((i) => i.workItemId === "dinding.keramik_basah")!;
    expect(kerBasahStd.volume).toBeLessThan(kerBasahMen.volume);

    // Atap pelana 1 lantai tidak menagih talang kotak; standar tidak menagih paving halaman
    expect(formulaVariables(mStd).panjang_talang).toBe(0);
    expect(rabStd.items.find((i) => i.workItemId === "atap.talang")).toBeUndefined();
    expect(rabStd.items.find((i) => i.workItemId === "lantai.paving")).toBeUndefined();
    expect(rabMen.items.find((i) => i.workItemId === "lantai.paving")).toBeDefined();
  });

  it("bekisting kolom 1 lantai memakai 2 sisi terbuka (jepit bata), sedangkan kolom struktur 2 lantai memakai 4 sisi", () => {
    const m1Base = createBuildingModel({ area: 36, floors: 1 });
    const m1 = { ...m1Base, rooms: buildAutoRooms(m1Base) };
    const g1 = deriveGeometry(m1);
    const st1 = computeStructuralTakeoff(m1, g1);

    // 1 lantai: kolom struktur 15/20 -> keliling bekisting 2 sisi = 0.15 + 0.20 = 0.35 m/m
    expect(st1.kolomStruktur.bekistingM2).toBeCloseTo(round2(st1.kolomStruktur.length! * (0.15 + 0.2)), 2);
    // Kolom praktis 11/11 -> 0.11 + 0.11 = 0.22 m/m
    expect(st1.kolomPraktis.bekistingM2).toBeCloseTo(round2(st1.kolomPraktis.length! * (0.11 + 0.11)), 2);

    const m2Base = createBuildingModel({ area: 70, floors: 2 });
    const m2 = { ...m2Base, rooms: buildAutoRooms(m2Base) };
    const g2 = deriveGeometry(m2);
    const st2 = computeStructuralTakeoff(m2, g2);

    // 2 lantai: kolom struktur 20/25 -> 4 sisi = 2 * (0.20 + 0.25) = 0.90 m/m
    expect(st2.kolomStruktur.bekistingM2).toBeCloseTo(round2(st2.kolomStruktur.length! * 2 * (0.2 + 0.25)), 2);
    expect(st2.kolomPraktis.bekistingM2).toBeCloseTo(round2(st2.kolomPraktis.length! * (0.11 + 0.11)), 2);
  });
});
