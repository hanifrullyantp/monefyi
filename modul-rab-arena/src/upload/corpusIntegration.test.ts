import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  buildConsentPreview,
  createDefaultConsent,
  grantConsent,
} from "./consent";
import {
  countEligibleFieldActualsFromManifest,
  loadContributedCorpus,
  parseContributedCorpusManifest,
  toContributedEvalCase,
  validateManifestEntryInvariants,
} from "./corpusLoader";
import type {
  AnonymizedRabCandidate,
  AnonymizedRabItem,
  ConsentRecord,
  CorpusCandidateRecord,
  CorpusDocType,
} from "./types";
import {
  assignDeterministicSplit,
  createCorpusCandidate,
  moderateCorpusCandidate,
  revokeCorpusCandidate,
} from "./validator";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "../../..");
const CONTRIB_MANIFEST_PATH = path.join(
  REPO_ROOT,
  "data/korpus-kontribusi/manifest.json",
);
const UJI_HASH_PATH = path.join(
  REPO_ROOT,
  "docs/audit/rab-92/UJI-HASH.json",
);
const SCORE_JSON_PATH = path.join(REPO_ROOT, "docs/audit/rab-92/SCORE.json");

function makeItems(totalTarget = 350_000_000): AnonymizedRabItem[] {
  const base = [
    { workItemId: "persiapan.bersih", paket: "persiapan", uraian: "Pembersihan lahan", satuan: "m²", volume: 70 },
    { workItemId: "tanah.galian", paket: "tanah_pondasi", uraian: "Galian tanah pondasi", satuan: "m³", volume: 22 },
    { workItemId: "struktur.beton_sloof", paket: "struktur", uraian: "Sloof beton bertulang", satuan: "m³", volume: 6 },
    { workItemId: "dinding.pasangan", paket: "dinding", uraian: "Pasangan dinding bata ringan", satuan: "m²", volume: 160 },
    { workItemId: "atap.rangka", paket: "atap", uraian: "Rangka atap baja ringan", satuan: "m²", volume: 90 },
    { workItemId: "cat.dinding", paket: "cat", uraian: "Pengecatan dinding interior", satuan: "m²", volume: 300 },
  ];
  const each = Math.round(totalTarget / base.length);
  return base.map((b, idx) => {
    const amount =
      idx === base.length - 1
        ? totalTarget - each * (base.length - 1)
        : each;
    return {
      workItemId: b.workItemId,
      paket: b.paket,
      uraianRedacted: b.uraian,
      satuan: b.satuan,
      volume: b.volume,
      unitPrice: Math.round(amount / b.volume),
      amount,
      confidenceBand: "tinggi",
    };
  });
}

function makeCandidate(
  caseId: string,
  docType: CorpusDocType = "rab_perencanaan",
  lokasiKabKota = "Kota Bandung",
  provinsi = "Jawa Barat",
  area = 70,
  totalRab = 350_000_000,
): AnonymizedRabCandidate {
  const items = makeItems(totalRab);
  const rekapPaket: Record<string, number> = {};
  for (const it of items) {
    rekapPaket[it.paket] = (rekapPaket[it.paket] ?? 0) + it.amount;
  }
  return {
    caseId,
    candidateHash: `hash_${caseId}`,
    contentFingerprint: `fp_${caseId}`,
    sourceFileSha256: "c".repeat(64),
    docType,
    lokasiKabKota,
    provinsi,
    regionProvince: provinsi,
    regionCity: lokasiKabKota,
    areaBand: area <= 45 ? "<=45m2" : area <= 90 ? "46-90m2" : ">90m2",
    luasBangunanM2: area,
    areaM2: area,
    floors: 1,
    finishing: "menengah",
    year: 2025,
    totalRab,
    totalAmount: totalRab,
    perM2: Math.round(totalRab / area),
    rekapPaket,
    perPaket: rekapPaket,
    items,
    mappingCoverageByValue: 0.94,
    arithmeticIssueCount: 0,
    anonymizedAt: "2026-12-07T06:00:00.000Z",
  };
}

function makeGrantedConsent(
  candidate: AnonymizedRabCandidate,
  userId = "user-u6",
): ConsentRecord {
  const def = createDefaultConsent(`up_${candidate.caseId}`, userId, "2026-12-07T06:00:00.000Z");
  const preview = buildConsentPreview(
    {
      candidate,
      findings: [],
      redactionSummary: { totalRedacted: 0, byCategory: {}, redactedLocationFields: [] },
      leakCheck: [],
      redactedCount: 0,
      unresolvedHighRiskCount: 0,
      passedZeroPiiGate: true,
      summary: "clean",
    },
    "internal_plus_aggregate",
  );
  return grantConsent(def, {
    tier: "internal_plus_aggregate",
    checkedOptIn: true,
    preview,
    acceptedSeparateFromTos: true,
    nowIso: "2026-12-07T06:01:00.000Z",
  });
}

function makeActiveRecord(
  caseId: string,
  docType: CorpusDocType = "rab_perencanaan",
  lokasiKabKota = "Kota Bandung",
  provinsi = "Jawa Barat",
): CorpusCandidateRecord {
  const cand = makeCandidate(caseId, docType, lokasiKabKota, provinsi);
  const consent = makeGrantedConsent(cand, `user_${caseId}`);
  const created = createCorpusCandidate({
    sessionId: `sess_${caseId}`,
    documentId: `doc_${caseId}`,
    anonymized: cand,
    consent,
    nowIso: "2026-12-07T06:02:00.000Z",
  });
  return moderateCorpusCandidate(created.record, {
    approve: true,
    adminId: "admin-u6",
    note: "Lolos validasi & QA U6",
    nowIso: "2026-12-07T06:05:00.000Z",
  }).record;
}

function pickCaseIdForSplit(prefix: string, targetSplit: "kalibrasi" | "uji"): string {
  for (let i = 1; i < 200; i++) {
    const id = `${prefix}-${String(i).padStart(3, "0")}`;
    if (assignDeterministicSplit(id).split === targetSplit) {
      return id;
    }
  }
  throw new Error(`Unable to find caseId for split=${targetSplit}`);
}

describe("corpusLoader & U6 integration (U3, U4, U5, U6, A2, A5)", () => {
  it("menolak keras kandidat berstatus kandidat/tervalidasi/ditolak/dicabut, private_only, split manipulatif, sintetis, dan PII leak", () => {
    const activeClean = makeActiveRecord("U6-CLEAN-01", "rab_perencanaan");

    // 1. Status masih kandidat
    const kandidatOnly: CorpusCandidateRecord = {
      ...makeActiveRecord("U6-KANDIDAT-01"),
      status: "kandidat",
    };

    // 2. Status masih tervalidasi (belum moderasi admin)
    const candTerval = makeCandidate("U6-TERVAL-01");
    const tervalidasiOnly = createCorpusCandidate({
      sessionId: "sess-t",
      documentId: "doc-t",
      anonymized: candTerval,
      consent: makeGrantedConsent(candTerval),
    }).record;
    expect(tervalidasiOnly.status).toBe("tervalidasi");

    // 3. Status ditolak
    const ditolakRec: CorpusCandidateRecord = {
      ...makeActiveRecord("U6-DITOLAK-01"),
      status: "ditolak",
    };

    // 4. Status dicabut
    const dicabutRec = revokeCorpusCandidate(
      makeActiveRecord("U6-DICABUT-01"),
      "Pemilik tarik data",
    ).record;

    // 5. Consent private_only (meski status dipaksa aktif)
    const privateOnlyRec: CorpusCandidateRecord = {
      ...makeActiveRecord("U6-PRIV-01"),
      consent: createDefaultConsent("up-priv", "user-priv"),
    };

    // 6. Split manipulatif (assignedSplit dibalik dari hash deterministik)
    const splitBase = makeActiveRecord("U6-SPLIT-TAMPER-01");
    const splitManipulativeRec: CorpusCandidateRecord = {
      ...splitBase,
      assignedSplit: splitBase.assignedSplit === "uji" ? "kalibrasi" : "uji",
    };

    // 7. Split assignedBeforeEval === false
    const splitFlagBadRec: CorpusCandidateRecord = {
      ...makeActiveRecord("U6-SPLIT-FLAG-01"),
      splitAssignedBeforeEval: false,
    };

    // 8. PII leak pada payload teranonimisasi
    const piiBase = makeActiveRecord("U6-PII-LEAK-01");
    const piiLeakRec: CorpusCandidateRecord = {
      ...piiBase,
      anonymized: {
        ...piiBase.anonymized,
        items: piiBase.anonymized.items.map((it, idx) =>
          idx === 0
            ? { ...it, uraianRedacted: "Pembersihan hubungi 081234567890" }
            : it,
        ),
      },
    };

    // 9. Data sintetis ditandai synthetic: true
    const syntheticRec = {
      ...makeActiveRecord("U6-SYNTH-01"),
      synthetic: true,
    } as CorpusCandidateRecord;

    const loaded = loadContributedCorpus([
      activeClean,
      kandidatOnly,
      tervalidasiOnly,
      ditolakRec,
      dicabutRec,
      privateOnlyRec,
      splitManipulativeRec,
      splitFlagBadRec,
      piiLeakRec,
      syntheticRec,
    ]);

    expect(loaded.totalManifestRecords).toBe(10);
    expect(loaded.activeRecords.map((r) => r.caseId)).toEqual(["U6-CLEAN-01"]);
    expect(loaded.evalCases).toHaveLength(1);
    expect(loaded.rejectedOrFiltered).toHaveLength(9);

    expect(() => toContributedEvalCase(splitManipulativeRec)).toThrow(/corpusLoader/i);
    expect(() => toContributedEvalCase(piiLeakRec)).toThrow(/corpusLoader/i);
    expect(validateManifestEntryInvariants(privateOnlyRec).valid).toBe(false);
    expect(validateManifestEntryInvariants(syntheticRec).valid).toBe(false);
  });

  it("pencabutan (revokeCorpusCandidate) langsung mengeluarkan kasus dari loader aktif seketika (U3)", () => {
    const rec = makeActiveRecord("U6-REVOKE-LIVE-01", "realisasi_lapangan");
    const before = loadContributedCorpus([rec]);
    expect(before.summary.totalActive).toBe(1);
    expect(before.summary.realisasiLapanganTotal).toBe(1);

    const { record: revoked } = revokeCorpusCandidate(
      rec,
      "Permintaan hapus UU PDP",
      "2026-12-07T07:00:00.000Z",
    );
    const after = loadContributedCorpus([revoked]);
    expect(after.summary.totalActive).toBe(0);
    expect(after.summary.realisasiLapanganTotal).toBe(0);
    expect(after.evalCases).toEqual([]);
  });

  it("memisahkan secara eksplisit rab_perencanaan vs realisasi_lapangan serta kalibrasi vs uji, dan mengonversi ke modelInput standar", () => {
    const rabKalId = pickCaseIdForSplit("U6-RAB-K", "kalibrasi");
    const rabUjiId = pickCaseIdForSplit("U6-RAB-U", "uji");
    const realKalId = pickCaseIdForSplit("U6-REAL-K", "kalibrasi");
    const realUjiId = pickCaseIdForSplit("U6-REAL-U", "uji");

    const records = [
      makeActiveRecord(rabKalId, "rab_perencanaan", "Kota Bandung", "Jawa Barat"),
      makeActiveRecord(rabUjiId, "rab_perencanaan", "Kota Surabaya", "Jawa Timur"),
      makeActiveRecord(realKalId, "realisasi_lapangan", "Kota Yogyakarta", "Daerah Istimewa Yogyakarta"),
      makeActiveRecord(realUjiId, "realisasi_lapangan", "Kota Semarang", "Jawa Tengah"),
    ];

    const loaded = loadContributedCorpus(records);

    expect(loaded.summary).toEqual({
      totalActive: 4,
      rabPerencanaanTotal: 2,
      rabPerencanaanKalibrasi: 1,
      rabPerencanaanUji: 1,
      realisasiLapanganTotal: 2,
      realisasiLapanganKalibrasi: 1,
      realisasiLapanganUji: 1,
    });

    expect(loaded.byDocType.rab_perencanaan.map((c) => c.caseId)).toEqual([
      rabKalId,
      rabUjiId,
    ]);
    expect(loaded.byDocType.realisasi_lapangan.map((c) => c.caseId)).toEqual([
      realKalId,
      realUjiId,
    ]);
    expect(loaded.bySplit.kalibrasi.map((c) => c.caseId)).toEqual([
      rabKalId,
      realKalId,
    ]);
    expect(loaded.bySplit.uji.map((c) => c.caseId)).toEqual([
      rabUjiId,
      realUjiId,
    ]);

    const evalCase = loaded.evalCases[0];
    expect(evalCase.modelInput.area).toBe(70);
    expect(evalCase.modelInput.location).toBe("Kota Bandung");
    expect(evalCase.modelInput.floors).toBe(1);

    // Pastikan rab_perencanaan tidak pernah dihitung ke fieldActuals (U5)
    const actualsOnlyRab = countEligibleFieldActualsFromManifest(
      records.filter((r) => r.docType === "rab_perencanaan"),
    );
    expect(actualsOnlyRab.count).toBe(0);
    expect(actualsOnlyRab.regions).toEqual([]);

    const actualsWithReal = countEligibleFieldActualsFromManifest(records);
    expect(actualsWithReal.count).toBe(2);
    expect(actualsWithReal.kalibrasiCount).toBe(1);
    expect(actualsWithReal.ujiCount).toBe(1);
    expect(actualsWithReal.regions).toEqual([
      "kota semarang",
      "kota yogyakarta",
    ]);
  });

  it("integritas repositori: manifest.json kosong jujur (cases: []), UJI-HASH.json utuh (c9686d15...), dan SCORE.json tetap 76.54", () => {
    const manifestRaw = JSON.parse(
      fs.readFileSync(CONTRIB_MANIFEST_PATH, "utf8"),
    ) as unknown;
    const manifest = parseContributedCorpusManifest(manifestRaw);

    expect(manifest.schemaVersion).toBe(1);
    expect(manifest.cases).toEqual([]);

    const loadedManifest = loadContributedCorpus(manifest);
    expect(loadedManifest.summary.totalActive).toBe(0);
    expect(countEligibleFieldActualsFromManifest(manifest).count).toBe(0);

    const ujiHash = JSON.parse(fs.readFileSync(UJI_HASH_PATH, "utf8")) as {
      count: number;
      combinedSha256: string;
    };
    expect(ujiHash.count).toBe(7);
    expect(ujiHash.combinedSha256.startsWith("c9686d15")).toBe(true);

    const score = JSON.parse(fs.readFileSync(SCORE_JSON_PATH, "utf8")) as {
      total: number;
      categories: { fieldActuals: { score: number } };
    };
    expect(score.total).toBe(76.54);
    expect(score.categories.fieldActuals.score).toBe(0);
  });
});
