import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createBuildingModel, DEFAULT_SETTINGS } from "../data/config";
import type { ActualRecord, Catalog } from "../data/types";
import { buildAutoRooms } from "../geometry/layout";
import { proposeCalibration } from "./calibration";
import { applyCommercialProfile, COMMERCIAL_PROFILES, computePricing, DEFAULT_RAP_CONFIG, invertPricing } from "./pricing";
import { computeRab } from "./rab";

const REPO_ROOT = path.resolve(__dirname, "../../..");
const KATALOG_PATH = path.join(REPO_ROOT, "data/katalog/se-47-2026/katalog.json");
const KATALOG = JSON.parse(fs.readFileSync(KATALOG_PATH, "utf8")) as Catalog;

describe("Fase F — struktur komersial SE 47 (tanpa hitung ganda, basis configurable, profil)", () => {
  it("DEFAULT_RAP_CONFIG menolkan indirect/contingency terpisah dan total/direct HPS <= 1,28x", () => {
    expect(DEFAULT_RAP_CONFIG).toEqual({ indirectPercent: 0, contingencyPercent: 0 });
    const base = createBuildingModel({ area: 45, floors: 1 });
    const m = { ...base, rooms: buildAutoRooms(base) };

    const rabDefault = computeRab({ model: m, settings: DEFAULT_SETTINGS, catalog: KATALOG, iterations: 10 });
    expect(rabDefault.rap.indirect).toBe(0);
    expect(rabDefault.rap.contingency).toBe(0);
    // 15% O&P (8% + 7%) + PPN 11% = <= 1.2765x (SMKK tidak kena O&P sehingga sedikit lebih rendah lagi)
    expect(rabDefault.total / rabDefault.rap.direct).toBeLessThanOrEqual(1.28);
    expect(rabDefault.total / rabDefault.rap.direct).toBeGreaterThan(1.2);
    expect(rabDefault.rap.markupBasis).toBe("direct");

    const hps = applyCommercialProfile(DEFAULT_SETTINGS, "hps_pemerintah");
    const rabHps = computeRab({ model: m, ...hps, catalog: KATALOG, iterations: 10 });
    expect(rabHps.rap.commercialProfile).toBe("hps_pemerintah");
    expect(rabHps.total / rabHps.rap.direct).toBeLessThanOrEqual(1.225);

    const borongan = applyCommercialProfile(DEFAULT_SETTINGS, "borongan_tukang");
    const rabBor = computeRab({ model: m, ...borongan, catalog: KATALOG, iterations: 10 });
    expect(rabBor.ppn).toBe(0);
    expect(rabBor.overhead).toBe(0);
    expect(rabBor.total / rabBor.rap.direct).toBeLessThanOrEqual(1.055);
  });

  it("basis markup configurable ('direct' vs 'rap') dan invertPricing konsisten untuk keduanya", () => {
    const rapCfg = { indirectPercent: 0, contingencyPercent: 5 };
    for (const basis of ["direct", "rap"] as const) {
      const settings = { ...DEFAULT_SETTINGS, overheadPercent: 7, profitPercent: 8, markupBasis: basis };
      const directCost = 100_000_000;
      const p = computePricing({ directCost, settings, ppnEnabled: true, rap: rapCfg, markupBasis: basis });
      expect(p.markupBasis).toBe(basis);
      if (basis === "direct") {
        expect(p.overhead).toBe(7_000_000);
        expect(p.profit).toBe(8_000_000);
      } else {
        // 105M * 7% & 8%
        expect(p.overhead).toBe(7_350_000);
        expect(p.profit).toBe(8_400_000);
      }
      const inv = invertPricing(p.total, "total", { settings, ppnEnabled: true, rap: rapCfg, markupBasis: basis });
      expect(inv.total).toBeLessThanOrEqual(p.total);
      expect(inv.direct).toBe(directCost);
    }
    expect(Object.keys(COMMERCIAL_PROFILES)).toEqual(["hps_pemerintah", "kontraktor_swasta", "borongan_tukang"]);
  });
});

describe("Fase G — realisasi proyek & kalibrasi per daerah, paket, dan pengguna", () => {
  const mkActual = (i: number, ratioStruct: number, ratioTotal: number, userId = "usr-1"): ActualRecord => ({
    id: `act-${i}`,
    projectId: `p-${i}`,
    userId,
    tanggal: `2026-11-0${i}`,
    perPaket: {
      struktur: Math.round(60_000_000 * ratioStruct),
      dinding: Math.round(40_000_000 * ratioTotal),
    },
    estimateAtRecord: {
      total: 100_000_000,
      perPaket: { struktur: 60_000_000, dinding: 40_000_000 },
    },
    context: { finishing: "menengah", location: "Yogyakarta", area: 70, floors: 2 },
  });

  it("proposeCalibration menghitung faktor per wilayah, paket, & pengguna dengan shrinkage + sampleCounts", () => {
    // 5 sampel di Yogyakarta & pengguna usr-1 -> cukup untuk menghasilkan faktor non-1 (n >= minSample=3)
    const records = [1, 2, 3, 4, 5].map((i) => mkActual(i, 1.15, 1.0, "usr-1"));
    const { factors, details } = proposeCalibration(records);
    expect(factors.sampleCounts?.total).toBe(5);
    expect(factors.sampleCounts?.wilayah.Yogyakarta).toBe(5);
    expect(factors.sampleCounts?.perPaket.struktur).toBe(5);
    expect(factors.sampleCounts?.pengguna["usr-1"]).toBe(5);
    expect(factors.perPaket?.struktur).toBeGreaterThan(1);
    expect(factors.perPaket?.struktur).toBeLessThan(1.15);
    expect(factors.perPengguna?.["usr-1"]).toBeGreaterThan(1);
    expect(details.some((d) => d.group === "paket" && d.key === "struktur" && d.n === 5)).toBe(true);
    expect(details.some((d) => d.group === "pengguna" && d.key === "usr-1" && d.n === 5)).toBe(true);

    // Terapkan perPaket ke engine
    const base = createBuildingModel({ area: 70, floors: 2, location: "Yogyakarta", finishing: "menengah" });
    const m = { ...base, rooms: buildAutoRooms(base) };
    const before = computeRab({ model: m, settings: DEFAULT_SETTINGS, catalog: KATALOG, iterations: 10 });
    const after = computeRab({ model: m, settings: DEFAULT_SETTINGS, catalog: KATALOG, calibration: factors, calibrationId: "cal-1", iterations: 10 });
    const structBefore = before.items.find((it) => it.packageKey === "struktur")!;
    const structAfter = after.items.find((it) => it.packageKey === "struktur")!;
    expect(structAfter.unitPrice).toBeGreaterThan(structBefore.unitPrice);
    expect(structAfter.faktor.some((f) => f.nama.includes("Kalibrasi paket"))).toBe(true);
  });
});
