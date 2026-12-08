import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { anonymizeRabUpload } from "./anonymizer";
import {
  buildConsentPreview,
  createDefaultConsent,
  grantConsent,
  isConsentActiveForCorpus,
} from "./consent";
import { sha256Hex } from "./sha256";
import type {
  AnonymizedRabCandidate,
  AnonymizedRabItem,
  ConsentRecord,
  CorpusDocType,
  MappingResult,
  ParsedRabDocument,
  UploadProjectParams,
} from "./types";
import {
  assignDeterministicSplit,
  benchmarkToCandidateForDedup,
  buildCorpusCoverageReport,
  computeCandidateFingerprint,
  createCorpusCandidate,
  detectDuplicateCandidate,
  getActiveCorpusCandidates,
  moderateCorpusCandidate,
  revokeCorpusCandidate,
  validateCorpusCandidate,
  type BenchmarkBoqLike,
  type BenchmarkMetaLike,
} from "./validator";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "../../..");
const BENCHMARK_DIR = path.join(REPO_ROOT, "data/benchmark/rab-nyata");

function buildSampleItems(
  count = 6,
  totalTarget = 360_000_000,
): AnonymizedRabItem[] {
  const specs: Array<{
    workItemId: string;
    paket: string;
    uraian: string;
    satuan: string;
    volume: number;
  }> = [
    {
      workItemId: "persiapan.bersih",
      paket: "persiapan",
      uraian: "Pembersihan lahan bangunan",
      satuan: "m²",
      volume: 80,
    },
    {
      workItemId: "tanah.galian",
      paket: "tanah_pondasi",
      uraian: "Galian tanah pondasi menerus",
      satuan: "m³",
      volume: 24.5,
    },
    {
      workItemId: "struktur.beton_sloof",
      paket: "struktur",
      uraian: "Pekerjaan sloof beton bertulang",
      satuan: "m³",
      volume: 6.4,
    },
    {
      workItemId: "dinding.pasangan",
      paket: "dinding",
      uraian: "Pasangan dinding bata ringan 10 cm",
      satuan: "m²",
      volume: 165,
    },
    {
      workItemId: "atap.rangka",
      paket: "atap",
      uraian: "Rangka atap baja ringan C75",
      satuan: "m²",
      volume: 95,
    },
    {
      workItemId: "cat.dinding",
      paket: "cat",
      uraian: "Pengecatan dinding interior 2 lapis",
      satuan: "m²",
      volume: 320,
    },
  ];

  const items: AnonymizedRabItem[] = [];
  const baseCount = Math.max(1, count);
  const perItemAmount = Math.round(totalTarget / baseCount);

  for (let i = 0; i < baseCount; i++) {
    const spec = specs[i % specs.length];
    const volume = spec.volume + i * 0.25;
    const amount =
      i === baseCount - 1
        ? Math.max(1, totalTarget - perItemAmount * (baseCount - 1))
        : perItemAmount;
    const unitPrice = Math.round(amount / volume);
    items.push({
      workItemId: `${spec.workItemId}${i >= specs.length ? `.v${i}` : ""}`,
      paket: spec.paket,
      uraianRedacted: spec.uraian,
      satuan: spec.satuan,
      volume,
      unitPrice,
      amount,
      confidenceBand: "tinggi",
    });
  }
  return items;
}

function makeCleanCandidate(
  overrides: Partial<AnonymizedRabCandidate> = {},
): AnonymizedRabCandidate {
  const area = overrides.luasBangunanM2 ?? overrides.areaM2 ?? 72;
  const totalRab = overrides.totalRab ?? overrides.totalAmount ?? 360_000_000;
  const items = overrides.items ?? buildSampleItems(6, totalRab);
  const rekapPaket: Record<string, number> = {};
  for (const it of items) {
    rekapPaket[it.paket] = (rekapPaket[it.paket] ?? 0) + it.amount;
  }

  return {
    caseId: "CASE-VALID-001",
    candidateHash: "cand-hash-001",
    contentFingerprint: "raw-fp-001",
    sourceFileSha256: "a".repeat(64),
    docType: "rab_perencanaan",
    lokasiKabKota: "Kota Bandung",
    provinsi: "Jawa Barat",
    regionProvince: "Jawa Barat",
    regionCity: "Kota Bandung",
    areaBand: area <= 45 ? "<=45m2" : area <= 90 ? "46-90m2" : ">90m2",
    luasBangunanM2: area,
    areaM2: area,
    floors: 1,
    finishing: "menengah",
    year: 2025,
    totalRab,
    totalAmount: totalRab,
    perM2: Math.round(totalRab / Math.max(1, area)),
    rekapPaket,
    perPaket: rekapPaket,
    items,
    mappingCoverageByValue: 0.92,
    arithmeticIssueCount: 0,
    anonymizedAt: "2026-12-07T04:00:00.000Z",
    ...overrides,
  };
}

function makeActiveConsentForCandidate(
  candidate: AnonymizedRabCandidate,
  userId = "user-valid-01",
  tier: "internal_calibration" | "internal_plus_aggregate" = "internal_calibration",
): ConsentRecord {
  const def = createDefaultConsent(
    `upload_${candidate.caseId}`,
    userId,
    "2026-12-07T04:00:00.000Z",
  );
  const preview = buildConsentPreview(
    {
      candidate,
      findings: [],
      redactionSummary: {
        totalRedacted: 0,
        byCategory: {},
        redactedLocationFields: [],
      },
      leakCheck: [],
      redactedCount: 0,
      unresolvedHighRiskCount: 0,
      passedZeroPiiGate: true,
      summary: "clean",
    },
    tier,
  );
  return grantConsent(def, {
    tier,
    checkedOptIn: true,
    preview,
    acceptedSeparateFromTos: true,
    nowIso: "2026-12-07T04:05:00.000Z",
  });
}

describe("validator (Fase U5 Bagian 1 — Gerbang U3, U4, U5, U6)", () => {
  it("assignDeterministicSplit deterministik, hash SHA-256 konsisten, dan distribusi ~35% uji / ~65% kalibrasi pada case-001..case-200", () => {
    const first = assignDeterministicSplit("case-042");
    const second = assignDeterministicSplit("case-042");

    expect(first).toEqual(second);
    expect(first.splitHash).toBe(sha256Hex("froyek-rab-split-v1:case-042"));
    expect(first.splitHash).toMatch(/^[a-f0-9]{64}$/);
    expect(["kalibrasi", "uji"]).toContain(first.split);

    let ujiCount = 0;
    let kalibrasiCount = 0;
    for (let i = 1; i <= 200; i++) {
      const id = `case-${String(i).padStart(3, "0")}`;
      const res = assignDeterministicSplit(id);
      if (res.split === "uji") ujiCount += 1;
      else kalibrasiCount += 1;
    }

    expect(ujiCount + kalibrasiCount).toBe(200);
    const ujiRatio = ujiCount / 200;
    // Target ~35% uji / ~65% kalibrasi; pada 200 sampel deterministik harus berada di rentang wajar [0.25, 0.45]
    expect(ujiRatio).toBeGreaterThanOrEqual(0.25);
    expect(ujiRatio).toBeLessThanOrEqual(0.45);
  });

  it("menolak perubahan assignedSplit saat moderasi dan mendeteksi manipulasi split di getActiveCorpusCandidates (Aturan U4)", () => {
    const candidate = makeCleanCandidate({ caseId: "CASE-SPLIT-LOCK-01" });
    const consent = makeActiveConsentForCandidate(candidate);
    const { record } = createCorpusCandidate({
      sessionId: "sess-split-01",
      documentId: "doc-split-01",
      anonymized: candidate,
      consent,
      nowIso: "2026-12-07T05:00:00.000Z",
    });

    expect(record.splitAssignedBeforeEval).toBe(true);
    expect(record.status).toBe("tervalidasi");

    const oppositeSplit =
      record.assignedSplit === "uji" ? "kalibrasi" : "uji";

    expect(() =>
      moderateCorpusCandidate(
        record,
        {
          approve: true,
          adminId: "admin-01",
          note: "Mencoba ubah split",
          nowIso: "2026-12-07T05:10:00.000Z",
        },
        oppositeSplit,
      ),
    ).toThrow(/immutable/i);

    const { record: activeRecord } = moderateCorpusCandidate(record, {
      approve: true,
      adminId: "admin-01",
      note: "Disetujui tanpa mengubah split",
      nowIso: "2026-12-07T05:10:00.000Z",
    });

    const tampered = {
      ...activeRecord,
      assignedSplit: oppositeSplit as "kalibrasi" | "uji",
    };
    expect(getActiveCorpusCandidates([tampered])).toEqual([]);
  });

  it("menolak kandidat dengan biaya/m² tidak wajar (Rp 150.000/m² atau > Rp 25 jt/m²), item < 5 & paket < 4, lokasi kosong, atau kebocoran PII (DILARANG aktif)", () => {
    // 1. Biaya/m² tidak wajar rendah (Rp 150.000/m² untuk 100 m² -> 15.000.000)
    const cheapItems = buildSampleItems(6, 15_000_000);
    const cheapCandidate = makeCleanCandidate({
      caseId: "CASE-CHEAP-01",
      luasBangunanM2: 100,
      areaM2: 100,
      totalRab: 15_000_000,
      totalAmount: 15_000_000,
      items: cheapItems,
    });
    const cheapConsent = makeActiveConsentForCandidate(cheapCandidate);
    const cheapCreated = createCorpusCandidate({
      sessionId: "sess-cheap",
      documentId: "doc-cheap",
      anonymized: cheapCandidate,
      consent: cheapConsent,
      nowIso: "2026-12-07T05:00:00.000Z",
    });
    expect(cheapCreated.record.validation.eligible).toBe(false);
    expect(cheapCreated.record.validation.recommendedStatus).toBe("ditolak");
    expect(cheapCreated.record.status).toBe("ditolak");
    expect(
      cheapCreated.record.validation.checks.find(
        (c) => c.code === "COST_PER_M2_RANGE",
      )?.passed,
    ).toBe(false);
    expect(() =>
      moderateCorpusCandidate(cheapCreated.record, {
        approve: true,
        adminId: "admin-01",
        note: "Paksa aktif",
      }),
    ).toThrow(/validasi/i);

    // 2. Biaya/m² tidak wajar tinggi (> Rp 25.000.000/m²)
    const luxuryItems = buildSampleItems(6, 1_500_000_000);
    const luxuryCandidate = makeCleanCandidate({
      caseId: "CASE-LUX-01",
      luasBangunanM2: 50,
      areaM2: 50,
      totalRab: 1_500_000_000,
      totalAmount: 1_500_000_000,
      items: luxuryItems,
    });
    const luxuryReport = validateCorpusCandidate(luxuryCandidate);
    expect(luxuryReport.eligible).toBe(false);
    expect(
      luxuryReport.checks.find((c) => c.code === "COST_PER_M2_RANGE")?.passed,
    ).toBe(false);

    // 3. Item < 5 DAN paket < 4
    const fewItems = buildSampleItems(3, 210_000_000).map((it) => ({
      ...it,
      paket: "struktur",
    }));
    const fewCandidate = makeCleanCandidate({
      caseId: "CASE-FEW-01",
      luasBangunanM2: 60,
      areaM2: 60,
      totalRab: 210_000_000,
      totalAmount: 210_000_000,
      rekapPaket: { struktur: 210_000_000 },
      perPaket: { struktur: 210_000_000 },
      items: fewItems,
    });
    const fewCreated = createCorpusCandidate({
      sessionId: "sess-few",
      documentId: "doc-few",
      anonymized: fewCandidate,
      consent: makeActiveConsentForCandidate(fewCandidate),
    });
    expect(fewCreated.record.validation.eligible).toBe(false);
    expect(
      fewCreated.record.validation.checks.find(
        (c) => c.code === "CONSISTENCY_ITEMS",
      )?.passed,
    ).toBe(false);
    expect(() =>
      moderateCorpusCandidate(fewCreated.record, {
        approve: true,
        adminId: "admin-01",
        note: "Paksa aktif item sedikit",
      }),
    ).toThrow();

    // 4. Lokasi kosong / tidak diketahui
    const unknownLocCandidate = makeCleanCandidate({
      caseId: "CASE-NOLOC-01",
      lokasiKabKota: "",
      regionCity: "",
      provinsi: "Tidak Diketahui",
    });
    const noLocCreated = createCorpusCandidate({
      sessionId: "sess-noloc",
      documentId: "doc-noloc",
      anonymized: unknownLocCandidate,
      consent: makeActiveConsentForCandidate(unknownLocCandidate),
    });
    expect(noLocCreated.record.validation.eligible).toBe(false);
    expect(
      noLocCreated.record.validation.checks.find(
        (c) => c.code === "METADATA_COMPLETE",
      )?.passed,
    ).toBe(false);
    expect(() =>
      moderateCorpusCandidate(noLocCreated.record, {
        approve: true,
        adminId: "admin-01",
        note: "Paksa aktif tanpa lokasi",
      }),
    ).toThrow();

    // 5. Kebocoran PII
    const piiItems = buildSampleItems(6, 360_000_000);
    piiItems[0] = {
      ...piiItems[0],
      uraianRedacted:
        "Pembersihan lahan hubungi owner.rahasia@gmail.com atau 081234567890",
    };
    const piiCandidate = makeCleanCandidate({
      caseId: "CASE-PII-01",
      items: piiItems,
    });
    const piiCreated = createCorpusCandidate({
      sessionId: "sess-pii",
      documentId: "doc-pii",
      anonymized: piiCandidate,
      consent: makeActiveConsentForCandidate(piiCandidate),
    });
    expect(piiCreated.record.validation.eligible).toBe(false);
    expect(
      piiCreated.record.validation.checks.find(
        (c) => c.code === "ZERO_PII_GATE",
      )?.passed,
    ).toBe(false);
    expect(() =>
      moderateCorpusCandidate(piiCreated.record, {
        approve: true,
        adminId: "admin-01",
        note: "Paksa aktif ada PII",
      }),
    ).toThrow();
  });

  it("mendeteksi duplikat exact & near-duplicate (termasuk terhadap baseline data/benchmark/rab-nyata/) dan menolak aktivasi", () => {
    // A. Exact & near-duplicate antar kandidat
    const baseCandidate = makeCleanCandidate({
      caseId: "CASE-BASE-001",
      lokasiKabKota: "Kota Bandung",
      luasBangunanM2: 72,
      areaM2: 72,
      floors: 1,
      totalRab: 360_000_000,
      items: buildSampleItems(20, 360_000_000),
    });
    const baseConsent = makeActiveConsentForCandidate(baseCandidate);
    const { record: baseRecord } = createCorpusCandidate({
      sessionId: "sess-base",
      documentId: "doc-base",
      anonymized: baseCandidate,
      consent: baseConsent,
    });

    // Exact duplicate (caseId berbeda, isi identik)
    const exactDupCandidate = makeCleanCandidate({
      caseId: "CASE-DUP-EXACT",
      lokasiKabKota: "Bandung",
      luasBangunanM2: 72,
      areaM2: 72,
      floors: 1,
      totalRab: 360_000_400, // dalam pembulatan ribuan yang sama
      items: buildSampleItems(20, 360_000_000),
    });
    expect(computeCandidateFingerprint(exactDupCandidate)).toBe(
      computeCandidateFingerprint(baseCandidate),
    );
    const exactDupCreated = createCorpusCandidate({
      sessionId: "sess-dup-exact",
      documentId: "doc-dup-exact",
      anonymized: exactDupCandidate,
      consent: makeActiveConsentForCandidate(exactDupCandidate),
      existingRecords: [baseRecord],
    });
    expect(exactDupCreated.record.duplicateOfCaseId).toBe("CASE-BASE-001");
    expect(exactDupCreated.record.validation.eligible).toBe(false);
    expect(exactDupCreated.record.status).toBe("ditolak");
    expect(() =>
      moderateCorpusCandidate(exactDupCreated.record, {
        approve: true,
        adminId: "admin-01",
        note: "Aktifkan duplikat",
      }),
    ).toThrow();

    // Near-duplicate: lokasi sama, luas 73.5 m² (selisih 1.5 m² <= 2), total 365 jt (selisih 1.37% <= 2%), 20/20 item workItemId cocok
    const nearItems = buildSampleItems(20, 365_000_000).map((it, idx) =>
      idx === 0 ? { ...it, volume: it.volume + 1.5 } : it,
    );
    const nearDupCandidate = makeCleanCandidate({
      caseId: "CASE-DUP-NEAR",
      lokasiKabKota: "Kota Bandung",
      luasBangunanM2: 73.5,
      areaM2: 73.5,
      floors: 1,
      totalRab: 365_000_000,
      items: nearItems,
    });
    const nearCheck = detectDuplicateCandidate(nearDupCandidate, [baseRecord]);
    expect(nearCheck.isDuplicate).toBe(true);
    expect(nearCheck.duplicateOfCaseId).toBe("CASE-BASE-001");

    const nearDupCreated = createCorpusCandidate({
      sessionId: "sess-dup-near",
      documentId: "doc-dup-near",
      anonymized: nearDupCandidate,
      consent: makeActiveConsentForCandidate(nearDupCandidate),
      existingRecords: [baseRecord],
    });
    expect(nearDupCreated.record.validation.eligible).toBe(false);
    expect(
      nearDupCreated.record.validation.checks.find(
        (c) => c.code === "NO_DUPLICATE",
      )?.passed,
    ).toBe(false);

    // B. Duplicate check melawan kasus benchmark nyata (rab-20-unsrat-70-purikelapagading-minut)
    const rab20Dir = path.join(
      BENCHMARK_DIR,
      "rab-20-unsrat-70-purikelapagading-minut",
    );
    const rab20Meta = JSON.parse(
      fs.readFileSync(path.join(rab20Dir, "meta.json"), "utf8"),
    ) as BenchmarkMetaLike;
    const rab20Boq = JSON.parse(
      fs.readFileSync(path.join(rab20Dir, "boq.json"), "utf8"),
    ) as BenchmarkBoqLike;

    const rab20Baseline = benchmarkToCandidateForDedup(rab20Meta, rab20Boq);
    expect(rab20Baseline.lokasiKabKota).toBe("Kabupaten Minahasa Utara");
    expect(rab20Baseline.items.length).toBeGreaterThan(20);

    // Simulasikan pengguna mengunggah ulang data rab-20 via pipeline anonymizeRabUpload
    const parsedFromRab20: ParsedRabDocument = {
      id: "doc-reupload-rab20",
      fileName: "reupload-rab20.xlsx",
      fileFormat: "xlsx",
      fileSizeBytes: 25000,
      fileSha256: "b".repeat(64),
      parsedAt: "2026-12-07T05:00:00.000Z",
      docType: "rab_perencanaan",
      rows: (rab20Boq.items ?? []).map((it, idx) => ({
        rowIndex: idx + 1,
        kind: "item" as const,
        uraian: it.item ?? "",
        satuan: it.satuan ?? "ls",
        volume: it.volume ?? 0,
        hargaSatuan: it.hargaSatuan ?? 0,
        jumlah: it.jumlah ?? 0,
        paketHint: it.paket ?? "lainnya",
        rawCells: [],
      })),
      summaries: [],
      declaredGrandTotal: rab20Boq.totalRabAhsp,
      computedItemsSum: (rab20Boq.items ?? []).reduce(
        (s, it) => s + (it.jumlah ?? 0),
        0,
      ),
      currency: "IDR",
      warnings: [],
    };
    const mappingFromRab20: MappingResult = {
      documentId: parsedFromRab20.id,
      catalogVersion: "2026-Q4",
      mappedAt: "2026-12-07T05:01:00.000Z",
      rows: (rab20Boq.items ?? []).map((it, idx) => ({
        rowIndex: idx + 1,
        sourceRow: parsedFromRab20.rows[idx],
        workItemId: it.workItemId ?? null,
        paket: it.paket ?? "lainnya",
        analisisId: null,
        matchedUraian: it.item ?? "",
        matchedSatuan: it.satuan ?? "ls",
        confidence: 0.96,
        band: "tinggi",
        needsConfirmation: false,
        userConfirmed: true,
        candidates: [],
        unitMismatch: false,
        matchReasons: ["exact"],
      })),
      metrics: {
        totalItemRows: parsedFromRab20.rows.length,
        mappedCount: parsedFromRab20.rows.length,
        unmappedCount: 0,
        tinggiCount: parsedFromRab20.rows.length,
        sedangCount: 0,
        rendahCount: 0,
        needsConfirmationCount: 0,
        unitMismatchCount: 0,
        manualOverrideCount: 0,
        coverageByCount: 1,
        coverageByValue: 1,
        mappedAmount: parsedFromRab20.computedItemsSum,
        unmappedAmount: 0,
        totalAmount: parsedFromRab20.computedItemsSum,
        averageConfidence: 0.96,
      },
      unmappedRows: [],
      unmappedItems: [],
      warnings: [],
    };
    const paramsFromRab20: UploadProjectParams = {
      location: "Minahasa Utara, Sulawesi Utara",
      area: 70,
      floors: 2,
      finishing: "menengah",
      year: 2025,
      docType: "rab_perencanaan",
    };
    const reuploadAnon = anonymizeRabUpload({
      caseId: "UPLOAD-MIRROR-RAB20",
      parsed: parsedFromRab20,
      mapping: mappingFromRab20,
      projectParams: paramsFromRab20,
    });

    const dupAgainstBenchmark = detectDuplicateCandidate(
      reuploadAnon.candidate,
      [{ meta: rab20Meta, boq: rab20Boq }],
    );
    expect(dupAgainstBenchmark.isDuplicate).toBe(true);
    expect(dupAgainstBenchmark.duplicateOfCaseId).toBe(
      "rab-20-unsrat-70-purikelapagading-minut",
    );
  });

  it("alur lengkap: kandidat valid + consent -> tervalidasi -> moderasi admin -> aktif -> masuk getActiveCorpusCandidates -> pencabutan instan mengeluarkannya (U3)", () => {
    const candidate = makeCleanCandidate({
      caseId: "CASE-FLOW-001",
      lokasiKabKota: "Kota Yogyakarta",
      provinsi: "Daerah Istimewa Yogyakarta",
      regionCity: "Kota Yogyakarta",
      regionProvince: "Daerah Istimewa Yogyakarta",
      luasBangunanM2: 80,
      areaM2: 80,
      totalRab: 400_000_000,
      totalAmount: 400_000_000,
      items: buildSampleItems(6, 400_000_000),
    });
    const consent = makeActiveConsentForCandidate(
      candidate,
      "user-yogya-1",
      "internal_plus_aggregate",
    );

    const created = createCorpusCandidate({
      sessionId: "sess-flow-1",
      documentId: "doc-flow-1",
      anonymized: candidate,
      consent,
      nowIso: "2026-12-07T06:00:00.000Z",
    });

    expect(created.record.status).toBe("tervalidasi");
    expect(created.record.validation.eligible).toBe(true);
    expect(created.auditEntries).toHaveLength(2);
    expect(created.auditEntries[0].action).toBe("submitted_candidate");
    expect(created.auditEntries[1].action).toBe("validated");
    // Belum aktif sebelum moderasi admin (U3)
    expect(getActiveCorpusCandidates([created.record])).toEqual([]);

    // Tolak moderasi tanpa catatan >= 5 karakter harus melempar Error
    expect(() =>
      moderateCorpusCandidate(created.record, {
        approve: false,
        adminId: "admin-1",
        note: "no",
      }),
    ).toThrow(/5 karakter/i);

    // Moderasi setuju -> aktif
    const moderated = moderateCorpusCandidate(created.record, {
      approve: true,
      adminId: "admin-super-01",
      note: "Lolos QA teknis dan bebas PII",
      nowIso: "2026-12-07T06:10:00.000Z",
    });
    expect(moderated.record.status).toBe("aktif");
    expect(moderated.record.activatedAt).toBe("2026-12-07T06:10:00.000Z");
    expect(moderated.record.moderatedBy).toBe("admin-super-01");
    expect(moderated.auditEntry.action).toBe("activated");

    expect(getActiveCorpusCandidates([moderated.record])).toHaveLength(1);

    // Pencabutan oleh pemilik data -> langsung keluar dari getActiveCorpusCandidates (U3)
    const revoked = revokeCorpusCandidate(
      moderated.record,
      "Pemilik menarik data sesuai UU PDP",
      "2026-12-07T07:00:00.000Z",
    );
    expect(revoked.record.status).toBe("dicabut");
    expect(revoked.record.revokedAt).toBe("2026-12-07T07:00:00.000Z");
    expect(isConsentActiveForCorpus(revoked.record.consent)).toBe(false);
    expect(revoked.auditEntry.action).toBe("consent_revoked");
    expect(getActiveCorpusCandidates([revoked.record])).toEqual([]);

    // Re-aktivasi setelah dicabut harus ditolak
    expect(() =>
      moderateCorpusCandidate(revoked.record, {
        approve: true,
        adminId: "admin-super-01",
        note: "Coba aktifkan kembali",
      }),
    ).toThrow();
  });

  it("menolak aktivasi jika consent masih private_only (tidak opt-in)", () => {
    const candidate = makeCleanCandidate({ caseId: "CASE-PRIVATE-01" });
    const privateConsent = createDefaultConsent(
      "upload_private_01",
      "user-private-01",
    );
    const created = createCorpusCandidate({
      sessionId: "sess-priv",
      documentId: "doc-priv",
      anonymized: candidate,
      consent: privateConsent,
    });
    expect(created.record.status).toBe("tervalidasi");
    expect(() =>
      moderateCorpusCandidate(created.record, {
        approve: true,
        adminId: "admin-1",
        note: "Coba aktifkan tanpa consent",
      }),
    ).toThrow(/persetujuan/i);
  });

  it("buildCorpusCoverageReport menghitung byRegion, byAreaClass, byDocType, bySplit, dan kuorum wilayah dengan benar", () => {
    const specs: Array<{
      caseId: string;
      region: string;
      province: string;
      area: number;
      docType: CorpusDocType;
      total: number;
      cov: number;
      action: "activate" | "reject" | "revoke";
    }> = [
      {
        caseId: "COV-01",
        region: "Kota Bandung",
        province: "Jawa Barat",
        area: 36, // <=45m2
        docType: "rab_perencanaan",
        total: 160_000_000,
        cov: 0.9,
        action: "activate",
      },
      {
        caseId: "COV-02",
        region: "Kota Bandung",
        province: "Jawa Barat",
        area: 70, // 46-90m2
        docType: "realisasi_lapangan",
        total: 350_000_000,
        cov: 0.95,
        action: "activate",
      },
      {
        caseId: "COV-03",
        region: "Kota Surabaya",
        province: "Jawa Timur",
        area: 120, // >90m2
        docType: "rab_perencanaan",
        total: 600_000_000,
        cov: 0.85,
        action: "activate",
      },
      {
        caseId: "COV-04",
        region: "Kota Bandung",
        province: "Jawa Barat",
        area: 45, // <=45m2 (dicabut, tidak boleh masuk metrik korpus aktif)
        docType: "realisasi_lapangan",
        total: 200_000_000,
        cov: 0.8,
        action: "revoke",
      },
      {
        caseId: "COV-05",
        region: "Kota Medan",
        province: "Sumatera Utara",
        area: 100, // ditolak (biaya/m2 Rp 100.000/m2), tidak boleh masuk metrik aktif
        docType: "rab_perencanaan",
        total: 10_000_000,
        cov: 0.5,
        action: "reject",
      },
    ];

    const records = specs.map((s) => {
      const cand = makeCleanCandidate({
        caseId: s.caseId,
        lokasiKabKota: s.region,
        regionCity: s.region,
        provinsi: s.province,
        regionProvince: s.province,
        luasBangunanM2: s.area,
        areaM2: s.area,
        docType: s.docType,
        totalRab: s.total,
        totalAmount: s.total,
        items: buildSampleItems(6, s.total),
        mappingCoverageByValue: s.cov,
      });
      const consent = makeActiveConsentForCandidate(
        cand,
        `user-${s.caseId}`,
        "internal_plus_aggregate",
      );
      const { record } = createCorpusCandidate({
        sessionId: `sess-${s.caseId}`,
        documentId: `doc-${s.caseId}`,
        anonymized: cand,
        consent,
        nowIso: "2026-12-07T08:00:00.000Z",
      });
      if (s.action === "activate") {
        return moderateCorpusCandidate(record, {
          approve: true,
          adminId: "admin-cov",
          note: "Aktif untuk laporan cakupan",
          nowIso: "2026-12-07T08:05:00.000Z",
        }).record;
      }
      if (s.action === "revoke") {
        const act = moderateCorpusCandidate(record, {
          approve: true,
          adminId: "admin-cov",
          note: "Aktif lalu dicabut",
        }).record;
        return revokeCorpusCandidate(act, "Tarik ulang").record;
      }
      return record;
    });

    const report = buildCorpusCoverageReport(records, 2);

    expect(report.totalCandidates).toBe(5);
    expect(report.activeCount).toBe(3);
    expect(report.byStatus.aktif).toBe(3);
    expect(report.byStatus.dicabut).toBe(1);
    expect(report.byStatus.ditolak).toBe(1);

    expect(report.byRegion).toEqual({
      "Kota Bandung": 2,
      "Kota Surabaya": 1,
    });
    expect(report.regionsMeetingThreshold).toEqual(["Kota Bandung"]);
    expect(report.minSamplesPerRegionThreshold).toBe(2);

    expect(report.byAreaClass).toEqual({
      "<=45m2": 1,
      "46-90m2": 1,
      ">90m2": 1,
    });
    expect(report.byDocType).toEqual({
      rab_perencanaan: 2,
      realisasi_lapangan: 1,
    });

    const expectedActiveSplits = records
      .filter((r) => r.status === "aktif")
      .reduce(
        (acc, r) => {
          acc[r.assignedSplit] += 1;
          return acc;
        },
        { kalibrasi: 0, uji: 0 },
      );
    expect(report.bySplit).toEqual(expectedActiveSplits);
    expect(report.bySplit.kalibrasi + report.bySplit.uji).toBe(3);

    expect(report.byRegionAndDocType["Kota Bandung"].rab_perencanaan).toBe(1);
    expect(report.byRegionAndDocType["Kota Bandung"].realisasi_lapangan).toBe(1);
    expect(report.byRegionAndDocType["Kota Surabaya"].rab_perencanaan).toBe(1);
    expect(report.byRegionAndDocType["Kota Surabaya"].realisasi_lapangan).toBe(0);

    // Median mappingCoverageByValue dari 3 aktif: [0.85, 0.9, 0.95] -> 0.9
    expect(report.medianCoverageByValue).toBe(0.9);
  });
});
