/**
 * Deterministic RAB Upload Benchmark & Diff Analyzer (Fase U3).
 *
 * Compares a parsed & catalog-mapped user RAB against the deterministic Froyek
 * RAB engine without requiring corpus opt-in / ConsentRecord (Rule U1),
 * enforces U9 confirmation boundaries (unconfirmed medium/low-confidence rows
 * are excluded from automatic comparison and counted separately), and attaches
 * Rule U10 honest disclaimers.
 *
 * Zero external runtime dependencies.
 * Complies with Rules A3, A5/A7, U1, U9, U10.
 */

import {
  CONFIG,
  createBuildingModel,
  DEFAULT_SETTINGS,
  PACKAGE_LABELS,
} from "../data/config";
import {
  DEFAULT_MATERIAL_INDICES,
  DEFAULT_PUBLISHED_REFERENCES,
  DEFAULT_REGION_IKK,
} from "../data/priceDefaults";
import { defaultSpec } from "../data/spec";
import type {
  AppSettings,
  BoqItem,
  Catalog,
  Foundation,
  PriceReference,
  Project,
  RabResult,
  RegionIndexEntry,
  RoofType,
  Soil,
} from "../data/types";
import { applyCommercialProfile, COMMERCIAL_PROFILES } from "../engine/pricing";
import { computeRab } from "../engine/rab";
import { buildAutoRooms } from "../geometry/layout";
import { canonicalJsonStringify, sha256Hex } from "./sha256";
import type {
  ArithmeticIssue,
  ConfidenceBand,
  HonestDisclaimer,
  HonestDisclaimerSummary,
  ItemComparisonRow,
  ItemDiffRow,
  MappedRabRow,
  MappingResult,
  MissingInEngineItem,
  MissingInUserItem,
  PackageComparisonRow,
  ParsedRabDocument,
  RabDiffReport,
  TotalComparison,
  UnitPriceOutlier,
  UploadProjectParams,
  VolumeAnomaly,
} from "./types";

/* ============ Konstanta Status Kesiapan Jujur (Aturan U10) ============ */

export interface RabReadinessStatus {
  readinessScore: number;
  maxWithoutHumanGates: number;
  engineAccuracyLabel: "INDIKATIF" | "RAB DETAIL";
  fieldCalibrationTier: string;
  honestSummary: string;
}

export const CURRENT_RAB_READINESS_STATUS: RabReadinessStatus = {
  readinessScore: 76.54,
  maxWithoutHumanGates: 85,
  engineAccuracyLabel: "INDIKATIF",
  fieldCalibrationTier: "BELUM T1",
  honestSummary:
    "Selisih antara RAB unggahan pengguna dan hasil engine BUKAN bukti bahwa RAB pengguna salah. " +
    "Engine RAB Froyek saat ini berstatus INDIKATIF dengan skor kesiapan 76,54/100 " +
    "(batas maksimum 85/100 tanpa gerbang data realisasi lapangan manusia) dan status kalibrasi lapangan BELUM T1. " +
    "Gunakan hasil pembandingan ini sebagai pembanding indikatif untuk ditelaah bersama gambar kerja, spesifikasi material, kondisi tapak, dan harga pasar setempat.",
};

const UNIT_PRICE_OUTLIER_THRESHOLD = 0.35;
const VOLUME_ANOMALY_THRESHOLD = 0.35;
const DEFAULT_DETERMINISTIC_TIMESTAMP = "2026-12-01T00:00:00.000Z";

/* ============ Pembantu Numerik & Format Netral ============ */

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function formatRp(n: number): string {
  return `Rp ${Math.round(n).toLocaleString("id-ID")}`;
}

function formatScoreComma(score: number): string {
  return score.toFixed(2).replace(".", ",");
}

function slugifyId(text: string): string {
  const clean = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return clean || "proyek";
}

function resolveRowAmount(row: MappedRabRow): number {
  const sr = row.sourceRow;
  if (typeof sr.jumlah === "number" && Number.isFinite(sr.jumlah)) {
    return sr.jumlah;
  }
  if (
    typeof sr.volume === "number" &&
    Number.isFinite(sr.volume) &&
    typeof sr.hargaSatuan === "number" &&
    Number.isFinite(sr.hargaSatuan)
  ) {
    return round2(sr.volume * sr.hargaSatuan);
  }
  return 0;
}

function isRowConfirmedForComparison(row: MappedRabRow): boolean {
  if (row.excludedFromComparison) return false;
  if (row.workItemId === null) return false;
  return row.userConfirmed === true || (row.band === "tinggi" && !row.needsConfirmation);
}

/* ============ Pembentuk Proyek Pembanding ============ */

export interface BuildComparisonProjectOptions {
  id?: string;
  projectName?: string;
  timestamp?: string;
}

function resolvePpnEnabled(params: UploadProjectParams): boolean {
  if (params.ppnIncluded !== undefined) return params.ppnIncluded;
  if (params.ppnEnabled !== undefined) return params.ppnEnabled;
  if (params.commercialProfile && params.commercialProfile !== "kustom") {
    return COMMERCIAL_PROFILES[params.commercialProfile].ppnEnabled;
  }
  return true;
}

export function resolveComparisonSettings(
  params: UploadProjectParams,
  baseSettings: AppSettings = DEFAULT_SETTINGS,
): AppSettings {
  let effective: AppSettings = { ...baseSettings };

  if (params.commercialProfile && params.commercialProfile !== "kustom") {
    effective = applyCommercialProfile(effective, params.commercialProfile).settings;
  } else if (params.commercialProfile === "kustom") {
    effective.commercialProfile = "kustom";
  }

  if (params.overheadIncludedInUnitPrices === true) {
    effective.overheadMode = "dalam_harga";
  } else if (params.overheadIncludedInUnitPrices === false) {
    effective.overheadMode = "rekap";
  }

  if (params.overheadPercent !== undefined && Number.isFinite(params.overheadPercent)) {
    effective.overheadPercent = params.overheadPercent;
  }
  if (params.profitPercent !== undefined && Number.isFinite(params.profitPercent)) {
    effective.profitPercent = params.profitPercent;
  }
  if (params.ppnPercent !== undefined && Number.isFinite(params.ppnPercent)) {
    effective.ppnPercent = params.ppnPercent;
  }

  return effective;
}

export function buildComparisonProject(
  params: UploadProjectParams,
  options?: BuildComparisonProjectOptions,
): Project {
  const timestamp = options?.timestamp ?? DEFAULT_DETERMINISTIC_TIMESTAMP;
  const projectId =
    options?.id ??
    `cmp-${slugifyId(params.location)}-${Math.round(params.area)}m2-${Math.max(1, Math.round(params.floors))}lt`;
  const projectName =
    options?.projectName ??
    params.projectName ??
    `Pembanding ${params.location} ${Math.round(params.area)} m² (${Math.max(1, Math.round(params.floors))} Lt)`;

  const roofType: RoofType = params.roofType ?? "pelana";
  const soil: Soil = params.soil ?? "sedang";
  const foundation: Foundation =
    params.foundation ?? (soil === "buruk" ? "footplat" : "batu_kali");
  const area = Math.max(18, params.area);
  const floors = Math.max(1, Math.round(params.floors));

  const assumptions: Project["model"]["assumptions"] = {
    area: { source: "pengguna", confirmed: true, confidence: 0.9 },
    floors: { source: "pengguna", confirmed: true, confidence: 0.9 },
    finishing: { source: "pengguna", confirmed: true, confidence: 0.9 },
    location: { source: "pengguna", confirmed: true, confidence: 0.9 },
    roof: {
      source: params.roofType ? "pengguna" : "default_config",
      confirmed: Boolean(params.roofType),
      confidence: params.roofType ? 0.9 : 0.6,
    },
  };
  if (params.landArea !== undefined) {
    assumptions.landArea = { source: "pengguna", confirmed: true, confidence: 0.9 };
  }
  if (params.bedrooms !== undefined) {
    assumptions.bedrooms = { source: "pengguna", confirmed: true, confidence: 0.9 };
  }
  if (params.bathrooms !== undefined) {
    assumptions.bathrooms = { source: "pengguna", confirmed: true, confidence: 0.9 };
  }
  if (params.foundation !== undefined || params.soil !== undefined) {
    assumptions.foundation = { source: "pengguna", confirmed: true, confidence: 0.85 };
  }

  const baseModel = createBuildingModel({
    id: `${projectId}-model`,
    name: projectName,
    location: params.location,
    area,
    landArea: params.landArea,
    floors,
    bedrooms: params.bedrooms,
    bathrooms: params.bathrooms,
    finishing: params.finishing,
    roof: {
      type: roofType,
      pitch: roofType === "datar" ? 2 : 30,
      overhang: 0.6,
    },
    soil,
    foundation,
    carport: params.carport,
    siteScope: params.siteScope,
    created: timestamp,
    assumptions,
    structureConfirmed: false,
  });

  const model = {
    ...baseModel,
    updated: timestamp,
    rooms: buildAutoRooms(baseModel),
  };

  const ppnEnabled = resolvePpnEnabled(params);

  return {
    id: projectId,
    name: projectName,
    createdAt: timestamp,
    updatedAt: timestamp,
    status: "indikatif",
    archived: false,
    location: params.location,
    model,
    spec: defaultSpec(model),
    scope: {
      carport: model.carport,
      canopy: Boolean(params.siteScope?.kanopi),
      balcony: model.floors > 1,
      secondarySkin: false,
    },
    ppnEnabled,
    lastSavedAt: timestamp,
    stage: 1,
    answers: [],
  };
}

/* ============ Pemeriksaan Aritmetika Dokumen Unggahan ============ */

function inspectArithmeticIssues(
  parsed: ParsedRabDocument,
  params: UploadProjectParams,
): ArithmeticIssue[] {
  const issues: ArithmeticIssue[] = [];

  for (const row of parsed.rows) {
    if (row.kind !== "item") continue;
    const { volume, hargaSatuan, jumlah, uraian, rowIndex } = row;

    if (
      (volume !== undefined && volume < 0) ||
      (hargaSatuan !== undefined && hargaSatuan < 0) ||
      (jumlah !== undefined && jumlah < 0)
    ) {
      issues.push({
        rowIndex,
        kind: "negative_value",
        uraian,
        expectedValue: 0,
        declaredValue: jumlah ?? volume ?? hargaSatuan ?? 0,
        diff: jumlah ?? volume ?? hargaSatuan ?? 0,
        diffPercent: null,
        severity: "error",
        message: `Nilai negatif terdeteksi pada baris "${uraian}".`,
      });
      continue;
    }

    if (volume !== undefined && volume <= 0) {
      issues.push({
        rowIndex,
        kind: "zero_or_missing_qty",
        uraian,
        expectedValue: 0,
        declaredValue: volume,
        diff: 0,
        diffPercent: null,
        severity: "warning",
        message: `Volume bernilai nol (${volume}) pada baris "${uraian}".`,
      });
    }

    if (volume !== undefined && hargaSatuan !== undefined && jumlah !== undefined) {
      const expected = round2(volume * hargaSatuan);
      const diff = round2(jumlah - expected);
      const tolerance = Math.max(5, 0.01 * Math.abs(jumlah));
      if (Math.abs(diff) > tolerance) {
        const diffPercent =
          expected > 0 ? round2((diff / expected) * 100) : null;
        issues.push({
          rowIndex,
          kind: "line_mismatch",
          uraian,
          expectedValue: expected,
          declaredValue: jumlah,
          diff,
          diffPercent,
          severity:
            Math.abs(diff) > Math.max(1000, 0.05 * Math.abs(jumlah))
              ? "error"
              : "warning",
          message: `Selisih perkalian baris "${uraian}": ${volume} × ${formatRp(hargaSatuan)} = ${formatRp(expected)}, tertulis ${formatRp(jumlah)}.`,
        });
      }
    }
  }

  if (parsed.declaredSubtotal !== undefined && parsed.declaredSubtotal > 0) {
    const diff = round2(parsed.computedItemsSum - parsed.declaredSubtotal);
    const tolerance = Math.max(1000, 0.01 * Math.abs(parsed.declaredSubtotal));
    if (Math.abs(diff) > tolerance) {
      const diffPercent = round2((diff / parsed.declaredSubtotal) * 100);
      issues.push({
        rowIndex: 0,
        kind: "subtotal_mismatch",
        uraian: "Rekap Subtotal Item vs Subtotal Tercetak",
        expectedValue: round2(parsed.computedItemsSum),
        declaredValue: round2(parsed.declaredSubtotal),
        diff,
        diffPercent,
        severity: "warning",
        message:
          `Jumlah seluruh baris item terbaca (${formatRp(parsed.computedItemsSum)}) berbeda dari subtotal tercetak (${formatRp(parsed.declaredSubtotal)}) sebesar ${formatRp(Math.abs(diff))} (${Math.abs(diffPercent)}%). ` +
          `Dapat terjadi apabila sebagian paket/halaman berbentuk gambar atau rekap hanya memuat sebagian divisi.`,
      });
    }
  }

  // Pemeriksaan kewajaran PPN tercetak vs deklarasi/parameter
  const subtotalBase = parsed.declaredSubtotal ?? parsed.computedItemsSum;
  const overheadVal = parsed.declaredOverhead ?? 0;
  const ppnBase = subtotalBase + overheadVal;
  const expectedPpnRate = params.ppnPercent ?? 11;

  if (parsed.declaredPpn !== undefined) {
    if (params.ppnIncluded === false && parsed.declaredPpn > 0) {
      issues.push({
        rowIndex:
          parsed.summaries.find((s) => s.kind === "ppn")?.rowIndex ?? 0,
        kind: "ppn_mismatch",
        uraian: "PPN Tercetak vs Parameter Proyek",
        expectedValue: 0,
        declaredValue: round2(parsed.declaredPpn),
        diff: round2(parsed.declaredPpn),
        diffPercent: null,
        severity: "warning",
        message: `Dokumen mencantumkan PPN ${formatRp(parsed.declaredPpn)}, sedangkan parameter proyek disetel tanpa PPN.`,
      });
    } else if (ppnBase > 0 && params.ppnIncluded !== false) {
      const expectedPpn = round2((ppnBase * expectedPpnRate) / 100);
      const diff = round2(parsed.declaredPpn - expectedPpn);
      const tolerance = Math.max(1000, 0.02 * Math.max(expectedPpn, parsed.declaredPpn));
      const ppnSummary = parsed.summaries.find((s) => s.kind === "ppn");
      const labelRateMatch = ppnSummary?.label.match(/(\d+(?:[.,]\d+)?)\s*%/);
      const printedPct =
        ppnSummary?.percent ??
        (labelRateMatch ? Number(labelRateMatch[1].replace(",", ".")) : undefined);
      const actualPct = round2((parsed.declaredPpn / ppnBase) * 100);

      if (
        Math.abs(diff) > tolerance ||
        (printedPct !== undefined &&
          Number.isFinite(printedPct) &&
          Math.abs(printedPct - actualPct) > 0.5)
      ) {
        const diffPercent =
          expectedPpn > 0 ? round2((diff / expectedPpn) * 100) : null;
        issues.push({
          rowIndex: ppnSummary?.rowIndex ?? 0,
          kind: "ppn_mismatch",
          uraian: ppnSummary?.label ?? "PPN Tercetak vs Tarif Deklarasi",
          expectedValue: expectedPpn,
          declaredValue: round2(parsed.declaredPpn),
          diff,
          diffPercent,
          severity: "warning",
          message:
            printedPct !== undefined && Math.abs(printedPct - actualPct) > 0.5
              ? `PPN tercetak ${formatRp(parsed.declaredPpn)} setara ${actualPct}% dari dasar pajak (${formatRp(ppnBase)}), berbeda dari label/tarif ${printedPct}% (acuan ${expectedPpnRate}% = ${formatRp(expectedPpn)}).`
              : `PPN tercetak ${formatRp(parsed.declaredPpn)} (${actualPct}% dari dasar pajak) berbeda dari PPN ${expectedPpnRate}% (${formatRp(expectedPpn)}).`,
        });
      }
    }
  }

  if (
    parsed.declaredGrandTotal !== undefined &&
    parsed.declaredSubtotal !== undefined
  ) {
    const expectedGrand = round2(
      parsed.declaredSubtotal + (parsed.declaredOverhead ?? 0) + (parsed.declaredPpn ?? 0),
    );
    const diff = round2(parsed.declaredGrandTotal - expectedGrand);
    const tolerance = Math.max(1000, 0.01 * Math.abs(parsed.declaredGrandTotal));
    if (Math.abs(diff) > tolerance) {
      issues.push({
        rowIndex:
          parsed.summaries.find((s) => s.kind === "grand_total")?.rowIndex ?? 0,
        kind: "grand_total_mismatch",
        uraian: "Grand Total Tercetak vs Penjumlahan Komponen",
        expectedValue: expectedGrand,
        declaredValue: round2(parsed.declaredGrandTotal),
        diff,
        diffPercent: expectedGrand > 0 ? round2((diff / expectedGrand) * 100) : null,
        severity: "warning",
        message: `Grand total tercetak (${formatRp(parsed.declaredGrandTotal)}) berbeda dari Subtotal + O&P + PPN (${formatRp(expectedGrand)}).`,
      });
    }
  }

  return issues;
}

/* ============ Pemeriksaan Rasio Volume terhadap Luas Bangunan ============ */

function isUnreasonableAreaRatio(
  workItemId: string,
  satuan: string,
  volume: number,
  buildingArea: number,
  floors: number,
): string | null {
  if (satuan !== "m²" || buildingArea <= 0 || volume <= 0) return null;
  const ratio = volume / buildingArea;

  if (
    (workItemId === "lantai.keramik" || workItemId === "lantai.rabat_kerja") &&
    ratio > 2.5
  ) {
    return `Rasio volume lantai terhadap luas bangunan (${round2(ratio)}× luas bangunan ${buildingArea} m²) tampak tidak lazim tinggi.`;
  }
  if (workItemId.startsWith("plafon.") && ratio > 2.2) {
    return `Rasio volume plafon terhadap luas bangunan (${round2(ratio)}× luas bangunan ${buildingArea} m²) tampak tidak lazim tinggi.`;
  }
  if (
    (workItemId === "atap.penutup" || workItemId === "atap.rangka") &&
    ratio > (3.5 / Math.max(1, floors))
  ) {
    return `Rasio luas atap terhadap luas lantai dasar (${round2(ratio * floors)}×) tampak tidak lazim tinggi.`;
  }
  if (workItemId === "dinding.pasangan" && ratio > 8.0) {
    return `Rasio luas pasangan dinding terhadap luas bangunan (${round2(ratio)}×) tampak tidak lazim tinggi.`;
  }
  if (
    (workItemId === "dinding.plester" ||
      workItemId === "dinding.acian" ||
      workItemId === "cat.dinding" ||
      workItemId === "cat.dinding_eksterior") &&
    ratio > 16.0
  ) {
    return `Rasio luas plester/acian/cat dinding terhadap luas bangunan (${round2(ratio)}×) tampak tidak lazim tinggi.`;
  }
  return null;
}

/* ============ Orkestrator Utama Analisis Selisih RAB (U3) ============ */

export interface AnalyzeUploadedRabInput {
  uploadId: string;
  parsed: ParsedRabDocument;
  mapping: MappingResult;
  projectParams: UploadProjectParams;
  catalog: Catalog;
  settings?: AppSettings;
  priceRefs?: PriceReference[];
  regionIkk?: RegionIndexEntry[];
  readinessScore?: number;
  generatedAt?: string;
}

export interface AnalyzeUploadedRabOutput {
  comparisonProject: Project;
  engineRab: RabResult;
  report: RabDiffReport;
}

export function analyzeUploadedRab(
  input: AnalyzeUploadedRabInput,
): AnalyzeUploadedRabOutput {
  const generatedAt =
    input.generatedAt ??
    input.parsed.parsedAt ??
    DEFAULT_DETERMINISTIC_TIMESTAMP;

  const comparisonProject = buildComparisonProject(input.projectParams, {
    id: `cmp-${slugifyId(input.uploadId)}`,
    timestamp: generatedAt,
  });

  const effectiveSettings = resolveComparisonSettings(
    input.projectParams,
    input.settings ?? DEFAULT_SETTINGS,
  );

  const refTime = Date.parse(generatedAt);
  const referenceDate = Number.isFinite(refTime)
    ? new Date(refTime)
    : new Date(DEFAULT_DETERMINISTIC_TIMESTAMP);

  const engineRab = computeRab({
    model: comparisonProject.model,
    settings: effectiveSettings,
    catalog: input.catalog,
    spec: comparisonProject.spec,
    scope: comparisonProject.scope,
    ppnEnabled: comparisonProject.ppnEnabled,
    overrides: comparisonProject.boqOverrides,
    projectOverrides: comparisonProject.priceOverrides,
    extraItems: comparisonProject.extraItems,
    priceReferences: input.priceRefs ?? DEFAULT_PUBLISHED_REFERENCES,
    regionIkk: input.regionIkk ?? DEFAULT_REGION_IKK,
    materialIndices: DEFAULT_MATERIAL_INDICES,
    now: referenceDate,
  });

  // 1. Total Comparison
  const userSubtotal = round2(
    input.parsed.declaredSubtotal ?? input.parsed.computedItemsSum,
  );
  const userGrandTotal = round2(
    input.parsed.declaredGrandTotal !== undefined &&
      input.parsed.declaredGrandTotal > 0
      ? input.parsed.declaredGrandTotal
      : userSubtotal +
          (input.parsed.declaredOverhead ?? 0) +
          (input.parsed.declaredPpn ?? 0),
  );
  const userTotal = Math.round(userGrandTotal);
  const engineTotal = engineRab.total;
  const engineSubtotal = engineRab.subtotal;
  const engineP10 = engineRab.p10;
  const engineP90 = engineRab.p90;
  const totalDiffAmount = Math.round(userTotal - engineTotal);
  const totalDiffPercent =
    engineTotal > 0 ? round2(((userTotal - engineTotal) / engineTotal) * 100) : null;
  const withinP10P90 = userTotal >= engineP10 && userTotal <= engineP90;

  const totalComparison: TotalComparison = {
    userSubtotal,
    userTotal,
    engineSubtotal,
    engineTotal,
    engineP10,
    engineP90,
    diffRp: totalDiffAmount,
    diffPct: totalDiffPercent,
    withinP10P90,
  };

  // 2. Klasifikasi baris pemetaan sesuai Aturan U9
  const confirmedRows: MappedRabRow[] = [];
  const unconfirmedRows: MappedRabRow[] = [];
  let unconfirmedMappingCount = 0;

  for (const row of input.mapping.rows) {
    if (row.needsConfirmation && !row.userConfirmed) {
      unconfirmedMappingCount++;
      unconfirmedRows.push(row);
    }
    if (isRowConfirmedForComparison(row)) {
      confirmedRows.push(row);
    }
  }

  // Indeks item engine aktif (amount > 0)
  const engineItemsById = new Map<string, BoqItem>();
  const engineCountByPkg = new Map<string, number>();
  for (const item of engineRab.items) {
    if (item.amount > 0) {
      engineItemsById.set(item.workItemId, item);
      engineCountByPkg.set(
        item.packageKey,
        (engineCountByPkg.get(item.packageKey) ?? 0) + 1,
      );
    }
  }
  const engineAmountByPkg = new Map<string, number>();
  for (const pkg of engineRab.packages) {
    engineAmountByPkg.set(pkg.key, pkg.amount);
  }

  // 3. Agregasi Paket (HANYA baris terkonfirmasi — Aturan U9)
  const userAmountByPkg = new Map<string, number>();
  const userCountByPkg = new Map<string, number>();
  let confirmedUserTotalAmount = 0;

  for (const row of confirmedRows) {
    const pkgKey = row.paket ?? "lainnya";
    const amt = resolveRowAmount(row);
    userAmountByPkg.set(pkgKey, (userAmountByPkg.get(pkgKey) ?? 0) + amt);
    userCountByPkg.set(pkgKey, (userCountByPkg.get(pkgKey) ?? 0) + 1);
    confirmedUserTotalAmount += amt;
  }

  const unconfirmedAmountByPkg = new Map<string, number>();
  const unconfirmedCountByPkg = new Map<string, number>();
  for (const row of unconfirmedRows) {
    const pkgKey = row.paket;
    if (!pkgKey) continue;
    unconfirmedAmountByPkg.set(
      pkgKey,
      (unconfirmedAmountByPkg.get(pkgKey) ?? 0) + resolveRowAmount(row),
    );
    unconfirmedCountByPkg.set(
      pkgKey,
      (unconfirmedCountByPkg.get(pkgKey) ?? 0) + 1,
    );
  }

  const allPackageKeys = new Set<string>([
    ...userAmountByPkg.keys(),
    ...engineAmountByPkg.keys(),
  ]);
  const packageOrder = Object.keys(PACKAGE_LABELS);
  const sortedPackageKeys = [...allPackageKeys].sort((a, b) => {
    const ia = packageOrder.indexOf(a);
    const ib = packageOrder.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b);
  });

  const packageComparisons: PackageComparisonRow[] = sortedPackageKeys.map((pkgKey) => {
    const uploadedAmount = Math.round(userAmountByPkg.get(pkgKey) ?? 0);
    const benchmarkAmount = Math.round(engineAmountByPkg.get(pkgKey) ?? 0);
    const diffAmount = Math.round(uploadedAmount - benchmarkAmount);
    const diffPercent =
      benchmarkAmount > 0
        ? round2(((uploadedAmount - benchmarkAmount) / benchmarkAmount) * 100)
        : null;
    const uploadedSharePercent =
      confirmedUserTotalAmount > 0
        ? round2((uploadedAmount / confirmedUserTotalAmount) * 100)
        : 0;
    const benchmarkSharePercent =
      engineSubtotal > 0 ? round2((benchmarkAmount / engineSubtotal) * 100) : 0;

    let status: PackageComparisonRow["status"];
    if (uploadedAmount > 0 && benchmarkAmount === 0) status = "hanya_unggahan";
    else if (uploadedAmount === 0 && benchmarkAmount > 0) status = "hanya_acuan";
    else if (diffPercent !== null && Math.abs(diffPercent) <= 15) status = "sejalan";
    else if (diffAmount > 0) status = "lebih_tinggi";
    else status = "lebih_rendah";

    return {
      paket: pkgKey,
      packageKey: pkgKey,
      paketLabel: PACKAGE_LABELS[pkgKey] ?? pkgKey,
      uploadedAmount,
      userAmount: uploadedAmount,
      benchmarkAmount,
      engineAmount: benchmarkAmount,
      diffAmount,
      diffRp: diffAmount,
      diffPercent,
      diffPct: diffPercent,
      uploadedSharePercent,
      benchmarkSharePercent,
      uploadedItemCount: userCountByPkg.get(pkgKey) ?? 0,
      benchmarkItemCount: engineCountByPkg.get(pkgKey) ?? 0,
      unmappedAmountInPackage: Math.round(unconfirmedAmountByPkg.get(pkgKey) ?? 0),
      unconfirmedCountInPackage: unconfirmedCountByPkg.get(pkgKey) ?? 0,
      status,
    };
  });

  // 4. Agregasi Perbandingan Per workItemId (HANYA baris terkonfirmasi)
  const confirmedByWorkItem = new Map<string, MappedRabRow[]>();
  for (const row of confirmedRows) {
    if (!row.workItemId) continue;
    const bucket = confirmedByWorkItem.get(row.workItemId);
    if (bucket) bucket.push(row);
    else confirmedByWorkItem.set(row.workItemId, [row]);
  }

  const workItemMeta = new Map(
    input.catalog.workItems.map((w) => [w.id, w]),
  );

  const itemComparisons: ItemComparisonRow[] = [];
  const itemDiffs: ItemDiffRow[] = [];
  const unitPriceOutliers: UnitPriceOutlier[] = [];
  const volumeAnomalies: VolumeAnomaly[] = [];
  const seenZeroVolRows = new Set<number>();

  const sortedWorkItemIds = [...confirmedByWorkItem.keys()].sort();
  for (const workItemId of sortedWorkItemIds) {
    const groupRows = confirmedByWorkItem.get(workItemId)!;
    const catalogItem = workItemMeta.get(workItemId);
    const engineItem = engineItemsById.get(workItemId);

    let userAmountRaw = 0;
    let userVolumeRaw = 0;
    let compatibleVolumeSum = 0;
    let hasCompatibleVolume = false;
    let anyUnitMismatch = false;
    let anyUserConfirmed = false;
    let weightedConfSum = 0;
    let rawConfSum = 0;
    let unitPriceSumFallback = 0;
    let unitPriceCountFallback = 0;
    const rowIndices: number[] = [];

    for (const r of groupRows) {
      rowIndices.push(r.rowIndex);
      const amt = resolveRowAmount(r);
      userAmountRaw += amt;
      if (r.userConfirmed) anyUserConfirmed = true;
      if (r.unitMismatch) anyUnitMismatch = true;
      weightedConfSum += r.confidence * Math.max(1, amt);
      rawConfSum += Math.max(1, amt);

      const vol = r.sourceRow.volume;
      if (vol !== undefined && Number.isFinite(vol)) {
        if (vol <= 0 && !seenZeroVolRows.has(r.rowIndex)) {
          seenZeroVolRows.add(r.rowIndex);
          volumeAnomalies.push({
            rowIndex: r.rowIndex,
            workItemId,
            paket: r.paket ?? catalogItem?.paket ?? "lainnya",
            uraian: r.sourceRow.uraian,
            satuan: r.sourceRow.satuan ?? catalogItem?.satuan ?? "",
            uploadedVolume: vol,
            benchmarkVolume: engineItem?.volume ?? 0,
            ratio: 0,
            diffPercent: -100,
            direction: "rendah",
            severity: "warning",
            reason: `Volume unggahan pada baris "${r.sourceRow.uraian}" bernilai ${vol} (<= 0).`,
          });
        }
        const factor = r.unitConversionFactor ?? 1;
        userVolumeRaw += vol * factor;
        if (!r.unitMismatch) {
          compatibleVolumeSum += vol * factor;
          hasCompatibleVolume = true;
        }
      }

      if (r.sourceRow.hargaSatuan !== undefined && Number.isFinite(r.sourceRow.hargaSatuan)) {
        unitPriceSumFallback += r.sourceRow.hargaSatuan;
        unitPriceCountFallback++;
      }
    }

    const userAmount = Math.round(userAmountRaw);
    const userVolume = round3(
      hasCompatibleVolume ? compatibleVolumeSum : userVolumeRaw,
    );
    const userUnitPrice =
      userVolume > 0
        ? Math.round(userAmountRaw / userVolume)
        : unitPriceCountFallback > 0
          ? Math.round(unitPriceSumFallback / unitPriceCountFallback)
          : 0;

    const engineVolume = engineItem?.volume ?? 0;
    const engineUnitPrice = engineItem?.unitPrice ?? 0;
    const engineAmount = engineItem?.amount ?? 0;
    const diffRp = Math.round(userAmount - engineAmount);
    const diffPct =
      engineAmount > 0
        ? round2(((userAmount - engineAmount) / engineAmount) * 100)
        : null;
    const unitPriceRatio =
      engineUnitPrice > 0 && userUnitPrice > 0
        ? round3(userUnitPrice / engineUnitPrice)
        : null;
    const volumeRatio =
      engineVolume > 0 && userVolume > 0
        ? round3(userVolume / engineVolume)
        : null;
    const confidence = round3(rawConfSum > 0 ? weightedConfSum / rawConfSum : 0);

    let confidenceBand: ConfidenceBand = "tinggi";
    if (!anyUserConfirmed && groupRows.length > 0) {
      confidenceBand = groupRows[0].band;
    }

    let status: ItemComparisonRow["status"];
    if (!engineItem || engineAmount <= 0) status = "hanya_unggahan";
    else if (diffPct !== null && Math.abs(diffPct) <= 15) status = "sesuai";
    else if (diffRp > 0) status = "lebih_mahal";
    else status = "lebih_murah";

    const paket =
      engineItem?.packageKey ??
      catalogItem?.paket ??
      groupRows[0]?.paket ??
      "lainnya";
    const uraian =
      catalogItem?.uraian ??
      engineItem?.uraian ??
      groupRows[0]?.matchedUraian ??
      groupRows[0]?.sourceRow.uraian ??
      workItemId;
    const satuan =
      catalogItem?.satuan ??
      engineItem?.satuan ??
      groupRows[0]?.matchedSatuan ??
      groupRows[0]?.sourceRow.satuan ??
      "";

    const compRow: ItemComparisonRow = {
      workItemId,
      paket,
      uraian,
      satuan,
      uploadedRowIndex: rowIndices[0],
      uploadedVolume: userVolume,
      userVolume,
      uploadedUnitPrice: userUnitPrice,
      userUnitPrice,
      uploadedAmount: userAmount,
      userAmount,
      benchmarkVolume: engineVolume,
      engineVolume,
      benchmarkUnitPrice: engineUnitPrice,
      engineUnitPrice,
      benchmarkAmount: engineAmount,
      engineAmount,
      diffAmount: diffRp,
      diffRp,
      diffPercent: diffPct,
      diffPct,
      unitPriceRatio,
      volumeRatio,
      confidence,
      confidenceBand,
      userConfirmed: anyUserConfirmed,
      unitMismatch: anyUnitMismatch,
      rowIndices,
      status,
    };

    itemComparisons.push(compRow);
    itemDiffs.push(compRow);

    // Pemeriksaan outlier harga satuan per baris terkonfirmasi (tanpa unitMismatch)
    if (engineItem && engineUnitPrice > 0) {
      for (const r of groupRows) {
        if (r.unitMismatch) continue;
        const factor = r.unitConversionFactor ?? 1;
        const rowVol = r.sourceRow.volume;
        const rawUnitPrice =
          r.sourceRow.hargaSatuan !== undefined && Number.isFinite(r.sourceRow.hargaSatuan)
            ? r.sourceRow.hargaSatuan
            : rowVol && rowVol > 0
              ? resolveRowAmount(r) / rowVol
              : undefined;
        if (rawUnitPrice === undefined || rawUnitPrice <= 0) continue;

        const normalizedUserUnitPrice = Math.round(rawUnitPrice / factor);
        const absDev =
          Math.abs(normalizedUserUnitPrice - engineUnitPrice) / engineUnitPrice;
        if (absDev >= UNIT_PRICE_OUTLIER_THRESHOLD) {
          const isAbove = normalizedUserUnitPrice >= engineUnitPrice;
          const label = isAbove ? "di_atas_referensi" : "di_bawah_referensi";
          const pct = round2(
            ((normalizedUserUnitPrice - engineUnitPrice) / engineUnitPrice) * 100,
          );
          unitPriceOutliers.push({
            rowIndex: r.rowIndex,
            workItemId,
            paket,
            uraian: r.sourceRow.uraian,
            satuan: r.sourceRow.satuan ?? satuan,
            uploadedUnitPrice: normalizedUserUnitPrice,
            benchmarkUnitPrice: engineUnitPrice,
            ratio: round3(normalizedUserUnitPrice / engineUnitPrice),
            diffPercent: pct,
            direction: isAbove ? "tinggi" : "rendah",
            label,
            severity:
              absDev >= 1.0 ? "critical" : absDev >= 0.5 ? "warning" : "info",
            reason:
              `Harga satuan pada "${r.sourceRow.uraian}" (${formatRp(normalizedUserUnitPrice)}/${r.sourceRow.satuan ?? satuan}) ` +
              `berada ${Math.abs(pct)}% ${isAbove ? "di atas" : "di bawah"} referensi indikatif engine (${formatRp(engineUnitPrice)}/${engineItem.satuan}); ` +
              `dapat mencerminkan pilihan mutu material, merek, metode kerja, atau kondisi pasar lokal.`,
          });
        }
      }
    }

    // Pemeriksaan anomali volume agregat per workItemId (deviasi >= 35% atau rasio luas tak wajar)
    if (!anyUnitMismatch && userVolume > 0) {
      const areaNote = isUnreasonableAreaRatio(
        workItemId,
        satuan,
        userVolume,
        input.projectParams.area,
        input.projectParams.floors,
      );
      if (engineItem && engineVolume > 0) {
        const absVolDev = Math.abs(userVolume - engineVolume) / engineVolume;
        if (absVolDev >= VOLUME_ANOMALY_THRESHOLD || areaNote !== null) {
          const isAbove = userVolume >= engineVolume;
          const pct = round2(((userVolume - engineVolume) / engineVolume) * 100);
          volumeAnomalies.push({
            rowIndex: rowIndices[0],
            workItemId,
            paket,
            uraian,
            satuan,
            uploadedVolume: userVolume,
            benchmarkVolume: engineVolume,
            ratio: round3(userVolume / engineVolume),
            diffPercent: pct,
            direction: isAbove ? "tinggi" : "rendah",
            severity:
              absVolDev >= 1.0 || areaNote !== null
                ? "critical"
                : absVolDev >= 0.5
                  ? "warning"
                  : "info",
            reason:
              areaNote ??
              `Volume agregat "${uraian}" (${userVolume} ${satuan}) berbeda ${Math.abs(pct)}% dari taksiran geometri indikatif engine (${engineVolume} ${engineItem.satuan}); ` +
                `dapat disebabkan perbedaan denah, bukaan, rasio dinding, atau lingkup pekerjaan.`,
          });
        }
      } else if (areaNote !== null) {
        volumeAnomalies.push({
          rowIndex: rowIndices[0],
          workItemId,
          paket,
          uraian,
          satuan,
          uploadedVolume: userVolume,
          benchmarkVolume: 0,
          ratio: 0,
          diffPercent: 0,
          direction: "tinggi",
          severity: "warning",
          reason: areaNote,
        });
      }
    }
  }

  // 5. Missing Items: missingInEngine & missingInUser
  const missingInEngine: MissingInEngineItem[] = [];
  for (const row of input.mapping.rows) {
    const amt = Math.round(resolveRowAmount(row));
    if (row.workItemId === null) {
      missingInEngine.push({
        rowIndex: row.rowIndex,
        workItemId: null,
        paket: row.paket ?? row.sourceRow.paketHint ?? null,
        uraian: row.sourceRow.uraian,
        satuan: row.sourceRow.satuan,
        volume: row.sourceRow.volume,
        unitPrice: row.sourceRow.hargaSatuan,
        amount: amt,
        band: row.band,
        needsConfirmation: row.needsConfirmation,
        userConfirmed: row.userConfirmed,
        reason: "tidak_terpetakan",
      });
      itemDiffs.push({
        workItemId: null,
        paket: row.paket ?? row.sourceRow.paketHint ?? "lainnya",
        uraian: row.sourceRow.uraian,
        satuan: row.sourceRow.satuan ?? "",
        uploadedRowIndex: row.rowIndex,
        uploadedVolume: row.sourceRow.volume,
        uploadedUnitPrice: row.sourceRow.hargaSatuan,
        uploadedAmount: amt,
        benchmarkAmount: 0,
        diffAmount: amt,
        diffPercent: null,
        confidenceBand: row.band,
        status: "tidak_terpetakan",
      });
      continue;
    }

    if (row.needsConfirmation && !row.userConfirmed) {
      missingInEngine.push({
        rowIndex: row.rowIndex,
        workItemId: row.workItemId,
        paket: row.paket,
        uraian: row.sourceRow.uraian,
        satuan: row.sourceRow.satuan,
        volume: row.sourceRow.volume,
        unitPrice: row.sourceRow.hargaSatuan,
        amount: amt,
        band: row.band,
        needsConfirmation: row.needsConfirmation,
        userConfirmed: row.userConfirmed,
        reason: "menunggu_konfirmasi",
      });
      continue;
    }

    if (!row.excludedFromComparison && !engineItemsById.has(row.workItemId)) {
      missingInEngine.push({
        rowIndex: row.rowIndex,
        workItemId: row.workItemId,
        paket: row.paket,
        uraian: row.sourceRow.uraian,
        satuan: row.sourceRow.satuan,
        volume: row.sourceRow.volume,
        unitPrice: row.sourceRow.hargaSatuan,
        amount: amt,
        band: row.band,
        needsConfirmation: row.needsConfirmation,
        userConfirmed: row.userConfirmed,
        reason: "tidak_aktif_di_engine",
      });
    }
  }

  const missingInUser: MissingInUserItem[] = [];
  for (const engineItem of engineRab.items) {
    if (engineItem.amount <= 0) continue;
    if (!confirmedByWorkItem.has(engineItem.workItemId)) {
      missingInUser.push({
        workItemId: engineItem.workItemId,
        paket: engineItem.packageKey,
        paketLabel: engineItem.packageLabel,
        uraian: engineItem.uraian,
        satuan: engineItem.satuan,
        engineVolume: engineItem.volume,
        engineUnitPrice: engineItem.unitPrice,
        engineAmount: engineItem.amount,
      });
      itemDiffs.push({
        workItemId: engineItem.workItemId,
        paket: engineItem.packageKey,
        uraian: engineItem.uraian,
        satuan: engineItem.satuan,
        uploadedAmount: 0,
        benchmarkVolume: engineItem.volume,
        benchmarkUnitPrice: engineItem.unitPrice,
        benchmarkAmount: engineItem.amount,
        diffAmount: -engineItem.amount,
        diffPercent: -100,
        confidenceBand: "unmapped",
        status: "tidak_ada_di_unggahan",
      });
    }
  }

  // 6. Pemeriksaan Aritmetika Dokumen
  const arithmeticIssues = inspectArithmeticIssues(input.parsed, input.projectParams);

  // 7. Penafian Kejujuran (Aturan U10)
  const readinessScore =
    input.readinessScore ?? CURRENT_RAB_READINESS_STATUS.readinessScore;
  const readinessFormatted = formatScoreComma(readinessScore);
  const honestDisclaimer: HonestDisclaimerSummary = {
    notProofUserWrong: true,
    readinessScore,
    maxWithoutHumanGates: CURRENT_RAB_READINESS_STATUS.maxWithoutHumanGates,
    engineLabel: "INDIKATIF",
    fieldCalibrationTier: CURRENT_RAB_READINESS_STATUS.fieldCalibrationTier,
    text:
      `Selisih antara RAB unggahan pengguna dan keluaran engine BUKAN bukti RAB pengguna salah. ` +
      `Engine RAB Froyek saat ini berstatus INDIKATIF dengan skor kesiapan ${readinessFormatted}/100 ` +
      `(batas maksimum ${CURRENT_RAB_READINESS_STATUS.maxWithoutHumanGates}/100 tanpa gerbang kalibrasi lapangan manusia) ` +
      `dan tingkat kalibrasi lapangan ${CURRENT_RAB_READINESS_STATUS.fieldCalibrationTier}. ` +
      `Perbedaan dapat bersumber dari spesifikasi bahan, desain arsitektur/struktur, metode pelaksanaan, atau harga pasar setempat.`,
  };

  const disclaimers: HonestDisclaimer[] = [
    {
      code: "ENGINE_INDIKATIF_U10",
      severity: "info",
      title: "Acuan Indikatif — Selisih Bukan Bukti RAB Salah",
      message: honestDisclaimer.text,
      basis: `Aturan U10 · Audit RAB-92 (${readinessFormatted}/100) · ${CURRENT_RAB_READINESS_STATUS.fieldCalibrationTier}`,
    },
  ];

  if (unconfirmedMappingCount > 0) {
    disclaimers.push({
      code: "UNCONFIRMED_MAPPING_U9",
      severity: "warning",
      title: "Ada Item Menunggu Konfirmasi Pengguna",
      message:
        `Sebanyak ${unconfirmedMappingCount} baris berkeyakinan sedang/rendah atau belum terpetakan tidak dimasukkan secara otomatis ke pembandingan paket dan item. ` +
        `Konfirmasi manual diperlukan agar baris tersebut masuk ke pembandingan.`,
      basis: "Aturan U9 (konfirmasi wajib)",
    });
  }

  if (arithmeticIssues.some((iss) => iss.kind === "subtotal_mismatch")) {
    disclaimers.push({
      code: "SUBTOTAL_MISMATCH_NOTE",
      severity: "warning",
      title: "Selisih Jumlah Rincian Item vs Subtotal Tercetak",
      message:
        `Total penjumlahan rincian item terbaca (${formatRp(input.parsed.computedItemsSum)}) berbeda dari subtotal tercetak (${formatRp(userSubtotal)}). ` +
        `Pastikan seluruh paket pada dokumen (termasuk halaman tabel berbasis gambar, jika ada) sudah terbaca sebelum menafsirkan selisih total.`,
      basis: "Pemeriksaan aritmetika dokumen",
    });
  }

  if (unitPriceOutliers.length > 0 || volumeAnomalies.length > 0) {
    disclaimers.push({
      code: "LOCAL_SPEC_MARKET_VARIANCE",
      severity: "info",
      title: "Deviasi Harga Satuan / Volume Bersifat Informatif",
      message:
        `Ditemukan ${unitPriceOutliers.length} deviasi harga satuan (>= 35% dari acuan) dan ${volumeAnomalies.length} perbedaan volume (>= 35% atau rasio khusus). ` +
        `Deviasi tersebut merupakan sinyal tinjauan, bukan penilaian salah/benar.`,
      basis: "Aturan U10 (pelabelan netral)",
    });
  }

  const reportIdSeed = canonicalJsonStringify({
    uploadId: input.uploadId,
    documentId: input.parsed.id,
    fileSha256: input.parsed.fileSha256,
    generatedAt,
    params: input.projectParams,
    confirmedRowIndices: confirmedRows.map((r) => `${r.rowIndex}:${r.workItemId}`),
  });
  const reportId = `rep-${sha256Hex(reportIdSeed).slice(0, 16)}`;

  const report: RabDiffReport = {
    id: reportId,
    documentId: input.parsed.id,
    generatedAt,
    params: input.projectParams,
    benchmarkLabel: engineRab.label,
    benchmarkEngineVersion: CONFIG.version,
    readinessScore,
    unconfirmedMappingCount,
    uploadedSubtotal: userSubtotal,
    uploadedGrandTotal: userGrandTotal,
    uploadedPerM2: Math.round(userTotal / Math.max(1, input.projectParams.area)),
    benchmarkSubtotal: engineSubtotal,
    benchmarkTotal: engineTotal,
    benchmarkP10: engineP10,
    benchmarkP90: engineP90,
    benchmarkPerM2: engineRab.perM2,
    totalDiffAmount,
    totalDiffPercent,
    withinP10P90,
    mappingCoverageByValue: input.mapping.metrics.coverageByValue,
    totalComparison,
    packageDiffs: packageComparisons,
    packageComparisons,
    itemDiffs,
    itemComparisons,
    missingItems: {
      missingInEngine,
      missingInUser,
    },
    unitPriceOutliers,
    volumeAnomalies,
    arithmeticIssues,
    disclaimers,
    honestDisclaimer,
  };

  return {
    comparisonProject,
    engineRab,
    report,
  };
}
