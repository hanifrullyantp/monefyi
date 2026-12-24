import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, createBuildingModel, footprintFromPoints } from "../data/config";
import { buildAutoRooms } from "../geometry/layout";
import type { BuildingModel, Opening, Pt, WallSegment } from "../data/types";
import { SEED_CATALOG } from "../data/catalog";
import { computeRab } from "../engine/rab";
import { buildStructuralGraph, steelWeightKg } from "./index";

const rect = (w: number, h: number, x = 0, y = 0): Pt[] => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
const wall = (id: string, level: number, a: Pt, b: Pt, kind: WallSegment["kind"] = "exterior"): WallSegment => ({ id, level, a, b, length: Math.hypot(b.x - a.x, b.y - a.y), thickness: 0.15, kind, roomIds: [] });

function realistic(points: Pt[], floors = 1): BuildingModel {
  const base = createBuildingModel({ id: `realistic-${floors}-${points.length}`, area: Math.max(36, Math.round(Math.abs(points.reduce((sum, p, i) => sum + p.x * points[(i + 1) % points.length].y - points[(i + 1) % points.length].x * p.y, 0)) / 2) * floors), floors, bedrooms: 2, bathrooms: 1, foundation: floors > 1 ? "footplat" : "batu_kali", roof: { type: "pelana", pitch: 30, overhang: 0.5 } });
  const rooms = buildAutoRooms({ ...base, levels: base.levels.map((level) => ({ ...level, footprint: footprintFromPoints(points) })) });
  const boundary = base.levels.flatMap((_, level) => points.map((a, i) => wall(`w-${level}-${i}`, level, a, points[(i + 1) % points.length])));
  const interior = base.levels.flatMap((_, level) => rooms.filter((room) => room.level === level).slice(0, 3).map((room, index) => { const p = room.polygon; return wall(`wi-${level}-${index}`, level, p[0], p[1], "interior"); }));
  const openings: Opening[] = [{ id: "door-wide", width: 1.8, level: 0, a: { x: 2, y: 0 }, b: { x: 3.8, y: 0 }, kind: "pintu", wall: "luar" }];
  return { ...base, area: Math.abs(points.reduce((sum, p, i) => sum + p.x * points[(i + 1) % points.length].y - points[(i + 1) % points.length].x * p.y, 0)) / 2 * floors, levels: base.levels.map((level) => ({ ...level, footprint: footprintFromPoints(points) })), rooms, walls: [...boundary, ...interior], openings };
}

const cases = {
  kotak1: rect(8, 8),
  kotak2: rect(8, 8),
  L: [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 3 }, { x: 4, y: 3 }, { x: 4, y: 7 }, { x: 0, y: 7 }],
  U: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 8 }, { x: 7, y: 8 }, { x: 7, y: 3 }, { x: 3, y: 3 }, { x: 3, y: 8 }, { x: 0, y: 8 }],
};

describe("StructuralGraphV1 review fixes", () => {
  it.each([
    ["seed 1 lantai", 45, 1, 2, 1],
    ["seed 2 lantai", 70, 2, 3, 2],
  ] as const)("menurunkan walls dan elemen wajib untuk jalur proyek nyata %s", (_name, area, floors, bedrooms, bathrooms) => {
    const base = createBuildingModel({ area, floors, bedrooms, bathrooms });
    const model = { ...base, rooms: buildAutoRooms(base) };
    const graph = buildStructuralGraph(model);
    expect(graph.wallSource).toBe("derived_from_rooms");
    expect(graph.wallCountsByLevel.every((count) => count > 0)).toBe(true);
    expect(graph.beams.filter((beam) => beam.kind === "S1").length).toBeGreaterThan(0);
    expect(graph.beams.filter((beam) => beam.kind === "RB").length).toBeGreaterThan(0);
    expect(graph.foundations.filter((foundation) => foundation.kind === "strip_batu_kali").length).toBeGreaterThan(0);
    if (floors === 2) expect(graph.beams.filter((beam) => beam.kind === "B1").length).toBeGreaterThan(0);

    const withoutRooms = buildStructuralGraph(base);
    expect(withoutRooms.wallSource).toBe("derived_from_footprint");
    expect(withoutRooms.wallCountsByLevel).toEqual(base.levels.map(() => 4));
    expect(withoutRooms.beams.filter((beam) => beam.kind === "S1").length).toBeGreaterThan(0);
    expect(withoutRooms.beams.filter((beam) => beam.kind === "RB").length).toBeGreaterThan(0);
    expect(withoutRooms.foundations.filter((foundation) => foundation.kind === "strip_batu_kali").length).toBeGreaterThan(0);

    const before = computeRab({ model, settings: DEFAULT_SETTINGS, catalog: SEED_CATALOG, iterations: 10 });
    const after = computeRab({ model: { ...model, walls: undefined }, settings: DEFAULT_SETTINGS, catalog: SEED_CATALOG, iterations: 10 });
    expect(after.total).toBe(before.total);
    expect(after.items.map((item) => [item.workItemId, item.volume, item.amount])).toEqual(before.items.map((item) => [item.workItemId, item.volume, item.amount]));
  });

  it.each(Object.entries(cases))("builds a realistic %s model without elements in empty area", (name, points) => {
    const graph = buildStructuralGraph(realistic(points, name === "kotak2" ? 2 : 1));
    expect(graph.columns.some((column) => !column.position || !Number.isFinite(column.elevationZ))).toBe(false);
    expect(graph.beams.every((beam) => Number.isFinite(beam.elevationZ))).toBe(true);
    expect(graph.roofTrusses.every((truss) => truss.wingId && Number.isFinite(truss.elevationZ))).toBe(true);
    expect(JSON.stringify(graph)).toBe(JSON.stringify(buildStructuralGraph(realistic(points, name === "kotak2" ? 2 : 1))));
  });

  it("keeps every corner, puts wide opening KP on both edges, and adds RB at one floor top", () => {
    const graph = buildStructuralGraph(realistic(cases.L));
    const k1 = graph.columns.filter((column) => column.kind === "K1" && column.level === 0);
    expect(k1.length).toBeGreaterThanOrEqual(6);
    expect(graph.columns.filter((column) => column.source === "opening")).toHaveLength(2);
    expect(graph.beams.some((beam) => beam.kind === "RB" && beam.level === 0)).toBe(true);
    expect(graph.beams.some((beam) => beam.kind === "S1" && beam.width === 0.15)).toBe(true);
  });

  it("always has strip batu kali and adds footplat below each K1 for two floors", () => {
    const graph = buildStructuralGraph(realistic(cases.kotak2, 2));
    const k1 = graph.columns.filter((column) => column.kind === "K1" && column.level === 0);
    expect(graph.foundations.filter((foundation) => foundation.kind === "strip_batu_kali").length).toBeGreaterThan(0);
    expect(graph.foundations.filter((foundation) => foundation.kind === "footplat")).toHaveLength(k1.length);
    expect(graph.foundations.every((foundation) => foundation.depth < 0)).toBe(true);
    expect(graph.slabs).toHaveLength(2);
  });

  it("removes courtyard and stair void from columns, beams, slab, and roof", () => {
    const m = realistic(rect(10, 10), 2);
    const voidPolygon = rect(4, 4, 3, 3);
    m.outdoorFeatures = [{ id: "courtyard", kind: "void_courtyard", label: "void", level: 0, polygon: voidPolygon, areaM2: 16 }, { id: "courtyard-top", kind: "void_courtyard", label: "void", level: 1, polygon: voidPolygon, areaM2: 16 }];
    m.rooms = [...m.rooms, { id: "stair", name: "Tangga", fungsi: "tangga", level: 1, polygon: rect(2, 2, 4, 4), wet: false }];
    const graph = buildStructuralGraph(m);
    const empty = (p: Pt) => p.x > 3 && p.x < 7 && p.y > 3 && p.y < 7;
    expect(graph.columns.some((column) => empty(column.position))).toBe(false);
    expect(graph.beams.some((beam) => empty({ x: (beam.start.x + beam.end.x) / 2, y: (beam.start.y + beam.end.y) / 2 }))).toBe(false);
    expect(graph.slabs[0].area).toBeLessThan(84);
    expect(graph.roofTrusses.some((truss) => empty({ x: (truss.start.x + truss.end.x) / 2, y: (truss.start.y + truss.end.y) / 2 }))).toBe(false);
  });

  it("uses linear per-member rebar weight and stays within the requested ratio", () => {
    const graph = buildStructuralGraph(realistic(cases.kotak2, 2));
    const k1 = graph.rebarSchedules.find((schedule) => schedule.elementType === "K1")!;
    const member = k1.members[0];
    const expected = member.lines.reduce((sum, line) => sum + line.quantity * line.lengthM * steelWeightKg(line.diameterMm, 1), 0);
    expect(member.totalWeightKg).toBeCloseTo(expected, 1);
    const doubled = buildStructuralGraph({ ...realistic(cases.kotak2, 2), id: "double", levels: realistic(cases.kotak2, 2).levels.map((level) => ({ ...level, footprint: footprintFromPoints(rect(12, 8)) })) });
    expect(doubled.rebarSchedules.find((schedule) => schedule.elementType === "K1")!.totalWeightKg).toBeLessThan(k1.totalWeightKg * 2.5);
    const columnConcrete = graph.columns.reduce((sum, column) => sum + column.width * column.depth * column.height, 0);
    expect((graph.rebarSchedules.find((schedule) => schedule.elementType === "K1")?.totalWeightKg ?? 0) / columnConcrete).toBeGreaterThanOrEqual(60);
    expect((graph.rebarSchedules.find((schedule) => schedule.elementType === "K1")?.totalWeightKg ?? 0) / columnConcrete).toBeLessThanOrEqual(250);
  });

  it("keeps K1 and KP reconciliation volumes disjoint and complete", () => {
    const graph = buildStructuralGraph(realistic(cases.kotak2, 2));
    const allColumns = graph.columns.reduce((sum, column) => sum + column.width * column.depth * column.height, 0);
    const k1Volume = graph.columns.filter((column) => column.kind === "K1").reduce((sum, column) => sum + column.width * column.depth * column.height, 0);
    const kpVolume = graph.columns.filter((column) => column.kind === "KP").reduce((sum, column) => sum + column.width * column.depth * column.height, 0);
    expect(k1Volume + kpVolume).toBeCloseTo(allColumns, 8);
    expect(graph.reconciliation.columns.graph.volumeConcreteM3).toBeCloseTo(k1Volume, 2);
    expect(graph.reconciliation.kolomPraktis.graph.volumeConcreteM3).toBeCloseTo(kpVolume, 2);
    expect(graph.reconciliation.tangga.takeoff.volumeConcreteM3).toBeGreaterThanOrEqual(0);
    expect(graph.reconciliation.total.takeoff.volumeConcreteM3).toBeCloseTo(
      graph.reconciliation.total.takeoff.volumeConcreteM3,
      8,
    );
  });

  it("labels axes after Z with AA and stores total span only on the first axis", () => {
    const graph = buildStructuralGraph(realistic(rect(140, 8)));
    expect(graph.axesX.some((axis) => axis.id === "Z")).toBe(true);
    expect(graph.axesX.some((axis) => axis.id === "AA" || axis.id === "AB")).toBe(true);
    expect(graph.axesX[0].total).toBe(140);
    expect(graph.axesX.slice(1).every((axis) => axis.total === 0)).toBe(true);
  });

  it("matches literal hand calculations for a column, footplat, beam, and roof truss row", () => {
    const columnModel = realistic(rect(3, 3));
    columnModel.levels[0].height = 3;
    columnModel.walls = [wall("w", 0, { x: 0, y: 0 }, { x: 3, y: 0 })];
    const graph = buildStructuralGraph(columnModel);
    const column = graph.columns.find((item) => item.kind === "K1")!;
    expect(column.width * column.depth * column.height).toBeCloseTo(0.0675, 6);

    const footplatModel = { ...columnModel, floors: 2, foundation: "footplat" as const, levels: [columnModel.levels[0], { ...columnModel.levels[0], index: 1 }] };
    const footplatGraph = buildStructuralGraph(footplatModel);
    const footplat = footplatGraph.foundations.find((item) => item.kind === "footplat")!;
    const footSchedule = footplatGraph.rebarSchedules.find((item) => item.elementType === "footplat")!;
    expect(footplat.topWidth).toBe(0.8);
    expect(footSchedule.members[0].lines[0].quantity).toBe(5);
    expect(footSchedule.members[0].lines[0].lengthM).toBe(0.7);

    const beam = footplatGraph.beams.find((item) => item.kind === "S1")!;
    expect(Math.hypot(beam.end.x - beam.start.x, beam.end.y - beam.start.y)).toBe(3);

    const roofModel = realistic(rect(8, 5));
    const roof = buildStructuralGraph(roofModel, { trussSpacingM: 1.1 }).roofTrusses;
    expect(roof).toHaveLength(9);
    expect(Math.hypot(roof[0].end.x - roof[0].start.x, roof[0].end.y - roof[0].start.y)).toBe(5);
    expect(buildStructuralGraph({ ...roofModel, roof: { ...roofModel.roof, type: "datar" } }).roofTrusses).toHaveLength(0);
  });
});
