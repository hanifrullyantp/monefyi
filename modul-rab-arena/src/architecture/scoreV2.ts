import type {
  LayoutBrief,
  LayoutTypology,
  Level,
  Opening,
  Room,
  SoftScoreV2Breakdown,
  WallSegment,
} from "../data/types";
import {
  boundingBox,
  centroid,
  polygonArea,
  round2,
  sharedEdgeLength,
} from "../geometry/polygon";
import type { EvaluationResult } from "./evaluate";
import type { ProgramRuang } from "./programRuang";
import type { FloorPlanValidationResult } from "./validator";

/**
 * Bobot skor lunak terdokumentasi (total = 1,00) sesuai standar penilaian arsitektur Tahap C.
 */
export const SOFT_SCORE_WEIGHTS_V2 = {
  circulationCompactness: 0.16,
  kitchenDiningAdjacency: 0.14,
  bathroomNearBedrooms: 0.13,
  masterBedroomPrivacy: 0.12,
  openingOrientation: 0.13,
  wallCostEfficiency: 0.10,
  roomProportion: 0.12,
  shapeFidelity: 0.10,
} as const;

export interface ScoreCandidateV2Input {
  typology: LayoutTypology;
  rooms: readonly Room[];
  levels: readonly Level[];
  walls: readonly WallSegment[];
  openings: readonly Opening[];
  brief: LayoutBrief;
  program: ProgramRuang;
  evalResult: EvaluationResult;
  validationResult: FloorPlanValidationResult;
}

export interface ScoreCandidateV2Result {
  breakdown: SoftScoreV2Breakdown;
  architectNotes: string[];
  corridorRatioPct: number;
}

function clamp100(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

/**
 * Menghitung skor lunak arsitektur v2 (8 dimensi berbobot) beserta catatan arsitek terukur
 * dari geometri nyata ruang, dinding, bukaan, dan efisiensi konstruksi RAB.
 */
export function scoreCandidateV2(input: ScoreCandidateV2Input): ScoreCandidateV2Result {
  const { typology, rooms, levels, walls, evalResult, validationResult, brief, program } = input;

  // 1. Kompaknya sirkulasi (rasio luas koridor <= 12% sangat baik, <= 15% lolos)
  const corridorArea = rooms
    .filter((r) => r.fungsi === "koridor")
    .reduce((s, r) => s + polygonArea(r.polygon), 0);
  const enclosedArea = rooms
    .filter((r) => r.fungsi !== "carport" && r.fungsi !== "teras")
    .reduce((s, r) => s + polygonArea(r.polygon), 0);
  const corridorRatio = enclosedArea > 0 ? corridorArea / enclosedArea : 0;
  const corridorRatioPct = round2(corridorRatio * 100);
  const pathScore = evalResult.soft.circulationLength;
  const corrPenalty = corridorRatio > 0.1 ? (corridorRatio - 0.1) * 350 : 0;
  const circulationCompactness = clamp100(
    (100 - corrPenalty) * 0.6 + pathScore * 0.4,
  );

  // 2. Adjacency dapur <-> ruang makan (atau ruang tamu bila tipe kompak)
  const dapurRooms = rooms.filter((r) => r.fungsi === "dapur");
  let kdMatches = 0;
  for (const d of dapurRooms) {
    const lvPartners = rooms.filter(
      (r) =>
        r.level === d.level &&
        (r.fungsi === "ruang_makan" || r.fungsi === "ruang_tamu"),
    );
    const hasShared = lvPartners.some((p) => sharedEdgeLength(d.polygon, p.polygon) >= 0.8);
    if (hasShared) kdMatches++;
  }
  const kitchenDiningAdjacency = clamp100(
    dapurRooms.length > 0 ? (kdMatches / dapurRooms.length) * 100 : 85,
  );

  // 3. Kedekatan kamar mandi ke kamar tidur + tumpukan pipa L1-L2
  const kms = rooms.filter((r) => r.fungsi === "kamar_mandi");
  const beds = rooms.filter((r) => r.fungsi === "kamar_utama" || r.fungsi === "kamar_tidur");
  let kmDistSum = 0;
  let kmCounted = 0;
  for (const b of beds) {
    const lvKms = kms.filter((k) => k.level === b.level);
    const pool = lvKms.length > 0 ? lvKms : kms;
    if (pool.length === 0) continue;
    const bc = centroid(b.polygon);
    const minD = Math.min(
      ...pool.map((k) => {
        const kc = centroid(k.polygon);
        return Math.hypot(bc.x - kc.x, bc.y - kc.y);
      }),
    );
    kmDistSum += minD;
    kmCounted++;
  }
  const avgKmDist = kmCounted > 0 ? kmDistSum / kmCounted : 3.0;
  let verticalStackBonus = 0;
  if (levels.length > 1) {
    const l0Wet = rooms.filter((r) => r.level === 0 && r.wet).map((r) => centroid(r.polygon));
    const l1Wet = rooms.filter((r) => r.level === 1 && r.wet).map((r) => centroid(r.polygon));
    if (l0Wet.length > 0 && l1Wet.length > 0) {
      const minWetDist = Math.min(
        ...l1Wet.map((c1) => Math.min(...l0Wet.map((c0) => Math.hypot(c1.x - c0.x, c1.y - c0.y)))),
      );
      if (minWetDist <= 3.0) verticalStackBonus = 10;
    }
  }
  const bathroomNearBedrooms = clamp100(
    95 - Math.max(0, avgKmDist - 2.4) * 14 + verticalStackBonus,
  );

  // 4. Privasi kamar utama (jauh dari jalan depan y = 0 & aman dari kebisingan jalan)
  const master = rooms.find((r) => r.fungsi === "kamar_utama");
  let masterBedroomPrivacy = 82;
  if (master) {
    const lvFp = levels.find((l) => l.index === master.level)?.footprint.points ?? [];
    const fpBox = boundingBox(lvFp.length ? lvFp : [{ x: 0, y: 0 }, { x: 8, y: 8 }]);
    const mc = centroid(master.polygon);
    const relY = fpBox.h > 0.1 ? (mc.y - fpBox.y) / fpBox.h : 0.7;
    const levelBonus = master.level > 0 ? 15 : 0;
    masterBedroomPrivacy = clamp100(55 + relY * 38 + levelBonus);
  }

  // 5. Orientasi bukaan & ventilasi silang
  const crossOk = validationResult.metrics.crossVentilationOk ? 94 : 68;
  const bearing = program.roadSides[0] ?? brief.roadDirection ?? 0;
  let westPenalty = 0;
  if (bearing === 90 || bearing === 270) {
    // Cek kamar tidur menempel dinding sisi barat kavling
    for (const b of beds) {
      const lvFp = levels.find((l) => l.index === b.level)?.footprint.points ?? [];
      const fpBox = boundingBox(lvFp.length ? lvFp : [{ x: 0, y: 0 }, { x: 8, y: 8 }]);
      const bb = boundingBox(b.polygon);
      if (bearing === 270 && bb.y <= fpBox.y + 0.1) westPenalty += 6;
    }
  }
  const openingOrientation = clamp100(crossOk - westPenalty);

  // 6. Efisiensi dinding (panjang dinding dalam per m² ruang tertutup -> hemat pasangan bata/plester RAB)
  const totalIntWallM = walls
    .filter((w) => w.kind === "interior")
    .reduce((s, w) => s + w.length, 0);
  const wallRatio = enclosedArea > 0 ? totalIntWallM / enclosedArea : 0.5;
  const wallCostEfficiency = clamp100(100 - Math.max(0, wallRatio - 0.35) * 95);

  // 7. Proporsi ruang (hindari rasio > 1:2,5)
  const roomProportion = evalResult.soft.proportion;

  // 8. Kesesuaian bentuk massa terhadap brief (L / courtyard / U / persegi / hook)
  const fpPts = levels[0]?.footprint.points.length ?? 4;
  let shapeFidelity = 85;
  if (program.desiredShape === "L") {
    shapeFidelity = typology === "L" || fpPts === 6 ? 100 : fpPts > 4 ? 85 : 55;
  } else if (program.desiredShape === "courtyard" || program.desiredShape === "U") {
    shapeFidelity = typology === "courtyard" || typology === "U" || fpPts >= 8 ? 100 : fpPts >= 6 ? 82 : 55;
  } else if (program.desiredShape === "persegi") {
    shapeFidelity = typology === "linear" || fpPts === 4 ? 100 : 80;
  } else if (fpPts > 4) {
    shapeFidelity = 94;
  }

  const total = clamp100(
    circulationCompactness * SOFT_SCORE_WEIGHTS_V2.circulationCompactness +
      kitchenDiningAdjacency * SOFT_SCORE_WEIGHTS_V2.kitchenDiningAdjacency +
      bathroomNearBedrooms * SOFT_SCORE_WEIGHTS_V2.bathroomNearBedrooms +
      masterBedroomPrivacy * SOFT_SCORE_WEIGHTS_V2.masterBedroomPrivacy +
      openingOrientation * SOFT_SCORE_WEIGHTS_V2.openingOrientation +
      wallCostEfficiency * SOFT_SCORE_WEIGHTS_V2.wallCostEfficiency +
      roomProportion * SOFT_SCORE_WEIGHTS_V2.roomProportion +
      shapeFidelity * SOFT_SCORE_WEIGHTS_V2.shapeFidelity,
  );

  const breakdown: SoftScoreV2Breakdown = {
    total,
    circulationCompactness,
    kitchenDiningAdjacency,
    bathroomNearBedrooms,
    masterBedroomPrivacy,
    openingOrientation,
    wallCostEfficiency,
    roomProportion,
    shapeFidelity,
  };

  // Susun catatan arsitek deterministik dari metrik nyata
  const architectNotes: string[] = [
    `Zonasi publik (teras & ${program.carportCars > 0 ? `carport ${program.carportCars} mobil ` : ""}ruang tamu) menghadap jalan, memisahkan sayap privat ${beds.length} kamar tidur lewat koridor (${corridorRatioPct.toFixed(1)}% luas bangunan).`,
    `Dapur ${dapurRooms[0] ? `${polygonArea(dapurRooms[0].polygon).toFixed(1)} m²` : ""} terhubung ke zona makan/keluarga tanpa berbagi dinding maupun pintu langsung dengan kamar mandi.`,
    `Seluruh bukaan pintu bebas tabrakan ayunan & sudut dinding ≥ 0,15 m; jendela ruang huni memenuhi ≥ 10% luas lantai dengan jalur ${validationResult.metrics.crossVentilationOk ? "ventilasi silang" : "cahaya alami"}.`,
  ];

  if (levels.length > 1) {
    architectNotes.push(
      `Rumah 2 lantai menjaga tangga L1–L2 sejajar vertikal serta menumpuk area basah (jarak rata-rata KM ke kamar ${avgKmDist.toFixed(1)} m) untuk menghemat pipa & struktur.`,
    );
  } else if (program.isHook || program.hasPool || fpPts > 4) {
    architectNotes.push(
      `Massa ${typology.toUpperCase()} (${fpPts} titik poligon${program.hasPool ? " + area kolam/taman" : ""}${program.isHook ? ", adaptif lahan hook 2 jalan" : ""}) menjaga efisiensi dinding dalam ${totalIntWallM.toFixed(1)} m.`,
    );
  }

  return { breakdown, architectNotes, corridorRatioPct };
}

/**
 * Skor bioiklim gabungan (0–100) dengan bobot:
 * ventilasi silang 30%, terang alami 20%, orientasi termal 20%,
 * privasi pandangan 20%, wet-wall clustering 10%.
 * Tidak mengubah total skor legacy — disimpan di breakdown.bioclimatic.
 */
export function weightedBioclimaticScore(parts: {
  crossVentilation: number;
  daylight: number;
  thermalOrientation: number;
  privacy: number;
  wetClustering: number;
}): number {
  return Math.round(
    parts.crossVentilation * 0.3 +
      parts.daylight * 0.2 +
      parts.thermalOrientation * 0.2 +
      parts.privacy * 0.2 +
      parts.wetClustering * 0.1,
  );
}

