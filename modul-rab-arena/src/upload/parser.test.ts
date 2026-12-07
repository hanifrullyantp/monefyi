import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { parseCsvGrid } from "./csvParser";
import { parsePdfPages } from "./pdfTextParser";
import { extractRabFromGrid } from "./tableExtractor";
import type { OcrProvider, ParsedRabDocument, PdfPageText, XlsxAdapter } from "./types";
import { normalizeUnit, parseIndonesianNumber } from "./units";
import { parseXlsxBuffer } from "./xlsxAdapter";

const REPO_ROOT = path.resolve(__dirname, "../../..");
const RAB_DIR = path.join(REPO_ROOT, "data/benchmark/rab-nyata");
const XLSX_MODULE_PATH = path.join(REPO_ROOT, "apps/web/node_modules/xlsx/xlsx.mjs");
const PDFJS_MODULE_PATH = path.join(
  REPO_ROOT,
  "apps/web/node_modules/pdfjs-dist/legacy/build/pdf.mjs",
);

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
  totalRabAhsp: number;
  subtotalLangsungAhsp?: number;
  jumlahRekapRab?: number;
  profitPersen?: number;
  ppnPersen?: number;
  rekapPaket: { paketAsli: string; paketEngine: string; jumlahRab: number }[];
  items: BoqJsonItem[];
}

interface RealFixtureSpec {
  id: string;
  boq: BoqJsonDoc;
  hasProfit: boolean;
  hasPpn: boolean;
}

function loadBoq(folder: string): BoqJsonDoc {
  const filePath = path.join(RAB_DIR, folder, "boq.json");
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as BoqJsonDoc;
}

const REAL_FIXTURES: RealFixtureSpec[] = [
  {
    id: "rab-19",
    boq: loadBoq("rab-19-unsrat-60-greenhill-minut"),
    hasProfit: false,
    hasPpn: false,
  },
  {
    id: "rab-20",
    boq: loadBoq("rab-20-unsrat-70-purikelapagading-minut"),
    hasProfit: true,
    hasPpn: true,
  },
  {
    id: "rab-21a",
    boq: loadBoq("rab-21a-pnp-120-konvensional-padang"),
    hasProfit: false,
    hasPpn: true,
  },
  {
    id: "rab-21b",
    boq: loadBoq("rab-21b-pnp-120-gempa-padang"),
    hasProfit: false,
    hasPpn: true,
  },
];

function formatIdNumber(n: number, decimals = 2): string {
  const fixed = Number.isInteger(n) ? String(n) : n.toFixed(decimals);
  const [intPart, decPart] = fixed.split(".");
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return decPart !== undefined ? `${grouped},${decPart}` : grouped;
}

function aliasUnitForTest(satuan: string, idx: number): string {
  const map: Record<string, string[]> = {
    "m²": ["m2", "M²", "m²"],
    "m³": ["m3", "M³", "m³"],
    m: ["m1", "m'", "ml", "m lari", "mtr"],
    buah: ["bh", "pcs", "buah"],
    ls: ["ls", "lump sum", "pkt"],
    set: ["set", "Set"],
    unit: ["unit", "Unit"],
  };
  const choices = map[satuan];
  if (!choices) return satuan;
  return choices[idx % choices.length];
}

interface BuiltTruthSummary {
  expectedItemSum: number;
  expectedSubtotal: number;
  expectedOverhead?: number;
  expectedPpn?: number;
  expectedGrandTotal: number;
  expectedSummaryCount: number;
  expectedSectionCount: number;
}

function buildGridFromBoq(spec: RealFixtureSpec): {
  grid: string[][];
  truth: BuiltTruthSummary;
} {
  const { boq } = spec;
  const grid: string[][] = [
    ["RENCANA ANGGARAN BIAYA (RAB)", "", "", "", "", ""],
    ["No", "Uraian Pekerjaan", "Satuan", "Volume", "Harga Satuan (Rp)", "Jumlah Harga (Rp)"],
  ];

  // Group items by paket preserving order
  const groups = new Map<string, BoqJsonItem[]>();
  for (const item of boq.items) {
    const arr = groups.get(item.paket) ?? [];
    arr.push(item);
    groups.set(item.paket, arr);
  }

  let expectedItemSum = 0;
  let expectedSummaryCount = 0;
  let expectedSectionCount = 0;

  for (const [paket, items] of groups.entries()) {
    grid.push([paket, `Pekerjaan Paket ${paket}`, "", "", "", ""]);
    expectedSectionCount++;

    let paketSum = 0;
    items.forEach((it, idx) => {
      const aliasedUnit = aliasUnitForTest(it.satuan, idx);
      grid.push([
        `${idx + 1}`,
        it.item,
        aliasedUnit,
        formatIdNumber(it.volume, 3),
        `Rp ${formatIdNumber(it.hargaSatuan, 0)}`,
        `Rp ${formatIdNumber(it.jumlah, 0)}`,
      ]);
      paketSum += it.jumlah;
      expectedItemSum += it.jumlah;
    });

    grid.push(["", `Subtotal Pekerjaan ${paket}`, "", "", "", `Rp ${formatIdNumber(paketSum, 0)}`]);
    expectedSummaryCount++;
  }

  grid.push(["", "SUBTOTAL 1", "", "", "", `Rp ${formatIdNumber(expectedItemSum, 0)}`]);
  expectedSummaryCount++;

  let runningTotal = expectedItemSum;
  let expectedOverhead: number | undefined;
  if (spec.hasProfit && boq.profitPersen) {
    expectedOverhead = Math.round((expectedItemSum * boq.profitPersen) / 100);
    runningTotal += expectedOverhead;
    grid.push([
      "",
      `Overhead & Profit (${boq.profitPersen}%)`,
      "",
      "",
      "",
      `Rp ${formatIdNumber(expectedOverhead, 0)}`,
    ]);
    expectedSummaryCount++;
  }

  let expectedPpn: number | undefined;
  if (spec.hasPpn && boq.ppnPersen) {
    expectedPpn = Math.round((runningTotal * boq.ppnPersen) / 100);
    runningTotal += expectedPpn;
    grid.push(["", `PPN ${boq.ppnPersen}%`, "", "", "", `Rp ${formatIdNumber(expectedPpn, 0)}`]);
    expectedSummaryCount++;
  }

  grid.push(["", "GRAND TOTAL", "", "", "", `Rp ${formatIdNumber(runningTotal, 0)}`]);
  expectedSummaryCount++;

  return {
    grid,
    truth: {
      expectedItemSum,
      expectedSubtotal: expectedItemSum,
      expectedOverhead,
      expectedPpn,
      expectedGrandTotal: runningTotal,
      expectedSummaryCount,
      expectedSectionCount,
    },
  };
}

function gridToCsv(grid: string[][], delimiter: ";" | "," | "\t" = ";", includeBom = true): string {
  const escape = (cell: string) => {
    if (cell.includes(delimiter) || cell.includes('"') || cell.includes("\n")) {
      return `"${cell.replace(/"/g, '""')}"`;
    }
    return cell;
  };
  const body = grid.map((row) => row.map(escape).join(delimiter)).join("\r\n");
  return (includeBom ? "\uFEFF" : "") + body + "\r\n";
}

function buildPdfPagesFromBoq(spec: RealFixtureSpec): {
  pages: PdfPageText[];
  truth: BuiltTruthSummary;
} {
  const { grid, truth } = buildGridFromBoq(spec);
  const lines: string[] = [];
  for (const row of grid.slice(1)) {
    const line = row.filter(Boolean).join(" ");
    if (line) lines.push(line);
  }
  const mid = Math.ceil(lines.length / 2);
  const page1Lines = lines.slice(0, mid);
  const page2Lines = lines.slice(mid);
  const pages: PdfPageText[] = [
    {
      pageNumber: 1,
      text: page1Lines.join("\n"),
      lines: page1Lines,
      hasEmbeddedText: true,
    },
    ...(page2Lines.length > 0
      ? [
          {
            pageNumber: 2,
            text: page2Lines.join("\n"),
            lines: page2Lines,
            hasEmbeddedText: true,
          },
        ]
      : []),
  ];
  return { pages, truth };
}

function scoreParsedAgainstTruth(
  doc: ParsedRabDocument,
  spec: RealFixtureSpec,
  truth: BuiltTruthSummary,
): {
  totalExpectedRows: number;
  correctRows: number;
  doubleCountedSummaries: number;
} {
  const parsedItems = doc.rows.filter((r) => r.kind === "item");
  const parsedSections = doc.rows.filter((r) => r.kind === "section_header");
  const parsedSummaries = doc.summaries;

  let correctRows = 0;

  // Verify each expected item was extracted accurately (uraian, unit, volume, hargaSatuan, jumlah)
  for (const expected of spec.boq.items) {
    const expectedUnit = normalizeUnit(expected.satuan);
    const match = parsedItems.find(
      (r) =>
        r.uraian.trim() === expected.item.trim() &&
        r.satuan === expectedUnit &&
        r.volume !== undefined &&
        Math.abs(r.volume - expected.volume) < 0.002 &&
        r.hargaSatuan !== undefined &&
        Math.abs(r.hargaSatuan - expected.hargaSatuan) < 1 &&
        r.jumlah !== undefined &&
        Math.abs(r.jumlah - expected.jumlah) < 1,
    );
    if (match) correctRows++;
  }

  // Verify section headers
  const matchedSections = Math.min(parsedSections.length, truth.expectedSectionCount);
  correctRows += matchedSections;

  // Verify summary rows are in summaries[] and NOT in items[]
  const doubleCountedSummaries = parsedItems.filter((r) =>
    /\b(?:subtotal|sub\s*total|overhead|profit|ppn|grand\s*total|rekapitulasi)\b/i.test(r.uraian),
  ).length;
  const matchedSummaries = Math.min(parsedSummaries.length, truth.expectedSummaryCount);
  correctRows += matchedSummaries;

  const totalExpectedRows =
    spec.boq.items.length + truth.expectedSectionCount + truth.expectedSummaryCount;

  return { totalExpectedRows, correctRows, doubleCountedSummaries };
}

async function extractRealPdfPages(pdfPath: string): Promise<PdfPageText[]> {
  const pdfjs = await import(pathToFileURL(PDFJS_MODULE_PATH).href);
  const data = new Uint8Array(fs.readFileSync(pdfPath));
  const doc = await pdfjs.getDocument({
    data,
    verbosity: 0,
    isEvalSupported: false,
    useSystemFonts: true,
  }).promise;

  const pages: PdfPageText[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const rawItems = (content.items ?? []) as { str?: string; transform?: number[]; width?: number; height?: number }[];
    const items = rawItems
      .filter((it) => typeof it.str === "string" && it.str.trim().length > 0)
      .map((it) => ({
        text: it.str ?? "",
        x: Array.isArray(it.transform) ? Number(it.transform[4] ?? 0) : 0,
        y: Array.isArray(it.transform) ? Number(it.transform[5] ?? 0) : 0,
        width: it.width,
        height: it.height,
      }));

    // Reconstruct text using the same grouping logic as scripts/harga/pdf-teks.mjs
    const rows: { y: number; parts: { x: number; text: string }[] }[] = [];
    for (const it of items) {
      const bucket = rows.find((r) => Math.abs(r.y - it.y) <= 2.5);
      if (bucket) bucket.parts.push({ x: it.x, text: it.text });
      else rows.push({ y: it.y, parts: [{ x: it.x, text: it.text }] });
    }
    rows.sort((a, b) => b.y - a.y);
    const lines = rows
      .map((r) =>
        r.parts
          .sort((a, b) => a.x - b.x)
          .map((pt) => pt.text.trim())
          .filter(Boolean)
          .join(" "),
      )
      .filter(Boolean);

    pages.push({
      pageNumber: p,
      text: lines.join("\n"),
      lines,
      items,
      hasEmbeddedText: lines.join("").replace(/\s+/g, "").length > 0,
    });
  }
  await doc.destroy();
  return pages;
}

describe("U1 units.ts — normalizeUnit & parseIndonesianNumber", () => {
  it("normalizes all Indonesian construction unit aliases", () => {
    expect(normalizeUnit("m2")).toBe("m²");
    expect(normalizeUnit("M²")).toBe("m²");
    expect(normalizeUnit("m3")).toBe("m³");
    expect(normalizeUnit("M³")).toBe("m³");
    expect(normalizeUnit("m1")).toBe("m");
    expect(normalizeUnit("m'")).toBe("m");
    expect(normalizeUnit("ml")).toBe("m");
    expect(normalizeUnit("m lari")).toBe("m");
    expect(normalizeUnit("mtr")).toBe("m");
    expect(normalizeUnit("bh")).toBe("buah");
    expect(normalizeUnit("pcs")).toBe("buah");
    expect(normalizeUnit("ls")).toBe("ls");
    expect(normalizeUnit("lump sum")).toBe("ls");
    expect(normalizeUnit("lumpsum")).toBe("ls");
    expect(normalizeUnit("pkt")).toBe("ls");
    expect(normalizeUnit("paket")).toBe("ls");
    expect(normalizeUnit("ttk")).toBe("titik");
    expect(normalizeUnit("btg")).toBe("batang");
    expect(normalizeUnit("lbr")).toBe("lembar");
    expect(normalizeUnit("sak")).toBe("sak");
    expect(normalizeUnit("zak")).toBe("sak");
    expect(normalizeUnit("oh")).toBe("OH");
    expect(normalizeUnit("hok")).toBe("OH");
    expect(normalizeUnit("kg")).toBe("kg");
    expect(normalizeUnit("unit")).toBe("unit");
    expect(normalizeUnit("set")).toBe("set");
    expect(normalizeUnit("liter")).toBe("liter");
    expect(normalizeUnit("ltr")).toBe("liter");
    expect(normalizeUnit("roll")).toBe("roll");
  });

  it("parses Indonesian, mixed 2-digit decimal, currency, parentheses negative, and dash numbers", () => {
    expect(parseIndonesianNumber("Rp 1.250.500,50")).toBe(1250500.5);
    expect(parseIndonesianNumber("1.250.500")).toBe(1250500);
    expect(parseIndonesianNumber("87,05")).toBe(87.05);
    expect(parseIndonesianNumber("87.05")).toBe(87.05);
    expect(parseIndonesianNumber("4,275")).toBe(4.275);
    expect(parseIndonesianNumber("91.438")).toBe(91438);
    expect(parseIndonesianNumber("0.425")).toBe(0.425);
    expect(parseIndonesianNumber("11,217,175.95")).toBe(11217175.95);
    expect(parseIndonesianNumber("(100.000)")).toBe(-100000);
    expect(parseIndonesianNumber("Rp (1.250.000,50)")).toBe(-1250000.5);
    expect(parseIndonesianNumber("-")).toBeNull();
    expect(parseIndonesianNumber("Rp -")).toBeNull();
    expect(parseIndonesianNumber("   ")).toBeNull();
    expect(parseIndonesianNumber(null)).toBeNull();
    expect(parseIndonesianNumber(undefined)).toBeNull();
    expect(parseIndonesianNumber(12345.67)).toBe(12345.67);
  });
});

describe("U1 csvParser.ts — RFC-4180 CSV/TSV parsing", () => {
  it("handles UTF-8 BOM, auto-detects ; / , / \\t, quoted commas and embedded newlines", () => {
    const csvSemicolon =
      '\uFEFFNo;Uraian Pekerjaan;Satuan;Volume;Harga Satuan;Jumlah\r\n1;"Pasangan dinding 1/2 bata;\ncamp. 1:5";m2;87,05;"Rp 128.859";"Rp 11.217.175,95"\r\n';
    const gridSemi = parseCsvGrid(csvSemicolon);
    expect(gridSemi).toHaveLength(2);
    expect(gridSemi[0][0]).toBe("No");
    expect(gridSemi[1][1]).toBe("Pasangan dinding 1/2 bata;\ncamp. 1:5");
    expect(gridSemi[1][3]).toBe("87,05");

    const csvComma =
      'No,Uraian Pekerjaan,Satuan,Volume,Harga Satuan,Jumlah\n1,"Plesteran ""camp. 1:5""",m2,"174,10","Rp 45.536","Rp 7.927.734"\n';
    const gridComma = parseCsvGrid(csvComma);
    expect(gridComma).toHaveLength(2);
    expect(gridComma[1][1]).toBe('Plesteran "camp. 1:5"');

    const tsv = "No\tUraian Pekerjaan\tSat\tVol\tHarga\tJumlah\n1\tAcian Dinding\tm2\t174,10\t19.160\t3.335.756\n";
    const gridTsv = parseCsvGrid(tsv);
    expect(gridTsv).toHaveLength(2);
    expect(gridTsv[1][2]).toBe("m2");
  });
});

describe("U1 Real RAB Corpus (112 items across rab-19, rab-20, rab-21a, rab-21b)", () => {
  it("parses all 4 real RAB fixtures from CSV with >=90% row accuracy and 0 double-counting", () => {
    let totalExpected = 0;
    let totalCorrect = 0;
    let totalDoubleCounted = 0;

    for (const spec of REAL_FIXTURES) {
      const { grid, truth } = buildGridFromBoq(spec);
      const csv = gridToCsv(grid, ";", true);
      const parsedGrid = parseCsvGrid(csv);
      const doc = extractRabFromGrid(parsedGrid, {
        fileName: `${spec.id}.csv`,
        format: "csv",
      });

      const score = scoreParsedAgainstTruth(doc, spec, truth);
      totalExpected += score.totalExpectedRows;
      totalCorrect += score.correctRows;
      totalDoubleCounted += score.doubleCountedSummaries;

      expect(doc.computedItemsSum).toBe(truth.expectedItemSum);
      expect(doc.declaredSubtotal).toBe(truth.expectedSubtotal);
      if (truth.expectedOverhead !== undefined) {
        expect(doc.declaredOverhead).toBe(truth.expectedOverhead);
      }
      if (truth.expectedPpn !== undefined) {
        expect(doc.declaredPpn).toBe(truth.expectedPpn);
      }
      expect(doc.declaredGrandTotal).toBe(truth.expectedGrandTotal);
    }

    const accuracy = totalCorrect / totalExpected;
    expect(totalDoubleCounted).toBe(0);
    expect(accuracy).toBeGreaterThanOrEqual(0.9);
    expect(accuracy).toBe(1);
  });

  it("parses all 4 real RAB fixtures from XLSX (multi-sheet with decoy sheets) with >=90% accuracy and 0 double-counting", async () => {
    const XLSX = (await import(pathToFileURL(XLSX_MODULE_PATH).href)) as {
      utils: {
        book_new: () => unknown;
        aoa_to_sheet: (data: string[][]) => unknown;
        book_append_sheet: (wb: unknown, ws: unknown, name: string) => void;
        sheet_to_json: (ws: unknown, opts: { header: number; defval: string; raw: boolean }) => unknown[][];
      };
      write: (wb: unknown, opts: { type: string; bookType: string }) => Uint8Array;
      read: (buf: Uint8Array, opts: { type: string }) => { SheetNames: string[]; Sheets: Record<string, unknown> };
    };

    const xlsxAdapter: XlsxAdapter = {
      name: "sheetjs-test-adapter",
      async readSheets(buffer) {
        const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
        const wb = XLSX.read(bytes, { type: "array" });
        return wb.SheetNames.map((name) => {
          const ws = wb.Sheets[name];
          const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "", raw: false });
          return {
            name,
            rows: aoa.map((r) => r.map((c) => (c === null || c === undefined ? "" : String(c)))),
          };
        });
      },
    };

    let totalExpected = 0;
    let totalCorrect = 0;
    let totalDoubleCounted = 0;

    for (const spec of REAL_FIXTURES) {
      const { grid, truth } = buildGridFromBoq(spec);
      const wb = XLSX.utils.book_new();
      const decoyCover = XLSX.utils.aoa_to_sheet([
        ["PROYEK PERUMAHAN", spec.id],
        ["Catatan", "Dokumen Analisa Harga Satuan"],
      ]);
      const decoyAhsp = XLSX.utils.aoa_to_sheet([
        ["Analisa AHSP", "Koefisien", "Harga"],
        ["Semen Portland", "9.68", "1500"],
      ]);
      const rabSheet = XLSX.utils.aoa_to_sheet(grid);

      XLSX.utils.book_append_sheet(wb, decoyCover, "Cover");
      XLSX.utils.book_append_sheet(wb, decoyAhsp, "AHSP");
      XLSX.utils.book_append_sheet(wb, rabSheet, "RAB Detail");

      const buffer = XLSX.write(wb, { type: "array", bookType: "xlsx" });
      const doc = await parseXlsxBuffer(buffer, xlsxAdapter, `${spec.id}.xlsx`);

      expect(doc.fileFormat).toBe("xlsx");
      expect(doc.selectedSheet).toBe("RAB Detail");
      expect(doc.sheetNames).toEqual(["Cover", "AHSP", "RAB Detail"]);

      const score = scoreParsedAgainstTruth(doc, spec, truth);
      totalExpected += score.totalExpectedRows;
      totalCorrect += score.correctRows;
      totalDoubleCounted += score.doubleCountedSummaries;

      expect(doc.computedItemsSum).toBe(truth.expectedItemSum);
      expect(doc.declaredGrandTotal).toBe(truth.expectedGrandTotal);
    }

    const accuracy = totalCorrect / totalExpected;
    expect(totalDoubleCounted).toBe(0);
    expect(accuracy).toBeGreaterThanOrEqual(0.9);
    expect(accuracy).toBe(1);
  });

  it("parses all 4 real RAB fixtures from PDF-text pages with >=90% accuracy and 0 double-counting", async () => {
    let totalExpected = 0;
    let totalCorrect = 0;
    let totalDoubleCounted = 0;

    for (const spec of REAL_FIXTURES) {
      const { pages, truth } = buildPdfPagesFromBoq(spec);
      const doc = await parsePdfPages(pages, { fileName: `${spec.id}.pdf` });

      expect(doc.fileFormat).toBe("pdf");
      const score = scoreParsedAgainstTruth(doc, spec, truth);
      totalExpected += score.totalExpectedRows;
      totalCorrect += score.correctRows;
      totalDoubleCounted += score.doubleCountedSummaries;

      expect(doc.computedItemsSum).toBe(truth.expectedItemSum);
      expect(doc.declaredSubtotal).toBe(truth.expectedSubtotal);
      expect(doc.declaredGrandTotal).toBe(truth.expectedGrandTotal);
    }

    const accuracy = totalCorrect / totalExpected;
    expect(totalDoubleCounted).toBe(0);
    expect(accuracy).toBeGreaterThanOrEqual(0.9);
    expect(accuracy).toBe(1);
  });
});

describe("U1 Real source.pdf extraction (pdfjs-dist) & OCR scan fallback", () => {
  it("parses real source.pdf files (rab-19, rab-20, rab-21) with 0 double-counting and logs metrics", async () => {
    const rab19Pages = await extractRealPdfPages(
      path.join(RAB_DIR, "rab-19-unsrat-60-greenhill-minut/source.pdf"),
    );
    const rab19Doc = await parsePdfPages(rab19Pages, {
      fileName: "rab-19-source.pdf",
    });
    const rab19Items = rab19Doc.rows.filter((r) => r.kind === "item");
    const rab19Leak = rab19Items.filter((r) =>
      /^(?:\d+\.\s*)?(?:total|subtotal|ppn|rekap|dibulatkan)\b/i.test(r.uraian),
    );
    expect(rab19Leak).toHaveLength(0);
    expect(rab19Items.length).toBeGreaterThanOrEqual(60);
    expect(rab19Doc.declaredGrandTotal).toBe(182190442.12);

    // Verify all 33 benchmark boq.json items from rab-19 exist in extracted PDF items
    const rab19Boq = REAL_FIXTURES[0].boq;
    let rab19Matched = 0;
    for (const expected of rab19Boq.items) {
      const expectedUnit = normalizeUnit(expected.satuan);
      const found = rab19Items.find(
        (it) =>
          it.satuan === expectedUnit &&
          it.volume !== undefined &&
          Math.abs(it.volume - expected.volume) < 0.02 &&
          it.jumlah !== undefined &&
          Math.abs(it.jumlah - expected.jumlah) <= 2,
      );
      if (found) rab19Matched++;
    }
    expect(rab19Matched / rab19Boq.items.length).toBeGreaterThanOrEqual(0.9);

    // rab-20: Page 8 has Tabel 6 image-only packages I-III; Pages 9-10 have IV-V + Table 7 Rekap
    const rab20Pages = await extractRealPdfPages(
      path.join(RAB_DIR, "rab-20-unsrat-70-purikelapagading-minut/source.pdf"),
    );
    const rab20Doc = await parsePdfPages(rab20Pages, {
      fileName: "rab-20-source.pdf",
    });
    const rab20Items = rab20Doc.rows.filter((r) => r.kind === "item");
    const rab20Leak = rab20Items.filter((r) =>
      /\b(?:subtotal|profit|ppn|grandtotal|dibulatkan)\b/i.test(r.uraian),
    );
    expect(rab20Leak).toHaveLength(0);
    expect(rab20Doc.declaredSubtotal).toBe(382308503.41);
    expect(rab20Doc.declaredOverhead).toBe(38230850.34);
    expect(rab20Doc.declaredPpn).toBe(42053935.37);
    expect(rab20Doc.declaredGrandTotal).toBe(462593289.12);

    const rab20Boq = REAL_FIXTURES[1].boq;
    let rab20Matched = 0;
    for (const expected of rab20Boq.items) {
      const expectedUnit = normalizeUnit(expected.satuan);
      const found = rab20Items.find(
        (it) =>
          it.satuan === expectedUnit &&
          it.volume !== undefined &&
          Math.abs(it.volume - expected.volume) < 0.02 &&
          it.jumlah !== undefined &&
          Math.abs(it.jumlah - expected.jumlah) <= 2,
      );
      if (found) rab20Matched++;
    }
    expect(rab20Matched / rab20Boq.items.length).toBeGreaterThanOrEqual(0.9);

    // rab-21: Dual-column Table 1 + Tables 2 & 3 on pages 5-8
    const rab21Pages = await extractRealPdfPages(
      path.join(RAB_DIR, "rab-21-pnp-120-padang/source.pdf"),
    );
    const rab21Doc = await parsePdfPages(rab21Pages, {
      fileName: "rab-21-source.pdf",
    });
    const rab21Items = rab21Doc.rows.filter((r) => r.kind === "item");
    const rab21Leak = rab21Items.filter((r) =>
      /\b(?:total\s+pekerjaan|biaya\s+pembangunan|ppn|dibulatkan)\b/i.test(r.uraian),
    );
    expect(rab21Leak).toHaveLength(0);
    expect(rab21Doc.declaredSubtotal).toBe(352020560);
    expect(rab21Doc.declaredPpn).toBe(35202056);
    expect(rab21Doc.declaredGrandTotal).toBe(387222616);

    const rab21aBoq = REAL_FIXTURES[2].boq;
    let rab21Matched = 0;
    const aggKeywords: [RegExp, RegExp][] = [
      [/galian tanah pondasi/i, /galian\s+tanah/i],
      [/aanstampang pondasi/i, /aanstamp/i],
      [/pasangan batu kali pondasi/i, /pasangan\s+batu\s+kali/i],
      [/urugan tanah kembali/i, /urugan\s+tanah/i],
    ];
    for (const expected of rab21aBoq.items) {
      const expectedUnit = normalizeUnit(expected.satuan);
      const direct = rab21Items.find(
        (it) =>
          it.satuan === expectedUnit &&
          it.volume !== undefined &&
          Math.abs(it.volume - expected.volume) < 0.02 &&
          it.jumlah !== undefined &&
          Math.abs(it.jumlah - expected.jumlah) <= 2,
      );
      if (direct) {
        rab21Matched++;
        continue;
      }
      const aggRule = aggKeywords.find(([itemRe]) => itemRe.test(expected.item));
      if (aggRule) {
        const subRows = rab21Items.filter(
          (it) => it.satuan === expectedUnit && aggRule[1].test(it.uraian),
        );
        const volSum = subRows.reduce((a, b) => a + (b.volume ?? 0), 0);
        const amtSum = subRows.reduce((a, b) => a + (b.jumlah ?? 0), 0);
        if (
          subRows.length > 0 &&
          Math.abs(volSum - expected.volume) < 0.02 &&
          Math.abs(amtSum - expected.jumlah) <= 2
        ) {
          rab21Matched++;
        }
      }
    }
    expect(rab21Matched / rab21aBoq.items.length).toBeGreaterThanOrEqual(0.9);

    // Print summary metrics for U1 audit log verification
    console.info(
      JSON.stringify({
        rab19: {
          pages: rab19Pages.length,
          extractedItems: rab19Items.length,
          computedItemsSum: rab19Doc.computedItemsSum,
          declaredGrandTotal: rab19Doc.declaredGrandTotal,
          boqMatched: `${rab19Matched}/${rab19Boq.items.length}`,
          summaries: rab19Doc.summaries.length,
        },
        rab20: {
          pages: rab20Pages.length,
          extractedItems: rab20Items.length,
          computedItemsSum: rab20Doc.computedItemsSum,
          declaredSubtotal: rab20Doc.declaredSubtotal,
          declaredOverhead: rab20Doc.declaredOverhead,
          declaredPpn: rab20Doc.declaredPpn,
          declaredGrandTotal: rab20Doc.declaredGrandTotal,
          boqMatched: `${rab20Matched}/${rab20Boq.items.length}`,
          summaries: rab20Doc.summaries.length,
          page8Chars: rab20Pages[7]?.text.replace(/\s+/g, "").length ?? 0,
        },
        rab21: {
          pages: rab21Pages.length,
          extractedItems: rab21Items.length,
          computedItemsSum: rab21Doc.computedItemsSum,
          declaredSubtotal: rab21Doc.declaredSubtotal,
          declaredPpn: rab21Doc.declaredPpn,
          declaredGrandTotal: rab21Doc.declaredGrandTotal,
          boqMatched: `${rab21Matched}/${rab21aBoq.items.length}`,
          summaries: rab21Doc.summaries.length,
        },
      }),
    );
  }, 30000);

  it("detects scanned PDF (<80 chars/page) and routes through OcrProvider fallback", async () => {
    const scanPages: PdfPageText[] = [
      { pageNumber: 1, text: "SCAN 01", hasEmbeddedText: false },
      { pageNumber: 2, text: "   ", hasEmbeddedText: false },
    ];

    // 1. Without ocrProvider -> marks requiresOcr + warning
    const noOcrDoc = await parsePdfPages(scanPages, { fileName: "scan-rab.pdf" });
    expect(noOcrDoc.fileFormat).toBe("pdf");
    expect(noOcrDoc.metadata?.requiresOcr).toBe("true");
    expect(noOcrDoc.warnings.some((w) => /ocr/i.test(w))).toBe(true);
    expect(noOcrDoc.rows).toHaveLength(0);

    // 2. With available ocrProvider -> invokes OCR and parses RAB items with 0 double-counting
    const rab19 = REAL_FIXTURES[0];
    const ocrLines = [
      "I. PEKERJAAN PERSIAPAN",
      `1. ${rab19.boq.items[0].item} ${formatIdNumber(rab19.boq.items[0].volume)} ${rab19.boq.items[0].satuan} ${formatIdNumber(rab19.boq.items[0].hargaSatuan, 0)} ${formatIdNumber(rab19.boq.items[0].jumlah, 0)}`,
      `Subtotal Persiapan ${formatIdNumber(rab19.boq.items[0].jumlah, 0)}`,
      `GRAND TOTAL ${formatIdNumber(rab19.boq.items[0].jumlah, 0)}`,
    ];

    const mockOcr: OcrProvider = {
      name: "mock-tesseract-ocr",
      isAvailable: () => true,
      async extractTextFromImage() {
        return { text: ocrLines.join("\n"), lines: ocrLines, confidence: 0.92 };
      },
      async extractPdfPages() {
        return [
          {
            pageNumber: 1,
            text: ocrLines.join("\n"),
            lines: ocrLines,
            hasEmbeddedText: false,
            ocrUsed: true,
            confidence: 0.92,
          },
        ];
      },
    };

    const ocrDoc = await parsePdfPages(scanPages, {
      fileName: "scan-rab.pdf",
      ocrProvider: mockOcr,
    });

    expect(ocrDoc.fileFormat).toBe("pdf_ocr");
    expect(ocrDoc.metadata?.requiresOcr).toBeUndefined();
    expect(ocrDoc.metadata?.ocrProvider).toBe("mock-tesseract-ocr");
    const items = ocrDoc.rows.filter((r) => r.kind === "item");
    expect(items).toHaveLength(1);
    expect(items[0].uraian).toBe(rab19.boq.items[0].item);
    expect(ocrDoc.computedItemsSum).toBe(rab19.boq.items[0].jumlah);
    expect(ocrDoc.declaredGrandTotal).toBe(rab19.boq.items[0].jumlah);
  });
});
