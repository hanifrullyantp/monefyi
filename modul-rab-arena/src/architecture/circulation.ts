import type { Room, RoomFunction } from "../data/types";
import { centroid, sharedEdgeLength } from "../geometry/polygon";
import type { LayoutOpening } from "./evaluate";
import { ARCHITECTURAL_STANDARDS, EVALUATE_THRESHOLDS } from "./standards";

export const CIRCULATION_CONFIG = {
  corridorMinWidthM: ARCHITECTURAL_STANDARDS.corridors.corridorMinWidth.min,
  corridorRecommendedMinM: ARCHITECTURAL_STANDARDS.corridors.corridorRecommendedRange.min,
  selasarMinWidthM: ARCHITECTURAL_STANDARDS.corridors.selasarMinWidth.min,
  doorClearanceInwardM: ARCHITECTURAL_STANDARDS.doors.doorFreeSpaceInwardOrSliding.value,
  doorClearanceOutwardM: ARCHITECTURAL_STANDARDS.doors.doorFreeSpaceOutward.value,
  mainDoorMinWidthM: ARCHITECTURAL_STANDARDS.doors.mainDoorMinWidth.min,
  roomDoorMinWidthM: ARCHITECTURAL_STANDARDS.doors.otherRoomDoorMinWidth.min,
  bathroomDoorMinWidthM: ARCHITECTURAL_STANDARDS.doors.bathroomDoorMinWidth.min,
  doorToStairMinM: ARCHITECTURAL_STANDARDS.doors.doorToStairMinDistance.min,
} as const;

const BEDROOM_FUNCTIONS = new Set<RoomFunction>(["kamar_utama", "kamar_tidur"]);
const NON_TRANSIT_FUNCTIONS = new Set<RoomFunction>(["kamar_utama", "kamar_tidur", "kamar_mandi", "gudang", "cuci"]);

/**
 * Bangun graf konektivitas pintu pada satu lantai.
 * Jika `openings` diberikan, koneksi berasal dari pintu eksplisit; bila belum ada, memakai inferensi tepi bersama.
 */
export function buildDoorConnectivityGraph(
  levelRooms: readonly Room[],
  openings?: readonly LayoutOpening[],
): Map<string, Set<string>> {
  const graph = new Map<string, Set<string>>();
  for (const r of levelRooms) graph.set(r.id, new Set());

  const roomIds = new Set(levelRooms.map((r) => r.id));
  const doors = (openings ?? []).filter(
    (op) => op.type === "pintu" || op.type === "pintu_geser" || op.kind === "pintu" || op.kind === "door",
  );

  if (doors.length > 0) {
    for (const d of doors) {
      const ids = d.roomIds
        ? d.roomIds.filter((id) => roomIds.has(id))
        : [d.roomA, d.roomB].filter((id): id is string => Boolean(id && roomIds.has(id)));
      if (ids.length >= 2) {
        const [a, b] = ids;
        if (a !== b) {
          graph.get(a)?.add(b);
          graph.get(b)?.add(a);
        }
      }
    }
    return graph;
  }

  for (let i = 0; i < levelRooms.length; i++) {
    for (let j = i + 1; j < levelRooms.length; j++) {
      const a = levelRooms[i];
      const b = levelRooms[j];
      const shared = sharedEdgeLength(a.polygon, b.polygon);
      const minDoor =
        a.fungsi === "kamar_mandi" || b.fungsi === "kamar_mandi"
          ? CIRCULATION_CONFIG.bathroomDoorMinWidthM
          : EVALUATE_THRESHOLDS.inferredDoorMinSharedEdgeM;
      if (shared >= minDoor) {
        graph.get(a.id)?.add(b.id);
        graph.get(b.id)?.add(a.id);
      }
    }
  }
  return graph;
}

/**
 * BFS dari node entri tanpa melewati kamar tidur (atau KM/gudang sebagai node transit)
 * untuk memeriksa keterjangkauan ruang tanpa pelanggaran privasi.
 */
export function bfsReachableWithoutBedrooms(
  startIds: readonly string[],
  levelRooms: readonly Room[],
  graph: Map<string, Set<string>>,
): Set<string> {
  const roomById = new Map(levelRooms.map((r) => [r.id, r]));
  const visited = new Set<string>(startIds);
  const queue: string[] = [...startIds];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const curRoom = roomById.get(cur);
    if (!curRoom) continue;

    // Ruang tidur tidak boleh dijadikan koridor/transit menuju ruang lain (kecuali akses ke KM dalam kamar utama).
    const isBedroom = BEDROOM_FUNCTIONS.has(curRoom.fungsi);
    for (const nxt of graph.get(cur) ?? []) {
      if (visited.has(nxt)) continue;
      const nxtRoom = roomById.get(nxt);
      if (!nxtRoom) continue;
      if (isBedroom && !(curRoom.fungsi === "kamar_utama" && nxtRoom.fungsi === "kamar_mandi")) {
        continue;
      }
      if (NON_TRANSIT_FUNCTIONS.has(curRoom.fungsi) && !isBedroom) {
        continue;
      }
      visited.add(nxt);
      queue.push(nxt);
    }
  }
  return visited;
}

/**
 * Estimasi panjang rata-rata lintasan sirkulasi dari entri ke setiap ruang (meter)
 * sebagai indikator efisiensi tata letak untuk soft score.
 */
export function estimateAverageCirculationPathM(
  entryRoom: Room | undefined,
  levelRooms: readonly Room[],
  graph: Map<string, Set<string>>,
): number {
  if (!entryRoom || levelRooms.length <= 1) return 0;
  const roomById = new Map(levelRooms.map((r) => [r.id, r]));
  const dist = new Map<string, number>([[entryRoom.id, 0]]);
  const queue: string[] = [entryRoom.id];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const curRoom = roomById.get(cur);
    if (!curRoom) continue;
    const cCur = centroid(curRoom.polygon);
    const dCur = dist.get(cur) ?? 0;

    for (const nxt of graph.get(cur) ?? []) {
      const nxtRoom = roomById.get(nxt);
      if (!nxtRoom) continue;
      const cNxt = centroid(nxtRoom.polygon);
      const step = Math.hypot(cNxt.x - cCur.x, cNxt.y - cCur.y);
      const cand = dCur + step;
      if (cand < (dist.get(nxt) ?? Infinity)) {
        dist.set(nxt, cand);
        queue.push(nxt);
      }
    }
  }

  let sum = 0;
  let count = 0;
  for (const r of levelRooms) {
    if (r.id === entryRoom.id) continue;
    const d = dist.get(r.id);
    if (d !== undefined) {
      sum += d;
      count += 1;
    }
  }
  return count > 0 ? sum / count : 0;
}
