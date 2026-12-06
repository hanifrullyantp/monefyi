import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, createBuildingModel, indexForJenis } from "../data/config";
import { cloneCatalog } from "../data/catalog";
import { DEFAULT_MATERIAL_INDICES, DEFAULT_PUBLISHED_REFERENCES, DEFAULT_REGION_IKK } from "../data/priceDefaults";
import { buildAutoRooms } from "../geometry/layout";
import type {
  Komponen,
  MaterialPriceIndexPoint,
  PriceBookEntry,
  PriceReference,
  RegionIndexEntry,
} from "../data/types";
import { eskalasi } from "./eskalasi";
import { findRegionIkk, resolveKomponen } from "./priceResolver";
import { computeRab, unitPriceFromAnalysis } from "./rab";

const NOW = new Date("2026-12-01T00:00:00Z");

const baseKomponen: Komponen = {
  kode: "B.SMN",
  uraian: "Semen portland 50 kg",
  jenis: "bahan",
  satuan: "sak",
  harga: 68_000,
  wilayah: "Yogyakarta",
  tanggalBerlaku: "2026-11-01",
  sumber: "CONTOH – belum diverifikasi",
  sumberJenis: "contoh",
  lokasi: "Yogyakarta",
};

describe("Fase B — eskalasi & priceResolver", () => {
  it("urutan prioritas: projectOverride -> priceBook -> SSH daerah -> nasional × IKK -> asumsi", () => {
    const ikk: RegionIndexEntry[] = [
      { kodeWilayah: "3471", nama: "Kota Yogyakarta", ikk: 110, tahun: 2025 },
    ];
    const refs: PriceReference[] = [
      {
        komponenKode: "B.SMN",
        lokasi: "nasional",
        harga: 70_000,
        satuan: "sak",
        sourceId: "nat",
        tanggalBerlaku: "2026-11-01",
        status: "terbit",
        periode: "2026-Q4",
      },
      {
        komponenKode: "B.SMN",
        lokasi: "Kota Yogyakarta",
        harga: 82_500,
        satuan: "sak",
        sourceId: "jogja",
        halaman: "7",
        tanggalBerlaku: "2026-11-01",
        status: "terbit",
        periode: "2026-Q4",
      },
    ];
    const book: PriceBookEntry[] = [
      {
        kode: "B.SMN",
        lokasi: "Yogyakarta",
        harga: 78_000,
        satuan: "sak",
        versi: 1,
        updatedAt: "2026-11-20T00:00:00Z",
        history: [],
      },
    ];
    const overrides = {
      "B.SMN": { harga: 75_000, satuan: "sak", alasan: "Kontrak supplier" },
    };

    // 1. Project override menang
    const r1 = resolveKomponen(baseKomponen, {
      location: "Yogyakarta",
      now: NOW,
      staleMonths: 6,
      projectOverrides: overrides,
      priceBook: book,
      references: refs,
      regionIkk: ikk,
    });
    expect(r1.harga).toBe(75_000);
    expect(r1.sumberJenis).toBe("input_pengguna");
    expect(r1.indeksTermasuk).toBe(true);

    // 2. Tanpa override -> priceBook menang
    const r2 = resolveKomponen(baseKomponen, {
      location: "Yogyakarta",
      now: NOW,
      staleMonths: 6,
      priceBook: book,
      references: refs,
      regionIkk: ikk,
    });
    expect(r2.harga).toBe(78_000);
    expect(r2.sumberJenis).toBe("input_pengguna");
    expect(r2.indeksTermasuk).toBe(true);

    // 4. Tanpa book -> SSH daerah menang
    const r4 = resolveKomponen(baseKomponen, {
      location: "Yogyakarta",
      now: NOW,
      staleMonths: 6,
      references: refs,
      regionIkk: ikk,
    });
    expect(r4.harga).toBe(82_500);
    expect(r4.sumberJenis).toBe("ssh_daerah");
    expect(r4.indeksTermasuk).toBe(true);

    // 5. Hanya referensi nasional + IKK -> 70.000 × 110 / 100 = 77.000
    const r5 = resolveKomponen(baseKomponen, {
      location: "Yogyakarta",
      now: NOW,
      staleMonths: 6,
      references: [refs[0]],
      regionIkk: ikk,
    });
    expect(r5.harga).toBe(77_000);
    expect(r5.sumberJenis).toBe("riset_resmi");
    expect(r5.indeksTermasuk).toBe(true);
    expect(r5.sumber).toContain("IKK Kota Yogyakarta");

    // 6. Tanpa IKK & tanpa SSH cocok -> fallback ke komponen katalog
    const r6 = resolveKomponen(baseKomponen, {
      location: "Yogyakarta",
      now: NOW,
      staleMonths: 6,
      references: [refs[0]],
      regionIkk: [],
    });
    expect(r6.harga).toBe(68_000);
    expect(r6.sumberJenis).toBe("contoh");
    expect(r6.indeksTermasuk).toBe(false);
  });

  it("tidak menerapkan indeks wilayah ganda bila indeksTermasuk=true", () => {
    const resolved = resolveKomponen(baseKomponen, {
      location: "Jakarta", // indexForJenis Jakarta bahan !== 1
      now: NOW,
      staleMonths: 6,
      priceBook: [
        {
          kode: "B.SMN",
          lokasi: "Jakarta",
          harga: 85_000,
          satuan: "sak",
          versi: 1,
          updatedAt: "2026-11-20T00:00:00Z",
          history: [],
        },
      ],
    });
    expect(indexForJenis("Jakarta", "bahan")).not.toBe(1);
    const analysis = {
      id: "T.1",
      pekerjaanId: "T",
      uraian: "test",
      satuan: "m²",
      komponen: [{ komponenId: "B.SMN", koefisien: 1 }],
      sumber: { regulasi: "SE", tahun: 2026, halaman: "1" },
      keyakinan: "terverifikasi" as const,
    };
    const priced = unitPriceFromAnalysis(analysis, new Map([[resolved.kode, resolved]]), {
      location: "Jakarta",
      tenagaFactor: 1,
    });
    expect(priced.audit[0].indeks).toBe(1);
    expect(priced.unitPrice).toBe(85_000);
  });

  it("ketidakcocokan satuan atau lokasi membuat entri buku/referensi diabaikan", () => {
    const r = resolveKomponen(baseKomponen, {
      location: "Yogyakarta",
      now: NOW,
      staleMonths: 6,
      priceBook: [
        // Satuan salah (kg padahal sak)
        { kode: "B.SMN", lokasi: "Yogyakarta", harga: 1_700, satuan: "kg", versi: 1, updatedAt: "2026-11-20T00:00:00Z", history: [] },
        // Lokasi salah
        { kode: "B.SMN", lokasi: "Surabaya", harga: 90_000, satuan: "sak", versi: 1, updatedAt: "2026-11-20T00:00:00Z", history: [] },
      ],
    });
    expect(r.harga).toBe(68_000);
    expect(r.sumberJenis).toBe("contoh");
    expect(r.indeksTermasuk).toBe(false);
  });

  it("referensi berstatus draft tidak pernah dipakai resolver", () => {
    const draftOnly: PriceReference[] = [
      {
        komponenKode: "B.SMN",
        lokasi: "Kota Yogyakarta",
        harga: 99_000,
        satuan: "sak",
        sourceId: "jogja",
        tanggalBerlaku: "2026-11-01",
        status: "draft",
        periode: "2026-Q4",
      },
    ];
    const r = resolveKomponen(baseKomponen, {
      location: "Yogyakarta",
      now: NOW,
      staleMonths: 6,
      references: draftOnly,
    });
    expect(r.harga).toBe(68_000);
    expect(r.sumberJenis).toBe("contoh");
  });

  it("eskalasi mengalikan indeks dan tanggal asli dipertahankan (basi) bila indeks tidak tersedia", () => {
    const seri: MaterialPriceIndexPoint[] = [
      { periode: "2025-10", indeks: 100 },
      { periode: "2026-12", indeks: 112 },
    ];
    const esc = eskalasi(100_000, "2025-10-01", NOW, seri);
    expect(esc?.harga).toBe(112_000);
    expect(esc?.formula).toContain("112/100");
    expect(eskalasi(100_000, "2025-10-01", NOW, [])).toBeNull();

    const oldSsh: PriceReference = {
      komponenKode: "B.SMN",
      lokasi: "Kota Yogyakarta",
      harga: 80_000,
      satuan: "sak",
      sourceId: "jogja",
      tanggalBerlaku: "2025-10-01",
      status: "terbit",
      periode: "2025-Q4",
    };

    const withIndex = resolveKomponen(baseKomponen, {
      location: "Yogyakarta",
      now: NOW,
      staleMonths: 6,
      references: [oldSsh],
      materialIndices: seri,
    });
    expect(withIndex.harga).toBe(89_600);
    expect(withIndex.sumberJenis).toBe("eskalasi");
    expect(withIndex.sumber).toContain("eskalasi");

    const withoutIndex = resolveKomponen(baseKomponen, {
      location: "Yogyakarta",
      now: NOW,
      staleMonths: 6,
      references: [oldSsh],
      materialIndices: [],
    });
    expect(withoutIndex.harga).toBe(80_000);
    expect(withoutIndex.tanggalBerlaku).toBe("2025-10-01");
    expect(withoutIndex.sumberJenis).toBe("ssh_daerah");
  });

  it("input buku/referensi kosong menghasilkan total rupiah identik", () => {
    const baseModel = createBuildingModel({ area: 70, floors: 1, location: "Jakarta" });
    const m = { ...baseModel, rooms: buildAutoRooms(baseModel) };
    const cat = cloneCatalog();
    const rA = computeRab({ model: m, settings: DEFAULT_SETTINGS, catalog: cat, now: NOW });
    const rB = computeRab({
      model: m,
      settings: DEFAULT_SETTINGS,
      catalog: cat,
      now: NOW,
      priceBook: [],
      priceReferences: [],
      projectOverrides: {},
      regionIkk: [],
      materialIndices: [],
    });
    expect(rA.total).toBe(rB.total);
    expect(rA.subtotal).toBe(rB.subtotal);
    expect(rA.items.map((x) => x.unitPrice)).toEqual(rB.items.map((x) => x.unitPrice));
  });

  it("IKK BPS 2025 (552 entri) + IHPB aktif menyelesaikan kota benchmark & kota luar Jawa", () => {
    expect(DEFAULT_REGION_IKK.length).toBe(552);
    expect(findRegionIkk(DEFAULT_REGION_IKK, "Kota Yogyakarta")?.ikk).toBe(106.34);
    expect(findRegionIkk(DEFAULT_REGION_IKK, "Jakarta")?.ikk).toBe(114.5);
    expect(findRegionIkk(DEFAULT_REGION_IKK, "Minahasa Utara")?.ikk).toBe(102.83);
    expect(findRegionIkk(DEFAULT_REGION_IKK, "Lombok Barat")?.ikk).toBe(100.19);
    expect(findRegionIkk(DEFAULT_REGION_IKK, "Kota Makassar")?.ikk).toBeGreaterThan(80);
    expect(findRegionIkk(DEFAULT_REGION_IKK, "Kota Pontianak")?.ikk).toBe(101.06);

    const rMakassar = resolveKomponen(baseKomponen, {
      location: "Kota Makassar",
      now: NOW,
      staleMonths: 6,
      references: DEFAULT_PUBLISHED_REFERENCES,
      regionIkk: DEFAULT_REGION_IKK,
      materialIndices: DEFAULT_MATERIAL_INDICES,
    });
    expect(rMakassar.sumberJenis).toBe("eskalasi");
    expect(rMakassar.indeksTermasuk).toBe(true);
    expect(rMakassar.sumber).toContain("IKK Kota Makassar");
    expect(rMakassar.sumber).toContain("eskalasi");
  });
});

