import { describe, expect, it } from "vitest";
import {
  anonymizeRabUpload,
  coarsenLocationToKabKota,
  detectPiiLeaks,
  extractForbiddenTerms,
  scrubPiiText,
} from "./anonymizer";
import type {
  MappingResult,
  ParsedRabDocument,
  UploadProjectParams,
} from "./types";

const SYNTHETIC_PII_STRINGS = [
  "Budi Santoso",
  "Ir. Budi Santoso, S.T.",
  "PT Maju Jaya Konstruksi Sejahtera",
  "CV Karya Prima",
  "Jl. Melati Indah",
  "Melati Indah",
  "No. 45",
  "Blok C2",
  "RT 04/RW 09",
  "Kel. Sukamaju",
  "Sukamaju",
  "Kec. Cibinong",
  "Cibinong",
  "16914",
  "+62 812-3456-7890",
  "085712345678",
  "budi.santoso@contoh-klien.co.id",
  "12.345.678.9-012.000",
  "SPK/042/MJK/XII/2026",
  "KOP SURAT",
  "Mengetahui / Disetujui Oleh / Tanda Tangan",
  "https://internal.contoh-klien.co.id/rab/42",
  "@budisantoso_ars",
  "RAB_Rumah_Budi_Santoso_Cibinong_2026.xlsx",
];

function createPiiInjectedFixture(): {
  fileName: string;
  parsed: ParsedRabDocument;
  mapping: MappingResult;
  projectParams: UploadProjectParams;
} {
  const fileName = "RAB_Rumah_Budi_Santoso_Cibinong_2026.xlsx";

  const parsed: ParsedRabDocument = {
    id: "doc-pii-test-001",
    fileName,
    fileFormat: "xlsx",
    fileSizeBytes: 42800,
    fileSha256:
      "a3b1c2d4e5f60718293a4b5c6d7e8f9011223344556677889900aabbccddeeff",
    parsedAt: "2026-12-07T01:00:00.000Z",
    docType: "rab_perencanaan",
    rows: [
      {
        rowIndex: 1,
        kind: "note",
        uraian:
          "KOP SURAT PT Maju Jaya Konstruksi Sejahtera | NPWP 12.345.678.9-012.000 | No. Kontrak SPK/042/MJK/XII/2026",
        rawCells: ["KOP SURAT"],
      },
      {
        rowIndex: 2,
        kind: "note",
        uraian:
          "Pemilik: Ir. Budi Santoso, S.T. | Alamat: Jl. Melati Indah No. 45 Blok C2, RT 04/RW 09, Kel. Sukamaju, Kec. Cibinong, Kab. Bogor 16914 | HP +62 812-3456-7890 | Email budi.santoso@contoh-klien.co.id",
        rawCells: ["Pemilik"],
      },
      {
        rowIndex: 3,
        kind: "section_header",
        uraian: "I. PEKERJAAN PONDASI & TANAH",
        rawCells: ["I", "PEKERJAAN PONDASI & TANAH"],
      },
      {
        rowIndex: 4,
        kind: "item",
        uraian:
          "Galian tanah pondasi menerus kedalaman 1.2m (Pelaksana: CV Karya Prima, WA 085712345678)",
        satuan: "m3",
        volume: 42.5,
        hargaSatuan: 115000,
        jumlah: 4887500,
        paketHint: "pondasi",
        rawCells: ["4", "Galian tanah pondasi", "m3", "42.5", "115000", "4887500"],
      },
      {
        rowIndex: 5,
        kind: "item",
        uraian:
          "Pasangan pondasi batu kali 1:4 proyek Jl. Melati Indah No. 45 Blok C2, Kec. Cibinong",
        satuan: "m3",
        volume: 38.0,
        hargaSatuan: 920000,
        jumlah: 34960000,
        paketHint: "pondasi",
        rawCells: ["5", "Pasangan pondasi batu kali", "m3", "38", "920000", "34960000"],
      },
      {
        rowIndex: 6,
        kind: "item",
        uraian:
          "Beton bertulang K-250 kolom & balok struktur (referensi https://internal.contoh-klien.co.id/rab/42 @budisantoso_ars)",
        satuan: "m3",
        volume: 24.0,
        hargaSatuan: 4250000,
        jumlah: 102000000,
        paketHint: "struktur",
        rawCells: ["6", "Beton bertulang K-250", "m3", "24", "4250000", "102000000"],
      },
      {
        rowIndex: 7,
        kind: "item",
        uraian:
          "Pasangan dinding bata ringan 10 cm + plester aci (Pemilik: Ir. Budi Santoso, S.T., email budi.santoso@contoh-klien.co.id)",
        satuan: "m2",
        volume: 260.0,
        hargaSatuan: 245000,
        jumlah: 63700000,
        paketHint: "dinding",
        rawCells: ["7", "Pasangan dinding bata ringan", "m2", "260", "245000", "63700000"],
      },
      {
        rowIndex: 8,
        kind: "note",
        uraian:
          "Mengetahui / Disetujui Oleh / Tanda Tangan: Ir. Budi Santoso, S.T. & Direktur PT Maju Jaya Konstruksi Sejahtera | Materai 10.000",
        rawCells: ["Footer TTD"],
      },
    ],
    summaries: [
      {
        rowIndex: 9,
        kind: "grand_total",
        label: "TOTAL RAB",
        amount: 205547500,
        rawCells: ["TOTAL RAB", "205547500"],
      },
    ],
    declaredSubtotal: 205547500,
    declaredGrandTotal: 205547500,
    computedItemsSum: 205547500,
    currency: "IDR",
    metadata: {
      owner: "Ir. Budi Santoso, S.T.",
      contractor: "PT Maju Jaya Konstruksi Sejahtera",
      subcontractor: "CV Karya Prima",
      address:
        "Jl. Melati Indah No. 45 Blok C2, RT 04/RW 09, Kel. Sukamaju, Kec. Cibinong, Kab. Bogor 16914",
      phone: "+62 812-3456-7890",
      email: "budi.santoso@contoh-klien.co.id",
      npwp: "12.345.678.9-012.000",
      contractNumber: "SPK/042/MJK/XII/2026",
    },
    warnings: [],
  };

  const mapping: MappingResult = {
    documentId: parsed.id,
    catalogVersion: "2026-Q4",
    mappedAt: "2026-12-07T01:05:00.000Z",
    rows: [
      {
        rowIndex: 4,
        sourceRow: parsed.rows[3],
        workItemId: "PND-01",
        paket: "pondasi",
        analisisId: "AHS-PND-01",
        matchedUraian: "Galian tanah pondasi",
        matchedSatuan: "m3",
        confidence: 0.94,
        band: "tinggi",
        needsConfirmation: false,
        userConfirmed: true,
        candidates: [],
        unitMismatch: false,
        matchReasons: ["exact"],
      },
      {
        rowIndex: 5,
        sourceRow: parsed.rows[4],
        workItemId: "PND-02",
        paket: "pondasi",
        analisisId: "AHS-PND-02",
        matchedUraian: "Pasangan pondasi batu kali",
        matchedSatuan: "m3",
        confidence: 0.92,
        band: "tinggi",
        needsConfirmation: false,
        userConfirmed: true,
        candidates: [],
        unitMismatch: false,
        matchReasons: ["exact"],
      },
      {
        rowIndex: 6,
        sourceRow: parsed.rows[5],
        workItemId: "STR-01",
        paket: "struktur",
        analisisId: "AHS-STR-01",
        matchedUraian: "Beton bertulang K-250",
        matchedSatuan: "m3",
        confidence: 0.95,
        band: "tinggi",
        needsConfirmation: false,
        userConfirmed: true,
        candidates: [],
        unitMismatch: false,
        matchReasons: ["exact"],
      },
      {
        rowIndex: 7,
        sourceRow: parsed.rows[6],
        workItemId: "DND-01",
        paket: "dinding",
        analisisId: "AHS-DND-01",
        matchedUraian: "Pasangan dinding bata ringan",
        matchedSatuan: "m2",
        confidence: 0.91,
        band: "tinggi",
        needsConfirmation: false,
        userConfirmed: true,
        candidates: [],
        unitMismatch: false,
        matchReasons: ["exact"],
      },
    ],
    metrics: {
      totalItemRows: 4,
      mappedCount: 4,
      unmappedCount: 0,
      tinggiCount: 4,
      sedangCount: 0,
      rendahCount: 0,
      needsConfirmationCount: 0,
      unitMismatchCount: 0,
      manualOverrideCount: 0,
      coverageByCount: 1,
      coverageByValue: 1,
      mappedAmount: 205547500,
      unmappedAmount: 0,
      totalAmount: 205547500,
      averageConfidence: 0.93,
    },
    unmappedRows: [],
    unmappedItems: [],
    warnings: [],
  };

  const projectParams: UploadProjectParams = {
    projectName: "Rumah Tinggal Ir. Budi Santoso Cibinong",
    location:
      "Jl. Melati Indah No. 45 Blok C2, RT 04/RW 09, Kel. Sukamaju, Kec. Cibinong, Kab. Bogor 16914",
    area: 120,
    floors: 2,
    finishing: "menengah",
    roofType: "pelana",
    year: 2026,
    docType: "rab_perencanaan",
    notes:
      "Kontraktor utama PT Maju Jaya Konstruksi Sejahtera, subkon CV Karya Prima, SPK/042/MJK/XII/2026",
  };

  return { fileName, parsed, mapping, projectParams };
}

describe("anonymizer (Fase U4 Bagian 1)", () => {
  it("mengkasarkan lokasi rinci ke tingkat Kab/Kota + Provinsi dan membuang jalan/RT/RW/kelurahan/kecamatan/kode pos", () => {
    const bogor = coarsenLocationToKabKota(
      "Jl. Melati Indah No. 45 Blok C2, RT 04/RW 09, Kel. Sukamaju, Kec. Cibinong, Kab. Bogor 16914",
    );
    expect(bogor.lokasiKabKota).toBe("Kabupaten Bogor");
    expect(bogor.provinsi).toBe("Jawa Barat");
    expect(bogor.redactedFields).toEqual(
      expect.arrayContaining([
        "jalan",
        "blok_kavling_nomor",
        "rt_rw",
        "kelurahan_desa",
        "kecamatan",
        "kode_pos",
      ]),
    );

    const kotaBogor = coarsenLocationToKabKota(
      "Perum Taman Yasmin Blok B3, Kec. Bogor Barat, Kota Bogor, Jawa Barat 16112",
    );
    expect(kotaBogor.lokasiKabKota).toBe("Kota Bogor");
    expect(kotaBogor.provinsi).toBe("Jawa Barat");

    const jaksel = coarsenLocationToKabKota(
      "Jl. Kemang Raya No. 12, Kebayoran Baru, Jakarta Selatan, DKI Jakarta 12730",
    );
    expect(jaksel.lokasiKabKota).toBe("Kota Administrasi Jakarta Selatan");
    expect(jaksel.provinsi).toBe("Daerah Khusus Ibukota Jakarta");

    const yogya = coarsenLocationToKabKota("Jogja, DIY");
    expect(yogya.lokasiKabKota).toBe("Kota Yogyakarta");
    expect(yogya.provinsi).toBe("Daerah Istimewa Yogyakarta");

    const unknown = coarsenLocationToKabKota(
      "Jl. Rahasia No. 99, RT 01/RW 02, Kel. Fiktif 99999",
    );
    expect(unknown.lokasiKabKota).toBe("Kabupaten/Kota Tidak Diketahui");
    expect(JSON.stringify(unknown)).not.toContain("Rahasia");
    expect(JSON.stringify(unknown)).not.toContain("Fiktif");
    expect(JSON.stringify(unknown)).not.toContain("99999");
  });

  it("membersihkan seluruh kategori PII pada teks bebas tanpa merusak istilah teknis konstruksi", () => {
    const raw =
      "Pekerjaan Beton K-250 Pipa PVC AW 4 inch | Pemilik: Ir. Budi Santoso, S.T. | " +
      "Kontraktor: PT Maju Jaya Konstruksi Sejahtera & CV Karya Prima | " +
      "Jl. Melati Indah No. 45 Blok C2, RT 04/RW 09, Kel. Sukamaju, Kec. Cibinong, Kab. Bogor 16914 | " +
      "HP +62 812-3456-7890 / 085712345678 / (021) 555-1234 | " +
      "Email budi.santoso@contoh-klien.co.id | NPWP 12.345.678.9-012.000 | " +
      "NIK 3201012345678901 | SPK/042/MJK/XII/2026 | " +
      "https://internal.contoh-klien.co.id/rab/42 @budisantoso_ars | " +
      "KOP SURAT | Mengetahui / Disetujui Oleh / Tanda Tangan";

    const res = scrubPiiText(raw);
    expect(res.sanitized).toContain("Beton K-250");
    expect(res.sanitized).toContain("Pipa PVC AW 4 inch");
    expect(res.sanitized).toContain("[EMAIL_DIHAPUS]");
    expect(res.sanitized).toContain("[TELEPON_DIHAPUS]");
    expect(res.sanitized).toContain("[IDENTITAS_DIHAPUS]");
    expect(res.sanitized).toContain("[KONTRAK_DIHAPUS]");
    expect(res.sanitized).toContain("[PERUSAHAAN_DIHAPUS]");
    expect(res.sanitized).toContain("[NAMA_DIHAPUS]");
    expect(res.sanitized).toContain("[ALAMAT_DIHAPUS]");
    expect(res.sanitized).toContain("[KOP_TTD_DIHAPUS]");
    expect(res.sanitized).toContain("[URL_DIHAPUS]");
    expect(res.sanitized).toContain("[AKUN_DIHAPUS]");

    for (const pii of SYNTHETIC_PII_STRINGS.slice(0, -1)) {
      expect(res.sanitized).not.toContain(pii);
    }
    expect(detectPiiLeaks(res.sanitized, "testText")).toEqual([]);
  });

  it("menghasilkan kandidat bebas PII (0 kebocoran) dan mempertahankan angka teknis RAB secara utuh", () => {
    const fixture = createPiiInjectedFixture();
    const result = anonymizeRabUpload({
      caseId: "CASE-BOGOR-001",
      fileName: fixture.fileName,
      parsed: fixture.parsed,
      mapping: fixture.mapping,
      projectParams: fixture.projectParams,
    });

    expect(result.passedZeroPiiGate).toBe(true);
    expect(result.leakCheck).toEqual([]);
    expect(detectPiiLeaks(result.candidate)).toEqual([]);
    expect(result.redactionSummary.totalRedacted).toBeGreaterThan(0);

    const serializedCandidate = JSON.stringify(result.candidate);
    for (const pii of SYNTHETIC_PII_STRINGS) {
      expect(serializedCandidate.toLowerCase()).not.toContain(
        pii.toLowerCase(),
      );
    }

    // Lokasi hanya Kab/Kota + Provinsi
    expect(result.candidate.lokasiKabKota).toBe("Kabupaten Bogor");
    expect(result.candidate.provinsi).toBe("Jawa Barat");

    // Seluruh angka teknis RAB tetap utuh
    expect(result.candidate.luasBangunanM2).toBe(120);
    expect(result.candidate.totalRab).toBe(205547500);
    expect(result.candidate.items).toHaveLength(4);
    expect(result.candidate.items[0]).toMatchObject({
      workItemId: "PND-01",
      paket: "pondasi",
      satuan: "m3",
      volume: 42.5,
      unitPrice: 115000,
      amount: 4887500,
    });
    expect(result.candidate.rekapPaket).toEqual({
      pondasi: 4887500 + 34960000,
      struktur: 102000000,
      dinding: 63700000,
    });
    expect(result.candidate.candidateHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it("detectPiiLeaks mendeteksi kebocoran tersembunyi termasuk explicitForbiddenTerms (red-team)", () => {
    const dirtyObject = {
      lokasiKabKota: "Kabupaten Bogor",
      items: [
        {
          uraianRedacted:
            "Pekerjaan cat proyek Villa Melati milik Bpk. Hendra (WA 081399887766)",
        },
      ],
    };

    const leaks = detectPiiLeaks(dirtyObject, "candidate", {
      explicitForbiddenTerms: ["Villa Melati"],
    });
    expect(leaks.length).toBeGreaterThanOrEqual(3);
    expect(leaks.map((l) => l.category)).toEqual(
      expect.arrayContaining(["telepon", "nama_orang", "forbidden_term"]),
    );
  });

  it("menutup celah red-team 1 & 2: variasi rekening bank/a.n. dan telepon bertanda kurung (+62)/(62)", () => {
    const rek1 = scrubPiiText("Transfer ke Rekening: 1234567890");
    expect(rek1.sanitized).toBe("Transfer ke [REKENING_DIHAPUS]");
    expect(rek1.sanitized).not.toContain("1234567890");
    expect(detectPiiLeaks(rek1.sanitized)).toEqual([]);

    const rek2 = scrubPiiText("Pembayaran via Rek 1234567890 atau Bank BCA a.n. Budi 1234567890");
    expect(rek2.sanitized).not.toContain("1234567890");
    expect(rek2.sanitized).not.toContain("Budi");
    expect(rek2.sanitized).toContain("[REKENING_DIHAPUS]");
    expect(detectPiiLeaks(rek2.sanitized)).toEqual([]);

    const rek3 = scrubPiiText("Bank Mandiri atas nama PT Maju Jaya 1234-5678-90123");
    expect(rek3.sanitized).toBe("[REKENING_DIHAPUS]");
    expect(detectPiiLeaks(rek3.sanitized)).toEqual([]);

    const telp1 = scrubPiiText("Telp (+62) 812-3456-7890");
    expect(telp1.sanitized).toBe("[TELEPON_DIHAPUS]");
    expect(detectPiiLeaks(telp1.sanitized)).toEqual([]);

    const telp2 = scrubPiiText("Kontak (+62)81234567890 dan (62) 812-3456-7890");
    expect(telp2.sanitized).toBe("Kontak [TELEPON_DIHAPUS] dan [TELEPON_DIHAPUS]");
    expect(detectPiiLeaks(telp2.sanitized)).toEqual([]);
  });

  it("menutup celah red-team 3: sapaan Pak/Bapak/Bpk/Bp/Ibu/Sdr/Sdri & P.T./C.V./U.D. bertitik opsional", () => {
    const p1 = scrubPiiText("Pekerjaan pagar Pak Hendra");
    expect(p1.sanitized).toBe("Pekerjaan pagar [NAMA_DIHAPUS]");
    expect(p1.sanitized).not.toContain("Hendra");

    const p2 = scrubPiiText("Pekerjaan pagar Bapak Hendra Santoso");
    expect(p2.sanitized).toBe("Pekerjaan pagar [NAMA_DIHAPUS]");
    expect(p2.sanitized).not.toContain("Hendra");

    const p3 = scrubPiiText(
      "Catatan Bpk Hendra, Bpk. Rudi, Bp Hendra, Bp. Andi, Ibu. Sari, Sdr. Budi, Sdri Dewi",
    );
    expect(p3.sanitized).not.toMatch(/Hendra|Rudi|Andi|Sari|Budi|Dewi/);

    const pt = scrubPiiText("Pelaksana P.T. Maju Bersama & C.V. Karya Mandiri & U.D. Sumber Jaya");
    expect(pt.sanitized).toBe(
      "Pelaksana [PERUSAHAAN_DIHAPUS] & [PERUSAHAAN_DIHAPUS] & [PERUSAHAAN_DIHAPUS]",
    );
    expect(detectPiiLeaks(pt.sanitized)).toEqual([]);

    // Pastikan istilah teknis non-PII tetap utuh
    const safeTech = scrubPiiText(
      "Pekerjaan Beton K-250 Pipa PVC AW 4 inch Bak Kontrol Paket A",
    );
    expect(safeTech.sanitized).toBe(
      "Pekerjaan Beton K-250 Pipa PVC AW 4 inch Bak Kontrol Paket A",
    );
    expect(safeTech.redactions).toEqual([]);
  });

  it("menutup celah red-team 4: kode pos 5 digit pada alamat bebas tanpa merusak harga/volume", () => {
    const addr1 = scrubPiiText("Jl. Merapi No. 10, Kec. Depok, Kab. Sleman 55281");
    expect(addr1.sanitized).not.toContain("55281");
    expect(addr1.sanitized).not.toContain("Merapi");
    expect(addr1.sanitized).not.toContain("Depok");
    expect(addr1.sanitized).toContain("[ALAMAT_DIHAPUS]");
    expect(detectPiiLeaks(addr1.sanitized)).toEqual([]);

    const addr2 = scrubPiiText("Jl. Merapi No. 10, Condongcatur, Sleman 55281");
    expect(addr2.sanitized).not.toContain("55281");
    expect(detectPiiLeaks(addr2.sanitized)).toEqual([]);

    const prices = scrubPiiText(
      "Pekerjaan lantai keramik Rp 55.000 / m² dan Rp 55000, volume 55000 / m²",
    );
    expect(prices.sanitized).toContain("Rp 55.000 / m²");
    expect(prices.sanitized).toContain("Rp 55000");
    expect(prices.sanitized).toContain("55000 / m²");
    expect(prices.redactions).toEqual([]);
  });

  it("menutup celah red-team 5: ekstraksi token/bi-gram non-generik & aturan independen detectPiiLeaks", () => {
    const baseFixture = createPiiInjectedFixture();
    const projectParams: UploadProjectParams = {
      ...baseFixture.projectParams,
      projectName: "Renovasi Rumah Pak Hendra",
      location: "Jl. Merapi No. 10, Kec. Depok, Kab. Sleman 55281",
    };
    const parsed: ParsedRabDocument = {
      ...baseFixture.parsed,
      fileName: "RAB_Rumah_Pak_Hendra_2026.xlsx",
      metadata: {},
      rows: [
        {
          rowIndex: 1,
          kind: "item",
          uraian: "Pekerjaan pagar Hendra dan pintu gerbang Pak Hendra",
          satuan: "m2",
          volume: 20,
          hargaSatuan: 55000,
          jumlah: 1100000,
          paketHint: "dinding",
          rawCells: ["1", "Pekerjaan pagar Hendra", "m2", "20", "55000", "1100000"],
        },
      ],
    };
    const mapping: MappingResult = {
      ...baseFixture.mapping,
      rows: [
        {
          ...baseFixture.mapping.rows[0],
          rowIndex: 1,
          sourceRow: parsed.rows[0],
          matchedUraian: "Pekerjaan pagar",
        },
      ],
    };

    const terms = extractForbiddenTerms({
      fileName: "RAB_Rumah_Pak_Hendra_2026.xlsx",
      projectParams,
      parsed,
    });
    expect(terms).toEqual(expect.arrayContaining(["Hendra", "Pak Hendra"]));
    expect(terms.map((t) => t.toLowerCase())).not.toContain("rumah");
    expect(terms.map((t) => t.toLowerCase())).not.toContain("renovasi");
    expect(terms.map((t) => t.toLowerCase())).not.toContain("2026");

    const anonymized = anonymizeRabUpload({
      caseId: "CASE-REDTEAM-005",
      fileName: "RAB_Rumah_Pak_Hendra_2026.xlsx",
      parsed,
      mapping,
      projectParams,
    });

    expect(anonymized.passedZeroPiiGate).toBe(true);
    expect(anonymized.leakCheck).toEqual([]);
    expect(anonymized.candidate.lokasiKabKota).toBe("Kabupaten Sleman");
    expect(JSON.stringify(anonymized.candidate)).not.toContain("Hendra");
    expect(anonymized.candidate.items[0].uraianRedacted).toContain("Pekerjaan pagar");

    // Aturan independen detectPiiLeaks menangkap variasi pola walau ada celah regex utama
    const stealthLeaks = detectPiiLeaks(
      {
        items: [
          {
            uraianRedacted:
              "Pagar Hendra, hubungi 0812/3456/7890 atau budi [at] contoh.co.id, alamat kirim Sleman - 55281, NIK 3201012345678901, Transfer Bank XYZ via admin 1234567890",
          },
        ],
      },
      "candidate",
      { explicitForbiddenTerms: terms },
    );
    expect(stealthLeaks.map((l) => l.category)).toEqual(
      expect.arrayContaining([
        "forbidden_term",
        "telepon",
        "email",
        "alamat_spesifik",
        "nik_npwp",
        "rekening",
      ]),
    );
  });
});
