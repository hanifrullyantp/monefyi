import type { FurnitureItem, Pt, Room } from "../data/types";
import { computeLatchSidePoint, isDoorOpening, openingRoomIds } from "../architecture/openingsAndBioclimatic";
import { centroid, polygonArea, round2 } from "../geometry/polygon";
import {
  clampInsideRoom,
  distanceM,
  findFurniture,
  pointOnRoomWall,
  roomCentroid,
  standardBreakerA,
} from "./geometryUtils";
import type {
  CircuitGroup,
  ElectricalResult,
  LightingPoint,
  LuxSummaryRow,
  McbPanel,
  MepPlanInput,
  OutletType,
  PowerOutlet,
  SwitchPoint,
} from "./types";

/* ============================================================================
 * Perencanaan Kelistrikan, Stopkontak & Panel MCB
 * ========================================================================== */

export interface OutletSpec {
  heightCm: number;
  watt: number;
  waterproof: boolean;
  circuit: "general" | "kitchen" | "ac" | "special";
}

export const OUTLET_SPECS: Record<OutletType, OutletSpec> = {
  wall_general: { heightCm: 30, watt: 200, waterproof: false, circuit: "general" },
  tv_data: { heightCm: 115, watt: 300, waterproof: false, circuit: "general" },
  kitchen_counter: { heightCm: 110, watt: 1200, waterproof: false, circuit: "kitchen" },
  fridge: { heightCm: 30, watt: 150, waterproof: false, circuit: "kitchen" },
  cooker_hood: { heightCm: 200, watt: 400, waterproof: false, circuit: "kitchen" },
  washing_machine: { heightCm: 120, watt: 600, waterproof: true, circuit: "special" },
  ac: { heightCm: 240, watt: 900, waterproof: false, circuit: "ac" },
  water_heater: { heightCm: 180, watt: 800, waterproof: true, circuit: "special" },
  pump: { heightCm: 30, watt: 200, waterproof: true, circuit: "special" },
  waterproof: { heightCm: 30, watt: 200, waterproof: true, circuit: "general" },
};

const RECOMMENDED_VA = [2200, 3500, 5500, 7700, 11000, 15400];
const CABLE_SPEC = {
  lighting: "NYM 3×1.5 mm²",
  general: "NYM 3×2.5 mm²",
  special: "NYM 3×2.5 mm²",
} as const;

interface PlannedOutlet {
  type: OutletType;
  prefer?: Pt;
  note?: string;
}

function planOutletsForRoom(
  room: Room,
  furniture: readonly FurnitureItem[],
  isMainBath: boolean,
): PlannedOutlet[] {
  const items: PlannedOutlet[] = [];
  const bedOutletPoints = (): Pt[] => {
    const bed = findFurniture(furniture, room.id, /kasur|bed/i);
    if (!bed) return [];
    const half = bed.w / 2 + 0.28;
    return [
      clampInsideRoom(room, { x: bed.x - half, y: bed.y }),
      clampInsideRoom(room, { x: bed.x + half, y: bed.y }),
    ];
  };
  switch (room.fungsi) {
    case "kamar_utama":
    case "kamar_tidur": {
      const bedPts = bedOutletPoints();
      items.push({ type: "wall_general", prefer: bedPts[0], note: "Sisi nakas tempat tidur" });
      items.push({ type: "wall_general", prefer: bedPts[1], note: "Sisi nakas tempat tidur" });
      items.push({ type: "tv_data", note: "Dinding fokus TV/data" });
      items.push({ type: "ac", note: "Titik AC dinding tinggi" });
      break;
    }
    case "ruang_keluarga": {
      items.push({ type: "wall_general" }, { type: "wall_general" });
      items.push({ type: "tv_data", note: "Dinding fokus TV/entertainment" });
      items.push({ type: "ac", note: "Titik AC ruang keluarga" });
      break;
    }
    case "ruang_tamu":
      items.push({ type: "wall_general" }, { type: "wall_general" });
      break;
    case "ruang_makan":
      items.push({ type: "wall_general" }, { type: "wall_general" });
      break;
    case "dapur":
      items.push(
        { type: "kitchen_counter", note: "Rice cooker/blender" },
        { type: "kitchen_counter", note: "Microwave/air fryer" },
        { type: "kitchen_counter", note: "Cadangan counter" },
        { type: "fridge", note: "Kulkas" },
        { type: "cooker_hood", note: "Cooker hood / kompor listrik" },
      );
      break;
    case "kamar_mandi": {
      if (isMainBath) items.push({ type: "water_heater", note: "Water heater KM utama" });
      items.push({ type: "waterproof", note: "Stopkontak IP44 area basah" });
      break;
    }
    case "cuci":
      items.push({ type: "washing_machine", note: "Mesin cuci" }, { type: "waterproof", note: "Area basah cuci" });
      break;
    case "teras":
    case "carport":
      items.push({ type: "waterproof", note: "Stopkontak IP55 luar" });
      break;
    case "kerja":
      items.push({ type: "wall_general" }, { type: "wall_general" }, { type: "tv_data", note: "Meja kerja/data" });
      if (polygonArea(room.polygon) >= 8) items.push({ type: "ac" });
      break;
    case "koridor":
    case "tangga":
    case "gudang":
      items.push({ type: "wall_general" });
      break;
  }
  return items;
}

function circuitKeyFor(room: Room, type: OutletType): string {
  const spec = OUTLET_SPECS[type];
  if (spec.circuit === "kitchen") return `L${room.level}-DAPUR`;
  if (spec.circuit === "ac") return `L${room.level}-AC`;
  if (spec.circuit === "special") return `L${room.level}-KHUSUS`;
  return `L${room.level}-UMUM`;
}

function circuitMeta(id: string): { label: string; circuitType: CircuitGroup["circuitType"] } {
  if (id.endsWith("-PEN")) return { label: `Penerangan Lantai ${id.slice(1, 2)}`, circuitType: "lighting" };
  if (id.endsWith("-TAMAN")) return { label: `Penerangan Taman`, circuitType: "lighting" };
  if (id.endsWith("-UMUM")) return { label: `Stopkontak Umum Lantai ${id.slice(1, 2)}`, circuitType: "general" };
  if (id.endsWith("-DAPUR")) return { label: `Stopkontak Dapur Lantai ${id.slice(1, 2)}`, circuitType: "general" };
  if (id.endsWith("-AC")) return { label: `Sirkuit AC Lantai ${id.slice(1, 2)}`, circuitType: "special" };
  return { label: `Sirkuit Khusus Lantai ${id.slice(1, 2)}`, circuitType: "special" };
}

export function planElectrical(
  input: MepPlanInput & { lighting: readonly LightingPoint[]; switches: readonly SwitchPoint[]; luxSummary: readonly LuxSummaryRow[] },
): ElectricalResult {
  const furniture = input.furniture ?? [];
  const openings = input.openings ?? [];
  const walls = input.walls ?? [];
  const sortedRooms = [...input.rooms].sort((a, b) => a.level - b.level || a.id.localeCompare(b.id));
  const baseLevel = sortedRooms.length ? Math.min(...sortedRooms.map((r) => r.level)) : 0;
  const outlets: PowerOutlet[] = [];
  let outletSeq = 0;

  // KM utama: kamar mandi pertama (lantai terendah)
  const mainBath = sortedRooms.find((r) => r.fungsi === "kamar_mandi");

  for (const room of sortedRooms) {
    const planned = planOutletsForRoom(room, furniture, room.id === mainBath?.id);
    let edgeIdx = 0;
    planned.forEach((p, i) => {
      const spec = OUTLET_SPECS[p.type];
      let pos: Pt;
      if (p.prefer) {
        pos = p.prefer;
      } else {
        pos = pointOnRoomWall(room, edgeIdx + i + 1, 0.35 + ((i * 0.17) % 0.5), 0.18);
      }
      if (!p.prefer) edgeIdx += 1;
      outletSeq += 1;
      outlets.push({
        id: `O-${outletSeq}`,
        roomId: room.id,
        level: room.level,
        x: round2(pos.x),
        y: round2(pos.y),
        type: p.type,
        heightCm: spec.heightCm,
        watt: spec.watt,
        circuitId: circuitKeyFor(room, p.type),
        waterproof: spec.waterproof,
        ...(p.note ? { note: p.note } : {}),
      });
    });
  }

  // Stopkontak pompa air (dekat sumber air / halaman depan)
  const hostRoom = sortedRooms.find((r) => r.fungsi === "teras") ?? sortedRooms.find((r) => r.fungsi === "carport") ?? sortedRooms[0];
  if (hostRoom) {
    const pumpPos = pointOnRoomWall(hostRoom, 0, 0.8, 0.2);
    const spec = OUTLET_SPECS.pump;
    outlets.push({
      id: `O-${(outletSeq += 1)}`,
      roomId: hostRoom.id,
      level: hostRoom.level,
      x: pumpPos.x,
      y: pumpPos.y,
      type: "pump",
      heightCm: spec.heightCm,
      watt: spec.watt,
      circuitId: `L${hostRoom.level}-KHUSUS`,
      waterproof: true,
      note: "Pompa air / booster (dekat sumber air)",
    });
  }

  // Kelompokkan sirkuit (gabungan titik lampu + stopkontak)
  interface CircuitAcc {
    id: string;
    level: number;
    va: number;
    label: string;
    circuitType: CircuitGroup["circuitType"];
    points: Pt[];
  }
  const circuitMap = new Map<string, CircuitAcc>();
  const ensureCircuit = (id: string, level: number): CircuitAcc => {
    let acc = circuitMap.get(id);
    if (!acc) {
      const meta = circuitMeta(id);
      acc = { id, level, va: 0, label: meta.label, circuitType: meta.circuitType, points: [] };
      circuitMap.set(id, acc);
    }
    return acc;
  };
  for (const l of input.lighting) {
    const acc = ensureCircuit(l.circuitId, l.level);
    acc.va += l.watt;
    acc.points.push({ x: l.x, y: l.y });
  }
  for (const o of outlets) {
    const acc = ensureCircuit(o.circuitId, o.level);
    acc.va += o.watt;
    acc.points.push({ x: o.x, y: o.y });
  }
  const circuits: CircuitGroup[] = [...circuitMap.values()]
    .sort((a, b) => a.level - b.level || a.id.localeCompare(b.id))
    .map((c) => ({
      id: c.id,
      label: c.label,
      level: c.level,
      va: c.va,
      breakerA: standardBreakerA(c.va),
      circuitType: c.circuitType,
      cableSpec: CABLE_SPEC[c.circuitType],
    }));

  // Panel MCB utama dekat pintu masuk + sub-panel lantai 2
  const entry = openings.find((o) => o.isEntry && isDoorOpening(o));
  const entryRoom =
    (entry ? openingRoomIds(entry).map((id) => sortedRooms.find((r) => r.id === id)).find(Boolean) : undefined) ??
    sortedRooms.find((r) => r.fungsi === "ruang_tamu") ??
    sortedRooms[0];
  let panelPos: Pt = entryRoom ? roomCentroid(entryRoom) : { x: 0.5, y: 0.5 };
  if (entryRoom) {
    const latch = entry ? entry.latchSide ?? computeLatchSidePoint(entry, entryRoom, walls) : null;
    if (latch) {
      const c = roomCentroid(entryRoom);
      const dx = c.x - latch.x;
      const dy = c.y - latch.y;
      const len = Math.hypot(dx, dy) || 1;
      panelPos = clampInsideRoom(entryRoom, { x: latch.x + (dx / len) * 0.45, y: latch.y + (dy / len) * 0.45 });
    } else {
      panelPos = pointOnRoomWall(entryRoom, 0, 0.5, 0.25);
    }
  }
  const panels: McbPanel[] = [
    {
      id: "MCB-MAIN-L1",
      level: baseLevel,
      x: round2(panelPos.x),
      y: round2(panelPos.y),
      label: "Panel Utama MCB + Grounding",
      mainBreakerA: 0,
      circuitIds: [],
    },
  ];
  const l2Rooms = sortedRooms.filter((r) => r.level > baseLevel);
  if (l2Rooms.length) {
    const subHost = l2Rooms.find((r) => r.fungsi === "tangga") ?? l2Rooms.find((r) => r.fungsi === "koridor") ?? l2Rooms[0];
    const sp = pointOnRoomWall(subHost, 1, 0.5, 0.25);
    panels.push({
      id: "MCB-SUB-L2",
      level: baseLevel + 1,
      x: sp.x,
      y: sp.y,
      label: "Sub-Panel Lantai 2",
      mainBreakerA: 0,
      circuitIds: [],
    });
  }
  let feederM = 0;
  for (const panel of panels) {
    const panelCircuits = circuits.filter((c) => (panel.level === baseLevel ? c.level <= baseLevel : c.level >= panel.level));
    panel.circuitIds = panelCircuits.map((c) => c.id);
    const panelVa = panelCircuits.reduce((s, c) => {
      const acc = circuitMap.get(c.id)!;
      return s + acc.va;
    }, 0);
    panel.mainBreakerA = standardBreakerA(panelVa);
    for (const c of panelCircuits) {
      const acc = circuitMap.get(c.id)!;
      if (!acc.points.length) continue;
      const cx = acc.points.reduce((s, p) => s + p.x, 0) / acc.points.length;
      const cy = acc.points.reduce((s, p) => s + p.y, 0) / acc.points.length;
      feederM += distanceM({ x: panel.x, y: panel.y }, { x: cx, y: cy }) * 1.15 + 2;
    }
  }
  feederM = round2(feederM);
  const cableBranchM = round2(
    input.lighting.length * 5 + input.switches.length * 4 + outlets.length * 5,
  );
  const totalVa = Math.round(
    input.lighting.reduce((s, l) => s + l.watt, 0) + outlets.reduce((s, o) => s + o.watt, 0),
  );
  const recommendedVa = RECOMMENDED_VA.find((v) => v >= totalVa * 1.15) ?? Math.ceil((totalVa * 1.15) / 1000) * 1000;

  return {
    lighting: [...input.lighting],
    switches: [...input.switches],
    outlets,
    panels,
    circuits,
    luxSummary: [...input.luxSummary],
    totalVa,
    recommendedVa,
    cableBranchM,
    feederM,
    conduitM: round2(feederM * 1.05),
    pointCount: input.lighting.length + input.switches.length + outlets.length,
  };
}

export function centroidOfRoom(room: Room): Pt {
  const c = centroid(room.polygon);
  return { x: round2(c.x), y: round2(c.y) };
}
