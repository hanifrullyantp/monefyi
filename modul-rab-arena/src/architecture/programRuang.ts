import type {
  CompromiseOption,
  LayoutBrief,
  OutdoorFeature,
  RoomFunction,
} from "../data/types";
import { buildSiteEnvelope, normalizeRoadBearing, type SiteEnvelope } from "./site";
import { ARCHITECTURAL_STANDARDS, PRACTICAL_RULE_SOURCE } from "./standards";

export type ZoneKind = "publik" | "semi_privat" | "privat" | "servis" | "sirkulasi";
export type AdjacencyLevel = "wajib" | "diinginkan" | "dilarang";

export interface ProgramRoomSpec {
  id: string;
  fungsi: RoomFunction;
  name: string;
  level: number;
  zone: ZoneKind;
  wet: boolean;
  needsExterior: boolean;
  /** Batas keras kelayakan program (mis. KT anak ≥ 7,2 m², KTU ≥ 9,0 m², KM ≥ 3,0 m², dapur ≥ 4,5 m²). */
  hardMinAreaM2: number;
  /** Batas minimal yang ditargetkan solver agar juga lolos evaluator 9,0 m² bila ruang memadai. */
  solverMinAreaM2: number;
  targetAreaM2: number;
  maxAreaM2: number;
  minSideM: number;
  source: string;
}

export interface AdjacencyRuleV2 {
  from: RoomFunction;
  to: RoomFunction;
  level: AdjacencyLevel;
  reason: string;
}

export interface ProgramRuang {
  brief: LayoutBrief;
  floors: number;
  carportCars: 0 | 1 | 2;
  hasPool: boolean;
  isHook: boolean;
  roadSides: number[];
  desiredShape: "persegi" | "L" | "T" | "courtyard" | "U" | "bebas";
  setbacks: { front: number; left: number; right: number; back: number };
  site: SiteEnvelope;
  maxWidthM: number;
  maxEnclosedDepthM: number;
  maxTotalDepthM: number;
  areaBudget: {
    requestedAreaM2: number;
    minAllowedM2: number;
    maxAllowedM2: number;
    tolerancePct: number;
    hardMinTotalM2: number;
    enclosedHardMinM2: number;
  };
  rooms: ProgramRoomSpec[];
  outdoorPrograms: Array<{
    kind: OutdoorFeature["kind"];
    label: string;
    minWidthM: number;
    minDepthM: number;
    targetAreaM2: number;
  }>;
  adjacencyRules: AdjacencyRuleV2[];
  feasible: boolean;
  infeasibleReasons: string[];
  compromiseOptions: CompromiseOption[];
  limitations: string[];
  zoningSummary: string[];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function resolveCarportCars(brief: LayoutBrief): 0 | 1 | 2 {
  if (brief.carportCars === 0 || brief.carportCars === 1 || brief.carportCars === 2) {
    return brief.carportCars;
  }
  const perLevel = brief.area / Math.max(1, brief.floors);
  return perLevel >= 40 ? 1 : 0;
}

export const ADJACENCY_RULES_V2: readonly AdjacencyRuleV2[] = [
  {
    from: "carport",
    to: "teras",
    level: "diinginkan",
    reason: "Akses teduh dari area parkir mobil ke pintu masuk utama.",
  },
  {
    from: "teras",
    to: "ruang_tamu",
    level: "wajib",
    reason: "Pintu utama masuk dari teras langsung menuju ruang tamu zona publik.",
  },
  {
    from: "ruang_tamu",
    to: "koridor",
    level: "diinginkan",
    reason: "Pemisahan zona publik ke koridor distribusi menuju zona privat.",
  },
  {
    from: "ruang_makan",
    to: "dapur",
    level: "wajib",
    reason: "Efisiensi penyajian makanan dan utilitas air kotor zona tengah.",
  },
  {
    from: "koridor",
    to: "kamar_mandi",
    level: "wajib",
    reason: "KM umum wajib diakses dari koridor/sirkulasi tanpa melewati kamar tidur.",
  },
  {
    from: "kamar_mandi",
    to: "kamar_tidur",
    level: "diinginkan",
    reason: "Jarak dekat kamar tidur namun tetap lewat koridor atau pintu dalam.",
  },
  {
    from: "kamar_mandi",
    to: "ruang_makan",
    level: "dilarang",
    reason: "Higienitas & privasi: KM tidak boleh membuka atau menempel ke ruang makan.",
  },
  {
    from: "kamar_mandi",
    to: "dapur",
    level: "dilarang",
    reason: "Higienitas: KM tidak boleh membuka atau menempel ke dapur.",
  },
  {
    from: "kamar_utama",
    to: "dapur",
    level: "dilarang",
    reason: "Kamar tidur tidak boleh diakses lewat dapur.",
  },
  {
    from: "kamar_tidur",
    to: "dapur",
    level: "dilarang",
    reason: "Kamar tidur tidak boleh diakses lewat dapur.",
  },
];

/**
 * Menyusun `ProgramRuang` arsitektural yang deterministik dari brief pengguna:
 * daftar ruang terukur berlabel sumber, graf adjacency wajib/diinginkan/dilarang,
 * evaluasi amplop lahan/setback & KDB, serta penolakan jujur + opsi kompromi bila mustahil.
 */
export function buildProgramRuang(brief: LayoutBrief): ProgramRuang {
  const floors = Math.max(1, Math.min(2, Math.round(brief.floors || 1)));
  const bedrooms = Math.max(1, Math.round(brief.bedrooms || 2));
  const bathrooms = Math.max(1, Math.round(brief.bathrooms || 1));
  const carportCars = resolveCarportCars(brief);
  const hasPool = Boolean(brief.hasPool);
  const isHook = Boolean(brief.isHook || (brief.roadSides && brief.roadSides.length >= 2));
  const roadSides = brief.roadSides?.length
    ? brief.roadSides.map((r) => normalizeRoadBearing(r))
    : [normalizeRoadBearing(brief.roadDirection)];
  const desiredShape =
    brief.desiredShape ??
    (brief.typologyHint === "L"
      ? "L"
      : brief.typologyHint === "courtyard"
        ? "courtyard"
        : brief.typologyHint === "U"
          ? "U"
          : brief.typologyHint === "linear"
            ? "persegi"
            : "bebas");

  const defaultFront = ARCHITECTURAL_STANDARDS.siteAndIntensity.defaultGsbFrontM.value;
  const setbacks = brief.setbacks
    ? { ...brief.setbacks }
    : { front: defaultFront, left: 0, right: 0, back: 1.5 };

  const site = buildSiteEnvelope(brief, {
    gsbFrontM: setbacks.front,
    sideSetbackM: Math.max(setbacks.left, setbacks.right),
    rearSetbackM: setbacks.back,
  });

  const lotWidthM = brief.landWidth && brief.landWidth > 0 ? brief.landWidth : site.landWidthM;
  const lotDepthM = brief.landDepth && brief.landDepth > 0 ? brief.landDepth : site.landDepthM;
  const maxWidthM = round2(Math.max(2.0, lotWidthM - setbacks.left - setbacks.right));
  const maxEnclosedDepthM = round2(Math.max(2.0, lotDepthM - setbacks.front - setbacks.back));
  // Carport/teras terbuka dapat memanfaatkan sebagian zona sempadan depan (Permen PU 29/2006)
  const frontAllowance = carportCars > 0 ? Math.min(setbacks.front, 2.5) : Math.min(setbacks.front, 1.0);
  const maxTotalDepthM = round2(Math.max(2.0, lotDepthM - setbacks.back - (setbacks.front - frontAllowance)));

  const perLevelTarget = brief.area / floors;
  const compactMode = floors === 1 && brief.area < 50;
  const rooms: ProgramRoomSpec[] = [];
  let seq = 0;

  const pushSpec = (spec: Omit<ProgramRoomSpec, "id">) => {
    seq++;
    rooms.push({ id: `prog-${seq}-${spec.fungsi}-l${spec.level}`, ...spec });
  };

  // --- Lantai 1: Zona Publik & Tengah ---
  if (carportCars > 0) {
    const carMinArea = carportCars === 2 ? 25.0 : 12.5;
    const carMinSide = carportCars === 2 ? 5.0 : 2.5;
    pushSpec({
      fungsi: "carport",
      name: carportCars === 2 ? "Carport 2 Mobil" : "Carport",
      level: 0,
      zone: "publik",
      wet: false,
      needsExterior: true,
      hardMinAreaM2: carMinArea,
      solverMinAreaM2: carMinArea,
      targetAreaM2: carportCars === 2 ? 26.0 : 12.75,
      maxAreaM2: carportCars === 2 ? 36.0 : 18.0,
      minSideM: carMinSide,
      source: PRACTICAL_RULE_SOURCE,
    });
  }

  pushSpec({
    fungsi: "teras",
    name: "Teras",
    level: 0,
    zone: "publik",
    wet: false,
    needsExterior: true,
    hardMinAreaM2: 2.5,
    solverMinAreaM2: 2.5,
    targetAreaM2: brief.area >= 90 ? 4.2 : 2.8,
    maxAreaM2: 12.0,
    minSideM: 1.2,
    source: PRACTICAL_RULE_SOURCE,
  });

  pushSpec({
    fungsi: "ruang_tamu",
    name: compactMode ? "R. Tamu & Keluarga" : "Ruang tamu",
    level: 0,
    zone: "publik",
    wet: false,
    needsExterior: true,
    hardMinAreaM2: 8.0,
    solverMinAreaM2: 8.0,
    targetAreaM2: brief.area >= 100 ? 12.0 : 8.5,
    maxAreaM2: 28.0,
    minSideM: 2.4,
    source: PRACTICAL_RULE_SOURCE,
  });

  if (!compactMode) {
    pushSpec({
      fungsi: "ruang_makan",
      name: "Ruang makan",
      level: 0,
      zone: "semi_privat",
      wet: false,
      needsExterior: false,
      hardMinAreaM2: 5.5,
      solverMinAreaM2: 5.5,
      targetAreaM2: brief.area >= 100 ? 9.0 : 6.2,
      maxAreaM2: 22.0,
      minSideM: 2.0,
      source: PRACTICAL_RULE_SOURCE,
    });
  }

  if (floors === 1 && brief.area >= 85) {
    pushSpec({
      fungsi: "ruang_keluarga",
      name: "Ruang keluarga",
      level: 0,
      zone: "semi_privat",
      wet: false,
      needsExterior: true,
      hardMinAreaM2: 8.0,
      solverMinAreaM2: 8.0,
      targetAreaM2: 11.5,
      maxAreaM2: 26.0,
      minSideM: 2.4,
      source: PRACTICAL_RULE_SOURCE,
    });
  }

  pushSpec({
    fungsi: "dapur",
    name: "Dapur",
    level: 0,
    zone: "servis",
    wet: true,
    needsExterior: true,
    hardMinAreaM2: 4.5,
    solverMinAreaM2: 4.5,
    targetAreaM2: brief.area >= 100 ? 7.5 : 4.8,
    maxAreaM2: 16.0,
    minSideM: 1.8,
    source: PRACTICAL_RULE_SOURCE,
  });

  // Distribusi kamar tidur & KM antara L1 dan L2
  const groundBedrooms = floors === 1 ? bedrooms : bedrooms >= 4 ? 1 : 0;
  const groundBaths = floors === 1 ? bathrooms : 1;
  const upperBedrooms = Math.max(0, bedrooms - groundBedrooms);
  const upperBaths = Math.max(0, bathrooms - groundBaths);

  if (floors === 1) {
    pushSpec({
      fungsi: "kamar_utama",
      name: "Kamar utama",
      level: 0,
      zone: "privat",
      wet: false,
      needsExterior: true,
      hardMinAreaM2: 9.0,
      solverMinAreaM2: 9.0,
      targetAreaM2: brief.area >= 95 ? 12.5 : 9.4,
      maxAreaM2: 26.0,
      minSideM: 2.7,
      source: "Permenkes 2/2023 Lamp. II.E.2.d.4 & Kepmen Kimpraswil 403/KPTS/M/2002 Bab VI (≥ 9,0 m²)",
    });
    for (let i = 0; i < Math.max(0, groundBedrooms - 1); i++) {
      pushSpec({
        fungsi: "kamar_tidur",
        name: groundBedrooms - 1 > 1 ? `Kamar tidur ${i + 1}` : "Kamar tidur",
        level: 0,
        zone: "privat",
        wet: false,
        needsExterior: true,
        hardMinAreaM2: 7.2,
        solverMinAreaM2: 9.0,
        targetAreaM2: brief.area >= 95 ? 10.5 : 9.0,
        maxAreaM2: 20.0,
        minSideM: 2.4,
        source: "ATURAN arsitek ≥ 7,2 m² (target solver ≥ 9,0 m² sesuai Permenkes 2/2023)",
      });
    }
  } else {
    if (groundBedrooms >= 1) {
      pushSpec({
        fungsi: "kamar_tidur",
        name: "Kamar tidur 1",
        level: 0,
        zone: "privat",
        wet: false,
        needsExterior: true,
        hardMinAreaM2: 7.2,
        solverMinAreaM2: 9.0,
        targetAreaM2: 10.0,
        maxAreaM2: 18.0,
        minSideM: 2.4,
        source: "ATURAN arsitek ≥ 7,2 m² (target solver ≥ 9,0 m²)",
      });
    }
  }

  for (let i = 0; i < groundBaths; i++) {
    pushSpec({
      fungsi: "kamar_mandi",
      name: groundBaths > 1 ? `Kamar mandi ${i + 1}` : "Kamar mandi",
      level: 0,
      zone: "servis",
      wet: true,
      needsExterior: true,
      hardMinAreaM2: 3.0,
      solverMinAreaM2: 3.0,
      targetAreaM2: brief.area >= 95 ? 3.8 : 3.2,
      maxAreaM2: 8.0,
      minSideM: 1.25,
      source: "Permen PUPR 14/2017 & standar rumah sehat ≥ 3,0 m² (sisi ≥ 1,2 m)",
    });
  }

  if (floors >= 2) {
    pushSpec({
      fungsi: "tangga",
      name: "Tangga",
      level: 0,
      zone: "sirkulasi",
      wet: false,
      needsExterior: false,
      hardMinAreaM2: 3.2,
      solverMinAreaM2: 3.2,
      targetAreaM2: 4.5,
      maxAreaM2: 9.0,
      minSideM: 1.2,
      source: "2×optrede + antrede = 60–65 cm, lebar ≥ 0,9 m (Permenkes 2/2023 & Permen PUPR 14/2017)",
    });
  }

  pushSpec({
    fungsi: "koridor",
    name: "Koridor",
    level: 0,
    zone: "sirkulasi",
    wet: false,
    needsExterior: false,
    hardMinAreaM2: 1.8,
    solverMinAreaM2: 2.0,
    targetAreaM2: Math.min(perLevelTarget * 0.11, compactMode ? 2.6 : 4.5),
    maxAreaM2: perLevelTarget * 0.145,
    minSideM: 0.95,
    source: "Permen PUPR 14/2017 Lamp. II.A.3.a.1 (lebar ≥ 0,92 m; utama 1,0–1,2 m)",
  });

  // --- Lantai 2 (bila 2 lantai) ---
  if (floors >= 2) {
    pushSpec({
      fungsi: "tangga",
      name: "Tangga (atas)",
      level: 1,
      zone: "sirkulasi",
      wet: false,
      needsExterior: false,
      hardMinAreaM2: 3.2,
      solverMinAreaM2: 3.2,
      targetAreaM2: 4.5,
      maxAreaM2: 9.0,
      minSideM: 1.2,
      source: "Sejajar ruang tangga Lantai 1 (void & bordes tangga nyata)",
    });

    pushSpec({
      fungsi: "ruang_keluarga",
      name: "Ruang keluarga (atas)",
      level: 1,
      zone: "semi_privat",
      wet: false,
      needsExterior: true,
      hardMinAreaM2: 8.0,
      solverMinAreaM2: 8.0,
      targetAreaM2: 11.0,
      maxAreaM2: 25.0,
      minSideM: 2.4,
      source: PRACTICAL_RULE_SOURCE,
    });

    pushSpec({
      fungsi: "kamar_utama",
      name: "Kamar utama",
      level: 1,
      zone: "privat",
      wet: false,
      needsExterior: true,
      hardMinAreaM2: 9.0,
      solverMinAreaM2: 9.0,
      targetAreaM2: 13.5,
      maxAreaM2: 28.0,
      minSideM: 2.7,
      source: "Permenkes 2/2023 Lamp. II.E.2.d.4 & Kepmen 403/2002 (≥ 9,0 m²)",
    });

    for (let i = 0; i < Math.max(0, upperBedrooms - 1); i++) {
      pushSpec({
        fungsi: "kamar_tidur",
        name: `Kamar tidur ${groundBedrooms + i + 1}`,
        level: 1,
        zone: "privat",
        wet: false,
        needsExterior: true,
        hardMinAreaM2: 7.2,
        solverMinAreaM2: 9.0,
        targetAreaM2: 10.5,
        maxAreaM2: 20.0,
        minSideM: 2.4,
        source: "ATURAN arsitek ≥ 7,2 m² (target solver ≥ 9,0 m²)",
      });
    }

    for (let i = 0; i < upperBaths; i++) {
      pushSpec({
        fungsi: "kamar_mandi",
        name: upperBaths > 1 ? `Kamar mandi ${groundBaths + i + 1}` : "Kamar mandi (atas)",
        level: 1,
        zone: "servis",
        wet: true,
        needsExterior: true,
        hardMinAreaM2: 3.0,
        solverMinAreaM2: 3.0,
        targetAreaM2: 3.8,
        maxAreaM2: 8.0,
        minSideM: 1.25,
        source: "Ditumpuk dekat zona basah Lantai 1 untuk efisiensi pipa",
      });
    }

    pushSpec({
      fungsi: "koridor",
      name: "Koridor (atas)",
      level: 1,
      zone: "sirkulasi",
      wet: false,
      needsExterior: false,
      hardMinAreaM2: 1.8,
      solverMinAreaM2: 2.0,
      targetAreaM2: Math.min(perLevelTarget * 0.11, 4.5),
      maxAreaM2: perLevelTarget * 0.145,
      minSideM: 0.95,
      source: "Permen PUPR 14/2017 Lamp. II.A.3.a.1",
    });
  }

  // --- Elemen Outdoor (Kolam Renang bila diminta) ---
  const outdoorPrograms: ProgramRuang["outdoorPrograms"] = [];
  if (hasPool) {
    outdoorPrograms.push({
      kind: "kolam_renang",
      label: "Kolam renang",
      minWidthM: 2.2,
      minDepthM: 4.0,
      targetAreaM2: round2(Math.min(18, Math.max(9, lotWidthM * lotDepthM * 0.08))),
    });
  }

  // --- Evaluasi Kelayakan Fisik & Lahan ---
  const infeasibleReasons: string[] = [];
  const limitations: string[] = [];

  const hardMinTotalM2 = round2(rooms.reduce((s, r) => s + r.hardMinAreaM2, 0));
  const carportHardMin = rooms
    .filter((r) => r.fungsi === "carport")
    .reduce((s, r) => s + r.hardMinAreaM2, 0);
  const enclosedHardMinM2 = round2(hardMinTotalM2 - carportHardMin);

  const l1HardMin = round2(
    rooms.filter((r) => r.level === 0).reduce((s, r) => s + r.hardMinAreaM2, 0),
  );
  const l2HardMin = round2(
    rooms.filter((r) => r.level === 1).reduce((s, r) => s + r.hardMinAreaM2, 0),
  );

  const tolerancePct = carportCars === 1 && floors === 1 && brief.area <= 50 ? 20 : 15;
  const minAllowedM2 = round2(brief.area * 0.85);
  const maxAllowedM2 = round2(brief.area * (1 + tolerancePct / 100));

  if (carportCars === 2 && maxWidthM + 0.01 < 5.0) {
    infeasibleReasons.push(
      `Lebar kavling efektif ${maxWidthM.toFixed(1)} m tidak cukup untuk carport 2 mobil berdampingan (memerlukan lebar ≥ 5,0 m × 5,0 m = 25,0 m²).`,
    );
  } else if (carportCars === 1 && maxWidthM + 0.01 < 3.7) {
    infeasibleReasons.push(
      `Lebar kavling efektif ${maxWidthM.toFixed(1)} m terlalu sempit untuk carport 1 mobil (2,5 m) ditambah teras/akses masuk (≥ 1,2 m).`,
    );
  }

  if (hardMinTotalM2 > maxAllowedM2) {
    const deficit = round2(hardMinTotalM2 - brief.area);
    infeasibleReasons.push(
      `Kebutuhan luas minimum seluruh ruang (${hardMinTotalM2.toFixed(1)} m², termasuk ${bedrooms} kamar tidur & ${bathrooms} KM` +
        (carportCars > 0 ? ` + carport ${carportCars} mobil ${carportHardMin.toFixed(0)} m²` : "") +
        `) melebihi target luas ${brief.area.toFixed(0)} m² (batas toleransi +${tolerancePct}% = ${maxAllowedM2.toFixed(1)} m², defisit minimum ${deficit.toFixed(1)} m²).`,
    );
  }

  if (carportCars === 2 && brief.area - 25 < enclosedHardMinM2 * 0.82) {
    const remIndoor = Math.max(0, brief.area - 25);
    infeasibleReasons.push(
      `Carport 2 mobil memakan ≥ 25,0 m² sehingga sisa luas (${remIndoor.toFixed(1)} m²) tidak mencukupi ruang dalam minimal ${enclosedHardMinM2.toFixed(1)} m² (teras, tamu, makan, dapur ≥ 4,5 m², KM ≥ 3,0 m², dan ${bedrooms} kamar tidur).`,
    );
  }

  const maxLotBuildCapacity = round2(maxWidthM * maxTotalDepthM);
  if (l1HardMin > maxLotBuildCapacity + 0.5) {
    infeasibleReasons.push(
      `Kebutuhan minimum Lantai 1 (${l1HardMin.toFixed(1)} m²) melampaui kapasitas area bangun efektif kavling (${maxWidthM.toFixed(1)}×${maxTotalDepthM.toFixed(1)} m = ${maxLotBuildCapacity.toFixed(1)} m² setelah setback).`,
    );
  }

  if (floors >= 2 && l2HardMin > maxLotBuildCapacity * 1.05) {
    infeasibleReasons.push(
      `Kebutuhan Lantai 2 (${l2HardMin.toFixed(1)} m²) melampaui area kavling efektif (${maxLotBuildCapacity.toFixed(1)} m²).`,
    );
  }

  if (desiredShape === "courtyard" && maxWidthM < 7.0) {
    limitations.push(
      `Lebar kavling efektif (${maxWidthM.toFixed(1)} m) kurang ideal untuk courtyard penuh berbentuk U; massa diarahkan ke courtyard/coakan cahaya samping.`,
    );
  }

  if (brief.landPolygon && brief.landPolygon.length > 4) {
    limitations.push(
      "Lahan trapesium/poligon tak beraturan diproyeksikan ke amplop ortogonal terdalam dengan mempertahankan orientasi jalan.",
    );
  }

  const feasible = infeasibleReasons.length === 0;
  const compromiseOptions: CompromiseOption[] = [];

  if (!feasible) {
    // Opsi 1: Naik menjadi 2 lantai bila saat ini 1 lantai & lahan cukup lebar atau area bisa ditingkatkan
    if (floors === 1 && maxWidthM >= 4.0) {
      const target2LArea = Math.max(brief.area * 1.6, Math.ceil((enclosedHardMinM2 + carportHardMin + 14) / 5) * 5);
      const patched2L: LayoutBrief = {
        ...brief,
        floors: 2,
        area: target2LArea,
        carportCars: carportCars === 2 && maxWidthM < 5.0 ? 1 : carportCars,
        strictV2: true,
      };
      compromiseOptions.push({
        id: "comp-2floors",
        label: `Ubah menjadi 2 lantai (${target2LArea} m²${carportCars === 2 && maxWidthM < 5.0 ? ", 1 mobil" : ""})`,
        description:
          "Memindahkan kamar tidur ke Lantai 2 agar ruang tamu, dapur, carport, dan taman di Lantai 1 lega sesuai standar.",
        patchedBrief: patched2L,
      });
    }

    // Opsi 2: Kurangi carport jika memakan porsi besar atau terlalu lebar
    if (carportCars >= 1) {
      const reducedCars: 0 | 1 = carportCars === 2 ? (maxWidthM >= 4.0 ? 1 : 0) : 0;
      const neededWithReduced = round2(enclosedHardMinM2 + (reducedCars === 1 ? 12.5 : 0) + 2.5);
      const targetArea = Math.max(brief.area, Math.ceil(neededWithReduced / 5) * 5);
      const optBed = neededWithReduced > targetArea * 1.12 ? Math.max(2, bedrooms - 1) : bedrooms;
      const optBath = neededWithReduced > targetArea * 1.12 ? 1 : bathrooms;
      compromiseOptions.push({
        id: "comp-reduce-carport",
        label:
          reducedCars === 1
            ? `Gunakan carport 1 mobil${optBed < bedrooms ? ` & ${optBed} KT` : ""} (${targetArea} m²)`
            : `Tanpa carport (${optBed} KT, 1 KM, ${targetArea} m²)`,
        description:
          "Menghemat 12,5–25 m² lahan depan untuk ruang huni agar seluruh kamar memenuhi ukuran minimum sehat.",
        patchedBrief: {
          ...brief,
          area: targetArea,
          bedrooms: optBed,
          bathrooms: optBath,
          carportCars: reducedCars,
          strictV2: true,
        },
      });
    }

    // Opsi 3: Kurangi jumlah kamar tidur & sesuaikan luas ke batas layak pada kavling saat ini
    const reducedBeds = Math.max(2, bedrooms - 1);
    const tightNarrowLot = maxWidthM < 4.5 || maxLotBuildCapacity <= 45;
    const reducedBaths = tightNarrowLot ? 1 : Math.min(bathrooms, reducedBeds);
    const minimalEnclosed = 2.5 + 8.0 + 4.5 + 9.0 + Math.max(0, reducedBeds - 1) * 9.0 + reducedBaths * 3.0 + 2.5;
    const useCars: 0 | 1 | 2 = maxWidthM < 5.0 ? (maxWidthM >= 4.5 && !tightNarrowLot && carportCars > 0 ? 1 : 0) : carportCars;
    const minAreaOpt3 = round2(minimalEnclosed + (useCars === 2 ? 25 : useCars === 1 ? 12.5 : 0));
    const fitFloors = minAreaOpt3 > maxLotBuildCapacity || tightNarrowLot ? 2 : floors;
    const finalArea3 = Math.max(fitFloors === 2 && useCars === 0 ? 60 : brief.area, Math.ceil(minAreaOpt3 / 5) * 5);
    compromiseOptions.push({
      id: "comp-trim-rooms",
      label: `Kompak ${reducedBeds} KT · ${reducedBaths} KM · ${useCars} carport (${finalArea3} m², ${fitFloors}L)`,
      description:
        "Menyesuaikan jumlah kamar & luas bangunan terhadap lebar efektif kavling agar 0 pelanggaran standar arsitektur.",
      patchedBrief: {
        ...brief,
        floors: fitFloors,
        area: finalArea3,
        bedrooms: reducedBeds,
        bathrooms: reducedBaths,
        carportCars: useCars,
        strictV2: true,
      },
    });
  }

  const zoningSummary = [
    `Zona Publik (Depan menghadap jalan ${roadSides.map((r) => `${r}°`).join(" & ")}): ${carportCars > 0 ? `Carport ${carportCars} mobil + ` : ""}Teras + Ruang Tamu agar tamu tidak mengganggu privasi keluarga.`,
    `Zona Tengah & Servis: ${compactMode ? "Ruang tamu terintegrasi ke Dapur" : "Ruang Makan menyatu langsung dengan Dapur"}${floors >= 2 || brief.area >= 85 ? " + Ruang Keluarga" : ""}; seluruh kamar mandi umum diakses lewat koridor terpisah dari dapur/makan.`,
    `Zona Privat (Belakang/Atas): ${bedrooms} kamar tidur ditempatkan di area tenang dengan akses koridor khusus tanpa melintasi dapur/kamar lain.`,
  ];

  return {
    brief,
    floors,
    carportCars,
    hasPool,
    isHook,
    roadSides,
    desiredShape,
    setbacks,
    site,
    maxWidthM,
    maxEnclosedDepthM,
    maxTotalDepthM,
    areaBudget: {
      requestedAreaM2: brief.area,
      minAllowedM2,
      maxAllowedM2,
      tolerancePct,
      hardMinTotalM2,
      enclosedHardMinM2,
    },
    rooms,
    outdoorPrograms,
    adjacencyRules: [...ADJACENCY_RULES_V2],
    feasible,
    infeasibleReasons,
    compromiseOptions,
    limitations,
    zoningSummary,
  };
}

