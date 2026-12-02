import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { computeRab, unitPriceFromAnalysis } from "../src/engine/rab";
import { CONFIG, DEFAULT_SETTINGS, createBuildingModel } from "../src/data/config";
import { SEED_CATALOG } from "../src/data/catalog";
import type {
  AppSettings,
  BuildingModel,
  Catalog,
  Finishing,
  Foundation,
  RabResult,
  RoofType,
  Soil,
} from "../src/data/types";

interface BenchmarkMeta {
  id: string;
  status: string;
  judul: string;
  sumber?: string;
  lokasi: string;
  provinsi: string;
  tahunHarga: number;
  luasBangunanM2: number;
  luasTanahM2?: number;
  lantai: number;
  kamarTidur: number;
  kamarMandi: number;
  finishingSetara: Finishing;
  atap: RoofType;
  soil?: Soil;
  foundation?: Foundation;
  carport: boolean;
  jenisDokumen: "rab_ahsp" | "komparasi_rab_vs_aktual";
  termasukPpn: boolean;
  profitPersen?: number;
  overheadProfitPersen?: number;
  ppnPersen?: number;
  split: "kalibrasi" | "uji";
  catatan?: string;
}

interface RekapPaketEntry {
  paketAsli: string;
  paketEngine: string;
  jumlahRab: number;
  jumlahAktual?: number;
}

interface VolumeEntry {
  uraian: string;
  satuan: string;
  volume: number;
  workItemEngine: string;
}

interface BenchmarkBoq {
  totalRabAhsp: number;
  subtotalLangsungAhsp?: number;
  totalAktualKontraktor?: number;
  subtotalLangsungAktual?: number;
  rekapPaket: RekapPaketEntry[];
  volumes?: VolumeEntry[];
}

interface PackageComparison {
  packageKey: string;
  docLabel: string;
  docAmount: number;
  engineAmount: number;
  diffRp: number;
  signedPctError: number;
  absPctError: number;
}

interface VolumeComparison {
  uraian: string;
  workItemEngine: string;
  satuanDoc: string;
  volumeDoc: number;
  satuanEngine: string | null;
  volumeEngine: number | null;
  signedPctDiff: number | null;
  absPctDiff: number | null;
}

interface CaseRunResult {
  id: string;
  split: "kalibrasi" | "uji";
  jenisDokumen: string;
  lokasi: string;
  provinsi: string;
  tahunHarga: number;
  regionMatched: boolean;
  areaInput: number;
  areaModel: number;
  floors: number;
  finishing: Finishing;
  docRabTotal: number;
  docRabDirect: number;
  docAktualTotal: number | null;
  engineSubtotal: number;
  engineOverhead: number;
  engineProfit: number;
  enginePpn: number;
  engineTotal: number;
  engineRap: number;
  engineP10: number;
  engineP90: number;
  engineLabel: string;
  enginePriceConfidence: number;
  engineConfidence: string;
  rabAbsPctError: number;
  rabSignedPctError: number;
  rabWithin10: boolean;
  rabInP10P90: boolean;
  aktualAbsPctError: number | null;
  aktualSignedPctError: number | null;
  aktualWithin10: boolean | null;
  aktualRapInP10P90: boolean | null;
  packageComparisons: PackageComparison[];
  packageMape: number;
  extraEnginePackages: { paket: string; subtotal: number }[];
  unmatchedDocPackages: { paket: string; jumlah: number }[];
  missingOrNotableItems: string[];
  volumeComparisons?: VolumeComparison[];
}

interface GroupSummary {
  n: number;
  medianAbsPctError: number;
  meanAbsPctError: number;
  pctWithin10: number;
  p10p90CoveragePct: number;
  meanPackageMape: number | null;
}

interface ConfidenceBreakdown {
  skorRubrik: number;
  s1MedianTotal: number;
  s2Within10Pct: number;
  s3PackageMape: number;
  skorBacktest: number;
  skorGabungan: number;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");
const BENCHMARK_DIR = path.join(REPO_ROOT, "data/benchmark/rab-nyata");
const KATALOG_PATH = path.join(REPO_ROOT, "data/katalog/se-47-2026/katalog.json");
function parseOutDirArg(argv: string[]): string {
  const idx = argv.indexOf("--out-dir");
  if (idx !== -1 && argv[idx + 1]) {
    return path.resolve(process.cwd(), argv[idx + 1]);
  }
  return path.join(REPO_ROOT, "docs/audit/backtest/2026-12-01");
}
const OUT_DIR = parseOutDirArg(process.argv.slice(2));

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function median(nums: number[]): number {
  if (nums.length === 0) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function mean(nums: number[]): number {
  if (nums.length === 0) return 0;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function computeConfidenceScore(medianErr: number, within10: number, pkgMape: number): ConfidenceBreakdown {
  const skorRubrik = 38.8;
  const s1MedianTotal = clamp(((30 - medianErr) / 25) * 100, 0, 100);
  const s2Within10Pct = clamp(within10, 0, 100);
  const s3PackageMape = clamp(((40 - pkgMape) / 32) * 100, 0, 100);
  const skorBacktest = (s1MedianTotal + s2Within10Pct + s3PackageMape) / 3;
  const skorGabungan = 0.4 * skorRubrik + 0.6 * skorBacktest;
  return {
    skorRubrik,
    s1MedianTotal: round2(s1MedianTotal),
    s2Within10Pct: round2(s2Within10Pct),
    s3PackageMape: round2(s3PackageMape),
    skorBacktest: round2(skorBacktest),
    skorGabungan: round2(skorGabungan),
  };
}

function buildModelFromMeta(meta: BenchmarkMeta): BuildingModel {
  return createBuildingModel({
    id: meta.id,
    name: meta.judul,
    area: meta.luasBangunanM2,
    landArea: meta.luasTanahM2 ?? Math.round(meta.luasBangunanM2 * 1.8),
    floors: meta.lantai,
    bedrooms: meta.kamarTidur,
    bathrooms: meta.kamarMandi,
    finishing: meta.finishingSetara,
    roof: { type: meta.atap, pitch: 30, overhang: 0.6 },
    soil: meta.soil ?? "sedang",
    foundation: meta.foundation ?? (meta.soil === "buruk" ? "footplat" : "batu_kali"),
    location: meta.lokasi,
    carport: meta.carport,
  });
}

function settingsForMode(meta: BenchmarkMeta, mode: "default_app" | "normalized_scope"): { settings: AppSettings; ppnEnabled: boolean } {
  if (mode === "default_app") {
    return { settings: { ...DEFAULT_SETTINGS }, ppnEnabled: true };
  }
  const oh = meta.overheadProfitPersen ? meta.overheadProfitPersen / 2 : 0;
  const pr = meta.overheadProfitPersen ? meta.overheadProfitPersen / 2 : (meta.profitPersen ?? 0);
  return {
    settings: {
      ...DEFAULT_SETTINGS,
      overheadPercent: oh,
      profitPercent: pr,
      ppnPercent: meta.ppnPersen ?? 11,
      overheadMode: "rekap",
    },
    ppnEnabled: Boolean(meta.termasukPpn),
  };
}

function comparePackages(boq: BenchmarkBoq, result: RabResult): {
  comparisons: PackageComparison[];
  extraEnginePackages: { paket: string; subtotal: number }[];
  unmatchedDocPackages: { paket: string; jumlah: number }[];
} {
  const docByKey = new Map<string, number>();
  for (const r of boq.rekapPaket) {
    docByKey.set(r.paketEngine, (docByKey.get(r.paketEngine) ?? 0) + r.jumlahRab);
  }

  const engByKey = new Map<string, number>();
  for (const item of result.items) {
    engByKey.set(item.packageKey, (engByKey.get(item.packageKey) ?? 0) + (item.directAmount ?? item.amount));
  }

  const consumedDoc = new Set<string>();
  const consumedEng = new Set<string>();
  const comparisons: PackageComparison[] = [];

  const pushComp = (key: string, docLabel: string, docAmt: number, engAmt: number) => {
    const diff = engAmt - docAmt;
    const signed = docAmt > 0 ? (diff / docAmt) * 100 : 0;
    comparisons.push({
      packageKey: key,
      docLabel,
      docAmount: Math.round(docAmt),
      engineAmount: Math.round(engAmt),
      diffRp: Math.round(diff),
      signedPctError: round2(signed),
      absPctError: round2(Math.abs(signed)),
    });
  };

  // Merge groups present in source documents
  if (docByKey.has("arsitektur_gabungan")) {
    consumedDoc.add("arsitektur_gabungan");
    const engKeys = ["dinding", "lantai", "kusen", "plafon", "cat"];
    engKeys.forEach((k) => consumedEng.add(k));
    pushComp(
      "arsitektur_gabungan",
      "Arsitektur (dinding+lantai+kusen+plafon+cat)",
      docByKey.get("arsitektur_gabungan") ?? 0,
      engKeys.reduce((s, k) => s + (engByKey.get(k) ?? 0), 0),
    );
  }

  if (docByKey.has("mep_gabungan")) {
    consumedDoc.add("mep_gabungan");
    const engKeys = ["sanitair", "listrik_air"];
    engKeys.forEach((k) => consumedEng.add(k));
    pushComp(
      "mep_gabungan",
      "MEP (sanitair+listrik_air)",
      docByKey.get("mep_gabungan") ?? 0,
      engKeys.reduce((s, k) => s + (engByKey.get(k) ?? 0), 0),
    );
  }

  if (docByKey.has("lantai_plafon_gabungan")) {
    consumedDoc.add("lantai_plafon_gabungan");
    const engKeys = ["lantai", "plafon"];
    engKeys.forEach((k) => consumedEng.add(k));
    pushComp(
      "lantai_plafon_gabungan",
      "Lantai + Plafon",
      docByKey.get("lantai_plafon_gabungan") ?? 0,
      engKeys.reduce((s, k) => s + (engByKey.get(k) ?? 0), 0),
    );
  }

  if (docByKey.has("atap_plafon_gabungan")) {
    consumedDoc.add("atap");
    consumedDoc.add("atap_plafon_gabungan");
    const engKeys = ["atap", "plafon"];
    engKeys.forEach((k) => consumedEng.add(k));
    pushComp(
      "atap_plafon_gabungan",
      "Rangka/Penutup Atap + Plafon",
      (docByKey.get("atap") ?? 0) + (docByKey.get("atap_plafon_gabungan") ?? 0),
      engKeys.reduce((s, k) => s + (engByKey.get(k) ?? 0), 0),
    );
  }

  if (docByKey.has("dinding_lantai_gabungan")) {
    consumedDoc.add("dinding_lantai_gabungan");
    const engKeys = ["dinding", "lantai", "plafon"];
    engKeys.forEach((k) => consumedEng.add(k));
    pushComp(
      "dinding_lantai_gabungan",
      "Pasangan (dinding+lantai+plafon)",
      docByKey.get("dinding_lantai_gabungan") ?? 0,
      engKeys.reduce((s, k) => s + (engByKey.get(k) ?? 0), 0),
    );
  }

  if (docByKey.has("struktur_dan_dinding")) {
    consumedDoc.add("struktur_dan_dinding");
    consumedDoc.add("dinding");
    const engKeys = ["struktur", "dinding"];
    engKeys.forEach((k) => consumedEng.add(k));
    pushComp(
      "struktur_dan_dinding",
      "Batu/Beton + Plesteran (struktur+dinding)",
      (docByKey.get("struktur_dan_dinding") ?? 0) + (docByKey.get("dinding") ?? 0),
      engKeys.reduce((s, k) => s + (engByKey.get(k) ?? 0), 0),
    );
  }

  const standardKeys = [
    "persiapan",
    "tanah_pondasi",
    "struktur",
    "dinding",
    "lantai",
    "kusen",
    "atap",
    "plafon",
    "cat",
    "sanitair",
    "listrik_air",
  ];

  for (const key of standardKeys) {
    if (consumedDoc.has(key) || consumedEng.has(key)) continue;
    const docVal = docByKey.get(key);
    if (docVal !== undefined) {
      consumedDoc.add(key);
      consumedEng.add(key);
      pushComp(key, key, docVal, engByKey.get(key) ?? 0);
    }
  }

  const extraEnginePackages: { paket: string; subtotal: number }[] = [];
  for (const [k, v] of engByKey.entries()) {
    if (!consumedEng.has(k) && v > 0) {
      extraEnginePackages.push({ paket: k, subtotal: Math.round(v) });
    }
  }

  const unmatchedDocPackages: { paket: string; jumlah: number }[] = [];
  for (const [k, v] of docByKey.entries()) {
    if (!consumedDoc.has(k) && v > 0) {
      unmatchedDocPackages.push({ paket: k, jumlah: Math.round(v) });
    }
  }

  return { comparisons, extraEnginePackages, unmatchedDocPackages };
}

function compareVolumes(boq: BenchmarkBoq, result: RabResult): VolumeComparison[] | undefined {
  if (!boq.volumes || boq.volumes.length === 0) return undefined;
  const byId = new Map(result.items.map((it) => [it.workItemId, it]));

  return boq.volumes.map((v) => {
    if (v.workItemEngine === "listrik.total") {
      const lampu = byId.get("listrik.lampu");
      const sk = byId.get("listrik.stop_kontak");
      const titik = byId.get("listrik.titik");
      const vol = titik ? titik.volume : lampu || sk ? (lampu?.volume ?? 0) + (sk?.volume ?? 0) : null;
      const diff = vol !== null && v.volume > 0 ? ((vol - v.volume) / v.volume) * 100 : null;
      return {
        uraian: v.uraian,
        workItemEngine: v.workItemEngine,
        satuanDoc: v.satuan,
        volumeDoc: v.volume,
        satuanEngine: vol !== null ? "titik" : null,
        volumeEngine: vol !== null ? round2(vol) : null,
        signedPctDiff: diff !== null ? round2(diff) : null,
        absPctDiff: diff !== null ? round2(Math.abs(diff)) : null,
      };
    }
    const item = byId.get(v.workItemEngine);
    const vol = item ? item.volume : null;
    const diff = vol !== null && v.volume > 0 ? ((vol - v.volume) / v.volume) * 100 : null;
    return {
      uraian: v.uraian,
      workItemEngine: v.workItemEngine,
      satuanDoc: v.satuan,
      volumeDoc: v.volume,
      satuanEngine: item ? item.satuan : null,
      volumeEngine: vol !== null ? round2(vol) : null,
      signedPctDiff: diff !== null ? round2(diff) : null,
      absPctDiff: diff !== null ? round2(Math.abs(diff)) : null,
    };
  });
}

function summarizeRabGroup(cases: CaseRunResult[]): GroupSummary {
  const errs = cases.map((c) => c.rabAbsPctError);
  const pkgMapes = cases.map((c) => c.packageMape).filter((x) => Number.isFinite(x));
  return {
    n: cases.length,
    medianAbsPctError: round2(median(errs)),
    meanAbsPctError: round2(mean(errs)),
    pctWithin10: round2((cases.filter((c) => c.rabWithin10).length / Math.max(1, cases.length)) * 100),
    p10p90CoveragePct: round2((cases.filter((c) => c.rabInP10P90).length / Math.max(1, cases.length)) * 100),
    meanPackageMape: round2(mean(pkgMapes)),
  };
}

function summarizeAktualGroup(cases: CaseRunResult[]): GroupSummary {
  const aktCases = cases.filter((c) => c.aktualAbsPctError !== null);
  const errs = aktCases.map((c) => c.aktualAbsPctError as number);
  return {
    n: aktCases.length,
    medianAbsPctError: round2(median(errs)),
    meanAbsPctError: round2(mean(errs)),
    pctWithin10: round2((aktCases.filter((c) => c.aktualWithin10).length / Math.max(1, aktCases.length)) * 100),
    p10p90CoveragePct: round2((aktCases.filter((c) => c.aktualRapInP10P90).length / Math.max(1, aktCases.length)) * 100),
    meanPackageMape: null,
  };
}

function auditCatalogWorkItems(catalog: Catalog) {
  const analysisMap = new Map(catalog.analisis.map((a) => [a.id, a]));
  const komMap = new Map(catalog.komponen.map((k) => [k.kode, k]));
  const items = catalog.workItems.map((w) => {
    const baseId = w.analisisId.replace(".{finishing}", ".menengah");
    const a = analysisMap.get(baseId) ?? analysisMap.get(w.analisisId);
    const hasBahan = a ? a.komponen.some((row) => komMap.get(row.komponenId)?.jenis === "bahan") : false;
    const unresolvedKomponen = a ? a.komponen.filter((r) => !komMap.has(r.komponenId)).map((r) => r.komponenId) : [];
    const up = a ? unitPriceFromAnalysis(a, komMap, { location: "Yogyakarta" }) : null;
    const price = up ? up.unitPrice : 0;
    return {
      workItemId: w.id,
      paket: w.paket,
      analisisId: w.analisisId,
      foundAnalysis: Boolean(a),
      hasBahan,
      unresolvedKomponen,
      unitPriceYogya: Math.round(price),
    };
  });
  return {
    totalWorkItems: items.length,
    zeroPriceCount: items.filter((i) => i.unitPriceYogya === 0).length,
    noBahanCount: items.filter((i) => !i.hasBahan).length,
    items,
  };
}

function main() {
  const katalogSe47 = JSON.parse(fs.readFileSync(KATALOG_PATH, "utf-8")) as Catalog;
  const caseDirs = fs
    .readdirSync(BENCHMARK_DIR)
    .filter((d) => d.startsWith("rab-"))
    .sort()
    .map((d) => path.join(BENCHMARK_DIR, d))
    .filter((d) => fs.existsSync(path.join(d, "meta.json")) && fs.existsSync(path.join(d, "boq.json")));

  const loadedCases = caseDirs
    .map((dir) => ({
      meta: JSON.parse(fs.readFileSync(path.join(dir, "meta.json"), "utf-8")) as BenchmarkMeta,
      boq: JSON.parse(fs.readFileSync(path.join(dir, "boq.json"), "utf-8")) as BenchmarkBoq,
    }))
    .filter((c) => c.meta.status === "aktif");

  const runs: Record<
    string,
    {
      catalogName: string;
      mode: string;
      cases: CaseRunResult[];
      summary: {
        rab_ahsp_all: GroupSummary;
        rab_ahsp_kalibrasi: GroupSummary;
        rab_ahsp_uji: GroupSummary;
        rap_aktual: GroupSummary;
      };
      packageBreakdownSummary: { packageKey: string; count: number; meanAbsPctError: number; meanSignedPctError: number }[];
      confidenceScore: ConfidenceBreakdown;
    }
  > = {};

  const configs: { key: string; catalogName: "se-47-2026" | "seed_contoh"; catalog: Catalog; mode: "default_app" | "normalized_scope" }[] = [
    { key: "se47_default", catalogName: "se-47-2026", catalog: katalogSe47, mode: "default_app" },
    { key: "se47_normalized", catalogName: "se-47-2026", catalog: katalogSe47, mode: "normalized_scope" },
    { key: "seed_default", catalogName: "seed_contoh", catalog: SEED_CATALOG, mode: "default_app" },
    { key: "seed_normalized", catalogName: "seed_contoh", catalog: SEED_CATALOG, mode: "normalized_scope" },
  ];

  for (const cfg of configs) {
    const caseResults: CaseRunResult[] = loadedCases.map(({ meta, boq }) => {
      const model = buildModelFromMeta(meta);
      const { settings, ppnEnabled } = settingsForMode(meta, cfg.mode);
      const res = computeRab({ model, settings, catalog: cfg.catalog, ppnEnabled });

      const docRabTotal = boq.totalRabAhsp;
      const docRabDirect = boq.subtotalLangsungAhsp ?? boq.totalRabAhsp;
      const docAktualTotal = boq.totalAktualKontraktor ?? null;

      const rabSigned = ((res.total - docRabTotal) / docRabTotal) * 100;
      const rabAbs = Math.abs(rabSigned);

      // For rap_aktual: compare engine's RAP output (`res.rap.rap`, biaya pelaksanaan lapangan) against actual contractor cost
      const aktSigned = docAktualTotal ? ((res.rap.rap - docAktualTotal) / docAktualTotal) * 100 : null;
      const aktAbs = aktSigned !== null ? Math.abs(aktSigned) : null;

      const { comparisons, extraEnginePackages, unmatchedDocPackages } = comparePackages(boq, res);
      const pkgMape = mean(comparisons.map((c) => c.absPctError));

      const missingOrNotableItems: string[] = [];
      if (!(meta.lokasi in CONFIG.regionIndex)) {
        missingOrNotableItems.push(`Kota "${meta.lokasi}" tidak ada di CONFIG.regionIndex -> fallback ke indeks 1.00 (Lainnya)`);
      }
      if (model.area !== meta.luasBangunanM2) {
        missingOrNotableItems.push(`Luas bangunan ${meta.luasBangunanM2} m² dibulatkan footprintFor() menjadi ${model.area} m²`);
      }
      for (const ex of extraEnginePackages) {
        missingOrNotableItems.push(`Engine menambahkan paket "${ex.paket}" (Rp ${ex.subtotal.toLocaleString("id-ID")}) yg tidak ada di dokumen sumber`);
      }
      for (const un of unmatchedDocPackages) {
        missingOrNotableItems.push(`Dokumen memiliki paket "${un.paket}" (Rp ${un.jumlah.toLocaleString("id-ID")}) yg tidak dipetakan engine`);
      }
      if (meta.id === "rab-08-poliban-45-banjarmasin") {
        missingOrNotableItems.push("Engine tidak memiliki item pancang galam rawa (224 btg, Rp 8.387.814) & pondasi footplat spesifik di katalog SE 47");
      }
      if (meta.id.startsWith("rab-09a")) {
        missingOrNotableItems.push("Dokumen memakai pasangan bata merah (katalog engine memakai bata ringan); makalah tidak menghitung MEP");
      }

      return {
        id: meta.id,
        split: meta.split,
        jenisDokumen: meta.jenisDokumen,
        lokasi: meta.lokasi,
        provinsi: meta.provinsi,
        tahunHarga: meta.tahunHarga,
        regionMatched: meta.lokasi in CONFIG.regionIndex,
        areaInput: meta.luasBangunanM2,
        areaModel: model.area,
        floors: meta.lantai,
        finishing: meta.finishingSetara,
        docRabTotal,
        docRabDirect,
        docAktualTotal,
        engineSubtotal: res.subtotal,
        engineOverhead: res.overhead,
        engineProfit: res.profit,
        enginePpn: res.ppn,
        engineTotal: res.total,
        engineRap: res.rap.rap,
        engineP10: res.p10,
        engineP90: res.p90,
        engineLabel: res.label,
        enginePriceConfidence: res.priceConfidence,
        engineConfidence: res.confidence,
        rabAbsPctError: round2(rabAbs),
        rabSignedPctError: round2(rabSigned),
        rabWithin10: rabAbs <= 10,
        rabInP10P90: docRabTotal >= res.p10 && docRabTotal <= res.p90,
        aktualAbsPctError: aktAbs !== null ? round2(aktAbs) : null,
        aktualSignedPctError: aktSigned !== null ? round2(aktSigned) : null,
        aktualWithin10: aktAbs !== null ? aktAbs <= 10 : null,
        aktualRapInP10P90: docAktualTotal !== null ? docAktualTotal >= res.p10 && docAktualTotal <= res.p90 : null,
        packageComparisons: comparisons,
        packageMape: round2(pkgMape),
        extraEnginePackages,
        unmatchedDocPackages,
        missingOrNotableItems,
        volumeComparisons: cfg.mode === "default_app" ? compareVolumes(boq, res) : undefined,
      };
    });

    const pkgAgg = new Map<string, { abs: number[]; signed: number[] }>();
    for (const c of caseResults) {
      for (const p of c.packageComparisons) {
        const entry = pkgAgg.get(p.packageKey) ?? { abs: [], signed: [] };
        entry.abs.push(p.absPctError);
        entry.signed.push(p.signedPctError);
        pkgAgg.set(p.packageKey, entry);
      }
    }
    const packageBreakdownSummary = [...pkgAgg.entries()]
      .map(([packageKey, vals]) => ({
        packageKey,
        count: vals.abs.length,
        meanAbsPctError: round2(mean(vals.abs)),
        meanSignedPctError: round2(mean(vals.signed)),
      }))
      .sort((a, b) => b.meanAbsPctError - a.meanAbsPctError);

    const rabAll = summarizeRabGroup(caseResults);
    const rabKal = summarizeRabGroup(caseResults.filter((c) => c.split === "kalibrasi"));
    const rabUji = summarizeRabGroup(caseResults.filter((c) => c.split === "uji"));
    const rapAkt = summarizeAktualGroup(caseResults);
    const confidenceScore = computeConfidenceScore(
      rabAll.medianAbsPctError,
      rabAll.pctWithin10,
      rabAll.meanPackageMape ?? 100,
    );

    runs[cfg.key] = {
      catalogName: cfg.catalogName,
      mode: cfg.mode,
      cases: caseResults,
      summary: {
        rab_ahsp_all: rabAll,
        rab_ahsp_kalibrasi: rabKal,
        rab_ahsp_uji: rabUji,
        rap_aktual: rapAkt,
      },
      packageBreakdownSummary,
      confidenceScore,
    };
  }

  const catalogAudit = {
    se47: auditCatalogWorkItems(katalogSe47),
    seed: auditCatalogWorkItems(SEED_CATALOG),
  };

  const payload = {
    generatedAt: new Date().toISOString(),
    benchmarkCasesCount: loadedCases.length,
    catalogAudit,
    runs,
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const outPath = path.join(OUT_DIR, "results.json");
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), "utf-8");

  console.log("=== AUDIT KATALOG WORK ITEMS ===");
  console.log(
    `SE 47-2026: ${catalogAudit.se47.totalWorkItems} workItems | zeroPrice=${catalogAudit.se47.zeroPriceCount} | noBahan=${catalogAudit.se47.noBahanCount}`,
  );
  console.log(
    `SEED_CATALOG: ${catalogAudit.seed.totalWorkItems} workItems | zeroPrice=${catalogAudit.seed.zeroPriceCount} | noBahan=${catalogAudit.seed.noBahanCount}`,
  );
  console.log("");

  for (const [key, r] of Object.entries(runs)) {
    console.log(`=== RUN: ${key} (${r.catalogName} | ${r.mode}) ===`);
    console.log("RAB AHSP (n=10):", r.summary.rab_ahsp_all);
    console.log("  - Kalibrasi (n=5):", r.summary.rab_ahsp_kalibrasi);
    console.log("  - Uji (n=5):", r.summary.rab_ahsp_uji);
    console.log("RAP Aktual (n=6):", r.summary.rap_aktual);
    console.log("Skor Kepercayaan v2:", r.confidenceScore);
    console.log("");
  }
  console.log("Saved JSON ->", outPath);
}

main();

