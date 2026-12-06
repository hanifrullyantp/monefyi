import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, createBuildingModel } from "../data/config";
import { SEED_CATALOG, cloneCatalog } from "../data/catalog";
import type { BuildingModel } from "../data/types";
import { buildAutoRooms } from "../geometry/layout";
import { computeRab, rangeWidthIf } from "./rab";

const settings = { ...DEFAULT_SETTINGS };

const confirmAll = (m: BuildingModel): BuildingModel => {
  const keys = [
    "area",
    "floors",
    "bedrooms",
    "bathrooms",
    "roof",
    "finishing",
    "location",
    "landArea",
    "foundation",
    "openings",
    "electrical",
    "water",
  ];
  return {
    ...m,
    assumptions: Object.fromEntries(
      keys.map((k) => [k, { source: "pengguna" as const, confirmed: true, confidence: 0.9 }]),
    ),
  };
};

const makeModel = (area: number, floors = 1, extra: Partial<BuildingModel> = {}) => {
  const m = createBuildingModel({ area, floors, ...extra });
  return { ...m, rooms: buildAutoRooms(m) };
};

function makeLocalVerifiedCatalog(location: string) {
  const cat = cloneCatalog();
  const today = new Date().toISOString().slice(0, 10);
  cat.komponen.forEach((k) => {
    k.sumber = "Survei toko lokal 2026";
    k.sumberJenis = "riset_resmi";
    k.lokasi = location;
    k.tanggalBerlaku = today;
  });
  cat.analisis.forEach((a) => {
    a.keyakinan = "terverifikasi";
    a.verifikasiMetode = "per_analisis";
    a.jenisAnalisis = "se47";
    a.sumber = { regulasi: "SE 47/SE/Dk/2026", tahun: 2026, halaman: "42" };
  });
  return cat;
}

describe("Kalibrasi Monte Carlo P10–P90 (F5)", () => {
  it.each([
    [36, 1, "Yogyakarta"],
    [70, 2, "Bandung"],
    [120, 1, "Surabaya"],
  ])("P10 < total < P90 dan lebar interval realistis (15%%–90%%) untuk %i m² %i lantai", (area, floors, location) => {
    const m = makeModel(area, floors, { location });
    const r = computeRab({ model: m, settings, catalog: SEED_CATALOG });
    expect(r.p10).toBeLessThan(r.total);
    expect(r.p90).toBeGreaterThan(r.total);
    const widthRatio = (r.p90 - r.p10) / r.total;
    expect(widthRatio).toBeGreaterThanOrEqual(0.15);
    expect(widthRatio).toBeLessThanOrEqual(0.9);
  });

  it("reproduksibilitas deterministik dengan seed tetap", () => {
    const m = makeModel(60, 1, { location: "Semarang" });
    const r1 = computeRab({ model: m, settings, catalog: SEED_CATALOG });
    const r2 = computeRab({ model: m, settings, catalog: SEED_CATALOG });
    expect(r1.p10).toBe(r2.p10);
    expect(r1.p90).toBe(r2.p90);
    expect(r1.total).toBe(r2.total);
  });

  it("proyek asumsi belum dikonfirmasi / harga asumsi lebih lebar (%) daripada variabel & harga lokal terkonfirmasi", () => {
    const base = makeModel(70, 2, { location: "Yogyakarta" });
    const unconfirmed = computeRab({ model: base, settings, catalog: SEED_CATALOG });
    const confirmedSeed = computeRab({
      model: confirmAll(base),
      settings,
      catalog: SEED_CATALOG,
    });
    const confirmedStructAndLocal = computeRab({
      model: { ...confirmAll(base), structureConfirmed: true },
      settings,
      catalog: makeLocalVerifiedCatalog(base.location),
    });

    const pctUnconfirmed = (unconfirmed.p90 - unconfirmed.p10) / unconfirmed.total;
    const pctConfirmedSeed = (confirmedSeed.p90 - confirmedSeed.p10) / confirmedSeed.total;
    const pctLocalVerified =
      (confirmedStructAndLocal.p90 - confirmedStructAndLocal.p10) / confirmedStructAndLocal.total;

    expect(pctConfirmedSeed).toBeLessThan(pctUnconfirmed);
    expect(pctLocalVerified).toBeLessThan(pctConfirmedSeed);
    expect(pctLocalVerified).toBeGreaterThanOrEqual(0.15);
    expect(pctUnconfirmed).toBeLessThanOrEqual(0.9);
  });

  it("konfirmasi struktur & slot sensitif menurunkan lebar rentang P10–P90", () => {
    const m = makeModel(45, 1, { location: "Bandung" });
    const baseInput = { model: m, settings, catalog: SEED_CATALOG };
    expect(rangeWidthIf(baseInput, ["area"])).toBeLessThan(rangeWidthIf(baseInput, []));

    const confirmedNoStruct = computeRab({
      model: { ...confirmAll(m), structureConfirmed: false },
      settings,
      catalog: SEED_CATALOG,
    });
    const confirmedWithStruct = computeRab({
      model: { ...confirmAll(m), structureConfirmed: true },
      settings,
      catalog: SEED_CATALOG,
    });
    expect(confirmedWithStruct.p90 - confirmedWithStruct.p10).toBeLessThan(
      confirmedNoStruct.p90 - confirmedNoStruct.p10,
    );
  });
});
