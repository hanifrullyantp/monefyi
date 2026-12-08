/**
 * Loader & Integrator Korpus Kontribusi Pengguna (Fase U6).
 *
 * Memuat kandidat korpus aktif dari manifest atau daftar `CorpusCandidateRecord`
 * dengan penegakan ketat Aturan U3 (status aktif, bukan dicabut/ditolak),
 * U4 (split deterministik immutable sebelum evaluasi), U5 (pemisahan
 * `rab_perencanaan` vs `realisasi_lapangan`), dan U6 (Zero-PII Gate).
 *
 * Zero external runtime dependencies (kompatibel browser & Node.js).
 */

import type { Finishing, Foundation, RoofType, Soil } from "../data/types";
import { detectPiiLeaks } from "./anonymizer";
import { isConsentActiveForCorpus } from "./consent";
import type {
  AnonymizedRabItem,
  ConsentTier,
  CorpusCandidateRecord,
  CorpusDocType,
} from "./types";
import {
  assignDeterministicSplit,
  computeCandidateFingerprint,
} from "./validator";

export interface ContributedCorpusManifest {
  schemaVersion: number;
  updatedAt: string;
  cases: CorpusCandidateRecord[];
}

export interface ContributedEvalModelInput {
  id: string;
  name: string;
  area: number;
  landArea: number;
  floors: number;
  finishing: Finishing;
  roof: { type: RoofType; pitch: number; overhang: number };
  soil: Soil;
  foundation: Foundation;
  location: string;
  carport: boolean;
}

export interface ContributedEvalCase {
  caseId: string;
  split: "kalibrasi" | "uji";
  splitHash: string;
  docType: CorpusDocType;
  lokasiKabKota: string;
  provinsi: string;
  year: number;
  luasBangunanM2: number;
  floors: number;
  finishing: Finishing;
  totalRab: number;
  perM2: number;
  rekapPaket: Record<string, number>;
  items: AnonymizedRabItem[];
  consentTier: ConsentTier;
  contentFingerprint: string;
  modelInput: ContributedEvalModelInput;
  sourceRecord: CorpusCandidateRecord;
}

export interface LoadedContributedCorpus {
  schemaVersion: number;
  updatedAt: string | null;
  totalManifestRecords: number;
  activeRecords: CorpusCandidateRecord[];
  rejectedOrFiltered: Array<{
    caseId: string;
    status: string;
    reasons: string[];
  }>;
  evalCases: ContributedEvalCase[];
  byDocType: {
    rab_perencanaan: ContributedEvalCase[];
    realisasi_lapangan: ContributedEvalCase[];
  };
  bySplit: {
    kalibrasi: ContributedEvalCase[];
    uji: ContributedEvalCase[];
  };
  matrix: {
    rab_perencanaan: {
      kalibrasi: ContributedEvalCase[];
      uji: ContributedEvalCase[];
    };
    realisasi_lapangan: {
      kalibrasi: ContributedEvalCase[];
      uji: ContributedEvalCase[];
    };
  };
  summary: {
    totalActive: number;
    rabPerencanaanTotal: number;
    rabPerencanaanKalibrasi: number;
    rabPerencanaanUji: number;
    realisasiLapanganTotal: number;
    realisasiLapanganKalibrasi: number;
    realisasiLapanganUji: number;
  };
}

export interface EligibleFieldActualsSummary {
  count: number;
  kalibrasiCount: number;
  ujiCount: number;
  regions: string[];
  caseIds: string[];
}

export function parseContributedCorpusManifest(
  raw: unknown,
): ContributedCorpusManifest {
  if (typeof raw !== "object" || raw === null) {
    throw new Error("Manifest korpus kontribusi harus berupa objek JSON.");
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.schemaVersion !== "number" || obj.schemaVersion !== 1) {
    throw new Error(
      `Manifest korpus kontribusi memiliki schemaVersion tidak didukung: ${String(obj.schemaVersion)}`,
    );
  }
  if (typeof obj.updatedAt !== "string" || !obj.updatedAt.trim()) {
    throw new Error(
      "Manifest korpus kontribusi wajib memiliki updatedAt berupa string.",
    );
  }
  if (!Array.isArray(obj.cases)) {
    throw new Error("Manifest korpus kontribusi wajib memiliki array cases.");
  }
  return {
    schemaVersion: obj.schemaVersion,
    updatedAt: obj.updatedAt,
    cases: obj.cases as CorpusCandidateRecord[],
  };
}

/**
 * Memeriksa seluruh invarian wajib agar suatu rekaman boleh masuk korpus aktif.
 */
export function validateManifestEntryInvariants(
  record: CorpusCandidateRecord,
): { valid: boolean; reasons: string[] } {
  const reasons: string[] = [];

  if (!record || typeof record !== "object") {
    return { valid: false, reasons: ["Rekaman kosong atau bukan objek"] };
  }

  if (record.status !== "aktif") {
    reasons.push(`status=${String(record.status)} (harus "aktif")`);
  }

  if (
    !record.validation ||
    record.validation.eligible !== true ||
    record.validation.blockerCount > 0 ||
    record.validation.recommendedStatus === "ditolak"
  ) {
    reasons.push("validation.eligible !== true atau terdapat blocker gagal");
  }

  if (!isConsentActiveForCorpus(record.consent)) {
    reasons.push("consent tidak aktif, private_only, atau telah dicabut");
  }

  const optionalPiiCount = (record as { piiLeakCount?: unknown }).piiLeakCount;
  if (typeof optionalPiiCount === "number" && optionalPiiCount !== 0) {
    reasons.push(`piiLeakCount=${optionalPiiCount} (harus 0)`);
  }

  if (!record.anonymized || typeof record.anonymized !== "object") {
    reasons.push("payload anonymized tidak tersedia");
    return { valid: false, reasons };
  }

  const leaks = detectPiiLeaks(record.anonymized);
  if (leaks.length > 0) {
    reasons.push(
      `Zero-PII Gate gagal: terdeteksi ${leaks.length} potensi kebocoran PII`,
    );
  }

  const caseId = record.caseId?.trim();
  if (!caseId) {
    reasons.push("caseId kosong");
  } else {
    if (record.anonymized.caseId !== caseId) {
      reasons.push("caseId tidak konsisten dengan anonymized.caseId");
    }
    if (record.splitAssignedBeforeEval !== true) {
      reasons.push("splitAssignedBeforeEval !== true (melanggar Aturan U4)");
    }
    const expectedSplit = assignDeterministicSplit(caseId);
    if (
      record.assignedSplit !== expectedSplit.split ||
      record.splitHash !== expectedSplit.splitHash
    ) {
      reasons.push(
        `assignedSplit/splitHash tidak cocok dengan hash deterministik caseId (expected ${expectedSplit.split})`,
      );
    }
  }

  const docType = record.docType;
  if (docType !== "rab_perencanaan" && docType !== "realisasi_lapangan") {
    reasons.push(`docType tidak valid: ${String(docType)}`);
  } else if (record.anonymized.docType !== docType) {
    reasons.push("docType tidak konsisten dengan anonymized.docType");
  }

  const isSyntheticRecord =
    (record as { synthetic?: unknown }).synthetic === true ||
    (record.anonymized as { synthetic?: unknown }).synthetic === true;
  if (isSyntheticRecord) {
    reasons.push("data sintetis dilarang masuk korpus aktif (Aturan A5)");
  }

  const expectedFp = computeCandidateFingerprint(record.anonymized);
  if (record.contentFingerprint !== expectedFp) {
    reasons.push("contentFingerprint tidak cocok dengan payload teranonimisasi");
  }

  const lokasi = (record.anonymized.lokasiKabKota ?? "").trim();
  if (!lokasi || /tidak\s+diketahui/i.test(lokasi)) {
    reasons.push("lokasiKabKota kosong atau tidak diketahui");
  }

  const area = Number.isFinite(record.anonymized.luasBangunanM2)
    ? record.anonymized.luasBangunanM2
    : record.anonymized.areaM2;
  if (!Number.isFinite(area) || area <= 0) {
    reasons.push("luasBangunanM2 tidak valid");
  }
  if (
    !Number.isFinite(record.anonymized.totalRab) ||
    record.anonymized.totalRab <= 0
  ) {
    reasons.push("totalRab tidak valid");
  }

  return { valid: reasons.length === 0, reasons };
}

/**
 * Mengonversi rekaman aktif terverifikasi menjadi input evaluasi standar engine
 * tanpa menyentuh `data/benchmark/rab-nyata/` maupun `UJI-HASH.json`.
 */
export function toContributedEvalCase(
  record: CorpusCandidateRecord,
): ContributedEvalCase {
  const check = validateManifestEntryInvariants(record);
  if (!check.valid) {
    throw new Error(
      `Rekaman ${record?.caseId ?? "unknown"} ditolak oleh corpusLoader: ${check.reasons.join("; ")}`,
    );
  }

  const anon = record.anonymized;
  const area = Number.isFinite(anon.luasBangunanM2)
    ? anon.luasBangunanM2
    : anon.areaM2;
  const floors = Number.isFinite(anon.floors) && anon.floors > 0 ? anon.floors : 1;
  const roofType: RoofType = anon.roofType ?? "pelana";
  const soil: Soil = anon.soil ?? "sedang";
  const foundation: Foundation =
    anon.foundation ?? (soil === "buruk" ? "footplat" : "batu_kali");

  return {
    caseId: record.caseId,
    split: record.assignedSplit,
    splitHash: record.splitHash,
    docType: record.docType,
    lokasiKabKota: anon.lokasiKabKota,
    provinsi: anon.provinsi,
    year: anon.year,
    luasBangunanM2: area,
    floors,
    finishing: anon.finishing,
    totalRab: anon.totalRab,
    perM2: anon.perM2,
    rekapPaket: { ...anon.rekapPaket },
    items: [...anon.items],
    consentTier: record.consent.tier,
    contentFingerprint: record.contentFingerprint,
    modelInput: {
      id: record.caseId,
      name: `Kontribusi ${record.docType} ${anon.lokasiKabKota}`,
      area,
      landArea: Math.round(area * 1.5),
      floors,
      finishing: anon.finishing,
      roof: { type: roofType, pitch: 30, overhang: 0.6 },
      soil,
      foundation,
      location: anon.lokasiKabKota,
      carport: false,
    },
    sourceRecord: record,
  };
}

/**
 * Memuat korpus kontribusi dari manifest atau array rekaman, menyaring secara ketat
 * sesuai invarian U3/U4/U5/U6/A5, dan memisahkan `rab_perencanaan` vs
 * `realisasi_lapangan` serta `kalibrasi` vs `uji`.
 */
export function loadContributedCorpus(
  input: ContributedCorpusManifest | CorpusCandidateRecord[],
): LoadedContributedCorpus {
  const manifest = Array.isArray(input)
    ? { schemaVersion: 1, updatedAt: "", cases: input }
    : parseContributedCorpusManifest(input);

  const activeRecords: CorpusCandidateRecord[] = [];
  const rejectedOrFiltered: Array<{
    caseId: string;
    status: string;
    reasons: string[];
  }> = [];
  const evalCases: ContributedEvalCase[] = [];
  const seenCaseIds = new Set<string>();

  for (const record of manifest.cases) {
    const cid = record?.caseId?.trim() || record?.anonymized?.caseId?.trim() || "unknown";
    if (seenCaseIds.has(cid)) {
      rejectedOrFiltered.push({
        caseId: cid,
        status: String(record?.status ?? "unknown"),
        reasons: ["duplikat caseId di dalam manifest"],
      });
      continue;
    }

    const check = validateManifestEntryInvariants(record);
    if (!check.valid) {
      rejectedOrFiltered.push({
        caseId: cid,
        status: String(record?.status ?? "unknown"),
        reasons: check.reasons,
      });
      continue;
    }

    seenCaseIds.add(cid);
    activeRecords.push(record);
    evalCases.push(toContributedEvalCase(record));
  }

  const rabPerencanaan = evalCases.filter(
    (c) => c.docType === "rab_perencanaan",
  );
  const realisasiLapangan = evalCases.filter(
    (c) => c.docType === "realisasi_lapangan",
  );
  const kalibrasi = evalCases.filter((c) => c.split === "kalibrasi");
  const uji = evalCases.filter((c) => c.split === "uji");

  const matrix = {
    rab_perencanaan: {
      kalibrasi: rabPerencanaan.filter((c) => c.split === "kalibrasi"),
      uji: rabPerencanaan.filter((c) => c.split === "uji"),
    },
    realisasi_lapangan: {
      kalibrasi: realisasiLapangan.filter((c) => c.split === "kalibrasi"),
      uji: realisasiLapangan.filter((c) => c.split === "uji"),
    },
  };

  return {
    schemaVersion: manifest.schemaVersion,
    updatedAt: manifest.updatedAt || null,
    totalManifestRecords: manifest.cases.length,
    activeRecords,
    rejectedOrFiltered,
    evalCases,
    byDocType: {
      rab_perencanaan: rabPerencanaan,
      realisasi_lapangan: realisasiLapangan,
    },
    bySplit: {
      kalibrasi,
      uji,
    },
    matrix,
    summary: {
      totalActive: evalCases.length,
      rabPerencanaanTotal: rabPerencanaan.length,
      rabPerencanaanKalibrasi: matrix.rab_perencanaan.kalibrasi.length,
      rabPerencanaanUji: matrix.rab_perencanaan.uji.length,
      realisasiLapanganTotal: realisasiLapangan.length,
      realisasiLapanganKalibrasi: matrix.realisasi_lapangan.kalibrasi.length,
      realisasiLapanganUji: matrix.realisasi_lapangan.uji.length,
    },
  };
}

/**
 * Mengembalikan HANYA kasus `realisasi_lapangan` aktif (non-sintetis, tervalidasi,
 * berpersetujuan aktif, bebas PII, split valid) yang dapat digabungkan dengan
 * `data/kalibrasi/realisasi-terverifikasi.json` pada `score-rab-readiness.ts`.
 * Kasus `rab_perencanaan` tidak pernah dihitung di sini (Aturan U5).
 */
export function countEligibleFieldActualsFromManifest(
  input: ContributedCorpusManifest | CorpusCandidateRecord[],
): EligibleFieldActualsSummary {
  const loaded = loadContributedCorpus(input);
  const eligibleActuals = loaded.byDocType.realisasi_lapangan.filter((c) => {
    const loc = c.lokasiKabKota.trim();
    return Boolean(loc) && !/tidak\s+diketahui/i.test(loc);
  });

  const regions = Array.from(
    new Set(eligibleActuals.map((c) => c.lokasiKabKota.trim().toLowerCase())),
  ).sort();

  return {
    count: eligibleActuals.length,
    kalibrasiCount: eligibleActuals.filter((c) => c.split === "kalibrasi").length,
    ujiCount: eligibleActuals.filter((c) => c.split === "uji").length,
    regions,
    caseIds: eligibleActuals.map((c) => c.caseId),
  };
}
