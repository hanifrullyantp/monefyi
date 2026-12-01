import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, createBuildingModel } from "../data/config";
import { cloneCatalog } from "../data/catalog";
import { hargaBersumber, lokasiCocok } from "../data/komponenSource";
import type { Analisis, BuildingModel, Catalog, Komponen } from "../data/types";
import { buildAutoRooms } from "../geometry/layout";
import { computeRab, koefTerverifikasi } from "./rab";

const NOW = new Date("2026-12-01T00:00:00Z");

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

function makeModel(location = "Yogyakarta"): BuildingModel {
  const base = createBuildingModel({ area: 70, floors: 1, location });
  return confirmAll({ ...base, rooms: buildAutoRooms(base) });
}

function makeSimpleCatalog(opts: {
  sumberJenis?: Komponen["sumberJenis"];
  lokasi?: string;
  tanggalBerlaku?: string;
  keyakinan?: Analisis["keyakinan"];
  verifikasiMetode?: Analisis["verifikasiMetode"];
  jenisAnalisis?: Analisis["jenisAnalisis"];
  analisisId?: string;
  halaman?: string | null;
} = {}): Catalog {
  const komponen: Komponen[] = [
    {
      kode: "L.01",
      uraian: "Pekerja",
      jenis: "tenaga",
      satuan: "OH",
      harga: 135_000,
      wilayah: opts.lokasi ?? "Yogyakarta",
      tanggalBerlaku: opts.tanggalBerlaku ?? "2026-11-01",
      sumber: "SSH Kota Yogyakarta",
      sumberJenis: opts.sumberJenis ?? "ssh_daerah",
      lokasi: opts.lokasi ?? "Yogyakarta",
    },
  ];
  const analisisId = opts.analisisId ?? "2.2.1.1.1";
  const analisis: Analisis[] = [
    {
      id: analisisId,
      pekerjaanId: "dinding.pasangan",
      uraian: "Pekerjaan contoh",
      satuan: "m²",
      komponen: [{ komponenId: "L.01", koefisien: 0.5 }],
      sumber: { regulasi: "SE 47/SE/Dk/2026", tahun: 2026, halaman: opts.halaman === undefined ? "42" : opts.halaman },
      keyakinan: opts.keyakinan ?? "terverifikasi",
      jenisAnalisis: opts.jenisAnalisis ?? "se47",
      verifikasiMetode: opts.verifikasiMetode ?? "per_analisis",
    },
  ];
  const workItems = [
    {
      id: "dinding.pasangan",
      paket: "dinding" as const,
      uraian: "Pasangan dinding",
      satuan: "m²",
      rumus: "luas_dinding_bersih",
      analisisId,
      kelasSumber: "turunan" as const,
      slots: ["area", "openings"],
      cvVolume: 0.1,
      relasi: "dinding" as const,
    },
  ];
  return { komponen, analisis, workItems };
}

describe("Fase A — Kejujuran label keyakinan & sumber komponen", () => {
  it("a) SEED_CATALOG tidak pernah menghasilkan item atau RAB berlabel Akurat", () => {
    const model = makeModel("Yogyakarta");
    const res = computeRab({
      model,
      catalog: cloneCatalog(),
      settings: { ...DEFAULT_SETTINGS },
      now: NOW,
    });
    expect(res.confidence).not.toBe("Akurat");
    expect(res.items.some((i) => i.keyakinan === "Akurat")).toBe(false);
    expect(res.indikator.hargaDasar).toBe(0);
    expect(res.indikator.koefisien).toBe(0);
  });

  it("b) Katalog asumsi + verifikasi massal tidak menghasilkan Akurat & indikator.hargaDasar === 0", () => {
    const catalog = makeSimpleCatalog({
      sumberJenis: "asumsi",
      lokasi: "nasional",
      keyakinan: "terverifikasi",
      verifikasiMetode: "massal",
    });
    const res = computeRab({
      model: makeModel("Yogyakarta"),
      catalog,
      settings: { ...DEFAULT_SETTINGS },
      now: NOW,
    });
    expect(res.confidence).not.toBe("Akurat");
    expect(res.items.every((i) => i.keyakinan !== "Akurat")).toBe(true);
    expect(res.indikator.hargaDasar).toBe(0);
    expect(res.indikator.koefisien).toBe(0);
  });

  it("c) per_analisis + ssh_daerah cocok lokasi + segar menghasilkan item Akurat", () => {
    const catalog = makeSimpleCatalog({
      sumberJenis: "ssh_daerah",
      lokasi: "Kota Yogyakarta",
      tanggalBerlaku: "2026-11-15",
      keyakinan: "terverifikasi",
      verifikasiMetode: "per_analisis",
      jenisAnalisis: "se47",
      halaman: "42",
    });
    const res = computeRab({
      model: makeModel("Yogyakarta"),
      catalog,
      settings: { ...DEFAULT_SETTINGS },
      now: NOW,
    });
    expect(res.items).toHaveLength(1);
    expect(res.items[0].keyakinan).toBe("Akurat");
    expect(res.confidence).toBe("Akurat");
    expect(res.indikator.koefisien).toBe(100);
    expect(res.indikator.hargaDasar).toBe(100);
    expect(res.indikator.volume).toBe(100);
  });

  it("d) ssh_daerah kota berbeda dianggap belum bersumber untuk lokasi proyek", () => {
    const catalog = makeSimpleCatalog({
      sumberJenis: "ssh_daerah",
      lokasi: "Surabaya",
      tanggalBerlaku: "2026-11-15",
      keyakinan: "terverifikasi",
      verifikasiMetode: "per_analisis",
    });
    expect(hargaBersumber(catalog.komponen[0], "Yogyakarta", NOW, 6)).toBe(false);
    const res = computeRab({
      model: makeModel("Yogyakarta"),
      catalog,
      settings: { ...DEFAULT_SETTINGS },
      now: NOW,
    });
    expect(res.items[0].keyakinan).toBe("Perlu cek");
    expect(res.indikator.hargaDasar).toBe(0);
  });

  it("e) harga basi (> priceStaleMonths) tidak dianggap bersumber & gagal Akurat", () => {
    const catalog = makeSimpleCatalog({
      sumberJenis: "ssh_daerah",
      lokasi: "Yogyakarta",
      tanggalBerlaku: "2025-01-01",
      keyakinan: "terverifikasi",
      verifikasiMetode: "per_analisis",
    });
    expect(hargaBersumber(catalog.komponen[0], "Yogyakarta", NOW, 6)).toBe(false);
    const res = computeRab({
      model: makeModel("Yogyakarta"),
      catalog,
      settings: { ...DEFAULT_SETTINGS },
      now: NOW,
    });
    expect(res.items[0].keyakinan).toBe("Perlu cek");
    expect(res.indikator.hargaDasar).toBe(0);
  });

  it("f) analisis komposit tidak pernah dihitung koefisien terverifikasi", () => {
    const catByPrefix = makeSimpleCatalog({
      analisisId: "A.DND.PSG",
      jenisAnalisis: "komposit",
      keyakinan: "terverifikasi",
      verifikasiMetode: "per_analisis",
      halaman: "10",
    });
    expect(koefTerverifikasi(catByPrefix.analisis[0])).toBe(false);
    const res = computeRab({
      model: makeModel("Yogyakarta"),
      catalog: catByPrefix,
      settings: { ...DEFAULT_SETTINGS },
      now: NOW,
    });
    expect(res.items[0].keyakinan).toBe("Perlu cek");
    expect(res.indikator.koefisien).toBe(0);
  });

  it("g) nominal rupiah (total, directCost, unitPrice) identik bila hanya metadata sumberJenis berubah", () => {
    const catAsumsi = makeSimpleCatalog({
      sumberJenis: "asumsi",
      lokasi: "nasional",
      verifikasiMetode: "massal",
    });
    const catResmi = makeSimpleCatalog({
      sumberJenis: "ssh_daerah",
      lokasi: "Yogyakarta",
      verifikasiMetode: "per_analisis",
    });
    const model = makeModel("Yogyakarta");
    const r1 = computeRab({ model, catalog: catAsumsi, settings: { ...DEFAULT_SETTINGS }, now: NOW });
    const r2 = computeRab({ model, catalog: catResmi, settings: { ...DEFAULT_SETTINGS }, now: NOW });
    expect(r1.total).toBe(r2.total);
    expect(r1.subtotal).toBe(r2.subtotal);
    const direct1 = r1.items.reduce((s, x) => s + (x.directAmount ?? 0), 0);
    const direct2 = r2.items.reduce((s, x) => s + (x.directAmount ?? 0), 0);
    expect(direct1).toBe(direct2);
    expect(r1.items.map((x) => x.unitPrice)).toEqual(r2.items.map((x) => x.unitPrice));
  });

  it("lokasiCocok mencocokkan Kota vs bare dan membedakan Kab. dengan Kota", () => {
    expect(lokasiCocok("Kota Yogyakarta", "Yogyakarta")).toBe(true);
    expect(lokasiCocok("Kabupaten Bandung", "Kab. Bandung")).toBe(true);
    expect(lokasiCocok("Kab. Bandung", "Bandung")).toBe(false);
    expect(lokasiCocok("Kab. Sleman", "Sleman")).toBe(false);
    expect(lokasiCocok("nasional", "Yogyakarta")).toBe(false);
    expect(lokasiCocok("Indonesia", "Jakarta")).toBe(false);
  });
});

