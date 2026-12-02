import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createBuildingModel, DEFAULT_SETTINGS } from "../data/config";
import type { Catalog, Opening, Room } from "../data/types";
import { buildAutoRooms } from "./layout";
import { round2, rectToPolygon } from "./polygon";
import { deriveGeometry, formulaVariables } from "./derived";
import { computeStructuralTakeoff } from "./structuralTakeoff";
import { computeRab } from "../engine/rab";
import { computeSmkk } from "../engine/smkk";

const REPO_ROOT = path.resolve(__dirname, "../../..");
const KATALOG_PATH = path.join(REPO_ROOT, "data/katalog/se-47-2026/katalog.json");
const KATALOG = JSON.parse(fs.readFileSync(KATALOG_PATH, "utf8")) as Catalog;

describe("Fase E — takeoff struktur per elemen, bukaan denah, bekisting, plafon & SMKK", () => {
  it("panjang pondasi tanpa faktor 0,5 dan seluruh variabel geometri >= 0", () => {
    for (const floors of [1, 2] as const) {
      const base = createBuildingModel({ area: floors === 1 ? 45 : 78, floors });
      const m = { ...base, rooms: buildAutoRooms(base) };
      const g = deriveGeometry(m);
      const vars = formulaVariables(m);
      expect(vars.panjang_pondasi).toBe(round2(g.groundPerimeter + g.groundInteriorWallLength));
      for (const [k, v] of Object.entries(vars)) {
        expect(v, `Variabel ${k} >= 0`).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("konsistensi netWallArea untuk bukaan Opening[] denah vs fallback konstanta", () => {
    const base = createBuildingModel({ area: 60, floors: 1, doors: 5, windows: 6 });
    const mFallback = { ...base, rooms: buildAutoRooms(base) };
    const gFallback = deriveGeometry(mFallback);
    expect(gFallback.openingSource).toBe("asumsi_konstanta");
    expect(gFallback.netWallArea).toBe(round2(Math.max(0, gFallback.wallOuterArea + gFallback.wallInnerArea - gFallback.openingArea)));

    const openings: Opening[] = [
      { id: "p1", kind: "pintu", width: 0.9, height: 2.1, wall: "luar" },
      { id: "p2", kind: "pintu", width: 0.8, height: 2.1, wall: "dalam" },
      { id: "j1", kind: "jendela", width: 1.5, height: 1.2, wall: "luar" },
      { id: "j2", kind: "jendela", width: 1.2, height: 1.2, wall: "luar" },
    ];
    const mDenah = { ...mFallback, openings };
    const gDenah = deriveGeometry(mDenah);
    expect(gDenah.openingSource).toBe("denah");
    expect(gDenah.doorCount).toBe(2);
    expect(gDenah.windowCount).toBe(2);
    const expectedOpening = round2(0.9 * 2.1 + 0.8 * 2.1 + 1.5 * 1.2 + 1.2 * 1.2);
    expect(gDenah.openingArea).toBeCloseTo(expectedOpening, 2);
    expect(gDenah.netWallArea).toBe(round2(Math.max(0, gDenah.wallOuterArea + gDenah.wallInnerArea - gDenah.openingArea)));
  });

  it("plafon hanya menghitung ruang berplafon (carport/teras & void tangga dikecualikan)", () => {
    const base = createBuildingModel({ area: 60, floors: 1 });
    const rect = (x: number, y: number, w: number, h: number) => rectToPolygon({ x, y, w, h });
    const rooms: Room[] = [
      { id: "r1", name: "Ruang tamu", fungsi: "ruang_tamu", level: 0, polygon: rect(0, 0, 5, 6), wet: false },
      { id: "r2", name: "Kamar tidur", fungsi: "kamar_tidur", level: 0, polygon: rect(5, 0, 3, 5), wet: false },
      { id: "r3", name: "Teras", fungsi: "teras", level: 0, polygon: rect(5, 5, 3, 2.5), wet: false },
      { id: "r4", name: "Carport", fungsi: "carport", level: 0, polygon: rect(0, 6, 3, 5), wet: false },
    ];
    const fp = rect(0, 0, 8, 7.5);
    const m = { ...base, levels: [{ index: 0, height: 3.2, footprint: { shape: "persegi" as const, width: 8, depth: 7.5, points: fp } }], rooms };
    const vars = formulaVariables(m);
    expect(vars.luas_plafon).toBe(45);
    expect(vars.luas_plafon).toBeLessThan(vars.luas_lantai);
    expect(vars.luas_carport).toBe(15);
  });

  it("item struktur per elemen + bekisting hadir di BOQ dengan label bukan Akurat saat !structureConfirmed", () => {
    const base = createBuildingModel({ area: 78, floors: 2, structureConfirmed: false });
    const m = { ...base, rooms: buildAutoRooms(base) };
    const r = computeRab({ model: m, settings: DEFAULT_SETTINGS, catalog: KATALOG, iterations: 10 });
    const ids = new Set(r.items.map((it) => it.workItemId));

    for (const reqId of [
      "pondasi.aanstamping",
      "tanah.urug_pasir_pondasi",
      "lantai.rabat_kerja",
      "struktur.sloof_beton",
      "struktur.sloof_besi",
      "struktur.sloof_bekisting",
      "struktur.kolom_beton",
      "struktur.kolom_besi",
      "struktur.kolom_bekisting",
      "struktur.balok_beton",
      "struktur.balok_besi",
      "struktur.balok_bekisting",
      "struktur.plat_beton",
      "struktur.plat_tulangan",
      "struktur.plat_bekisting",
      "struktur.tangga_beton",
      "struktur.tangga_besi",
      "struktur.tangga_bekisting",
      "plafon.list",
      "atap.nok",
      "atap.talang",
      "tangga.railing",
      "persiapan.air_listrik_kerja",
      "persiapan.pembersihan_akhir",
      "smkk.penerapan",
    ]) {
      expect(ids.has(reqId), `${reqId} harus muncul di BOQ 2 lantai`).toBe(true);
    }

    const structureItems = r.items.filter((i) => i.kelasSumber === "estimasi_struktur");
    expect(structureItems.length).toBeGreaterThanOrEqual(15);
    for (const st of structureItems) {
      expect(st.keyakinan).not.toBe("Akurat");
    }
    expect(r.structuralSummary?.status).toBe("asumsi_struktur");
    expect(r.structuralSummary!.totalBetonM3).toBeGreaterThan(0);
    expect(r.structuralSummary!.totalBekistingM2).toBeGreaterThan(0);
  });

  it("SMKK SE 47 Lampiran III memiliki 9 komponen A-I, tanpa overhead/profit, dan konsisten rekap vs dalam_harga", () => {
    const base = createBuildingModel({ area: 70, floors: 2 });
    const m = { ...base, rooms: buildAutoRooms(base) };
    const g = deriveGeometry(m);
    const smkk = computeSmkk(m, g, m.location);
    expect(smkk.items.length).toBe(9);
    expect(smkk.items.map((x) => x.kode)).toEqual(["A", "B", "C", "D", "E", "F", "G", "H", "I"]);
    expect(smkk.excludedFromOverheadProfit).toBe(true);
    expect(smkk.citation).toMatch(/Lampiran III/i);

    const rekap = computeRab({ model: m, settings: { ...DEFAULT_SETTINGS, overheadMode: "rekap" }, catalog: KATALOG, iterations: 10 });
    const inPrice = computeRab({ model: m, settings: { ...DEFAULT_SETTINGS, overheadMode: "dalam_harga" }, catalog: KATALOG, iterations: 10 });
    expect(rekap.rap).toEqual(inPrice.rap);
    expect(rekap.total).toBe(inPrice.total);
    expect(rekap.total).toBe(rekap.rap.sellingPrice + rekap.ppn);
    expect(rekap.total).toBe(rekap.subtotal + rekap.rap.indirect + rekap.rap.contingency + rekap.overhead + rekap.profit + rekap.ppn);

    // Pengecekan eksplisit: overhead & profit hanya dikenakan pada biaya non-SMKK
    const nonSmkkDirect = rekap.rap.direct - rekap.smkk!.total;
    expect(rekap.overhead).toBe(Math.round((nonSmkkDirect * DEFAULT_SETTINGS.overheadPercent) / 100));
    expect(rekap.profit).toBe(Math.round((nonSmkkDirect * DEFAULT_SETTINGS.profitPercent) / 100));

    // Bandingkan dengan struktur komersial yang memvalidasi takeOff >= 0
    const st = computeStructuralTakeoff(m, g);
    expect(st.sloof.bekistingM2).toBeGreaterThan(0);
  });
});
