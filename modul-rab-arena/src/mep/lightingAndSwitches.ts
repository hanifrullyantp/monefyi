import type { FurnitureItem, Opening, Pt, Room, RoomFunction, WallSegment } from "../data/types";
import {
  computeLatchSidePoint,
  doorSwingPolygon,
  isDoorOpening,
  openingRoomIds,
} from "../architecture/openingsAndBioclimatic";
import { mulberry32 } from "../engine/prng";
import { boundingBox, centroid, pointInPolygon, polygonArea, polygonEdges, round2 } from "../geometry/polygon";
import {
  clampInsideRoom,
  findFurniture,
  furnitureAvoidBoxes,
  pointOnRoomWall,
  roomCentroid,
  sampleRoomPoints,
} from "./geometryUtils";
import type {
  LightingPoint,
  LightingType,
  LuxSummaryRow,
  MepPlanInput,
  SwitchPoint,
  SwitchType,
} from "./types";

/* ============================================================================
 * Perencanaan Titik Lampu & Saklar
 * Lumen dibutuhkan = lux target × luas lantai; instalasi = lumen × 0.85 (utilisasi).
 * ========================================================================== */

export const LUX_TARGET_BY_FUNCTION: Record<RoomFunction, number> = {
  ruang_tamu: 175,
  ruang_keluarga: 175,
  ruang_makan: 175,
  dapur: 275,
  kerja: 275,
  kamar_utama: 135,
  kamar_tidur: 135,
  kamar_mandi: 100,
  koridor: 100,
  tangga: 100,
  teras: 80,
  carport: 60,
  cuci: 120,
  gudang: 100,
};

export const LIGHTING_SPECS: Record<LightingType, { lumen: number; watt: number; label: string }> = {
  downlight_led: { lumen: 800, watt: 9, label: "Downlight LED 9W" },
  pendant_light: { lumen: 1000, watt: 12, label: "Pendant light 12W" },
  indirect_cove_led: { lumen: 1200, watt: 14, label: "Indirect cove LED 14W" },
  wall_sconce: { lumen: 450, watt: 6, label: "Wall sconce IP65 6W" },
  garden_spike: { lumen: 300, watt: 5, label: "Garden spike 5W" },
  exhaust_light_combo: { lumen: 700, watt: 10, label: "Exhaust + lampu kombo 10W" },
  bulb_led: { lumen: 600, watt: 7, label: "Bulb LED 7W" },
};

const UTILIZATION = 0.85;
const PLANNING_LUX_FACTOR = 1.08; // margin agar capaian tetap ≥ target setelah faktor utilisasi

export interface LightingPlanResult {
  lighting: LightingPoint[];
  switches: SwitchPoint[];
  luxSummary: LuxSummaryRow[];
}

function covePoint(room: Room): Pt {
  const edges = polygonEdges(room.polygon).sort((a, b) => Math.hypot(b.b.x - b.a.x, b.b.y - b.a.y) - Math.hypot(a.b.x - a.a.x, a.b.y - a.a.y));
  const e = edges[0];
  if (!e) return roomCentroid(room);
  const mid = { x: (e.a.x + e.b.x) / 2, y: (e.a.y + e.b.y) / 2 };
  const c = centroid(room.polygon);
  const dx = c.x - mid.x;
  const dy = c.y - mid.y;
  const len = Math.hypot(dx, dy) || 1;
  return clampInsideRoom(room, { x: mid.x + (dx / len) * 0.45, y: mid.y + (dy / len) * 0.45 });
}

function pointInRoomAvoiding(room: Room, p: Pt, furniture: readonly FurnitureItem[]): Pt {
  const boxes = furnitureAvoidBoxes(room, furniture);
  const inBox = boxes.some((b) => p.x > b.x0 && p.x < b.x1 && p.y > b.y0 && p.y < b.y1);
  if (!inBox && pointInPolygon(p, room.polygon)) return { x: round2(p.x), y: round2(p.y) };
  const c = roomCentroid(room);
  return c;
}

function chooseCounterLightType(room: Room): { type: LightingType; count: number; requiredLumens: number } {
  const area = polygonArea(room.polygon);
  const target = LUX_TARGET_BY_FUNCTION[room.fungsi] ?? 120;
  const required = target * area * PLANNING_LUX_FACTOR;
  if (room.fungsi === "kamar_mandi") {
    const spec = LIGHTING_SPECS.exhaust_light_combo;
    return {
      type: "exhaust_light_combo",
      count: Math.max(1, Math.ceil(required / (spec.lumen * UTILIZATION))),
      requiredLumens: required,
    };
  }
  let type: LightingType = "downlight_led";
  if (room.fungsi === "teras" || room.fungsi === "carport") type = "wall_sconce";
  else if (room.fungsi === "ruang_keluarga" || room.fungsi === "ruang_tamu") type = "downlight_led";
  else if (room.fungsi === "cuci" || room.fungsi === "gudang") type = "bulb_led";
  const spec = LIGHTING_SPECS[type];
  return {
    type,
    count: Math.max(1, Math.ceil(required / (spec.lumen * UTILIZATION))),
    requiredLumens: required,
  };
}

export function planLighting(input: MepPlanInput & { rand?: () => number }): {
  lighting: LightingPoint[];
  luxSummary: LuxSummaryRow[];
} {
  const rand = input.rand ?? mulberry32(((input.seed ?? 1) * 2654435761) >>> 0);
  const furniture = input.furniture ?? [];
  const lighting: LightingPoint[] = [];
  const luxSummary: LuxSummaryRow[] = [];

  const sortedRooms = [...input.rooms].sort((a, b) => a.level - b.level || a.id.localeCompare(b.id));
  for (const room of sortedRooms) {
    const area = polygonArea(room.polygon);
    if (area < 0.5) continue;
    const targetLux = LUX_TARGET_BY_FUNCTION[room.fungsi] ?? 120;
    const circuitId = `L${room.level}-PEN`;
    const avoid = furnitureAvoidBoxes(room, furniture);
    const roomPoints: LightingPoint[] = [];
    const initialRequiredLumens = Math.round(targetLux * area * PLANNING_LUX_FACTOR);
    let required = initialRequiredLumens;
    const addPoints = (type: LightingType, count: number, positions: Pt[], note?: string) => {
      const spec = LIGHTING_SPECS[type];
      positions.slice(0, count).forEach((p, i) => {
        roomPoints.push({
          id: `L-${room.id}-${roomPoints.length + 1}`,
          roomId: room.id,
          roomName: room.name,
          level: room.level,
          x: round2(p.x),
          y: round2(p.y),
          type,
          lumen: spec.lumen,
          watt: spec.watt,
          circuitId,
          targetLux,
          roomLuxAchieved: 0,
          ...(note ? { note } : {}),
          ...(i === 0 ? {} : {}),
        });
      });
    };

    if (room.fungsi === "ruang_makan") {
      const table = findFurniture(furniture, room.id, /meja_makan|dining|table/i);
      const center = table ? clampInsideRoom(room, { x: table.x, y: table.y }) : roomCentroid(room);
      addPoints("pendant_light", 1, [center], "Pendant tepat di atas meja makan");
      required -= LIGHTING_SPECS.pendant_light.lumen * UTILIZATION;
    } else if (room.fungsi === "ruang_keluarga" || room.fungsi === "ruang_tamu" || room.fungsi === "kamar_utama") {
      const coveCount = area >= 12 ? Math.max(1, Math.round(area / 22)) : 0;
      if (coveCount > 0) {
        const positions: Pt[] = [];
        for (let i = 0; i < coveCount; i++) positions.push(covePoint(room));
        addPoints("indirect_cove_led", coveCount, positions, "Cove LED plafon");
        required -= LIGHTING_SPECS.indirect_cove_led.lumen * UTILIZATION * coveCount;
      }
      if (room.fungsi === "kamar_utama" && area >= 10) {
        const bed = findFurniture(furniture, room.id, /kasur|bed/i);
        const p = bed ? clampInsideRoom(room, { x: bed.x, y: bed.y }) : roomCentroid(room);
        addPoints("wall_sconce", 1, [pointInRoomAvoiding(room, { x: p.x, y: p.y }, furniture)], "Reading sconce");
      }
    }

    const counter = chooseCounterLightType(room);
    const remainingUnits = Math.max(
      roomPoints.length === 0 ? 1 : 0,
      Math.ceil(Math.max(0, required) / (LIGHTING_SPECS[counter.type].lumen * UTILIZATION)),
    );
    if (remainingUnits > 0 && room.fungsi !== "kamar_mandi") {
      const positions = sampleRoomPoints(room, remainingUnits, rand, avoid);
      addPoints(counter.type, remainingUnits, positions);
    } else if (room.fungsi === "kamar_mandi" && roomPoints.length === 0) {
      const positions = sampleRoomPoints(room, counter.count, rand, []);
      addPoints("exhaust_light_combo", counter.count, positions, "Exhaust + lampu kombo (wajib KM)");
    }

    const installedLumens = roomPoints.reduce((s, p) => s + p.lumen, 0);
    const achievedLux = area > 0 ? round2((installedLumens * UTILIZATION) / area) : 0;
    for (const p of roomPoints) p.roomLuxAchieved = achievedLux;
    lighting.push(...roomPoints);
    luxSummary.push({
      roomId: room.id,
      roomName: room.name,
      level: room.level,
      areaM2: round2(area),
      targetLux,
      achievedLux,
      requiredLumens: initialRequiredLumens,
      installedLumens,
      ok: achievedLux + 0.01 >= targetLux * 0.92,
    });
  }

  // Titik lampu taman (garden spike) dari jaringan taman
  const gardens = input.gardens ?? [];
  let gardenIdx = 0;
  for (const g of gardens) {
    if (g.areaM2 < 1.2) continue;
    const count = g.areaM2 >= 8 ? 2 : 1;
    const box = boundingBox(g.polygon);
    for (let i = 0; i < count; i++) {
      gardenIdx += 1;
      const frac = count === 1 ? 0.5 : i === 0 ? 0.3 : 0.7;
      const p = clampInsideRoom(
        { id: g.id, name: g.label, fungsi: "teras", level: g.level, polygon: g.polygon, wet: false },
        { x: box.x + box.w * frac, y: box.y + box.h * frac },
        0.1,
      );
      const spec = LIGHTING_SPECS.garden_spike;
      lighting.push({
        id: `L-garden-${gardenIdx}`,
        roomName: g.label,
        level: g.level,
        x: round2(p.x),
        y: round2(p.y),
        type: "garden_spike",
        lumen: spec.lumen,
        watt: spec.watt,
        circuitId: `L${g.level}-TAMAN`,
        targetLux: 60,
        roomLuxAchieved: 60,
        note: `Garden spike — ${g.kind}`,
      });
    }
  }

  return { lighting, luxSummary };
}

function pickPrimaryDoor(room: Room, openings: readonly Opening[]): Opening | undefined {
  const doors = openings.filter((o) => isDoorOpening(o) && openingRoomIds(o).includes(room.id));
  if (!doors.length) return undefined;
  const interior = doors.filter((o) => !o.toExterior && o.wall !== "luar");
  const candidates = interior.length ? interior : doors;
  return [...candidates].sort((a, b) => (b.width ?? 0.9) - (a.width ?? 0.9) || a.id.localeCompare(b.id))[0];
}

function resolveLatchPosition(
  room: Room,
  door: Opening | undefined,
  walls: readonly WallSegment[],
): { p: Pt; side: "latch" | "wall"; doorOpeningId?: string } {
  if (!door) {
    return { p: pointOnRoomWall(room, 0, 0.18, 0.15), side: "wall" };
  }
  let p = door.latchSide ?? computeLatchSidePoint(door, room, walls) ?? pointOnRoomWall(room, 0, 0.2, 0.15);
  const swing = doorSwingPolygon(door, room, walls);
  if (swing && pointInPolygon(p, swing)) {
    // Geser menjauh dari busur ayunan sepanjang dinding (ke sisi gagang lebih jauh)
    const c = roomCentroid(room);
    const dx = p.x - c.x;
    const dy = p.y - c.y;
    const len = Math.hypot(dx, dy) || 1;
    p = clampInsideRoom(room, { x: p.x + (dx / len) * 0.3, y: p.y + (dy / len) * 0.3 });
  }
  return { p, side: "latch", doorOpeningId: door.id };
}

function controlsGroupCount(roomLights: readonly LightingPoint[]): number {
  return new Set(roomLights.map((l) => l.type)).size;
}

function switchTypeForGroups(groups: number): SwitchType {
  if (groups <= 1) return "single";
  if (groups === 2) return "double";
  return "triple";
}

export function planSwitches(input: MepPlanInput & { lighting: readonly LightingPoint[] }): SwitchPoint[] {
  const openings = input.openings ?? [];
  const walls = input.walls ?? [];
  const furniture = input.furniture ?? [];
  const switches: SwitchPoint[] = [];
  let seq = 0;
  const nextId = () => `S-${(seq += 1)}`;

  const sortedRooms = [...input.rooms].sort((a, b) => a.level - b.level || a.id.localeCompare(b.id));
  for (const room of sortedRooms) {
    const roomLights = input.lighting.filter((l) => l.roomId === room.id);
    if (!roomLights.length) continue;
    const door = pickPrimaryDoor(room, openings);
    const latch = resolveLatchPosition(room, door, walls);
    const baseType = switchTypeForGroups(controlsGroupCount(roomLights));

    if (room.fungsi === "tangga") {
      // Saklar hotel 2-arah: bawah & atas tangga
      const pairId = `hotel_stair_${room.level}_${room.id}`;
      const controls = roomLights.map((l) => l.id);
      const maxLevel = sortedRooms.reduce((max, candidate) => Math.max(max, candidate.level), room.level);
      switches.push({
        id: nextId(),
        roomId: room.id,
        level: room.level,
        x: latch.p.x,
        y: latch.p.y,
        type: "hotel_2way",
        controls,
        doorOpeningId: latch.doorOpeningId,
        side: latch.side,
        distanceFromOpeningM: latch.doorOpeningId ? 0.2 : 0.25,
        hotelPairId: pairId,
        note: "Saklar hotel tangga (bawah)",
      });
      const upper = pointOnRoomWall(room, 1, 0.82, 0.2);
      switches.push({
        id: nextId(),
        roomId: room.id,
        level: Math.min(room.level + 1, maxLevel),
        x: upper.x,
        y: upper.y,
        type: "hotel_2way",
        controls,
        side: "wall",
        distanceFromOpeningM: 0.25,
        hotelPairId: pairId,
        note: "Saklar hotel tangga (atas)",
      });
      continue;
    }

    if (room.fungsi === "kamar_utama") {
      const pairId = `hotel_master_${room.id}`;
      const controls = roomLights.map((l) => l.id);
      switches.push({
        id: nextId(),
        roomId: room.id,
        level: room.level,
        x: latch.p.x,
        y: latch.p.y,
        type: "hotel_2way",
        controls,
        doorOpeningId: latch.doorOpeningId,
        side: latch.side,
        distanceFromOpeningM: latch.doorOpeningId ? 0.2 : 0.25,
        hotelPairId: pairId,
        note: "Saklar hotel kamar utama (dekat pintu)",
      });
      const bed = findFurniture(furniture, room.id, /kasur|bed/i);
      const bedSide = bed
        ? clampInsideRoom(room, { x: bed.x + (bed.w / 2 + 0.3), y: bed.y })
        : pointOnRoomWall(room, 2, 0.5, 0.25);
      switches.push({
        id: nextId(),
        roomId: room.id,
        level: room.level,
        x: bedSide.x,
        y: bedSide.y,
        type: "hotel_2way",
        controls,
        side: "wall",
        distanceFromOpeningM: 0.25,
        hotelPairId: pairId,
        note: "Saklar hotel kamar utama (sisi nakas ranjang)",
      });
      continue;
    }

    switches.push({
      id: nextId(),
      roomId: room.id,
      level: room.level,
      x: latch.p.x,
      y: latch.p.y,
      type: baseType,
      controls: roomLights.map((l) => l.id),
      doorOpeningId: latch.doorOpeningId,
      side: latch.side,
      distanceFromOpeningM: latch.doorOpeningId ? 0.2 : 0.25,
      ...(latch.side === "latch" ? { note: "Di sisi gagang pintu (latch-side), 20 cm dari kusen" } : { note: "Dinding ruang (tanpa pintu)" }),
    });
  }

  // Saklar lampu taman terdekat (dipasang pada dinding teras/ruang terdekat)
  const gardenLights = input.lighting.filter((l) => l.type === "garden_spike");
  if (gardenLights.length) {
    const hostRoom =
      sortedRooms.find((r) => r.fungsi === "teras") ?? sortedRooms.find((r) => r.fungsi === "ruang_tamu") ?? sortedRooms[0];
    if (hostRoom) {
      switches.push({
        id: nextId(),
        roomId: hostRoom.id,
        level: hostRoom.level,
        x: pointOnRoomWall(hostRoom, 1, 0.5, 0.15).x,
        y: pointOnRoomWall(hostRoom, 1, 0.5, 0.15).y,
        type: "single",
        controls: gardenLights.map((l) => l.id),
        side: "wall",
        distanceFromOpeningM: 0.25,
        note: "Saklar lampu taman",
      });
    }
  }
  return switches;
}

export function planLightingAndSwitches(input: MepPlanInput): LightingPlanResult {
  const seeded: MepPlanInput & { rand?: () => number } = {
    ...input,
    rand: mulberry32((((input.seed ?? 1) * 7919 + 17) >>> 0) || 1),
  };
  const { lighting, luxSummary } = planLighting(seeded);
  const switches = planSwitches({ ...input, lighting });
  return { lighting, switches, luxSummary };
}
