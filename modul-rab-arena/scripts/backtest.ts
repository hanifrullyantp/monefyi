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
import crypto from "node:crypto";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { computeRab } from "../src/engine/rab";
import { UNIFIED_PRICE_REF_DATE } from "../src/engine/eskalasi";
import { findRegionIkk } from "../src/engine/priceResolver";
import { DEFAULT_SETTINGS, createBuildingModel } from "../src/data/config";
import {
  loadContributedCorpus,
  parseContributedCorpusManifest,
  type ContributedEvalCase,
} from "../src/upload/corpusLoader";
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
  rabWithin15: boolean;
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

interface ExtremeOutlier {
  id: string;
  rabSignedPctError: number;
}

interface GroupSummary {
  n: number;
  medianAbsPctError: number;
  meanAbsPctError: number;
  pctWithin10: number;
  pctWithin15: number;
  extremeOutliers: ExtremeOutlier[];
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
const CONTRIB_MANIFEST_PATH = path.join(REPO_ROOT, "data/korpus-kontribusi/manifest.json");
const KATALOG_PATH = path.join(REPO_ROOT, "data/katalog/se-47-2026/katalog.json");
const DRAFT_REFS_PATH = path.join(REPO_ROOT, "data/harga/2026-Q4/referensi-draft.json");
const AUDIT_RAB92_DIR = path.join(REPO_ROOT, "docs/audit/rab-92");
const UJI_HASH_PATH = path.join(AUDIT_RAB92_DIR, "UJI-HASH.json");
const UJI_LOG_PATH = path.join(AUDIT_RAB92_DIR, "UJI-LOG.md");
const KALIBRASI_DEFAULT_OUT = path.join(AUDIT_RAB92_DIR, "kalibrasi-latest");
const FULL_DEFAULT_OUT = path.join(AUDIT_RAB92_DIR, "latest");

interface CliArgs {
  mode: "kalibrasi" | "full";
  outDir: string;
  ujiPhase: string | null;
  ujiReason: string | null;
  allowRerun: boolean;
  initUjiHash: boolean;
  verifyUjiHash: boolean;
  force: boolean;
}

function readFlagValue(argv: string[], name: string): string | null {
  const eqPrefix = `--${name}=`;
  const eqArg = argv.find((a) => a.startsWith(eqPrefix));
  if (eqArg) return eqArg.slice(eqPrefix.length);
  const idx = argv.indexOf(`--${name}`);
  if (idx !== -1 && argv[idx + 1] && !argv[idx + 1].startsWith("--")) {
    return argv[idx + 1];
  }
  return null;
}

function parseCliArgs(argv: string[]): CliArgs {
  const initUjiHash = argv.includes("--init-uji-hash");
  const verifyUjiHash = argv.includes("--verify-uji-hash");
  const allowRerun = argv.includes("--allow-rerun");
  const force = argv.includes("--force");
  const rawMode = readFlagValue(argv, "mode");
  if (rawMode !== null && rawMode !== "kalibrasi" && rawMode !== "full") {
    console.error(`Error: --mode tidak valid "${rawMode}". Gunakan --mode=kalibrasi atau --mode=full.`);
    process.exit(1);
  }
  const mode: "kalibrasi" | "full" = rawMode === "full" ? "full" : "kalibrasi";
  const rawOut = readFlagValue(argv, "out");
  let outDir = mode === "kalibrasi" ? KALIBRASI_DEFAULT_OUT : FULL_DEFAULT_OUT;
  if (rawOut) {
    const resolved = path.isAbsolute(rawOut) ? path.resolve(rawOut) : path.resolve(REPO_ROOT, rawOut);
    if (mode === "kalibrasi") {
      const rel = path.relative(KALIBRASI_DEFAULT_OUT, resolved);
      if (rel.startsWith("..") || path.isAbsolute(rel)) {
        console.error(
          `PELANGGARAN A2: --mode=kalibrasi hanya boleh menulis ke ${KALIBRASI_DEFAULT_OUT} (diberikan: ${resolved}).`,
        );
        process.exit(1);
      }
    }
    outDir = resolved;
  }
  const ujiPhase = readFlagValue(argv, "uji-phase")?.trim() || null;
  const ujiReason = readFlagValue(argv, "uji-reason")?.trim() || null;
  if (!initUjiHash && !verifyUjiHash && mode === "full") {
    if (!ujiPhase || !ujiReason) {
      console.error(
        "Error: --mode=full wajib menyertakan --uji-phase=<tag> dan --uji-reason=<text> (Aturan A2).",
      );
      process.exit(1);
    }
  }
  return { mode, outDir, ujiPhase, ujiReason, allowRerun, initUjiHash, verifyUjiHash, force };
}

const CLI = parseCliArgs(process.argv.slice(2));
const OUT_DIR = CLI.outDir;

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

function resolveIhpbFactor(
  tahunHarga: number,
  indices: MaterialPriceIndexPoint[],
  refYm: string = UNIFIED_PRICE_REF_DATE,
): number | null {
  if (tahunHarga < 2023 || indices.length === 0) return null;
  const sorted = [...indices].sort((a, b) => a.periode.localeCompare(b.periode));
  const target = [...sorted].reverse().find((p) => p.periode <= refYm) ?? sorted[sorted.length - 1];
  if (!target || target.indeks <= 0) return null;
  const refYear = Number(refYm.slice(0, 4));
  if (tahunHarga >= refYear) return 1;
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
    pctWithin15: round2((cases.filter((c) => c.rabWithin15).length / Math.max(1, cases.length)) * 100),
    extremeOutliers: cases
      .filter((c) => c.rabSignedPctError > 40 || c.rabSignedPctError < -30)
      .map((c) => ({ id: c.id, rabSignedPctError: c.rabSignedPctError })),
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
    const ihpbFactor = resolveIhpbFactor(meta.tahunHarga, materialIndices, UNIFIED_PRICE_REF_DATE);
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
      rabWithin15: abs <= 15,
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
  const smallUpTo45 = summarize(results.filter((r) => r.luasBangunanM2 <= 45));
  const smallUpTo60 = summarize(results.filter((r) => r.luasBangunanM2 <= 60));
  const over90 = summarize(results.filter((r) => r.luasBangunanM2 > 90));
  const pre2023 = summarize(results.filter((r) => r.tahunHarga < 2023));
  const ihpb2023Plus = summarize(results.filter((r) => r.tahunHarga >= 2023));
  const ujiSubgroups = {
    smallUpTo45: summarize(uji.filter((r) => r.luasBangunanM2 <= 45)),
    smallUpTo60: summarize(uji.filter((r) => r.luasBangunanM2 <= 60)),
    over90m2: summarize(uji.filter((r) => r.luasBangunanM2 > 90)),
    pre2023: summarize(uji.filter((r) => r.tahunHarga < 2023)),
    ihpb2023Plus: summarize(uji.filter((r) => r.tahunHarga >= 2023)),
  };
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
      smallUpTo45,
      smallUpTo60,
      over90m2: over90,
      pre2023,
      ihpb2023Plus,
      ujiSubgroups,
      byJenisDokumen: byJenis,
    },
    scoreHeadlineUji: computeConfidenceScore(sumUji.medianAbsPctError, sumUji.pctWithin10, sumUji.meanPackageMape ?? 100, rubricBreakdown),
    scoreGabungan: computeConfidenceScore(sumAll.medianAbsPctError, sumAll.pctWithin10, sumAll.meanPackageMape ?? 100, rubricBreakdown),
  };
}

interface UjiHashCaseEntry {
  id: string;
  dir: string;
  metaSha256: string;
  boqSha256: string;
  combinedCaseSha256: string;
}

interface UjiHashManifest {
  schemaVersion: 1;
  generatedAt: string;
  algorithm: "sha256";
  count: number;
  cases: UjiHashCaseEntry[];
  combinedSha256: string;
}

function sha256File(filePath: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function sha256Text(text: string): string {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

function collectCurrentUjiHashCases(): { cases: UjiHashCaseEntry[]; combinedSha256: string } {
  const dirs = fs.readdirSync(BENCHMARK_DIR).filter((d) => d.startsWith("rab-")).sort();
  const cases: UjiHashCaseEntry[] = [];
  for (const d of dirs) {
    const mp = path.join(BENCHMARK_DIR, d, "meta.json");
    const bp = path.join(BENCHMARK_DIR, d, "boq.json");
    if (!fs.existsSync(mp) || !fs.existsSync(bp)) continue;
    const meta = JSON.parse(fs.readFileSync(mp, "utf8")) as BenchmarkMeta;
    if (meta.status !== "aktif" || meta.split !== "uji") continue;
    const metaSha256 = sha256File(mp);
    const boqSha256 = sha256File(bp);
    const combinedCaseSha256 = sha256Text(`${meta.id}:${metaSha256}:${boqSha256}`);
    cases.push({ id: meta.id, dir: d, metaSha256, boqSha256, combinedCaseSha256 });
  }
  cases.sort((a, b) => a.id.localeCompare(b.id));
  const combinedSha256 = sha256Text(cases.map((c) => `${c.id}:${c.metaSha256}:${c.boqSha256}`).join("\n"));
  return { cases, combinedSha256 };
}

function initUjiHashManifest(): void {
  if (fs.existsSync(UJI_HASH_PATH) && !CLI.force) {
    console.error(
      `PELANGGARAN A2: ${UJI_HASH_PATH} sudah ada. Dilarang menginisialisasi ulang hash split uji tanpa --force.`,
    );
    process.exit(1);
  }
  const { cases, combinedSha256 } = collectCurrentUjiHashCases();
  if (cases.length === 0) {
    console.error("Error: Tidak ada kasus aktif dengan split === \"uji\" ditemukan.");
    process.exit(1);
  }
  const manifest: UjiHashManifest = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    algorithm: "sha256",
    count: cases.length,
    cases,
    combinedSha256,
  };
  fs.mkdirSync(AUDIT_RAB92_DIR, { recursive: true });
  fs.writeFileSync(UJI_HASH_PATH, JSON.stringify(manifest, null, 2) + "\n");
  console.log(`UJI_HASH_INIT_OK count=${manifest.count} combinedSha256=${manifest.combinedSha256}`);
  console.log(`Cases: ${manifest.cases.map((c) => c.id).join(", ")}`);
}

function verifyUjiHashManifest(): UjiHashManifest {
  if (!fs.existsSync(UJI_HASH_PATH)) {
    console.error(
      `PELANGGARAN A2/A4: ${UJI_HASH_PATH} tidak ditemukan. Jalankan --init-uji-hash terlebih dahulu.`,
    );
    process.exit(1);
  }
  const expected = JSON.parse(fs.readFileSync(UJI_HASH_PATH, "utf8")) as UjiHashManifest;
  const actual = collectCurrentUjiHashCases();
  const problems: string[] = [];

  const expectedById = new Map(expected.cases.map((c) => [c.id, c]));
  const actualById = new Map(actual.cases.map((c) => [c.id, c]));

  for (const exp of expected.cases) {
    const act = actualById.get(exp.id);
    if (!act) {
      problems.push(`Kasus uji hilang/dinonaktifkan/diubah split-nya: ${exp.id}`);
      continue;
    }
    if (act.metaSha256 !== exp.metaSha256) {
      problems.push(`meta.json berubah pada ${exp.id} (expected ${exp.metaSha256.slice(0, 12)}, actual ${act.metaSha256.slice(0, 12)})`);
    }
    if (act.boqSha256 !== exp.boqSha256) {
      problems.push(`boq.json berubah pada ${exp.id} (expected ${exp.boqSha256.slice(0, 12)}, actual ${act.boqSha256.slice(0, 12)})`);
    }
  }
  for (const act of actual.cases) {
    if (!expectedById.has(act.id)) {
      problems.push(`Kasus uji baru ditambahkan tanpa izin: ${act.id}`);
    }
  }
  if (actual.combinedSha256 !== expected.combinedSha256 && problems.length === 0) {
    problems.push(`combinedSha256 tidak cocok (expected ${expected.combinedSha256}, actual ${actual.combinedSha256})`);
  }

  if (problems.length > 0) {
    console.error("PELANGGARAN A2/A4: Integritas split `uji` (UJI-HASH.json) gagal diverifikasi!");
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }
  return expected;
}

function readLoggedUjiPhases(): Set<string> {
  const phases = new Set<string>();
  if (!fs.existsSync(UJI_LOG_PATH)) return phases;
  const lines = fs.readFileSync(UJI_LOG_PATH, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("|")) continue;
    const cols = trimmed.split("|").map((c) => c.trim());
    // cols: ["", timestamp, phase, ...]
    if (cols.length < 4) continue;
    const phaseCell = cols[2].replace(/^`|`$/g, "").trim();
    if (!phaseCell || phaseCell === "phase" || /^-+$/.test(phaseCell)) continue;
    phases.add(phaseCell);
  }
  return phases;
}

function ensureUjiPhaseAllowed(phase: string, allowRerun: boolean): void {
  const existing = readLoggedUjiPhases();
  if (existing.has(phase) && !allowRerun) {
    console.error(
      `PELANGGARAN A2: Fase uji "${phase}" sudah pernah dijalankan dan tercatat di ${UJI_LOG_PATH}. Gunakan tag fase baru atau sertakan --allow-rerun bersama --uji-reason tertulis.`,
    );
    process.exit(1);
  }
}

function appendUjiLogRow(params: {
  phase: string;
  ujiHash8: string;
  medianRawB: number;
  pct15RawB: number;
  p10p90CovB: number;
  nonStructVolUji: number;
  structVolUji: number;
  reason: string;
  allowRerun: boolean;
}): void {
  fs.mkdirSync(AUDIT_RAB92_DIR, { recursive: true });
  if (!fs.existsSync(UJI_LOG_PATH)) {
    const header = [
      "# Log Eksekusi Held-Out Split `uji` (`UJI-LOG.md`)",
      "",
      "Setiap eksekusi `modul-rab-arena/scripts/backtest.ts --mode=full` tercatat otomatis di bawah ini (Aturan A2).",
      "",
      "| timestamp | phase | gitSha | ujiHash8 | medianRawB | pct15RawB | p10p90CovB | nonStructVolUji | structVolUji | reason |",
      "|---|---|---|---|---:|---:|---:|---:|---:|---|",
      "",
    ].join("\n");
    fs.writeFileSync(UJI_LOG_PATH, header);
  }
  let gitSha = "unknown";
  try {
    gitSha = execSync("git rev-parse --short HEAD", { cwd: REPO_ROOT, stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim() || "unknown";
  } catch {
    gitSha = "unknown";
  }
  const cleanReason = params.reason.replace(/\|/g, "/").replace(/\s+/g, " ").trim();
  const reasonCell = params.allowRerun ? `[RERUN] ${cleanReason}` : cleanReason;
  const row = `| ${new Date().toISOString()} | \`${params.phase}\` | \`${gitSha}\` | \`${params.ujiHash8}\` | ${params.medianRawB}% | ${params.pct15RawB}% | ${params.p10p90CovB}% | ${params.nonStructVolUji}% | ${params.structVolUji}% | ${reasonCell} |`;
  fs.appendFileSync(UJI_LOG_PATH, row + "\n");
}

function main() {
  if (CLI.initUjiHash) {
    initUjiHashManifest();
    return;
  }
  if (CLI.verifyUjiHash) {
    const manifest = verifyUjiHashManifest();
    console.log(`UJI_HASH_OK count=${manifest.count} combinedSha256=${manifest.combinedSha256}`);
    return;
  }

  let verifiedUjiManifest: UjiHashManifest | null = null;
  if (CLI.mode === "full") {
    verifiedUjiManifest = verifyUjiHashManifest();
    ensureUjiPhaseAllowed(CLI.ujiPhase!, CLI.allowRerun);
  }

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
    if (CLI.mode === "kalibrasi" && meta.split !== "kalibrasi") continue;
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
  const ujiHash8 = verifiedUjiManifest ? verifiedUjiManifest.combinedSha256.slice(0, 8) : null;

  // Pelaporan status korpus kontribusi (terpisah total dari baseline held-out UJI-HASH)
  interface ContributedEvalSummaryRow {
    caseId: string;
    split: "kalibrasi" | "uji";
    docType: ContributedEvalCase["docType"];
    lokasiKabKota: string;
    year: number;
    luasBangunanM2: number;
    docTotal: number;
    engineTotal: number;
    rabAbsPctError: number;
    rabSignedPctError: number;
  }
  let contributedCorpusReport: {
    manifestExists: boolean;
    manifestUpdatedAt: string | null;
    totalManifestRecords: number;
    activeTotal: number;
    filteredOutCount: number;
    byDocType: {
      rab_perencanaan: { total: number; kalibrasi: number; uji: number };
      realisasi_lapangan: { total: number; kalibrasi: number; uji: number };
    };
    evaluatedMode: "kalibrasi" | "full";
    evaluatedCount: number;
    evaluatedCases: ContributedEvalSummaryRow[];
  } = {
    manifestExists: fs.existsSync(CONTRIB_MANIFEST_PATH),
    manifestUpdatedAt: null,
    totalManifestRecords: 0,
    activeTotal: 0,
    filteredOutCount: 0,
    byDocType: {
      rab_perencanaan: { total: 0, kalibrasi: 0, uji: 0 },
      realisasi_lapangan: { total: 0, kalibrasi: 0, uji: 0 },
    },
    evaluatedMode: CLI.mode,
    evaluatedCount: 0,
    evaluatedCases: [],
  };
  if (fs.existsSync(CONTRIB_MANIFEST_PATH)) {
    const manifest = parseContributedCorpusManifest(
      JSON.parse(fs.readFileSync(CONTRIB_MANIFEST_PATH, "utf8")) as unknown,
    );
    const loadedContrib = loadContributedCorpus(manifest);
    const targets = CLI.mode === "kalibrasi" ? loadedContrib.bySplit.kalibrasi : loadedContrib.evalCases;
    const evaluatedCases: ContributedEvalSummaryRow[] = targets.map((c) => {
      const model = createBuildingModel(c.modelInput);
      const rab = computeRab({
        model,
        catalog,
        settings: {
          ...DEFAULT_SETTINGS,
          commercialProfile: c.docType === "realisasi_lapangan" ? "kontraktor_swasta" : "hps_pemerintah",
        },
        ppnEnabled: true,
        priceReferences: activePublishedRefs,
        regionIkk,
        materialIndices,
        now,
      });
      const signed = c.totalRab > 0 ? round2(((rab.total - c.totalRab) / c.totalRab) * 100) : 0;
      return {
        caseId: c.caseId,
        split: c.split,
        docType: c.docType,
        lokasiKabKota: c.lokasiKabKota,
        year: c.year,
        luasBangunanM2: c.luasBangunanM2,
        docTotal: c.totalRab,
        engineTotal: rab.total,
        rabAbsPctError: round2(Math.abs(signed)),
        rabSignedPctError: signed,
      };
    });
    contributedCorpusReport = {
      manifestExists: true,
      manifestUpdatedAt: loadedContrib.updatedAt,
      totalManifestRecords: loadedContrib.totalManifestRecords,
      activeTotal: loadedContrib.summary.totalActive,
      filteredOutCount: loadedContrib.rejectedOrFiltered.length,
      byDocType: {
        rab_perencanaan: {
          total: loadedContrib.summary.rabPerencanaanTotal,
          kalibrasi: loadedContrib.summary.rabPerencanaanKalibrasi,
          uji: loadedContrib.summary.rabPerencanaanUji,
        },
        realisasi_lapangan: {
          total: loadedContrib.summary.realisasiLapanganTotal,
          kalibrasi: loadedContrib.summary.realisasiLapanganKalibrasi,
          uji: loadedContrib.summary.realisasiLapanganUji,
        },
      },
      evaluatedMode: CLI.mode,
      evaluatedCount: evaluatedCases.length,
      evaluatedCases,
    };
  }

  const payload = {
    generatedAt: new Date().toISOString(),
    unifiedRefDate: UNIFIED_PRICE_REF_DATE,
    mode: CLI.mode,
    ujiPhase: CLI.ujiPhase,
    ujiHash8,
    contributedCorpus: contributedCorpusReport,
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
  lines.push(
    CLI.mode === "kalibrasi"
      ? `- **Mode eksekusi:** \`kalibrasi\` (hanya mengevaluasi split \`kalibrasi\`; split \`uji\` tidak dievaluasi dan \`UJI-LOG.md\` tidak disentuh).`
      : `- **Mode eksekusi:** \`full\` · **Fase:** \`${CLI.ujiPhase}\` · **UJI-HASH:** \`${ujiHash8}\` · **Alasan:** ${CLI.ujiReason}`,
  );
  lines.push(`- **Korpus aktif (${CLI.mode}):** **${activeCases.length} kasus** (**${payload.corpus.kalibrasi} kalibrasi** / **${payload.corpus.uji} uji**, headline resmi = split **\`uji\`**).`);
  lines.push(`- **Katalog aktif:** \`${(catalogRaw as { versiKatalog?: string }).versiKatalog ?? "SE-47-2026"}\` (${catalog.analisis.length} analisis, ${catalog.workItems.length} workItems).`);
  lines.push(`- **Sebaran:** 2 lantai = ${payload.corpus.twoFloors.length} kasus (\`${payload.corpus.twoFloors.join("`, `")}\`); kasus \`> 90 m²\` = **${over90Cases.length}** (\`${over90Cases.map((c) => c.meta.id).join("`, `")}\`, luas maks ${maxArea} m²).`);
  lines.push(`- **Referensi harga & indeks resmi:** Config \`(a)\` memakai fallback asumsi × IKK BPS 2025; Config \`(b)\` mengaktifkan **${activePublishedRefs.length} entri non-outlier \`2026-Q4\`** (${payload.referencesStatus.nationalIkkNormalizedCount} komponen nasional ternormalisasi IKK + ${sshCities.size} daerah SSH) + **${regionIkk.length} entri BPS IKK 2025** + **${materialIndices.length} titik BPS IHPB 2023–2026**.`);
  lines.push(`- **Tanggal acuan harga seragam (\`unifiedRefDate\`):** \`${UNIFIED_PRICE_REF_DATE}\` (eskalasi IHPB BPS di engine hanya diterapkan pada komponen \`bahan\`; perbandingan \`ihpbAdjusted\` untuk dokumen \`tahunHarga >= 2023\` memakai acuan seragam \`${UNIFIED_PRICE_REF_DATE}\`, sementara dokumen \`< 2023\` dilaporkan terpisah tanpa ekstrapolasi).`);
  lines.push(`- **Kecocokan wilayah korpus:** IKK BPS 2025 cocok = **${ikkMatchedCount}/${corpusSshMatch.length} kasus**; SSH Pemda lokal 2026-Q4 = **${sshMatchedCount}/${corpusSshMatch.length} kasus** (${corpusSshMatch.filter((x) => x.adaSsh2026Q4).map((x) => x.lokasi).join(", ") || "—"}).`);
  lines.push("");
  const headlineSummaryA = CLI.mode === "kalibrasi" ? configA.summary.kalibrasi : configA.summary.uji;
  const headlineSummaryB = CLI.mode === "kalibrasi" ? configB.summary.kalibrasi : configB.summary.uji;
  const headlineLabel = CLI.mode === "kalibrasi" ? "kalibrasi" : "uji";
  lines.push(`## 1. Ringkasan Skor (Split \`${headlineLabel}\`, n = ${headlineSummaryB.n})`);
  lines.push("");
  lines.push(`| Konfigurasi | Median Selisih Total (\`${headlineLabel}\`) | % ≤ 10% | % ≤ 15% | Outlier Ekstrem (>+40%/<-30%) | MAPE Paket | Dalam P10–P90 | Lebar P10–P90 |`);
  lines.push(`|---|---:|---:|---:|---:|---:|---:|---:|`);
  lines.push(`| **(a) Baseline tanpa referensi 2026-Q4** (+ IKK 2025) | ${headlineSummaryA.medianAbsPctError}% | ${headlineSummaryA.pctWithin10}% | ${headlineSummaryA.pctWithin15}% | ${headlineSummaryA.extremeOutliers.length} | ${headlineSummaryA.meanPackageMape ?? "—"}% | ${headlineSummaryA.pctInP10P90}% | ${headlineSummaryA.medianP10P90WidthPct}% |`);
  lines.push(`| **(b) Referensi 2026-Q4 aktif** (${activePublishedRefs.length} non-outlier + IKK 2025 + IHPB) | ${headlineSummaryB.medianAbsPctError}% | ${headlineSummaryB.pctWithin10}% | ${headlineSummaryB.pctWithin15}% | ${headlineSummaryB.extremeOutliers.length} | ${headlineSummaryB.meanPackageMape ?? "—"}% | ${headlineSummaryB.pctInP10P90}% | ${headlineSummaryB.medianP10P90WidthPct}% |`);
  lines.push("");
  if (headlineSummaryB.extremeOutliers.length > 0) {
    lines.push(
      `- **Outlier Ekstrem Config \`(b)\` (\`${headlineLabel}\`, >+40% atau <-30%):** ${headlineSummaryB.extremeOutliers.map((o) => `\`${o.id}\` (${o.rabSignedPctError > 0 ? "+" : ""}${o.rabSignedPctError}%)`).join(", ")}`,
    );
  } else {
    lines.push(`- **Outlier Ekstrem Config \`(b)\` (\`${headlineLabel}\`):** 0 kasus.`);
  }
  lines.push(`- **Rincian Skor Rubrik Config \`(b)\` (${rubricB.total}/100):** Katalog SE 47 = ${rubricB.catalogSe47}, IKK BPS 2025 = ${rubricB.bpsIkk2025}, IHPB BPS = ${rubricB.bpsIhpb}, Referensi Harga 2026-Q4 = ${rubricB.publishedRefs}, Takeoff QS & Korpus >90m² = ${rubricB.qsTakeoffAndCorpus}, Audit & Profil Komersial = ${rubricB.auditCommercial}.`);
  lines.push(`- **Tingkat Kepercayaan Tercapai:** **${tierStatus}** (Config \`(b)\`: uji ${configB.summary.uji.pctInP10P90}% dalam P10–P90, gabungan ${configB.summary.gabungan.pctInP10P90}%, lebar median ${configB.summary.gabungan.medianP10P90WidthPct}%).`);
  if (!t1Met) {
    lines.push("- **Gap Menuju Tier Lebih Tinggi:**");
    for (const c of top3Causes) lines.push(`  - ${c}`);
  }
  lines.push("");
  lines.push("### Ringkasan Lintas Split, Sub-grup Ukuran/Tahun, Jenis Dokumen & Penyesuaian IHPB BPS (`tahunHarga >= 2023`)");
  lines.push("");
  lines.push("| Kelompok | n | Median Selisih `(a)` | Median Selisih `(b)` | % ≤10% `(b)` | % ≤15% `(b)` | Outlier Ekstrem `(b)` | MAPE Paket `(b)` | n IHPB ≥2023 | Median `(b)` Terskala IHPB |");
  lines.push("|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|");
  const rowsTable: [string, GroupSummary, GroupSummary][] = [
    ...(CLI.mode === "full"
      ? ([["Split `uji` (headline)", configA.summary.uji, configB.summary.uji]] as [string, GroupSummary, GroupSummary][])
      : []),
    ["Split `kalibrasi`", configA.summary.kalibrasi, configB.summary.kalibrasi],
    ["Gabungan aktif", configA.summary.gabungan, configB.summary.gabungan],
    ...(CLI.mode === "full"
      ? ([
          ["`uji`: Luas `<= 45 m²` (`smallUpTo45`)", configA.summary.ujiSubgroups.smallUpTo45, configB.summary.ujiSubgroups.smallUpTo45],
          ["`uji`: Luas `<= 60 m²` (`smallUpTo60`)", configA.summary.ujiSubgroups.smallUpTo60, configB.summary.ujiSubgroups.smallUpTo60],
          ["`uji`: Luas `> 90 m²` (`over90m2`)", configA.summary.ujiSubgroups.over90m2, configB.summary.ujiSubgroups.over90m2],
          ["`uji`: Tahun `< 2023` (`pre2023`)", configA.summary.ujiSubgroups.pre2023, configB.summary.ujiSubgroups.pre2023],
          ["`uji`: Tahun `>= 2023` (`ihpb2023Plus`)", configA.summary.ujiSubgroups.ihpb2023Plus, configB.summary.ujiSubgroups.ihpb2023Plus],
        ] as [string, GroupSummary, GroupSummary][])
      : []),
    ["Gabungan: Luas `<= 45 m²`", configA.summary.smallUpTo45, configB.summary.smallUpTo45],
    ["Gabungan: Luas `<= 60 m²`", configA.summary.smallUpTo60, configB.summary.smallUpTo60],
    ["Gabungan: Luas `> 90 m²`", configA.summary.over90m2, configB.summary.over90m2],
    ["Gabungan: Tahun `< 2023`", configA.summary.pre2023, configB.summary.pre2023],
    ["Gabungan: Tahun `>= 2023`", configA.summary.ihpb2023Plus, configB.summary.ihpb2023Plus],
    ["Jenis `rab_ahsp`", configA.summary.byJenisDokumen.rab_ahsp, configB.summary.byJenisDokumen.rab_ahsp],
    ["Jenis `komparasi_rab_vs_aktual`", configA.summary.byJenisDokumen.komparasi_rab_vs_aktual, configB.summary.byJenisDokumen.komparasi_rab_vs_aktual],
    ["Jenis `rab_kontraktor`", configA.summary.byJenisDokumen.rab_kontraktor, configB.summary.byJenisDokumen.rab_kontraktor],
  ];
  for (const [label, a, b] of rowsTable) {
    lines.push(
      `| ${label} | ${a.n} | ${a.medianAbsPctError}% | ${b.medianAbsPctError}% | ${b.pctWithin10}% | ${b.pctWithin15}% | ${b.extremeOutliers.length} | ${b.meanPackageMape ?? "—"}% | ${b.ihpbEligibleN ?? 0} | ${b.ihpbAdjustedMedianAbsPctError !== null && b.ihpbAdjustedMedianAbsPctError !== undefined ? b.ihpbAdjustedMedianAbsPctError + "%" : "—"} |`,
    );
  }
  lines.push("");
  const pre2023Ids = activeCases
    .filter((c) => c.meta.tahunHarga < 2023)
    .map((c) => `\`${c.meta.id.split("-").slice(0, 2).join("-")}\``)
    .join(", ");
  lines.push(`> **Catatan IHPB BPS (acuan tunggal \`${UNIFIED_PRICE_REF_DATE}\`):** Penyesuaian waktu hanya dihitung secara resmi ke tanggal acuan seragam \`${UNIFIED_PRICE_REF_DATE}\` untuk kasus dengan \`tahunHarga >= 2023\` (dalam cakupan seri BPS IHPB basis \`2023=100\`, \`2026-11 = 113,49\`); dokumen tahun \`<= 2022\` (${pre2023Ids || "—"}) tidak diekstrapolasi dan dilaporkan terpisah pada baris \`Tahun < 2023\` secara mentah (\`raw\`).`);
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
  lines.push("");
  lines.push("## 6. Status Korpus Kontribusi (Terpisah dari Baseline Held-Out)");
  lines.push("");
  lines.push(
    `- **Manifes (\`data/korpus-kontribusi/manifest.json\`):** ${contributedCorpusReport.manifestExists ? `tersedia (\`updatedAt = ${contributedCorpusReport.manifestUpdatedAt ?? "—"}\`)` : "tidak ditemukan"} · **${contributedCorpusReport.activeTotal} kasus aktif** (${contributedCorpusReport.totalManifestRecords} total entri, ${contributedCorpusReport.filteredOutCount} tersaring).`,
  );
  lines.push(
    `- **\`rab_perencanaan\`:** ${contributedCorpusReport.byDocType.rab_perencanaan.total} aktif (**${contributedCorpusReport.byDocType.rab_perencanaan.kalibrasi} \`kalibrasi\`** / **${contributedCorpusReport.byDocType.rab_perencanaan.uji} \`uji\`**).`,
  );
  lines.push(
    `- **\`realisasi_lapangan\`:** ${contributedCorpusReport.byDocType.realisasi_lapangan.total} aktif (**${contributedCorpusReport.byDocType.realisasi_lapangan.kalibrasi} \`kalibrasi\`** / **${contributedCorpusReport.byDocType.realisasi_lapangan.uji} \`uji\`**).`,
  );
  lines.push(
    `- **Catatan isolasi (A2/A4/U5):** Kasus kontribusi dievaluasi terpisah (${contributedCorpusReport.evaluatedCount} kasus pada mode \`${contributedCorpusReport.evaluatedMode}\`) dan tidak pernah mengubah metrik headline mentah baseline maupun \`UJI-HASH.json\`.`,
  );

  fs.writeFileSync(path.join(OUT_DIR, "REPORT.md"), lines.join("\n"));

  if (CLI.mode === "full" && verifiedUjiManifest) {
    appendUjiLogRow({
      phase: CLI.ujiPhase!,
      ujiHash8: verifiedUjiManifest.combinedSha256.slice(0, 8),
      medianRawB: configB.summary.uji.medianAbsPctError,
      pct15RawB: configB.summary.uji.pctWithin15,
      p10p90CovB: configB.summary.uji.pctInP10P90,
      nonStructVolUji: payload.uji1Volume.nonStruktur.ujiMedianAbsPctDiff,
      structVolUji: payload.uji1Volume.strukturDanTanah.ujiMedianAbsPctDiff,
      reason: CLI.ujiReason!,
      allowRerun: CLI.allowRerun,
    });
    console.log(`UJI-LOG.md updated for phase=${CLI.ujiPhase}`);
  }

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
