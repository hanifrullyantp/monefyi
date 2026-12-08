import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Catalog } from "../data/types";
import {
  analyzeUploadedRab,
  buildComparisonProject,
  CURRENT_RAB_READINESS_STATUS,
} from "./analyzer";
import { mapRabRowsToCatalog, reconfirmMappingRow } from "./mapper";
import { extractRabFromGrid } from "./tableExtractor";
import type { ParsedRabDocument, UploadProjectParams } from "./types";

const REPO_ROOT = path.resolve(__dirname, "../../..");
const KATALOG_PATH = path.join(REPO_ROOT, "data/katalog/se-47-2026/katalog.json");
const RAB20_DIR = path.join(
  REPO_ROOT,
  "data/benchmark/rab-nyata/rab-20-unsrat-70-purikelapagading-minut",
);

interface Rab20BoqItem {
  paket: string;
  item: string;
  satuan: string;
  volume: number;
  hargaSatuan: number;
  jumlah: number;
  workItemId?: string;
}

interface Rab20BoqDoc {
  totalRabAhsp: number;
  subtotalLangsungAhsp: number;
  profitPersen: number;
  ppnPersen: number;
  rekapPaket: { paketAsli: string; paketEngine: string; jumlahRab: number }[];
  items: Rab20BoqItem[];
}

interface Rab20MetaDoc {
  id: string;
  judul: string;
  lokasi: string;
  tahunHarga: number;
  luasBangunanM2: number;
  luasTanahM2: number;
  lantai: number;
  kamarTidur: number;
  kamarMandi: number;
  finishingSetara: "standar" | "menengah" | "premium";
  atap: "pelana" | "perisai" | "limasan" | "datar";
  carport: boolean;
  termasukPpn: boolean;
  profitPersen: number;
  ppnPersen: number;
}

function loadCatalog(): Catalog {
  return JSON.parse(fs.readFileSync(KATALOG_PATH, "utf8")) as Catalog;
}

function loadRab20Parsed(): {
  parsed: ParsedRabDocument;
  params: UploadProjectParams;
} {
  const boq = JSON.parse(
    fs.readFileSync(path.join(RAB20_DIR, "boq.json"), "utf8"),
  ) as Rab20BoqDoc;
  const meta = JSON.parse(
    fs.readFileSync(path.join(RAB20_DIR, "meta.json"), "utf8"),
  ) as Rab20MetaDoc;

  const formatIdNumber = (val: number, decimals: number): string => {
    const fixed = val.toFixed(decimals);
    const [intPart, decPart] = fixed.split(".");
    const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return decPart && decimals > 0 ? `${grouped},${decPart}` : grouped;
  };

  const grid: string[][] = [
    ["RENCANA ANGGARAN BIAYA (RAB)", "", "", "", "", ""],
    [
      "No",
      "Uraian Pekerjaan",
      "Satuan",
      "Volume",
      "Harga Satuan (Rp)",
      "Jumlah Harga (Rp)",
    ],
  ];

  const sectionHeaders: Record<string, string> = {
    "IV.A": "IV.A Pekerjaan Arsitektur Lantai 1",
    "IV.B": "IV.B Pekerjaan Arsitektur Lantai 2",
    "IV.C": "IV.C Pekerjaan Atap",
    "V.A": "V.A Pekerjaan Elektrikal dan Plumbing Lantai 1",
    "V.B": "V.B Pekerjaan Elektrikal dan Plumbing Lantai 2",
  };

  const grouped = new Map<string, Rab20BoqItem[]>();
  for (const it of boq.items) {
    const list = grouped.get(it.paket) ?? [];
    list.push(it);
    grouped.set(it.paket, list);
  }

  for (const [paket, items] of grouped.entries()) {
    grid.push([paket, sectionHeaders[paket] ?? `Pekerjaan ${paket}`, "", "", "", ""]);
    items.forEach((it, idx) => {
      grid.push([
        String(idx + 1),
        it.item,
        it.satuan,
        formatIdNumber(it.volume, 2),
        `Rp ${formatIdNumber(it.hargaSatuan, 0)}`,
        `Rp ${formatIdNumber(it.jumlah, 0)}`,
      ]);
    });
  }

  // Rekap resmi Tabel 7 dari source.pdf / meta.json rab-20
  grid.push(["", "SUBTOTAL 1", "", "", "", "Rp 382.308.503,41"]);
  grid.push(["", "Profit 10%", "", "", "", "Rp 38.230.850,34"]);
  grid.push(["", "PPN 12% x (A)", "", "", "", "Rp 42.053.935,37"]);
  grid.push(["", "GRAND TOTAL", "", "", "", "Rp 462.593.289,12"]);

  const parsed = extractRabFromGrid(grid, {
    fileName: "rab-20-unsrat-70.csv",
    fileFormat: "csv",
    docType: "rab_perencanaan",
    parsedAt: "2026-12-01T00:00:00.000Z",
  });

  const params: UploadProjectParams = {
    projectName: meta.judul,
    location: meta.lokasi,
    area: meta.luasBangunanM2,
    landArea: meta.luasTanahM2,
    floors: meta.lantai,
    bedrooms: meta.kamarTidur,
    bathrooms: meta.kamarMandi,
    finishing: meta.finishingSetara,
    roofType: meta.atap,
    carport: meta.carport,
    year: meta.tahunHarga,
    docType: "rab_perencanaan",
    commercialProfile: "hps_pemerintah",
    overheadIncludedInUnitPrices: false,
    overheadPercent: 0,
    profitPercent: meta.profitPersen,
    ppnIncluded: meta.termasukPpn,
    ppnPercent: meta.ppnPersen,
  };

  return { parsed, params };
}

describe("U3 RAB Upload Analyzer (rab-20 real fixture + U1/U9/U10)", () => {
  const catalog = loadCatalog();
  const { parsed, params } = loadRab20Parsed();
  const mapping = mapRabRowsToCatalog(parsed.rows, catalog, {
    documentId: parsed.id,
    mappedAt: "2026-12-01T00:00:00.000Z",
  });

  it("exports CURRENT_RAB_READINESS_STATUS with honest 76.54 INDIKATIF BELUM T1 status", () => {
    expect(CURRENT_RAB_READINESS_STATUS.readinessScore).toBe(76.54);
    expect(CURRENT_RAB_READINESS_STATUS.maxWithoutHumanGates).toBe(85);
    expect(CURRENT_RAB_READINESS_STATUS.engineAccuracyLabel).toBe("INDIKATIF");
    expect(CURRENT_RAB_READINESS_STATUS.fieldCalibrationTier).toBe("BELUM T1");
    expect(CURRENT_RAB_READINESS_STATUS.honestSummary).toMatch(/BUKAN bukti/i);
    expect(CURRENT_RAB_READINESS_STATUS.honestSummary).toContain("76,54/100");
    expect(CURRENT_RAB_READINESS_STATUS.honestSummary).toContain("INDIKATIF");
    expect(CURRENT_RAB_READINESS_STATUS.honestSummary).toContain("BELUM T1");
  });

  it("configures comparison project cleanly via buildComparisonProject", () => {
    const project = buildComparisonProject(params, {
      id: "cmp-rab-20",
      timestamp: "2026-12-01T00:00:00.000Z",
    });

    expect(project.id).toBe("cmp-rab-20");
    expect(project.model.location).toBe("Minahasa Utara");
    expect(project.model.area).toBeGreaterThanOrEqual(70);
    expect(project.model.landArea).toBe(105);
    expect(project.model.floors).toBe(2);
    expect(project.model.bedrooms).toBe(3);
    expect(project.model.bathrooms).toBe(2);
    expect(project.model.finishing).toBe("menengah");
    expect(project.model.roof.type).toBe("pelana");
    expect(project.model.carport).toBe(true);
    expect(project.ppnEnabled).toBe(true);
    expect(project.model.rooms.length).toBeGreaterThan(0);
  });

  it("is 100% deterministic across repeated calls without ConsentRecord (Rule U1)", () => {
    const res1 = analyzeUploadedRab({
      uploadId: "upload-rab-20",
      parsed,
      mapping,
      projectParams: params,
      catalog,
    });
    const res2 = analyzeUploadedRab({
      uploadId: "upload-rab-20",
      parsed,
      mapping,
      projectParams: params,
      catalog,
    });

    // Rule U1: runs completely without any ConsentRecord or corpus opt-in
    expect(JSON.stringify(res1.report)).toBe(JSON.stringify(res2.report));
    expect(res1.engineRab.total).toBeGreaterThan(0);
    expect(res1.report.totalComparison.engineTotal).toBe(res1.engineRab.total);
  });

  it("populates all required report sections, arithmetic checks, and neutral outlier labels on rab-20", () => {
    const { report } = analyzeUploadedRab({
      uploadId: "upload-rab-20",
      parsed,
      mapping,
      projectParams: params,
      catalog,
    });

    // 3. All report sections present
    expect(report.totalComparison).toBeDefined();
    expect(report.totalComparison.userTotal).toBe(462593289);
    expect(report.totalComparison.engineTotal).toBeGreaterThan(0);
    expect(report.totalComparison.engineP10).toBeLessThanOrEqual(report.totalComparison.engineTotal);
    expect(report.totalComparison.engineP90).toBeGreaterThanOrEqual(report.totalComparison.engineTotal);
    expect(typeof report.totalComparison.withinP10P90).toBe("boolean");

    expect(report.packageComparisons.length).toBeGreaterThan(0);
    expect(report.itemComparisons.length).toBeGreaterThan(0);
    expect(report.missingItems).toBeDefined();
    expect(Array.isArray(report.missingItems.missingInEngine)).toBe(true);
    expect(Array.isArray(report.missingItems.missingInUser)).toBe(true);
    expect(report.missingItems.missingInUser.length).toBeGreaterThan(0);

    // rab-20 has Keramik Dinding KM/WC Rp 1.139.904/m² (unit price outlier >= 35%)
    expect(report.unitPriceOutliers.length).toBeGreaterThan(0);
    for (const outlier of report.unitPriceOutliers) {
      expect(["di_atas_referensi", "di_bawah_referensi"]).toContain(outlier.label);
      expect(outlier.reason.toLowerCase()).not.toContain("rab user salah");
      expect(outlier.reason.toLowerCase()).not.toContain("rab salah");
    }

    expect(Array.isArray(report.volumeAnomalies)).toBe(true);

    // rab-20 has partial detailed items (IV-V = 284.47M vs declaredSubtotal 382.31M) & PPN label 12% vs actual 10%
    expect(report.arithmeticIssues.some((i) => i.kind === "subtotal_mismatch")).toBe(true);
    expect(report.arithmeticIssues.some((i) => i.kind === "ppn_mismatch")).toBe(true);

    // Rule U10: honestDisclaimer checks
    expect(report.honestDisclaimer.notProofUserWrong).toBe(true);
    expect(report.honestDisclaimer.readinessScore).toBe(76.54);
    expect(report.honestDisclaimer.engineLabel).toBe("INDIKATIF");
    expect(report.honestDisclaimer.fieldCalibrationTier).toBe("BELUM T1");
    expect(report.honestDisclaimer.text).toMatch(/BUKAN bukti/i);
    expect(report.honestDisclaimer.text).toContain("76,54/100");
    expect(report.honestDisclaimer.text).toContain("BELUM T1");
  });

  it("enforces Rule U9: excludes unconfirmed medium/low rows until reconfirmMappingRow(..., true)", () => {
    const unconfirmedRows = mapping.rows.filter(
      (r) => r.needsConfirmation && !r.userConfirmed,
    );
    expect(unconfirmedRows.length).toBeGreaterThan(0);

    const before = analyzeUploadedRab({
      uploadId: "upload-rab-20-u9",
      parsed,
      mapping,
      projectParams: params,
      catalog,
    });

    expect(before.report.unconfirmedMappingCount).toBe(unconfirmedRows.length);

    // Pick a non-high-confidence row whose workItemId is NOT yet covered by any high-confidence row
    const highConfirmedWorkItemIds = new Set(
      mapping.rows
        .filter((r) => !r.needsConfirmation && r.workItemId !== null)
        .map((r) => r.workItemId!),
    );
    const targetRow =
      unconfirmedRows.find(
        (r) =>
          r.workItemId !== null && !highConfirmedWorkItemIds.has(r.workItemId),
      ) ?? unconfirmedRows[0];

    const targetWorkItemId = targetRow.workItemId ?? "tangga.railing";

    // Before confirmation: targetRow must NOT be in itemComparisons if unique, and must be in missingInEngine
    if (!highConfirmedWorkItemIds.has(targetWorkItemId)) {
      expect(
        before.report.itemComparisons.some(
          (c) => c.workItemId === targetWorkItemId,
        ),
      ).toBe(false);
    }
    expect(
      before.report.missingItems.missingInEngine.some(
        (m) =>
          m.rowIndex === targetRow.rowIndex &&
          m.reason === "menunggu_konfirmasi",
      ),
    ).toBe(true);

    // Confirm the row via reconfirmMappingRow(..., true)
    const reconfirmed = reconfirmMappingRow(
      mapping,
      targetRow.rowIndex,
      targetWorkItemId,
      catalog,
      true,
    );

    const after = analyzeUploadedRab({
      uploadId: "upload-rab-20-u9",
      parsed,
      mapping: reconfirmed,
      projectParams: params,
      catalog,
    });

    expect(after.report.unconfirmedMappingCount).toBe(unconfirmedRows.length - 1);
    const confirmedComparison = after.report.itemComparisons.find(
      (c) => c.workItemId === targetWorkItemId,
    );
    expect(confirmedComparison).toBeDefined();
    expect(confirmedComparison!.rowIndices).toContain(targetRow.rowIndex);
    expect(confirmedComparison!.userConfirmed).toBe(true);
    expect(
      after.report.missingItems.missingInEngine.some(
        (m) =>
          m.rowIndex === targetRow.rowIndex &&
          m.reason === "menunggu_konfirmasi",
      ),
    ).toBe(false);
  });

  it("detects line arithmetic mismatch, zero volume, and unreasonable area ratio cleanly", () => {
    const syntheticGrid = [
      ["No", "Uraian Pekerjaan", "Satuan", "Volume", "Harga Satuan", "Jumlah"],
      ["1", "Pasangan dinding bata ringan", "m²", "500", "130000", "60000000"], // 500 * 130k = 65M != 60M, and 500m2 on 45m2 house (> 8x)
      ["2", "Pengecatan plafon", "m²", "0", "25000", "0"], // zero volume
    ];
    const syntheticParsed = extractRabFromGrid(syntheticGrid, {
      fileName: "synthetic-check.csv",
      fileFormat: "csv",
      docType: "rab_perencanaan",
      parsedAt: "2026-12-01T00:00:00.000Z",
    });
    const syntheticMapping = mapRabRowsToCatalog(syntheticParsed.rows, catalog, {
      documentId: syntheticParsed.id,
      mappedAt: "2026-12-01T00:00:00.000Z",
    });

    const { report } = analyzeUploadedRab({
      uploadId: "synthetic-check",
      parsed: syntheticParsed,
      mapping: syntheticMapping,
      projectParams: {
        location: "Yogyakarta",
        area: 45,
        floors: 1,
        finishing: "standar",
        docType: "rab_perencanaan",
      },
      catalog,
    });

    expect(report.arithmeticIssues.some((i) => i.kind === "line_mismatch")).toBe(true);
    expect(report.arithmeticIssues.some((i) => i.kind === "zero_or_missing_qty")).toBe(true);
    expect(report.volumeAnomalies.some((v) => v.uploadedVolume <= 0)).toBe(true);
    expect(report.volumeAnomalies.some((v) => v.uploadedVolume === 500)).toBe(true);
  });
});
