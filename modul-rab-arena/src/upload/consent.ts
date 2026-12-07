/**
 * Model Persetujuan Opt-In 3 Tingkat & Pencabutan Korpus RAB (Fase U4 Bagian 1).
 *
 * Mematuhi Aturan U1 (fitur analisis F-U1 tetap berfungsi penuh tanpa persetujuan korpus),
 * U2/U3 (opt-in eksplisit tidak tercentang bawaan, terpisah dari Syarat Layanan,
 * pencabutan kapan saja langsung mengeluarkan kandidat dari korpus aktif),
 * U6 (gerbang Zero-PII wajib lulus sebelum opt-in), dan U8 (penanda wajib tinjauan hukum UU PDP).
 *
 * Zero external runtime dependencies.
 */

import { canonicalJsonStringify, sha256Hex } from "./sha256";
import type {
  AnonymizationResult,
  ConsentPreview,
  ConsentRecord,
  ConsentTier,
  LegalReviewStatus,
  UploadLifecycleStatus,
} from "./types";

export const CONSENT_TEXT_VERSION = "v1.0-draf-uupdp-2026-12-07";

export const LEGAL_REVIEW_MARKER =
  "DRAF — WAJIB DITINJAU PIHAK HUKUM sebelum rilis (rujukan: UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi)";

export const LEGAL_REVIEW_STATUS: LegalReviewStatus =
  "DRAFT_BELUM_DITINJAU_HUKUM";

export const DEFAULT_RAW_FILE_BUCKET = "rab-uploads-private";

export const SEPARATED_FROM_TOS_NOTICE =
  "Persetujuan kontribusi korpus ini BERSIFAT SUKARELA dan TERPISAH SEPENUHNYA dari Syarat Layanan. " +
  "Anda tetap dapat mengunggah, memetakan, dan menganalisis selisih RAB (F-U1) secara penuh tanpa menyetujui kontribusi korpus.";

export interface ConsentTierOption {
  tier: ConsentTier;
  title: string;
  shortLabel: string;
  description: string;
  dataShared: string[];
  dataRetainedLocallyOnly: string[];
  separatedFromTosNotice: string;
  defaultSelected: boolean;
}

export const CONSENT_TIER_OPTIONS: readonly ConsentTierOption[] = [
  {
    tier: "private_only",
    title: "Tingkat 1 — Simpan Privat Saja (Bawaan / Tidak Ikut Korpus)",
    shortLabel: "Privat Saja (Bawaan)",
    description:
      "Data unggahan hanya digunakan untuk analisis RAB pribadi Anda. Tidak ada data yang dikirim ke korpus pelatihan atau kalibrasi engine Froyek.",
    dataShared: [],
    dataRetainedLocallyOnly: [
      "Berkas RAB asli (CSV/XLSX/PDF) di bucket privat terisolasi",
      "Metadata proyek, nama klien/kontraktor, alamat rinci, dan catatan pribadi",
      "Seluruh hasil pemetaan & laporan selisih RAB pribadi",
    ],
    separatedFromTosNotice: SEPARATED_FROM_TOS_NOTICE,
    defaultSelected: true,
  },
  {
    tier: "internal_calibration",
    title: "Tingkat 2 — Kalibrasi Internal Teranonimisasi",
    shortLabel: "Kalibrasi Internal",
    description:
      "Hanya payload teknis teranonimisasi (tanpa PII dan lokasi hanya tingkat Kab/Kota + Provinsi) yang digunakan secara internal oleh tim teknis Froyek untuk kalibrasi akurasi dan pengujian deterministik engine RAB. Tidak dipublikasikan sebagai agregat terbuka.",
    dataShared: [
      "Item pekerjaan ternormalisasi (uraian bebas PII, satuan, volume, harga satuan, jumlah)",
      "Rekap biaya per paket pekerjaan dan total nilai teknis RAB",
      "Parameter teknis bangunan (luas m2, jumlah lantai, tingkat finishing, tahun harga)",
      "Lokasi kasar tingkat Kabupaten/Kota + Provinsi (tanpa jalan/RT/RW/kelurahan/kecamatan)",
    ],
    dataRetainedLocallyOnly: [
      "Berkas asli (tetap di bucket privat rab-uploads-private, khusus pemilik)",
      "Nama file asli, nama proyek, pemilik/klien, kontraktor, email, telepon, NIK/NPWP, nomor kontrak, kop & tanda tangan",
    ],
    separatedFromTosNotice: SEPARATED_FROM_TOS_NOTICE,
    defaultSelected: false,
  },
  {
    tier: "internal_plus_aggregate",
    title: "Tingkat 3 — Kalibrasi Internal + Statistik Agregat Terbatas",
    shortLabel: "Kalibrasi + Agregat",
    description:
      "Selain kalibrasi internal, data teknis teranonimisasi Anda dapat digabungkan ke dalam statistik agregat regional/nasional (misalnya rentang biaya/m2 tingkat Kab/Kota apabila kuorum sampel terpenuhi), tanpa pernah menampilkan rincian proyek individual ataupun berkas asli.",
    dataShared: [
      "Item pekerjaan ternormalisasi (uraian bebas PII, satuan, volume, harga satuan, jumlah)",
      "Rekap biaya per paket pekerjaan dan total nilai teknis RAB",
      "Parameter teknis bangunan (luas m2, jumlah lantai, tingkat finishing, tahun harga)",
      "Lokasi kasar tingkat Kabupaten/Kota + Provinsi untuk agregasi statistik bila kuorum sampel terpenuhi",
    ],
    dataRetainedLocallyOnly: [
      "Berkas asli (tetap di bucket privat rab-uploads-private, khusus pemilik)",
      "Nama file asli, nama proyek, pemilik/klien, kontraktor, email, telepon, NIK/NPWP, nomor kontrak, kop & tanda tangan",
    ],
    separatedFromTosNotice: SEPARATED_FROM_TOS_NOTICE,
    defaultSelected: false,
  },
];

function getTierOption(tier: ConsentTier): ConsentTierOption {
  const found = CONSENT_TIER_OPTIONS.find((opt) => opt.tier === tier);
  if (!found) {
    throw new Error(`Tingkat persetujuan tidak dikenal: ${String(tier)}`);
  }
  return found;
}

/**
 * Membuat catatan persetujuan bawaan: tidak opt-in, tingkat `private_only`,
 * terpisah dari Syarat Layanan, belum ditinjau pihak hukum.
 */
export function createDefaultConsent(
  uploadId: string,
  userId: string,
  nowIso: string = new Date().toISOString(),
): ConsentRecord {
  if (!uploadId.trim()) {
    throw new Error("uploadId wajib diisi untuk membuat catatan persetujuan.");
  }
  if (!userId.trim()) {
    throw new Error("userId wajib diisi untuk membuat catatan persetujuan.");
  }
  return {
    id: `consent_${uploadId}_${userId}`,
    uploadId,
    userId,
    optedIn: false,
    tier: "private_only",
    separatedFromTos: true,
    consentTextVersion: CONSENT_TEXT_VERSION,
    legalReviewStatus: LEGAL_REVIEW_STATUS,
    previewPayloadSha256: null,
    consentedAt: null,
    revokedAt: null,
    revocationReason: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

/**
 * Menyusun pratinjau transparan atas payload teranonimisasi persis yang akan
 * disimpan bila pengguna memilih opt-in, beserta peringatan U8 dan retensi berkas asli.
 */
export function buildConsentPreview(
  anonymization: AnonymizationResult,
  tier: ConsentTier,
  rawFileBucket: string = DEFAULT_RAW_FILE_BUCKET,
): ConsentPreview {
  const option = getTierOption(tier);
  const candidate = anonymization.candidate;
  const payloadJson = JSON.stringify(candidate, null, 2);
  const payloadSha256 = sha256Hex(canonicalJsonStringify(candidate));

  const rawFileRetentionPolicy =
    `Berkas asli Anda TIDAK pernah dimasukkan ke korpus. Berkas asli disimpan terpisah di bucket privat "${rawFileBucket}" ` +
    "dengan isolasi pemilik (hanya Anda yang dapat mengakses dan menghapusnya kapan saja, tidak dapat diakses super admin maupun publik).";

  return {
    tier,
    title: option.title,
    description: option.description,
    separatedFromTosNotice: SEPARATED_FROM_TOS_NOTICE,
    legalReviewStatus: LEGAL_REVIEW_STATUS,
    legalReviewMarker: LEGAL_REVIEW_MARKER,
    rawFileBucket,
    rawFileRetentionPolicy,
    itemCount: candidate.items.length,
    totalRab: candidate.totalRab,
    lokasiKabKota: candidate.lokasiKabKota,
    provinsi: candidate.provinsi,
    leakCount: anonymization.leakCheck.length,
    payloadJson,
    payloadSha256,
    dataShared:
      tier === "private_only"
        ? ["Tidak ada data yang dibagikan ke korpus."]
        : [...option.dataShared],
    dataRetainedLocallyOnly: [...option.dataRetainedLocallyOnly],
    canRevokeAnytime: true,
    anonymizedSample: candidate,
  };
}

/**
 * Mencatat pemberian persetujuan opt-in eksplisit.
 * Menolak apabila kotak opt-in tidak dicentang, Syarat Layanan tidak dipisah,
 * tier adalah `private_only`, atau masih terdapat kebocoran PII (`leakCount > 0`).
 */
export function grantConsent(
  record: ConsentRecord,
  params: {
    tier: ConsentTier;
    checkedOptIn: boolean;
    preview: ConsentPreview;
    acceptedSeparateFromTos: boolean;
    nowIso?: string;
  },
): ConsentRecord {
  if (params.checkedOptIn !== true) {
    throw new Error(
      "Persetujuan ditolak: pengguna wajib mencentang persetujuan opt-in secara eksplisit (tidak tercentang bawaan).",
    );
  }
  if (params.acceptedSeparateFromTos !== true) {
    throw new Error(
      "Persetujuan ditolak: pengguna harus mengonfirmasi bahwa persetujuan korpus terpisah dari Syarat Layanan.",
    );
  }
  if (params.tier === "private_only") {
    throw new Error(
      "Persetujuan ditolak: tingkat 'private_only' berarti tidak ikut korpus; gunakan createDefaultConsent atau revokeConsent.",
    );
  }
  if (params.preview.tier !== params.tier) {
    throw new Error(
      "Persetujuan ditolak: tingkat persetujuan pada pratinjau tidak sesuai dengan tingkat yang dipilih.",
    );
  }
  if (params.preview.leakCount > 0) {
    throw new Error(
      `Persetujuan ditolak oleh Zero-PII Gate: masih ditemukan ${params.preview.leakCount} potensi PII pada kandidat.`,
    );
  }

  const expectedHash = sha256Hex(
    canonicalJsonStringify(params.preview.anonymizedSample),
  );
  if (expectedHash !== params.preview.payloadSha256) {
    throw new Error(
      "Persetujuan ditolak: hash payload pratinjau tidak cocok dengan kandidat teranonimisasi.",
    );
  }

  const ts = params.nowIso ?? new Date().toISOString();
  return {
    ...record,
    optedIn: true,
    tier: params.tier,
    separatedFromTos: true,
    consentTextVersion: CONSENT_TEXT_VERSION,
    legalReviewStatus: LEGAL_REVIEW_STATUS,
    previewPayloadSha256: params.preview.payloadSha256,
    consentedAt: ts,
    revokedAt: null,
    revocationReason: null,
    updatedAt: ts,
  };
}

/**
 * Mencabut persetujuan korpus. Seketika mengatur `revokedAt`, `optedIn: false`,
 * dan menurunkan tingkat kembali ke `private_only`.
 */
export function revokeConsent(
  record: ConsentRecord,
  reason?: string,
  nowIso: string = new Date().toISOString(),
): ConsentRecord {
  return {
    ...record,
    optedIn: false,
    tier: "private_only",
    revokedAt: nowIso,
    revocationReason:
      reason && reason.trim() ? reason.trim() : "Dicabut oleh pemilik data",
    updatedAt: nowIso,
  };
}

/**
 * Mengembalikan `true` HANYA jika persetujuan aktif untuk korpus:
 * opt-in eksplisit = true, belum dicabut (`revokedAt === null`),
 * terpisah dari ToS, dan bukan `private_only`.
 */
export function isConsentActiveForCorpus(
  record: ConsentRecord | null | undefined,
): boolean {
  if (!record) return false;
  return (
    record.optedIn === true &&
    record.revokedAt === null &&
    record.tier !== "private_only" &&
    record.separatedFromTos === true
  );
}

/**
 * Menyaring daftar kandidat/rekaman korpus agar hanya menyisakan rekaman
 * dengan status aktif (bukan `"dicabut"` / `"ditolak"`) dan consent yang masih aktif.
 */
export function filterActiveContributedRecords<
  T extends { consent?: ConsentRecord | null; status: UploadLifecycleStatus },
>(records: T[]): T[] {
  return records.filter(
    (entry) =>
      entry.status !== "dicabut" &&
      entry.status !== "ditolak" &&
      isConsentActiveForCorpus(entry.consent),
  );
}
