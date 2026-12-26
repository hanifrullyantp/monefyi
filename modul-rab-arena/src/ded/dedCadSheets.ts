import type { BuildingModel, Opening, Pt, Room, WallSegment } from "../data/types";
import { buildStructuralGraph } from "../structural";
import type { RebarSchedule, StructuralGraphV1 } from "../structural/types";
import type { EngineeringAnalysis } from "../mep/engineeringAnalysis";
import type { MepSynthesisResult, PipeSegment } from "../mep/types";
import { polygonArea } from "../geometry/polygon";
import { DED_LAYERS, p, type DedLayer, type DedPoint, type DedPrimitive, type DedSheet } from "./primitives";

export interface DedBuildOptions { scale?: string; seed?: number; roadBearingDeg?: number }
export interface DedBuildInput { model: BuildingModel; structural?: StructuralGraphV1; mep?: MepSynthesisResult; analysis?: EngineeringAnalysis }

const NA = "Data tidak tersedia";
const line = (layer: DedLayer, a: Pt, b: Pt): DedPrimitive => ({ kind: "line", layer, a: p(a.x, a.y), b: p(b.x, b.y) });
const text = (layer: DedLayer, at: Pt, value: unknown, height = 0.18, align: "left" | "center" | "right" = "left"): DedPrimitive => ({ kind: "text", layer, at: p(at.x, at.y), text: value === undefined || value === null || value === "" ? NA : String(value), height, align });
const poly = (layer: DedLayer, points: readonly Pt[], closed = false): DedPrimitive => ({ kind: "polyline", layer, points: points.map((point) => p(point.x, point.y)), closed });
const shiftPoint = (point: Pt, dx: number, dy = 0): DedPoint => p(point.x + dx, point.y + dy);
const shiftPolygon = (points: readonly Pt[], dx: number, dy = 0): DedPoint[] => points.map((point) => shiftPoint(point, dx, dy));
const centerOf = (room: Room): DedPoint => p(room.polygon.reduce((sum, point) => sum + point.x, 0) / Math.max(1, room.polygon.length), room.polygon.reduce((sum, point) => sum + point.y, 0) / Math.max(1, room.polygon.length));
const modelBounds = (model: BuildingModel) => { const points = model.levels.flatMap((level) => level.footprint.points); const source = points.length ? points : model.rooms.flatMap((room) => room.polygon); return source.length ? { minX: Math.min(...source.map((v) => v.x)), minY: Math.min(...source.map((v) => v.y)), maxX: Math.max(...source.map((v) => v.x)), maxY: Math.max(...source.map((v) => v.y)) } : { minX: 0, minY: 0, maxX: 10, maxY: 8 }; };

function addHeader(items: DedPrimitive[], id: string, title: string, model: BuildingModel) {
  items.push(text("TITLEBLOCK", p(0.6, 0.45), `FROYEK | ${id} | ${title}`, 0.28));
  items.push(text("TITLEBLOCK", p(0.6, 0.95), model.name || NA, 0.16));
  items.push(text("TITLEBLOCK", p(0.6, 1.45), "SKALA STANDAR | UKUR DALAM METER", 0.13));
  items.push(text("TITLEBLOCK", p(0.6, 1.95), "UTARA ↑ | PEIL ±0.00 LANTAI DASAR | AREA BASAH -0.03", 0.13));
  items.push(text("TITLEBLOCK", p(0.6, 2.45), "PRA-RENCANA 2D/DXF. Verifikasi lapangan dan insinyur berlisensi wajib.", 0.12));
  items.push(text("TITLEBLOCK", p(0.6, 2.95), "LEGENDA: beton = arsiran | MEP = jaringan berwarna/ber-layer", 0.12));
  items.push(line("TITLEBLOCK", p(0.6, 3.35), p(4.6, 3.35)));
  for (let i = 0; i <= 4; i += 1) { items.push(line("TITLEBLOCK", p(0.6 + i * 1.15, 3.27), p(0.6 + i * 1.15, 3.43)), text("TITLEBLOCK", p(0.6 + i * 1.15, 3.58), i === 4 ? "4 m" : String(i), 0.1, "center")); }
}

function addDimensions(items: DedPrimitive[], model: BuildingModel, bounds: ReturnType<typeof modelBounds>) {
  const y = bounds.minY - 0.75;
  const xs = [...new Set((model.walls ?? []).flatMap((wall) => [wall.a.x, wall.b.x]))].sort((a, b) => a - b);
  xs.slice(0, -1).forEach((x, index) => items.push({ kind: "dimension", layer: "A-DIM", a: p(x, y - 0.36), b: p(xs[index + 1], y - 0.36), offset: 0.12, label: `${(xs[index + 1] - x).toFixed(2)}`, orientation: "horizontal" }));
  items.push({ kind: "dimension", layer: "A-DIM", a: p(bounds.minX, y), b: p(bounds.maxX, y), offset: 0.18, label: `${(bounds.maxX - bounds.minX).toFixed(2)} m TOTAL`, orientation: "horizontal" });
  items.push({ kind: "dimension", layer: "A-DIM", a: p(bounds.maxX + 0.75, bounds.minY), b: p(bounds.maxX + 0.75, bounds.maxY), offset: 0.18, label: `${(bounds.maxY - bounds.minY).toFixed(2)} m TOTAL`, orientation: "vertical" });
}

function openingPosition(opening: Opening, wall: WallSegment): { center: DedPoint; width: number } | null {
  if (opening.wallId && opening.wallId !== wall.id) return null;
  const dx = wall.b.x - wall.a.x; const dy = wall.b.y - wall.a.y; const length = Math.hypot(dx, dy) || 1;
  if (opening.wallSegment) return { center: p((opening.wallSegment.x1 + opening.wallSegment.x2) / 2, (opening.wallSegment.y1 + opening.wallSegment.y2) / 2), width: opening.width };
  if (opening.a && opening.b) return { center: p((opening.a.x + opening.b.x) / 2, (opening.a.y + opening.b.y) / 2), width: opening.width };
  if (opening.offsetM === undefined && opening.wallId !== wall.id) return null;
  const t = Math.max(0, Math.min(1, (opening.offsetM ?? length / 2) / length));
  return { center: p(wall.a.x + dx * t, wall.a.y + dy * t), width: Math.min(opening.width, length) };
}

function addWallPlan(items: DedPrimitive[], walls: readonly WallSegment[], openings: readonly Opening[], offsetX = 0) {
  for (const wall of walls) {
    const dx = wall.b.x - wall.a.x; const dy = wall.b.y - wall.a.y; const length = Math.hypot(dx, dy) || 1; const ux = dx / length; const uy = dy / length; const nx = -uy * wall.thickness / 2; const ny = ux * wall.thickness / 2;
    const candidates = openings.filter((opening) => opening.level === undefined || opening.level === wall.level).map((opening) => ({ opening, position: openingPosition(opening, wall) })).filter((item): item is { opening: Opening; position: { center: DedPoint; width: number } } => item.position !== null).sort((a, b) => ((a.position.center.x - wall.a.x) * ux + (a.position.center.y - wall.a.y) * uy) - ((b.position.center.x - wall.a.x) * ux + (b.position.center.y - wall.a.y) * uy));
    for (const side of [1, -1] as const) {
      let cursor = 0;
      for (const { position } of candidates) { const along = (position.center.x - wall.a.x) * ux + (position.center.y - wall.a.y) * uy; const start = Math.max(cursor, along - position.width / 2); if (start > cursor) items.push(line("A-WALL", shiftPoint(p(wall.a.x + ux * cursor + nx * side, wall.a.y + uy * cursor + ny * side), offsetX), shiftPoint(p(wall.a.x + ux * start + nx * side, wall.a.y + uy * start + ny * side), offsetX))); cursor = Math.min(length, along + position.width / 2); }
      if (cursor < length) items.push(line("A-WALL", shiftPoint(p(wall.a.x + ux * cursor + nx * side, wall.a.y + uy * cursor + ny * side), offsetX), shiftPoint(p(wall.b.x + nx * side, wall.b.y + ny * side), offsetX)));
    }
    for (const { opening, position } of candidates) {
      const door = opening.type === "pintu" || /pintu|door/i.test(opening.kind ?? ""); const half = position.width / 2; const hingeAtEnd = opening.hingeEnd === "end"; const hx = position.center.x + ux * (hingeAtEnd ? half : -half); const hy = position.center.y + uy * (hingeAtEnd ? half : -half);
      if (door && opening.swing !== "none") { const sign = opening.swing === "out" || opening.swing === "right" ? -1 : 1; const ex = hx + nx * 2 * sign; const ey = hy + ny * 2 * sign; items.push(line("A-OPENING", shiftPoint(p(hx, hy), offsetX), shiftPoint(p(ex + ux * position.width * (hingeAtEnd ? -1 : 1), ey + uy * position.width * (hingeAtEnd ? -1 : 1)), offsetX))); items.push({ kind: "arc", layer: "A-OPENING", center: shiftPoint(p(hx, hy), offsetX), radius: position.width, startAngle: Math.atan2(ey - hy, ex - hx), endAngle: Math.atan2(uy * (hingeAtEnd ? -1 : 1), ux * (hingeAtEnd ? -1 : 1)) }); }
      else if (!door) { items.push(line("A-OPENING", shiftPoint(p(position.center.x - ux * half + nx * 1.4, position.center.y - uy * half + ny * 1.4), offsetX), shiftPoint(p(position.center.x + ux * half + nx * 1.4, position.center.y + uy * half + ny * 1.4), offsetX))); items.push(line("A-OPENING", shiftPoint(p(position.center.x - ux * half - nx * 1.4, position.center.y - uy * half - ny * 1.4), offsetX), shiftPoint(p(position.center.x + ux * half - nx * 1.4, position.center.y + uy * half - ny * 1.4), offsetX))); }
      items.push(text("A-OPENING", shiftPoint(p(position.center.x, position.center.y + 0.14), offsetX), opening.id, 0.1, "center"));
    }
  }
}

function addAxes(items: DedPrimitive[], graph: StructuralGraphV1, bounds: ReturnType<typeof modelBounds>) {
  graph.axesX.forEach((axis) => { const at = p(axis.coordinate, bounds.maxY + 0.35); items.push({ kind: "circle", layer: "A-GRID", center: at, radius: 0.18 }, text("A-GRID", at, axis.id, 0.12, "center")); });
  graph.axesZ.forEach((axis) => { const at = p(bounds.minX - 0.35, axis.coordinate); items.push({ kind: "circle", layer: "A-GRID", center: at, radius: 0.18 }, text("A-GRID", at, axis.id, 0.12, "center")); });
}

function addStructural(items: DedPrimitive[], graph: StructuralGraphV1, layer: "S-FOUNDATION" | "S-COLUMN" | "S-BEAM") {
  if (layer === "S-FOUNDATION") graph.foundations.forEach((f) => { items.push(line(layer, f.start, f.end)); if (f.kind === "footplat") items.push({ kind: "hatch", layer, boundary: [p(f.start.x - f.topWidth / 2, f.start.y - f.bottomWidth / 2), p(f.start.x + f.topWidth / 2, f.start.y - f.bottomWidth / 2), p(f.start.x + f.topWidth / 2, f.start.y + f.bottomWidth / 2), p(f.start.x - f.topWidth / 2, f.start.y + f.bottomWidth / 2)], pattern: "ANSI31" }); });
  if (layer === "S-COLUMN") graph.columns.forEach((c) => items.push({ kind: "hatch", layer, boundary: [p(c.position.x - c.width / 2, c.position.y - c.depth / 2), p(c.position.x + c.width / 2, c.position.y - c.depth / 2), p(c.position.x + c.width / 2, c.position.y + c.depth / 2), p(c.position.x - c.width / 2, c.position.y + c.depth / 2)], pattern: "ANSI31" }));
  if (layer === "S-BEAM") {
    graph.beams.forEach((b) => {
      items.push(line(layer, b.start, b.end));
    });
    graph.slabs.forEach((slab) => items.push(poly(layer, slab.polygon, true)));
    graph.roofTrusses.forEach((truss) => items.push(line(layer, truss.start, truss.end)));
  }
}

function addRebarDetail(items: DedPrimitive[], schedule: RebarSchedule, x: number, y: number): number {
  const labels: DedPrimitive[] = [text("S-REBAR-DETAIL", p(x + 0.2, y), `${schedule.elementType} | cover ${schedule.coverMm} mm | ${schedule.notation}`, 0.15)];
  const longitudinal = schedule.lines.filter((bar) => bar.role === "pokok" || bar.role === "pelat");
  longitudinal.slice(0, 8).forEach((bar, index) => labels.push({ kind: "circle", layer: "S-REBAR-DETAIL", center: p(x + 0.2 + index * 0.17, y - 0.36), radius: 0.045 }, text("S-REBAR-DETAIL", p(x + 1.65, y - 0.36 - index * 0.22), `${bar.notation} | ${bar.lengthM.toFixed(2)} m | ${bar.weightKg.toFixed(2)} kg`, 0.1)));
  const stirrup = schedule.lines.find((bar) => bar.role.startsWith("sengkang"));
  if (stirrup) { labels.push(poly("S-REBAR-DETAIL", [p(x, y - 1.1), p(x + 0.9, y - 1.1), p(x + 0.9, y - 1.7), p(x, y - 1.7)], true), text("S-REBAR-DETAIL", p(x + 1.05, y - 1.38), `${stirrup.notation} @${stirrup.spacingMm ?? NA} mm`, 0.1)); }
  items.push(...labels); return y - (stirrup ? 2.0 : 1.0);
}

function makeSheet(id: string, title: string, model: BuildingModel, b: ReturnType<typeof modelBounds>, draw: (items: DedPrimitive[]) => void): DedSheet {
  const floorCount = Math.max(1, model.levels.length);
  const widthM = id === "STR-02" ? Math.max(28, (b.maxX - b.minX + 12) * floorCount) : Math.max(18, (b.maxX - b.minX + 8) * floorCount);
  const heightM = id === "STR-03" ? Math.max(24, b.maxY - b.minY + 13) : id === "STR-02" ? Math.max(24, b.maxY - b.minY + 13) : Math.max(18, b.maxY - b.minY + 9);
  const sheet: DedSheet = { id, title, widthM, heightM, primitives: [] };
  sheet.primitives.push(poly("TITLEBLOCK", [p(0.2, 0.2), p(widthM - 0.2, 0.2), p(widthM - 0.2, heightM - 0.2), p(0.2, heightM - 0.2)], true)); addHeader(sheet.primitives, id, title, model); draw(sheet.primitives);
  const dx = 2 - b.minX; const dy = 5 - b.minY;
  sheet.primitives = sheet.primitives.map((item) => {
    if (item.layer === "TITLEBLOCK" && item.kind !== "dimension") return item;
    const shift = (point: DedPoint): DedPoint => p(point.x + dx, point.y + dy);
    switch (item.kind) { case "line": return { ...item, a: shift(item.a), b: shift(item.b) }; case "polyline": return { ...item, points: item.points.map(shift) }; case "arc": case "circle": return { ...item, center: shift(item.center) }; case "text": return { ...item, at: shift(item.at) }; case "hatch": return { ...item, boundary: item.boundary.map(shift) }; case "dimension": return { ...item, a: shift(item.a), b: shift(item.b) }; }
  });
  return avoidTextCollisions(sheet);
}

function avoidTextCollisions(sheet: DedSheet): DedSheet {
  const placed: Array<{ x: number; y: number; width: number; height: number }> = [];
  const intersects = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) => a.x + 0.05 < b.x + b.width && a.x + a.width - 0.05 > b.x && a.y + 0.05 < b.y + b.height && a.y + a.height - 0.05 > b.y;
  const candidates = [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1], [1.5, 0], [-1.5, 0]];
  const primitives = sheet.primitives.flatMap((item) => {
    if (item.kind !== "text" || item.layer === "TITLEBLOCK") { if (item.kind === "text" && item.layer === "TITLEBLOCK") placed.push({ x: item.at.x - item.text.length * item.height * 0.36, y: item.at.y - item.height / 2, width: item.text.length * item.height * 0.72, height: item.height }); return item; }
    const width = Math.max(item.height, item.text.length * item.height * 0.9);
    const height = item.height * 1.25;
    const withLeader = (at: DedPoint): DedPrimitive[] => {
      placed.push({ x: at.x - width / 2, y: at.y - height / 2, width, height });
      if (Math.hypot(at.x - item.at.x, at.y - item.at.y) < 0.05) return [{ ...item, at }];
      return [{ kind: "line", layer: "A-DIM", a: item.at, b: at }, { ...item, at }];
    };
    for (const [dx, dy] of candidates) { const box = { x: item.at.x + dx - width / 2, y: item.at.y + dy - height / 2, width, height }; if (box.x >= 0 && box.y >= 0 && box.x + box.width <= sheet.widthM && box.y + box.height <= sheet.heightM && !placed.some((other) => intersects(box, other))) return withLeader(p(item.at.x + dx, item.at.y + dy)); }
    for (let y = 6; y < sheet.heightM - height; y += 0.5) for (let x = 4; x < sheet.widthM - width; x += 0.5) { const box = { x, y, width, height }; if (!placed.some((other) => intersects(box, other))) return withLeader(p(x + width / 2, y + height / 2)); }
    const fallbackIndex = placed.length;
    const fallback = p(
      Math.min(sheet.widthM - width / 2 - 0.4, Math.max(width / 2 + 0.4, sheet.widthM - width - 1.2)),
      Math.min(sheet.heightM - height / 2 - 0.5, 6 + (fallbackIndex % 18) * 0.55),
    );
    return withLeader(fallback);
  });
  return { ...sheet, primitives };
}

export function buildDedSheets(input: BuildingModel | DedBuildInput, options: DedBuildOptions = {}): DedSheet[] {
  const source = "model" in input ? input : { model: input }; const model = source.model; const graph = source.structural ?? buildStructuralGraph(model); const mep = source.mep ?? model.mep; const analysis = source.analysis; const b = modelBounds(model);
  const roomsByLevel = [...new Set(model.rooms.map((room) => room.level))].sort((a, z) => a - z);
  const openings = model.openings ?? [];
  const ars = makeSheet("ARS-01", "DENAH ARSITEKTUR", model, b, (items) => { let labelIndex = 0; for (const level of roomsByLevel) { const floorDx = level * (b.maxX - b.minX + 2); const levelWalls = (model.walls ?? []).filter((wall) => wall.level === level); addWallPlan(items, levelWalls, openings.filter((opening) => opening.level === undefined || opening.level === level), floorDx); model.rooms.filter((room) => room.level === level).forEach((room) => { const c = centerOf(room); const anchor = p(c.x + floorDx, c.y); const label = p(b.maxX + 1.2, 5 + labelIndex++ * 0.42); items.push(poly("A-WALL", shiftPolygon(room.polygon, floorDx), true), line("A-DIM", anchor, label), text("A-WALL", label, `L${level} ${room.name} | ${polygonArea(room.polygon).toFixed(2)} m²`, 0.14, "left")); }); } addDimensions(items, model, b); const y = 4.25; items.push(text("TITLEBLOCK", p(b.minX, y), "JADWAL KUSEN", 0.14)); openings.slice(0, 12).forEach((opening, index) => items.push(text("TITLEBLOCK", p(b.minX, y + 0.28 + index * 0.32), `${opening.id} | ${opening.kind ?? opening.type ?? NA} | ${opening.width.toFixed(2)} x ${(opening.height ?? 0).toFixed(2)} m`, 0.1))); if (!openings.length) items.push(text("TITLEBLOCK", p(b.minX, y + 0.28), NA, 0.1)); });
  const arsContinuation = openings.length > 12 ? makeSheet("ARS-01A", "JADWAL KUSEN LANJUTAN", model, b, (items) => { items.push(text("TITLEBLOCK", p(0.6, 4.25), "JADWAL KUSEN LANJUTAN", 0.14)); openings.slice(12).forEach((opening, index) => items.push(text("TITLEBLOCK", p(0.6, 4.65 + index * 0.32), `${opening.id} | ${opening.kind ?? opening.type ?? NA} | ${opening.width.toFixed(2)} x ${(opening.height ?? 0).toFixed(2)} m`, 0.1))); }) : null;
  const str1 = makeSheet("STR-01", "PONDASI, FOOTPLAT, SLOOF", model, b, (items) => { addAxes(items, graph, b); addStructural(items, graph, "S-FOUNDATION"); addStructural(items, graph, "S-BEAM"); addDimensions(items, model, b); });
  const str2 = makeSheet("STR-02", "KOLOM, BALOK, PELAT, KUDA-KUDA", model, b, (items) => {
    addStructural(items, graph, "S-COLUMN");
    addStructural(items, graph, "S-BEAM");
    const columnSummary = new Map<string, number>();
    for (const column of graph.columns) {
      const key = `${column.kind} L${column.level}`;
      columnSummary.set(key, (columnSummary.get(key) ?? 0) + 1);
    }
    [...columnSummary.entries()].forEach(([label, count], index) => {
      items.push(text("S-COLUMN", p(b.minX + 4.5, 5.5 + index * 0.42), `${label} (${count})`, 0.1, "left"));
    });
  });
  const str3 = makeSheet("STR-03", "DETAIL PENAMPANG DAN PEMBESIAN", model, b, (items) => { let y = b.maxY + 5; for (const schedule of graph.rebarSchedules) y = addRebarDetail(items, schedule, b.minX, y); if (!graph.rebarSchedules.length) items.push(text("S-REBAR-DETAIL", p(b.minX, y), NA, 0.15)); });
  const mep1 = makeSheet("MEP-01", "LISTRIK, LAMPU, SAKLAR, STOPKONTAK", model, b, (items) => { addWallPlan(items, model.walls ?? [], model.openings ?? []); mep?.electrical.lighting.forEach((lamp) => items.push({ kind: "circle", layer: "E-LIGHTING", center: p(lamp.x, lamp.y), radius: 0.13 })); mep?.electrical.switches.forEach((sw) => { items.push({ kind: "arc", layer: "E-LIGHTING", center: p(sw.x, sw.y), radius: 0.32, startAngle: 0, endAngle: Math.PI / 2 }); sw.controls.forEach((_control, index) => items.push(line("E-LIGHTING", p(sw.x, sw.y), p(sw.x + 0.12 * (index + 1), sw.y + 0.12 * (index + 1))))); }); mep?.electrical.outlets.forEach((outlet) => items.push({ kind: "circle", layer: "E-POWER", center: p(outlet.x, outlet.y), radius: 0.09 })); let y = b.minY + 4.25; items.push(text("TITLEBLOCK", p(b.maxX + 0.8, y), "TABEL LUX / SIRKUIT", 0.14)); y += 0.4; for (const row of mep?.electrical.luxSummary ?? []) { items.push(text("TITLEBLOCK", p(b.maxX + 0.8, y), `${row.roomName}: ${row.achievedLux}/${row.targetLux} lx`, 0.1)); y += 0.32; } y += 0.4; for (const circuit of mep?.electrical.circuits ?? []) { items.push(text("TITLEBLOCK", p(b.maxX + 0.8, y), `${circuit.label} ${circuit.breakerA}A`, 0.1)); y += 0.32; } if (!mep) items.push(text("TITLEBLOCK", p(b.maxX + 0.8, y), NA, 0.14)); });
  const plumbingItems = [...(mep?.plumbing.pipes ?? []).map((pipe) => `${pipe.network} Ø${pipe.diameterInch}\"`), ...(mep?.plumbing.fixtures.filter((item) => ["grease_trap", "roof_tank", "bio_septic_tank", "soakaway"].includes(item.kind)) ?? []).map((fixture) => fixture.label), `UTARA ↑ | BEARING ${options.roadBearingDeg ?? model.roadDirection ?? NA}°`];
  const makeMep2 = (id: string, start: number, continuation: boolean) => { const sheet = makeSheet(id, continuation ? "PLUMBING, SANITASI, DAFTAR LANJUTAN" : "PLUMBING, SANITASI, AIRFLOW, ORIENTASI", model, b, (items) => { if (!continuation) { mep?.plumbing.pipes.forEach((pipe) => items.push(poly(pipeLayer(pipe), pipe.points))); mep?.plumbing.fixtures.forEach((fixture) => items.push({ kind: "circle", layer: fixture.network === "clean_water" || fixture.network === "rainwater" ? "P-WATER-CLEAN" : "P-WATER-WASTE", center: p(fixture.x, fixture.y), radius: 0.1 })); const airflowEdges = analysis?.air.graph.edges ?? []; const fallbackEdges = airflowEdges.length ? airflowEdges : model.rooms.slice(0, -1).map((room, index) => ({ from: room.id, to: model.rooms[index + 1]?.id ?? "" })); for (const edge of fallbackEdges) { const from = model.rooms.find((room) => room.id === edge.from); const to = model.rooms.find((room) => room.id === edge.to); if (from && to) { const a = centerOf(from); const z = centerOf(to); items.push(line("B-AIRFLOW", a, z), { kind: "polyline", layer: "B-AIRFLOW", points: [p(z.x - 0.1, z.y - 0.1), p(z.x, z.y), p(z.x + 0.1, z.y - 0.1)] }); } } } const panelX = b.maxX + 0.8; const panelY = b.minY + 4.25; items.push(text("TITLEBLOCK", p(panelX, panelY), continuation ? "JARINGAN PIPA / SANITASI LANJUTAN" : "JARINGAN PIPA / SANITASI", 0.14)); plumbingItems.slice(start, start + 10).forEach((label, index) => items.push(text("TITLEBLOCK", p(panelX, panelY + 0.4 + index * 0.32), label, 0.1))); }); return { ...sheet, metadata: { ...sheet.metadata, plumbingItemStart: start, plumbingItemCount: Math.max(0, Math.min(10, plumbingItems.length - start)) } }; };
  const mep2 = makeMep2("MEP-02", 0, false); const mepContinuations = Array.from({ length: Math.ceil(Math.max(0, plumbingItems.length - 10) / 10) }, (_, index) => makeMep2(`MEP-02${String.fromCharCode(65 + index)}`, 10 + index * 10, true));
  return [ars, ...(arsContinuation ? [arsContinuation] : []), str1, str2, str3, mep1, mep2, ...mepContinuations];
}

function pipeLayer(pipe: PipeSegment): DedLayer { return pipe.network === "clean_water" || pipe.network === "rainwater" ? "P-WATER-CLEAN" : "P-WATER-WASTE"; }
export { DED_LAYERS };
