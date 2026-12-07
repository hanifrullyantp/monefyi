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

function buildAutoModel(opts: Parameters<typeof createBuildingModel>[0]): BuildingModel {
  const base = createBuildingModel(opts);
  return { ...base, rooms: buildAutoRooms(base) };
}

describe("F4 — Properti fisis-geometris galian/pondasi, atap pelana/carport, lahan & titik listrik", () => {
  it("penampang galian > penampang pondasi + aanstamping + pasir, dan konservasi volume tanah terjaga", () => {
    const models: BuildingModel[] = [
      buildAutoModel({ area: 36, floors: 1, foundation: "batu_kali" }),
      buildAutoModel({ area: 70, floors: 2, foundation: "batu_kali" }),
      buildAutoModel({ area: 70, floors: 2, soil: "buruk", foundation: "footplat" }),
      buildAutoModel({ area: 120, floors: 1, foundation: "batu_kali" }),
    ];

    for (const m of models) {
      const g = deriveGeometry(m);
      const st = computeStructuralTakeoff(m, g);
      const vars = formulaVariables(m, g, st);
      const rab = computeRab({ model: m, settings: DEFAULT_SETTINGS, catalog: KATALOG, iterations: 10 });
      const volOf = (id: string) => rab.items.find((i) => i.workItemId === id)?.volume ?? 0;

      expect(st.panjangPondasiMenerus).toBeGreaterThan(0);
      expect(st.panjangPondasiMenerus).toBeLessThanOrEqual(st.panjangPondasi);

      const trenchArea = vars.lebar_galian_pondasi * vars.dalam_galian;
      expect(trenchArea).toBeGreaterThan(vars.penampang_pondasi);

      const galian = volOf("tanah.galian");
      const batu = volOf("pondasi.batu");
      const aanstamping = volOf("pondasi.aanstamping");
      const pasirPondasi = volOf("tanah.urug_pasir_pondasi");
      const urugKembali = volOf("tanah.urug");

      expect(galian).toBeGreaterThan(0);
      expect(batu).toBeGreaterThan(0);
      expect(aanstamping).toBeGreaterThan(0);
      expect(pasirPondasi).toBeGreaterThan(0);
      expect(urugKembali).toBeGreaterThan(0);
      expect(urugKembali).toBeLessThan(galian);

      if (m.foundation !== "footplat") {
        // Pada pondasi menerus batu kali, volume galian >= pasangan + aanstamping + pasir bawah pondasi
        expect(galian).toBeGreaterThan(batu + aanstamping + pasirPondasi);
        // Konsistensi total timbunan + pasangan tidak melampaui volume galian secara berlebihan
        expect(batu + aanstamping + pasirPondasi + urugKembali).toBeLessThanOrEqual(galian * 1.1);
        expect(vars.penampang_pondasi).toBeGreaterThanOrEqual(0.22);
        expect(vars.dalam_galian).toBeGreaterThanOrEqual(0.8);
      }
    }
  });

  it("aanstamping/urugan naik monoton terhadap skala rumah & rabat kerja tidak menggandakan carport", () => {
    const m36 = buildAutoModel({ area: 36, floors: 1, carport: false });
    const m60 = buildAutoModel({ area: 60, floors: 1, carport: true });
    const m120 = buildAutoModel({ area: 120, floors: 1, carport: false });

    const s36 = computeStructuralTakeoff(m36, deriveGeometry(m36));
    const s60 = computeStructuralTakeoff(m60, deriveGeometry(m60));
    const s120 = computeStructuralTakeoff(m120, deriveGeometry(m120));

    expect(s36.pondasiTambahan.aanstampingM3).toBeLessThan(s60.pondasiTambahan.aanstampingM3);
    expect(s60.pondasiTambahan.aanstampingM3).toBeLessThan(s120.pondasiTambahan.aanstampingM3);
    expect(s36.pondasiTambahan.urugPasirPondasiM3).toBeLessThan(s60.pondasiTambahan.urugPasirPondasiM3);
    expect(s60.pondasiTambahan.urugPasirPondasiM3).toBeLessThan(s120.pondasiTambahan.urugPasirPondasiM3);

    // Uji langsung carport pada lantai dasar tidak dihitung ke rabat kerja lantai rumah
    const roomsWithCarport: Room[] = [
      { id: "r-car", name: "Carport", fungsi: "carport", level: 0, polygon: rect(0, 0, 3, 5), wet: false },
      { id: "r-tamu", name: "Ruang Tamu", fungsi: "ruang_tamu", level: 0, polygon: rect(3, 0, 4, 5), wet: false },
      { id: "r-kt", name: "Kamar Tidur", fungsi: "kamar_tidur", level: 0, polygon: rect(0, 5, 5, 3), wet: false },
      { id: "r-km", name: "Kamar Mandi", fungsi: "kamar_mandi", level: 0, polygon: rect(5, 5, 2, 3), wet: true },
    ];
    const base = createBuildingModel({ area: 56, floors: 1, carport: true });
    const mCar: BuildingModel = {
      ...base,
      area: 56,
      levels: [{ index: 0, height: 3.2, footprint: rectFootprint(7, 8) }],
      rooms: roomsWithCarport,
    };
    const gCar = deriveGeometry(mCar);
    const stCar = computeStructuralTakeoff(mCar, gCar);
    expect(gCar.groundCarportArea).toBe(15);
    expect(stCar.pondasiTambahan.lantaiKerjaM3).toBeCloseTo(round2((56 - 15) * 0.05), 2);
  });

  it("proporsi dinding, atap (pengecualian carport & overhang pelana), lahan bersih, dan titik listrik wajar", () => {
    const m28 = buildAutoModel({ area: 28, landArea: 60, floors: 1, roof: { type: "pelana", pitch: 30, overhang: 0.6 } });
    const m60 = buildAutoModel({ area: 60, landArea: 108, floors: 1, carport: true, roof: { type: "pelana", pitch: 30, overhang: 0.6 } });
    const m70 = buildAutoModel({ area: 70, landArea: 105, floors: 2, bedrooms: 3, bathrooms: 2, carport: true, roof: { type: "pelana", pitch: 30, overhang: 0.6 } });
    const m120 = buildAutoModel({ area: 120, landArea: 200, floors: 1, roof: { type: "pelana", pitch: 30, overhang: 0.6 } });

    const g28 = deriveGeometry(m28);
    const g60 = deriveGeometry(m60);
    const g70 = deriveGeometry(m70);
    const g120 = deriveGeometry(m120);

    // Skalabilitas wajar antar ukuran rumah 1 lantai
    expect(g28.netWallArea).toBeLessThan(g60.netWallArea);
    expect(g60.netWallArea).toBeLessThan(g120.netWallArea);
    expect(g28.roofArea).toBeLessThan(g60.roofArea);
    expect(g60.roofArea).toBeLessThan(g120.roofArea);

    // Pada atap 1 lantai yang memiliki carport di dalam footprint, atap rangka utama tidak mencakup carport
    const naiveFullFootprintProj = g120.groundArea + g120.groundPerimeter * 0.6 + Math.PI * 0.36;
    expect(g120.groundCarportArea).toBeGreaterThan(0);
    expect(g120.roofProjectedArea).toBeLessThan(naiveFullFootprintProj);

    // Pada rumah 2 lantai, atap tetap memproyeksikan footprint lantai atas penuh
    expect(g70.roofProjectedArea).toBeGreaterThan(g70.footprintArea);

    for (const m of [m28, m60, m70, m120]) {
      const vars = formulaVariables(m);
      expect(vars.luas_dinding_luar + vars.luas_dinding_dalam_cat).toBeCloseTo(vars.luas_dinding_bersih * 2, 2);

      const rab = computeRab({ model: m, settings: DEFAULT_SETTINGS, catalog: KATALOG, iterations: 10 });
      const bersih = rab.items.find((i) => i.workItemId === "persiapan.bersih")!;
      const lampu = rab.items.find((i) => i.workItemId === "listrik.lampu")!;
      const stopKontak = rab.items.find((i) => i.workItemId === "listrik.stop_kontak")!;

      expect(bersih.volume).toBe(m.landArea);
      expect(Number.isInteger(lampu.volume)).toBe(true);
      expect(Number.isInteger(stopKontak.volume)).toBe(true);
      expect(lampu.volume + stopKontak.volume).toBe(vars.jumlah_titik_listrik);
    }

    // Jika pengguna mengonfirmasi titik listrik, engine harus menghormati angka input
    const mConfirmed: BuildingModel = {
      ...m70,
      electricalPoints: 14,
      assumptions: { ...m70.assumptions, electrical: { source: "pengguna", confirmed: true, confidence: 0.95 } },
    };
    expect(formulaVariables(mConfirmed).jumlah_titik_listrik).toBe(14);
  });
});
