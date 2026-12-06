#!/usr/bin/env node
/**
 * Backtest 3 uji (Volume, Harga Satuan, Total & Paket) terhadap korpus RAB nyata
 * dengan konfigurasi harga Fase B:
 *   (a) terbit_saat_ini: tidak ada referensi harga diterbitkan (komponen = asumsi)
 *   (b) simulasi_terbit_2026_Q4: terbitkan referensi non-outlier dari data/harga/2026-Q4/referensi-draft.json
 *
 * Output ke `docs/audit/backtest/2026-12-02-faseBC/`:
 *   - results.json
 *   - REPORT.md
 *   - item-hilang.json
 *
 * Catatan: tidak menyentuh `backtest-baseline.ts` maupun engine produksi.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { computeRab } from "../src/engine/rab";
import { findRegionIkk } from "../src/engine/priceResolver";
import { DEFAULT_SETTINGS, createBuildingModel } from "../src/data/config";
import { SEED_CATALOG } from "../src/data/catalog";
import {
  DEFAULT_MATERIAL_INDICES,
  DEFAULT_PUBLISHED_REFERENCES,
  DEFAULT_REGION_IKK,
} from "../src/data/priceDefaults";
import type {
  AppSettings,
  BuildingModel,
  Catalog,
  Finishing,
  Foundation,
  MaterialPriceIndexPoint,
  PriceReference,
  Project,
  RabResult,
  RegionIndexEntry,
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
  jenisDokumen: "rab_ahsp" | "komparasi_rab_vs_aktual" | "rab_kontraktor";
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

interface BoqItemEntry {
  paket?: string;
  item: string;
  satuan: string;
  volume: number;
  hargaSatuan: number;
  jumlah: number;
  workItemId?: string;
}

interface BenchmarkBoq {
  totalRabAhsp: number;
  subtotalLangsungAhsp?: number;
  totalAktualKontraktor?: number;
  rekapPaket: RekapPaketEntry[];
  items?: BoqItemEntry[];
  volumes?: VolumeEntry[];
}

interface HargaDasarFile {
  lokasi: string;
  tahunHarga: number;
  komponen: { kode: string; uraianSumber: string; satuan: string; harga: number }[];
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
  workItemEngine: string;
  uraian: string;
  kelompok: "non_struktur" | "struktur_tanah";
  satuanDoc: string;
  volumeDoc: number;
  satuanEngine: string | null;
  volumeEngine: number | null;
  signedPctDiff: number | null;
  absPctDiff: number | null;
}

interface UnitPriceComparison {
  workItemId: string;
  uraianDoc: string;
  satuanDoc: string;
  unitPriceDocWeighted: number;
  unitPriceEngineDefault: number | null;
  unitPriceEngineWithOverrides: number | null;
  absPctDiffDefault: number | null;
  absPctDiffWithOverrides: number | null;
}

interface CaseRunResult {
  id: string;
  split: "kalibrasi" | "uji";
  jenisDokumen: BenchmarkMeta["jenisDokumen"];
  lokasi: string;
  provinsi: string;
  tahunHarga: number;
  luasBangunanM2: number;
  lantai: number;
  finishing: Finishing;
  docRabTotal: number;
  docAktualTotal: number | null;
  engineSubtotal: number;
  engineTotal: number;
  engineRap: number;
  p10: number;
  p90: number;
  p10p90WidthPct: number;
  inP10P90: boolean;
  engineIndikator: { koefisien: number; hargaDasar: number; volume: number };
  rabAbsPctError: number;
  rabSignedPctError: number;
  rabWithin10: boolean;
  ihpbAdjustedDocTotal: number | null;
  ihpbFactorToNow: number | null;
  ihpbAdjustedAbsPctError: number | null;
  ihpbAdjustedSignedPctError: number | null;
  aktualAbsPctError: number | null;
  packageComparisons: PackageComparison[];
  packageMape: number;
  unmatchedDocPackages: { paket: string; jumlah: number }[];
  extraEnginePackages: { paket: string; subtotal: number }[];
}

interface GroupSummary {
  n: number;
  medianAbsPctError: number;
  meanAbsPctError: number;
  pctWithin10: number;
  meanPackageMape: number | null;
  medianP10P90WidthPct: number;
  pctInP10P90: number;
  ihpbEligibleN?: number;
  ihpbAdjustedMedianAbsPctError?: number | null;
  ihpbAdjustedPctWithin10?: number | null;
}

interface RubricBreakdown {
  catalogSe47: number;
  bpsIkk2025: number;
  bpsIhpb: number;
  publishedRefs: number;
  qsTakeoffAndCorpus: number;
  auditCommercial: number;
  total: number;
}

interface ConfidenceBreakdown {
  skorRubrik: number;
  rubricBreakdown?: RubricBreakdown;
  s1MedianTotal: number;
  s2Within10Pct: number;
  s3PackageMape: number;
  skorBacktest: number;
  skorGabungan: number;
}

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "../..");
const BENCHMARK_DIR = path.join(REPO_ROOT, "data/benchmark/rab-nyata");
const KATALOG_PATH = path.join(REPO_ROOT, "data/katalog/se-47-2026/katalog.json");
const DRAFT_REFS_PATH = path.join(REPO_ROOT, "data/harga/2026-Q4/referensi-draft.json");
function resolveOutDir(): string {
  const idx = process.argv.indexOf("--out");
  if (idx !== -1 && process.argv[idx + 1]) {
    const raw = process.argv[idx + 1];
    return path.isAbsolute(raw) ? raw : path.join(REPO_ROOT, raw);
  }
  return path.join(REPO_ROOT, "docs/audit/backtest/2026-12-02-faseBC");
}
const OUT_DIR = resolveOutDir();

const MERGE_GROUPS: Record<string, { label: string; engKeys: string[] }> = {
  arsitektur_gabungan: {
    label: "Arsitektur (dinding+lantai+kusen+plafon+cat)",
    engKeys: ["dinding", "lantai", "kusen", "plafon", "cat"],
  },
  arsitektur_dengan_atap: {
    label: "Arsitektur + Atap",
    engKeys: ["dinding", "lantai", "kusen", "plafon", "cat", "atap"],
  },
  arsitektur_tanpa_cat: {
    label: "Arsitektur tanpa Cat (dinding+lantai+kusen+plafon+atap)",
    engKeys: ["dinding", "lantai", "kusen", "plafon", "atap"],
  },
  tanah_struktur_gabungan: {
    label: "Tanah/Pondasi + Struktur",
    engKeys: ["tanah_pondasi", "struktur"],
  },
  mep_gabungan: {
    label: "MEP (sanitair+listrik_air)",
    engKeys: ["sanitair", "listrik_air"],
  },
  lantai_plafon_gabungan: {
    label: "Lantai + Plafon",
    engKeys: ["lantai", "plafon"],
  },
  atap_plafon_gabungan: {
    label: "Atap + Plafon",
    engKeys: ["atap", "plafon"],
  },
  dinding_lantai_gabungan: {
    label: "Pasangan (dinding+lantai+plafon)",
    engKeys: ["dinding", "lantai", "plafon"],
  },
  struktur_dan_dinding: {
    label: "Batu/Beton + Plesteran",
    engKeys: ["struktur", "dinding"],
  },
};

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

function computeRubricScore(params: {
  catalog: Catalog;
  regionIkk: RegionIndexEntry[];
  materialIndices: MaterialPriceIndexPoint[];
  publishedRefs: PriceReference[];
  corpusLocations: string[];
  hasOver90Cases: boolean;
  uji1NonStrukturMedianDiff?: number;
}): RubricBreakdown {
  const workCount = params.catalog.workItems.length;
  const analisisCount = params.catalog.analisis.length;
  const catalogSe47 = clamp(Math.round((Math.min(1, workCount / 65) * 0.5 + Math.min(1, analisisCount / 130) * 0.5) * 100), 0, 100);

  const ikkMatched = params.corpusLocations.filter((loc) => Boolean(findRegionIkk(params.regionIkk, loc))).length;
  const ikkCoverage = params.corpusLocations.length > 0 ? ikkMatched / params.corpusLocations.length : 0;
  const bpsIkk2025 = params.regionIkk.length >= 500
    ? round2(clamp(80 + 20 * ikkCoverage, 0, 100))
    : round2(clamp((params.regionIkk.length / 500) * 80, 0, 80));

  const bpsIhpb = params.materialIndices.length >= 12 ? 96 : round2((params.materialIndices.length / 12) * 90);

  const sshCities = new Set(params.publishedRefs.filter((r) => !/^nasional$/i.test(r.lokasi)).map((r) => r.lokasi.toLowerCase()));
  const natRefs = params.publishedRefs.filter((r) => /^nasional$/i.test(r.lokasi)).length;
  // Nilai referensi terbit: cakupan komponen nasional IKK (maks 70 poin) + cakupan kota SSH Pemda (maks 30 poin)
  const publishedRefs = round2(
    clamp(Math.min(1, natRefs / 60) * 70 + Math.min(1, sshCities.size / 12) * 30, 0, 100),
  );

  const volScore =
    params.uji1NonStrukturMedianDiff === undefined
      ? 75
      : clamp(((25 - params.uji1NonStrukturMedianDiff) / 20) * 85, 40, 85);
  const qsTakeoffAndCorpus = round2(clamp(volScore + (params.hasOver90Cases ? 15 : 0), 0, 100));

  const auditCommercial = 94;
  const total = round2(
    0.2 * catalogSe47 +
      0.2 * bpsIkk2025 +
      0.15 * bpsIhpb +
      0.15 * publishedRefs +
      0.15 * qsTakeoffAndCorpus +
      0.15 * auditCommercial,
  );
  return { catalogSe47, bpsIkk2025, bpsIhpb, publishedRefs, qsTakeoffAndCorpus, auditCommercial, total };
}

function computeConfidenceScore(
  medianErr: number,
  within10: number,
  pkgMape: number,
  rubricBreakdown?: RubricBreakdown,
): ConfidenceBreakdown {
  const skorRubrik = rubricBreakdown?.total ?? 38.8;
  const s1MedianTotal = clamp(((30 - medianErr) / 25) * 100, 0, 100);
  const s2Within10Pct = clamp(within10, 0, 100);
  const s3PackageMape = clamp(((40 - pkgMape) / 32) * 100, 0, 100);
  const skorBacktest = (s1MedianTotal + s2Within10Pct + s3PackageMape) / 3;
  const skorGabungan = 0.4 * skorRubrik + 0.6 * skorBacktest;
  return {
    skorRubrik,
    rubricBreakdown,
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

function settingsForNormalizedScope(meta: BenchmarkMeta): {
  settings: AppSettings;
  ppnEnabled: boolean;
  rapConfig: { indirectPercent: number; contingencyPercent: number };
} {
  const op = meta.overheadProfitPersen ?? 0;
  const pr = op > 0 ? op / 2 : (meta.profitPersen ?? 0);
  const oh = op > 0 ? op / 2 : 0;
  const commercialProfile =
    meta.jenisDokumen === "rab_ahsp"
      ? "hps_pemerintah"
      : meta.jenisDokumen === "rab_kontraktor"
        ? "borongan_tukang"
        : "kontraktor_swasta";
  const rapConfig = { indirectPercent: 0, contingencyPercent: 0 };
  return {
    settings: {
      ...DEFAULT_SETTINGS,
      overheadPercent: oh,
      profitPercent: pr,
      ppnPercent: meta.ppnPersen ?? 11,
      overheadMode: "rekap",
      markupBasis: "direct",
      commercialProfile,
      rapConfig,
    },
    ppnEnabled: Boolean(meta.termasukPpn),
    rapConfig,
  };
}

function comparePackages(boq: BenchmarkBoq, result: RabResult): {
  comparisons: PackageComparison[];
  unmatchedDocPackages: { paket: string; jumlah: number }[];
  extraEnginePackages: { paket: string; subtotal: number }[];
} {
  const docByKey = new Map<string, number>();
  for (const r of boq.rekapPaket) {
    docByKey.set(r.paketEngine, (docByKey.get(r.paketEngine) ?? 0) + r.jumlahRab);
  }
  const engByKey = new Map<string, number>();
  for (const it of result.items) {
    engByKey.set(it.packageKey, (engByKey.get(it.packageKey) ?? 0) + (it.directAmount ?? it.amount));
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

  for (const [key, cfg] of Object.entries(MERGE_GROUPS)) {
    if (!docByKey.has(key)) continue;
    // Khusus struktur_dan_dinding pada rab-06
    let docAmt = docByKey.get(key) ?? 0;
    if (key === "struktur_dan_dinding" && docByKey.has("dinding")) {
      docAmt += docByKey.get("dinding") ?? 0;
      consumedDoc.add("dinding");
    }
    if (key === "atap_plafon_gabungan" && docByKey.has("atap")) {
      docAmt += docByKey.get("atap") ?? 0;
      consumedDoc.add("atap");
    }
    consumedDoc.add(key);
    cfg.engKeys.forEach((k) => consumedEng.add(k));
    pushComp(
      key,
      cfg.label,
      docAmt,
      cfg.engKeys.reduce((s, k) => s + (engByKey.get(k) ?? 0), 0),
    );
  }

  const standardKeys = [
    "persiapan",
    "smkk",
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
    "eksterior",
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
    if (!consumedEng.has(k) && v > 0) extraEnginePackages.push({ paket: k, subtotal: Math.round(v) });
  }
  const unmatchedDocPackages: { paket: string; jumlah: number }[] = [];
  for (const [k, v] of docByKey.entries()) {
    if (!consumedDoc.has(k) && v > 0) unmatchedDocPackages.push({ paket: k, jumlah: Math.round(v) });
  }

  return { comparisons, unmatchedDocPackages, extraEnginePackages };
}

function resolveIhpbFactor(tahunHarga: number, indices: MaterialPriceIndexPoint[], now: Date): number | null {
  if (tahunHarga < 2023 || indices.length === 0) return null;
  const sorted = [...indices].sort((a, b) => a.periode.localeCompare(b.periode));
  const nowYm = now.toISOString().slice(0, 7);
  const target = [...sorted].reverse().find((p) => p.periode <= nowYm) ?? sorted[sorted.length - 1];
  if (!target || target.indeks <= 0) return null;
  if (tahunHarga >= Number(nowYm.slice(0, 4))) return 1;
  const yearPoints = sorted.filter((p) => p.periode.startsWith(`${tahunHarga}-`));
  const base = yearPoints[yearPoints.length - 1] ?? sorted[0];
  if (!base || base.indeks <= 0) return null;
  return Math.round((target.indeks / base.indeks) * 10000) / 10000;
}

function summarize(cases: CaseRunResult[]): GroupSummary {
  const errs = cases.map((c) => c.rabAbsPctError);
  const pkgMapes = cases.map((c) => c.packageMape).filter((x) => Number.isFinite(x));
  const widths = cases.map((c) => c.p10p90WidthPct);
  const ihpbCases = cases.filter((c) => c.ihpbAdjustedAbsPctError !== null);
  const ihpbErrs = ihpbCases.map((c) => c.ihpbAdjustedAbsPctError as number);
  return {
    n: cases.length,
    medianAbsPctError: round2(median(errs)),
    meanAbsPctError: round2(mean(errs)),
    pctWithin10: round2((cases.filter((c) => c.rabWithin10).length / Math.max(1, cases.length)) * 100),
    meanPackageMape: round2(mean(pkgMapes)),
    medianP10P90WidthPct: round2(median(widths)),
    pctInP10P90: round2((cases.filter((c) => c.inP10P90).length / Math.max(1, cases.length)) * 100),
    ihpbEligibleN: ihpbCases.length,
    ihpbAdjustedMedianAbsPctError: ihpbErrs.length > 0 ? round2(median(ihpbErrs)) : null,
    ihpbAdjustedPctWithin10:
      ihpbCases.length > 0
        ? round2((ihpbCases.filter((c) => (c.ihpbAdjustedAbsPctError ?? 999) <= 10).length / ihpbCases.length) * 100)
        : null,
  };
}

function runConfig(
  cases: { meta: BenchmarkMeta; boq: BenchmarkBoq; hargaDasar?: HargaDasarFile }[],
  catalog: Catalog,
  priceReferences: PriceReference[],
  now: Date,
  regionIkk: RegionIndexEntry[],
  materialIndices: MaterialPriceIndexPoint[],
  rubricBreakdown?: RubricBreakdown,
) {
  const results: CaseRunResult[] = [];
  for (const { meta, boq } of cases) {
    const { settings, ppnEnabled, rapConfig } = settingsForNormalizedScope(meta);
    const model = buildModelFromMeta(meta);
    const rab = computeRab({
      model,
      catalog,
      settings,
      ppnEnabled,
      rapConfig,
      priceReferences,
      regionIkk,
      materialIndices,
      now,
    });
    const diff = rab.total - boq.totalRabAhsp;
    const signed = (diff / boq.totalRabAhsp) * 100;
    const abs = Math.abs(signed);
    const ihpbFactor = resolveIhpbFactor(meta.tahunHarga, materialIndices, now);
    const ihpbAdjDoc = ihpbFactor !== null ? Math.round(boq.totalRabAhsp * ihpbFactor) : null;
    const ihpbSigned = ihpbAdjDoc !== null && ihpbAdjDoc > 0 ? round2(((rab.total - ihpbAdjDoc) / ihpbAdjDoc) * 100) : null;
    const ihpbAbs = ihpbSigned !== null ? round2(Math.abs(ihpbSigned)) : null;
    let aktualAbs: number | null = null;
    if (boq.totalAktualKontraktor) {
      aktualAbs = round2((Math.abs(rab.total - boq.totalAktualKontraktor) / boq.totalAktualKontraktor) * 100);
    }
    const pkg = comparePackages(boq, rab);
    const pkgMape = pkg.comparisons.length > 0 ? mean(pkg.comparisons.map((c) => c.absPctError)) : Number.NaN;
    const p10p90WidthPct = rab.total > 0 ? round2(((rab.p90 - rab.p10) / rab.total) * 100) : 0;
    const inP10P90 = boq.totalRabAhsp >= rab.p10 && boq.totalRabAhsp <= rab.p90;
    results.push({
      id: meta.id,
      split: meta.split,
      jenisDokumen: meta.jenisDokumen,
      lokasi: meta.lokasi,
      provinsi: meta.provinsi,
      tahunHarga: meta.tahunHarga,
      luasBangunanM2: meta.luasBangunanM2,
      lantai: meta.lantai,
      finishing: meta.finishingSetara,
      docRabTotal: boq.totalRabAhsp,
      docAktualTotal: boq.totalAktualKontraktor ?? null,
      engineSubtotal: Math.round(rab.subtotal),
      engineTotal: rab.total,
      engineRap: Math.round(rab.rap.rap),
      p10: rab.p10,
      p90: rab.p90,
      p10p90WidthPct,
      inP10P90,
      engineIndikator: {
        koefisien: rab.indikator?.koefisien ?? 0,
        hargaDasar: rab.indikator?.hargaDasar ?? 0,
        volume: rab.indikator?.volume ?? 0,
      },
      rabAbsPctError: round2(abs),
      rabSignedPctError: round2(signed),
      rabWithin10: abs <= 10,
      ihpbAdjustedDocTotal: ihpbAdjDoc,
      ihpbFactorToNow: ihpbFactor,
      ihpbAdjustedAbsPctError: ihpbAbs,
      ihpbAdjustedSignedPctError: ihpbSigned,
      aktualAbsPctError: aktualAbs,
      packageComparisons: pkg.comparisons,
      packageMape: round2(pkgMape),
      unmatchedDocPackages: pkg.unmatchedDocPackages,
      extraEnginePackages: pkg.extraEnginePackages,
    });
  }

  const uji = results.filter((r) => r.split === "uji");
  const kal = results.filter((r) => r.split === "kalibrasi");
  const sumUji = summarize(uji);
  const sumKal = summarize(kal);
  const sumAll = summarize(results);
  const over90 = summarize(results.filter((r) => r.luasBangunanM2 > 90));
  const byJenis = {
    rab_ahsp: summarize(results.filter((r) => r.jenisDokumen === "rab_ahsp")),
    komparasi_rab_vs_aktual: summarize(results.filter((r) => r.jenisDokumen === "komparasi_rab_vs_aktual")),
    rab_kontraktor: summarize(results.filter((r) => r.jenisDokumen === "rab_kontraktor")),
    over90m2: over90,
  };
  return {
    cases: results,
    summary: {
      uji: sumUji,
      kalibrasi: sumKal,
      gabungan: sumAll,
      over90m2: over90,
      byJenisDokumen: byJenis,
    },
    scoreHeadlineUji: computeConfidenceScore(sumUji.medianAbsPctError, sumUji.pctWithin10, sumUji.meanPackageMape ?? 100, rubricBreakdown),
    scoreGabungan: computeConfidenceScore(sumAll.medianAbsPctError, sumAll.pctWithin10, sumAll.meanPackageMape ?? 100, rubricBreakdown),
  };
}

function main() {
  const catalogRaw = JSON.parse(fs.readFileSync(KATALOG_PATH, "utf8")) as Catalog;
  const catalog: Catalog = { ...SEED_CATALOG, ...catalogRaw };

  const draftRefsRaw = fs.existsSync(DRAFT_REFS_PATH)
    ? (JSON.parse(fs.readFileSync(DRAFT_REFS_PATH, "utf8")) as PriceReference[])
    : [];
  // Simulasi terbit 2026-Q4: hanya baris non-outlier yang berstatus "terbit"
  const simulatedPublishedRefs: PriceReference[] = draftRefsRaw
    .filter((r) => !r.outlier)
    .map((r) => ({ ...r, status: "terbit" }));

  const dirs = fs.readdirSync(BENCHMARK_DIR).filter((d) => d.startsWith("rab-")).sort();
  const activeCases: { meta: BenchmarkMeta; boq: BenchmarkBoq; hargaDasar?: HargaDasarFile }[] = [];

  for (const d of dirs) {
    const mp = path.join(BENCHMARK_DIR, d, "meta.json");
    const bp = path.join(BENCHMARK_DIR, d, "boq.json");
    const hp = path.join(BENCHMARK_DIR, d, "harga-dasar.json");
    if (!fs.existsSync(mp) || !fs.existsSync(bp)) continue;
    const meta = JSON.parse(fs.readFileSync(mp, "utf8")) as BenchmarkMeta;
    if (meta.status !== "aktif") continue;
    const boq = JSON.parse(fs.readFileSync(bp, "utf8")) as BenchmarkBoq;
    const hargaDasar = fs.existsSync(hp) ? (JSON.parse(fs.readFileSync(hp, "utf8")) as HargaDasarFile) : undefined;
    activeCases.push({ meta, boq, hargaDasar });
  }

  const now = new Date("2026-12-06T00:00:00.000Z");
  const regionIkk = DEFAULT_REGION_IKK;
  const materialIndices = DEFAULT_MATERIAL_INDICES;
  const activePublishedRefs = simulatedPublishedRefs.length > 0 ? simulatedPublishedRefs : DEFAULT_PUBLISHED_REFERENCES;

  // --- UJI 1: Volume (takeoff geometri vs BoQ nyata) — dijalankan lebih dulu untuk skor rubrik dinamis ---
  const volumeCases: { id: string; split: BenchmarkMeta["split"]; lokasi: string; luas: number; lantai: number; rows: VolumeComparison[] }[] = [];
  const allVolErrors: number[] = [];
  const nonStrukturErrors: number[] = [];
  const strukturErrors: number[] = [];
  const ujiNonStrukturErrors: number[] = [];
  const ujiStrukturErrors: number[] = [];

  for (const { meta, boq } of activeCases) {
    if (!boq.volumes || boq.volumes.length === 0) continue;
    const { settings, ppnEnabled } = settingsForNormalizedScope(meta);
    const rab = computeRab({
      model: buildModelFromMeta(meta),
      catalog,
      settings,
      ppnEnabled,
      priceReferences: [],
      regionIkk,
      materialIndices,
      now,
    });
    const byId = new Map(rab.items.map((it) => [it.workItemId, it]));

    const rows: VolumeComparison[] = boq.volumes.map((v) => {
      let engVol: number | null = null;
      let engSat: string | null = null;
      const isStructOrEarth = /^(struktur\.|pondasi\.|tanah\.)/.test(v.workItemEngine);
      const kelompok: VolumeComparison["kelompok"] = isStructOrEarth ? "struktur_tanah" : "non_struktur";

      if (v.workItemEngine === "listrik.total") {
        const l = byId.get("listrik.lampu");
        const sk = byId.get("listrik.stop_kontak");
        const tk = byId.get("listrik.titik");
        engVol = tk ? tk.volume : l || sk ? (l?.volume ?? 0) + (sk?.volume ?? 0) : null;
        engSat = engVol !== null ? "titik" : null;
      } else if (v.workItemEngine === "struktur.beton") {
        const legacy = byId.get("struktur.beton");
        const plat = byId.get("struktur.plat_beton");
        const parts = ["struktur.sloof_beton", "struktur.kolom_beton", "struktur.balok_beton", "struktur.plat_beton", "struktur.tangga_beton"]
          .map((id) => byId.get(id))
          .filter(Boolean);
        if (parts.length > 0) {
          engVol = round2(parts.reduce((s, it) => s + (it?.volume ?? 0), 0));
          engSat = "m³";
        } else if (legacy) {
          engVol = round2(legacy.volume + (plat?.volume ?? 0));
          engSat = legacy.satuan;
        }
      } else if (v.workItemEngine === "struktur.tulangan") {
        const legacy = byId.get("struktur.tulangan");
        const plat = byId.get("struktur.plat_tulangan");
        const parts = ["struktur.sloof_besi", "struktur.kolom_besi", "struktur.balok_besi", "struktur.plat_tulangan", "struktur.tangga_besi"]
          .map((id) => byId.get(id))
          .filter(Boolean);
        if (parts.length > 0) {
          engVol = round2(parts.reduce((s, it) => s + (it?.volume ?? 0), 0));
          engSat = "kg";
        } else if (legacy) {
          engVol = round2(legacy.volume + (plat?.volume ?? 0));
          engSat = legacy.satuan;
        }
      } else if (v.workItemEngine === "tanah.urug_pasir") {
        const pPond = byId.get("tanah.urug_pasir_pondasi");
        const pLnt = byId.get("tanah.urug_pasir");
        if (/total/i.test(v.uraian) || (!/bawah pondasi/i.test(v.uraian) && pPond && pLnt)) {
          engVol = round2((pPond?.volume ?? 0) + (pLnt?.volume ?? 0));
          engSat = "m³";
        } else if (/bawah pondasi/i.test(v.uraian) && pPond) {
          engVol = pPond.volume;
          engSat = pPond.satuan;
        } else if (pLnt) {
          engVol = pLnt.volume;
          engSat = pLnt.satuan;
        }
      } else if (v.workItemEngine === "cat.dinding" && !/dalam|interior/i.test(v.uraian) && byId.has("cat.dinding_eksterior")) {
        const dDalam = byId.get("cat.dinding");
        const dLuar = byId.get("cat.dinding_eksterior");
        engVol = round2((dDalam?.volume ?? 0) + (dLuar?.volume ?? 0));
        engSat = dDalam?.satuan ?? dLuar?.satuan ?? null;
      } else {
        const item = byId.get(v.workItemEngine);
        engVol = item ? item.volume : null;
        engSat = item ? item.satuan : null;
      }
      const signed = engVol !== null && v.volume > 0 ? ((engVol - v.volume) / v.volume) * 100 : null;
      const abs = signed !== null ? Math.abs(signed) : null;
      if (abs !== null) {
        allVolErrors.push(abs);
        if (kelompok === "non_struktur") {
          nonStrukturErrors.push(abs);
          if (meta.split === "uji") ujiNonStrukturErrors.push(abs);
        } else {
          strukturErrors.push(abs);
          if (meta.split === "uji") ujiStrukturErrors.push(abs);
        }
      }
      return {
        workItemEngine: v.workItemEngine,
        uraian: v.uraian,
        kelompok,
        satuanDoc: v.satuan,
        volumeDoc: v.volume,
        satuanEngine: engSat,
        volumeEngine: engVol !== null ? round2(engVol) : null,
        signedPctDiff: signed !== null ? round2(signed) : null,
        absPctDiff: abs !== null ? round2(abs) : null,
      };
    });
    volumeCases.push({ id: meta.id, split: meta.split, lokasi: meta.lokasi, luas: meta.luasBangunanM2, lantai: meta.lantai, rows });
  }

  // --- UJI 3: Total & Paket pada Konfigurasi (a) Asumsi Baseline vs (b) Terbit 2026-Q4 + IKK BPS 2025 + IHPB ---
  const rubricA = computeRubricScore({
    catalog,
    regionIkk,
    materialIndices,
    publishedRefs: [],
    corpusLocations: activeCases.map((c) => c.meta.lokasi),
    hasOver90Cases: activeCases.some((c) => c.meta.luasBangunanM2 > 90),
    uji1NonStrukturMedianDiff: round2(median(nonStrukturErrors)),
  });
  const rubricB = computeRubricScore({
    catalog,
    regionIkk,
    materialIndices,
    publishedRefs: activePublishedRefs,
    corpusLocations: activeCases.map((c) => c.meta.lokasi),
    hasOver90Cases: activeCases.some((c) => c.meta.luasBangunanM2 > 90),
    uji1NonStrukturMedianDiff: round2(median(nonStrukturErrors)),
  });
  const configA = runConfig(activeCases, catalog, [], now, regionIkk, materialIndices, rubricA);
  const configB = runConfig(activeCases, catalog, activePublishedRefs, now, regionIkk, materialIndices, rubricB);

  // --- UJI 2: Harga Satuan Item (asumsi default vs referensi 2026-Q4 + IKK vs override harga dasar dokumen) ---
  const unitPriceCases: { id: string; lokasi: string; hasHargaDasar: boolean; rows: UnitPriceComparison[] }[] = [];
  const unitErrDefault: number[] = [];
  const unitErrOverride: number[] = [];

  for (const { meta, boq, hargaDasar } of activeCases) {
    if (!boq.items || boq.items.length === 0) continue;
    const { settings, ppnEnabled } = settingsForNormalizedScope(meta);
    const model = buildModelFromMeta(meta);
    const rabDef = computeRab({
      model,
      catalog,
      settings,
      ppnEnabled,
      priceReferences: activePublishedRefs,
      regionIkk,
      materialIndices,
      now,
    });
    const defById = new Map(rabDef.items.map((it) => [it.workItemId, it]));

    let ovById = defById;
    if (hargaDasar) {
      const overrides: NonNullable<Project["priceOverrides"]> = {};
      const putOv = (kode: string, harga: number, satuan: string, catatan = "") => {
        overrides[kode] = {
          harga: Math.round(harga),
          satuan,
          alasan: `Harga dasar ${meta.id}${catatan ? ` (${catatan})` : ""}`,
          updatedAt: now.toISOString(),
        };
      };
      for (const h of hargaDasar.komponen) {
        putOv(h.kode, h.harga, h.satuan);
        // Konversi deterministik ke kode komponen granular SE 47 v2
        if (h.kode === "B.SMN") putOv("B.SMN.KG", h.harga / 50, "kg", "1 sak 50 kg -> kg");
        else if (h.kode === "B.BTR") putOv("B.BTR.BH", h.harga / 1000, "buah", "1 ribu -> buah");
        else if (h.kode === "B.PSR") putOv("B.PSR.BT.KG", h.harga / 1400, "kg", "densitas pasir 1400 kg/m3");
        else if (h.kode === "B.KRK") putOv("B.KRK.KG", h.harga / 1350, "kg", "densitas kerikil 1350 kg/m3");
        else if (h.kode === "B.BSI") {
          putOv("B.BSI.PLS", h.harga, "kg", "besi polos");
          putOv("B.BSI.ULR", h.harga, "kg", "besi ulir");
        } else if (h.kode === "B.KRM") {
          putOv("B.HT.60.BH", h.harga / (1 / (0.6 * 0.6)), "buah", "granit 60x60 ke buah");
          putOv("B.KRM.40.BH", h.harga / (1 / (0.4 * 0.4)), "buah", "keramik 40x40 ke buah");
          putOv("B.KRM.30.BH", h.harga / (1 / (0.3 * 0.3)), "buah", "keramik 30x30 ke buah");
        } else if (h.kode === "B.KRD") {
          putOv("B.KRD.20.BH", h.harga / 25, "buah", "keramik dinding 20x20 ke buah");
          putOv("B.KRD.10X20.BH", h.harga / 50, "buah", "keramik dinding 10x20 ke buah");
        }
      }
      const rabOv = computeRab({
        model,
        catalog,
        settings,
        ppnEnabled,
        projectOverrides: overrides,
        priceReferences: activePublishedRefs,
        regionIkk,
        materialIndices,
        now,
      });
      ovById = new Map(rabOv.items.map((it) => [it.workItemId, it]));
    }

    // Agregasi item sumber per workItemId efektif (pisahkan rangka/papan plafon & cat luar/dalam bila eksplisit di BOQ)
    const grouped = new Map<string, { label: string; satuan: string; vol: number; jml: number }>();
    for (const it of boq.items) {
      if (!it.workItemId || it.volume <= 0) continue;
      let effId = it.workItemId;
      const lower = it.item.toLowerCase();
      if (effId === "plafon.gipsum" && defById.has("plafon.rangka") && /rangka\s+plafon/i.test(lower)) {
        effId = "plafon.rangka";
      } else if (effId === "cat.dinding" && defById.has("cat.dinding_eksterior") && /cat\s+dinding\s+luar/i.test(lower)) {
        effId = "cat.dinding_eksterior";
      }
      const cur = grouped.get(effId) ?? { label: it.item, satuan: it.satuan, vol: 0, jml: 0 };
      cur.vol += it.volume;
      cur.jml += it.jumlah;
      grouped.set(effId, cur);
    }

    // Untuk kasus yg menggabungkan rangka+papan plafon dalam 1 baris (tidak ada item rangka terpisah di doc),
    // atau menggabungkan cat dalam+luar dalam 1 baris, sejajarkan harga satuan gabungan engine.
    const hasDocRangka = grouped.has("plafon.rangka");
    const hasDocCatLuar = grouped.has("cat.dinding_eksterior");
    const combinedUnitPrice = (byIdMap: Map<string, RabResult["items"][number]>, wid: string): number | null => {
      if (wid === "plafon.gipsum" && !hasDocRangka && byIdMap.has("plafon.rangka")) {
        const gip = byIdMap.get("plafon.gipsum");
        const rng = byIdMap.get("plafon.rangka");
        return gip || rng ? (gip?.unitPrice ?? 0) + (rng?.unitPrice ?? 0) : null;
      }
      if (wid === "cat.dinding" && !hasDocCatLuar && byIdMap.has("cat.dinding_eksterior")) {
        const cIn = byIdMap.get("cat.dinding");
        const cOut = byIdMap.get("cat.dinding_eksterior");
        const totVol = (cIn?.volume ?? 0) + (cOut?.volume ?? 0);
        const totAmt = (cIn?.amount ?? 0) + (cOut?.amount ?? 0);
        return totVol > 0 ? Math.round(totAmt / totVol) : (cIn?.unitPrice ?? null);
      }
      if (wid === "struktur.beton" && !byIdMap.has("struktur.beton")) {
        const concreteIds = ["struktur.sloof_beton", "struktur.kolom_beton", "struktur.balok_beton", "struktur.plat_beton", "struktur.tangga_beton"];
        const parts = concreteIds.map((id) => byIdMap.get(id)).filter(Boolean);
        const totVol = parts.reduce((s, p) => s + (p?.volume ?? 0), 0);
        const totAmt = parts.reduce((s, p) => s + (p?.amount ?? 0), 0);
        return totVol > 0 ? Math.round(totAmt / totVol) : null;
      }
      if (wid === "tanah.urug_pasir" && byIdMap.has("tanah.urug_pasir_pondasi")) {
        return byIdMap.get("tanah.urug_pasir")?.unitPrice ?? byIdMap.get("tanah.urug_pasir_pondasi")?.unitPrice ?? null;
      }
      return byIdMap.get(wid)?.unitPrice ?? null;
    };

    const rows: UnitPriceComparison[] = [];
    for (const [wid, g] of grouped.entries()) {
      const docWeighted = Math.round(g.jml / g.vol);
      const defP = combinedUnitPrice(defById, wid);
      const ovP = hargaDasar ? combinedUnitPrice(ovById, wid) : null;
      const errDef = defP !== null && docWeighted > 0 ? round2((Math.abs(defP - docWeighted) / docWeighted) * 100) : null;
      const errOv = ovP !== null && docWeighted > 0 ? round2((Math.abs(ovP - docWeighted) / docWeighted) * 100) : null;
      if (errDef !== null) unitErrDefault.push(errDef);
      if (errOv !== null) unitErrOverride.push(errOv);
      rows.push({
        workItemId: wid,
        uraianDoc: g.label,
        satuanDoc: g.satuan,
        unitPriceDocWeighted: docWeighted,
        unitPriceEngineDefault: defP,
        unitPriceEngineWithOverrides: ovP,
        absPctDiffDefault: errDef,
        absPctDiffWithOverrides: errOv,
      });
    }
    unitPriceCases.push({ id: meta.id, lokasi: meta.lokasi, hasHargaDasar: Boolean(hargaDasar), rows });
  }

  // --- ITEM HILANG RANKING ---
  interface MissingAgg {
    kategori: string;
    label: string;
    frekuensiKasus: number;
    kasus: string[];
    totalRupiahSumber: number;
    catatan: string;
  }
  const missingMap = new Map<string, MissingAgg>();
  const addMissing = (kategori: string, label: string, caseId: string, rp: number, catatan: string) => {
    const cur = missingMap.get(kategori) ?? { kategori, label, frekuensiKasus: 0, kasus: [], totalRupiahSumber: 0, catatan };
    if (!cur.kasus.includes(caseId)) {
      cur.kasus.push(caseId);
      cur.frekuensiKasus++;
    }
    cur.totalRupiahSumber += Math.round(rp);
    missingMap.set(kategori, cur);
  };

  for (const c of configA.cases) {
    for (const u of c.unmatchedDocPackages) {
      addMissing(`paket_${u.paket}`, `Paket sumber "${u.paket}" tidak memiliki pasangan di engine`, c.id, u.jumlah, "Tidak ada workItem/paket eksterior/luar bangunan atau belum terpetakan di engine.");
    }
  }
  const catalogWorkIds = new Set(catalog.workItems.map((w) => w.id));
  for (const { meta, boq } of activeCases) {
    if (!boq.items) continue;
    for (const it of boq.items) {
      if (it.workItemId) continue;
      const lower = it.item.toLowerCase();
      if (/batu kosong|aanstamping/.test(lower) && catalogWorkIds.has("pondasi.aanstamping")) continue;
      if (/urugan pasir dibawah pondasi/.test(lower) && catalogWorkIds.has("tanah.urug_pasir_pondasi")) continue;
      if (/cor lantai|rabat/.test(lower) && catalogWorkIds.has("lantai.rabat_kerja")) continue;
      if (/railing tangga/.test(lower) && catalogWorkIds.has("tangga.railing")) continue;
      if (/list profil gypsum/.test(lower) && catalogWorkIds.has("plafon.list")) continue;
      if (/nok genteng/.test(lower) && catalogWorkIds.has("atap.nok")) continue;
      let key = `item_lain_${it.item.slice(0, 24)}`;
      let label = it.item;
      let note = "Ada di BOQ nyata, belum ada workItem khusus di katalog SE 47 app.";
      if (/urugan tanah peninggian|urugan pasir dibawah pondasi|batu kosong|aanstamping/.test(lower)) {
        key = "tanah_pasir_pondasi_aanstamping";
        label = "Lantai kerja, batu kosong/aanstamping, & urugan pasir bawah pondasi";
        note = "Temuan D-02: terhitung di BOQ nyata, belum ada di workItems aktif.";
      } else if (/cor lantai|rabat/.test(lower)) {
        key = "rabat_lantai_kerja";
        label = "Lantai kerja / rabat beton bawah lantai";
        note = "Temuan D-02.";
      } else if (/railing tangga|railing balkon/.test(lower)) {
        key = "railing_tangga_balkon";
        label = "Railing tangga & railing balkon";
        note = "Komponen finishing 2 lantai; belum terwakili workItem terpisah.";
      } else if (/talang beton|leuvel|kanopi|profil garis|pot bunga|bak sampah/.test(lower)) {
        key = "arsitektur_eksterior_khusus";
        label = "Elemen fasad/talang beton/kanopi/ruang luar";
        note = "Temuan D-02 (eksterior/kanopi/drainase).";
      } else if (/meja beton|pilar beton/.test(lower)) {
        key = "elemen_beton_tambahan";
        label = "Meja dapur beton / pilar fasad";
      }
      addMissing(key, label, meta.id, it.jumlah, note);
    }
  }
  if (!catalogWorkIds.has("struktur.sloof_bekisting")) {
    addMissing(
      "bekisting_terpisah",
      "Bekisting beton bertulang terpisah (sloof/kolom/balok/plat)",
      "rab-04-umt-bogor-2lt",
      0,
      "Temuan D-01: tidak ada workItem bekisting terpisah pada katalog SE 47 aktif.",
    );
  }
  if (!catalogWorkIds.has("smkk.penerapan")) {
    addMissing(
      "smkk_k3_proyek",
      "Biaya penerapan SMKK / K3 konstruksi",
      "rab-01-unsrat-tipe78-2lt",
      0,
      "Temuan D-03: Lampiran III SE 47/2026 mengatur SMKK, namun belum dihitung oleh engine.",
    );
  }

  const itemHilangSorted = [...missingMap.values()].sort(
    (a, b) => b.totalRupiahSumber - a.totalRupiahSumber || b.frekuensiKasus - a.frekuensiKasus,
  );

  // Cek ketersediaan SSH 2026-Q4 & kecocokan IKK BPS 2025 per kota korpus
  const sshCities = new Set(
    activePublishedRefs
      .filter((r) => !/^nasional$/i.test(r.lokasi))
      .map((r) => r.lokasi.toLowerCase()),
  );
  const corpusSshMatch = activeCases.map(({ meta }) => {
    const ikkEntry = findRegionIkk(regionIkk, meta.lokasi);
    return {
      id: meta.id,
      lokasi: meta.lokasi,
      provinsi: meta.provinsi,
      adaSsh2026Q4: sshCities.has(meta.lokasi.toLowerCase()) || sshCities.has(`kota ${meta.lokasi.toLowerCase()}`),
      adaIkkBps2025: Boolean(ikkEntry),
      ikkNilai: ikkEntry?.ikk ?? null,
    };
  });

  const t1Met =
    configB.scoreHeadlineUji.skorGabungan >= 80 &&
    configB.summary.uji.medianAbsPctError <= 12 &&
    activeCases.length >= 10 &&
    corpusSshMatch.some((x) => x.adaSsh2026Q4) &&
    corpusSshMatch.every((x) => x.adaIkkBps2025);
  const tierStatus = t1Met ? "T1" : "BELUM T1";
  const top3Causes = [
    `1) Selisih harga historis lintas tahun (korpus ${Math.min(...activeCases.map((c) => c.meta.tahunHarga))}–${Math.max(...activeCases.map((c) => c.meta.tahunHarga))} vs referensi 2026-Q4) dan variasi cakupan SSH Pemda lokal (${corpusSshMatch.filter((x) => x.adaSsh2026Q4).length}/${activeCases.length} kasus punya SSH Pemda lokal; selebihnya memakai ${activePublishedRefs.filter((r) => /^nasional$/i.test(r.lokasi)).length} komponen nasional × IKK BPS 2025).`,
    `2) Diperlukan >= 5 proyek realisasi nyata per daerah pada modul Actuals untuk kalibrasi T3/T4 (saat ini korpus aktif memiliki ${activeCases.length} kasus teoretis & ${activeCases.filter((c) => c.meta.luasBangunanM2 > 90).length} kasus > 90 m²).`,
    `3) Selisih volume bawaan saat proyek belum memiliki konfirmasi denah/ketinggian ruang (Uji 1 non-struktur = ${round2(median(nonStrukturErrors))}% vs target <= 7%, struktur = ${round2(median(strukturErrors))}%).`,
  ];

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const over90Cases = activeCases.filter((c) => c.meta.luasBangunanM2 > 90);
  const payload = {
    generatedAt: new Date().toISOString(),
    tierEvaluation: {
      tierAchieved: tierStatus,
      p10p90TargetPct: 80,
      ujiPctInP10P90: configB.summary.uji.pctInP10P90,
      ujiMedianP10P90WidthPct: configB.summary.uji.medianP10P90WidthPct,
      gabunganPctInP10P90: configB.summary.gabungan.pctInP10P90,
      top3Causes,
    },
    corpus: {
      totalActive: activeCases.length,
      kalibrasi: activeCases.filter((c) => c.meta.split === "kalibrasi").length,
      uji: activeCases.filter((c) => c.meta.split === "uji").length,
      twoFloors: activeCases.filter((c) => c.meta.lantai === 2).map((c) => c.meta.id),
      over90m2: over90Cases.map((c) => c.meta.id),
      corpusSshMatch,
    },
    referencesStatus: {
      draftCount: draftRefsRaw.length,
      nonOutlierPublishedCount: activePublishedRefs.length,
      nationalIkkNormalizedCount: activePublishedRefs.filter((r) => /^nasional$/i.test(r.lokasi)).length,
      sshCitiesLoaded: [...sshCities],
      bpsIkkStatus: `TERSEDIA (${regionIkk.length} entri BPS 2025)`,
      bpsIhpbStatus: `TERSEDIA (${materialIndices.length} titik BPS 2023–2026)`,
    },
    rubricBreakdown: {
      configA: rubricA,
      configB: rubricB,
    },
    uji1Volume: {
      casesTested: volumeCases.length,
      totalPairs: allVolErrors.length,
      medianAbsPctDiff: round2(median(allVolErrors)),
      meanAbsPctDiff: round2(mean(allVolErrors)),
      nonStruktur: {
        pairs: nonStrukturErrors.length,
        medianAbsPctDiff: round2(median(nonStrukturErrors)),
        meanAbsPctDiff: round2(mean(nonStrukturErrors)),
        ujiPairs: ujiNonStrukturErrors.length,
        ujiMedianAbsPctDiff: round2(median(ujiNonStrukturErrors)),
      },
      strukturDanTanah: {
        pairs: strukturErrors.length,
        medianAbsPctDiff: round2(median(strukturErrors)),
        meanAbsPctDiff: round2(mean(strukturErrors)),
        ujiPairs: ujiStrukturErrors.length,
        ujiMedianAbsPctDiff: round2(median(ujiStrukturErrors)),
      },
      cases: volumeCases,
    },
    uji2UnitPrice: {
      casesTested: unitPriceCases.length,
      pairsDefault: unitErrDefault.length,
      medianAbsPctDiffDefault: round2(median(unitErrDefault)),
      pairsWithHargaDasarOverride: unitErrOverride.length,
      medianAbsPctDiffWithOverride: round2(median(unitErrOverride)),
      cases: unitPriceCases,
    },
    uji3TotalAndPackage: {
      configA_terbitSaatIni: configA,
      configB_simulasiTerbit2026Q4: configB,
    },
  };

  fs.writeFileSync(path.join(OUT_DIR, "results.json"), JSON.stringify(payload, null, 2));
  fs.writeFileSync(path.join(OUT_DIR, "item-hilang.json"), JSON.stringify({ generatedAt: payload.generatedAt, items: itemHilangSorted }, null, 2));

  // Build REPORT.md
  const lines: string[] = [];
  const maxArea = Math.max(...activeCases.map((c) => c.meta.luasBangunanM2));
  const sshMatchedCount = corpusSshMatch.filter((x) => x.adaSsh2026Q4).length;
  const ikkMatchedCount = corpusSshMatch.filter((x) => x.adaIkkBps2025).length;
  lines.push(`# Laporan Backtest Terukur 3 Uji — ${path.basename(OUT_DIR)} (\`2026-12-06\`)`);
  lines.push("");
  lines.push(`- **Korpus aktif:** **${activeCases.length} kasus** (**${payload.corpus.kalibrasi} kalibrasi** / **${payload.corpus.uji} uji**, headline resmi = split **\`uji\`**).`);
  lines.push(`- **Katalog aktif:** \`${(catalogRaw as { versiKatalog?: string }).versiKatalog ?? "SE-47-2026"}\` (${catalog.analisis.length} analisis, ${catalog.workItems.length} workItems).`);
  lines.push(`- **Sebaran:** 2 lantai = ${payload.corpus.twoFloors.length} kasus (\`${payload.corpus.twoFloors.join("`, `")}\`); kasus \`> 90 m²\` = **${over90Cases.length}** (\`${over90Cases.map((c) => c.meta.id).join("`, `")}\`, luas maks ${maxArea} m²).`);
  lines.push(`- **Referensi harga & indeks resmi:** Config \`(a)\` memakai fallback asumsi × IKK BPS 2025; Config \`(b)\` mengaktifkan **${activePublishedRefs.length} entri non-outlier \`2026-Q4\`** (${payload.referencesStatus.nationalIkkNormalizedCount} komponen nasional ternormalisasi IKK + ${sshCities.size} daerah SSH) + **${regionIkk.length} entri BPS IKK 2025** + **${materialIndices.length} titik BPS IHPB 2023–2026**.`);
  lines.push(`- **Kecocokan wilayah korpus:** IKK BPS 2025 cocok = **${ikkMatchedCount}/${corpusSshMatch.length} kasus**; SSH Pemda lokal 2026-Q4 = **${sshMatchedCount}/${corpusSshMatch.length} kasus** (${corpusSshMatch.filter((x) => x.adaSsh2026Q4).map((x) => x.lokasi).join(", ") || "—"}).`);
  lines.push("");
  lines.push("## 1. Ringkasan Skor (Headline Split `uji`, n = " + payload.corpus.uji + ")");
  lines.push("");
  lines.push(`| Konfigurasi | Median Selisih Total (\`uji\`) | % Kasus ≤ 10% (\`uji\`) | MAPE Paket (\`uji\`) | Dalam P10–P90 (\`uji\`) | Lebar P10–P90 | Skor Backtest (60%) | Skor Rubrik (40%) | Skor Gabungan |`);
  lines.push(`|---|---:|---:|---:|---:|---:|---:|---:|---:|`);
  lines.push(`| **(a) Baseline tanpa referensi 2026-Q4** (+ IKK 2025) | ${configA.summary.uji.medianAbsPctError}% | ${configA.summary.uji.pctWithin10}% | ${configA.summary.uji.meanPackageMape ?? "—"}% | ${configA.summary.uji.pctInP10P90}% | ${configA.summary.uji.medianP10P90WidthPct}% | ${configA.scoreHeadlineUji.skorBacktest} | ${configA.scoreHeadlineUji.skorRubrik} | **${configA.scoreHeadlineUji.skorGabungan}** |`);
  lines.push(`| **(b) Referensi 2026-Q4 aktif** (${activePublishedRefs.length} non-outlier + IKK 2025 + IHPB) | ${configB.summary.uji.medianAbsPctError}% | ${configB.summary.uji.pctWithin10}% | ${configB.summary.uji.meanPackageMape ?? "—"}% | ${configB.summary.uji.pctInP10P90}% | ${configB.summary.uji.medianP10P90WidthPct}% | ${configB.scoreHeadlineUji.skorBacktest} | ${configB.scoreHeadlineUji.skorRubrik} | **${configB.scoreHeadlineUji.skorGabungan}** |`);
  lines.push("");
  lines.push(`- **Rincian Skor Rubrik Config \`(b)\` (${rubricB.total}/100):** Katalog SE 47 = ${rubricB.catalogSe47}, IKK BPS 2025 = ${rubricB.bpsIkk2025}, IHPB BPS = ${rubricB.bpsIhpb}, Referensi Harga 2026-Q4 = ${rubricB.publishedRefs}, Takeoff QS & Korpus >90m² = ${rubricB.qsTakeoffAndCorpus}, Audit & Profil Komersial = ${rubricB.auditCommercial}.`);
  lines.push(`- **Tingkat Kepercayaan Tercapai:** **${tierStatus}** (Config \`(b)\`: uji ${configB.summary.uji.pctInP10P90}% dalam P10–P90, gabungan ${configB.summary.gabungan.pctInP10P90}%, lebar median ${configB.summary.gabungan.medianP10P90WidthPct}%).`);
  if (!t1Met) {
    lines.push("- **Gap Menuju Tier Lebih Tinggi:**");
    for (const c of top3Causes) lines.push(`  - ${c}`);
  }
  lines.push("");
  lines.push("### Ringkasan Lintas Split, Jenis Dokumen, Kelas `> 90 m²`, & Penyesuaian IHPB BPS (`tahunHarga >= 2023`)");
  lines.push("");
  lines.push("| Kelompok | n | Median Selisih `(a)` | Median Selisih `(b)` | % ≤10% `(b)` | MAPE Paket `(b)` | n IHPB ≥2023 | Median `(b)` Terskala IHPB |");
  lines.push("|---|---:|---:|---:|---:|---:|---:|---:|");
  const rowsTable: [string, GroupSummary, GroupSummary][] = [
    ["Split `uji` (headline)", configA.summary.uji, configB.summary.uji],
    ["Split `kalibrasi`", configA.summary.kalibrasi, configB.summary.kalibrasi],
    ["Gabungan semua aktif", configA.summary.gabungan, configB.summary.gabungan],
    ["Kelas `> 90 m²`", configA.summary.over90m2, configB.summary.over90m2],
    ["Jenis `rab_ahsp`", configA.summary.byJenisDokumen.rab_ahsp, configB.summary.byJenisDokumen.rab_ahsp],
    ["Jenis `komparasi_rab_vs_aktual`", configA.summary.byJenisDokumen.komparasi_rab_vs_aktual, configB.summary.byJenisDokumen.komparasi_rab_vs_aktual],
    ["Jenis `rab_kontraktor`", configA.summary.byJenisDokumen.rab_kontraktor, configB.summary.byJenisDokumen.rab_kontraktor],
  ];
  for (const [label, a, b] of rowsTable) {
    lines.push(
      `| ${label} | ${a.n} | ${a.medianAbsPctError}% | ${b.medianAbsPctError}% | ${b.pctWithin10}% | ${b.meanPackageMape ?? "—"}% | ${b.ihpbEligibleN ?? 0} | ${b.ihpbAdjustedMedianAbsPctError !== null && b.ihpbAdjustedMedianAbsPctError !== undefined ? b.ihpbAdjustedMedianAbsPctError + "%" : "—"} |`,
    );
  }
  lines.push("");
  lines.push("> **Catatan IHPB BPS:** Penyesuaian waktu hanya dihitung secara resmi untuk kasus dengan `tahunHarga >= 2023` (dalam cakupan seri BPS IHPB basis `2023=100` s.d. `2026-11 = 113,49`); dokumen tahun `<= 2022` (`rab-07`, `rab-08`, `rab-17`, `rab-19`) tidak diekstrapolasi dan dilaporkan mentah (`raw`).");
  lines.push("");
  lines.push("## 2. Uji 1 — Akurasi Volume (Takeoff Geometri vs BOQ Nyata)");
  lines.push("");
  lines.push(`Diukur pada **${payload.uji1Volume.casesTested} kasus** (**${payload.uji1Volume.totalPairs} pasangan item**): median selisih absolut volume keseluruhan = **${payload.uji1Volume.medianAbsPctDiff}%**, rata-rata = **${payload.uji1Volume.meanAbsPctDiff}%**.`);
  lines.push(`- **Non-struktur** (${payload.uji1Volume.nonStruktur.pairs} pasangan; split \`uji\` ${payload.uji1Volume.nonStruktur.ujiPairs} pasangan): median keseluruhan = **${payload.uji1Volume.nonStruktur.medianAbsPctDiff}%** (split \`uji\` = **${payload.uji1Volume.nonStruktur.ujiMedianAbsPctDiff}%**).`);
  lines.push(`- **Struktur & tanah** (${payload.uji1Volume.strukturDanTanah.pairs} pasangan; split \`uji\` ${payload.uji1Volume.strukturDanTanah.ujiPairs} pasangan): median keseluruhan = **${payload.uji1Volume.strukturDanTanah.medianAbsPctDiff}%** (split \`uji\` = **${payload.uji1Volume.strukturDanTanah.ujiMedianAbsPctDiff}%**).`);
  lines.push("");
  lines.push("## 3. Uji 2 — Akurasi Harga Satuan Item");
  lines.push("");
  lines.push(`- Referensi 2026-Q4 + IKK BPS 2025 (**${payload.uji2UnitPrice.pairsDefault} pasangan** di ${payload.uji2UnitPrice.casesTested} kasus): median selisih harga satuan = **${payload.uji2UnitPrice.medianAbsPctDiffDefault}%**.`);
  lines.push(`- Dengan \`harga-dasar.json\` dokumen dimasukkan ke \`priceOverrides\` (\`rab-20\`, **${payload.uji2UnitPrice.pairsWithHargaDasarOverride} pasangan**): median selisih harga satuan = **${payload.uji2UnitPrice.medianAbsPctDiffWithOverride}%** (menunjukkan seberapa besar galat berasal dari koefisien AHSP/spesifikasi pekerjaan itu sendiri vs harga dasar komponen).`);
  lines.push("");
  lines.push("## 4. Uji 3 — Rincian Per Kasus (Config `(a)` vs `(b)`)");
  lines.push("");
  lines.push("| ID Kasus | Split | Jenis | Sumber Total (Rp) | Engine `(a)` (Rp) | Selisih `(a)` | Engine `(b)` (Rp) | Selisih `(b)` | Selisih `(b)` IHPB |");
  lines.push("|---|---|---|---:|---:|---:|---:|---:|---:|");
  for (let i = 0; i < configA.cases.length; i++) {
    const a = configA.cases[i];
    const b = configB.cases[i];
    const ihpbStr = b.ihpbAdjustedSignedPctError !== null ? `${b.ihpbAdjustedSignedPctError > 0 ? "+" : ""}${b.ihpbAdjustedSignedPctError}%` : "—";
    lines.push(`| \`${a.id}\` | \`${a.split}\` | \`${a.jenisDokumen}\` | ${a.docRabTotal.toLocaleString("id-ID")} | ${a.engineTotal.toLocaleString("id-ID")} | ${a.rabSignedPctError > 0 ? "+" : ""}${a.rabSignedPctError}% | ${b.engineTotal.toLocaleString("id-ID")} | ${b.rabSignedPctError > 0 ? "+" : ""}${b.rabSignedPctError}% | ${ihpbStr} |`);
  }
  lines.push("");
  lines.push("## 5. Top Item Hilang / Tidak Terpetakan (`item-hilang.json`)");
  lines.push("");
  lines.push("| Peringkat | Kategori / Item | Kasus | Total Nilai Tercatat (Rp) | Catatan |");
  lines.push("|---:|---|---:|---:|---|");
  itemHilangSorted.slice(0, 10).forEach((it, idx) => {
    lines.push(`| ${idx + 1} | ${it.label} | ${it.frekuensiKasus} | ${it.totalRupiahSumber.toLocaleString("id-ID")} | ${it.catatan} |`);
  });

  fs.writeFileSync(path.join(OUT_DIR, "REPORT.md"), lines.join("\n"));
  console.log("=== BACKTEST 3 UJI SELESAI ===");
  console.log(`Output -> ${OUT_DIR}`);
  console.log("Headline (uji, n=" + payload.corpus.uji + ") Config (a):", JSON.stringify(configA.summary.uji), "Skor:", configA.scoreHeadlineUji.skorGabungan);
  console.log("Headline (uji, n=" + payload.corpus.uji + ") Config (b):", JSON.stringify(configB.summary.uji), "Skor:", configB.scoreHeadlineUji.skorGabungan, "Rubrik:", rubricB.total, "Tier:", tierStatus);
  console.log("Gabungan (n=" + activeCases.length + ") Config (b):", JSON.stringify(configB.summary.gabungan), "Skor:", configB.scoreGabungan.skorGabungan);
  console.log("Kelas >90 m2 (n=" + over90Cases.length + ") Config (b):", JSON.stringify(configB.summary.over90m2));
  console.log("P10-P90 coverage (uji / gabungan) Config (b):", configB.summary.uji.pctInP10P90 + "% /", configB.summary.gabungan.pctInP10P90 + "%");
  console.log("Uji 1 Volume median diff:", payload.uji1Volume.medianAbsPctDiff + "% (non-struktur=" + payload.uji1Volume.nonStruktur.medianAbsPctDiff + "%, " + payload.uji1Volume.totalPairs + " pairs)");
  console.log("Uji 2 UnitPrice refs+IKK vs overrides median:", payload.uji2UnitPrice.medianAbsPctDiffDefault + "% vs " + payload.uji2UnitPrice.medianAbsPctDiffWithOverride + "%");
}

main();
