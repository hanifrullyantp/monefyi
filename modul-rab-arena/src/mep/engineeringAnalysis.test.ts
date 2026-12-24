import { describe, expect, it } from "vitest";
import type { Level, Opening, Room, RoomFunction } from "../data/types";
import { searchArchitecturalLayouts } from "../architecture/search";
import { buildEngineeringAnalysis } from "./engineeringAnalysis";
import type { PipeSegment, PlumbingResult } from "./types";

function room(id: string, fungsi: RoomFunction, x: number, y: number, w: number, h: number, level = 0): Room {
  return {
    id,
    name: id,
    fungsi,
    level,
    wet: fungsi === "dapur" || fungsi === "kamar_mandi" || fungsi === "cuci",
    polygon: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }],
  };
}

function exteriorWindow(id: string, roomId: string, x: number, y: number, width: number, glassAreaM2: number): Opening {
  return { id, kind: "jendela", roomIds: [roomId], toExterior: true, wall: "luar", width, glassAreaM2, a: { x, y }, b: { x: x + width, y } };
}

function testPipe(id: string, from: string, to: string, lengthM: number, level: number, x0: number, x1: number): PipeSegment {
  return {
    id,
    network: "blackwater",
    from,
    to,
    diameterInch: 4,
    lengthM,
    slopePct: 2,
    level,
    material: 'PVC D 4"',
    points: [{ x: x0, y: 0 }, { x: x1, y: 0 }],
    trunk: false,
  };
}

function plumbingWithPipes(pipes: PipeSegment[]): PlumbingResult {
  return {
    fixtures: [],
    pipes,
    cleanWaterTrunkM: 0,
    cleanWaterBranchM: 0,
    blackwaterTrunkM: 0,
    blackwaterBranchM: 0,
    greywaterTrunkM: 0,
    greywaterBranchM: 0,
    rainwaterM: 0,
    condensateM: 0,
    septicVolumeM3: 0,
    soakawayCount: 0,
    greaseTrapCount: 0,
    floorDrainCount: 0,
    wetWallBonus: 0,
    verticalShaftOk: true,
    fixturePointCount: 0,
    fixtureBreakdown: {},
  };
}

describe("buildEngineeringAnalysis", () => {
  it("menganalisis kandidat nyata NextGen tanpa kehilangan graf MEP", () => {
    const candidate = searchArchitecturalLayouts(
      { area: 70, floors: 1, bedrooms: 3, bathrooms: 2, roadDirection: 0, seed: 45 },
      1,
      undefined,
      { nextGen: true },
    )[0]!;
    const report = buildEngineeringAnalysis({
      rooms: candidate.rooms,
      levels: candidate.levels,
      walls: candidate.walls,
      openings: candidate.openings,
      furniture: candidate.furniture,
      gardens: candidate.gardens,
      footprint: candidate.levels[0]?.footprint.points,
      bioclimatic: candidate.bioclimatic,
      seed: candidate.seed,
    });
    expect(report.rooms.length).toBe(candidate.rooms.length);
    expect(report.electrical.mcbGroups.length).toBeGreaterThan(0);
    expect(report.air.graph.nodes.length).toBeGreaterThan(0);
    expect(report.plumbing.pipes.length).toBeGreaterThan(0);
    console.log(`NextGen candidate gravity pipe warnings: ${report.plumbing.pipes.filter((pipe) => pipe.warning).length}`);
    expect(JSON.stringify(report)).not.toContain("undefined");
  });

  it("menghitung lux dan WFR exterior secara tangan", () => {
    const living = room("living", "ruang_tamu", 0, 0, 4, 4);
    const bathroom = room("bath", "kamar_mandi", 4, 0, 2, 2);
    const openings: Opening[] = [
      exteriorWindow("window", living.id, 0, 0, 2, 1.6),
      { id: "interior", kind: "jendela", roomIds: [living.id, bathroom.id], wall: "dalam", width: 3, glassAreaM2: 8 },
    ];
    const report = buildEngineeringAnalysis({ rooms: [living, bathroom], openings, seed: 2 });
    const row = report.rooms.find((value) => value.roomId === living.id)!;
    expect(row.areaM2).toBe(16);
    expect(row.targetLux).toBe(175);
    expect(row.exteriorDaylightOpeningM2).toBe(1.6);
    expect(row.wfrPercent).toBe(10);
    expect(row.statusWfr).toBe("Memenuhi ≥10%");
    expect(row.achievedLux).toBeGreaterThanOrEqual(row.targetLux * 0.92);
    expect(report.plumbing.assumptions.some((assumption) => assumption.includes("-0,60 m"))).toBe(true);
  });

  it("merantai dua pipa 5 m dan 10 m dari elevasi -0,30 m menjadi -0,60 m tanpa warning", () => {
    const bath = room("bath", "kamar_mandi", 0, 0, 2, 2);
    const plumbingResult = plumbingWithPipes([
      testPipe("p1", "closet", "wet-stack", 5, 0, 0, 5),
      testPipe("p2", "wet-stack", "bio-septic", 10, 0, 5, 15),
      testPipe("p3", "bio-septic", "soakaway", 1, 0, 15, 16),
    ]);
    const report = buildEngineeringAnalysis({
      rooms: [bath],
      plumbingResult,
      tankInletElevationM: -0.65,
      seed: 4,
    });
    expect(report.plumbing.pipes.map((pipe) => pipe.elevationStartM)).toEqual([-0.3, -0.4, -0.6]);
    expect(report.plumbing.pipes.map((pipe) => pipe.elevationEndM)).toEqual([-0.4, -0.6, -0.62]);
    expect(report.plumbing.pipes[1].elevationEndM).toBe(-0.6);
    expect(report.plumbing.pipes.every((pipe) => !pipe.warning)).toBe(true);
    expect(report.plumbing.treatmentSequence).toContain("closet -> wet-stack -> bio-septic -> soakaway");
  });

  it("memberi warning beserta sisa beda tinggi hanya saat akhir jalur di bawah inlet", () => {
    const bath = room("bath", "kamar_mandi", 0, 0, 2, 2);
    const plumbingResult = plumbingWithPipes([
      testPipe("p1", "closet", "wet-stack", 5, 0, 0, 5),
      testPipe("p2", "wet-stack", "bio-septic", 20, 0, 5, 25),
      testPipe("p3", "bio-septic", "soakaway", 1, 0, 25, 26),
    ]);
    const report = buildEngineeringAnalysis({ rooms: [bath], plumbingResult, tankInletElevationM: -0.55, seed: 5 });
    const septicPipe = report.plumbing.pipes.find((pipe) => pipe.to === "bio-septic")!;
    expect(septicPipe.elevationEndM).toBe(-0.8);
    expect(septicPipe.warning).toContain("0.25 m di bawah inlet");
  });

  it("memakai tinggi Level 3,5 m untuk stack vertikal dan tidak menerapkan slope horizontal", () => {
    const ground = room("ground", "kamar_mandi", 0, 0, 2, 2, 0);
    const upper = room("upper", "kamar_mandi", 3, 0, 2, 2, 1);
    const levels: Level[] = [
      { index: 0, height: 3.5, footprint: { shape: "persegi", width: 5, depth: 5, points: [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 5 }, { x: 0, y: 5 }] } },
      { index: 1, height: 3.5, footprint: { shape: "persegi", width: 5, depth: 5, points: [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 5 }, { x: 0, y: 5 }] } },
    ];
    const plumbingResult = plumbingWithPipes([
      testPipe("vertical", "upper-closet", "wet-stack", 3.5, 1, 2, 2),
      testPipe("horizontal", "wet-stack", "bio-septic", 5, 0, 2, 7),
      testPipe("outlet", "bio-septic", "soakaway", 1, 0, 7, 8),
    ]);
    const report = buildEngineeringAnalysis({ rooms: [ground, upper], levels, plumbingResult, seed: 6 });
    expect(report.plumbing.pipes[0].elevationStartM).toBe(3.2);
    expect(report.plumbing.pipes[0].verticalDropM).toBe(3.5);
    expect(report.plumbing.pipes[0].slopePercent).toBe(0);
    expect(report.plumbing.pipes[0].elevationEndM).toBe(-0.3);
    expect(report.plumbing.pipes[1].slopePercent).toBe(2);
    expect(report.plumbing.assumptions.some((assumption) => assumption.includes("Level.height"))).toBe(true);
  });

  it("mendeteksi lintasan putus dan siklus graf plumbing", () => {
    const bath = room("bath", "kamar_mandi", 0, 0, 2, 2);
    const report = buildEngineeringAnalysis({
      rooms: [bath],
      plumbingResult: plumbingWithPipes([
        testPipe("loop-a", "a", "b", 1, 0, 0, 1),
        testPipe("loop-b", "b", "a", 1, 0, 1, 2),
      ]),
      seed: 7,
    });
    expect(report.plumbing.treatmentWarnings.join(" ")).toContain("Siklus terdeteksi");
    expect(report.plumbing.treatmentWarnings.join(" ")).toContain("terputus sebelum resapan");
  });

  it("menghormati toExterior false walau bukaan hanya menyebut satu ruang", () => {
    const living = room("living", "ruang_tamu", 0, 0, 4, 4);
    const report = buildEngineeringAnalysis({
      rooms: [living],
      openings: [{ ...exteriorWindow("explicit-interior", living.id, 0, 0, 2, 3), toExterior: false }],
      seed: 3,
    });
    expect(report.rooms[0].exteriorDaylightOpeningM2).toBe(0);
  });

  it("menandai ruang tanpa jendela, carport/teras, exhaust landlocked, dan daya >5500 VA", () => {
    const rooms = [
      room("windowless", "kamar_tidur", 0, 0, 4, 4),
      room("kitchen", "dapur", 4, 0, 3, 3),
      room("carport", "carport", 7, 0, 3, 5),
      room("teras", "teras", 0, 4, 3, 2),
      ...Array.from({ length: 8 }, (_, index) => room(`bed-${index}`, "kamar_tidur", index * 4, 6, 4, 4)),
    ];
    const report = buildEngineeringAnalysis({ rooms, openings: [], seed: 8 });
    expect(report.rooms.find((value) => value.roomId === "windowless")?.statusWfr).toBe("Kurang — tambah bukaan/skylight");
    expect(report.rooms.find((value) => value.roomId === "carport")?.statusWfr).toBe("Tidak berlaku");
    expect(report.rooms.find((value) => value.roomId === "teras")?.statusWfr).toBe("Tidak berlaku");
    expect(report.air.rooms.find((value) => value.roomId === "kitchen")?.needsExhaust).toBe(true);
    expect(report.electrical.totalInstalledVa).toBeGreaterThan(5500);
    expect(report.electrical.recommendationStatus).toContain("Melebihi 5500");
    expect(report.electrical.demandFactor).toBe(0.8);
  });

  it("stabil untuk input sama dan selesai cepat setelah denah tersedia", () => {
    const candidate = searchArchitecturalLayouts(
      { area: 70, floors: 1, bedrooms: 3, bathrooms: 2, roadDirection: 0, seed: 9 },
      1,
      undefined,
      { nextGen: true },
    )[0]!;
    const input = {
      rooms: candidate.rooms,
      levels: candidate.levels,
      walls: candidate.walls,
      openings: candidate.openings,
      furniture: candidate.furniture,
      gardens: candidate.gardens,
      footprint: candidate.levels[0]?.footprint.points,
      bioclimatic: candidate.bioclimatic,
      seed: candidate.seed,
    };
    const start = performance.now();
    const a = buildEngineeringAnalysis(input);
    const elapsed = performance.now() - start;
    const b = buildEngineeringAnalysis(input);
    expect(a).toEqual(b);
    expect(elapsed).toBeLessThan(150);
  });
});
