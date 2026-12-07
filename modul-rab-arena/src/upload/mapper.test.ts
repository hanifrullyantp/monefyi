import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Catalog } from "../data/types";
import { mapRabRowsToCatalog, reconfirmMappingRow } from "./mapper";
import type { ParsedRabRow } from "./types";

const REPO_ROOT = path.resolve(__dirname, "../../..");
const KATALOG_PATH = path.join(REPO_ROOT, "data/katalog/se-47-2026/katalog.json");
const RAB_DIR = path.join(REPO_ROOT, "data/benchmark/rab-nyata");

interface BoqJsonItem {
  paket: string;
  item: string;
  satuan: string;
  volume: number;
  hargaSatuan: number;
  jumlah: number;
  workItemId?: string;
}

interface BoqJsonDoc {
  rekapPaket?: { paketAsli: string; paketEngine: string; jumlahRab: number }[];
  items: BoqJsonItem[];
}

function loadCatalog(): Catalog {
  return JSON.parse(fs.readFileSync(KATALOG_PATH, "utf8")) as Catalog;
}

function loadBoq(folder: string): BoqJsonDoc {
  return JSON.parse(fs.readFileSync(path.join(RAB_DIR, folder, "boq.json"), "utf8")) as BoqJsonDoc;
}

function resolveSectionHeading(boq: BoqJsonDoc, paketCode: string): string | undefined {
  if (!boq.rekapPaket || !paketCode) return undefined;
  const romanOrNum = paketCode.split(".")[0].trim();
  const match = boq.rekapPaket.find((rp) => {
    const head = rp.paketAsli.trim();
    return (
      head.startsWith(`${paketCode}.`) ||
      head.startsWith(`${paketCode} `) ||
      head.startsWith(`${romanOrNum}.`) ||
      head.startsWith(`${romanOrNum} `)
    );
  });
  return match?.paketAsli ?? paketCode;
}

function toParsedRows(boq: BoqJsonDoc): { rows: ParsedRabRow[]; expectedByRowIndex: Map<number, string | undefined> } {
  const rows: ParsedRabRow[] = [];
  const expectedByRowIndex = new Map<number, string | undefined>();
  boq.items.forEach((it, idx) => {
    const rowIndex = idx + 1;
    rows.push({
      rowIndex,
      kind: "item",
      uraian: it.item,
      satuan: it.satuan,
      volume: it.volume,
      hargaSatuan: it.hargaSatuan,
      jumlah: it.jumlah,
      paketHint: resolveSectionHeading(boq, it.paket),
      rawCells: [String(rowIndex), it.item, it.satuan, String(it.volume), String(it.hargaSatuan), String(it.jumlah)],
    });
    expectedByRowIndex.set(rowIndex, it.workItemId);
  });
  return { rows, expectedByRowIndex };
}

const REAL_FIXTURES = [
  { id: "rab-19", folder: "rab-19-unsrat-60-greenhill-minut" },
  { id: "rab-20", folder: "rab-20-unsrat-70-purikelapagading-minut" },
  { id: "rab-21a", folder: "rab-21a-pnp-120-konvensional-padang" },
  { id: "rab-21b", folder: "rab-21b-pnp-120-gempa-padang" },
];

describe("U2 Semantic Mapper — Real Korpus Benchmark (rab-19, rab-20, rab-21a, rab-21b)", () => {
  const catalog = loadCatalog();
  const catalogIds = new Set(catalog.workItems.map((w) => w.id));

  it("achieves >= 85% high-confidence precision on labeled real RAB rows and enforces U9 rules", () => {
    let totalItems = 0;
    let totalLabeled = 0;
    let totalValidCatalogLabeled = 0;

    let highTotalValid = 0;
    let highCorrectValid = 0;
    let highTotalAllLabeled = 0;
    let highCorrectAllLabeled = 0;

    let overallCorrectValid = 0;
    let overallMappedValid = 0;

    const bandCounts = { tinggi: 0, sedang: 0, rendah: 0, unmapped: 0 };
    const mismatches: {
      fixture: string;
      uraian: string;
      satuan: string;
      expected: string;
      predicted: string | null;
      band: string;
      confidence: number;
      inCatalog: boolean;
    }[] = [];

    for (const fx of REAL_FIXTURES) {
      const boq = loadBoq(fx.folder);
      const { rows, expectedByRowIndex } = toParsedRows(boq);
      const result = mapRabRowsToCatalog(rows, catalog, { documentId: fx.id });

      expect(result.rows.length).toBe(rows.length);
      expect(result.unmappedItems).toEqual(result.unmappedRows);

      for (const mapped of result.rows) {
        totalItems++;
        bandCounts[mapped.band]++;

        // U9 invariant: every mapped row has <= 3 candidates with score & reason
        expect(mapped.candidates.length).toBeGreaterThan(0);
        expect(mapped.candidates.length).toBeLessThanOrEqual(3);
        for (const c of mapped.candidates) {
          expect(typeof c.score).toBe("number");
          expect(c.reason.length).toBeGreaterThan(0);
        }

        // U9 invariant: 100% of sedang, rendah, unmapped MUST have needsConfirmation=true & userConfirmed=false
        if (mapped.band !== "tinggi") {
          expect(mapped.needsConfirmation).toBe(true);
          expect(mapped.userConfirmed).toBe(false);
        }
        if (mapped.band === "unmapped") {
          expect(mapped.workItemId).toBeNull();
          expect(mapped.analisisId).toBeNull();
          expect(result.unmappedItems.some((u) => u.rowIndex === mapped.rowIndex)).toBe(true);
        }

        const expected = expectedByRowIndex.get(mapped.rowIndex);
        if (!expected) continue;

        totalLabeled++;
        const inCatalog = catalogIds.has(expected);
        if (inCatalog) {
          totalValidCatalogLabeled++;
          if (mapped.workItemId !== null) overallMappedValid++;
          if (mapped.workItemId === expected) overallCorrectValid++;
          if (mapped.band === "tinggi") {
            highTotalValid++;
            if (mapped.workItemId === expected) highCorrectValid++;
          }
        }

        if (mapped.band === "tinggi") {
          highTotalAllLabeled++;
          if (mapped.workItemId === expected) highCorrectAllLabeled++;
        }

        if (mapped.workItemId !== expected) {
          mismatches.push({
            fixture: fx.id,
            uraian: mapped.sourceRow.uraian,
            satuan: mapped.sourceRow.satuan ?? "",
            expected,
            predicted: mapped.workItemId,
            band: mapped.band,
            confidence: mapped.confidence,
            inCatalog,
          });
        }
      }
    }

    const highConfidencePrecisionValid = highTotalValid > 0 ? highCorrectValid / highTotalValid : 0;
    const highConfidencePrecisionAllLabeled =
      highTotalAllLabeled > 0 ? highCorrectAllLabeled / highTotalAllLabeled : 0;
    const overallPrecisionValid = overallMappedValid > 0 ? overallCorrectValid / overallMappedValid : 0;
    const overallRecallValid = totalValidCatalogLabeled > 0 ? overallCorrectValid / totalValidCatalogLabeled : 0;

    console.info(
      JSON.stringify(
        {
          totalItems,
          totalLabeled,
          totalValidCatalogLabeled,
          bandCounts,
          highTotalValid,
          highCorrectValid,
          highConfidencePrecisionValid: Number(highConfidencePrecisionValid.toFixed(4)),
          highTotalAllLabeled,
          highCorrectAllLabeled,
          highConfidencePrecisionAllLabeled: Number(highConfidencePrecisionAllLabeled.toFixed(4)),
          overallPrecisionValid: Number(overallPrecisionValid.toFixed(4)),
          overallRecallValid: Number(overallRecallValid.toFixed(4)),
          mismatches,
        },
        null,
        2,
      ),
    );

    expect(totalItems).toBe(112);
    expect(totalLabeled).toBe(100);
    expect(totalValidCatalogLabeled).toBe(95);
    expect(highTotalValid).toBeGreaterThanOrEqual(60);
    // U2 Gate: >= 85% precision on high-confidence rows
    expect(highConfidencePrecisionValid).toBeGreaterThanOrEqual(0.85);
    expect(highConfidencePrecisionAllLabeled).toBeGreaterThanOrEqual(0.85);
  });

  it("ignores non-item rows (section_header, subtotal, overhead, ppn, grand_total, note) and inherits section_header", () => {
    const rows: ParsedRabRow[] = [
      { rowIndex: 1, kind: "section_header", uraian: "IX. PEKERJAAN PENGECATAN", rawCells: [] },
      { rowIndex: 2, kind: "item", uraian: "Cat Plafond", satuan: "m²", volume: 50, hargaSatuan: 30000, jumlah: 1500000, rawCells: [] },
      { rowIndex: 3, kind: "subtotal", uraian: "Sub Total IX", jumlah: 1500000, rawCells: [] },
      { rowIndex: 4, kind: "overhead", uraian: "Overhead 10%", jumlah: 150000, rawCells: [] },
      { rowIndex: 5, kind: "ppn", uraian: "PPN 11%", jumlah: 181500, rawCells: [] },
      { rowIndex: 6, kind: "grand_total", uraian: "TOTAL", jumlah: 1831500, rawCells: [] },
      { rowIndex: 7, kind: "note", uraian: "Catatan: harga belum termasuk pajak", rawCells: [] },
    ];

    const res = mapRabRowsToCatalog(rows, catalog);
    expect(res.rows.length).toBe(1);
    expect(res.rows[0].workItemId).toBe("cat.plafon");
    expect(res.rows[0].band).toBe("tinggi");
    expect(res.rows[0].needsConfirmation).toBe(false);
  });

  it("places unknown non-catalog items into unmappedItems and never silently maps them", () => {
    const rows: ParsedRabRow[] = [
      { rowIndex: 1, kind: "item", uraian: "Ornamen ukiran batu alam fasad klasik", satuan: "m²", volume: 12, hargaSatuan: 450000, jumlah: 5400000, rawCells: [] },
      { rowIndex: 2, kind: "item", uraian: "Pemasangan wallpaper motif marmer ruang tamu", satuan: "roll", volume: 8, hargaSatuan: 250000, jumlah: 2000000, rawCells: [] },
      { rowIndex: 3, kind: "item", uraian: "Pengadaan smart door lock sidik jari bluetooth", satuan: "unit", volume: 2, hargaSatuan: 2500000, jumlah: 5000000, rawCells: [] },
      { rowIndex: 4, kind: "item", uraian: "Kolam ikan koi minimalis + sistem filter", satuan: "ls", volume: 1, hargaSatuan: 12000000, jumlah: 12000000, rawCells: [] },
    ];

    const res = mapRabRowsToCatalog(rows, catalog);
    expect(res.unmappedItems.length).toBe(4);
    expect(res.unmappedRows.length).toBe(4);
    for (const r of res.rows) {
      expect(r.band).toBe("unmapped");
      expect(r.workItemId).toBeNull();
      expect(r.analisisId).toBeNull();
      expect(r.needsConfirmation).toBe(true);
      expect(r.userConfirmed).toBe(false);
    }
    expect(res.metrics.coverageByCount).toBe(0);
    expect(res.metrics.coverageByValue).toBe(0);
  });
});

describe("U2 Generalization (Aturan A3) — Unseen Paraphrases & Domain Disambiguation", () => {
  const catalog = loadCatalog();

  const paraphraseCases: { uraian: string; satuan: string; paketHint?: string; expectedId: string }[] = [
    { uraian: "Pengecatan tembok eksterior tahan cuaca 2x", satuan: "m²", expectedId: "cat.dinding_eksterior" },
    { uraian: "Pekerjaan sloof bertulang K225", satuan: "m³", expectedId: "struktur.sloof_beton" },
    { uraian: "Pembesian kolom struktur D13", satuan: "kg", expectedId: "struktur.kolom_besi" },
    { uraian: "Bekisting balok lantai 2", satuan: "m²", expectedId: "struktur.balok_bekisting" },
    { uraian: "Pasang kloset duduk + wastafel kamar mandi", satuan: "set", expectedId: "sanitair.set" },
    { uraian: "Pemasangan talang PVC atap", satuan: "m", expectedId: "atap.talang" },
    { uraian: "Urugan pasir bawah pondasi", satuan: "m³", expectedId: "tanah.urug_pasir_pondasi" },
    { uraian: "Pasir urug bawah lantai", satuan: "m³", expectedId: "tanah.urug_pasir" },
    { uraian: "Railing pengaman balkon lantai 2", satuan: "m", expectedId: "tangga.railing_balkon" },
    { uraian: "Instalasi stop kontak AC & kulkas", satuan: "titik", expectedId: "listrik.stop_kontak" },
    { uraian: "Sistem grounding penangkal petir", satuan: "set", expectedId: "listrik.pembumian" },
    { uraian: "Penyambungan daya listrik PLN 2200 VA", satuan: "set", expectedId: "listrik.sambungan_utilitas" },
    { uraian: "Pemasangan kran air & floor drain", satuan: "buah", expectedId: "sanitair.kran" },
    { uraian: "Toren air 1000L dan pompa pendorong", satuan: "set", expectedId: "sanitair.toren_pompa" },
    { uraian: "Bak mandi pasangan keramik", satuan: "buah", expectedId: "sanitair.bak_mandi" },
  ];

  it("accurately maps unseen Indonesian construction paraphrases without overfitting", () => {
    const rows: ParsedRabRow[] = paraphraseCases.map((tc, i) => ({
      rowIndex: i + 1,
      kind: "item",
      uraian: tc.uraian,
      satuan: tc.satuan,
      volume: 10,
      hargaSatuan: 100000,
      jumlah: 1000000,
      paketHint: tc.paketHint,
      rawCells: [],
    }));

    const res = mapRabRowsToCatalog(rows, catalog);
    for (let i = 0; i < paraphraseCases.length; i++) {
      const expected = paraphraseCases[i].expectedId;
      const actual = res.rows[i];
      expect(actual.workItemId, `Failed on "${paraphraseCases[i].uraian}": got ${actual.workItemId} (${actual.confidence})`).toBe(expected);
      expect(actual.confidence).toBeGreaterThanOrEqual(0.45);
    }
  });
});

describe("U9 Confirmation Flow — reconfirmMappingRow", () => {
  const catalog = loadCatalog();

  it("allows user confirmation, reassignment, and explicit unmapped marking without mutating input", () => {
    const rows: ParsedRabRow[] = [
      { rowIndex: 10, kind: "item", uraian: "Pekerjaan meja beton dapur", satuan: "m³", volume: 1, hargaSatuan: 1500000, jumlah: 1500000, rawCells: [] },
      { rowIndex: 11, kind: "item", uraian: "Ornamen batu alam ukir", satuan: "m²", volume: 5, hargaSatuan: 300000, jumlah: 1500000, rawCells: [] },
    ];

    const initial = mapRabRowsToCatalog(rows, catalog);
    expect(initial.rows[0].workItemId).toBe("dapur.meja_beton");
    expect(initial.rows[1].band).toBe("unmapped");
    expect(initial.unmappedItems.length).toBe(1);

    // User reconfirms row 10 to kitchen.set
    const confirmed = reconfirmMappingRow(initial, 10, "kitchen.set", catalog, true);
    // Input remains immutable
    expect(initial.rows[0].workItemId).toBe("dapur.meja_beton");
    expect(initial.rows[0].manualOverride).toBeUndefined();

    expect(confirmed.rows[0].workItemId).toBe("kitchen.set");
    expect(confirmed.rows[0].analisisId).toBe("A.KTC.SET");
    expect(confirmed.rows[0].manualOverride).toBe(true);
    expect(confirmed.rows[0].userConfirmed).toBe(true);
    expect(confirmed.rows[0].needsConfirmation).toBe(false);
    expect(confirmed.rows[0].unitMismatch).toBe(true); // m³ vs m
    expect(confirmed.metrics.manualOverrideCount).toBe(1);

    // User explicitly marks row 10 as unmapped (null)
    const unmarked = reconfirmMappingRow(confirmed, 10, null, catalog, true);
    expect(unmarked.rows[0].workItemId).toBeNull();
    expect(unmarked.rows[0].analisisId).toBeNull();
    expect(unmarked.rows[0].band).toBe("unmapped");
    expect(unmarked.rows[0].userConfirmed).toBe(true);
    expect(unmarked.rows[0].needsConfirmation).toBe(false);
    expect(unmarked.rows[0].excludedFromComparison).toBe(true);
    expect(unmarked.unmappedItems.length).toBe(2);
    expect(unmarked.metrics.unmappedCount).toBe(2);
    expect(unmarked.metrics.coverageByCount).toBe(0);
  });
});
