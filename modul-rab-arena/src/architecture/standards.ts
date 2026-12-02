import type { RoomFunction } from "../data/types";

/**
 * Standar arsitektur dan tata bangunan berbasis data terstruktur (`RINGKASAN-ACUAN.md`).
 *
 * Verifikasi silang langsung ke berkas PDF resmi di `data/standar-arsitektur/pdf/`:
 * 1. `Permenkes-Nomor-2-Tahun-2023.pdf`: hlm. PDF 7 (Pasal 6 ayat 3), 40–41 (SBMKL Tabel 13: suhu, Rh, pencahayaan min 60 Lux), 47 (ventilasi silang 10–20%), 66–68 (kamar tidur >= 9 m², plafon rata-rata 2,80 m / min 2,4 m, tangga optrede <= 20 cm & antrede >= 30 cm, KM >= 2 m² & ventilasi 30%, kepadatan 9 m²/jiwa).
 * 2. `Kepmen-Kimpraswil-403-KPTS-M-2002.pdf`: hlm. PDF 8–11 (9 m²/jiwa, lahan min 60 m² / efektif 72–90 m², plafon 2,80 m, jendela >= 10% lantai, ambang 70–80 cm, ventilasi >= 5%), 17–19 (RIT-1 kamar 3,00×3,00 m, serbaguna 3,00×3,00 m, KM 1,20×1,50 m = 1,80 m², frontage 6,00/7,20 m), 53 (P-1 0,80×2,00 m, P-2 0,60×2,00 m).
 * 3. `Lamp2-PermenPUPR14-2017.pdf`: hlm. PDF 1–2 (pintu utama >= 90 cm, pintu lain >= 80 cm, ruang bebas 170×170 cm luar & 152,5×152,5 cm dalam/geser, jarak perabot >= 75 cm, pintu-tangga >= 80 cm), 10–12 (selasar >= 140 cm, koridor >= 92 cm / 112 cm / 152 cm), 26–28 (tangga optrede 15–18 cm, antrede >= 30 cm, sudut <= 35°, maks 12 anak tangga/bordes).
 * 4. `Lamp3-PermenPUPR14-2017.pdf`: hlm. PDF 11–12, 18, 21 (bilik toilet >= 80×155 cm, disabilitas 152,5×227,5 cm, pintu toilet >= 70 cm, wastafel >= 45×60 cm), 47–49, 54 (panjang ruang parkir 500 cm, disabilitas 370/620 cm, motor 70×200 cm, SUV 5,2×2,1×1,9 m).
 * 5. `Permen-PU-29-PRT-M-2006.pdf`: hlm. PDF 34–35 (hitung KDB ruang beratap terbuka 50% maks 10% KDB, overstek > 1,50 m, mezanin > 50%), 37–39 (rumah rapat 0,5×GSB, rumah renggang 4 m, dinding batas tanpa bukaan, pagar muka <= 1,50 m), 88–89 (bukaan wajib tempat tinggal, rujukan SNI 03-6572-2001 & SNI 03-2396-2001).
 */

export interface StandardValue {
  value: number;
  unit: string;
  source: string;
}

export interface StandardRange {
  min: number;
  max?: number;
  unit: string;
  source: string;
}

export interface ThresholdRuleMeta {
  minArea: number;
  minSide: number;
  source: string;
}

export const PRACTICAL_RULE_SOURCE = "aturan praktis (tidak diatur eksplisit di regulasi)";

/**
 * Konstanta ambang evaluasi arsitektur (dipindahkan dari `evaluate.ts` tanpa mengubah angka).
 * Setiap ambang memisahkan angka regulasi resmi (`RINGKASAN-ACUAN.md`) dan
 * `"aturan praktis (tidak diatur eksplisit di regulasi)"`.
 */
export const EVALUATE_THRESHOLDS = {
  /** Toleransi posisi tepi depan y ≈ 0 (meter) — aturan praktis (tidak diatur eksplisit di regulasi). */
  frontEdgeToleranceM: 0.05,
  /** Panjang kontak minimal ke tepi depan agar carport/teras/entri dianggap menempel depan (meter) — aturan praktis (tidak diatur eksplisit di regulasi). */
  frontMinContactM: 0.9,
  /** Toleransi luas tumpang tindih atau keluar footprint (m²) — aturan praktis (tidak diatur eksplisit di regulasi). */
  geometryOverlapToleranceM2: 0.02,
  /** Lebar tepi bersama minimal untuk inferensi pintu otomatis pada denah legacy tanpa `openings` (meter). Merujuk lebar efektif pintu utama ≥ 0,90 m (Permen PUPR 14/PRT/M/2017 Lamp. II.A.1.a.1). */
  inferredDoorMinSharedEdgeM: 0.9,
  /** Panjang tepi luar minimal untuk ruang huni wajib pencahayaan/penghawaan alami (meter) — aturan praktis (tidak diatur eksplisit di regulasi); kewajiban bukaan alami merujuk Permen PU 29/PRT/M/2006 hlm. PDF 88 & Permenkes 2/2023 Lamp. II.E.2.l.2. */
  minExteriorWallLengthM: 1.2,
  /** Batas jarak/toleransi sejajar tangga L1-L2 (meter) — aturan praktis (tidak diatur eksplisit di regulasi). */
  tanggaAlignmentMaxDistM: 1.5,
  /** Rasio sisi maksimal ruang huni sebelum dikenai penalti proporsi — aturan praktis (tidak diatur eksplisit di regulasi). */
  maxRoomAspectRatio: 2.5,
  /** Rasio sisi maksimal ruang servis/sirkulasi — aturan praktis (tidak diatur eksplisit di regulasi). */
  maxServiceAspectRatio: 3.2,
  /** Luas KM/WC minimum menurut Permenkes 2/2023 Lamp. II.E.2.i.2.b (hlm. 67). */
  kmMinAreaPermenkesM2: 2.0,
  /** Luas KM/WC minimum modul RIT-1 menurut Kepmen Kimpraswil 403/KPTS/M/2002 Bab VI (hlm. PDF 17). */
  kmMinAreaRit1M2: 1.8,

  roomMin: {
    kamar_utama: {
      minArea: 9.0,
      minSide: 2.4,
      source:
        "minArea 9,0 m² resmi: Permenkes 2/2023 Lamp. II.E.2.d.4 & Kepmen Kimpraswil 403/KPTS/M/2002 Bab VI (RIT-1 3,00×3,00 m); minSide 2,4 m: aturan praktis (tidak diatur eksplisit di regulasi)",
    },
    kamar_tidur: {
      minArea: 9.0,
      minSide: 2.4,
      source:
        "minArea 9,0 m² resmi: Permenkes 2/2023 Lamp. II.E.2.d.4 & Kepmen Kimpraswil 403/KPTS/M/2002 Bab VI (RIT-1 3,00×3,00 m); minSide 2,4 m: aturan praktis (tidak diatur eksplisit di regulasi)",
    },
    kamar_mandi: {
      minArea: 1.8,
      minSide: 1.2,
      source:
        "minArea 1,8 m² (1,20×1,50 m) resmi RIT-1: Kepmen Kimpraswil 403/KPTS/M/2002 Bab VI (catatan: Permenkes 2/2023 mensyaratkan min. 2,0 m²); minSide 1,2 m: modul RIT-1 Kepmen 403/2002",
    },
    ruang_tamu: {
      minArea: 8.0,
      minSide: 2.4,
      source:
        "aturan praktis (tidak diatur eksplisit di regulasi) — catatan: ruang serbaguna inti RIT-1 Kepmen 403/2002 adalah 9,0 m² (3,00×3,00 m)",
    },
    ruang_keluarga: {
      minArea: 8.0,
      minSide: 2.4,
      source:
        "aturan praktis (tidak diatur eksplisit di regulasi) — catatan: ruang serbaguna inti RIT-1 Kepmen 403/2002 adalah 9,0 m² (3,00×3,00 m)",
    },
    ruang_makan: {
      minArea: 5.5,
      minSide: 2.0,
      source: "aturan praktis (tidak diatur eksplisit di regulasi)",
    },
    dapur: {
      minArea: 4.5,
      minSide: 1.8,
      source: "aturan praktis (tidak diatur eksplisit di regulasi)",
    },
    carport: {
      minArea: 12.5,
      minSide: 2.5,
      source:
        "panjang parkir 5,00 m resmi: Permen PUPR 14/PRT/M/2017 Lamp. III.15.a.1; lebar 2,50 m (luas 12,5 m²): aturan praktis (tidak diatur eksplisit di regulasi)",
    },
    teras: {
      minArea: 2.5,
      minSide: 1.2,
      source: "aturan praktis (tidak diatur eksplisit di regulasi)",
    },
    tangga: {
      minArea: 2.7,
      minSide: 0.9,
      source:
        "aturan praktis (tidak diatur eksplisit di regulasi) — Permenkes 2/2023 menetapkan ≥1,50 m untuk sarana umum; tangga privat rumah tinggal tidak diatur eksplisit",
    },
    koridor: {
      minArea: 1.5,
      minSide: 0.92,
      source:
        "minSide 0,92 m resmi (1 pengguna kursi roda): Permen PUPR 14/PRT/M/2017 Lamp. II.A.3.a.1; minArea 1,5 m²: aturan praktis (tidak diatur eksplisit di regulasi)",
    },
    cuci: {
      minArea: 2.0,
      minSide: 1.2,
      source: "aturan praktis (tidak diatur eksplisit di regulasi)",
    },
    gudang: {
      minArea: 2.0,
      minSide: 1.2,
      source: "aturan praktis (tidak diatur eksplisit di regulasi)",
    },
    kerja: {
      minArea: 5.0,
      minSide: 2.0,
      source: "aturan praktis (tidak diatur eksplisit di regulasi)",
    },
  } satisfies Record<RoomFunction, ThresholdRuleMeta>,

  habitableExteriorFunctions: [
    "kamar_utama",
    "kamar_tidur",
    "ruang_keluarga",
    "ruang_tamu",
    "dapur",
  ] as readonly RoomFunction[],
} as const;

export const ARCHITECTURAL_STANDARDS = {
  occupancy: {
    areaPerPersonIndonesia: {
      value: 9.0,
      unit: "m²/jiwa",
      source: "Kepmen Kimpraswil 403/KPTS/M/2002 Bab IV.1 & Tabel 2 (hlm. PDF 8–9); Permenkes 2/2023 Lamp. II.E.2.j.1 (hlm. 68)",
    } satisfies StandardValue,
    areaPerPersonThreshold: {
      value: 7.2,
      unit: "m²/jiwa",
      source: "Kepmen Kimpraswil 403/KPTS/M/2002 Tabel 2 (hlm. PDF 9)",
    } satisfies StandardValue,
    areaPerPersonInternational: {
      value: 12.0,
      unit: "m²/jiwa",
      source: "Kepmen Kimpraswil 403/KPTS/M/2002 Tabel 2 (hlm. PDF 9)",
    } satisfies StandardValue,
    minHouse3People: {
      min: 21.6,
      max: 27.0,
      unit: "m²",
      source: "Kepmen Kimpraswil 403/KPTS/M/2002 Tabel 2 (hlm. PDF 9); Permenkes 2/2023 Lamp. II.E.2.j.2 (hlm. 68: 21,6–28,8 m²)",
    } satisfies StandardRange,
    minHouse4People: {
      min: 28.8,
      max: 36.0,
      unit: "m²",
      source: "Kepmen Kimpraswil 403/KPTS/M/2002 Tabel 2 (hlm. PDF 9); Permenkes 2/2023 Lamp. II.E.2.j.2 (hlm. 68: 28,8–36 m²)",
    } satisfies StandardRange,
  },

  land: {
    rsSehatMinArea: {
      value: 60.0,
      unit: "m²",
      source: "Kepmen Kimpraswil 403/KPTS/M/2002 Tabel 2 (hlm. PDF 9)",
    } satisfies StandardValue,
    rsSehatEffectiveArea: {
      min: 72.0,
      max: 90.0,
      unit: "m²",
      source: "Kepmen Kimpraswil 403/KPTS/M/2002 Tabel 2 (hlm. PDF 9)",
    } satisfies StandardRange,
    rsSehatIdealArea: {
      value: 200.0,
      unit: "m²",
      source: "Kepmen Kimpraswil 403/KPTS/M/2002 Tabel 2 (hlm. PDF 9)",
    } satisfies StandardValue,
    minFrontageRowHouse: {
      value: 6.0,
      unit: "m",
      source: "Kepmen Kimpraswil 403/KPTS/M/2002 Gambar 1 (hlm. PDF 18)",
    } satisfies StandardValue,
    minFrontageDetached: {
      value: 7.2,
      unit: "m",
      source: "Kepmen Kimpraswil 403/KPTS/M/2002 Gambar 2 (hlm. PDF 19)",
    } satisfies StandardValue,
  },

  ceiling: {
    averageHeight: {
      value: 2.8,
      unit: "m",
      source: "Kepmen Kimpraswil 403/KPTS/M/2002 Bab IV.1 (hlm. PDF 8); Permenkes 2/2023 Lamp. II.E.2.j.1 (hlm. 68)",
    } satisfies StandardValue,
    bedroomMinHeight: {
      value: 2.4,
      unit: "m",
      source: "Permenkes 2/2023 Lamp. II.E.2.d.5 (hlm. 66, tertulis '2,4 m²' salah cetak satuan tinggi)",
    } satisfies StandardValue,
  },

  rooms: {
    bedroomMinArea: {
      min: 9.0,
      unit: "m²",
      source: "Permenkes 2/2023 Lamp. II.E.2.d.4 (hlm. 66); Kepmen Kimpraswil 403/KPTS/M/2002 Bab VI (modul RIT-1 3,00×3,00 m, hlm. PDF 17)",
    } satisfies StandardRange,
    bedroomRit1ModuleSide: {
      value: 3.0,
      unit: "m",
      source: "Kepmen Kimpraswil 403/KPTS/M/2002 Bab VI (hlm. PDF 17)",
    } satisfies StandardValue,
    bedroomMinSidePractical: {
      min: 2.4,
      unit: "m",
      source: PRACTICAL_RULE_SOURCE,
    } satisfies StandardRange,
    multipurposeRit1Area: {
      value: 9.0,
      unit: "m²",
      source: "Kepmen Kimpraswil 403/KPTS/M/2002 Bab V.2 & VI (modul 3,00×3,00 m, hlm. PDF 16–17)",
    } satisfies StandardValue,
    bathroomMinAreaRit1: {
      min: 1.8,
      unit: "m²",
      source: "Kepmen Kimpraswil 403/KPTS/M/2002 Bab VI (modul 1,20×1,50 m, hlm. PDF 17)",
    } satisfies StandardRange,
    bathroomMinAreaPermenkes: {
      min: 2.0,
      unit: "m²",
      source: "Permenkes 2/2023 Lamp. II.E.2.i.2.b (hlm. 67)",
    } satisfies StandardRange,
    bathroomRit1MinSide: {
      value: 1.2,
      unit: "m",
      source: "Kepmen Kimpraswil 403/KPTS/M/2002 Bab VI (1,20×1,50 m, hlm. PDF 17)",
    } satisfies StandardValue,
    toiletStallGeneralMinWidth: {
      value: 0.8,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. III.5.a.7 (hlm. III.11: 80×155 cm)",
    } satisfies StandardValue,
    toiletStallGeneralMinDepth: {
      value: 1.55,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. III.5.a.7 (hlm. III.11: 80×155 cm)",
    } satisfies StandardValue,
    toiletStallAccessibleMinWidth: {
      value: 1.525,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. III.5.a.9 & Gambar 3.17 (hlm. III.12, III.17)",
    } satisfies StandardValue,
    toiletStallAccessibleMinDepth: {
      value: 2.275,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. III.5.a.9 & Gambar 3.17 (hlm. III.12, III.17)",
    } satisfies StandardValue,
    wastafelMinWidth: {
      value: 0.45,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. III.6.a.2 (hlm. III.21: 45×60 cm)",
    } satisfies StandardValue,
    wastafelMinDepth: {
      value: 0.6,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. III.6.a.2 (hlm. III.21: 45×60 cm)",
    } satisfies StandardValue,
    ruangTamuMinArea: {
      min: 8.0,
      unit: "m²",
      source: `${PRACTICAL_RULE_SOURCE} (ruang serbaguna inti RIT-1 Kepmen 403/2002: 9,0 m²)`,
    } satisfies StandardRange,
    ruangKeluargaMinArea: {
      min: 8.0,
      unit: "m²",
      source: `${PRACTICAL_RULE_SOURCE} (ruang serbaguna inti RIT-1 Kepmen 403/2002: 9,0 m²)`,
    } satisfies StandardRange,
    ruangMakanMinArea: {
      min: 5.5,
      unit: "m²",
      source: PRACTICAL_RULE_SOURCE,
    } satisfies StandardRange,
    dapurMinArea: {
      min: 4.5,
      unit: "m²",
      source: PRACTICAL_RULE_SOURCE,
    } satisfies StandardRange,
    terasMinArea: {
      min: 2.5,
      unit: "m²",
      source: PRACTICAL_RULE_SOURCE,
    } satisfies StandardRange,
    cuciMinArea: {
      min: 2.0,
      unit: "m²",
      source: PRACTICAL_RULE_SOURCE,
    } satisfies StandardRange,
    gudangMinArea: {
      min: 2.0,
      unit: "m²",
      source: PRACTICAL_RULE_SOURCE,
    } satisfies StandardRange,
    kerjaMinArea: {
      min: 5.0,
      unit: "m²",
      source: PRACTICAL_RULE_SOURCE,
    } satisfies StandardRange,
  },

  parking: {
    carParkingLength: {
      value: 5.0,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. III.15.a.1 (hlm. III.47: 500 cm)",
    } satisfies StandardValue,
    carportWidthPractical: {
      min: 2.5,
      max: 3.0,
      unit: "m",
      source: PRACTICAL_RULE_SOURCE,
    } satisfies StandardRange,
    carportMinAreaPractical: {
      min: 12.5,
      unit: "m²",
      source: `panjang 5,00 m: Permen PUPR 14/PRT/M/2017 Lamp. III.15.a.1; lebar 2,50 m: ${PRACTICAL_RULE_SOURCE}`,
    } satisfies StandardRange,
    accessibleParkingSingleWidth: {
      value: 3.7,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. III.15.a.2 & Gambar 3.79 (hlm. III.47, III.49: 230+140 cm)",
    } satisfies StandardValue,
    accessibleParkingDoubleWidth: {
      value: 6.2,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Gambar 3.80 (hlm. III.49)",
    } satisfies StandardValue,
    motorcycleMinWidth: {
      value: 0.7,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Gambar 3.81 (hlm. III.49: 70×200 cm)",
    } satisfies StandardValue,
    motorcycleMinLength: {
      value: 2.0,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Gambar 3.81 (hlm. III.49: 70×200 cm)",
    } satisfies StandardValue,
    maxSuvLength: {
      value: 5.2,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. III.16.a.2 (hlm. III.54: 5,2×2,1×1,9 m)",
    } satisfies StandardValue,
    maxSuvWidth: {
      value: 2.1,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. III.16.a.2 (hlm. III.54)",
    } satisfies StandardValue,
  },

  doors: {
    mainDoorMinWidth: {
      min: 0.9,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. II.A.1.a.1 (hlm. II.1)",
    } satisfies StandardRange,
    mainDoorRsSehatLeafWidth: {
      value: 0.8,
      unit: "m",
      source: "Kepmen Kimpraswil 403/KPTS/M/2002 Subbab 5.4 Detail P-1 (hlm. PDF 53: daun 80×200 cm, kusen 92 cm)",
    } satisfies StandardValue,
    otherRoomDoorMinWidth: {
      min: 0.8,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. II.A.1.a.1 (hlm. II.1); Kepmen Kimpraswil 403/KPTS/M/2002 Detail P-1 (hlm. PDF 53)",
    } satisfies StandardRange,
    bathroomDoorMinWidth: {
      min: 0.7,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. III.5.a.10 (hlm. III.12)",
    } satisfies StandardRange,
    bathroomDoorAccessibleMinWidth: {
      min: 0.9,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. III.5.a.10 (hlm. III.12)",
    } satisfies StandardRange,
    bathroomDoorRsSehatLeafWidth: {
      value: 0.6,
      unit: "m",
      source: "Kepmen Kimpraswil 403/KPTS/M/2002 Subbab 5.4 Detail P-2 (hlm. PDF 53: daun 60×200 cm, kusen 72 cm)",
    } satisfies StandardValue,
    doorFreeSpaceInwardOrSliding: {
      value: 1.525,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. II.A.1.a.7–8 (hlm. II.2: min. 152,5×152,5 cm)",
    } satisfies StandardValue,
    doorFreeSpaceOutward: {
      value: 1.7,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. II.A.1.a.6 (hlm. II.2: min. 170×170 cm)",
    } satisfies StandardValue,
    furnitureDoorClearance: {
      min: 0.75,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. II.A.1.a.9–10 & Gambar 2.13–2.14 (hlm. II.2, II.9)",
    } satisfies StandardRange,
    doorToStairMinDistance: {
      min: 0.8,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. II.A.1.a.12 & Gambar 2.15 (hlm. II.2, II.9)",
    } satisfies StandardRange,
  },

  corridors: {
    corridorMinWidth: {
      min: 0.92,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. II.A.3.a.1 (hlm. II.11)",
    } satisfies StandardRange,
    corridorRecommendedRange: {
      min: 1.12,
      max: 1.52,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. II.A.3.a.2–3 (hlm. II.11: 112 cm dg railing; 152 cm disarankan/1 disabilitas + pejalan kaki)",
    } satisfies StandardRange,
    corridorTwoWheelchairsWidth: {
      min: 1.84,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. II.A.3.a.4 (hlm. II.11: 184 cm; 204 cm dg railing)",
    } satisfies StandardRange,
    corridorDeadEndMaxLength: {
      min: 0,
      max: 6.0,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. II.A.3.a.12 (hlm. II.12)",
    } satisfies StandardRange,
    selasarMinWidth: {
      min: 1.4,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. II.A.2.a.1 (hlm. II.10)",
    } satisfies StandardRange,
    circulationAllowanceRatio: {
      min: 0.06,
      max: 0.12,
      unit: "rasio luas lantai",
      source: PRACTICAL_RULE_SOURCE,
    } satisfies StandardRange,
    defaultCirculationAllowanceRatio: {
      value: 0.08,
      unit: "rasio luas lantai",
      source: PRACTICAL_RULE_SOURCE,
    } satisfies StandardValue,
  },

  stairs: {
    riserOptredeRange: {
      min: 0.15,
      max: 0.18,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. II.B.1.a.4 (hlm. II.26)",
    } satisfies StandardRange,
    riserMaxPermenkes: {
      value: 0.2,
      unit: "m",
      source: "Permenkes 2/2023 Lamp. II.E.2.e.1 (hlm. 66)",
    } satisfies StandardValue,
    treadAntredeMin: {
      min: 0.3,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. II.B.1.a.5 (hlm. II.26); Permenkes 2/2023 Lamp. II.E.2.e.1 (hlm. 66)",
    } satisfies StandardRange,
    maxAngleDegrees: {
      min: 0,
      max: 35,
      unit: "derajat",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. II.B.1.a.8 (hlm. II.27)",
    } satisfies StandardRange,
    maxStepsBeforeLanding: {
      value: 12,
      unit: "anak tangga",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. II.B.1.a.18 (hlm. II.27)",
    } satisfies StandardValue,
    handrailHeightPupr: {
      min: 0.65,
      max: 0.8,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. II.B.1.a.9 (hlm. II.27)",
    } satisfies StandardRange,
    handrailHeightPermenkes: {
      value: 0.9,
      unit: "m",
      source: "Permenkes 2/2023 Lamp. II.E.2.e.3 (hlm. 66)",
    } satisfies StandardValue,
    handrailMinDiameter: {
      min: 0.05,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. II.B.1.a.11 (hlm. II.27)",
    } satisfies StandardRange,
    handrailWallMaxGap: {
      min: 0,
      max: 0.08,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. II.B.1.a.12 (hlm. II.27)",
    } satisfies StandardRange,
    handrailExtensionMin: {
      min: 0.3,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. II.B.1.a.14 (hlm. II.27)",
    } satisfies StandardRange,
    publicStairMinWidth: {
      min: 1.5,
      unit: "m",
      source: "Permenkes 2/2023 Lamp. II.E.2.e.1 (hlm. 66: sarana umum)",
    } satisfies StandardRange,
    privateStairWidthPractical: {
      min: 0.9,
      max: 1.0,
      unit: "m",
      source: `${PRACTICAL_RULE_SOURCE} (Permenkes 2/2023 menetapkan ≥ 1,50 m untuk sarana umum)`,
    } satisfies StandardRange,
    spiralStairServiceDiameter: {
      min: 1.3,
      max: 1.8,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. II.B.1.a.25.a (hlm. II.28)",
    } satisfies StandardRange,
    spiralStairMainDiameter: {
      min: 1.8,
      max: 2.25,
      unit: "m",
      source: "Permen PUPR 14/PRT/M/2017 Lamp. II.B.1.a.25.a (hlm. II.28)",
    } satisfies StandardRange,
    stairMinFootprintAreaPractical: {
      min: 2.7,
      unit: "m²",
      source: PRACTICAL_RULE_SOURCE,
    } satisfies StandardRange,
  },

  daylightAndVentilation: {
    windowMinFloorRatio: {
      min: 0.1,
      unit: "rasio luas lantai",
      source: "Kepmen Kimpraswil 403/KPTS/M/2002 Bab IV.2.a (hlm. PDF 10: min 1/10)",
    } satisfies StandardRange,
    windowSillHeight: {
      min: 0.7,
      max: 0.8,
      unit: "m",
      source: "Kepmen Kimpraswil 403/KPTS/M/2002 Bab IV.2.a (hlm. PDF 10)",
    } satisfies StandardRange,
    directSunlightHoursMin: {
      min: 1,
      unit: "jam/hari",
      source: "Kepmen Kimpraswil 403/KPTS/M/2002 Tabel 3 (hlm. PDF 10: efektif 08.00–16.00)",
    } satisfies StandardRange,
    ventilationMinRatioKepmen: {
      min: 0.05,
      unit: "rasio luas lantai",
      source: "Kepmen Kimpraswil 403/KPTS/M/2002 Bab IV.2.b (hlm. PDF 11)",
    } satisfies StandardRange,
    ventilationCrossRatioPermenkes: {
      min: 0.1,
      max: 0.2,
      unit: "rasio luas lantai",
      source: "Permenkes 2/2023 Lamp. II.B.1.b.1 (hlm. 47)",
    } satisfies StandardRange,
    toiletVentilationMinRatio: {
      min: 0.3,
      unit: "rasio luas lantai",
      source: "Permenkes 2/2023 Lamp. II.E.2.i.2.f (hlm. 67)",
    } satisfies StandardRange,
    minIlluminationGeneralLux: {
      min: 60,
      unit: "Lux",
      source: "Permenkes 2/2023 Lamp. II.B.1.a Tabel 13 (hlm. 41)",
    } satisfies StandardRange,
    minIlluminationToiletLux: {
      min: 100,
      unit: "Lux",
      source: "Permenkes 2/2023 Lamp. II.B.1.a Tabel 13 (hlm. 41); Permen PUPR 14/2017 Lamp. III.5.a.19 (hlm. III.12)",
    } satisfies StandardRange,
    indoorTemperatureC: {
      min: 18,
      max: 30,
      unit: "°C",
      source: "Permenkes 2/2023 Lamp. II.B.1.a Tabel 13 (hlm. 40)",
    } satisfies StandardRange,
    indoorHumidityPct: {
      min: 40,
      max: 60,
      unit: "% Rh",
      source: "Permenkes 2/2023 Lamp. II.B.1.a Tabel 13 (hlm. 40)",
    } satisfies StandardRange,
  },

  siteAndIntensity: {
    kdbOpenRoofedCountRatio: {
      value: 0.5,
      unit: "rasio luas",
      source: "Permen PU 29/PRT/M/2006 Bab III.2.c (hlm. PDF 34: ruang beratap terbuka/dinding <= 1,20 m dihitung 50%)",
    } satisfies StandardValue,
    kdbOpenRoofedMaxShareOfKdb: {
      value: 0.1,
      unit: "rasio KDB",
      source: "Permen PU 29/PRT/M/2006 Bab III.2.c (hlm. PDF 34: maks 10% luas denah KDB)",
    } satisfies StandardValue,
    overstekExemptMaxM: {
      value: 1.5,
      unit: "m",
      source: "Permen PU 29/PRT/M/2006 Bab III.2.c (hlm. PDF 35: kelebihan > 1,50 m dihitung luas lantai)",
    } satisfies StandardValue,
    mezzanineFullFloorRatio: {
      value: 0.5,
      unit: "rasio lantai dasar",
      source: "Permen PU 29/PRT/M/2006 Bab III.2.c (hlm. PDF 35: > 50% dihitung lantai penuh)",
    } satisfies StandardValue,
    rowHouseRearSetbackToGsbRatio: {
      value: 0.5,
      unit: "rasio GSB muka",
      source: "Permen PU 29/PRT/M/2006 hlm. PDF 37 (rumah tinggal rapat: belakang >= 0,5 × GSB muka)",
    } satisfies StandardValue,
    detachedSideRearSetbackMinM: {
      min: 4.0,
      unit: "m",
      source: "Permen PU 29/PRT/M/2006 hlm. PDF 38 (bangunan renggang min. 4 m + 0,50 m/lantai kecuali rumah tinggal)",
    } satisfies StandardRange,
    frontFenceMaxHeightM: {
      min: 0,
      max: 1.5,
      unit: "m",
      source: "Permen PU 29/PRT/M/2006 hlm. PDF 39 (bagian massif <= 1,0 m)",
    } satisfies StandardRange,
    defaultGsbFrontM: {
      value: 3.0,
      unit: "m",
      source: `${PRACTICAL_RULE_SOURCE} — besaran resmi ditetapkan Pemda dalam RDTR/RTBL/KRK (PP 16/2021 Pasal 19–23)`,
    } satisfies StandardValue,
    defaultKdbMaxRatio: {
      value: 0.6,
      unit: "rasio tapak",
      source: `${PRACTICAL_RULE_SOURCE} — besaran resmi ditetapkan Pemda dalam RDTR/RTBL/KRK (PP 16/2021 Pasal 19–23)`,
    } satisfies StandardValue,
    defaultKdhMinRatio: {
      value: 0.2,
      unit: "rasio tapak",
      source: `${PRACTICAL_RULE_SOURCE} — besaran resmi ditetapkan Pemda dalam RDTR/RTBL/KRK (PP 16/2021 Pasal 19–23)`,
    } satisfies StandardValue,
  },
} as const;

/**
 * Hitung kebutuhan tapak minimum tangga 1 lantai yang konsisten dengan parameter
 * optrede, antrede, batas anak tangga/bordes, serta lebar tangga privat di `standards.ts`.
 * Untuk rumah padat tetap dibatasi oleh minimum kompromi `roomMin.tangga.minArea` (2,7 m²).
 */
export function computeStairFootprintMinM2(floorToFloorM = ARCHITECTURAL_STANDARDS.ceiling.averageHeight.value + 0.2): number {
  const maxOptrede = ARCHITECTURAL_STANDARDS.stairs.riserOptredeRange.max ?? 0.18;
  const minAntrede = ARCHITECTURAL_STANDARDS.stairs.treadAntredeMin.min;
  const maxSteps = ARCHITECTURAL_STANDARDS.stairs.maxStepsBeforeLanding.value;
  const stairWidth = ARCHITECTURAL_STANDARDS.stairs.privateStairWidthPractical.min;

  const risers = Math.ceil(floorToFloorM / maxOptrede);
  const landings = risers > maxSteps ? 1 : 0;
  // Pada denah U-turn 2 trap ringkas, luas efektif per tingkat = separuh panjang horizontal total × (2 × lebar) + bordes,
  // atau tetap dibatasi bawah oleh `roomMin.tangga.minArea` (2,7 m²) untuk tangga padat 0,9 × 3,0 m.
  const runLength = Math.max(1, risers - 1) * minAntrede + landings * stairWidth;
  const rawArea = runLength * stairWidth;
  // Tangga 2 lantai menempati ~50% area per lantai jika ruang bawah tangga dimanfaatkan, minimal 2.7 m².
  const compactArea = Math.max(EVALUATE_THRESHOLDS.roomMin.tangga.minArea, Math.round((rawArea * 0.55) * 100) / 100);
  return Math.min(compactArea, 4.0);
}
