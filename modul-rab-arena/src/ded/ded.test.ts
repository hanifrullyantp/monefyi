import { describe, expect, it } from "vitest";
import { createBuildingModel } from "../data/config";
import { buildAutoRooms } from "../geometry/layout";
import { buildDedSheets, exportAllDxf, renderSheetSvg } from "./index";
import { exportSheetDxf } from "./dxfExporter";
import type { DedSheet } from "./primitives";
import { synthesizeMep } from "../mep";
import { buildEngineeringAnalysis } from "../mep/engineeringAnalysis";

const parsePairs = (dxf: string) => { const lines = dxf.trim().split(/\r?\n/); expect(lines.length % 2).toBe(0); return Array.from({ length: lines.length / 2 }, (_, index) => [lines[index * 2], lines[index * 2 + 1]]); };
const model = (shape: "kotak" | "L", floors = 1) => { const base = createBuildingModel({ id: `ded-${shape}-${floors}`, name: `DED ${shape}`, area: shape === "L" ? 70 : 64, floors }); const rooms = buildAutoRooms(base); return { ...base, rooms, walls: base.walls ?? [] }; };

describe("DED CAD sheets", () => {
  it.each([["kotak", 1], ["L", 1], ["kotak", 2]] as const)("creates at least six finite sheets for %s %s", (shape, floors) => { const input = model(shape, floors); const mep = synthesizeMep({ rooms: input.rooms, levels: input.levels, walls: input.walls, openings: input.openings, footprint: input.levels[0]?.footprint.points }); const sheets = buildDedSheets({ model: { ...input, mep }, mep }); expect(sheets.length).toBeGreaterThanOrEqual(6); expect(JSON.stringify(sheets)).not.toMatch(/NaN|Infinity/); expect(sheets[0].primitives.length).toBeGreaterThan(0); });
  it("renders escaped SVG and balanced DXF with unique handles and registered layers", () => { const input = model("kotak"); const sheets = buildDedSheets(input); const svg = renderSheetSvg(sheets[0], { theme: "dark", paper: "A3" }); expect(svg.startsWith("<svg ")).toBe(true); expect(svg).toContain("#0B1218"); expect(svg).not.toContain("<script"); const dxf = exportAllDxf(sheets)["ARS-01"]; const pairs = parsePairs(dxf); expect(pairs[pairs.length - 1]).toEqual(["0", "EOF"]); const handles = pairs.filter(([code]) => code === "5").map(([, value]) => value); expect(new Set(handles).size).toBe(handles.length); expect(new Set(pairs.filter(([code]) => code === "8").map(([, value]) => value))).toEqual(new Set(["0", "TITLEBLOCK", "A-WALL", "A-DIM"])); });
  it("uses exact standard scale and keeps text at least 1.8 mm", () => {
    const sheet: DedSheet = { id: "SCALE", title: "Scale", widthM: 8, heightM: 4, primitives: [
      { kind: "line", layer: "A-WALL", a: { x: 0, y: 0 }, b: { x: 8, y: 0 } },
      { kind: "text", layer: "TITLEBLOCK", at: { x: 0, y: 1 }, text: "SKALA 1:100", height: 0.01 },
    ] };
    const svg = renderSheetSvg(sheet, { paper: "A3", theme: "mono", scale: 100 });
    expect(svg).toContain('data-scale="1:100"');
    expect(svg).toContain('viewBox="0 0 420 297"');
    expect(svg).toMatch(/font-size="0\.18" data-paper-height-mm="1\.8"/);
    expect(svg).toContain('stroke-width="0.5"');
  });
  it("exports the same L-shape orientation by flipping only DXF Y coordinates", () => {
    const sheet: DedSheet = { id: "L", title: "L", widthM: 12, heightM: 10, primitives: [
      { kind: "polyline", layer: "A-WALL", points: [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 3 }, { x: 3, y: 3 }, { x: 3, y: 10 }, { x: 0, y: 10 }], closed: true },
      { kind: "text", layer: "TITLEBLOCK", at: { x: 1, y: 2 }, text: "L", height: 0.2, rotation: 0 },
      { kind: "arc", layer: "A-OPENING", center: { x: 2, y: 2 }, radius: 1, startAngle: 0, endAngle: Math.PI / 2 },
    ] };
    const dxf = exportSheetDxf(sheet);
    expect(dxf).toContain("20\n10\n");
    expect(dxf).toContain("20\n7\n");
    expect(dxf).toContain("50\n-90\n51\n0\n");
    expect(dxf).toContain("50\n-90\n51\n0\n");
    expect(dxf).toContain("1\nL\n50\n0\n");
  });
  it("assigns paper stroke widths by layer", () => {
    const sheet: DedSheet = { id: "WEIGHT", title: "Weight", widthM: 4, heightM: 4, primitives: [
      { kind: "line", layer: "A-WALL", a: { x: 0, y: 0 }, b: { x: 1, y: 0 } },
      { kind: "line", layer: "A-OPENING", a: { x: 0, y: 1 }, b: { x: 1, y: 1 } },
      { kind: "line", layer: "A-DIM", a: { x: 0, y: 2 }, b: { x: 1, y: 2 } },
    ] };
    const svg = renderSheetSvg(sheet, { paper: "A3" });
    expect(svg.match(/stroke-width="0\.5"/g)?.length).toBe(1);
    expect(svg.match(/stroke-width="0\.25"/g)?.length).toBe(1);
    expect(svg.match(/stroke-width="0\.13"/g)?.length).toBeGreaterThanOrEqual(1);
  });
  it("keeps continuation sheets complete when plumbing exceeds the primary table", () => {
    const input = model("kotak", 2);
    const mep = synthesizeMep({ rooms: input.rooms, levels: input.levels, walls: input.walls, openings: input.openings, footprint: input.levels[0]?.footprint.points });
    const sheets = buildDedSheets({ model: { ...input, mep }, mep });
    const plumbingCount = mep.plumbing.pipes.length + mep.plumbing.fixtures.filter((fixture) => ["grease_trap", "roof_tank", "bio_septic_tank", "soakaway"].includes(fixture.kind)).length + 1;
    const labels = sheets.filter((sheet) => sheet.id.startsWith("MEP-02"));
    expect(sheets.some((sheet) => sheet.id === "MEP-02A")).toBe(plumbingCount > 10);
    expect(labels.reduce((sum, sheet) => sum + Number(sheet.metadata?.plumbingItemCount ?? 0), 0)).toBe(plumbingCount);
  });
  it("renders real room airflow in SVG and DXF from the engineering analysis", () => {
    const input = model("kotak");
    const mep = synthesizeMep({ rooms: input.rooms, levels: input.levels, walls: input.walls, openings: input.openings, footprint: input.levels[0]?.footprint.points });
    const analysis = buildEngineeringAnalysis({
      rooms: input.rooms,
      levels: input.levels,
      walls: input.walls,
      openings: input.openings,
      furniture: input.furniture,
      gardens: input.gardens,
      landWidthM: input.levels[0]?.footprint.width,
      landDepthM: input.levels[0]?.footprint.depth,
      footprint: input.levels[0]?.footprint.points,
      plumbingResult: mep.plumbing,
      roadBearingDeg: input.roadDirection,
    });
    const sheets = buildDedSheets({ model: { ...input, mep }, mep, analysis });
    const airflow = sheets.find((sheet) => sheet.id === "MEP-02");
    expect(airflow).toBeDefined();
    expect(airflow?.primitives.some((item) => item.layer === "B-AIRFLOW")).toBe(true);
    const svg = renderSheetSvg(airflow!, { paper: "A3", theme: "mono" });
    const dxf = exportSheetDxf(airflow!);
    expect(svg).toContain('data-layer="B-AIRFLOW"');
    expect(dxf).toContain("8\nB-AIRFLOW\n");
  });
});
