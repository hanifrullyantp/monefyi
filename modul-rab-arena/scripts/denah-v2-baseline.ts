import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import type { FurnitureItem, LayoutAlternative, Opening, Pt, Room } from "../src/data/types";
import { DENAH_FIXTURES, type DenahFixture } from "../src/architecture/fixtures/denahFixtures";
import { evaluateLayout } from "../src/architecture/evaluate";
import { generateFurnitureForLayout } from "../src/architecture/furniture";
import { searchArchitecturalLayouts } from "../src/architecture/search";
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

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");
const OUT_DIR = path.join(REPO_ROOT, "docs/audit/denah-v2");
const SVG_DIR = path.join(OUT_DIR, "before-svg");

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
  if (!op.wallSegment || (op.type !== "pintu" && op.kind !== "pintu")) return null;
  if (op.swing === "none") return null;
  const { x1, y1, x2, y2 } = op.wallSegment;
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len < 0.2) return null;
  const ux = (x2 - x1) / len;
  const uy = (y2 - y1) / len;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const n1 = { x: -uy, y: ux };
  const n2 = { x: uy, y: -ux };
  const primaryId = op.roomIds?.[0] ?? op.roomId ?? "";
  const r0 = rooms.find((r) => r.id === primaryId);
  const inward =
    r0 && pointInPolygon({ x: mx + n1.x * 0.25, y: my + n1.y * 0.25 }, r0.polygon)
      ? n1
      : r0 && pointInPolygon({ x: mx + n2.x * 0.25, y: my + n2.y * 0.25 }, r0.polygon)
        ? n2
        : n1;
  const nx = op.swing === "out" ? -inward.x : inward.x;
  const ny = op.swing === "out" ? -inward.y : inward.y;

  const hinge = { x: x1, y: y1 };
  const pts: Pt[] = [hinge];
  const steps = 8;
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * (Math.PI / 2);
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    pts.push({
      x: round2(hinge.x + len * (ux * c + nx * s)),
      y: round2(hinge.y + len * (uy * c + ny * s)),
    });
  }
  return ensureCCW(pts);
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

  // 5. Uji geometri label ruangan (meniru PlanEditor.tsx: fontSize 0.32 m di centroid, + luas di bawah)
  let clippedLabelCount = 0;
  let labelFurnitureOverlapCount = 0;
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

  const circulationRatioPct = round2(baseEval.circulationRatio * 100);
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
  const pad = 34;
  const headerH = 54;
  const footerH = 44;
  const gap = 36;
  const roomColors = ["#E4F1E9", "#E6EEF8", "#F6EEDF", "#EEE9FA", "#FAE9F0", "#E2F0F1", "#F0F2E4", "#EDE7E1"];
  const openings = alt.openings ?? [];
  const furniture = alt.furniture ?? [];

  const levelBoxes = alt.levels.map((lv) => {
    const pts = lv.footprint.points.length ? lv.footprint.points : [{ x: 0, y: 0 }, { x: 8, y: 8 }];
    const b = boundingBox(pts);
    return { lv, pts, b, wPx: Math.max(180, b.w * scale), hPx: Math.max(180, b.h * scale) };
  });

  const totalW = Math.max(
    680,
    pad * 2 + levelBoxes.reduce((s, x) => s + x.wPx, 0) + Math.max(0, levelBoxes.length - 1) * gap,
  );
  const maxBodyH = Math.max(...levelBoxes.map((x) => x.hPx), 240);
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
          const ux = (bx - ax) / len;
          const uy = (by - ay) / len;
          const mx = (op.wallSegment.x1 + op.wallSegment.x2) / 2;
          const my = (op.wallSegment.y1 + op.wallSegment.y2) / 2;
          const n1 = { x: -uy, y: ux };
          const n2 = { x: uy, y: -ux };
          const r0 = lvRooms.find((r) => r.id === (op.roomIds?.[0] ?? op.roomId ?? ""));
          const inward = r0 && pointInPolygon({ x: mx + n1.x * 0.25, y: my + n1.y * 0.25 }, r0.polygon) ? n1 : n2;
          const nx = op.swing === "out" ? -inward.x : inward.x;
          const ny = op.swing === "out" ? -inward.y : inward.y;
          const lx = ax + nx * len;
          const ly = ay + ny * len;
          const sweep = ux * ny - uy * nx > 0 ? 1 : 0;
          return `<g><line x1="${ax.toFixed(1)}" y1="${ay.toFixed(1)}" x2="${bx.toFixed(1)}" y2="${by.toFixed(1)}" stroke="#FFFFFF" stroke-width="4"/><path d="M ${ax.toFixed(1)} ${ay.toFixed(1)} L ${bx.toFixed(1)} ${by.toFixed(1)} A ${len.toFixed(1)} ${len.toFixed(1)} 0 0 ${sweep} ${lx.toFixed(1)} ${ly.toFixed(1)} Z" fill="#0F766E" fill-opacity="0.12"/><path d="M ${bx.toFixed(1)} ${by.toFixed(1)} A ${len.toFixed(1)} ${len.toFixed(1)} 0 0 ${sweep} ${lx.toFixed(1)} ${ly.toFixed(1)}" fill="none" stroke="#0F766E" stroke-width="1" stroke-dasharray="3 2"/><line x1="${ax.toFixed(1)}" y1="${ay.toFixed(1)}" x2="${lx.toFixed(1)}" y2="${ly.toFixed(1)}" stroke="#0F766E" stroke-width="1.5"/></g>`;
        })
        .join("");

      // Meniru FloorPlanView.tsx & PlanEditor.tsx: label tetap di centroid tanpa collision avoidance
      const labelMarkup = lvRooms
        .map((r) => {
          const c = centroid(r.polygon);
          const area = polygonArea(r.polygon);
          return `<text x="${tx(c.x).toFixed(1)}" y="${(ty(c.y) - 2).toFixed(1)}" text-anchor="middle" font-family="Arial, sans-serif" font-size="10.5" font-weight="700" fill="#1E293B" stroke="#FFFFFF" stroke-width="2.4" paint-order="stroke">${escapeXml(r.name)}</text><text x="${tx(c.x).toFixed(1)}" y="${(ty(c.y) + 10).toFixed(1)}" text-anchor="middle" font-family="Arial, sans-serif" font-size="8.5" fill="#475569" stroke="#FFFFFF" stroke-width="2" paint-order="stroke">${area.toFixed(1)} m²</text>`;
        })
        .join("");

      const fpPoly = pts.map((p) => `${tx(p.x).toFixed(1)},${ty(p.y).toFixed(1)}`).join(" ");
      return `<g transform="translate(${ox.toFixed(1)},${oy.toFixed(1)})">
        <polygon points="${fpPoly}" fill="#FFFFFF" stroke="#0F172A" stroke-width="3.5" stroke-linejoin="round"/>
        ${roomsMarkup}
        ${furnMarkup}
        <polygon points="${fpPoly}" fill="none" stroke="#0F172A" stroke-width="3.2" stroke-linejoin="round"/>
        ${opMarkup}
        ${labelMarkup}
        <text x="0" y="-10" font-family="Arial, sans-serif" font-size="10" font-weight="700" fill="#334155">Lantai ${lv.index + 1} (${b.w.toFixed(1)}×${b.h.toFixed(1)} m)</text>
      </g>`;
    })
    .join("");

  const footerText = `Pelanggaran ketat: ${audit.violations.length} | Ayunan tabrak: ${audit.doorSwingCollisions} pintu, ${audit.doorFurnitureCollisions} perabot | Label terpotong/timpa: ${audit.clippedLabelCount}/${audit.labelFurnitureOverlapCount} | Carport: ${audit.carportArea.toFixed(1)} m²`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${totalH}" width="${totalW}" height="${totalH}">
  <rect width="${totalW}" height="${totalH}" fill="#F8FAF9"/>
  <rect x="0" y="0" width="${totalW}" height="${headerH}" fill="#0F172A"/>
  <text x="${pad}" y="22" font-family="Arial, sans-serif" font-size="13" font-weight="700" fill="#FFFFFF">SEBELUM · ${escapeXml(fixture.title)}</text>
  <text x="${pad}" y="40" font-family="Arial, sans-serif" font-size="10.5" fill="#CBD5E1">Seed ${fixture.brief.seed} · Tipologi ${escapeXml(alt.typology)} · Kategori: ${fixture.category.toUpperCase()} · Skor internal saat ini: ${alt.score.total}/100</text>
  ${body}
  <rect x="0" y="${totalH - footerH}" width="${totalW}" height="${footerH}" fill="#FEF2F2"/>
  <text x="${pad}" y="${totalH - 24}" font-family="Arial, sans-serif" font-size="10.5" font-weight="700" fill="#991B1B">${escapeXml(footerText)}</text>
  <text x="${pad}" y="${totalH - 9}" font-family="Arial, sans-serif" font-size="9.5" fill="#7F1D1D">Contoh temuan: ${escapeXml(audit.violations[0]?.message ?? "Tidak ada pelanggaran")}</text>
</svg>`;
}

async function main() {
  await mkdir(SVG_DIR, { recursive: true });
  const reports: FixtureBaselineReport[] = [];

  for (const fixture of DENAH_FIXTURES) {
    const t0 = performance.now();
    const alts = searchArchitecturalLayouts(fixture.brief, 3);
    const elapsedMs = round2(performance.now() - t0);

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
    if (fixture.extendedRequirements.hasPool) {
      briefIgnoredFlags.push("Permintaan kolam renang tidak direpresentasikan di program/model ruang");
    }
    if (fixture.extendedRequirements.isHook) {
      briefIgnoredFlags.push("Lahan hook (2 muka jalan) diabaikan — solver hanya memakai 1 roadDirection");
    }
    if (fixture.brief.typologyHint && primaryAlt.typology !== fixture.brief.typologyHint) {
      briefIgnoredFlags.push(`Tipologi diminta ${fixture.brief.typologyHint}, hasil ${primaryAlt.typology}`);
    }
    if (fixture.category === "infeasible" && primaryAlt.feasible !== false) {
      briefIgnoredFlags.push("Brief mustahil tidak ditolak sebagai tidak layak");
    }

    const svgName = `${fixture.id}.svg`;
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
      allThreeInvalidStrict: audits.every((a) => !a.passedStrict),
      uniqueFootprintShapes: uniqueShapes,
      briefIgnoredFlags,
      primary: primaryAudit,
      candidates: audits,
      svgFile: `docs/audit/denah-v2/before-svg/${svgName}`,
    });
  }

  const summary = {
    generatedAt: new Date().toISOString(),
    totalFixtures: reports.length,
    feasibleFixtures: reports.filter((r) => r.category === "feasible").length,
    infeasibleFixtures: reports.filter((r) => r.category === "infeasible").length,
    feasibleStrictPassCount: reports.filter((r) => r.category === "feasible" && r.primary.passedStrict).length,
    allThreeInvalidStrictFixtures: reports.filter((r) => r.allThreeInvalidStrict).length,
    totalPrimaryViolations: reports.reduce((s, r) => s + r.primary.violations.length, 0),
    totalDoorSwingCollisions: reports.reduce((s, r) => s + r.primary.doorSwingCollisions, 0),
    totalDoorFurnitureCollisions: reports.reduce((s, r) => s + r.primary.doorFurnitureCollisions, 0),
    totalClippedLabels: reports.reduce((s, r) => s + r.primary.clippedLabelCount, 0),
    totalLabelFurnitureOverlaps: reports.reduce((s, r) => s + r.primary.labelFurnitureOverlapCount, 0),
    avgElapsedMs: round2(reports.reduce((s, r) => s + r.elapsedMs, 0) / Math.max(1, reports.length)),
  };

  await writeFile(
    path.join(OUT_DIR, "before-metrics.json"),
    JSON.stringify({ summary, reports }, null, 2),
    "utf8",
  );

  console.log("BASELINE SUMMARY:", JSON.stringify(summary));
  for (const r of reports) {
    console.log(
      `${r.id} [${r.category}] | ${r.elapsedMs}ms | strictViolations=${r.primary.violations.length} | all3Invalid=${r.allThreeInvalidStrict} | swingDoor=${r.primary.doorSwingCollisions} swingFurn=${r.primary.doorFurnitureCollisions} | lblClip=${r.primary.clippedLabelCount} lblFurn=${r.primary.labelFurnitureOverlapCount} | carport=${r.primary.carportArea}m2`,
    );
  }
}

void main();

