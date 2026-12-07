import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, createBuildingModel, rectFootprint } from "../data/config";
import { SEED_CATALOG, cloneCatalog } from "../data/catalog";
import { validateCatalog } from "../data/schema";
import { defaultFacade, defaultSpec } from "../data/spec";
import type { BuildingModel, Room } from "../data/types";
import { deriveGeometry, formulaVariables } from "../geometry/derived";
import { rectToPolygon } from "../geometry/polygon";
import { VARIABLE_NAMES } from "../geometry/variables";
import { computeRab } from "./rab";

const rect = (x: number, y: number, w: number, h: number) => rectToPolygon({ x, y, w, h });

function makeModelWithCarport(carportW = 3, carportH = 5): BuildingModel {
  const rooms: Room[] = [
    { id: "r-carport", name: "Carport", fungsi: "carport", level: 0, polygon: rect(0, 0, carportW, carportH), wet: false, zone: "depan" },
    { id: "r-teras", name: "Teras", fungsi: "teras", level: 0, polygon: rect(carportW, 0, 3, 1.5), wet: false, zone: "depan" },
    { id: "r-tamu", name: "Ruang Tamu", fungsi: "ruang_tamu", level: 0, polygon: rect(carportW, 1.5, 3, 3.5), wet: false, zone: "tengah" },
    { id: "r-kt", name: "Kamar Tidur", fungsi: "kamar_tidur", level: 0, polygon: rect(0, carportH, 3.5, 3), wet: false, zone: "belakang" },
    { id: "r-km", name: "Kamar Mandi", fungsi: "kamar_mandi", level: 0, polygon: rect(3.5, carportH, 2.5, 3), wet: true, zone: "belakang" },
  ];
  const width = Math.max(carportW + 3, 6);
  const depth = carportH + 3;
  const totalArea = width * depth;
  const base = createBuildingModel({
    id: "bm-e02-test",
    name: "Rumah Uji E-02",
    area: totalArea,
    landArea: 120,
    floors: 1,
    bedrooms: 1,
    bathrooms: 1,
    carport: true,
    location: "Yogyakarta",
  });
  return {
    ...base,
    area: totalArea,
    levels: [{ index: 0, height: 3.2, footprint: rectFootprint(width, depth) }],
    rooms,
  };
}

describe("E-02 — Perhitungan deterministik carport, teras, & anti-hitung-ganda", () => {
  it("menurunkan carportArea, terraceArea, enclosedFloorArea secara deterministik ke formulaVariables & VARIABLE_NAMES", () => {
    const m = makeModelWithCarport(3, 5);
    const g = deriveGeometry(m);
    const vars = formulaVariables(m);

    expect(VARIABLE_NAMES).toContain("luas_carport");
    expect(VARIABLE_NAMES).toContain("luas_teras");
    expect(VARIABLE_NAMES).toContain("luas_bangunan_tertutup");

    expect(g.carportArea).toBe(15);
    expect(g.terraceArea).toBe(4.5);
    expect(g.enclosedFloorArea).toBe(28.5);
    expect(g.totalFloorArea).toBe(48);

    expect(vars.luas_carport).toBe(15);
    expect(vars.luas_teras).toBe(4.5);
    expect(vars.luas_bangunan_tertutup).toBe(28.5);
    // Kompatibilitas variabel lama tetap terjaga
    expect(vars.luas_lantai).toBe(48);
    expect(vars.luas_carport + vars.luas_teras + vars.luas_bangunan_tertutup).toBeCloseTo(vars.luas_lantai, 2);

    // Schema validator menerima katalog dengan formula variabel baru
    const cat = cloneCatalog();
    cat.workItems.push({
      id: "lantai.tertutup_uji",
      paket: "lantai",
      uraian: "Keramik ruang tertutup",
      satuan: "m²",
      rumus: "luas_bangunan_tertutup + luas_teras",
      analisisId: "A.LNT.KRM.menengah",
      kelasSumber: "terukur",
      slots: ["area"],
      cvVolume: 0.1,
    });
    expect(validateCatalog(cat).errors).toEqual([]);
  });

  it("melewati tampak.carport saat luas_carport > 0 dan facade.carport === 'terbuka' (tanpa hitung ganda)", () => {
    const m = makeModelWithCarport(3, 5);
    const spec = defaultSpec({ floors: 1, soil: m.soil });
    const facadeOpen = { ...defaultFacade("minimalis", 1), carport: "terbuka" as const };
    const facadeNone = { ...defaultFacade("minimalis", 1), carport: "tidak" as const };

    const rabOpen = computeRab({
      model: m,
      settings: DEFAULT_SETTINGS,
      catalog: SEED_CATALOG,
      spec,
      facade: facadeOpen,
      scope: { carport: true, canopy: true, balcony: false, secondarySkin: false },
      iterations: 20,
    });
    const rabNone = computeRab({
      model: m,
      settings: DEFAULT_SETTINGS,
      catalog: SEED_CATALOG,
      spec,
      facade: facadeNone,
      scope: { carport: true, canopy: true, balcony: false, secondarySkin: false },
      iterations: 20,
    });

    expect(rabOpen.items.find((i) => i.workItemId === "tampak.carport")).toBeUndefined();
    expect(rabOpen.total).toBe(rabNone.total);
  });

  it("menskalakan tampak_carport memakai luas_carport saat facade.carport === 'tertutup' dan mengubah Rupiah saat carport diubah/dihapus", () => {
    const m15 = makeModelWithCarport(3, 5); // carport = 15 m² (bukan 18 m² keras)
    const m21 = makeModelWithCarport(3.5, 6); // carport = 21 m²
    const spec = defaultSpec({ floors: 1, soil: "sedang" });
    const facadeClosed = { ...defaultFacade("minimalis", 1), carport: "tertutup" as const };

    const rab15 = computeRab({
      model: m15,
      settings: DEFAULT_SETTINGS,
      catalog: SEED_CATALOG,
      spec,
      facade: facadeClosed,
      scope: { carport: true, canopy: true, balcony: false, secondarySkin: false },
      iterations: 20,
    });
    const item15 = rab15.items.find((i) => i.workItemId === "tampak.carport");
    expect(item15).toBeDefined();
    expect(item15!.volume).toBe(15);
    expect(item15!.variables.tampak_carport).toBe(15);

    const rab21 = computeRab({
      model: m21,
      settings: DEFAULT_SETTINGS,
      catalog: SEED_CATALOG,
      spec,
      facade: facadeClosed,
      scope: { carport: true, canopy: true, balcony: false, secondarySkin: false },
      iterations: 20,
    });
    const item21 = rab21.items.find((i) => i.workItemId === "tampak.carport");
    expect(item21).toBeDefined();
    expect(item21!.volume).toBe(21);
    expect(rab21.total).toBeGreaterThan(rab15.total);

    // Hapus carport dari denah (termasuk menyusutkan footprint lantai dasar 48 m² -> 33 m²)
    // & nonaktifkan scope carport -> biaya Rupiah turun secara deterministik
    const catWithCarportItem = cloneCatalog();
    const footprintWithoutCarport = [
      { x: 3, y: 0 },
      { x: 6, y: 0 },
      { x: 6, y: 8 },
      { x: 0, y: 8 },
      { x: 0, y: 5 },
      { x: 3, y: 5 },
    ];
    const modelRemovedCarport: BuildingModel = {
      ...m15,
      area: 33,
      carport: false,
      levels: [{ index: 0, height: 3.2, footprint: { shape: "polygon", width: 6, depth: 8, points: footprintWithoutCarport } }],
      rooms: m15.rooms.filter((r) => r.fungsi !== "carport"),
    };
    const rabRemoved = computeRab({
      model: modelRemovedCarport,
      settings: DEFAULT_SETTINGS,
      catalog: catWithCarportItem,
      spec,
      facade: { ...facadeClosed, carport: "tidak" },
      scope: { carport: false, canopy: true, balcony: false, secondarySkin: false },
      iterations: 20,
    });
    expect(formulaVariables(modelRemovedCarport).luas_carport).toBe(0);
    expect(formulaVariables(modelRemovedCarport).luas_bangunan_tertutup).toBe(28.5);
    expect(rabRemoved.items.find((i) => i.workItemId === "tampak.carport")).toBeUndefined();
    expect(rabRemoved.total).toBeLessThan(rab15.total);
  });

  it("mempertahankan fallback heuristik 12 m² (terbuka) dan 18 m² (tertutup) saat luas_carport === 0", () => {
    const base = makeModelWithCarport(3, 5);
    const modelNoCarportRoom: BuildingModel = {
      ...base,
      rooms: base.rooms.map((r) => (r.fungsi === "carport" ? { ...r, fungsi: "ruang_keluarga", name: "Ruang Keluarga" } : r)),
    };
    const vars = formulaVariables(modelNoCarportRoom);
    expect(vars.luas_carport).toBe(0);

    const spec = defaultSpec({ floors: 1, soil: "sedang" });
    const rabFallbackOpen = computeRab({
      model: modelNoCarportRoom,
      settings: DEFAULT_SETTINGS,
      catalog: SEED_CATALOG,
      spec,
      facade: { ...defaultFacade("minimalis", 1), carport: "terbuka" },
      scope: { carport: true, canopy: true, balcony: false, secondarySkin: false },
      iterations: 20,
    });
    const itemOpen = rabFallbackOpen.items.find((i) => i.workItemId === "tampak.carport");
    expect(itemOpen).toBeDefined();
    expect(itemOpen!.volume).toBe(12);

    const rabFallbackClosed = computeRab({
      model: modelNoCarportRoom,
      settings: DEFAULT_SETTINGS,
      catalog: SEED_CATALOG,
      spec,
      facade: { ...defaultFacade("minimalis", 1), carport: "tertutup" },
      scope: { carport: true, canopy: true, balcony: false, secondarySkin: false },
      iterations: 20,
    });
    const itemClosed = rabFallbackClosed.items.find((i) => i.workItemId === "tampak.carport");
    expect(itemClosed).toBeDefined();
    expect(itemClosed!.volume).toBe(18);
    expect(rabFallbackClosed.total).toBeGreaterThan(rabFallbackOpen.total);
  });
});
