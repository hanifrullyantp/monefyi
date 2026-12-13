import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import type { CompromiseOption, FurnitureItem, LayoutAlternative, LayoutBrief, Opening, Pt, Room } from "../src/data/types";
import { DENAH_FIXTURES, type DenahFixture } from "../src/architecture/fixtures/denahFixtures";
import { evaluateLayout } from "../src/architecture/evaluate";
import { generateFurnitureForLayout } from "../src/architecture/furniture";
import { searchArchitecturalLayouts } from "../src/architecture/search";
import { solveFloorPlanV2, type FloorPlanSolveResultV2 } from "../src/architecture/solverV2";
import { computeDoorSwingGeometry } from "../src/architecture/wallsAndOpenings";
import { computeAxisDimensions, computeRoomLabelLayouts, verifyLabelPlacements } from "../src/viz3d/labelLayout";
import {
  boundingBox,
  centroid,
  ensureCCW,
  overlapAreaConcave,
  pointInPolygon,
  polygonArea,
  rectToPolygon,
  round2,
  sharedEdges,
  type Polygon,
} from "../src/geometry/polygon";

const stageIdx = process.argv.indexOf("--stage");
const stageVal = stageIdx >= 0 ? process.argv[stageIdx + 1] : undefined;
const STAGE: "A" | "B" | "C" = stageVal === "B" ? "B" : stageVal === "C" ? "C" : "A";
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");
const OUT_DIR = path.join(REPO_ROOT, "docs/audit/denah-v2");
const SVG_DIR_NAME = STAGE === "C" ? "stage-c-golden-svg" : STAGE === "B" ? "stage-b-svg" : "before-svg";
const SVG_DIR = path.join(OUT_DIR, SVG_DIR_NAME);

interface StrictViolation {
  code: string;
  level: number;
  roomIds: string[];
  message: string;
}

interface CandidateAudit {
  index: number;
  typology: string;
  label: string;
  totalArea: number;
  footprintPointsL1: number;
  roomCount: number;
  hasCorridor: boolean;
  circulationRatioPct: number;
  carportArea: number;
  kamarUtamaMinArea: number | null;
  kamarTidurMinArea: number | null;
  kamarMandiMinArea: number | null;
  dapurMinArea: number | null;
  doorCount: number;
  windowCount: number;
  doorSwingCollisions: number;
  doorFurnitureCollisions: number;
  doorCornerOrJunctionIssues: number;
  windowBelow10PctRooms: number;
  clippedLabelCount: number;
  labelFurnitureOverlapCount: number;
  violations: StrictViolation[];
  passedStrict: boolean;
}

interface FixtureBaselineReport {
  id: string;
  title: string;
  category: "feasible" | "infeasible";
  expectedInfeasibleReason?: string;
  requested: {
    area: number;
    floors: number;
    bedrooms: number;
    bathrooms: number;
    carportCars: number;
    hasPool: boolean;
    isHook: boolean;
    desiredShape: string;
    lotWidthM: number;
    lotDepthM: number;
  };
  elapsedMs: number;
  candidateCount: number;
  feasibleFlag: boolean;
  feasibilityReasons: string[];
  compromiseOptions?: CompromiseOption[];
  allThreeInvalidStrict: boolean;
  uniqueFootprintShapes: number;
  briefIgnoredFlags: string[];
  primary: CandidateAudit;
  candidates: CandidateAudit[];
  svgFile: string;
}

function distPt(a: Pt, b: Pt): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function pointOnSegmentDist(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-9) return distPt(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function computeDoorSwingPolygon(op: Opening, rooms: readonly Room[]): Polygon | null {
  return computeDoorSwingGeometry(op, rooms)?.swingPolygon ?? null;
}

function auditCandidate(
  alt: LayoutAlternative,
  idx: number,
  fixture: DenahFixture,
): CandidateAudit {
  const rooms = alt.rooms;
  const levels = alt.levels;
  const openings = alt.openings ?? [];
  const furniture = alt.furniture ?? generateFurnitureForLayout(rooms, openings);
  const baseEval = evaluateLayout(alt, fixture.brief);
  const violations: StrictViolation[] = [];

  for (const h of baseEval.hard) {
    violations.push({
      code: `eval:${h.code}`,
      level: h.level,
      roomIds: h.roomIds,
      message: h.message,
    });
  }

  // 1. Target dimensi minimum arsitek (ATURAN keras dari brief target)
  let kamarUtamaMinArea: number | null = null;
  let kamarTidurMinArea: number | null = null;
  let kamarMandiMinArea: number | null = null;
  let dapurMinArea: number | null = null;
  let carportArea = 0;

  for (const r of rooms) {
    const area = round2(polygonArea(r.polygon));
    const box = boundingBox(r.polygon);
    const shortSide = round2(Math.min(box.w, box.h));
    const longSide = round2(Math.max(box.w, box.h));

    if (r.fungsi === "kamar_utama") {
      kamarUtamaMinArea = kamarUtamaMinArea === null ? area : Math.min(kamarUtamaMinArea, area);
      if (area < 9.0 || shortSide < 2.7) {
        violations.push({
          code: "min_kamar_utama",
          level: r.level,
          roomIds: [r.id],
          message: `${r.name}: ${area.toFixed(1)} m² (${shortSide.toFixed(2)}×${longSide.toFixed(2)} m) < target ≥ 9,0 m² & sisi ≥ 2,7 m`,
        });
      }
    } else if (r.fungsi === "kamar_tidur") {
      kamarTidurMinArea = kamarTidurMinArea === null ? area : Math.min(kamarTidurMinArea, area);
      if (area < 7.2 || shortSide < 2.4) {
        violations.push({
          code: "min_kamar_anak",
          level: r.level,
          roomIds: [r.id],
          message: `${r.name}: ${area.toFixed(1)} m² (${shortSide.toFixed(2)}×${longSide.toFixed(2)} m) < target ≥ 7,2 m² & sisi ≥ 2,4 m`,
        });
      }
    } else if (r.fungsi === "kamar_mandi") {
      kamarMandiMinArea = kamarMandiMinArea === null ? area : Math.min(kamarMandiMinArea, area);
      if (area < 3.0 || shortSide < 1.2) {
        violations.push({
          code: "min_kamar_mandi_3m2",
          level: r.level,
          roomIds: [r.id],
          message: `${r.name}: ${area.toFixed(1)} m² (${shortSide.toFixed(2)}×${longSide.toFixed(2)} m) < target ≥ 3,0 m² & sisi ≥ 1,2 m`,
        });
      }
    } else if (r.fungsi === "dapur") {
      dapurMinArea = dapurMinArea === null ? area : Math.min(dapurMinArea, area);
      if (area < 4.5 || shortSide < 1.5) {
        violations.push({
          code: "min_dapur",
          level: r.level,
          roomIds: [r.id],
          message: `${r.name}: ${area.toFixed(1)} m² (${shortSide.toFixed(2)}×${longSide.toFixed(2)} m) < target ≥ 4,5 m² & sisi ≥ 1,5 m`,
        });
      }
    } else if (r.fungsi === "carport") {
      carportArea = round2(carportArea + area);
    }
  }

  // Carport checks against extendedRequirements
  const cars = fixture.extendedRequirements.carportCars;
  const carportRooms = rooms.filter((r) => r.fungsi === "carport");
  if (cars === 0 && carportRooms.length > 0) {
    violations.push({
      code: "unexpected_carport",
      level: 0,
      roomIds: carportRooms.map((r) => r.id),
      message: `Brief tanpa carport (0 mobil), tetapi generator membuat carport (${carportArea.toFixed(1)} m²)`,
    });
  } else if (cars === 1) {
    if (carportRooms.length === 0) {
      violations.push({
        code: "missing_carport_1car",
        level: 0,
        roomIds: [],
        message: "Brief meminta 1 carport mobil (≥ 12,5 m²), tetapi tidak dibuat di denah",
      });
    } else {
      const cb = boundingBox(carportRooms[0].polygon);
      if (carportArea < 12.5 || Math.min(cb.w, cb.h) < 2.5 || Math.max(cb.w, cb.h) < 5.0) {
        violations.push({
          code: "carport_1car_too_small",
          level: 0,
          roomIds: [carportRooms[0].id],
          message: `Carport 1 mobil hanya ${carportArea.toFixed(1)} m² (${cb.w.toFixed(1)}×${cb.h.toFixed(1)} m) < 2,5×5,0 m (12,5 m²)`,
        });
      }
    }
  } else if (cars === 2) {
    if (carportRooms.length === 0) {
      violations.push({
        code: "missing_carport_2cars",
        level: 0,
        roomIds: [],
        message: "Brief meminta carport 2 mobil (≥ 25 m²), tetapi tidak dibuat di denah",
      });
    } else {
      const cb = boundingBox(carportRooms[0].polygon);
      if (carportArea < 25.0 || cb.w < 5.0 || cb.h < 5.0) {
        violations.push({
          code: "carport_2cars_too_small",
          level: 0,
          roomIds: [carportRooms[0].id],
          message: `Carport untuk 2 mobil hanya ${carportArea.toFixed(1)} m² (${cb.w.toFixed(1)}×${cb.h.toFixed(1)} m) < 25,0 m² (5,0×5,0 m)`,
        });
      }
    }
  }

  // 2. Sirkulasi & relasi pintu terlarang
  const roomMap = new Map(rooms.map((r) => [r.id, r]));
  const hasCorridor = rooms.some((r) => r.fungsi === "koridor");
  const doors = openings.filter((op) => op.type === "pintu" || op.type === "pintu_geser" || op.kind === "pintu");
  const windows = openings.filter((op) => op.type === "jendela" || op.type === "bouvenlight" || op.kind === "jendela");

  for (const d of doors) {
    const ids = d.roomIds ?? [];
    if (ids.length >= 2) {
      const ra = roomMap.get(ids[0]);
      const rb = roomMap.get(ids[1]);
      if (ra && rb) {
        const pair = new Set([ra.fungsi, rb.fungsi]);
        if (pair.has("kamar_mandi") && (pair.has("ruang_makan") || pair.has("dapur"))) {
          violations.push({
            code: "km_opens_to_dining_or_kitchen",
            level: ra.level,
            roomIds: [ra.id, rb.id],
            message: `${ra.name} membuka langsung ke ${rb.name}`,
          });
        }
        if ((pair.has("kamar_utama") || pair.has("kamar_tidur")) && pair.has("dapur")) {
          violations.push({
            code: "bedroom_via_kitchen",
            level: ra.level,
            roomIds: [ra.id, rb.id],
            message: `Kamar tidur (${ra.name}/${rb.name}) terhubung langsung ke dapur`,
          });
        }
      }
    }
  }

  // Cek kamar makan diakses -> kamar tidur (catatan arsitektur langsung dari screenshot)
  const kmAdjacentToDining = rooms.filter((r) => r.fungsi === "kamar_mandi").some((km) =>
    rooms.some(
      (o) =>
        o.level === km.level &&
        (o.fungsi === "ruang_makan" || o.fungsi === "dapur") &&
        sharedEdges(km.polygon, o.polygon).some((e) => e.length >= 0.4),
    ),
  );
  if (kmAdjacentToDining) {
    violations.push({
      code: "km_wall_adjacent_dining_kitchen",
      level: 0,
      roomIds: rooms.filter((r) => r.fungsi === "kamar_mandi").map((r) => r.id),
      message: "Dinding kamar mandi menempel langsung ke ruang makan/dapur",
    });
  }

  // 3. Geometri bukaan, jarak ke sudut dinding, dan tabrakan ayunan pintu
  let doorCornerOrJunctionIssues = 0;
  let doorSwingCollisions = 0;
  let doorFurnitureCollisions = 0;

  const swingPolys: { op: Opening; poly: Polygon }[] = [];

  for (const d of doors) {
    const seg = d.wallSegment;
    if (!seg) continue;
    const ids = d.roomIds ?? [];
    if (ids.length >= 2) {
      const ra = roomMap.get(ids[0]);
      const rb = roomMap.get(ids[1]);
      if (ra && rb) {
        const edges = sharedEdges(ra.polygon, rb.polygon);
        const matching = edges.find(
          (e) =>
            pointOnSegmentDist({ x: seg.x1, y: seg.y1 }, e.a, e.b) < 0.08 &&
            pointOnSegmentDist({ x: seg.x2, y: seg.y2 }, e.a, e.b) < 0.08,
        );
        if (!matching) {
          doorCornerOrJunctionIssues++;
          violations.push({
            code: "door_at_wall_junction_or_missing_wall",
            level: d.level ?? 0,
            roomIds: ids,
            message: `Pintu ${d.id} (${ra.name}↔${rb.name}) tidak jatuh pada satu segmen dinding bersama (lebar ${d.width.toFixed(2)} m)`,
          });
        } else {
          const dA = Math.min(distPt({ x: seg.x1, y: seg.y1 }, matching.a), distPt({ x: seg.x2, y: seg.y2 }, matching.a));
          const dB = Math.min(distPt({ x: seg.x1, y: seg.y1 }, matching.b), distPt({ x: seg.x2, y: seg.y2 }, matching.b));
          if (Math.min(dA, dB) < 0.15 - 1e-3) {
            doorCornerOrJunctionIssues++;
            violations.push({
              code: "door_too_close_to_corner",
              level: d.level ?? 0,
              roomIds: ids,
              message: `Pintu ${d.id} (${ra.name}↔${rb.name}) berjarak ${Math.min(dA, dB).toFixed(2)} m dari sudut (< 0,15 m)`,
            });
          }
        }
      }
    }

    const poly = computeDoorSwingPolygon(d, rooms);
    if (poly) swingPolys.push({ op: d, poly });
  }

  for (let i = 0; i < swingPolys.length; i++) {
    for (let j = i + 1; j < swingPolys.length; j++) {
      if ((swingPolys[i].op.level ?? 0) !== (swingPolys[j].op.level ?? 0)) continue;
      const ov = overlapAreaConcave(swingPolys[i].poly, swingPolys[j].poly);
      if (ov > 0.02) {
        doorSwingCollisions++;
        violations.push({
          code: "door_swing_overlap",
          level: swingPolys[i].op.level ?? 0,
          roomIds: [...(swingPolys[i].op.roomIds ?? []), ...(swingPolys[j].op.roomIds ?? [])],
          message: `Ayunan pintu ${swingPolys[i].op.id} & ${swingPolys[j].op.id} bertabrakan (${ov.toFixed(2)} m²)`,
        });
      }
    }

    const lv = swingPolys[i].op.level ?? 0;
    for (const f of furniture) {
      if ((f.level ?? 0) !== lv) continue;
      const fPoly = rectToPolygon({ x: f.x, y: f.y, w: f.w, h: f.d });
      const ov = overlapAreaConcave(swingPolys[i].poly, fPoly);
      if (ov > 0.02) {
        doorFurnitureCollisions++;
        violations.push({
          code: "door_swing_hits_furniture",
          level: lv,
          roomIds: swingPolys[i].op.roomIds ?? [f.roomId],
          message: `Ayunan pintu ${swingPolys[i].op.id} menabrak ${f.kind} (${ov.toFixed(2)} m²)`,
        });
      }
    }
  }

  // 4. Bukaan jendela ≥ 10% luas lantai untuk ruang tidur & tamu/keluarga
  let windowBelow10PctRooms = 0;
  for (const r of rooms) {
    if (r.fungsi !== "kamar_utama" && r.fungsi !== "kamar_tidur" && r.fungsi !== "ruang_tamu" && r.fungsi !== "ruang_keluarga") {
      continue;
    }
    const floorArea = polygonArea(r.polygon);
    const roomWinArea = windows
      .filter((w) => (w.roomIds ?? (w.roomId ? [w.roomId] : [])).includes(r.id))
      .reduce((s, w) => s + (w.width || 0.8) * (w.height ?? 1.2), 0);
    if (roomWinArea + 1e-3 < floorArea * 0.1) {
      windowBelow10PctRooms++;
      violations.push({
        code: "window_below_10pct",
        level: r.level,
        roomIds: [r.id],
        message: `${r.name}: luas jendela ${roomWinArea.toFixed(2)} m² < 10% luas lantai (${(floorArea * 0.1).toFixed(2)} m²)`,
      });
    }
  }

  // 5. Uji geometri label ruangan
  let clippedLabelCount = 0;
  let labelFurnitureOverlapCount = 0;
  if (STAGE === "B" || STAGE === "C") {
    for (const lv of levels) {
      const lvRooms = rooms.filter((r) => r.level === lv.index);
      const lvFurn = furniture.filter((f) => (f.level ?? 0) === lv.index);
      const lvOps = openings.filter((op) => (op.level ?? 0) === lv.index);
      const layouts = computeRoomLabelLayouts(lvRooms, lv.footprint.points, lvFurn, lvOps);
      const check = verifyLabelPlacements(layouts, lvRooms, lvFurn);
      clippedLabelCount += check.clippedCount;
      labelFurnitureOverlapCount += check.furnitureOverlapCount;
      if (check.clippedCount > 0) {
        violations.push({
          code: "label_clipped_or_outside",
          level: lv.index,
          roomIds: [],
          message: `L${lv.index + 1}: ${check.clippedCount} label terpotong`,
        });
      }
      if (check.furnitureOverlapCount > 0) {
        violations.push({
          code: "label_overlaps_furniture",
          level: lv.index,
          roomIds: [],
          message: `L${lv.index + 1}: ${check.furnitureOverlapCount} label menimpa perabot`,
        });
      }
    }
  } else {
    for (const r of rooms) {
      const c = centroid(r.polygon);
      const estW = Math.max(1.1, r.name.length * 0.19);
      const estH = 0.65;
      const labelRect = {
        x: round2(c.x - estW / 2),
        y: round2(c.y - 0.38),
        w: round2(estW),
        h: estH,
      };
      const labelPoly = rectToPolygon(labelRect);
      const labelArea = estW * estH;
      const insideRoom = overlapAreaConcave(labelPoly, r.polygon);
      if (labelArea - insideRoom > 0.05) {
        clippedLabelCount++;
        violations.push({
          code: "label_clipped_or_outside",
          level: r.level,
          roomIds: [r.id],
          message: `Label "${r.name}" keluar/terpotong batas ruangan`,
        });
      }
      for (const f of furniture) {
        if (f.roomId !== r.id) continue;
        const fPoly = rectToPolygon({ x: f.x, y: f.y, w: f.w, h: f.d });
        if (overlapAreaConcave(labelPoly, fPoly) > 0.03) {
          labelFurnitureOverlapCount++;
          violations.push({
            code: "label_overlaps_furniture",
            level: r.level,
            roomIds: [r.id],
            message: `Label "${r.name}" menimpa perabot (${f.kind})`,
          });
          break;
        }
      }
    }
  }

  const circulationRatioPct =
    STAGE === "C"
      ? (() => {
          const korArea = rooms
            .filter((r) => r.fungsi === "koridor")
            .reduce((s, r) => s + polygonArea(r.polygon), 0);
          const enclosedArea = rooms
            .filter((r) => r.fungsi !== "carport" && r.fungsi !== "teras")
            .reduce((s, r) => s + polygonArea(r.polygon), 0);
          return enclosedArea > 0 ? round2((korArea / enclosedArea) * 100) : 0;
        })()
      : round2(baseEval.circulationRatio * 100);
  if (circulationRatioPct > 15) {
    violations.push({
      code: "circulation_gt_15pct",
      level: 0,
      roomIds: [],
      message: `Rasio sirkulasi ${circulationRatioPct.toFixed(1)}% (> 15%)`,
    });
  }

  return {
    index: idx,
    typology: alt.typology,
    label: alt.label,
    totalArea: alt.area,
    footprintPointsL1: levels[0]?.footprint.points.length ?? 4,
    roomCount: rooms.length,
    hasCorridor,
    circulationRatioPct,
    carportArea,
    kamarUtamaMinArea,
    kamarTidurMinArea,
    kamarMandiMinArea,
    dapurMinArea,
    doorCount: doors.length,
    windowCount: windows.length,
    doorSwingCollisions,
    doorFurnitureCollisions,
    doorCornerOrJunctionIssues,
    windowBelow10PctRooms,
    clippedLabelCount,
    labelFurnitureOverlapCount,
    violations,
    passedStrict: violations.length === 0,
  };
}

function escapeXml(str: string): string {
  return str.replace(/[<>&'"]/g, (ch) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[ch] ?? ch));
}

function renderBeforeSvg(fixture: DenahFixture, alt: LayoutAlternative, audit: CandidateAudit): string {
  const scale = 36;
  const isV2Svg = STAGE === "B" || STAGE === "C";
  const pad = isV2Svg ? 68 : 34;
  const headerH = 54;
  const footerH = STAGE === "C" ? 64 : 44;
  const gap = isV2Svg ? 84 : 36;
  const roomColors = ["#E4F1E9", "#E6EEF8", "#F6EEDF", "#EEE9FA", "#FAE9F0", "#E2F0F1", "#F0F2E4", "#EDE7E1"];
  const openings = alt.openings ?? [];
  const furniture = alt.furniture ?? [];
  const outdoorFeatures = STAGE === "C" ? (alt.outdoorFeatures ?? []) : [];

  const levelBoxes = alt.levels.map((lv) => {
    const rawPts = lv.footprint.points.length ? lv.footprint.points : [{ x: 0, y: 0 }, { x: 8, y: 8 }];
    const extraPts = lv.index === 0 ? outdoorFeatures.flatMap((o) => o.polygon) : [];
    const b = boundingBox([...rawPts, ...extraPts]);
    return { lv, pts: rawPts, b, wPx: Math.max(180, b.w * scale), hPx: Math.max(180, b.h * scale) };
  });

  const tableW = STAGE === "C" ? 210 : 0;
  const totalW = Math.max(
    780,
    pad * 2 + levelBoxes.reduce((s, x) => s + x.wPx, 0) + Math.max(0, levelBoxes.length - 1) * gap + tableW,
  );
  const roomRowsH = STAGE === "C" ? alt.rooms.length * 16 + 44 : 0;
  const maxBodyH = Math.max(...levelBoxes.map((x) => x.hPx), roomRowsH, 240);
  const totalH = headerH + pad + maxBodyH + pad + footerH;
  const badIds = new Set(audit.violations.flatMap((v) => v.roomIds));

  let curX = pad;
  const body = levelBoxes
    .map(({ lv, pts, b }) => {
      const ox = curX;
      const oy = headerH + pad;
      curX += b.w * scale + gap;
      const tx = (x: number) => (x - b.x) * scale;
      const ty = (y: number) => (y - b.y) * scale;
      const lvRooms = alt.rooms.filter((r) => r.level === lv.index);
      const lvFurn = furniture.filter((f) => (f.level ?? 0) === lv.index);
      const lvOps = openings.filter((op) => (op.level ?? 0) === lv.index);
      const lvOutdoor = lv.index === 0 ? outdoorFeatures : [];

      const outdoorMarkup = lvOutdoor
        .map((feat) => {
          const fb = boundingBox(feat.polygon);
          const fPts = feat.polygon.map((p) => `${tx(p.x).toFixed(1)},${ty(p.y).toFixed(1)}`).join(" ");
          const isPool = feat.kind === "kolam_renang";
          return `<polygon points="${fPts}" fill="${isPool ? "#CFEAF7" : "#E5F2E9"}" stroke="${isPool ? "#0284C7" : "#16A34A"}" stroke-width="1.4" stroke-dasharray="${isPool ? "" : "4 2"}"/><text x="${tx(fb.x + fb.w / 2).toFixed(1)}" y="${ty(fb.y + fb.h / 2).toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-family="Arial, sans-serif" font-size="8.5" font-weight="700" fill="${isPool ? "#0369A1" : "#166534"}">${escapeXml(feat.label)}</text>`;
        })
        .join("");

      const roomsMarkup = lvRooms
        .map((r, ri) => {
          const isBad = badIds.has(r.id);
          const polyPts = r.polygon.map((p) => `${tx(p.x).toFixed(1)},${ty(p.y).toFixed(1)}`).join(" ");
          return `<polygon points="${polyPts}" fill="${isBad ? "#FDE8E8" : r.wet ? "#D9EAF2" : roomColors[ri % roomColors.length]}" stroke="${isBad ? "#DC2626" : "#5F6E67"}" stroke-width="${isBad ? 2.2 : 1.2}"/>`;
        })
        .join("");

      const furnMarkup = lvFurn
        .map((f) => {
          const cx = tx(f.x + f.w / 2);
          const cy = ty(f.y + f.d / 2);
          const fw = (f.rotation % 180 === 0 ? f.w : f.d) * scale;
          const fd = (f.rotation % 180 === 0 ? f.d : f.w) * scale;
          return `<g transform="translate(${cx.toFixed(1)},${cy.toFixed(1)}) rotate(${f.rotation})"><rect x="${(-fw / 2).toFixed(1)}" y="${(-fd / 2).toFixed(1)}" width="${fw.toFixed(1)}" height="${fd.toFixed(1)}" rx="2" fill="#FFFFFF" fill-opacity="0.88" stroke="#64748B" stroke-width="0.9"/></g>`;
        })
        .join("");

      const opMarkup = lvOps
        .map((op) => {
          if (!op.wallSegment) return "";
          const ax = tx(op.wallSegment.x1);
          const ay = ty(op.wallSegment.y1);
          const bx = tx(op.wallSegment.x2);
          const by = ty(op.wallSegment.y2);
          const len = Math.hypot(bx - ax, by - ay);
          if (len < 1) return "";
          if (op.type === "jendela" || op.type === "bouvenlight") {
            return `<line x1="${ax.toFixed(1)}" y1="${ay.toFixed(1)}" x2="${bx.toFixed(1)}" y2="${by.toFixed(1)}" stroke="#1D4ED8" stroke-width="2.5"/>`;
          }
          if (op.type === "pintu_geser" || op.swing === "none") {
            const mx = (ax + bx) / 2;
            const my = (ay + by) / 2;
            return `<g><line x1="${ax.toFixed(1)}" y1="${ay.toFixed(1)}" x2="${bx.toFixed(1)}" y2="${by.toFixed(1)}" stroke="#FFFFFF" stroke-width="4"/><line x1="${ax.toFixed(1)}" y1="${ay.toFixed(1)}" x2="${mx.toFixed(1)}" y2="${my.toFixed(1)}" stroke="#0F766E" stroke-width="1.8"/><line x1="${mx.toFixed(1)}" y1="${my.toFixed(1)}" x2="${bx.toFixed(1)}" y2="${by.toFixed(1)}" stroke="#0F766E" stroke-width="1.8" stroke-dasharray="2 1"/></g>`;
          }
          const geom = computeDoorSwingGeometry(op, lvRooms);
          if (!geom) return "";
          const hX = tx(geom.hinge.x);
          const hY = ty(geom.hinge.y);
          const lX = tx(geom.latchEnd.x);
          const lY = ty(geom.latchEnd.y);
          const tipX = tx(geom.leafTip.x);
          const tipY = ty(geom.leafTip.y);
          const sweep = geom.arcSweepFlag;
          return `<g><line x1="${ax.toFixed(1)}" y1="${ay.toFixed(1)}" x2="${bx.toFixed(1)}" y2="${by.toFixed(1)}" stroke="#FFFFFF" stroke-width="4"/><path d="M ${hX.toFixed(1)} ${hY.toFixed(1)} L ${lX.toFixed(1)} ${lY.toFixed(1)} A ${len.toFixed(1)} ${len.toFixed(1)} 0 0 ${sweep} ${tipX.toFixed(1)} ${tipY.toFixed(1)} Z" fill="#0F766E" fill-opacity="0.12"/><path d="M ${lX.toFixed(1)} ${lY.toFixed(1)} A ${len.toFixed(1)} ${len.toFixed(1)} 0 0 ${sweep} ${tipX.toFixed(1)} ${tipY.toFixed(1)}" fill="none" stroke="#0F766E" stroke-width="1" stroke-dasharray="3 2"/><line x1="${hX.toFixed(1)}" y1="${hY.toFixed(1)}" x2="${tipX.toFixed(1)}" y2="${tipY.toFixed(1)}" stroke="#0F766E" stroke-width="1.5"/></g>`;
        })
        .join("");

      const labelMarkup =
        isV2Svg
          ? computeRoomLabelLayouts(lvRooms, pts, lvFurn, lvOps)
            .map((lbl) => {
              const titlePx = Math.max(6.8, 10.5 * lbl.fontScale);
              const areaPx = Math.max(6.0, 8.2 * lbl.fontScale);
              const lineH = titlePx * 1.16;
              const lx = tx(lbl.x);
              const ly = ty(lbl.y);
              const topOff = -((lbl.lines.length - 1) * lineH + areaPx) / 2;
              const callout =
                lbl.mode === "callout" && lbl.anchor
                  ? `<circle cx="${tx(lbl.anchor.x).toFixed(1)}" cy="${ty(lbl.anchor.y).toFixed(1)}" r="2.2" fill="#157F5F"/><line x1="${tx(lbl.anchor.x).toFixed(1)}" y1="${ty(lbl.anchor.y).toFixed(1)}" x2="${lx.toFixed(1)}" y2="${ly.toFixed(1)}" stroke="#157F5F" stroke-width="0.9" stroke-dasharray="3 2"/><rect x="${(lx - (lbl.box.w * scale) / 2).toFixed(1)}" y="${(ly - (lbl.box.h * scale) / 2).toFixed(1)}" width="${(lbl.box.w * scale).toFixed(1)}" height="${(lbl.box.h * scale).toFixed(1)}" rx="3" fill="#FFFFFF" fill-opacity="0.96" stroke="#CBD5E1" stroke-width="0.9"/>`
                  : "";
              const linesSvg = lbl.lines
                .map(
                  (line, li) =>
                    `<text x="${lx.toFixed(1)}" y="${(ly + topOff + li * lineH).toFixed(1)}" text-anchor="middle" font-family="Arial, sans-serif" font-size="${titlePx.toFixed(1)}" font-weight="700" fill="#1E293B" stroke="#FFFFFF" stroke-width="2.2" paint-order="stroke">${escapeXml(line)}</text>`,
                )
                .join("");
              const areaSvg = `<text x="${lx.toFixed(1)}" y="${(ly + topOff + lbl.lines.length * lineH + 1).toFixed(1)}" text-anchor="middle" font-family="Arial, sans-serif" font-size="${areaPx.toFixed(1)}" fill="#475569" stroke="#FFFFFF" stroke-width="2" paint-order="stroke">${escapeXml(lbl.areaText)}</text>`;
              return `${callout}${linesSvg}${areaSvg}`;
            })
            .join("")
          : lvRooms
            .map((r) => {
              const c = centroid(r.polygon);
              const area = polygonArea(r.polygon);
              return `<text x="${tx(c.x).toFixed(1)}" y="${(ty(c.y) - 2).toFixed(1)}" text-anchor="middle" font-family="Arial, sans-serif" font-size="10.5" font-weight="700" fill="#1E293B" stroke="#FFFFFF" stroke-width="2.4" paint-order="stroke">${escapeXml(r.name)}</text><text x="${tx(c.x).toFixed(1)}" y="${(ty(c.y) + 10).toFixed(1)}" text-anchor="middle" font-family="Arial, sans-serif" font-size="8.5" fill="#475569" stroke="#FFFFFF" stroke-width="2" paint-order="stroke">${area.toFixed(1)} m²</text>`;
            })
            .join("");

      const dims = isV2Svg ? computeAxisDimensions(lvRooms, pts) : null;
      const axisMarkup = dims
        ? dims.xSpans
          .map((sp) => {
            const x0 = tx(sp.start);
            const x1 = tx(sp.end);
            const yD = b.h * scale + 16;
            return `<line x1="${x0.toFixed(1)}" y1="${yD}" x2="${x1.toFixed(1)}" y2="${yD}" stroke="#94A3B8" stroke-width="0.9"/><text x="${((x0 + x1) / 2).toFixed(1)}" y="${yD - 3}" text-anchor="middle" font-family="Arial" font-size="7.5" fill="#475569">${sp.label}</text>`;
          })
          .join("")
        : "";

      const roadHookMarkup =
        STAGE === "C" && lv.index === 0
          ? `<line x1="0" y1="${(b.h * scale + 30).toFixed(1)}" x2="${(b.w * scale).toFixed(1)}" y2="${(b.h * scale + 30).toFixed(1)}" stroke="#0F766E" stroke-width="1.2" stroke-dasharray="4 3"/><text x="${((b.w * scale) / 2).toFixed(1)}" y="${(b.h * scale + 41).toFixed(1)}" text-anchor="middle" font-family="Arial" font-size="8" font-weight="700" fill="#0F766E">MUKA JALAN${fixture.extendedRequirements.isHook ? " (HOOK 2 SISI)" : ""}</text>`
          : "";

      const fpPoly = pts.map((p) => `${tx(p.x).toFixed(1)},${ty(p.y).toFixed(1)}`).join(" ");
      return `<g transform="translate(${ox.toFixed(1)},${oy.toFixed(1)})">
        ${outdoorMarkup}
        <polygon points="${fpPoly}" fill="#FFFFFF" stroke="#0F172A" stroke-width="3.5" stroke-linejoin="round"/>
        ${roomsMarkup}
        ${furnMarkup}
        <polygon points="${fpPoly}" fill="none" stroke="#0F172A" stroke-width="3.2" stroke-linejoin="round"/>
        ${opMarkup}
        ${labelMarkup}
        ${axisMarkup}
        ${roadHookMarkup}
        <text x="0" y="-10" font-family="Arial, sans-serif" font-size="10" font-weight="700" fill="#334155">Lantai ${lv.index + 1} (${b.w.toFixed(1)}×${b.h.toFixed(1)} m)</text>
      </g>`;
    })
    .join("");

  const tableMarkup =
    STAGE === "C"
      ? (() => {
          const tx0 = totalW - tableW - pad + 18;
          const ty0 = headerH + pad;
          const rows = alt.rooms
            .map(
              (r, ri) =>
                `<text x="${tx0}" y="${ty0 + 22 + ri * 15}" font-family="Arial, sans-serif" font-size="8.5" fill="#1E293B">${ri + 1}. L${r.level + 1} ${escapeXml(r.name)} — ${polygonArea(r.polygon).toFixed(1)} m²</text>`,
            )
            .join("");
          return `<g><rect x="${tx0 - 8}" y="${ty0 - 4}" width="${tableW - 6}" height="${alt.rooms.length * 15 + 34}" rx="6" fill="#FFFFFF" stroke="#CBD5E1"/><text x="${tx0}" y="${ty0 + 10}" font-family="Arial, sans-serif" font-size="9" font-weight="700" fill="#064E3B">Tabel Luas Ruang (${alt.rooms.length})</text>${rows}</g>`;
        })()
      : "";

  const footerText = `Pelanggaran ketat: ${audit.violations.length} | Sirkulasi koridor: ${audit.circulationRatioPct.toFixed(1)}% | Ayunan tabrak: ${audit.doorSwingCollisions} pintu, ${audit.doorFurnitureCollisions} perabot | Sudut/Sambungan: ${audit.doorCornerOrJunctionIssues} | Label potong/timpa: ${audit.clippedLabelCount}/${audit.labelFurnitureOverlapCount}`;
  const noteLine =
    STAGE === "C" && alt.architectNotes?.length
      ? `Catatan arsitek: ${alt.architectNotes.slice(0, 2).join(" ")}`
      : `Contoh temuan tersisa: ${audit.violations[0]?.message ?? "Tidak ada pelanggaran"}`;

  const stageTitle =
    STAGE === "C" ? "TAHAP C (SOLVER ARSITEK)" : STAGE === "B" ? "TAHAP B (BUKAAN + LABEL)" : "SEBELUM";

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${totalH}" width="${totalW}" height="${totalH}">
  <rect width="${totalW}" height="${totalH}" fill="#F8FAF9"/>
  <rect x="0" y="0" width="${totalW}" height="${headerH}" fill="${isV2Svg ? "#064E3B" : "#0F172A"}"/>
  <text x="${pad}" y="22" font-family="Arial, sans-serif" font-size="13" font-weight="700" fill="#FFFFFF">${stageTitle} · ${escapeXml(fixture.title)}</text>
  <text x="${pad}" y="40" font-family="Arial, sans-serif" font-size="10.5" fill="#CBD5E1">Seed ${fixture.brief.seed} · Tipologi ${escapeXml(alt.typology)} · Kategori: ${fixture.category.toUpperCase()} · Skor: ${alt.score.total}/100</text>
  ${body}
  ${tableMarkup}
  <rect x="0" y="${totalH - footerH}" width="${totalW}" height="${footerH}" fill="${audit.violations.length === 0 ? "#ECFDF5" : "#FEF2F2"}"/>
  <text x="${pad}" y="${totalH - footerH + 20}" font-family="Arial, sans-serif" font-size="10.5" font-weight="700" fill="${audit.violations.length === 0 ? "#065F46" : "#991B1B"}">${escapeXml(footerText)}</text>
  <text x="${pad}" y="${totalH - footerH + 38}" font-family="Arial, sans-serif" font-size="9.5" fill="#334155">${escapeXml(noteLine.slice(0, 150))}</text>
</svg>`;
}

function renderInfeasibleSvg(fixture: DenahFixture, v2: FloorPlanSolveResultV2): string {
  const w = 820;
  const h = 440;
  const reasonsSvg = v2.infeasibleReasons
    .slice(0, 6)
    .map(
      (r, idx) =>
        `<text x="48" y="${126 + idx * 20}" font-family="Arial, sans-serif" font-size="11" fill="#7F1D1D">• ${escapeXml(r.slice(0, 108))}</text>`,
    )
    .join("");
  const compsSvg = v2.compromiseOptions
    .slice(0, 4)
    .map(
      (c, idx) =>
        `<text x="48" y="${292 + idx * 24}" font-family="Arial, sans-serif" font-size="11" font-weight="700" fill="#065F46">${idx + 1}. ${escapeXml(c.label)}: <tspan font-weight="400" fill="#1E293B">${escapeXml(c.description.slice(0, 88))}</tspan></text>`,
    )
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
  <rect width="${w}" height="${h}" fill="#FFFDF9"/>
  <rect x="0" y="0" width="${w}" height="56" fill="#7C2D12"/>
  <text x="32" y="24" font-family="Arial, sans-serif" font-size="13" font-weight="700" fill="#FFFFFF">TAHAP C (PENOLAKAN JUJUR BRIEF MUSTAHIL) · ${escapeXml(fixture.title)}</text>
  <text x="32" y="42" font-family="Arial, sans-serif" font-size="10.5" fill="#FED7AA">Seed ${fixture.brief.seed} · Target: ${fixture.brief.area} m² (${fixture.brief.floors} lantai, ${fixture.brief.bedrooms} KT, ${fixture.brief.bathrooms} KM)</text>
  <rect x="32" y="76" width="${w - 64}" height="156" rx="8" fill="#FEF2F2" stroke="#FCA5A5" stroke-width="1.5"/>
  <text x="48" y="100" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="#991B1B">Alasan Penolakan (Tidak Menghasilkan Denah Buruk dalam Diam):</text>
  ${reasonsSvg}
  <rect x="32" y="246" width="${w - 64}" height="138" rx="8" fill="#ECFDF5" stroke="#6EE7B7" stroke-width="1.5"/>
  <text x="48" y="270" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="#065F46">Opsi Kompromi Terukur untuk Pengguna (${v2.compromiseOptions.length} opsi):</text>
  ${compsSvg}
  <rect x="0" y="${h - 38}" width="${w}" height="38" fill="#ECFDF5"/>
  <text x="32" y="${h - 15}" font-family="Arial, sans-serif" font-size="10.5" font-weight="700" fill="#065F46">Status Tahap C: DITOLAK JUJUR · 0 kandidat buruk ditampilkan · ${v2.compromiseOptions.length} opsi kompromi tersedia</text>
</svg>`;
}

async function main() {
  await mkdir(SVG_DIR, { recursive: true });
  const reports: FixtureBaselineReport[] = [];

  for (const fixture of DENAH_FIXTURES) {
    const t0 = performance.now();
    let alts: LayoutAlternative[];
    let v2Result: FloorPlanSolveResultV2 | null = null;
    if (STAGE === "C") {
      const v2Brief: LayoutBrief = {
        ...fixture.brief,
        carportCars: fixture.extendedRequirements.carportCars,
        hasPool: fixture.extendedRequirements.hasPool,
        isHook: fixture.extendedRequirements.isHook,
        roadSides: fixture.extendedRequirements.roadSides,
        desiredShape: fixture.extendedRequirements.desiredShape,
        setbacks: fixture.extendedRequirements.setbacks,
        strictV2: true,
      };
      v2Result = solveFloorPlanV2(v2Brief, 3);
      alts = v2Result.candidates;
    } else {
      alts = searchArchitecturalLayouts(fixture.brief, 3);
    }
    const elapsedMs = round2(performance.now() - t0);

    const svgName = `${fixture.id}.svg`;
    if (STAGE === "C" && v2Result && (!v2Result.feasible || alts.length === 0)) {
      await writeFile(path.join(SVG_DIR, svgName), renderInfeasibleSvg(fixture, v2Result), "utf8");
      const emptyAudit: CandidateAudit = {
        index: 0,
        typology: "ditolak",
        label: "Brief Tidak Layak",
        totalArea: 0,
        footprintPointsL1: 0,
        roomCount: 0,
        hasCorridor: false,
        circulationRatioPct: 0,
        carportArea: 0,
        kamarUtamaMinArea: null,
        kamarTidurMinArea: null,
        kamarMandiMinArea: null,
        dapurMinArea: null,
        doorCount: 0,
        windowCount: 0,
        doorSwingCollisions: 0,
        doorFurnitureCollisions: 0,
        doorCornerOrJunctionIssues: 0,
        windowBelow10PctRooms: 0,
        clippedLabelCount: 0,
        labelFurnitureOverlapCount: 0,
        violations: [],
        passedStrict: false,
      };
      reports.push({
        id: fixture.id,
        title: fixture.title,
        category: fixture.category,
        expectedInfeasibleReason: fixture.expectedInfeasibleReason,
        requested: {
          area: fixture.brief.area,
          floors: fixture.brief.floors,
          bedrooms: fixture.brief.bedrooms,
          bathrooms: fixture.brief.bathrooms,
          carportCars: fixture.extendedRequirements.carportCars,
          hasPool: Boolean(fixture.extendedRequirements.hasPool),
          isHook: Boolean(fixture.extendedRequirements.isHook),
          desiredShape: fixture.extendedRequirements.desiredShape ?? "bebas",
          lotWidthM: fixture.extendedRequirements.lotWidthM,
          lotDepthM: fixture.extendedRequirements.lotDepthM,
        },
        elapsedMs,
        candidateCount: 0,
        feasibleFlag: Boolean(v2Result.feasible && alts.length > 0),
        feasibilityReasons: v2Result.infeasibleReasons,
        compromiseOptions: v2Result.compromiseOptions,
        allThreeInvalidStrict: false,
        uniqueFootprintShapes: 0,
        briefIgnoredFlags: [],
        primary: emptyAudit,
        candidates: [],
        svgFile: `docs/audit/denah-v2/${SVG_DIR_NAME}/${svgName}`,
      });
      continue;
    }

    const audits = alts.map((alt, idx) => auditCandidate(alt, idx, fixture));
    const primaryAlt = alts[0];
    const primaryAudit = audits[0];

    const briefIgnoredFlags: string[] = [];
    if (fixture.extendedRequirements.carportCars === 2 && primaryAudit.carportArea < 25) {
      briefIgnoredFlags.push(`Carport 2 mobil diabaikan (hanya ${primaryAudit.carportArea.toFixed(1)} m²)`);
    }
    if (fixture.extendedRequirements.carportCars === 0 && primaryAudit.carportArea > 0) {
      briefIgnoredFlags.push(`Brief tanpa carport diabaikan (${primaryAudit.carportArea.toFixed(1)} m²)`);
    }
    if (
      fixture.extendedRequirements.hasPool &&
      !(STAGE === "C" && (primaryAlt.outdoorFeatures ?? []).some((o) => o.kind === "kolam_renang"))
    ) {
      briefIgnoredFlags.push("Permintaan kolam renang tidak direpresentasikan di program/model ruang");
    }
    if (
      fixture.extendedRequirements.isHook &&
      !(STAGE === "C" && (v2Result?.program.roadSides.length ?? 0) >= 2)
    ) {
      briefIgnoredFlags.push("Lahan hook (2 muka jalan) diabaikan — solver hanya memakai 1 roadDirection");
    }
    if (fixture.brief.typologyHint && primaryAlt.typology !== fixture.brief.typologyHint) {
      briefIgnoredFlags.push(`Tipologi diminta ${fixture.brief.typologyHint}, hasil ${primaryAlt.typology}`);
    }
    if (fixture.category === "infeasible" && primaryAlt.feasible !== false) {
      briefIgnoredFlags.push("Brief mustahil tidak ditolak sebagai tidak layak");
    }

    await writeFile(path.join(SVG_DIR, svgName), renderBeforeSvg(fixture, primaryAlt, primaryAudit), "utf8");

    const uniqueShapes = new Set(alts.map((a) => `${a.typology}-${a.levels[0]?.footprint.points.length ?? 4}`)).size;

    reports.push({
      id: fixture.id,
      title: fixture.title,
      category: fixture.category,
      expectedInfeasibleReason: fixture.expectedInfeasibleReason,
      requested: {
        area: fixture.brief.area,
        floors: fixture.brief.floors,
        bedrooms: fixture.brief.bedrooms,
        bathrooms: fixture.brief.bathrooms,
        carportCars: fixture.extendedRequirements.carportCars,
        hasPool: Boolean(fixture.extendedRequirements.hasPool),
        isHook: Boolean(fixture.extendedRequirements.isHook),
        desiredShape: fixture.extendedRequirements.desiredShape ?? "bebas",
        lotWidthM: fixture.extendedRequirements.lotWidthM,
        lotDepthM: fixture.extendedRequirements.lotDepthM,
      },
      elapsedMs,
      candidateCount: alts.length,
      feasibleFlag: Boolean(primaryAlt.feasible),
      feasibilityReasons: primaryAlt.feasibilityReasons ?? [],
      ...(STAGE === "C" && v2Result ? { compromiseOptions: v2Result.compromiseOptions } : {}),
      allThreeInvalidStrict: audits.every((a) => !a.passedStrict),
      uniqueFootprintShapes: uniqueShapes,
      briefIgnoredFlags,
      primary: primaryAudit,
      candidates: audits,
      svgFile: `docs/audit/denah-v2/${SVG_DIR_NAME}/${svgName}`,
    });
  }

  const feasibleReports = reports.filter((r) => r.category === "feasible");
  const infeasibleReports = reports.filter((r) => r.category === "infeasible");
  const summary = {
    generatedAt: new Date().toISOString(),
    stage: STAGE,
    totalFixtures: reports.length,
    feasibleFixtures: feasibleReports.length,
    infeasibleFixtures: infeasibleReports.length,
    feasibleStrictPassCount: feasibleReports.filter(
      (r) => (STAGE !== "C" || (r.candidateCount >= 3 && r.candidates.every((c) => c.passedStrict))) && r.primary.passedStrict,
    ).length,
    infeasibleRejectedCount: infeasibleReports.filter((r) => !r.feasibleFlag).length,
    allThreeInvalidStrictFixtures: reports.filter((r) => r.allThreeInvalidStrict).length,
    totalPrimaryViolations: reports.reduce((s, r) => s + r.primary.violations.length, 0),
    totalDoorSwingCollisions: reports.reduce((s, r) => s + r.primary.doorSwingCollisions, 0),
    totalDoorFurnitureCollisions: reports.reduce((s, r) => s + r.primary.doorFurnitureCollisions, 0),
    totalDoorCornerOrJunctionIssues: reports.reduce((s, r) => s + r.primary.doorCornerOrJunctionIssues, 0),
    totalWindowBelow10PctRooms: reports.reduce((s, r) => s + r.primary.windowBelow10PctRooms, 0),
    totalClippedLabels: reports.reduce((s, r) => s + r.primary.clippedLabelCount, 0),
    totalLabelFurnitureOverlaps: reports.reduce((s, r) => s + r.primary.labelFurnitureOverlapCount, 0),
    avgElapsedMs: round2(reports.reduce((s, r) => s + r.elapsedMs, 0) / Math.max(1, reports.length)),
  };

  const outJson =
    STAGE === "C" ? "stage-c-metrics.json" : STAGE === "B" ? "stage-b-metrics.json" : "before-metrics.json";
  await writeFile(
    path.join(OUT_DIR, outJson),
    JSON.stringify({ summary, reports }, null, 2),
    "utf8",
  );

  console.log("BASELINE SUMMARY:", JSON.stringify(summary));
  for (const r of reports) {
    console.log(
      `${r.id} [${r.category}] | cands=${r.candidateCount} feasible=${r.feasibleFlag} | ${r.elapsedMs}ms | strictViolations=${r.primary.violations.length} | all3Invalid=${r.allThreeInvalidStrict} | swingDoor=${r.primary.doorSwingCollisions} swingFurn=${r.primary.doorFurnitureCollisions} | lblClip=${r.primary.clippedLabelCount} lblFurn=${r.primary.labelFurnitureOverlapCount} | carport=${r.primary.carportArea}m2 | first=${r.primary.violations[0]?.message ?? "-"}`,
    );
  }
}

void main();

