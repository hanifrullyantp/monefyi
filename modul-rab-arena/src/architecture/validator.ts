import type {
  FurnitureItem,
  LayoutBrief,
  Level,
  Opening,
  Pt,
  Room,
  RoomFunction,
  WallSegment,
} from "../data/types";
import {
  boundingBox,
  overlapAreaConcave,
  polygonArea,
  polygonEdges,
  rectToPolygon,
  round2,
  sharedEdgeLength,
  type Polygon,
} from "../geometry/polygon";
import { ARCHITECTURAL_STANDARDS } from "./standards";
import {
  computeDoorSwingGeometry,
  extractWallSegments,
  findHostWallForOpening,
  type SetbacksConfig,
} from "./wallsAndOpenings";

export type FloorPlanViolationCode =
  | "overlap"
  | "outside_footprint"
  | "min_kamar_utama"
  | "min_kamar_anak"
  | "min_kamar_mandi"
  | "min_dapur"
  | "min_carport"
  | "corridor_too_narrow"
  | "unreachable"
  | "bedroom_passthrough"
  | "bedroom_via_kitchen"
  | "km_opens_to_dining_kitchen"
  | "km_wall_adjacent_dining_kitchen"
  | "circulation_too_high"
  | "opening_detached_from_wall"
  | "door_too_close_to_corner"
  | "door_width_invalid"
  | "door_swing_overlap"
  | "door_swing_hits_wall"
  | "door_swing_hits_furniture"
  | "window_below_10pct"
  | "bathroom_no_ventilation"
  | "window_on_neighbor_boundary";

export interface FloorPlanViolation {
  code: FloorPlanViolationCode;
  severity: "error" | "warning";
  level: number;
  roomIds: string[];
  openingIds?: string[];
  wallId?: string;
  message: string;
  suggestion: string;
}

export interface FloorPlanValidationInput {
  rooms: readonly Room[];
  levels: readonly Level[];
  openings?: readonly Opening[];
  furniture?: readonly FurnitureItem[];
  walls?: readonly WallSegment[];
  brief?: Partial<LayoutBrief> & { carportCars?: 0 | 1 | 2 };
  setbacks?: SetbacksConfig;
}

export interface FloorPlanValidationResult {
  passedHard: boolean;
  errorCount: number;
  warningCount: number;
  violations: FloorPlanViolation[];
  metrics: {
    doorSwingCollisions: number;
    doorFurnitureCollisions: number;
    doorWallCollisions: number;
    doorCornerViolations: number;
    detachedOpenings: number;
    windowRatioViolations: number;
    bathroomVentViolations: number;
    crossVentilationOk: boolean;
  };
}

const BEDROOM_FUNCS = new Set<RoomFunction>(["kamar_utama", "kamar_tidur"]);
const CORRIDOR_FUNCS = new Set<RoomFunction>(["koridor"]);

function isDoor(op: Opening): boolean {
  return op.type === "pintu" || op.type === "pintu_geser" || op.kind === "pintu" || op.kind === "door";
}

function isWindow(op: Opening): boolean {
  return op.type === "jendela" || op.type === "bouvenlight" || op.kind === "jendela" || op.kind === "window";
}

function distPt(a: Pt, b: Pt): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function touchesFront(poly: Polygon, fpMinY: number, tol = 0.06): boolean {
  for (const e of polygonEdges(poly)) {
    if (Math.abs(e.a.y - fpMinY) <= tol && Math.abs(e.b.y - fpMinY) <= tol && Math.abs(e.b.x - e.a.x) >= 0.8) {
      return true;
    }
  }
  return false;
}

function edgeOrientationKey(w: WallSegment): string {
  const dx = Math.abs(w.b.x - w.a.x);
  const dy = Math.abs(w.b.y - w.a.y);
  if (dx >= dy) {
    return Math.abs(w.a.y) < 0.1 ? "front" : "horiz-back";
  }
  return Math.abs(w.a.x) < 0.1 ? "left" : "right";
}

/**
 * Validator arsitektur & geometri terpadu:
 * memeriksa dimensi minimum, sirkulasi, keterikatan bukaan ke dinding, bebas tabrakan ayunan pintu 90°,
 * jarak ke sudut dinding ≥ 0,15 m, rasio jendela ≥ 10%, ventilasi silang, dan batas lahan tetangga.
 */
export function validateFloorPlan(input: FloorPlanValidationInput): FloorPlanValidationResult {
  const { rooms, levels, openings = [], furniture = [], brief, setbacks } = input;
  const walls = input.walls?.length ? input.walls : extractWallSegments(rooms, levels, { setbacks });
  const violations: FloorPlanViolation[] = [];

  let doorSwingCollisions = 0;
  let doorFurnitureCollisions = 0;
  let doorWallCollisions = 0;
  let doorCornerViolations = 0;
  let detachedOpenings = 0;
  let windowRatioViolations = 0;
  let bathroomVentViolations = 0;
  let totalCrossVentRooms = 0;
  let crossVentOkRooms = 0;

  const roomMap = new Map(rooms.map((r) => [r.id, r]));

  for (const lv of levels) {
    const lvRooms = rooms.filter((r) => (r.level ?? 0) === lv.index);
    const lvWalls = walls.filter((w) => w.level === lv.index);
    const lvOpenings = openings.filter((op) => (op.level ?? 0) === lv.index);
    const lvFurniture = furniture.filter((f) => (f.level ?? 0) === lv.index);
    const fp = lv.footprint.points;
    const fpBox = boundingBox(fp);

    // 1. Overlap & keluar footprint
    for (let i = 0; i < lvRooms.length; i++) {
      for (let j = i + 1; j < lvRooms.length; j++) {
        const ov = overlapAreaConcave(lvRooms[i].polygon, lvRooms[j].polygon);
        if (ov > 0.04) {
          violations.push({
            code: "overlap",
            severity: "error",
            level: lv.index,
            roomIds: [lvRooms[i].id, lvRooms[j].id],
            message: `L${lv.index + 1}: ${lvRooms[i].name} dan ${lvRooms[j].name} bertumpuk ${ov.toFixed(2)} m².`,
            suggestion: "Geser atau perkecil salah satu ruangan agar tidak bertumpuk.",
          });
        }
      }

      const r = lvRooms[i];
      const area = polygonArea(r.polygon);
      if (fp.length >= 3) {
        const inside = overlapAreaConcave(r.polygon, fp);
        if (area - inside > 0.04) {
          violations.push({
            code: "outside_footprint",
            severity: "error",
            level: lv.index,
            roomIds: [r.id],
            message: `L${lv.index + 1}: ${r.name} keluar dari batas bangunan (${(area - inside).toFixed(2)} m²).`,
            suggestion: `Tarik ${r.name} masuk ke dalam batas footprint lantai.`,
          });
        }
      }

      // 2. Dimensi minimum standar arsitek
      const box = boundingBox(r.polygon);
      const shortSide = Math.min(box.w, box.h);
      if (r.fungsi === "kamar_utama" && (area + 0.01 < 9.0 || shortSide + 0.01 < 2.7)) {
        violations.push({
          code: "min_kamar_utama",
          severity: "error",
          level: lv.index,
          roomIds: [r.id],
          message: `${r.name} (${area.toFixed(1)} m², sisi ${shortSide.toFixed(2)} m) kurang dari minimum 9,0 m² & sisi 2,7 m.`,
          suggestion: `Perbesar ${r.name} hingga minimal 2,7 × 3,4 m (≥ 9,0 m²).`,
        });
      } else if (r.fungsi === "kamar_tidur" && (area + 0.01 < 7.2 || shortSide + 0.01 < 2.4)) {
        violations.push({
          code: "min_kamar_anak",
          severity: "error",
          level: lv.index,
          roomIds: [r.id],
          message: `${r.name} (${area.toFixed(1)} m², sisi ${shortSide.toFixed(2)} m) kurang dari minimum 7,2 m² & sisi 2,4 m.`,
          suggestion: `Perbesar ${r.name} hingga minimal 2,4 × 3,0 m (≥ 7,2 m²).`,
        });
      } else if (r.fungsi === "kamar_mandi" && (area + 0.01 < 3.0 || shortSide + 0.01 < 1.2)) {
        violations.push({
          code: "min_kamar_mandi",
          severity: "error",
          level: lv.index,
          roomIds: [r.id],
          message: `${r.name} (${area.toFixed(1)} m², sisi ${shortSide.toFixed(2)} m) di bawah rekomendasi 3,0 m² & sisi 1,2 m.`,
          suggestion: `Perbesar ${r.name} minimal menjadi 1,5 × 2,0 m (3,0 m²).`,
        });
      } else if (r.fungsi === "dapur" && (area + 0.01 < 4.5 || shortSide + 0.01 < 1.5)) {
        violations.push({
          code: "min_dapur",
          severity: "error",
          level: lv.index,
          roomIds: [r.id],
          message: `${r.name} (${area.toFixed(1)} m², sisi ${shortSide.toFixed(2)} m) kurang dari minimum 4,5 m² & sisi 1,5 m.`,
          suggestion: `Lebarkan ${r.name} minimal 1,5 m dengan luas ≥ 4,5 m².`,
        });
      } else if (CORRIDOR_FUNCS.has(r.fungsi) && shortSide + 0.01 < 0.9) {
        violations.push({
          code: "corridor_too_narrow",
          severity: "error",
          level: lv.index,
          roomIds: [r.id],
          message: `${r.name} lebar ${shortSide.toFixed(2)} m terlalu sempit (< 0,90 m).`,
          suggestion: "Lebarkan koridor menjadi 0,90–1,20 m agar sirkulasi lancar.",
        });
      } else if (r.fungsi === "carport") {
        const cars = brief?.carportCars ?? 1;
        const reqArea = cars >= 2 ? 25.0 : 12.5;
        const reqW = cars >= 2 ? 5.0 : 2.5;
        if (area + 0.05 < reqArea || box.w + 0.05 < reqW || box.h + 0.05 < 5.0) {
          violations.push({
            code: "min_carport",
            severity: "error",
            level: lv.index,
            roomIds: [r.id],
            message: `${r.name} (${area.toFixed(1)} m², ${box.w.toFixed(1)}×${box.h.toFixed(1)} m) kurang untuk ${cars} mobil (butuh ≥ ${reqW.toFixed(1)}×5,0 m = ${reqArea.toFixed(1)} m²).`,
            suggestion: `Perluas carport menjadi minimal ${reqW.toFixed(1)} × 5,0 m.`,
          });
        }
      }
    }

    // 3. Validasi dinding & bukaan
    const lvDoors = lvOpenings.filter(isDoor);
    const lvWindows = lvOpenings.filter(isWindow);
    const swingEntries: Array<{ op: Opening; poly: Polygon; targetRoom: Room | undefined }> = [];

    for (const op of lvOpenings) {
      if (!op.wallSegment) {
        detachedOpenings++;
        violations.push({
          code: "opening_detached_from_wall",
          severity: "error",
          level: lv.index,
          roomIds: op.roomIds ?? [],
          openingIds: [op.id],
          message: `Bukaan ${op.id} tidak memiliki segmen dinding valid.`,
          suggestion: "Pasang ulang bukaan menempel pada salah satu ruas dinding.",
        });
        continue;
      }

      const hostWall = findHostWallForOpening(op, lvWalls);
      if (!hostWall) {
        detachedOpenings++;
        violations.push({
          code: "opening_detached_from_wall",
          severity: "error",
          level: lv.index,
          roomIds: op.roomIds ?? [],
          openingIds: [op.id],
          message: `Bukaan ${op.id} jatuh di sambungan sudut atau di luar ruas dinding mana pun.`,
          suggestion: "Geser bukaan agar seluruh kusen berada pada satu segmen dinding yang rata.",
        });
      } else {
        const dStart = Math.min(
          distPt({ x: op.wallSegment.x1, y: op.wallSegment.y1 }, hostWall.a),
          distPt({ x: op.wallSegment.x2, y: op.wallSegment.y2 }, hostWall.a),
        );
        const dEnd = Math.min(
          distPt({ x: op.wallSegment.x1, y: op.wallSegment.y1 }, hostWall.b),
          distPt({ x: op.wallSegment.x2, y: op.wallSegment.y2 }, hostWall.b),
        );
        if (isDoor(op) && hostWall.length >= op.width + 0.3 && Math.min(dStart, dEnd) + 1e-3 < 0.15) {
          doorCornerViolations++;
          violations.push({
            code: "door_too_close_to_corner",
            severity: "error",
            level: lv.index,
            roomIds: op.roomIds ?? hostWall.roomIds,
            openingIds: [op.id],
            wallId: hostWall.id,
            message: `Pintu ${op.id} berjarak ${Math.min(dStart, dEnd).toFixed(2)} m dari sudut dinding (< 0,15 m).`,
            suggestion: "Geser pintu minimal 15 cm dari sudut dinding agar kusen bisa terpasang rapi.",
          });
        }

        if (isWindow(op) && hostWall.neighborBoundary) {
          violations.push({
            code: "window_on_neighbor_boundary",
            severity: "warning",
            level: lv.index,
            roomIds: op.roomIds ?? hostWall.roomIds,
            openingIds: [op.id],
            wallId: hostWall.id,
            message: `Jendela ${op.id} berada di sisi batas lahan tetangga (setback < 1,5 m).`,
            suggestion: "Pindahkan jendela ke dinding menghadap halaman/void atau gunakan glassblock/boven atas.",
          });
        }
      }

      if (isDoor(op)) {
        const ids = op.roomIds ?? [];
        const ra = ids[0] ? roomMap.get(ids[0]) : undefined;
        const rb = ids[1] ? roomMap.get(ids[1]) : undefined;

        // Validasi lebar pintu
        const hasKm = ra?.fungsi === "kamar_mandi" || rb?.fungsi === "kamar_mandi" || ra?.fungsi === "cuci" || rb?.fungsi === "cuci";
        const isMain = Boolean(op.isEntry) || ra?.fungsi === "teras" || rb?.fungsi === "teras";
        const minW = isMain ? 0.85 : hasKm ? 0.7 : 0.8;
        if (op.width + 1e-3 < minW) {
          violations.push({
            code: "door_width_invalid",
            severity: "warning",
            level: lv.index,
            roomIds: ids,
            openingIds: [op.id],
            message: `Lebar pintu ${op.id} (${op.width.toFixed(2)} m) di bawah standar ${minW.toFixed(2)} m.`,
            suggestion: `Perlebar kusen pintu menjadi ≥ ${minW.toFixed(2)} m.`,
          });
        }

        // Larangan KM ke ruang makan/dapur & kamar tidur ke dapur
        if (ra && rb) {
          const fnSet = new Set<RoomFunction>([ra.fungsi, rb.fungsi]);
          if (fnSet.has("kamar_mandi") && (fnSet.has("ruang_makan") || fnSet.has("dapur"))) {
            violations.push({
              code: "km_opens_to_dining_kitchen",
              severity: "error",
              level: lv.index,
              roomIds: [ra.id, rb.id],
              openingIds: [op.id],
              message: `Pintu ${ra.name} membuka langsung ke ${rb.name} (melanggar higienitas & privasi).`,
              suggestion: "Arahkan pintu kamar mandi ke koridor atau ruang transisi lain.",
            });
          }
          if ((fnSet.has("kamar_utama") || fnSet.has("kamar_tidur")) && fnSet.has("dapur")) {
            violations.push({
              code: "bedroom_via_kitchen",
              severity: "error",
              level: lv.index,
              roomIds: [ra.id, rb.id],
              openingIds: [op.id],
              message: `Kamar tidur (${ra.name}/${rb.name}) diakses langsung lewat dapur.`,
              suggestion: "Hubungkan kamar tidur ke koridor atau ruang keluarga.",
            });
          }
        }

        const swingGeom = computeDoorSwingGeometry(op, rooms);
        if (swingGeom) {
          const targetId = op.swingRoomId ?? op.roomIds?.[0] ?? op.roomId ?? "";
          const targetRoom = roomMap.get(targetId);
          swingEntries.push({ op, poly: swingGeom.swingPolygon, targetRoom });

          if (targetRoom) {
            const swingArea = polygonArea(swingGeom.swingPolygon);
            const insideTarget = overlapAreaConcave(swingGeom.swingPolygon, targetRoom.polygon);
            if (swingArea - insideTarget > 0.05) {
              doorWallCollisions++;
              violations.push({
                code: "door_swing_hits_wall",
                severity: "error",
                level: lv.index,
                roomIds: [targetRoom.id],
                openingIds: [op.id],
                message: `Ayunan pintu ${op.id} keluar batas/menabrak dinding ${targetRoom.name}.`,
                suggestion: "Balik ujung engsel, arah ayunan, atau gunakan pintu geser.",
              });
            }
          }

          for (const f of lvFurniture) {
            if (targetRoom && f.roomId !== targetRoom.id) continue;
            const fPoly = rectToPolygon({ x: f.x, y: f.y, w: f.w, h: f.d });
            if (overlapAreaConcave(swingGeom.swingPolygon, fPoly) > 0.02) {
              doorFurnitureCollisions++;
              violations.push({
                code: "door_swing_hits_furniture",
                severity: "error",
                level: lv.index,
                roomIds: targetRoom ? [targetRoom.id] : op.roomIds ?? [],
                openingIds: [op.id],
                message: `Ayunan pintu ${op.id} menabrak perabot (${f.kind}).`,
                suggestion: "Geser pintu di sepanjang dinding atau geser posisi perabot minimal 75 cm dari pintu.",
              });
            }
          }
        }
      }
    }

    // Tabrakan ayunan pintu vs pintu lain
    for (let i = 0; i < swingEntries.length; i++) {
      for (let j = i + 1; j < swingEntries.length; j++) {
        const ov = overlapAreaConcave(swingEntries[i].poly, swingEntries[j].poly);
        if (ov > 0.02) {
          doorSwingCollisions++;
          violations.push({
            code: "door_swing_overlap",
            severity: "error",
            level: lv.index,
            roomIds: [
              ...(swingEntries[i].op.roomIds ?? []),
              ...(swingEntries[j].op.roomIds ?? []),
            ],
            openingIds: [swingEntries[i].op.id, swingEntries[j].op.id],
            message: `Ayunan pintu ${swingEntries[i].op.id} dan ${swingEntries[j].op.id} saling bertabrakan (${ov.toFixed(2)} m²).`,
            suggestion: "Geser posisi salah satu pintu, balik arah engsel, atau ganti dengan pintu geser.",
          });
        }
      }
    }

    // 4. Graf keterjangkauan & passthrough kamar tidur
    const adj = new Map<string, Set<string>>();
    for (const r of lvRooms) adj.set(r.id, new Set());
    const entryRoomIds: string[] = [];
    for (const d of lvDoors) {
      const ids = (d.roomIds ?? []).filter((id) => roomMap.has(id));
      if (ids.length >= 2) {
        adj.get(ids[0])?.add(ids[1]);
        adj.get(ids[1])?.add(ids[0]);
      } else if (ids.length === 1 && (d.isEntry || d.toExterior)) {
        entryRoomIds.push(ids[0]);
      }
    }
    if (entryRoomIds.length === 0) {
      if (lv.index === 0) {
        for (const r of lvRooms) {
          if ((r.fungsi === "teras" || r.fungsi === "ruang_tamu") && touchesFront(r.polygon, fpBox.y)) {
            entryRoomIds.push(r.id);
          }
        }
      } else {
        for (const r of lvRooms) {
          if (r.fungsi === "tangga") entryRoomIds.push(r.id);
        }
      }
    }

    if (lvDoors.length > 0 && entryRoomIds.length > 0) {
      const visit = (blockBed: boolean) => {
        const seen = new Set<string>(entryRoomIds);
        const q = [...entryRoomIds];
        let head = 0;
        while (head < q.length) {
          const cur = q[head++];
          const r = roomMap.get(cur);
          if (blockBed && r && BEDROOM_FUNCS.has(r.fungsi)) continue;
          for (const nxt of adj.get(cur) ?? []) {
            if (!seen.has(nxt)) {
              seen.add(nxt);
              q.push(nxt);
            }
          }
        }
        return seen;
      };
      const allVis = visit(false);
      const noBedVis = visit(true);
      for (const r of lvRooms) {
        if (r.fungsi === "carport" && lv.index === 0) continue;
        if (!allVis.has(r.id)) {
          violations.push({
            code: "unreachable",
            severity: "error",
            level: lv.index,
            roomIds: [r.id],
            message: `L${lv.index + 1}: ${r.name} tidak terjangkau dari pintu masuk/tangga.`,
            suggestion: `Tambahkan pintu yang menghubungkan ${r.name} ke ruang sirkulasi/keluarga.`,
          });
        } else if (!noBedVis.has(r.id) && r.fungsi !== "kamar_mandi") {
          violations.push({
            code: "bedroom_passthrough",
            severity: "error",
            level: lv.index,
            roomIds: [r.id],
            message: `L${lv.index + 1}: Akses ke ${r.name} melewati kamar tidur lain.`,
            suggestion: "Hubungkan kamar ini melalui koridor atau ruang keluarga.",
          });
        }
      }
    }

    // 5. Cek jendela ≥ 10%, ventilasi silang, & bouvenlight KM
    for (const r of lvRooms) {
      const roomWins = lvWindows.filter((w) => (w.roomIds ?? (w.roomId ? [w.roomId] : [])).includes(r.id));
      if (r.fungsi === "kamar_mandi") {
        const hasExt = fp.length >= 3 && sharedEdgeLength(r.polygon, fp) >= 0.4;
        if (roomWins.length === 0 && !hasExt) {
          bathroomVentViolations++;
          violations.push({
            code: "bathroom_no_ventilation",
            severity: "warning",
            level: lv.index,
            roomIds: [r.id],
            message: `${r.name} tidak memiliki bouvenlight atau dinding luar untuk ventilasi.`,
            suggestion: "Berikan bukaan bouvenlight ke luar/void atau tambahkan exhaust fan ducting.",
          });
        }
        continue;
      }

      if (r.fungsi === "kamar_utama" || r.fungsi === "kamar_tidur" || r.fungsi === "ruang_tamu" || r.fungsi === "ruang_keluarga") {
        const area = polygonArea(r.polygon);
        const winArea = roomWins.reduce((s, w) => s + w.width * (w.height ?? 1.2), 0);
        if (lvOpenings.length > 0 && winArea + 1e-3 < area * ARCHITECTURAL_STANDARDS.daylightAndVentilation.windowMinFloorRatio.min) {
          windowRatioViolations++;
          violations.push({
            code: "window_below_10pct",
            severity: "error",
            level: lv.index,
            roomIds: [r.id],
            message: `${r.name}: luas jendela ${winArea.toFixed(2)} m² di bawah 10% luas lantai (${(area * 0.1).toFixed(2)} m²).`,
            suggestion: `Tambahkan atau perlebar jendela pada dinding luar ${r.name}.`,
          });
        }

        // Cek potensi ventilasi silang (≥ 2 sisi orientasi luar atau 1 jendela + pintu ke ruang berjendela)
        totalCrossVentRooms++;
        const extWallsRoom = lvWalls.filter((w) => w.kind === "exterior" && w.roomIds[0] === r.id);
        const orientations = new Set(extWallsRoom.map(edgeOrientationKey));
        if (orientations.size >= 2 || (roomWins.length >= 1 && adj.get(r.id)?.size)) {
          crossVentOkRooms++;
        }
      }
    }

    // 6. Cek dinding KM dilarang menempel >= 0,40 m dengan ruang_makan / dapur
    const lvKms = lvRooms.filter((r) => r.fungsi === "kamar_mandi");
    const lvKitchenDining = lvRooms.filter((r) => r.fungsi === "ruang_makan" || r.fungsi === "dapur");
    for (const km of lvKms) {
      for (const kd of lvKitchenDining) {
        if (sharedEdgeLength(km.polygon, kd.polygon) >= 0.4) {
          violations.push({
            code: "km_wall_adjacent_dining_kitchen",
            severity: "error",
            level: lv.index,
            roomIds: [km.id, kd.id],
            message: `L${lv.index + 1}: Dinding ${km.name} menempel langsung ke ${kd.name}.`,
            suggestion: "Pisahkan kamar mandi dari dapur/ruang makan dengan koridor atau ruang transisi.",
          });
        }
      }
    }
  }

  // Rasio sirkulasi koridor (luas koridor / luas bangunan)
  const circArea = rooms
    .filter((r) => r.fungsi === "koridor")
    .reduce((s, r) => s + polygonArea(r.polygon), 0);
  const enclosedArea = rooms
    .filter((r) => r.fungsi !== "carport" && r.fungsi !== "teras")
    .reduce((s, r) => s + polygonArea(r.polygon), 0);
  if (enclosedArea > 0 && circArea / enclosedArea > 0.15) {
    violations.push({
      code: "circulation_too_high",
      severity: "warning",
      level: 0,
      roomIds: rooms.filter((r) => r.fungsi === "koridor").map((r) => r.id),
      message: `Luas sirkulasi (${round2((circArea / enclosedArea) * 100)}%) melebihi 15% luas ruang tertutup.`,
      suggestion: "Kompakkan panjang koridor agar efisiensi ruang terjaga.",
    });
  }

  const errorCount = violations.filter((v) => v.severity === "error").length;
  const warningCount = violations.filter((v) => v.severity === "warning").length;

  return {
    passedHard: errorCount === 0,
    errorCount,
    warningCount,
    violations,
    metrics: {
      doorSwingCollisions,
      doorFurnitureCollisions,
      doorWallCollisions,
      doorCornerViolations,
      detachedOpenings,
      windowRatioViolations,
      bathroomVentViolations,
      crossVentilationOk: totalCrossVentRooms === 0 || crossVentOkRooms / totalCrossVentRooms >= 0.8,
    },
  };
}
