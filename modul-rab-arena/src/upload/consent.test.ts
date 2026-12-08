import { describe, expect, it } from "vitest";
import { anonymizeRabUpload } from "./anonymizer";
import {
  buildConsentPreview,
  CONSENT_TEXT_VERSION,
  CONSENT_TIER_OPTIONS,
  createDefaultConsent,
  DEFAULT_RAW_FILE_BUCKET,
  filterActiveContributedRecords,
  grantConsent,
  isConsentActiveForCorpus,
  LEGAL_REVIEW_MARKER,
  LEGAL_REVIEW_STATUS,
  revokeConsent,
} from "./consent";
import type {
  AnonymizationResult,
  MappingResult,
  ParsedRabDocument,
  UploadLifecycleStatus,
  UploadProjectParams,
} from "./types";

function makeCleanAnonymization(): AnonymizationResult {
  const parsed: ParsedRabDocument = {
    id: "doc-consent-001",
    fileName: "rab-privat-rahasia.xlsx",
    fileFormat: "xlsx",
    fileSizeBytes: 12000,
    fileSha256:
      "1111222233334444555566667777888899990000aaaabbbbccccddddeeeeffff",
    parsedAt: "2026-12-07T02:00:00.000Z",
    docType: "rab_perencanaan",
    rows: [
      {
        rowIndex: 1,
        kind: "item",
        uraian: "Galian tanah pondasi menerus",
        satuan: "m3",
        volume: 20,
        hargaSatuan: 110000,
        jumlah: 2200000,
        paketHint: "pondasi",
        rawCells: ["1", "Galian tanah pondasi menerus", "m3", "20", "110000", "2200000"],
      },
      {
        rowIndex: 2,
        kind: "item",
        uraian: "Pasangan dinding bata ringan 10 cm",
        satuan: "m2",
        volume: 150,
        hargaSatuan: 240000,
        jumlah: 36000000,
        paketHint: "dinding",
        rawCells: ["2", "Pasangan dinding bata ringan 10 cm", "m2", "150", "240000", "36000000"],
      },
    ],
    summaries: [],
    declaredGrandTotal: 38200000,
    computedItemsSum: 38200000,
    currency: "IDR",
    warnings: [],
  };

  const mapping: MappingResult = {
    documentId: parsed.id,
    catalogVersion: "2026-Q4",
    mappedAt: "2026-12-07T02:01:00.000Z",
    rows: parsed.rows.map((r, idx) => ({
      rowIndex: r.rowIndex,
      sourceRow: r,
      workItemId: idx === 0 ? "PND-01" : "DND-01",
      paket: r.paketHint ?? "lainnya",
      analisisId: idx === 0 ? "AHS-PND-01" : "AHS-DND-01",
      matchedUraian: r.uraian,
      matchedSatuan: r.satuan,
      confidence: 0.94,
      band: "tinggi",
      needsConfirmation: false,
      userConfirmed: true,
      candidates: [],
      unitMismatch: false,
      matchReasons: ["exact"],
    })),
    metrics: {
      totalItemRows: 2,
      mappedCount: 2,
      unmappedCount: 0,
      tinggiCount: 2,
      sedangCount: 0,
      rendahCount: 0,
      needsConfirmationCount: 0,
      unitMismatchCount: 0,
      manualOverrideCount: 0,
      coverageByCount: 1,
      coverageByValue: 1,
      mappedAmount: 38200000,
      unmappedAmount: 0,
      totalAmount: 38200000,
      averageConfidence: 0.94,
    },
    unmappedRows: [],
    unmappedItems: [],
    warnings: [],
  };

  const projectParams: UploadProjectParams = {
    location: "Jl. Mawar No. 8, Kec. Coblong, Kota Bandung, Jawa Barat 40132",
    area: 90,
    floors: 1,
    finishing: "menengah",
    year: 2026,
    docType: "rab_perencanaan",
  };

  return anonymizeRabUpload({
    caseId: "CASE-BDG-001",
    fileName: parsed.fileName,
    parsed,
    mapping,
    projectParams,
  });
}

describe("consent (Fase U4 Bagian 1 — U1, U2, U3, U6, U8)", () => {
  it("membuat consent bawaan tidak tercentang (optedIn: false, tier: private_only) & terpisah dari ToS", () => {
    const def = createDefaultConsent(
      "upload-123",
      "user-456",
      "2026-12-07T03:00:00.000Z",
    );

    expect(def.optedIn).toBe(false);
    expect(def.tier).toBe("private_only");
    expect(def.separatedFromTos).toBe(true);
    expect(def.revokedAt).toBeNull();
    expect(def.consentedAt).toBeNull();
    expect(def.previewPayloadSha256).toBeNull();
    expect(def.consentTextVersion).toBe(CONSENT_TEXT_VERSION);
    expect(def.legalReviewStatus).toBe("DRAFT_BELUM_DITINJAU_HUKUM");
    expect(LEGAL_REVIEW_STATUS).toBe("DRAFT_BELUM_DITINJAU_HUKUM");
    expect(isConsentActiveForCorpus(def)).toBe(false);

    expect(CONSENT_TIER_OPTIONS).toHaveLength(3);
    expect(CONSENT_TIER_OPTIONS.map((o) => o.tier)).toEqual([
      "private_only",
      "internal_calibration",
      "internal_plus_aggregate",
    ]);
    expect(
      CONSENT_TIER_OPTIONS.filter((o) => o.defaultSelected).map((o) => o.tier),
    ).toEqual(["private_only"]);
  });

  it("membangun ConsentPreview lengkap dengan penanda U8 WAJIB DITINJAU PIHAK HUKUM, payload JSON persis & info bucket privat", () => {
    const anon = makeCleanAnonymization();
    const preview = buildConsentPreview(anon, "internal_calibration");

    expect(preview.tier).toBe("internal_calibration");
    expect(preview.legalReviewMarker).toContain("WAJIB DITINJAU PIHAK HUKUM");
    expect(preview.legalReviewMarker).toContain("UU No. 27 Tahun 2022");
    expect(preview.legalReviewStatus).toBe("DRAFT_BELUM_DITINJAU_HUKUM");
    expect(LEGAL_REVIEW_MARKER).toContain("WAJIB DITINJAU PIHAK HUKUM");

    expect(preview.rawFileBucket).toBe(DEFAULT_RAW_FILE_BUCKET);
    expect(preview.rawFileRetentionPolicy).toContain("rab-uploads-private");
    expect(preview.separatedFromTosNotice).toContain("TERPISAH");

    expect(preview.itemCount).toBe(2);
    expect(preview.totalRab).toBe(38200000);
    expect(preview.lokasiKabKota).toBe("Kota Bandung");
    expect(preview.provinsi).toBe("Jawa Barat");
    expect(preview.leakCount).toBe(0);
    expect(JSON.parse(preview.payloadJson)).toEqual(anon.candidate);
    expect(preview.payloadSha256).toMatch(/^[a-f0-9]{64}$/);
  });

  it("menolak grantConsent jika opt-in tidak dicentang, tidak terpisah dari ToS, tier private_only, atau masih ada PII leak", () => {
    const anon = makeCleanAnonymization();
    const def = createDefaultConsent("upload-123", "user-456");
    const preview = buildConsentPreview(anon, "internal_calibration");

    // 1. Tidak mencentang opt-in eksplisit
    expect(() =>
      grantConsent(def, {
        tier: "internal_calibration",
        checkedOptIn: false,
        preview,
        acceptedSeparateFromTos: true,
      }),
    ).toThrow(/opt-in/i);

    // 2. Tidak konfirmasi terpisah dari Syarat Layanan
    expect(() =>
      grantConsent(def, {
        tier: "internal_calibration",
        checkedOptIn: true,
        preview,
        acceptedSeparateFromTos: false,
      }),
    ).toThrow(/Syarat Layanan/i);

    // 3. Tier private_only
    const privatePreview = buildConsentPreview(anon, "private_only");
    expect(() =>
      grantConsent(def, {
        tier: "private_only",
        checkedOptIn: true,
        preview: privatePreview,
        acceptedSeparateFromTos: true,
      }),
    ).toThrow(/private_only/i);

    // 4. Masih ada PII leak (U6 Zero-PII Gate)
    const dirtyPreview = {
      ...preview,
      leakCount: 1,
    };
    expect(() =>
      grantConsent(def, {
        tier: "internal_calibration",
        checkedOptIn: true,
        preview: dirtyPreview,
        acceptedSeparateFromTos: true,
      }),
    ).toThrow(/Zero-PII Gate/i);
  });

  it("mencatat grantConsent valid dan langsung mengeluarkan kandidat saat revokeConsent atau status dicabut (U3)", () => {
    const anon = makeCleanAnonymization();
    const def = createDefaultConsent(
      "upload-789",
      "user-abc",
      "2026-12-07T03:00:00.000Z",
    );
    const preview = buildConsentPreview(anon, "internal_plus_aggregate");

    const granted = grantConsent(def, {
      tier: "internal_plus_aggregate",
      checkedOptIn: true,
      preview,
      acceptedSeparateFromTos: true,
      nowIso: "2026-12-07T03:10:00.000Z",
    });

    expect(granted.optedIn).toBe(true);
    expect(granted.tier).toBe("internal_plus_aggregate");
    expect(granted.userId).toBe("user-abc");
    expect(granted.consentedAt).toBe("2026-12-07T03:10:00.000Z");
    expect(granted.previewPayloadSha256).toBe(preview.payloadSha256);
    expect(granted.consentTextVersion).toBe(CONSENT_TEXT_VERSION);
    expect(granted.revokedAt).toBeNull();
    expect(isConsentActiveForCorpus(granted)).toBe(true);

    const activeList = filterActiveContributedRecords([
      { id: "c1", consent: granted, status: "aktif" as UploadLifecycleStatus },
      { id: "c2", consent: def, status: "terproses" as UploadLifecycleStatus },
      {
        id: "c3",
        consent: granted,
        status: "dicabut" as UploadLifecycleStatus,
      },
    ]);
    expect(activeList.map((r) => r.id)).toEqual(["c1"]);

    // Pencabutan seketika (U3)
    const revoked = revokeConsent(
      granted,
      "Pemilik menarik persetujuan (Pasal 8 UU PDP)",
      "2026-12-07T04:00:00.000Z",
    );
    expect(revoked.optedIn).toBe(false);
    expect(revoked.tier).toBe("private_only");
    expect(revoked.revokedAt).toBe("2026-12-07T04:00:00.000Z");
    expect(revoked.revocationReason).toContain("Pasal 8 UU PDP");
    expect(isConsentActiveForCorpus(revoked)).toBe(false);

    const afterRevoke = filterActiveContributedRecords([
      { id: "c1", consent: revoked, status: "aktif" as UploadLifecycleStatus },
    ]);
    expect(afterRevoke).toEqual([]);
  });
});
