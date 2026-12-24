import type { BuildingModel, Opening, Pt, WallSegment } from "../data/types";
import { extractWallSegments } from "../architecture/wallsAndOpenings";
import { deriveGeometry } from "../geometry/derived";
import { computeStructuralTakeoff } from "../geometry/structuralTakeoff";
import {
  boundingBox,
  overlapAreaConcave,
  pointInPolygon,
  polygonArea,
  polygonEdges,
  rectilinearInteriorRects,
  round2,
  type Polygon,
} from "../geometry/polygon";
import { makeRebarLine, makeRebarSchedule, stirrupLine } from "./rebarSchedule";
import type {
  RebarMember,
  RebarSchedule,
  ReconciliationValue,
  RoofTruss,
  StructuralAxis,
  StructuralBeam,
  StructuralColumn,
  StructuralFoundation,
  StructuralGraphOptions,
  StructuralGraphV1,
  StructuralSlab,
} from "./types";

const DISCLAIMER = "Gambar Pra-Rencana Standar Kontraktor — Wajib Verifikasi Sondir Tanah & Pengesahan Insinyur Struktur Berlisensi untuk PBG" as const;
const EPS = 0.01;
const round = (value: number) => round2(Number.isFinite(value) ? value : 0);
const distance = (a: Pt, b: Pt) => Math.hypot(b.x - a.x, b.y - a.y);
const levelZ = (model: BuildingModel, level: number) => model.levels.slice(0, level).reduce((sum, item) => sum + item.height, 0);

function footprint(model: BuildingModel, level: number): Polygon {
  return model.levels[level]?.footprint.points?.length
    ? model.levels[level].footprint.points
    : [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 6 }, { x: 0, y: 6 }];
}

function voidPolygons(model: BuildingModel, level: number): Polygon[] {
  return (model.outdoorFeatures ?? [])
    .filter((feature) => feature.kind === "void_courtyard" && feature.level === level)
    .map((feature) => feature.polygon);
}

function pointOnSegment(point: Pt, a: Pt, b: Pt): boolean {
  const cross = (point.x - a.x) * (b.y - a.y) - (point.y - a.y) * (b.x - a.x);
  const dot = (point.x - a.x) * (point.x - b.x) + (point.y - a.y) * (point.y - b.y);
  return Math.abs(cross) < EPS && dot <= EPS;
}

function insideBuildable(point: Pt, polygon: Polygon, holes: Polygon[]): boolean {
  const inOuter = pointInPolygon(point, polygon) || polygonEdges(polygon).some((edge) => pointOnSegment(point, edge.a, edge.b));
  return inOuter && !holes.some((hole) => pointInPolygon(point, hole));
}

function sampleSegment(a: Pt, b: Pt, count = 20): Pt[] {
  return Array.from({ length: count }, (_, index) => ({
    x: a.x + (b.x - a.x) * (index + 0.5) / count,
    y: a.y + (b.y - a.y) * (index + 0.5) / count,
  }));
}

function segmentIsBuildable(a: Pt, b: Pt, polygon: Polygon, holes: Polygon[]): boolean {
  return sampleSegment(a, b).every((point) => insideBuildable(point, polygon, holes));
}

function cluster(values: number[], tolerance = 0.3): number[] {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  const output: number[] = [];
  for (const value of sorted) {
    const previous = output[output.length - 1];
    if (previous === undefined || Math.abs(value - previous) > tolerance) output.push(value);
    else output[output.length - 1] = (previous + value) / 2;
  }
  return output.map(round);
}

function axisLabel(index: number, letters: boolean): string {
  if (!letters) return String(index + 1);
  let value = index;
  let label = "";
  do {
    label = String.fromCharCode(65 + (value % 26)) + label;
    value = Math.floor(value / 26) - 1;
  } while (value >= 0);
  return label;
}

function buildAxes(model: BuildingModel, axis: "x" | "y", maximumSpan: number): StructuralAxis[] {
  const values: number[] = [];
  for (const level of model.levels) {
    for (const point of level.footprint.points) values.push(axis === "x" ? point.x : point.y);
  }
  for (const wall of model.walls ?? []) {
    values.push(axis === "x" ? wall.a.x : wall.a.y, axis === "x" ? wall.b.x : wall.b.y);
  }
  const clustered = cluster(values);
  const coordinates: number[] = [];
  for (let index = 0; index < clustered.length; index += 1) {
    coordinates.push(clustered[index]);
    const next = clustered[index + 1];
    if (next === undefined) continue;
    const pieces = Math.max(1, Math.ceil((next - clustered[index]) / maximumSpan));
    for (let piece = 1; piece < pieces; piece += 1) {
      coordinates.push(clustered[index] + ((next - clustered[index]) * piece) / pieces);
    }
  }
  const unique = cluster(coordinates, 0.01);
  const total = (unique[unique.length - 1] ?? 0) - (unique[0] ?? 0);
  return unique.map((coordinate, index) => ({
    id: axisLabel(index, axis === "x"),
    coordinate,
    spans: index < unique.length - 1 ? [round(unique[index + 1] - coordinate)] : [],
    total: index === 0 ? round(total) : 0,
  }));
}

function wallPoint(point: Pt, walls: WallSegment[]): boolean {
  return walls.some((wall) => pointOnSegment(point, wall.a, wall.b));
}

function segmentIntersection(first: WallSegment, second: WallSegment): Pt | null {
  const denominator = (first.b.x - first.a.x) * (second.b.y - second.a.y) - (first.b.y - first.a.y) * (second.b.x - second.a.x);
  if (Math.abs(denominator) < EPS) return null;
  const t = ((second.a.x - first.a.x) * (second.b.y - second.a.y) - (second.a.y - first.a.y) * (second.b.x - second.a.x)) / denominator;
  const u = ((second.a.x - first.a.x) * (first.b.y - first.a.y) - (second.a.y - first.a.y) * (first.b.x - first.a.x)) / denominator;
  if (t < -EPS || t > 1 + EPS || u < -EPS || u > 1 + EPS) return null;
  return { x: first.a.x + t * (first.b.x - first.a.x), y: first.a.y + t * (first.b.y - first.a.y) };
}

function structuralColumnPoints(model: BuildingModel, level: number, xAxes: StructuralAxis[], yAxes: StructuralAxis[]): { point: Pt; source: StructuralColumn["source"] }[] {
  const polygon = footprint(model, level);
  const holes = voidPolygons(model, level);
  const walls = (model.walls ?? []).filter((wall) => wall.level === level);
  const points: { point: Pt; source: StructuralColumn["source"] }[] = [];
  const push = (point: Pt, source: StructuralColumn["source"]) => {
    if (!insideBuildable(point, polygon, holes) || points.some((item) => distance(item.point, point) < EPS)) return;
    points.push({ point: { x: round(point.x), y: round(point.y) }, source });
  };

  for (const corner of polygon) push(corner, "corner");
  for (const xAxis of xAxes) {
    for (const yAxis of yAxes) {
      const point = { x: xAxis.coordinate, y: yAxis.coordinate };
      if (wallPoint(point, walls)) push(point, "grid");
    }
  }

  const addKp = (point: Pt, source: StructuralColumn["source"] = "wall") => {
    if (points.some((item) => distance(item.point, point) < EPS)) return;
    push(point, source);
  };
  for (const wall of walls) {
    if (wall.length > 3.5) {
      const parts = Math.ceil(wall.length / 3.5);
      for (let part = 1; part < parts; part += 1) {
        addKp({ x: wall.a.x + (wall.b.x - wall.a.x) * part / parts, y: wall.a.y + (wall.b.y - wall.a.y) * part / parts });
      }
    }
    if (wall.length * (model.levels[level]?.height ?? 3.2) > 12) {
      const parts = Math.ceil(wall.length * (model.levels[level]?.height ?? 3.2) / 12);
      for (let part = 1; part < parts; part += 1) {
        addKp({ x: wall.a.x + (wall.b.x - wall.a.x) * part / parts, y: wall.a.y + (wall.b.y - wall.a.y) * part / parts });
      }
    }
  }
  for (const first of walls) {
    addKp(first.a);
    addKp(first.b);
    for (const second of walls) {
      const intersection = segmentIntersection(first, second);
      if (intersection) addKp(intersection);
      for (const candidate of [first.a, first.b, second.a, second.b]) {
        if (wallPoint(candidate, walls)) addKp(candidate);
      }
    }
  }
  for (const opening of model.openings ?? []) {
    if ((opening.level ?? 0) !== level || opening.width <= 1.2) continue;
    const ends = openingEnds(opening);
    if (!ends) continue;
    const unit = distance(ends.a, ends.b) || 1;
    addKp({ x: ends.a.x + (ends.b.x - ends.a.x) * 0.075 / unit, y: ends.a.y + (ends.b.y - ends.a.y) * 0.075 / unit }, "opening");
    addKp({ x: ends.b.x - (ends.b.x - ends.a.x) * 0.075 / unit, y: ends.b.y - (ends.b.y - ends.a.y) * 0.075 / unit }, "opening");
  }
  return points;
}

function buildColumns(model: BuildingModel, xAxes: StructuralAxis[], yAxes: StructuralAxis[]): StructuralColumn[] {
  const columns: StructuralColumn[] = [];
  for (let level = 0; level < model.levels.length; level += 1) {
    for (const item of structuralColumnPoints(model, level, xAxes, yAxes)) {
      const kind = item.source === "corner" || item.source === "grid" ? "K1" : "KP";
      const width = kind === "KP" ? 0.12 : model.floors === 1 ? 0.15 : model.floors === 2 ? 0.15 : 0.2;
      const depth = kind === "KP" ? 0.12 : model.floors === 1 ? 0.15 : model.floors === 2 ? 0.3 : 0.2;
      columns.push({
        id: `${kind}-${level}-${item.point.x.toFixed(2)}-${item.point.y.toFixed(2)}`,
        kind,
        level,
        position: item.point,
        width,
        depth,
        height: model.levels[level]?.height ?? 3.2,
        source: item.source,
        elevationZ: levelZ(model, level),
      });
    }
  }
  return columns.sort((a, b) => a.level - b.level || a.position.y - b.position.y || a.position.x - b.position.x || a.id.localeCompare(b.id));
}

function openingEnds(opening: Opening): { a: Pt; b: Pt } | null {
  if (opening.a && opening.b) return { a: opening.a, b: opening.b };
  if (!opening.wallSegment) return null;
  return { a: { x: opening.wallSegment.x1, y: opening.wallSegment.y1 }, b: { x: opening.wallSegment.x2, y: opening.wallSegment.y2 } };
}

function buildFoundations(model: BuildingModel, columns: StructuralColumn[]): StructuralFoundation[] {
  const walls = (model.walls ?? []).filter((wall) => wall.level === 0);
  const segments = walls.length > 0 ? walls.map((wall) => ({ a: wall.a, b: wall.b })) : polygonEdges(footprint(model, 0)).map((edge) => ({ a: edge.a, b: edge.b }));
  const strips = segments.map((segment, index) => ({
    id: `BK-${index + 1}`,
    kind: "strip_batu_kali" as const,
    level: 0,
    start: segment.a,
    end: segment.b,
    topWidth: 0.3,
    bottomWidth: model.soil === "buruk" ? 0.8 : 0.7,
    height: 0.7,
    aanstamping: 0.15,
    sand: 0.05,
    depth: -0.85,
    elevationZ: -0.85,
  }));
  const needsFootplat = model.floors >= 2 || model.soil === "sedang" || model.soil === "buruk";
  const size = model.soil === "buruk" || model.floors >= 3 ? 1.2 : 0.8;
  const footplats = needsFootplat
    ? columns.filter((column) => column.kind === "K1" && column.level === 0).map((column) => ({
      id: `FP-${column.id}`,
      kind: "footplat" as const,
      level: 0,
      start: column.position,
      end: column.position,
      topWidth: size,
      bottomWidth: size,
      height: size >= 1.2 ? 0.3 : 0.25,
      aanstamping: 0,
      sand: 0,
      depth: model.soil === "buruk" ? -1.5 : -1.2,
      columnId: column.id,
      pedestal: { width: column.width + 0.1, depth: column.depth + 0.1, height: 0.45 },
      workingSlab: 0.05,
      elevationZ: model.soil === "buruk" ? -1.5 : -1.2,
    }))
    : [];
  return [...strips, ...footplats].sort((a, b) => a.id.localeCompare(b.id));
}

function buildWallBeams(model: BuildingModel): StructuralBeam[] {
  const top = model.levels.length - 1;
  const beams: StructuralBeam[] = [];
  for (const wall of model.walls ?? []) {
    const isBase = wall.level === 0;
    const isTop = wall.level === top;
    if (isBase) {
      beams.push({ id: `S1-${wall.id}`, kind: "S1", level: wall.level, start: wall.a, end: wall.b, width: model.structuralSpec?.sloofW ?? 0.15, depth: model.structuralSpec?.sloofH ?? 0.2, elevationZ: levelZ(model, 0) });
    }
    if (isTop) {
      beams.push({ id: `RB-${wall.id}`, kind: "RB", level: wall.level, start: wall.a, end: wall.b, width: model.structuralSpec?.ringBalokW ?? 0.12, depth: model.structuralSpec?.ringBalokH ?? 0.18, elevationZ: levelZ(model, wall.level) + model.levels[wall.level].height });
    }
    if (!isTop) {
      beams.push({ id: `B1-${wall.id}`, kind: "B1", level: wall.level, start: wall.a, end: wall.b, width: model.structuralSpec?.balokW ?? 0.15, depth: model.structuralSpec?.balokH ?? 0.25, elevationZ: levelZ(model, wall.level + 1) });
    }
  }
  return beams;
}

function buildLatei(model: BuildingModel): StructuralBeam[] {
  return (model.openings ?? []).filter((opening) => opening.width > 1.2).flatMap((opening) => {
    const ends = openingEnds(opening);
    if (!ends) return [];
    const level = opening.level ?? 0;
    const unit = distance(ends.a, ends.b) || 1;
    const support = 0.15;
    const a = { x: ends.a.x - (ends.b.x - ends.a.x) * support / unit, y: ends.a.y - (ends.b.y - ends.a.y) * support / unit };
    const b = { x: ends.b.x + (ends.b.x - ends.a.x) * support / unit, y: ends.b.y + (ends.b.y - ends.a.y) * support / unit };
    const sill = opening.kind === "jendela" || opening.type === "jendela" ? 0.9 : 0;
    const openingHeight = opening.height ?? (opening.type === "jendela" ? 1.2 : 2.1);
    return [{ id: `latei-${opening.id}`, kind: "latei" as const, level, start: a, end: b, width: 0.12, depth: 0.2, openingId: opening.id, elevationZ: levelZ(model, level) + sill + openingHeight }];
  });
}

function buildB2(model: BuildingModel, columns: StructuralColumn[]): StructuralBeam[] {
  const output: StructuralBeam[] = [];
  for (let level = 1; level < model.levels.length; level += 1) {
    const sites = columns.filter((column) => column.kind === "K1" && column.level === level);
    const footprintLevel = footprint(model, level);
    const holes = voidPolygons(model, level);
    const rows = new Map<number, StructuralColumn[]>();
    for (const site of sites) {
      const key = Math.round(site.position.y * 100) / 100;
      rows.set(key, [...(rows.get(key) ?? []), site]);
    }
    for (const row of rows.values()) {
      const sorted = [...row].sort((a, b) => a.position.x - b.position.x);
      for (let index = 1; index < sorted.length; index += 1) {
        const start = sorted[index - 1].position;
        const end = sorted[index].position;
        if (distance(start, end) <= 4.5) continue;
        const parts = Math.ceil(distance(start, end) / 4.5);
        for (let part = 0; part < parts; part += 1) {
          const a = { x: start.x + (end.x - start.x) * part / parts, y: start.y + (end.y - start.y) * part / parts };
          const b = { x: start.x + (end.x - start.x) * (part + 1) / parts, y: start.y + (end.y - start.y) * (part + 1) / parts };
          if (!segmentIsBuildable(a, b, footprintLevel, holes)) continue;
          output.push({ id: `B2-${level}-${output.length + 1}`, kind: "B2", level, start: a, end: b, width: model.structuralSpec?.balokW ?? 0.15, depth: model.structuralSpec?.balokH ?? 0.25, elevationZ: levelZ(model, level) });
        }
      }
    }
  }
  return output;
}

function buildBeams(model: BuildingModel, columns: StructuralColumn[]): StructuralBeam[] {
  return [...buildWallBeams(model), ...buildLatei(model), ...buildB2(model, columns)].sort((a, b) => a.level - b.level || a.id.localeCompare(b.id));
}

function modelWithStructuralWalls(model: BuildingModel): { model: BuildingModel; wallSource: StructuralGraphV1["wallSource"] } {
  if ((model.walls?.length ?? 0) > 0) return { model, wallSource: "provided" };
  if (model.rooms.length > 0) {
    const walls = extractWallSegments(model.rooms, model.levels);
    if (walls.length > 0) return { model: { ...model, walls }, wallSource: "derived_from_rooms" };
  }
  const walls: WallSegment[] = model.levels.flatMap((level) =>
    polygonEdges(footprint(model, level.index)).map((edge, index) => ({
      id: `w-L${level.index}-footprint-${index}`,
      level: level.index,
      a: edge.a,
      b: edge.b,
      length: round(edge.length),
      thickness: 0.15,
      kind: "exterior" as const,
      roomIds: [],
    })),
  );
  return { model: { ...model, walls }, wallSource: "derived_from_footprint" };
}

function cutLengthAtY(polygon: Polygon, holes: Polygon[], y: number, direction: "x" | "y"): number {
  const intervals = (source: Polygon): [number, number][] => {
    const crossings: number[] = [];
    for (const edge of polygonEdges(source)) {
      const horizontal = Math.abs(edge.a.y - edge.b.y) < EPS;
      const coordinate = direction === "x" ? y : y;
      if (horizontal || coordinate < Math.min(edge.a.y, edge.b.y) || coordinate >= Math.max(edge.a.y, edge.b.y)) continue;
      const t = (coordinate - edge.a.y) / (edge.b.y - edge.a.y);
      crossings.push(direction === "x" ? edge.a.x + t * (edge.b.x - edge.a.x) : edge.a.y + t * (edge.b.y - edge.a.y));
    }
    crossings.sort((a, b) => a - b);
    const result: [number, number][] = [];
    for (let index = 0; index + 1 < crossings.length; index += 2) result.push([crossings[index], crossings[index + 1]]);
    return result;
  };
  const outer = intervals(polygon);
  const inner = holes.flatMap(intervals);
  return outer.reduce((sum, interval) => sum + interval[1] - interval[0], 0) - inner.reduce((sum, interval) => sum + interval[1] - interval[0], 0);
}

function buildSlabs(model: BuildingModel): StructuralSlab[] {
  return model.levels.map((_, level) => {
    const polygon = footprint(model, level);
    const holes = [...voidPolygons(model, level), ...model.rooms.filter((room) => room.level === level && room.fungsi === "tangga").map((room) => room.polygon)];
    const dropZones = model.rooms.filter((room) => room.level === level && (room.fungsi === "kamar_mandi" || room.fungsi === "carport")).map((room) => ({ kind: room.fungsi === "kamar_mandi" ? "kamar_mandi" as const : "carport" as const, polygon: room.polygon, drop: room.fungsi === "kamar_mandi" ? -0.03 : -0.25 }));
    return {
      id: `PL-${level}`,
      kind: level === 0 ? "slab_on_grade" as const : "structural_slab" as const,
      level,
      thickness: 0.12,
      drop: 0,
      polygon,
      area: round(Math.max(0, polygonArea(polygon) - holes.reduce((sum, hole) => sum + overlapAreaConcave(hole, polygon), 0))),
      voids: holes,
      dropZones,
      elevationZ: levelZ(model, level),
    };
  });
}

function buildRoofTrusses(model: BuildingModel, maximumSpacing: number): RoofTruss[] {
  if (model.roof.type === "datar") return [];
  const level = model.levels.length - 1;
  const polygon = footprint(model, level);
  const holes = voidPolygons(model, level);
  const output: RoofTruss[] = [];
  for (const [wingIndex, wing] of rectilinearInteriorRects(polygon).entries()) {
    const long = Math.max(wing.w, wing.h);
    const count = Math.ceil(long / maximumSpacing) + 1;
    const spacingAlongX = wing.w >= wing.h;
    for (let index = 0; index < count; index += 1) {
      const t = count === 1 ? 0 : index / (count - 1);
      const start = spacingAlongX ? { x: wing.x + wing.w * t, y: wing.y } : { x: wing.x, y: wing.y + wing.h * t };
      const end = spacingAlongX ? { x: wing.x + wing.w * t, y: wing.y + wing.h } : { x: wing.x + wing.w, y: wing.y + wing.h * t };
      if (!segmentIsBuildable(start, end, polygon, holes)) continue;
      output.push({ id: `C75-${wingIndex + 1}-${index + 1}`, level: model.levels.length, start, end, spacing: round(long / Math.max(1, count - 1)), profile: "C75", wingId: `wing-${wingIndex + 1}`, elevationZ: levelZ(model, level) + model.levels[level].height });
    }
  }
  return output;
}

function columnMember(column: StructuralColumn): RebarMember {
  const support = column.height / 4;
  const mainDiameter = column.kind === "KP" ? 8 : column.height <= 3.2 && column.width <= 0.15 ? 12 : 13;
  const lines = [
    makeRebarLine("pokok", mainDiameter, 4, column.height),
    stirrupLine(column.width, column.depth, support, 100),
    stirrupLine(column.width, column.depth, support, 100),
    stirrupLine(column.width, column.depth, column.height / 2, 150, "sengkang_lapangan"),
  ];
  return { elementId: column.id, lines, totalWeightKg: round(lines.reduce((sum, line) => sum + line.weightKg, 0)) };
}

function beamMember(beam: StructuralBeam): RebarMember {
  const span = distance(beam.start, beam.end);
  const mainDiameter = beam.kind === "RB" ? 10 : beam.kind === "B2" ? 16 : beam.kind === "latei" ? 10 : 13;
  const lines = [
    makeRebarLine("pokok", mainDiameter, 4, span),
    stirrupLine(beam.width, beam.depth, span / 4, 100),
    stirrupLine(beam.width, beam.depth, span / 4, 100),
    stirrupLine(beam.width, beam.depth, span / 2, 150, "sengkang_lapangan"),
  ];
  return { elementId: beam.id, lines, totalWeightKg: round(lines.reduce((sum, line) => sum + line.weightKg, 0)) };
}

function slabMember(slab: StructuralSlab): RebarMember {
  if (slab.kind === "slab_on_grade") return { elementId: slab.id, lines: [], totalWeightKg: 0 };
  const box = boundingBox(slab.polygon);
  const lines: ReturnType<typeof makeRebarLine>[] = [];
  for (let y = box.y + 0.1; y < box.y + box.h - 0.1 + EPS; y += 0.15) {
    const cut = cutLengthAtY(slab.polygon, slab.voids, y, "x");
    if (cut > 0) lines.push(makeRebarLine("pelat", 10, 1, cut, 150));
  }
  for (let x = box.x + 0.1; x < box.x + box.w - 0.1 + EPS; x += 0.15) {
    const rotated = slab.polygon.map((point) => ({ x: point.y, y: point.x }));
    const rotatedHoles = slab.voids.map((hole) => hole.map((point) => ({ x: point.y, y: point.x })));
    const cut = cutLengthAtY(rotated, rotatedHoles, x, "x");
    if (cut > 0) lines.push(makeRebarLine("pelat", 10, 1, cut, 150));
  }
  return { elementId: slab.id, lines, totalWeightKg: round(lines.reduce((sum, line) => sum + line.weightKg, 0)) };
}

function footplatMember(foundation: StructuralFoundation): RebarMember {
  const clear = Math.max(0, foundation.topWidth - 2 * 0.05);
  const count = Math.floor(clear / 0.15) + 1;
  const lines = [makeRebarLine("pokok", 16, count, clear), makeRebarLine("pokok", 16, count, clear)];
  return { elementId: foundation.id, lines, totalWeightKg: round(lines.reduce((sum, line) => sum + line.weightKg, 0)) };
}

function buildSchedules(columns: StructuralColumn[], beams: StructuralBeam[], foundations: StructuralFoundation[], slabs: StructuralSlab[]): RebarSchedule[] {
  const schedules: RebarSchedule[] = [];
  for (const kind of ["K1", "KP"] as const) {
    const items = columns.filter((column) => column.kind === kind);
    if (items.length) schedules.push(makeRebarSchedule(kind, items.map((item) => item.id), 25, items.map(columnMember)));
  }
  for (const kind of ["S1", "B1", "B2", "RB", "latei"] as const) {
    const items = beams.filter((beam) => beam.kind === kind);
    if (items.length) schedules.push(makeRebarSchedule(kind, items.map((item) => item.id), 25, items.map(beamMember)));
  }
  const footplats = foundations.filter((foundation) => foundation.kind === "footplat");
  if (footplats.length) schedules.push(makeRebarSchedule("footplat", footplats.map((item) => item.id), 50, footplats.map(footplatMember)));
  const structuralSlabs = slabs.filter((slab) => slab.kind === "structural_slab");
  if (structuralSlabs.length) schedules.push(makeRebarSchedule("slab", structuralSlabs.map((item) => item.id), 20, structuralSlabs.map(slabMember)));
  return schedules;
}

function reconcile(graphConcrete: number, graphSteel: number, takeConcrete: number, takeSteel: number, cause: string): ReconciliationValue {
  const difference = (graph: number, takeoff: number) => takeoff === 0 ? (graph === 0 ? 0 : 100) : round(Math.abs(graph - takeoff) / takeoff * 100);
  return { graph: { volumeConcreteM3: round(graphConcrete), weightSteelKg: round(graphSteel) }, takeoff: { volumeConcreteM3: round(takeConcrete), weightSteelKg: round(takeSteel) }, differencePercent: { volumeConcrete: difference(graphConcrete, takeConcrete), weightSteel: difference(graphSteel, takeSteel) }, cause };
}

function concreteVolume(foundations: StructuralFoundation[], beams: StructuralBeam[], slabs: StructuralSlab[], columns: StructuralColumn[]) {
  const volume = (a: Pt, b: Pt, width: number, height: number) => distance(a, b) * width * height;
  return {
    k1: columns.filter((column) => column.kind === "K1").reduce((sum, column) => sum + column.width * column.depth * column.height, 0),
    kp: columns.filter((column) => column.kind === "KP").reduce((sum, column) => sum + column.width * column.depth * column.height, 0),
    sloof: beams.filter((beam) => beam.kind === "S1").reduce((sum, beam) => sum + volume(beam.start, beam.end, beam.width, beam.depth), 0),
    beams: beams.filter((beam) => ["B1", "B2", "latei"].includes(beam.kind)).reduce((sum, beam) => sum + volume(beam.start, beam.end, beam.width, beam.depth), 0),
    ring: beams.filter((beam) => beam.kind === "RB").reduce((sum, beam) => sum + volume(beam.start, beam.end, beam.width, beam.depth), 0),
    footplat: foundations.filter((foundation) => foundation.kind === "footplat").reduce((sum, foundation) => sum + foundation.topWidth * foundation.bottomWidth * foundation.height, 0),
    strip: foundations.filter((foundation) => foundation.kind === "strip_batu_kali").reduce((sum, foundation) => sum + volume(foundation.start, foundation.end, (foundation.topWidth + foundation.bottomWidth) / 2, foundation.height), 0),
    slabs: slabs.filter((slab) => slab.kind === "structural_slab").reduce((sum, slab) => sum + slab.area * slab.thickness, 0),
  };
}

export function buildStructuralGraph(model: BuildingModel, options: StructuralGraphOptions = {}): StructuralGraphV1 {
  const resolvedWalls = modelWithStructuralWalls(model);
  const structuralModel = resolvedWalls.model;
  const axesX = buildAxes(structuralModel, "x", options.maxGridSpanM ?? 4.5);
  const axesZ = buildAxes(structuralModel, "y", options.maxGridSpanM ?? 4.5);
  const columns = buildColumns(structuralModel, axesX, axesZ);
  const foundations = buildFoundations(structuralModel, columns);
  const beams = buildBeams(structuralModel, columns);
  const slabs = buildSlabs(structuralModel);
  const roofTrusses = buildRoofTrusses(structuralModel, Math.min(1.1, options.trussSpacingM ?? 1.1));
  const schedules = buildSchedules(columns, beams, foundations, slabs);
  const geometry = deriveGeometry(model);
  const takeoff = computeStructuralTakeoff(model, geometry);
  const concrete = concreteVolume(foundations, beams, slabs, columns);
  const steel = (type: string) => schedules.find((schedule) => schedule.elementType === type)?.totalWeightKg ?? 0;
  const sloofWidth = model.structuralSpec?.sloofW ?? 0.15;
  const sloofHeight = model.structuralSpec?.sloofH ?? 0.2;
  const graphSloofLength = beams.filter((beam) => beam.kind === "S1").reduce((sum, beam) => sum + distance(beam.start, beam.end), 0);
  const takeoffSloofLength = takeoff.sloof.betonM3 / (sloofWidth * sloofHeight);
  const reconciliation = {
    columns: reconcile(concrete.k1, steel("K1"), takeoff.kolomStruktur.betonM3, takeoff.kolomStruktur.besiKg, "K1 saja dibandingkan dengan kolomStruktur legacy; KP dikeluarkan dari baris ini."),
    kolomPraktis: reconcile(concrete.kp, steel("KP"), takeoff.kolomPraktis.betonM3, takeoff.kolomPraktis.besiKg, "KP saja dibandingkan dengan kolomPraktis legacy; K1 dikeluarkan dari baris ini."),
    sloof: reconcile(concrete.sloof, steel("S1"), takeoff.sloof.betonM3, takeoff.sloof.besiKg, `Graf: ${round(graphSloofLength)} m × ${sloofWidth} m × ${sloofHeight} m = ${round(concrete.sloof)} m3; takeoff: ${round(takeoffSloofLength)} m × ${sloofWidth} m × ${sloofHeight} m = ${round(takeoff.sloof.betonM3)} m3. Selisih panjang berasal dari panjang dinding interior lantai dasar yang dipakai formula legacy.`),
    stripBatuKali: reconcile(concrete.strip, 0, 0, 0, "Batu kali adalah pasangan pondasi dan sengaja tidak masuk total beton RAB legacy."),
    footplat: reconcile(concrete.footplat, steel("footplat"), takeoff.footplat?.betonM3 ?? 0, takeoff.footplat?.besiKg ?? 0, "Footplat graf memakai setiap K1 dasar dan dimensi aktual; legacy memakai jumlah situs agregat."),
    foundations: reconcile(concrete.footplat, steel("footplat"), takeoff.footplat?.betonM3 ?? 0, takeoff.footplat?.besiKg ?? 0, "Rekonsiliasi pondasi beton hanya footplat; batu kali tidak dijumlahkan sebagai beton."),
    beams: reconcile(concrete.beams, steel("B1") + steel("B2") + steel("latei"), takeoff.balokInduk.betonM3, takeoff.balokInduk.besiKg, "B1+B2 dibandingkan dengan balokInduk; latei tetap terlihat dalam graf dan schedule."),
    ringBalok: reconcile(concrete.ring, steel("RB"), takeoff.ringBalok.betonM3, takeoff.ringBalok.besiKg, "RB dibandingkan dengan ringBalok legacy."),
    tangga: reconcile(0, 0, takeoff.tangga.betonM3, takeoff.tangga.besiKg, "Graf struktural belum memodelkan badan tangga beton; tangga ditampilkan terpisah dan dikeluarkan dari total pembanding."),
    slabs: reconcile(concrete.slabs, steel("slab"), takeoff.plat.betonM3, takeoff.plat.besiKg, "Hanya slab struktural yang dibandingkan; slab_on_grade dikeluarkan dari beton pelat."),
    total: reconcile(concrete.k1 + concrete.kp + concrete.sloof + concrete.beams + concrete.ring + concrete.footplat + concrete.slabs, schedules.reduce((sum, schedule) => sum + schedule.totalWeightKg, 0), takeoff.totalBetonM3 - takeoff.tangga.betonM3, takeoff.totalBesiKg - takeoff.tangga.besiKg, "Total pembanding mengecualikan tangga karena graf belum memodelkannya; batu kali dan slab_on_grade juga tidak masuk total beton graf."),
  };
  return {
    version: "StructuralGraphV1",
    modelId: model.id,
    disclaimer: DISCLAIMER,
    axesX,
    axesZ,
    columns,
    foundations,
    beams,
    slabs,
    roofTrusses,
    rebarSchedules: schedules,
    wallSource: resolvedWalls.wallSource,
    wallCountsByLevel: structuralModel.levels.map((level) => (structuralModel.walls ?? []).filter((wall) => wall.level === level.index).length),
    reconciliation,
  };
}
