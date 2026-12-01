import type { LayoutAlternative, LayoutBrief, Pt, Room, RoomFunction } from "../data/types";
import {
  boundingBox,
  centroid,
  overlapAreaConcave,
  polygonArea,
  polygonEdges,
  round2,
  sharedEdgeLength,
  type Polygon,
} from "../geometry/polygon";
import { BASE_ROOM_RULES } from "../geometry/rules";

export interface ThresholdRuleMeta {
  minArea: number;
  minSide: number;
  source: string;
}

/**
 * Konstanta ambang evaluasi arsitektur (Fase 0).
 * Di Fase 1 akan dipindahkan ke `standards.ts` tanpa mengubah angka.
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

export type HardViolationCode =
  | "unreachable"
  | "bedroom_passthrough"
  | "km_via_bedroom"
  | "no_exterior_wall"
  | "below_min_size"
  | "overlap"
  | "outside_footprint"
  | "carport_not_front"
  | "teras_not_front";

export interface LayoutViolation {
  code: HardViolationCode;
  level: number;
  roomIds: string[];
  message: string;
  detail?: string;
}

export interface SoftScoreBreakdown {
  total: number;
  zoning: number;
  adjacency: number;
  circulationLength: number;
  proportion: number;
  wetGrouping: number;
}

export interface LayoutMetrics {
  totalArea: number;
  footprintArea: number;
  roomCount: number;
  doorGraphMode: "explicit" | "inferred_optimistic";
  doorEdgesCount: number;
  avgAspectRatio: number;
  maxAspectRatio: number;
  elongatedRoomCount: number;
  avgCirculationPathSteps: number;
  avgCirculationPathMeters: number;
  wetClusterMaxDist: number;
  wetAdjacencyRatio: number;
  exteriorCompliantRatio: number;
  permenkesKmCompliant: boolean;
  tanggaAligned: boolean | null;
  hardViolationCount: number;
}

export interface LayoutOpening {
  kind: "pintu" | "jendela" | "kaca_mati" | "door" | "window" | string;
  level?: number;
  roomIds?: string[];
  roomA?: string;
  roomB?: string;
  toExterior?: boolean;
  isEntry?: boolean;
  width?: number;
  a?: Pt;
  b?: Pt;
}

export type EvaluatableLayout = LayoutAlternative & {
  openings?: LayoutOpening[];
};

export interface EvaluateOptions {
  /** Gunakan batas Permenkes 2,0 m² untuk KM sebagai hard rule (default false = pakai RIT-1 1,8 m²). */
  permenkesStrictKm?: boolean;
  frontTolerance?: number;
  overlapTolerance?: number;
  inferredDoorMinSharedEdge?: number;
}

export interface EvaluationResult {
  hard: LayoutViolation[];
  soft: SoftScoreBreakdown;
  circulationRatio: number;
  metrics: LayoutMetrics;
  passedHard: boolean;
}

const BEDROOM_FUNCS = new Set<RoomFunction>(["kamar_utama", "kamar_tidur"]);
const HABITABLE_EXTERIOR_SET = new Set<RoomFunction>(EVALUATE_THRESHOLDS.habitableExteriorFunctions);

function isDoorOpening(op: LayoutOpening): boolean {
  return op.kind === "pintu" || op.kind === "door";
}

function clamp100(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

/** Panjang kontak tepi poligon pada sisi depan footprint (y = fpMinY ± tol). */
function frontEdgeContactLength(roomPoly: Polygon, fpMinY: number, tol: number): number {
  let len = 0;
  for (const e of polygonEdges(roomPoly)) {
    if (Math.abs(e.a.y - fpMinY) <= tol && Math.abs(e.b.y - fpMinY) <= tol) {
      len += Math.abs(e.b.x - e.a.x);
    }
  }
  return len;
}

function touchesFrontEdge(roomPoly: Polygon, fpMinY: number, tol: number, minContact: number): boolean {
  if (roomPoly.length < 3) return false;
  const contact = frontEdgeContactLength(roomPoly, fpMinY, tol);
  if (contact >= minContact) return true;
  const box = boundingBox(roomPoly);
  // Toleransi jika ruang menempel ujung depan minimal selebar minContact atau menyentuh garis depan
  return box.y <= fpMinY + tol && contact >= Math.min(minContact, box.w * 0.8);
}

/** Bangun graf adjacency pintu per level. */
function buildLevelDoorGraph(
  levelRooms: Room[],
  openings: LayoutOpening[] | undefined,
  levelIndex: number,
  fp: Polygon,
  minSharedEdge: number,
  frontTol: number,
): {
  adj: Map<string, Set<string>>;
  mode: "explicit" | "inferred_optimistic";
  explicitEntryIds: Set<string>;
  edgeCount: number;
} {
  const adj = new Map<string, Set<string>>();
  for (const r of levelRooms) adj.set(r.id, new Set());
  const roomMap = new Map(levelRooms.map((r) => [r.id, r]));
  const explicitEntryIds = new Set<string>();
  let edgeCount = 0;

  if (Array.isArray(openings)) {
    const levelDoors = openings.filter(
      (op) => isDoorOpening(op) && (op.level === undefined || op.level === levelIndex),
    );
    for (const op of levelDoors) {
      const ids = op.roomIds
        ? op.roomIds.filter((id) => roomMap.has(id))
        : [op.roomA, op.roomB].filter((id): id is string => Boolean(id && roomMap.has(id)));
      if (ids.length >= 2) {
        const [a, b] = ids;
        if (a !== b && !adj.get(a)!.has(b)) {
          adj.get(a)!.add(b);
          adj.get(b)!.add(a);
          edgeCount++;
        }
      } else if (ids.length === 1 && (op.toExterior || op.isEntry)) {
        explicitEntryIds.add(ids[0]);
      }
      if (op.isEntry) {
        for (const id of ids) explicitEntryIds.add(id);
      }
    }
    return { adj, mode: "explicit", explicitEntryIds, edgeCount };
  }

  // Fallback legacy (optimistis): infer pintu dari tepi bersama >= 0.90 m pada level yang sama
  for (let i = 0; i < levelRooms.length; i++) {
    for (let j = i + 1; j < levelRooms.length; j++) {
      const a = levelRooms[i];
      const b = levelRooms[j];
      const shared = sharedEdgeLength(a.polygon, b.polygon);
      if (shared >= minSharedEdge) {
        adj.get(a.id)!.add(b.id);
        adj.get(b.id)!.add(a.id);
        edgeCount++;
      }
    }
  }

  // Cek entri eksplisit tidak ada pada legacy; pemanggil akan menentukan entri geometri
  void fp;
  void frontTol;
  return { adj, mode: "inferred_optimistic", explicitEntryIds, edgeCount };
}

function bfsReachable(
  startIds: string[],
  adj: Map<string, Set<string>>,
  roomMap: Map<string, Room>,
  options?: { blockPassthrough?: Set<RoomFunction> },
): {
  visited: Set<string>;
  distSteps: Map<string, number>;
  distMeters: Map<string, number>;
  parent: Map<string, string | null>;
  childrenCount: Map<string, number>;
} {
  const visited = new Set<string>();
  const distSteps = new Map<string, number>();
  const distMeters = new Map<string, number>();
  const parent = new Map<string, string | null>();
  const childrenCount = new Map<string, number>();
  const queue: string[] = [];

  for (const id of startIds) {
    if (!roomMap.has(id) || visited.has(id)) continue;
    visited.add(id);
    distSteps.set(id, 0);
    distMeters.set(id, 0);
    parent.set(id, null);
    childrenCount.set(id, 0);
    queue.push(id);
  }

  let head = 0;
  while (head < queue.length) {
    const curId = queue[head++];
    const curRoom = roomMap.get(curId)!;
    // Jika mode tanpa passthrough kamar tidur: tetap boleh MASUK ke kamar tidur, tapi tidak boleh KELUAR melewatinya
    if (options?.blockPassthrough?.has(curRoom.fungsi)) {
      continue;
    }
    const curC = centroid(curRoom.polygon);
    const curStep = distSteps.get(curId)!;
    const curDist = distMeters.get(curId)!;
    for (const nextId of adj.get(curId) ?? []) {
      if (visited.has(nextId)) continue;
      const nextRoom = roomMap.get(nextId);
      if (!nextRoom) continue;
      const nextC = centroid(nextRoom.polygon);
      const segLen = Math.hypot(nextC.x - curC.x, nextC.y - curC.y);
      visited.add(nextId);
      distSteps.set(nextId, curStep + 1);
      distMeters.set(nextId, curDist + segLen);
      parent.set(nextId, curId);
      childrenCount.set(nextId, 0);
      childrenCount.set(curId, (childrenCount.get(curId) ?? 0) + 1);
      queue.push(nextId);
    }
  }

  return { visited, distSteps, distMeters, parent, childrenCount };
}

/**
 * Evaluator independen kualitas arsitektur denah.
 * Tidak bergantung pada `scoreLayout` solver maupun `validateLayout` editor.
 */
export function evaluateLayout(
  alt: EvaluatableLayout,
  brief: LayoutBrief,
  opts: EvaluateOptions = {},
): EvaluationResult {
  const frontTol = opts.frontTolerance ?? EVALUATE_THRESHOLDS.frontEdgeToleranceM;
  const overlapTol = opts.overlapTolerance ?? EVALUATE_THRESHOLDS.geometryOverlapToleranceM2;
  const minDoorShared = opts.inferredDoorMinSharedEdge ?? EVALUATE_THRESHOLDS.inferredDoorMinSharedEdgeM;
  const kmMinArea = opts.permenkesStrictKm
    ? EVALUATE_THRESHOLDS.kmMinAreaPermenkesM2
    : EVALUATE_THRESHOLDS.kmMinAreaRit1M2;

  const hard: LayoutViolation[] = [];
  const levels = alt.levels.length ? alt.levels : [{ index: 0, height: 3.2, footprint: { shape: "persegi" as const, width: 8, depth: 8, points: [] } }];

  let totalArea = 0;
  let footprintArea = 0;
  let doorGraphMode: "explicit" | "inferred_optimistic" = Array.isArray(alt.openings) ? "explicit" : "inferred_optimistic";
  let doorEdgesCount = 0;

  let aspectSum = 0;
  let maxAspectRatio = 1;
  let elongatedRoomCount = 0;

  let extRequiredCount = 0;
  let extCompliantCount = 0;
  let permenkesKmCompliant = true;

  let circulationAreaSum = 0;
  let pathStepSum = 0;
  let pathMeterSum = 0;
  let pathRoomCount = 0;

  const zoningScores: number[] = [];
  const proportionPenalties: number[] = [];
  const adjChecks: { ok: boolean }[] = [];
  let hygienePenalties = 0;

  const totalKmsInHouse = alt.rooms.filter((r) => r.fungsi === "kamar_mandi").length;

  // Simpan graf & reachability per level untuk evaluasi lintas level (tangga & KM)
  const levelStates = new Map<
    number,
    {
      fp: Polygon;
      fpBox: ReturnType<typeof boundingBox>;
      rooms: Room[];
      roomMap: Map<string, Room>;
      adj: Map<string, Set<string>>;
      entries: string[];
      visitedAll: Set<string>;
      visitedNoBedroom: Set<string>;
    }
  >();

  // Langkah 1: Geometri dasar per level + bangun graf pintu
  for (const lvl of levels) {
    const li = lvl.index;
    const fp: Polygon = lvl.footprint?.points ?? [];
    const fpBox = boundingBox(fp);
    const levelRooms = alt.rooms.filter((r) => r.level === li);
    const roomMap = new Map(levelRooms.map((r) => [r.id, r]));

    footprintArea += polygonArea(fp);

    // 1a. Overlap antar ruang di level yang sama
    for (let i = 0; i < levelRooms.length; i++) {
      for (let j = i + 1; j < levelRooms.length; j++) {
        const a = levelRooms[i];
        const b = levelRooms[j];
        const ov = overlapAreaConcave(a.polygon, b.polygon);
        if (ov > overlapTol) {
          hard.push({
            code: "overlap",
            level: li,
            roomIds: [a.id, b.id],
            message: `L${li + 1}: ${a.name} dan ${b.name} tumpang tindih ${ov.toFixed(2)} m².`,
          });
        }
      }
    }

    // 1b. Cek per ruang: outside_footprint, below_min_size, no_exterior_wall, carport_not_front, teras_not_front, proportion, zoning
    for (const r of levelRooms) {
      const rArea = polygonArea(r.polygon);
      const rBox = boundingBox(r.polygon);
      const shortSide = Math.min(rBox.w, rBox.h);
      const longSide = Math.max(rBox.w, rBox.h);
      totalArea += rArea;

      // outside_footprint
      if (fp.length >= 3) {
        const inside = overlapAreaConcave(r.polygon, fp);
        if (rArea - inside > overlapTol) {
          hard.push({
            code: "outside_footprint",
            level: li,
            roomIds: [r.id],
            message: `L${li + 1}: ${r.name} keluar dari batas footprint sebesar ${(rArea - inside).toFixed(2)} m².`,
          });
        }
      } else {
        hard.push({
          code: "outside_footprint",
          level: li,
          roomIds: [r.id],
          message: `L${li + 1}: Footprint lantai tidak valid.`,
        });
      }

      // below_min_size
      const rule = EVALUATE_THRESHOLDS.roomMin[r.fungsi];
      const effMinArea = r.fungsi === "kamar_mandi" ? kmMinArea : rule.minArea;
      if (r.fungsi === "kamar_mandi" && rArea + 0.01 < EVALUATE_THRESHOLDS.kmMinAreaPermenkesM2) {
        permenkesKmCompliant = false;
      }
      if (rArea + 0.01 < effMinArea || shortSide + 0.01 < rule.minSide) {
        hard.push({
          code: "below_min_size",
          level: li,
          roomIds: [r.id],
          message: `L${li + 1}: ${r.name} (${rArea.toFixed(1)} m², sisi min ${shortSide.toFixed(2)} m) di bawah standar (${effMinArea} m², sisi ${rule.minSide} m).`,
          detail: rule.source,
        });
      }

      // no_exterior_wall
      if (HABITABLE_EXTERIOR_SET.has(r.fungsi)) {
        extRequiredCount++;
        const extLen = fp.length >= 3 ? sharedEdgeLength(r.polygon, fp) : 0;
        if (extLen + 0.01 < EVALUATE_THRESHOLDS.minExteriorWallLengthM) {
          hard.push({
            code: "no_exterior_wall",
            level: li,
            roomIds: [r.id],
            message: `L${li + 1}: ${r.name} panjang dinding luar ${extLen.toFixed(2)} m (< ${EVALUATE_THRESHOLDS.minExteriorWallLengthM} m).`,
          });
        } else {
          extCompliantCount++;
        }
      }

      // carport_not_front & teras_not_front
      if (r.fungsi === "carport") {
        const isFront =
          li === 0 &&
          fp.length >= 3 &&
          touchesFrontEdge(r.polygon, fpBox.y, frontTol, EVALUATE_THRESHOLDS.frontMinContactM);
        if (!isFront) {
          hard.push({
            code: "carport_not_front",
            level: li,
            roomIds: [r.id],
            message: `L${li + 1}: Carport tidak menempel sisi depan (y ≈ ${fpBox.y.toFixed(2)} m).`,
          });
        }
      }
      if (r.fungsi === "teras") {
        const isFront =
          li === 0 &&
          fp.length >= 3 &&
          touchesFrontEdge(r.polygon, fpBox.y, frontTol, EVALUATE_THRESHOLDS.frontMinContactM);
        if (!isFront) {
          hard.push({
            code: "teras_not_front",
            level: li,
            roomIds: [r.id],
            message: `L${li + 1}: Teras tidak menempel sisi depan (y ≈ ${fpBox.y.toFixed(2)} m).`,
          });
        }
      }

      // Soft: proportion
      const aspect = shortSide > 0.01 ? longSide / shortSide : 10;
      aspectSum += aspect;
      if (aspect > maxAspectRatio) maxAspectRatio = aspect;
      if (r.fungsi !== "koridor" && aspect > EVALUATE_THRESHOLDS.maxRoomAspectRatio) {
        elongatedRoomCount++;
      }
      const isService =
        r.fungsi === "koridor" ||
        r.fungsi === "tangga" ||
        r.fungsi === "teras" ||
        r.fungsi === "carport" ||
        r.fungsi === "kamar_mandi" ||
        r.fungsi === "cuci" ||
        r.fungsi === "gudang";
      const limitAspect = isService
        ? EVALUATE_THRESHOLDS.maxServiceAspectRatio
        : EVALUATE_THRESHOLDS.maxRoomAspectRatio;
      if (aspect > limitAspect) {
        proportionPenalties.push((aspect - limitAspect) * (isService ? 12 : 22));
      }

      // Soft: zoning berdasar y relatif
      if (fpBox.h > 0.1) {
        const c = centroid(r.polygon);
        const relY = (c.y - fpBox.y) / fpBox.h;
        const zone = r.zone ?? BASE_ROOM_RULES[r.fungsi]?.zone ?? "tengah";
        let penalty = 0;
        if (zone === "depan") {
          if (relY > 0.45) penalty = (relY - 0.45) * 140;
        } else if (zone === "tengah") {
          if (relY < 0.15) penalty = (0.15 - relY) * 100;
          else if (relY > 0.85) penalty = (relY - 0.85) * 100;
        } else {
          if (relY < 0.35) penalty = (0.35 - relY) * 110;
        }
        zoningScores.push(Math.max(0, 100 - penalty));
      }
    }

    // 1c. Graf pintu level ini
    const graph = buildLevelDoorGraph(levelRooms, alt.openings, li, fp, minDoorShared, frontTol);
    doorGraphMode = graph.mode;
    doorEdgesCount += graph.edgeCount;

    levelStates.set(li, {
      fp,
      fpBox,
      rooms: levelRooms,
      roomMap,
      adj: graph.adj,
      entries: [...graph.explicitEntryIds],
      visitedAll: new Set(),
      visitedNoBedroom: new Set(),
    });
  }

  // Langkah 2: Tentukan entry tiap level, jalankan BFS penuh & BFS tanpa passthrough kamar tidur
  // Level 0 entries:
  const l0 = levelStates.get(0);
  if (l0) {
    if (l0.entries.length === 0 && doorGraphMode === "inferred_optimistic") {
      // Legacy: pintu dari teras (yang menempel depan atau luar) atau ruang_tamu yang menempel sisi depan (y ≈ 0)
      for (const r of l0.rooms) {
        if (r.fungsi === "teras" && touchesFrontEdge(r.polygon, l0.fpBox.y, frontTol, EVALUATE_THRESHOLDS.frontMinContactM)) {
          l0.entries.push(r.id);
        } else if (
          r.fungsi === "ruang_tamu" &&
          touchesFrontEdge(r.polygon, l0.fpBox.y, frontTol, EVALUATE_THRESHOLDS.frontMinContactM)
        ) {
          l0.entries.push(r.id);
        }
      }
      // Jika tidak ada teras/ruang_tamu di sisi depan, cek apakah teras ada di sisi luar lain (teras_not_front sudah dilaporkan, tapi untuk graf jangan tambah entri ilegal; jika ada teras di luar tetap bisa cek keterhubungan internal atau biarkan kosong agar ketahuan tidak ada entri depan).
    }

    const bfsFull = bfsReachable(l0.entries, l0.adj, l0.roomMap);
    const bfsNoBed = bfsReachable(l0.entries, l0.adj, l0.roomMap, { blockPassthrough: BEDROOM_FUNCS });
    l0.visitedAll = bfsFull.visited;
    l0.visitedNoBedroom = bfsNoBed.visited;

    // Carport di sisi depan dapat diakses langsung dari halaman depan
    const frontCarports = new Set(
      l0.rooms
        .filter(
          (r) =>
            r.fungsi === "carport" &&
            touchesFrontEdge(r.polygon, l0.fpBox.y, frontTol, EVALUATE_THRESHOLDS.frontMinContactM),
        )
        .map((r) => r.id),
    );

    for (const r of l0.rooms) {
      if (!l0.visitedAll.has(r.id) && !frontCarports.has(r.id)) {
        hard.push({
          code: "unreachable",
          level: 0,
          roomIds: [r.id],
          message: `L1: ${r.name} tidak terjangkau dari pintu masuk depan.`,
        });
      }
    }

    // Sirkulasi & panjang jalur L1
    for (const r of l0.rooms) {
      const steps = bfsFull.distSteps.get(r.id);
      const meters = bfsFull.distMeters.get(r.id);
      if (steps !== undefined && meters !== undefined) {
        pathStepSum += steps;
        pathMeterSum += meters;
        pathRoomCount++;
      }
      const isTransitNode =
        r.fungsi === "koridor" ||
        r.fungsi === "tangga" ||
        ((bfsFull.childrenCount.get(r.id) ?? 0) > 0 && r.fungsi !== "teras");
      if (isTransitNode) {
        circulationAreaSum += polygonArea(r.polygon);
      }
    }
  }

  // Level atas (L2+): wajib ada tangga di L_prev (terjangkau) dan tangga sejajar/dekat di L_curr
  let tanggaAligned: boolean | null = levels.length > 1 || brief.floors > 1 ? true : null;

  for (let li = 1; li < levels.length; li++) {
    const prevState = levelStates.get(li - 1);
    const curState = levelStates.get(li);
    if (!curState) continue;

    const prevStairs = (prevState?.rooms ?? []).filter(
      (r) => r.fungsi === "tangga" && prevState?.visitedAll.has(r.id),
    );
    const curStairs = curState.rooms.filter((r) => r.fungsi === "tangga");

    if (prevStairs.length === 0 || curStairs.length === 0) {
      tanggaAligned = false;
      const missingDesc =
        prevStairs.length === 0 && curStairs.length === 0
          ? `Tangga hilang di L${li} dan L${li + 1}`
          : prevStairs.length === 0
            ? `Tangga di L${li} tidak ada atau tidak terjangkau`
            : `Tangga hilang di L${li + 1}`;
      hard.push({
        code: "unreachable",
        level: li,
        roomIds: curState.rooms.map((r) => r.id),
        message: `L${li + 1}: ${missingDesc} sehingga seluruh ruang lantai ${li + 1} tidak terjangkau dari lantai bawah.`,
      });
      continue;
    }

    // Cek tangga L2 sejajar / dekat tangga L1
    const alignedStairs = curStairs.filter((cs) =>
      prevStairs.some((ps) => {
        if (overlapAreaConcave(cs.polygon, ps.polygon) > 0.2) return true;
        const c1 = centroid(cs.polygon);
        const c2 = centroid(ps.polygon);
        return Math.hypot(c1.x - c2.x, c1.y - c2.y) <= EVALUATE_THRESHOLDS.tanggaAlignmentMaxDistM;
      }),
    );

    if (alignedStairs.length === 0) {
      tanggaAligned = false;
      hard.push({
        code: "unreachable",
        level: li,
        roomIds: curState.rooms.map((r) => r.id),
        message: `L${li + 1}: Posisi tangga lantai ${li + 1} tidak sejajar/dekat dengan tangga lantai ${li}.`,
      });
      continue;
    }

    curState.entries = alignedStairs.map((s) => s.id);
    const bfsFull = bfsReachable(curState.entries, curState.adj, curState.roomMap);
    const bfsNoBed = bfsReachable(curState.entries, curState.adj, curState.roomMap, {
      blockPassthrough: BEDROOM_FUNCS,
    });
    curState.visitedAll = bfsFull.visited;
    curState.visitedNoBedroom = bfsNoBed.visited;

    for (const r of curState.rooms) {
      if (!curState.visitedAll.has(r.id)) {
        hard.push({
          code: "unreachable",
          level: li,
          roomIds: [r.id],
          message: `L${li + 1}: ${r.name} tidak terjangkau dari tangga lantai ${li + 1}.`,
        });
      }
    }

    for (const r of curState.rooms) {
      const steps = bfsFull.distSteps.get(r.id);
      const meters = bfsFull.distMeters.get(r.id);
      if (steps !== undefined && meters !== undefined) {
        pathStepSum += steps;
        pathMeterSum += meters;
        pathRoomCount++;
      }
      const isTransitNode =
        r.fungsi === "koridor" ||
        r.fungsi === "tangga" ||
        (bfsFull.childrenCount.get(r.id) ?? 0) > 0;
      if (isTransitNode) {
        circulationAreaSum += polygonArea(r.polygon);
      }
    }
  }

  // Jika brief meminta 2+ lantai tapi alt.levels hanya 1
  if (brief.floors > 1 && levels.length < brief.floors) {
    tanggaAligned = false;
    hard.push({
      code: "unreachable",
      level: brief.floors - 1,
      roomIds: [],
      message: `Brief meminta ${brief.floors} lantai, namun model hanya memiliki ${levels.length} level.`,
    });
  }

  // Langkah 3: Cek bedroom_passthrough dan km_via_bedroom per level
  const totalPublicKmsInHouse = Array.from(levelStates.values()).reduce(
    (sum, st) => sum + st.rooms.filter((r) => r.fungsi === "kamar_mandi" && st.visitedNoBedroom.has(r.id)).length,
    0,
  );

  for (const [li, st] of levelStates.entries()) {
    const publicKmsOnLevel = st.rooms.filter(
      (r) => r.fungsi === "kamar_mandi" && st.visitedNoBedroom.has(r.id),
    ).length;

    for (const r of st.rooms) {
      if (!st.visitedAll.has(r.id)) continue;

      if (!BEDROOM_FUNCS.has(r.fungsi) && r.fungsi !== "kamar_mandi") {
        if (!st.visitedNoBedroom.has(r.id)) {
          hard.push({
            code: "bedroom_passthrough",
            level: li,
            roomIds: [r.id],
            message: `L${li + 1}: ${r.name} hanya dapat dicapai dengan melewati kamar tidur.`,
          });
        }
      }

      if (r.fungsi === "kamar_mandi" && !st.visitedNoBedroom.has(r.id)) {
        // KM hanya terjangkau melalui kamar tidur.
        // Kapan dianggap melanggar `km_via_bedroom`:
        // 1. Jika total KM di rumah <= 1 (KM satu-satunya tidak boleh di dalam kamar tidur), ATAU
        // 2. Tidak ada satu pun KM umum di seluruh rumah, ATAU
        // 3. Berada di L1 namun L1 tidak memiliki KM umum untuk tamu/area publik, ATAU
        // 4. Terhubung ke kamar tidur biasa (bukan kamar_utama) atau terhubung ke >1 kamar tidur.
        const neighbors = [...(st.adj.get(r.id) ?? [])]
          .map((id) => st.roomMap.get(id))
          .filter((n): n is Room => Boolean(n));
        const onlyInsideMaster =
          neighbors.length === 1 && neighbors[0].fungsi === "kamar_utama";

        const isViolation =
          totalKmsInHouse <= 1 ||
          totalPublicKmsInHouse === 0 ||
          (li === 0 && publicKmsOnLevel === 0) ||
          !onlyInsideMaster;

        if (isViolation) {
          hard.push({
            code: "km_via_bedroom",
            level: li,
            roomIds: [r.id],
            message: `L${li + 1}: ${r.name} berfungsi sebagai KM umum namun semua jalur harus melewati kamar tidur.`,
          });
        }
      }
    }
  }

  // Langkah 4: Soft metrics (adjacency, circulationLength, wetGrouping, zoning, proportion)
  for (const [, st] of levelStates.entries()) {
    const byFunc = (f: RoomFunction) => st.rooms.filter((r) => r.fungsi === f);
    const connected = (a: Room, b: Room) =>
      (st.adj.get(a.id)?.has(b.id) ?? false) || sharedEdgeLength(a.polygon, b.polygon) >= 0.6;

    const teras = byFunc("teras");
    const tamu = byFunc("ruang_tamu");
    const keluarga = byFunc("ruang_keluarga");
    const makan = byFunc("ruang_makan");
    const dapur = byFunc("dapur");
    const carport = byFunc("carport");
    const tangga = byFunc("tangga");
    const koridor = byFunc("koridor");
    const kms = byFunc("kamar_mandi");

    if (teras.length && tamu.length) {
      adjChecks.push({ ok: teras.some((t) => tamu.some((rm) => connected(t, rm))) });
    }
    if (tamu.length && (keluarga.length || makan.length)) {
      const targets = [...keluarga, ...makan];
      adjChecks.push({ ok: tamu.some((rm) => targets.some((t) => connected(rm, t))) });
    }
    if (dapur.length && (makan.length || keluarga.length)) {
      const targets = [...makan, ...keluarga];
      adjChecks.push({ ok: dapur.some((d) => targets.some((t) => connected(d, t))) });
    }
    if (carport.length && (teras.length || tamu.length || dapur.length)) {
      const targets = [...teras, ...tamu, ...dapur];
      adjChecks.push({ ok: carport.some((c) => targets.some((t) => connected(c, t))) });
    }
    if (tangga.length && (tamu.length || keluarga.length || koridor.length)) {
      const targets = [...tamu, ...keluarga, ...koridor];
      adjChecks.push({ ok: tangga.some((s) => targets.some((t) => connected(s, t))) });
    }

    // Higienitas: pintu langsung antara KM dan dapur/ruang makan (Permenkes 2/2023)
    for (const km of kms) {
      for (const food of [...dapur, ...makan]) {
        if (st.adj.get(km.id)?.has(food.id)) {
          hygienePenalties++;
        }
      }
    }
  }

  const zoning = zoningScores.length
    ? clamp100(zoningScores.reduce((a, b) => a + b, 0) / zoningScores.length)
    : 100;

  const adjBase = adjChecks.length
    ? (adjChecks.filter((c) => c.ok).length / adjChecks.length) * 100
    : 80;
  const adjacency = clamp100(adjBase - hygienePenalties * 15);

  const avgDiag =
    levels.reduce((s, l) => {
      const b = boundingBox(l.footprint?.points ?? []);
      return s + Math.hypot(b.w, b.h);
    }, 0) / Math.max(1, levels.length);
  const avgCirculationPathSteps = pathRoomCount > 0 ? round2(pathStepSum / pathRoomCount) : 0;
  const avgCirculationPathMeters = pathRoomCount > 0 ? round2(pathMeterSum / pathRoomCount) : 0;
  const unreachablePenalty = hard.filter((v) => v.code === "unreachable").length * 18;
  const circulationLength = clamp100(
    100 -
      Math.max(0, avgCirculationPathMeters / Math.max(1, avgDiag) - 0.55) * 75 -
      unreachablePenalty,
  );

  const avgPenalty = proportionPenalties.length
    ? proportionPenalties.reduce((a, b) => a + b, 0) / Math.max(1, alt.rooms.length)
    : 0;
  const proportion = clamp100(100 - avgPenalty * 2.2);

  // Wet grouping: kedekatan antar ruang basah pada level sama & tumpukan vertikal antar level
  const wetDistances: number[] = [];
  let wetTotal = 0;
  let wetAdjacent = 0;
  for (const [, st] of levelStates.entries()) {
    const wets = st.rooms.filter((r) => r.wet);
    wetTotal += wets.length;
    for (let i = 0; i < wets.length; i++) {
      const a = wets[i];
      if (wets.length > 1 && wets.some((b) => b.id !== a.id && sharedEdgeLength(a.polygon, b.polygon) >= 0.4)) {
        wetAdjacent++;
      }
      for (let j = i + 1; j < wets.length; j++) {
        const c1 = centroid(a.polygon);
        const c2 = centroid(wets[j].polygon);
        wetDistances.push(Math.hypot(c1.x - c2.x, c1.y - c2.y));
      }
    }
  }
  const wetClusterMaxDist = wetDistances.length ? round2(Math.max(...wetDistances)) : 0;
  const wetAvgDist = wetDistances.length
    ? wetDistances.reduce((a, b) => a + b, 0) / wetDistances.length
    : 0;
  const wetAdjacencyRatio = wetTotal > 1 ? round2(wetAdjacent / wetTotal) : 1;
  const wetGrouping =
    wetDistances.length === 0
      ? 100
      : clamp100(100 - Math.max(0, wetAvgDist - 2.5) * 11 - (1 - wetAdjacencyRatio) * 15);

  const softTotal = clamp100(
    zoning * 0.22 +
      adjacency * 0.24 +
      circulationLength * 0.2 +
      proportion * 0.18 +
      wetGrouping * 0.16,
  );

  const circulationRatio =
    totalArea > 0 ? round2(Math.min(1, circulationAreaSum / totalArea)) : 0;

  const avgAspectRatio = alt.rooms.length ? round2(aspectSum / alt.rooms.length) : 1;
  const exteriorCompliantRatio =
    extRequiredCount > 0 ? round2(extCompliantCount / extRequiredCount) : 1;

  return {
    hard,
    soft: {
      total: softTotal,
      zoning,
      adjacency,
      circulationLength,
      proportion,
      wetGrouping,
    },
    circulationRatio,
    passedHard: hard.length === 0,
    metrics: {
      totalArea: round2(totalArea),
      footprintArea: round2(footprintArea),
      roomCount: alt.rooms.length,
      doorGraphMode,
      doorEdgesCount,
      avgAspectRatio,
      maxAspectRatio: round2(maxAspectRatio),
      elongatedRoomCount,
      avgCirculationPathSteps,
      avgCirculationPathMeters,
      wetClusterMaxDist,
      wetAdjacencyRatio,
      exteriorCompliantRatio,
      permenkesKmCompliant,
      tanggaAligned,
      hardViolationCount: hard.length,
    },
  };
}
