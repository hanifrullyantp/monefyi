/**
 * Validator Otomatis, Deteksi Duplikat, Split Hash Deterministik, Moderasi &
 * Laporan Cakupan Korpus RAB (Fase U5 Bagian 1).
 *
 * Mematuhi Aturan U3 (antrean kandidat tidak langsung aktif, pencabutan instan),
 * U4 (split deterministik berbasis SHA-256 ditetapkan sebelum evaluasi dan bersifat immutable),
 * dan U6 (gerbang Zero-PII wajib lulus sebelum aktivasi).
 *
 * Zero external runtime dependencies.
 */

import type { Finishing } from "../data/types";
import { coarsenLocationToKabKota, detectPiiLeaks } from "./anonymizer";
import { isConsentActiveForCorpus, revokeConsent } from "./consent";
import { canonicalJsonStringify, sha256Hex } from "./sha256";
import type {
  AnonymizedRabCandidate,
  AnonymizedRabItem,
  ConsentRecord,
  ConsentTier,
  CorpusAuditLogEntry,
  CorpusCandidateRecord,
  CorpusCoverageReport,
  CorpusDocType,
  UploadLifecycleStatus,
  ValidationCheckResult,
  ValidationReport,
} from "./types";
import { normalizeUnit } from "./units";

export const SPLIT_HASH_PREFIX = "froyek-rab-split-v1:";
export const UJI_SPLIT_MOD_THRESHOLD = 35;

export const MIN_COST_PER_M2_IDR = 1_000_000;
export const MAX_COST_PER_M2_IDR = 25_000_000;
export const NEAR_DUPLICATE_ITEM_OVERLAP_MIN = 0.95;
export const NEAR_DUPLICATE_TOTAL_DIFF_MAX_RATIO = 0.02;
export const NEAR_DUPLICATE_AREA_DIFF_MAX_M2 = 2;
export const ARITHMETIC_ITEMS_VS_TOTAL_MAX_DIFF_RATIO = 0.25;
export const DEFAULT_MIN_SAMPLES_PER_REGION = 5;

export interface BenchmarkMetaLike {
  id: string;
  status?: string;
  lokasi: string;
  provinsi?: string;
  tahunHarga?: number;
  luasBangunanM2: number;
  lantai?: number;
  finishingSetara?: string;
  jenisDokumen?: string;
  split?: "kalibrasi" | "uji";
}

export interface BenchmarkBoqLike {
  totalRabAhsp?: number;
  totalAktualKontraktor?: number;
  rekapPaket?: Array<{
    paketAsli?: string;
    paketEngine?: string;
    jumlahRab?: number;
    jumlahAktual?: number;
  }>;
  items?: Array<{
    paket?: string;
    item?: string;
    satuan?: string;
    volume?: number;
    hargaSatuan?: number;
    jumlah?: number;
    workItemId?: string | null;
  }>;
  volumes?: Array<{
    uraian?: string;
    satuan?: string;
    volume?: number;
    workItemEngine?: string | null;
  }>;
}

export type DuplicateTargetInput =
  | CorpusCandidateRecord
  | { caseId: string; anonymized: AnonymizedRabCandidate }
  | AnonymizedRabCandidate
  | { meta: BenchmarkMetaLike; boq: BenchmarkBoqLike };

export interface DuplicateDetectionResult {
  isDuplicate: boolean;
  duplicateOfCaseId: string | null;
  reason: string | null;
}

export interface ValidateCandidateOptions {
  existingRecords?: DuplicateTargetInput[];
  nowIso?: string;
}

export interface CreateCorpusCandidateInput {
  id?: string;
  sessionId: string;
  documentId: string;
  fileSha256?: string;
  anonymized: AnonymizedRabCandidate;
  consent: ConsentRecord;
  actor?: string;
  existingRecords?: DuplicateTargetInput[];
  nowIso?: string;
}

export interface CreateCorpusCandidateResult {
  record: CorpusCandidateRecord;
  auditEntry: CorpusAuditLogEntry;
  auditEntries: CorpusAuditLogEntry[];
}

export interface ModerateCorpusCandidateDecision {
  approve: boolean;
  adminId: string;
  note: string;
  nowIso?: string;
}

export interface ModerateCorpusCandidateResult {
  record: CorpusCandidateRecord;
  auditEntry: CorpusAuditLogEntry;
}

export interface RevokeCorpusCandidateResult {
  record: CorpusCandidateRecord;
  auditEntry: CorpusAuditLogEntry;
}

function roundTo1(value: number): number {
  return Math.round(value * 10) / 10;
}

function roundTo2(value: number): number {
  return Math.round(value * 100) / 100;
}

function roundTotalThousands(value: number): number {
  return Math.round(value / 1000) * 1000;
}

function normalizeLocationForFingerprint(raw: string): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed || /tidak\s+diketahui/i.test(trimmed)) {
    return "tidak diketahui";
  }
  const coarsened = coarsenLocationToKabKota(trimmed);
  if (
    coarsened.lokasiKabKota &&
    coarsened.lokasiKabKota !== "Kabupaten/Kota Tidak Diketahui"
  ) {
    return coarsened.lokasiKabKota.toLowerCase().replace(/\s+/g, " ").trim();
  }
  return trimmed
    .toLowerCase()
    .replace(/[.,;:/()-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractAreaM2(candidate: AnonymizedRabCandidate): number {
  if (Number.isFinite(candidate.luasBangunanM2)) {
    return candidate.luasBangunanM2;
  }
  return Number.isFinite(candidate.areaM2) ? candidate.areaM2 : 0;
}

function extractTotalRab(candidate: AnonymizedRabCandidate): number {
  if (Number.isFinite(candidate.totalRab)) {
    return candidate.totalRab;
  }
  return Number.isFinite(candidate.totalAmount) ? candidate.totalAmount : 0;
}

function isBenchmarkInput(
  entry: DuplicateTargetInput,
): entry is { meta: BenchmarkMetaLike; boq: BenchmarkBoqLike } {
  return (
    typeof entry === "object" &&
    entry !== null &&
    "meta" in entry &&
    "boq" in entry
  );
}

function isAnonymizedWrapper(
  entry: DuplicateTargetInput,
): entry is { caseId: string; anonymized: AnonymizedRabCandidate } {
  return (
    typeof entry === "object" &&
    entry !== null &&
    "anonymized" in entry &&
    entry.anonymized !== undefined
  );
}

/**
 * Mengonversi kasus baseline (`data/benchmark/rab-nyata/<id>/meta.json` & `boq.json`)
 * menjadi bentuk `AnonymizedRabCandidate` agar fingerprint dan item overlap dapat
 * dibandingkan langsung dengan kandidat unggahan pengguna untuk deteksi duplikat.
 */
export function benchmarkToCandidateForDedup(
  meta: BenchmarkMetaLike,
  boq: BenchmarkBoqLike,
): AnonymizedRabCandidate {
  const loc = coarsenLocationToKabKota(meta.lokasi, meta.provinsi);
  const totalRab = Number(boq.totalRabAhsp ?? boq.totalAktualKontraktor ?? 0);
  const areaM2 = Number(meta.luasBangunanM2 ?? 0);
  const floors = Number(meta.lantai ?? 1);

  const rekapPaket: Record<string, number> = {};
  for (const row of boq.rekapPaket ?? []) {
    const key = (row.paketEngine ?? row.paketAsli ?? "lainnya").trim();
    const val = Number(row.jumlahRab ?? row.jumlahAktual ?? 0);
    if (key && Number.isFinite(val)) {
      rekapPaket[key] = (rekapPaket[key] ?? 0) + val;
    }
  }

  let items: AnonymizedRabItem[] = [];
  if (boq.items && boq.items.length > 0) {
    items = boq.items.map((it) => ({
      workItemId: it.workItemId ?? null,
      paket: (it.paket ?? "lainnya").trim() || "lainnya",
      uraianRedacted: (it.item ?? "").trim(),
      satuan: normalizeUnit(it.satuan ?? "") || "ls",
      volume: Number(it.volume ?? 0),
      unitPrice: Number(it.hargaSatuan ?? 0),
      amount: Number(it.jumlah ?? 0),
      confidenceBand: "tinggi",
    }));
  } else if (boq.volumes && boq.volumes.length > 0) {
    items = boq.volumes.map((v) => ({
      workItemId: v.workItemEngine ?? null,
      paket: "lainnya",
      uraianRedacted: (v.uraian ?? "").trim(),
      satuan: normalizeUnit(v.satuan ?? "") || "ls",
      volume: Number(v.volume ?? 0),
      unitPrice: 0,
      amount: 0,
      confidenceBand: "tinggi",
    }));
  }

  const finishingRaw = meta.finishingSetara;
  const finishing: Finishing =
    finishingRaw === "standar" ||
    finishingRaw === "menengah" ||
    finishingRaw === "premium"
      ? finishingRaw
      : finishingRaw === "mewah"
        ? "premium"
        : "standar";

  const docType: CorpusDocType =
    meta.jenisDokumen === "realisasi_lapangan"
      ? "realisasi_lapangan"
      : "rab_perencanaan";

  return {
    caseId: meta.id,
    candidateHash: sha256Hex(canonicalJsonStringify({ id: meta.id, totalRab })),
    contentFingerprint: "",
    sourceFileSha256: "",
    docType,
    lokasiKabKota: loc.lokasiKabKota,
    provinsi: loc.provinsi,
    regionProvince: loc.provinsi,
    regionCity: loc.lokasiKabKota,
    areaBand: areaM2 <= 45 ? "<=45m2" : areaM2 <= 90 ? "46-90m2" : ">90m2",
    luasBangunanM2: areaM2,
    areaM2,
    floors,
    finishing,
    year: Number(meta.tahunHarga ?? 2025),
    totalRab,
    totalAmount: totalRab,
    perM2: areaM2 > 0 ? Math.round(totalRab / areaM2) : 0,
    rekapPaket,
    perPaket: rekapPaket,
    items,
    mappingCoverageByValue: 1,
    arithmeticIssueCount: 0,
    anonymizedAt: "2026-12-07T00:00:00.000Z",
  };
}

/**
 * Menetapkan split deterministik (`uji` ~35% / `kalibrasi` ~65%) berbasis SHA-256
 * dari `caseId`. Harus dipanggil SAAT pembuatan kandidat SEBELUM evaluasi engine (Aturan U4).
 */
export function assignDeterministicSplit(caseId: string): {
  split: "kalibrasi" | "uji";
  splitHash: string;
} {
  if (!caseId || !caseId.trim()) {
    throw new Error("caseId wajib diisi untuk penetapan split deterministik.");
  }
  const splitHash = sha256Hex(SPLIT_HASH_PREFIX + caseId);
  const bucket = Number.parseInt(splitHash.slice(0, 8), 16) % 100;
  const split: "kalibrasi" | "uji" =
    bucket < UJI_SPLIT_MOD_THRESHOLD ? "uji" : "kalibrasi";
  return { split, splitHash };
}

/**
 * Menghitung fingerprint kanonik kandidat RAB teranonimisasi untuk deteksi duplikat.
 */
export function computeCandidateFingerprint(
  candidate: AnonymizedRabCandidate,
): string {
  const lokasiKabKota = normalizeLocationForFingerprint(
    candidate.lokasiKabKota || candidate.regionCity || "",
  );
  const luasBangunanM2 = roundTo1(extractAreaM2(candidate));
  const floors = Number.isFinite(candidate.floors)
    ? Math.round(candidate.floors)
    : 0;
  const totalRab = roundTotalThousands(extractTotalRab(candidate));

  const itemWorkIds = (candidate.items ?? [])
    .map((item) => {
      const workId = (item.workItemId ?? "").trim().toLowerCase();
      const unit = normalizeUnit(item.satuan ?? "");
      const vol = roundTo2(
        Number.isFinite(item.volume) ? item.volume : 0,
      ).toFixed(2);
      return `${workId}|${unit}|${vol}`;
    })
    .sort();

  return sha256Hex(
    canonicalJsonStringify({
      lokasiKabKota,
      luasBangunanM2,
      floors,
      totalRab,
      itemWorkIds,
    }),
  );
}

function buildItemOverlapToken(item: AnonymizedRabItem): string {
  const unit = normalizeUnit(item.satuan ?? "");
  const workId = (item.workItemId ?? "").trim().toLowerCase();
  if (workId) {
    return `${workId}|${unit}`;
  }
  const normalizedUraian = (item.uraianRedacted ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
  return `unmapped:${normalizedUraian}|${unit}`;
}

function computeItemOverlap(
  itemsA: AnonymizedRabItem[],
  itemsB: AnonymizedRabItem[],
): number {
  if (itemsA.length === 0 || itemsB.length === 0) {
    return 0;
  }

  const freqA = new Map<string, number>();
  for (const item of itemsA) {
    const key = buildItemOverlapToken(item);
    freqA.set(key, (freqA.get(key) ?? 0) + 1);
  }

  const freqB = new Map<string, number>();
  for (const item of itemsB) {
    const key = buildItemOverlapToken(item);
    freqB.set(key, (freqB.get(key) ?? 0) + 1);
  }

  let intersection = 0;
  for (const [key, countA] of freqA.entries()) {
    const countB = freqB.get(key) ?? 0;
    if (countB > 0) {
      intersection += Math.min(countA, countB);
    }
  }

  const denom = Math.max(itemsA.length, itemsB.length);
  return denom > 0 ? intersection / denom : 0;
}

function unwrapDuplicateTarget(entry: DuplicateTargetInput): {
  caseId: string;
  anonymized: AnonymizedRabCandidate;
} {
  if (isBenchmarkInput(entry)) {
    return {
      caseId: entry.meta.id,
      anonymized: benchmarkToCandidateForDedup(entry.meta, entry.boq),
    };
  }
  if (isAnonymizedWrapper(entry)) {
    return {
      caseId: entry.caseId || entry.anonymized.caseId,
      anonymized: entry.anonymized,
    };
  }
  return {
    caseId: entry.caseId,
    anonymized: entry,
  };
}

/**
 * Mendeteksi duplikat identik (fingerprint kanonik sama) maupun near-duplicate
 * (lokasi Kab/Kota sama + overlap item >= 95% + selisih total <= 2% + selisih luas <= 2 m²).
 */
export function detectDuplicateCandidate(
  candidate: AnonymizedRabCandidate,
  existingCandidatesOrBenchmarks: DuplicateTargetInput[],
): DuplicateDetectionResult {
  if (
    !existingCandidatesOrBenchmarks ||
    existingCandidatesOrBenchmarks.length === 0
  ) {
    return { isDuplicate: false, duplicateOfCaseId: null, reason: null };
  }

  const fpA = computeCandidateFingerprint(candidate);
  const locA = normalizeLocationForFingerprint(
    candidate.lokasiKabKota || candidate.regionCity || "",
  );
  const areaA = extractAreaM2(candidate);
  const totalA = extractTotalRab(candidate);
  const itemsA = candidate.items ?? [];

  for (const entry of existingCandidatesOrBenchmarks) {
    const { caseId: otherCaseId, anonymized: other } =
      unwrapDuplicateTarget(entry);
    if (!otherCaseId || otherCaseId === candidate.caseId) {
      continue;
    }

    const fpB = computeCandidateFingerprint(other);
    if (fpA === fpB) {
      return {
        isDuplicate: true,
        duplicateOfCaseId: otherCaseId,
        reason: `Duplikat identik dengan kasus ${otherCaseId} (fingerprint ${fpA.slice(0, 12)})`,
      };
    }

    const locB = normalizeLocationForFingerprint(
      other.lokasiKabKota || other.regionCity || "",
    );
    const sameLocation =
      Boolean(locA) && locA !== "tidak diketahui" && locA === locB;
    if (!sameLocation) {
      continue;
    }

    const areaB = extractAreaM2(other);
    const areaDiff = Math.abs(areaA - areaB);
    if (!Number.isFinite(areaDiff) || areaDiff > NEAR_DUPLICATE_AREA_DIFF_MAX_M2) {
      continue;
    }

    const totalB = extractTotalRab(other);
    const maxTotal = Math.max(totalA, totalB);
    if (!Number.isFinite(totalA) || !Number.isFinite(totalB) || maxTotal <= 0) {
      continue;
    }
    const totalDiffRatio = Math.abs(totalA - totalB) / maxTotal;
    if (totalDiffRatio > NEAR_DUPLICATE_TOTAL_DIFF_MAX_RATIO) {
      continue;
    }

    const overlap = computeItemOverlap(itemsA, other.items ?? []);
    if (overlap >= NEAR_DUPLICATE_ITEM_OVERLAP_MIN) {
      return {
        isDuplicate: true,
        duplicateOfCaseId: otherCaseId,
        reason: `Near-duplicate dengan kasus ${otherCaseId} (overlap item ${(overlap * 100).toFixed(1)}%, selisih total ${(totalDiffRatio * 100).toFixed(2)}%, selisih luas ${areaDiff.toFixed(1)} m²)`,
      };
    }
  }

  return { isDuplicate: false, duplicateOfCaseId: null, reason: null };
}

function countDistinctPackages(candidate: AnonymizedRabCandidate): number {
  const keys = new Set<string>();
  for (const [paket, amount] of Object.entries(candidate.rekapPaket ?? {})) {
    const norm = paket.trim().toLowerCase();
    if (norm && norm !== "lainnya" && Number.isFinite(amount) && amount > 0) {
      keys.add(norm);
    }
  }
  for (const item of candidate.items ?? []) {
    const norm = (item.paket ?? "").trim().toLowerCase();
    if (norm && norm !== "lainnya") {
      keys.add(norm);
    }
  }
  return keys.size;
}

function hasInvalidOrNegativeNumbers(candidate: AnonymizedRabCandidate): boolean {
  const scalars = [
    candidate.luasBangunanM2,
    candidate.areaM2,
    candidate.floors,
    candidate.year,
    candidate.totalRab,
    candidate.totalAmount,
    candidate.perM2,
    candidate.mappingCoverageByValue,
    candidate.arithmeticIssueCount,
  ];
  for (const num of scalars) {
    if (!Number.isFinite(num) || num < 0) {
      return true;
    }
  }

  for (const amount of Object.values(candidate.rekapPaket ?? {})) {
    if (!Number.isFinite(amount) || amount < 0) {
      return true;
    }
  }

  for (const item of candidate.items ?? []) {
    if (
      !Number.isFinite(item.volume) ||
      item.volume < 0 ||
      !Number.isFinite(item.unitPrice) ||
      item.unitPrice < 0 ||
      !Number.isFinite(item.amount) ||
      item.amount < 0
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Menjalankan pemeriksaan kelayakan otomatis atas kandidat korpus teranonimisasi.
 */
export function validateCorpusCandidate(
  candidate: AnonymizedRabCandidate,
  options?: ValidateCandidateOptions,
): ValidationReport {
  const validatedAt = options?.nowIso ?? new Date().toISOString();
  const checks: ValidationCheckResult[] = [];

  // 1. CONSISTENCY_ITEMS
  const itemCount = (candidate.items ?? []).length;
  const paketCount = countDistinctPackages(candidate);
  const consistencyPassed = itemCount >= 5 || paketCount >= 4;
  checks.push({
    code: "CONSISTENCY_ITEMS",
    name: "Kelengkapan Item / Paket Pekerjaan",
    passed: consistencyPassed,
    severity: "blocker",
    metricValue: `${itemCount} item / ${paketCount} paket`,
    threshold: ">= 5 item atau >= 4 paket",
    message: consistencyPassed
      ? `Konsistensi item terpenuhi (${itemCount} item, ${paketCount} paket).`
      : `Item/paket terlalu sedikit (${itemCount} item, ${paketCount} paket; minimal 5 item atau 4 paket).`,
  });

  // 2. ARITHMETIC_CLEAN
  const hasBadNumber = hasInvalidOrNegativeNumbers(candidate);
  const totalRab = extractTotalRab(candidate);
  const itemsSum = (candidate.items ?? []).reduce(
    (sum, item) => sum + (Number.isFinite(item.amount) ? item.amount : 0),
    0,
  );
  const hasPositiveTotal = Number.isFinite(totalRab) && totalRab > 0;
  let itemsVsTotalRatio = 0;
  let itemsVsTotalOk = true;
  if (itemCount > 0 && hasPositiveTotal) {
    if (itemsSum <= 0) {
      itemsVsTotalOk = false;
      itemsVsTotalRatio = 1;
    } else {
      itemsVsTotalRatio =
        Math.abs(totalRab - itemsSum) / Math.max(totalRab, itemsSum);
      itemsVsTotalOk =
        itemsVsTotalRatio <= ARITHMETIC_ITEMS_VS_TOTAL_MAX_DIFF_RATIO;
    }
  }
  const arithmeticPassed =
    !hasBadNumber &&
    hasPositiveTotal &&
    candidate.arithmeticIssueCount === 0 &&
    itemsVsTotalOk;
  checks.push({
    code: "ARITHMETIC_CLEAN",
    name: "Kebersihan Aritmetika RAB",
    passed: arithmeticPassed,
    severity: "blocker",
    metricValue: `issues=${candidate.arithmeticIssueCount}, diff=${(itemsVsTotalRatio * 100).toFixed(1)}%`,
    threshold: "issues=0, diff<=25%, tanpa NaN/negatif",
    message: arithmeticPassed
      ? `Aritmetika bersih (0 isu, selisih Σitems vs total ${(itemsVsTotalRatio * 100).toFixed(1)}%).`
      : hasBadNumber || !hasPositiveTotal
        ? "Terdapat nilai tidak valid (NaN, negatif, atau totalRab <= 0)."
        : candidate.arithmeticIssueCount > 0
          ? `Terdapat ${candidate.arithmeticIssueCount} ketidakkonsistenan aritmetika.`
          : `Selisih Σitems (${Math.round(itemsSum)}) terhadap totalRab (${Math.round(totalRab)}) sebesar ${(itemsVsTotalRatio * 100).toFixed(1)}% melebihi batas 25%.`,
  });

  // 3. METADATA_COMPLETE
  const lokasi = (candidate.lokasiKabKota ?? "").trim();
  const provinsi = (candidate.provinsi ?? "").trim();
  const area = extractAreaM2(candidate);
  const floors = candidate.floors;
  const year = candidate.year;
  const docType = candidate.docType;

  const missingMetadataReasons: string[] = [];
  if (!lokasi || /tidak\s+diketahui/i.test(lokasi)) {
    missingMetadataReasons.push("lokasiKabKota kosong/tidak diketahui");
  }
  if (!provinsi || /tidak\s+diketahui/i.test(provinsi)) {
    missingMetadataReasons.push("provinsi kosong/tidak diketahui");
  }
  if (!Number.isFinite(year) || year < 2018 || year > 2030) {
    missingMetadataReasons.push(`year=${year} di luar 2018..2030`);
  }
  if (!Number.isFinite(area) || area < 18 || area > 1000) {
    missingMetadataReasons.push(`luasBangunanM2=${area} di luar 18..1000`);
  }
  if (
    !Number.isFinite(floors) ||
    !Number.isInteger(floors) ||
    floors < 1 ||
    floors > 4
  ) {
    missingMetadataReasons.push(`floors=${floors} di luar 1..4`);
  }
  if (docType !== "rab_perencanaan" && docType !== "realisasi_lapangan") {
    missingMetadataReasons.push(`docType=${String(docType)} tidak valid`);
  }

  const metadataPassed = missingMetadataReasons.length === 0;
  checks.push({
    code: "METADATA_COMPLETE",
    name: "Kelengkapan Metadata Lokasi & Bangunan",
    passed: metadataPassed,
    severity: "blocker",
    metricValue: `${lokasi || "-"} | ${area}m2 | ${floors}lt | ${year}`,
    threshold: "Kab/Kota+Prov valid, 2018..2030, 18..1000m2, 1..4lt",
    message: metadataPassed
      ? `Metadata lengkap (${lokasi}, ${provinsi}, ${area} m², ${floors} lt, ${year}).`
      : `Metadata tidak lengkap/valid: ${missingMetadataReasons.join("; ")}.`,
  });

  // 4. COST_PER_M2_RANGE
  const perM2 = area > 0 && Number.isFinite(totalRab) ? totalRab / area : 0;
  const costRangePassed =
    Number.isFinite(perM2) &&
    perM2 >= MIN_COST_PER_M2_IDR &&
    perM2 <= MAX_COST_PER_M2_IDR;
  checks.push({
    code: "COST_PER_M2_RANGE",
    name: "Kewajaran Biaya per m²",
    passed: costRangePassed,
    severity: "blocker",
    metricValue: Math.round(perM2),
    threshold: `${MIN_COST_PER_M2_IDR}..${MAX_COST_PER_M2_IDR}`,
    message: costRangePassed
      ? `Biaya/m² wajar (Rp ${Math.round(perM2).toLocaleString("id-ID")}/m²).`
      : `Biaya/m² tidak wajar (Rp ${Math.round(perM2).toLocaleString("id-ID")}/m²; rentang wajar Rp 1.000.000–Rp 25.000.000/m²).`,
  });

  // 5. ZERO_PII_GATE
  const piiLeaks = detectPiiLeaks(candidate);
  const zeroPiiPassed = piiLeaks.length === 0;
  checks.push({
    code: "ZERO_PII_GATE",
    name: "Gerbang Bebas PII (Zero-PII Gate)",
    passed: zeroPiiPassed,
    severity: "blocker",
    metricValue: piiLeaks.length,
    threshold: 0,
    message: zeroPiiPassed
      ? "Zero-PII Gate lulus (0 kebocoran PII terdeteksi)."
      : `Zero-PII Gate gagal: terdeteksi ${piiLeaks.length} potensi kebocoran PII (${piiLeaks
          .slice(0, 3)
          .map((l) => l.category)
          .join(", ")}).`,
  });

  // 6. NO_DUPLICATE
  const dupResult = detectDuplicateCandidate(
    candidate,
    options?.existingRecords ?? [],
  );
  const noDuplicatePassed = !dupResult.isDuplicate;
  checks.push({
    code: "NO_DUPLICATE",
    name: "Deteksi Duplikat Korpus",
    passed: noDuplicatePassed,
    severity: "blocker",
    metricValue: dupResult.duplicateOfCaseId ?? "unik",
    threshold: "unik",
    message: noDuplicatePassed
      ? "Kandidat unik (tidak duplikat terhadap kandidat maupun baseline)."
      : dupResult.reason ??
        `Terdeteksi duplikat terhadap ${dupResult.duplicateOfCaseId}.`,
  });

  const blockerCount = checks.filter(
    (c) => c.severity === "blocker" && !c.passed,
  ).length;
  const warningCount = checks.filter(
    (c) => c.severity === "warning" && !c.passed,
  ).length;
  const eligible = blockerCount === 0;

  return {
    candidateId: candidate.caseId,
    validatedAt,
    eligible,
    recommendedStatus: eligible ? "tervalidasi" : "ditolak",
    checks,
    blockerCount,
    warningCount,
  };
}

/**
 * Membuat kandidat korpus baru:
 * 1) Menetapkan `assignedSplit` secara deterministik SEBELUM evaluasi engine (Aturan U4).
 * 2) Memulai status di `"kandidat"` (tidak pernah langsung `"aktif"` — Aturan U3).
 * 3) Menjalankan `validateCorpusCandidate` -> transisi otomatis ke `"tervalidasi"` jika lolos,
 *    atau `"ditolak"` jika gagal blocker.
 * 4) Menghasilkan entri audit log.
 */
export function createCorpusCandidate(
  input: CreateCorpusCandidateInput,
): CreateCorpusCandidateResult {
  const caseId = input.anonymized.caseId?.trim();
  if (!caseId) {
    throw new Error(
      "anonymized.caseId wajib diisi untuk membuat kandidat korpus.",
    );
  }
  if (!input.sessionId?.trim()) {
    throw new Error("sessionId wajib diisi untuk membuat kandidat korpus.");
  }
  if (!input.documentId?.trim()) {
    throw new Error("documentId wajib diisi untuk membuat kandidat korpus.");
  }

  const nowIso = input.nowIso ?? new Date().toISOString();
  const actor = input.actor?.trim() || input.consent.userId || "system";

  // Aturan U4: Penetapan split deterministik WAJIB sebelum evaluasi apa pun.
  const { split: assignedSplit, splitHash } = assignDeterministicSplit(caseId);
  const splitAssignedBeforeEval = true;

  const contentFingerprint = computeCandidateFingerprint(input.anonymized);
  const recordId = input.id?.trim() || `cand_${caseId}`;

  // Status awal selalu "kandidat" (U3: tidak pernah langsung "aktif").
  const initialStatus: UploadLifecycleStatus = "kandidat";

  const submittedEntry: CorpusAuditLogEntry = {
    id: `audit_${recordId}_submitted_${nowIso}`,
    timestamp: nowIso,
    actor,
    action: "submitted_candidate",
    targetId: recordId,
    fromStatus: "terproses",
    toStatus: initialStatus,
    detail: `Kandidat ${caseId} didaftarkan dengan split deterministik "${assignedSplit}" (hash=${splitHash.slice(0, 12)}) sebelum evaluasi.`,
    payloadHash: contentFingerprint,
  };

  const dupResult = detectDuplicateCandidate(
    input.anonymized,
    input.existingRecords ?? [],
  );

  const validation = validateCorpusCandidate(input.anonymized, {
    existingRecords: input.existingRecords,
    nowIso,
  });

  const finalStatus: UploadLifecycleStatus = validation.eligible
    ? "tervalidasi"
    : "ditolak";
  const failedBlockers = validation.checks.filter(
    (c) => c.severity === "blocker" && !c.passed,
  );
  const rejectionReason =
    failedBlockers.length > 0
      ? failedBlockers.map((c) => `${c.code}: ${c.message}`).join("; ")
      : undefined;

  const record: CorpusCandidateRecord = {
    id: recordId,
    caseId,
    sessionId: input.sessionId,
    documentId: input.documentId,
    fileSha256: input.fileSha256 ?? input.anonymized.sourceFileSha256,
    candidateHash: input.anonymized.candidateHash,
    contentFingerprint,
    assignedSplit,
    splitHash,
    splitAssignedBeforeEval,
    duplicateOfCaseId: dupResult.duplicateOfCaseId,
    status: finalStatus,
    docType: input.anonymized.docType,
    consent: input.consent,
    anonymized: input.anonymized,
    validation,
    createdAt: nowIso,
    updatedAt: nowIso,
    ...(validation.eligible
      ? {}
      : {
          rejectedAt: nowIso,
          rejectionReason,
        }),
    moderatedBy: null,
    moderationNote: null,
    moderatedAt: null,
  };

  const validatedEntry: CorpusAuditLogEntry = {
    id: `audit_${recordId}_${validation.eligible ? "validated" : "rejected"}_${nowIso}`,
    timestamp: nowIso,
    actor: "validator_otomatis",
    action: validation.eligible ? "validated" : "rejected",
    targetId: recordId,
    fromStatus: initialStatus,
    toStatus: finalStatus,
    detail: validation.eligible
      ? `Validasi otomatis lulus (${validation.checks.length}/${validation.checks.length} gerbang). Menunggu moderasi admin sebelum aktif.`
      : `Validasi otomatis menolak kandidat: ${rejectionReason}`,
    payloadHash: contentFingerprint,
  };

  return {
    record,
    auditEntry: validatedEntry,
    auditEntries: [submittedEntry, validatedEntry],
  };
}

/**
 * Moderasi admin terhadap kandidat korpus:
 * - Menolak perubahan `assignedSplit` (Aturan U4: immutable).
 * - Menolak aktivasi apabila validasi belum lulus, terdeteksi PII leak, atau consent tidak aktif.
 * - Mewajibkan catatan minimal 5 karakter saat menolak (`approve === false`).
 */
export function moderateCorpusCandidate(
  record: CorpusCandidateRecord,
  decision: ModerateCorpusCandidateDecision,
  attemptedSplitOverride?: "kalibrasi" | "uji",
): ModerateCorpusCandidateResult {
  if (
    attemptedSplitOverride &&
    attemptedSplitOverride !== record.assignedSplit
  ) {
    throw new Error(
      "Aturan U4: assignedSplit bersifat immutable dan tidak dapat diubah",
    );
  }

  const expectedSplit = assignDeterministicSplit(record.caseId);
  if (
    record.assignedSplit !== expectedSplit.split ||
    record.splitHash !== expectedSplit.splitHash
  ) {
    throw new Error(
      "Aturan U4: assignedSplit bersifat immutable dan tidak cocok dengan hash deterministik caseId",
    );
  }

  const adminId = decision.adminId?.trim();
  if (!adminId) {
    throw new Error("adminId wajib diisi saat melakukan moderasi kandidat.");
  }

  const nowIso = decision.nowIso ?? new Date().toISOString();
  const trimmedNote = (decision.note ?? "").trim();

  if (decision.approve) {
    if (record.status === "dicabut") {
      throw new Error(
        "Aktivasi ditolak: kandidat telah dicabut oleh pemilik data (Aturan U3).",
      );
    }
    if (!record.validation.eligible) {
      throw new Error(
        `Aktivasi ditolak: kandidat belum memenuhi seluruh gerbang validasi (${record.validation.blockerCount} blocker gagal).`,
      );
    }
    const leaks = detectPiiLeaks(record.anonymized);
    if (leaks.length > 0) {
      throw new Error(
        `Aktivasi ditolak oleh Zero-PII Gate: masih terdeteksi ${leaks.length} potensi PII.`,
      );
    }
    if (!isConsentActiveForCorpus(record.consent)) {
      throw new Error(
        "Aktivasi ditolak: persetujuan opt-in korpus tidak aktif atau telah dicabut.",
      );
    }

    const updated: CorpusCandidateRecord = {
      ...record,
      status: "aktif",
      activatedAt: nowIso,
      rejectedAt: undefined,
      rejectionReason: undefined,
      moderatedBy: adminId,
      moderationNote: trimmedNote || "Disetujui untuk korpus aktif",
      moderatedAt: nowIso,
      updatedAt: nowIso,
    };

    const auditEntry: CorpusAuditLogEntry = {
      id: `audit_${record.id}_activated_${nowIso}`,
      timestamp: nowIso,
      actor: adminId,
      action: "activated",
      targetId: record.id,
      fromStatus: record.status,
      toStatus: "aktif",
      detail: trimmedNote
        ? `Kandidat ${record.caseId} diaktifkan ke korpus (split=${record.assignedSplit}). Catatan: ${trimmedNote}`
        : `Kandidat ${record.caseId} diaktifkan ke korpus (split=${record.assignedSplit}).`,
      payloadHash: record.contentFingerprint,
    };

    return { record: updated, auditEntry };
  }

  if (trimmedNote.length < 5) {
    throw new Error(
      "Penolakan moderasi wajib disertai catatan minimal 5 karakter.",
    );
  }

  const updated: CorpusCandidateRecord = {
    ...record,
    status: "ditolak",
    activatedAt: undefined,
    rejectedAt: nowIso,
    rejectionReason: trimmedNote,
    moderatedBy: adminId,
    moderationNote: trimmedNote,
    moderatedAt: nowIso,
    updatedAt: nowIso,
  };

  const auditEntry: CorpusAuditLogEntry = {
    id: `audit_${record.id}_rejected_${nowIso}`,
    timestamp: nowIso,
    actor: adminId,
    action: "rejected",
    targetId: record.id,
    fromStatus: record.status,
    toStatus: "ditolak",
    detail: `Kandidat ${record.caseId} ditolak admin (${adminId}): ${trimmedNote}`,
    payloadHash: record.contentFingerprint,
  };

  return { record: updated, auditEntry };
}

/**
 * Mencabut persetujuan kandidat korpus secara seketika (Aturan U3):
 * memanggil `revokeConsent`, mengubah status menjadi `"dicabut"`, dan mencatat audit log.
 */
export function revokeCorpusCandidate(
  record: CorpusCandidateRecord,
  reason?: string,
  nowIso: string = new Date().toISOString(),
): RevokeCorpusCandidateResult {
  const revokedConsent = revokeConsent(record.consent, reason, nowIso);
  const updated: CorpusCandidateRecord = {
    ...record,
    status: "dicabut",
    consent: revokedConsent,
    revokedAt: nowIso,
    activatedAt: undefined,
    updatedAt: nowIso,
  };

  const auditEntry: CorpusAuditLogEntry = {
    id: `audit_${record.id}_revoked_${nowIso}`,
    timestamp: nowIso,
    actor: record.consent.userId,
    action: "consent_revoked",
    targetId: record.id,
    fromStatus: record.status,
    toStatus: "dicabut",
    detail:
      revokedConsent.revocationReason ??
      "Persetujuan dicabut oleh pemilik data.",
    payloadHash: record.contentFingerprint,
  };

  return { record: updated, auditEntry };
}

/**
 * Mengembalikan HANYA kandidat yang benar-benar layak dan aktif di korpus:
 * - `status === "aktif"`
 * - `validation.eligible === true`
 * - `isConsentActiveForCorpus(consent) === true`
 * - `detectPiiLeaks(anonymized).length === 0`
 * - `assignedSplit === assignDeterministicSplit(caseId).split`
 */
export function getActiveCorpusCandidates(
  records: CorpusCandidateRecord[],
): CorpusCandidateRecord[] {
  return records.filter((record) => {
    if (record.status !== "aktif") return false;
    if (!record.validation?.eligible) return false;
    if (!isConsentActiveForCorpus(record.consent)) return false;
    if (!record.caseId?.trim()) return false;
    if (detectPiiLeaks(record.anonymized).length > 0) return false;
    const expectedSplit = assignDeterministicSplit(record.caseId).split;
    if (record.assignedSplit !== expectedSplit) return false;
    return true;
  });
}

function classifyAreaBucket(
  areaM2: number,
): "<=45m2" | "46-90m2" | ">90m2" {
  if (areaM2 <= 45) return "<=45m2";
  if (areaM2 <= 90) return "46-90m2";
  return ">90m2";
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Menyusun laporan cakupan korpus atas seluruh kandidat & korpus aktif.
 */
export function buildCorpusCoverageReport(
  records: CorpusCandidateRecord[],
  minPerRegion: number = DEFAULT_MIN_SAMPLES_PER_REGION,
  nowIso: string = new Date().toISOString(),
): CorpusCoverageReport {
  const threshold = Math.max(1, Math.floor(minPerRegion));
  const activeRecords = getActiveCorpusCandidates(records);

  const byStatus: Record<UploadLifecycleStatus, number> = {
    unggahan: 0,
    terproses: 0,
    kandidat: 0,
    tervalidasi: 0,
    aktif: 0,
    ditolak: 0,
    dicabut: 0,
  };
  const byConsentTier: Record<ConsentTier, number> = {
    private_only: 0,
    internal_calibration: 0,
    internal_plus_aggregate: 0,
  };

  for (const record of records) {
    byStatus[record.status] = (byStatus[record.status] ?? 0) + 1;
    const tier = record.consent?.tier ?? "private_only";
    byConsentTier[tier] = (byConsentTier[tier] ?? 0) + 1;
  }

  const byDocType: Record<CorpusDocType, number> = {
    rab_perencanaan: 0,
    realisasi_lapangan: 0,
  };
  const byRegion: Record<string, number> = {};
  const byFinishing: Partial<Record<Finishing, number>> = {};
  const byAreaClass: Record<"<=45m2" | "46-90m2" | ">90m2", number> = {
    "<=45m2": 0,
    "46-90m2": 0,
    ">90m2": 0,
  };
  const bySplit: { kalibrasi: number; uji: number } = {
    kalibrasi: 0,
    uji: 0,
  };
  const byRegionAndDocType: Record<
    string,
    {
      rab_perencanaan: number;
      realisasi_lapangan: number;
      kalibrasi: number;
      uji: number;
    }
  > = {};

  const coverageValues: number[] = [];

  for (const record of activeRecords) {
    const docType = record.docType ?? record.anonymized.docType;
    byDocType[docType] = (byDocType[docType] ?? 0) + 1;

    const region =
      (record.anonymized.lokasiKabKota ?? "").trim() || "Tidak Diketahui";
    byRegion[region] = (byRegion[region] ?? 0) + 1;

    const finishing = record.anonymized.finishing;
    if (finishing) {
      byFinishing[finishing] = (byFinishing[finishing] ?? 0) + 1;
    }

    const areaClass = classifyAreaBucket(extractAreaM2(record.anonymized));
    byAreaClass[areaClass] += 1;

    bySplit[record.assignedSplit] += 1;

    if (!byRegionAndDocType[region]) {
      byRegionAndDocType[region] = {
        rab_perencanaan: 0,
        realisasi_lapangan: 0,
        kalibrasi: 0,
        uji: 0,
      };
    }
    byRegionAndDocType[region][docType] += 1;
    byRegionAndDocType[region][record.assignedSplit] += 1;

    if (Number.isFinite(record.anonymized.mappingCoverageByValue)) {
      coverageValues.push(record.anonymized.mappingCoverageByValue);
    }
  }

  const regionsMeetingThreshold = Object.entries(byRegion)
    .filter(([, count]) => count >= threshold)
    .map(([region]) => region)
    .sort();

  return {
    generatedAt: nowIso,
    totalCandidates: records.length,
    activeCount: activeRecords.length,
    byStatus,
    byDocType,
    byConsentTier,
    byRegion,
    byFinishing,
    byAreaClass,
    bySplit,
    byRegionAndDocType,
    medianCoverageByValue: median(coverageValues),
    regionsMeetingThreshold,
    minSamplesPerRegionThreshold: threshold,
  };
}
