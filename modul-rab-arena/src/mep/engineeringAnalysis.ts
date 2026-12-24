import type { Level, Opening, Room } from "../data/types";
import { polygonArea, round2 } from "../geometry/polygon";
import {
  analyzeBioclimatic,
  isDoorOpening,
  isWindowOpening,
  openingRoomIds,
  simulateCrossVentilation,
  type BioclimaticReport,
  type VentilationReport,
} from "../architecture/openingsAndBioclimatic";
import { planElectrical } from "./electricalPower";
import { planLightingAndSwitches, LUX_TARGET_BY_FUNCTION } from "./lightingAndSwitches";
import { planPlumbingAndHvac } from "./plumbingAndHvac";
import type { MepPlanInput, PipeSegment, PlumbingResult } from "./types";

export interface EngineeringAnalysisInput extends MepPlanInput {
  roadBearingDeg?: number;
  bioclimatic?: BioclimaticReport;
  tankInletElevationM?: number;
  plumbingResult?: PlumbingResult;
}

export interface EngineeringRoomAnalysis {
  roomId: string;
  roomName: string;
  level: number;
  areaM2: number;
  targetLux: number;
  lightingPointCount: number;
  installedLumens: number;
  achievedLux: number;
  statusLux: "Memenuhi" | "Kurang";
  exteriorDaylightOpeningM2: number;
  wfrPercent: number;
  statusWfr: "Memenuhi ≥10%" | "Kurang — tambah bukaan/skylight" | "Tidak berlaku";
}

export interface EngineeringElectricalAnalysis {
  generalOutletCount: number;
  specialOutletCount: number;
  specialOutletBreakdown: Record<"ac" | "water_heater" | "pump" | "dapur", number>;
  mcbGroups: { id: string; label: string; level: number; va: number; breakerA: number; circuitType: string }[];
  panels: { id: string; label: string; level: number; mainBreakerA: number; circuitIds: string[] }[];
  elcb: { required: boolean; reason: string; protectedCircuitIds: string[] };
  totalInstalledVa: number;
  demandFactor: number;
  demandVa: number;
  recommendationVa: number;
  recommendationStatus: "Dalam pilihan PLN ≤5500 VA" | "Melebihi 5500 VA — perlu evaluasi sambungan 3 fasa/daya lebih besar";
  assumptions: string[];
}

export interface EngineeringAirRoomAnalysis {
  roomId: string;
  roomName: string;
  incoming: string[];
  outgoing: string[];
  vector: { incoming: string[]; outgoing: string[] };
  needsExhaust: boolean;
  exhaustReason?: string;
}

export interface EngineeringAirAnalysis {
  rooms: EngineeringAirRoomAnalysis[];
  graph: VentilationReport["graph"];
  stackEffect: VentilationReport["stackEffect"];
  assumptions: string[];
}

export interface EngineeringPipeAnalysis {
  id: string;
  network: "blackwater" | "greywater";
  diameterInch: 4 | 3;
  from: string;
  to: string;
  lengthM: number;
  slopePercent: number;
  elevationStartM: number;
  elevationEndM: number;
  elevationDifferenceM: number;
  verticalDropM: number;
  greaseTrapOnRoute: boolean;
  treatmentSequence: string[];
  warning?: string;
}

export interface EngineeringPlumbingAnalysis {
  pipes: EngineeringPipeAnalysis[];
  greaseTrapCount: number;
  treatmentSequence: string[];
  treatmentWarnings: string[];
  tankInletElevationM: number;
  assumptions: string[];
}

export interface EngineeringAnalysis {
  baseLevel: number;
  rooms: EngineeringRoomAnalysis[];
  electrical: EngineeringElectricalAnalysis;
  air: EngineeringAirAnalysis;
  plumbing: EngineeringPlumbingAnalysis;
  assumptions: {
    rooms: string[];
    electrical: string[];
    air: string[];
    plumbing: string[];
  };
  formulaFindings: string[];
}

const PLN_STEPS = [1300, 2200, 3500, 5500];
const DEMAND_FACTOR = 0.8;
const DEFAULT_LEVEL_HEIGHT_M = 3.2;
const GRAVITY_SLOPE_PERCENT = 2;
const DEFAULT_FLOOR_DRAIN_ELEVATION_M = -0.3;
const DEFAULT_TANK_INLET_ELEVATION_M = -0.6;

function exteriorLightArea(opening: Opening, roomId: string): number {
  const glassDoor = isDoorOpening(opening) && (opening.doorKind === "sliding_glass" || opening.doorKind === "folding_glass") && Boolean(opening.glassAreaM2);
  if ((!isWindowOpening(opening) && !glassDoor) || (isDoorOpening(opening) && !glassDoor)) return 0;
  const ids = openingRoomIds(opening);
  const exterior = opening.toExterior === false
    ? false
    : opening.toExterior === true || opening.wall === "luar" || ids.length <= 1;
  if (!exterior || !ids.includes(roomId)) return 0;
  return opening.glassAreaM2 ?? round2(opening.width * (opening.height ?? 1.4));
}

function labelForEndpoint(id: string, rooms: readonly Room[]): string {
  if (id === "__OUTSIDE__") return "luar";
  return rooms.find((r) => r.id === id)?.name ?? id;
}

function roomAir(rooms: readonly Room[], ventilation: VentilationReport): EngineeringAirRoomAnalysis[] {
  return ventilation.rooms.map((report) => {
    const incoming: string[] = [];
    const outgoing: string[] = [];
    for (const edge of ventilation.graph.edges) {
      if (edge.to === report.roomId) incoming.push(labelForEndpoint(edge.from, rooms));
      if (edge.from === report.roomId) outgoing.push(labelForEndpoint(edge.to, rooms));
    }
    return {
      roomId: report.roomId,
      roomName: report.roomName,
      incoming,
      outgoing,
      vector: { incoming, outgoing },
      needsExhaust: report.needsExhaust,
      ...(report.reason ? { exhaustReason: report.reason } : {}),
    };
  });
}

function demandRecommendation(demandVa: number): { recommendationVa: number; status: EngineeringElectricalAnalysis["recommendationStatus"] } {
  const recommendationVa = PLN_STEPS.find((step) => step >= demandVa) ?? Math.ceil(demandVa / 1000) * 1000;
  return {
    recommendationVa,
    status: recommendationVa <= 5500
      ? "Dalam pilihan PLN ≤5500 VA"
      : "Melebihi 5500 VA — perlu evaluasi sambungan 3 fasa/daya lebih besar",
  };
}

function elevationAtLevel(level: number, baseLevel: number, levels: readonly Level[]): number {
  let elevation = DEFAULT_FLOOR_DRAIN_ELEVATION_M;
  for (let index = baseLevel; index < level; index += 1) {
    elevation += levels.find((candidate) => candidate.index === index)?.height ?? DEFAULT_LEVEL_HEIGHT_M;
  }
  return round2(elevation);
}

function horizontalLength(pipe: PipeSegment): number {
  let length = 0;
  for (let index = 1; index < pipe.points.length; index += 1) {
    length += Math.abs(pipe.points[index].x - pipe.points[index - 1].x) + Math.abs(pipe.points[index].y - pipe.points[index - 1].y);
  }
  return round2(length);
}

function detectCycleEdges(pipes: readonly PipeSegment[]): Set<string> {
  const outgoing = new Map<string, PipeSegment[]>();
  for (const pipe of pipes) outgoing.set(pipe.from, [...(outgoing.get(pipe.from) ?? []), pipe]);
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const cycleEdges = new Set<string>();
  const visit = (node: string, path: PipeSegment[]) => {
    if (visiting.has(node)) {
      const start = path.findIndex((edge) => edge.from === node);
      for (const edge of path.slice(Math.max(0, start))) cycleEdges.add(edge.id);
      return;
    }
    if (visited.has(node)) return;
    visiting.add(node);
    for (const edge of outgoing.get(node) ?? []) visit(edge.to, [...path, edge]);
    visiting.delete(node);
    visited.add(node);
  };
  for (const node of outgoing.keys()) visit(node, []);
  return cycleEdges;
}

function findPipeRoute(start: string, pipes: readonly PipeSegment[], network: PipeSegment["network"]): { nodes: string[]; reachedSoakaway: boolean } {
  const nodes = [start];
  const visited = new Set(nodes);
  let cursor = start;
  while (true) {
    if (/soakaway|resapan/i.test(cursor)) return { nodes, reachedSoakaway: true };
    const edge = pipes.find((candidate) => candidate.network === network && candidate.from === cursor);
    if (!edge || visited.has(edge.to)) return { nodes, reachedSoakaway: false };
    cursor = edge.to;
    visited.add(cursor);
    nodes.push(cursor);
  }
}

function gravityPipes(
  pipes: readonly PipeSegment[],
  plumbing: PlumbingResult,
  baseLevel: number,
  levels: readonly Level[],
  tankInletElevationM: number,
): { pipes: EngineeringPipeAnalysis[]; treatmentSequence: string[]; treatmentWarnings: string[] } {
  const eligible = pipes.filter((pipe) =>
    (pipe.network === "blackwater" && pipe.diameterInch === 4) ||
    (pipe.network === "greywater" && pipe.diameterInch === 3),
  );
  const cycleEdges = detectCycleEdges(eligible);
  const fixtureById = new Map(plumbing.fixtures.map((fixture) => [fixture.id, fixture]));
  const upstream = new Map<string, number>();
  const unresolved = new Set(eligible.map((pipe) => pipe.id));
  const rows = new Map<string, EngineeringPipeAnalysis>();
  const treatmentWarnings: string[] = [];
  for (const edgeId of cycleEdges) treatmentWarnings.push(`Siklus terdeteksi pada graf pipa (${edgeId}); elevasi edge siklus memakai asumsi awal lantai dan lintasan terputus sebelum resapan.`);

  for (const pipe of eligible) {
    const fixture = fixtureById.get(pipe.from);
    const fallback = elevationAtLevel(fixture?.level ?? (pipe.from === "wet-stack" ? baseLevel : pipe.level), baseLevel, levels);
    if (!eligible.some((candidate) => candidate.to === pipe.from)) upstream.set(pipe.from, fallback);
  }

  let progressed = true;
  while (unresolved.size && progressed) {
    progressed = false;
    for (const pipe of eligible) {
      if (!unresolved.has(pipe.id) || cycleEdges.has(pipe.id)) continue;
      const incoming = eligible.filter((candidate) => candidate.to === pipe.from && !cycleEdges.has(candidate.id));
      if (incoming.some((candidate) => unresolved.has(candidate.id))) continue;
      const fixture = fixtureById.get(pipe.from);
      const fromLevel = fixture?.level ?? (pipe.from === "wet-stack" ? baseLevel : pipe.level);
      const toLevel = fixtureById.get(pipe.to)?.level ?? (pipe.to === "wet-stack" ? baseLevel : pipe.level);
      const fallback = elevationAtLevel(fromLevel, baseLevel, levels);
      const elevationStartM = upstream.get(pipe.from) ?? fallback;
      const planLength = horizontalLength(pipe);
      const verticalDropM = round2(Math.max(0, elevationAtLevel(fromLevel, baseLevel, levels) - elevationAtLevel(toLevel, baseLevel, levels)));
      const slopePercent = planLength > 0 ? pipe.slopePct ?? GRAVITY_SLOPE_PERCENT : 0;
      const horizontalDropM = round2(planLength * slopePercent / 100);
      const elevationDifferenceM = round2(verticalDropM + horizontalDropM);
      const elevationEndM = round2(elevationStartM - elevationDifferenceM);
      const greaseTrapOnRoute = pipe.network === "greywater" && (/grease/i.test(pipe.from) || /grease/i.test(pipe.to));
      const route = findPipeRoute(pipe.from, eligible, pipe.network);
      const warningParts: string[] = [];
      if (!route.reachedSoakaway) {
        warningParts.push(`Lintasan graf ${pipe.network} terputus sebelum resapan (berakhir pada ${route.nodes[route.nodes.length - 1]}).`);
      }
      if (pipe.network === "blackwater" && /septic/i.test(pipe.to) && elevationEndM < tankInletElevationM) {
        warningParts.push(`Elevasi akhir ${elevationEndM.toFixed(2)} m berada ${round2(tankInletElevationM - elevationEndM).toFixed(2)} m di bawah inlet bio-septic (${tankInletElevationM.toFixed(2)} m).`);
      }
      const row: EngineeringPipeAnalysis = {
        id: pipe.id,
        network: pipe.network as "blackwater" | "greywater",
        diameterInch: pipe.diameterInch as 3 | 4,
        from: pipe.from,
        to: pipe.to,
        lengthM: pipe.lengthM,
        slopePercent,
        elevationStartM,
        elevationEndM,
        elevationDifferenceM,
        verticalDropM,
        greaseTrapOnRoute,
        treatmentSequence: route.nodes,
        ...(warningParts.length ? { warning: warningParts.join(" ") } : {}),
      };
      rows.set(pipe.id, row);
      upstream.set(pipe.to, Math.min(upstream.get(pipe.to) ?? Number.POSITIVE_INFINITY, elevationEndM));
      unresolved.delete(pipe.id);
      progressed = true;
    }
  }

  for (const pipe of eligible) {
    if (!unresolved.has(pipe.id)) continue;
    const fixture = fixtureById.get(pipe.from);
    const elevationStartM = upstream.get(pipe.from) ?? elevationAtLevel(fixture?.level ?? pipe.level, baseLevel, levels);
    const route = findPipeRoute(pipe.from, eligible, pipe.network);
    const warning = cycleEdges.has(pipe.id)
      ? `Siklus terdeteksi pada graf pipa; elevasi edge tidak dapat dirantai secara unik. ${route.reachedSoakaway ? "" : "Lintasan juga terputus sebelum resapan."}`.trim()
      : "Elevasi edge tidak dapat dirantai dari graf upstream.";
    rows.set(pipe.id, {
      id: pipe.id,
      network: pipe.network as "blackwater" | "greywater",
      diameterInch: pipe.diameterInch as 3 | 4,
      from: pipe.from,
      to: pipe.to,
      lengthM: pipe.lengthM,
      slopePercent: 0,
      elevationStartM,
      elevationEndM: elevationStartM,
      elevationDifferenceM: 0,
      verticalDropM: 0,
      greaseTrapOnRoute: false,
      treatmentSequence: route.nodes,
      warning,
    });
  }

  const roots = eligible.filter((pipe) => !eligible.some((candidate) => candidate.to === pipe.from));
  const treatmentSequence: string[] = [];
  for (const root of roots) {
    const route = findPipeRoute(root.from, eligible, root.network);
    const description = route.nodes.join(" -> ");
    if (!treatmentSequence.includes(description)) treatmentSequence.push(description);
    if (!route.reachedSoakaway) treatmentWarnings.push(`Lintasan ${root.network} ${description} terputus sebelum resapan.`);
  }
  return { pipes: eligible.map((pipe) => rows.get(pipe.id)!), treatmentSequence, treatmentWarnings: [...new Set(treatmentWarnings)] };
}

export function buildEngineeringAnalysis(input: EngineeringAnalysisInput): EngineeringAnalysis {
  const rooms = [...input.rooms].sort((a, b) => a.level - b.level || a.id.localeCompare(b.id));
  const baseLevel = rooms.length ? Math.min(...rooms.map((room) => room.level)) : 0;
  const lighting = planLightingAndSwitches(input);
  const electrical = planElectrical({ ...input, lighting: lighting.lighting, switches: lighting.switches, luxSummary: lighting.luxSummary });
  const { plumbing: generatedPlumbing } = planPlumbingAndHvac(input);
  const plumbing = input.plumbingResult ?? generatedPlumbing;
  const walls = input.walls ?? [];
  const openings = input.openings ?? [];
  const bioclimatic = input.bioclimatic ?? analyzeBioclimatic({ rooms, walls, openings, furniture: input.furniture, levels: input.levels, roadBearingDeg: input.roadBearingDeg }).report;
  const ventilation = input.ventilation ?? bioclimatic.ventilation ?? simulateCrossVentilation({ rooms, walls, openings });
  const roomRows: EngineeringRoomAnalysis[] = rooms.map((room) => {
    const areaM2 = round2(polygonArea(room.polygon));
    const lux = electrical.luxSummary.find((row) => row.roomId === room.id);
    const exteriorDaylightOpeningM2 = round2(openings.reduce((sum, opening) => sum + exteriorLightArea(opening, room.id), 0));
    const wfrPercent = areaM2 > 0 ? round2((exteriorDaylightOpeningM2 / areaM2) * 100) : 0;
    const notApplicable = room.fungsi === "carport" || room.fungsi === "teras";
    return {
      roomId: room.id,
      roomName: room.name,
      level: room.level,
      areaM2,
      targetLux: lux?.targetLux ?? LUX_TARGET_BY_FUNCTION[room.fungsi] ?? 120,
      lightingPointCount: lighting.lighting.filter((point) => point.roomId === room.id).length,
      installedLumens: lux?.installedLumens ?? 0,
      achievedLux: lux?.achievedLux ?? 0,
      statusLux: lux?.ok ? "Memenuhi" : "Kurang",
      exteriorDaylightOpeningM2,
      wfrPercent,
      statusWfr: notApplicable ? "Tidak berlaku" : wfrPercent >= 10 ? "Memenuhi ≥10%" : "Kurang — tambah bukaan/skylight",
    };
  });
  const specialOutletBreakdown = {
    ac: electrical.outlets.filter((outlet) => outlet.type === "ac").length,
    water_heater: electrical.outlets.filter((outlet) => outlet.type === "water_heater").length,
    pump: electrical.outlets.filter((outlet) => outlet.type === "pump").length,
    dapur: electrical.outlets.filter((outlet) => ["kitchen_counter", "fridge", "cooker_hood"].includes(outlet.type)).length,
  };
  const demandVa = Math.round(electrical.totalVa * DEMAND_FACTOR);
  const recommendation = demandRecommendation(demandVa);
  const protectedCircuitIds = electrical.circuits.filter((circuit) => circuit.circuitType === "special" || circuit.id.endsWith("-DAPUR")).map((circuit) => circuit.id);
  const tankInletElevationM = input.tankInletElevationM ?? DEFAULT_TANK_INLET_ELEVATION_M;
  const gravity = gravityPipes(plumbing.pipes, plumbing, baseLevel, input.levels ?? [], tankInletElevationM);
  const pipeRows = gravity.pipes;
  return {
    baseLevel,
    rooms: roomRows,
    electrical: {
      generalOutletCount: electrical.outlets.filter((outlet) => !["ac", "water_heater", "pump", "kitchen_counter", "fridge", "cooker_hood", "washing_machine"].includes(outlet.type)).length,
      specialOutletCount: electrical.outlets.filter((outlet) => ["ac", "water_heater", "pump", "kitchen_counter", "fridge", "cooker_hood", "washing_machine"].includes(outlet.type)).length,
      specialOutletBreakdown,
      mcbGroups: electrical.circuits.map(({ id, label, level, va, breakerA, circuitType }) => ({ id, label, level, va, breakerA, circuitType })),
      panels: electrical.panels.map(({ id, label, level, mainBreakerA, circuitIds }) => ({ id, label, level, mainBreakerA, circuitIds })),
      elcb: { required: protectedCircuitIds.length > 0, reason: "ELCB dipasang untuk sirkuit area basah, dapur, AC, water heater, dan pompa.", protectedCircuitIds },
      totalInstalledVa: electrical.totalVa,
      demandFactor: DEMAND_FACTOR,
      demandVa,
      recommendationVa: recommendation.recommendationVa,
      recommendationStatus: recommendation.status,
      assumptions: ["VA terpasang menjumlahkan watt lampu dan rating stopkontak dari OUTLET_SPECS; tidak menghitung diversity.", `Faktor kebutuhan eksplisit = ${DEMAND_FACTOR}; rekomendasi PLN dipilih dari 1300/2200/3500/5500 VA lalu naik bila perlu.`],
    },
    air: {
      rooms: roomAir(rooms, ventilation),
      graph: ventilation.graph,
      stackEffect: ventilation.stackEffect,
      assumptions: ["Graf aliran memakai arah edge dari simulateCrossVentilation; edge ke __OUTSIDE__ adalah keluar/masuk udara luar.", "Stack effect berlaku bila ada minimal dua level dan ruang tangga/void; jalur mengikuti report bioiklim."],
    },
    plumbing: {
      pipes: pipeRows,
      greaseTrapCount: plumbing.greaseTrapCount,
      treatmentSequence: gravity.treatmentSequence,
      treatmentWarnings: gravity.treatmentWarnings,
      tankInletElevationM,
      assumptions: [
        `Elevasi inlet bio-septic = ${tankInletElevationM} m relatif peil lantai dasar${input.tankInletElevationM === undefined ? " (default asumsi -0,60 m)" : " (input eksplisit)"}.`,
        `Elevasi awal lantai dasar = ${DEFAULT_FLOOR_DRAIN_ELEVATION_M} m (asumsi pipa tertanam 0,30 m di bawah peil); elevasi awal hulu mengikuti level sumber atau elevasi akhir upstream terendah.`,
        "Tinggi antar level memakai Level.height dari level asal; fallback asumsi 3,2 m bila data Level tidak tersedia.",
        "Slope diterapkan pada panjang horizontal saja; sisa panjang segment dianggap komponen vertikal turun.",
        "Pintu masif dan bukaan interior tidak dihitung sebagai bukaan cahaya luar.",
      ],
    },
    assumptions: {
      rooms: ["Luas dan target lux berasal dari polygonArea serta LUX_TARGET_BY_FUNCTION; jumlah/lumen berasal dari planLightingAndSwitches.", "Carport dan teras diberi status WFR Tidak berlaku."],
      electrical: ["Stopkontak, grup MCB, panel, dan VA berasal dari planElectrical tanpa membuat rumus titik tandingan."],
      air: ["Ventilasi memakai graf simulateCrossVentilation/analyzeBioclimatic; ruang basah landlocked mengikuti needsExhaust generator."],
      plumbing: ["Jalur dan fixture berasal dari planPlumbingAndHvac atau plumbingResult input; elevasi dan lintasan treatment dihitung mengikuti graf pipa."],
    },
    formulaFindings: [
      "Temuan rumus lama: assessThermalAndDaylight menjumlahkan glassArea bukaan interior bila roomIds memuat ruang, tanpa memeriksa wall/toExterior; WFR laporan ini memperbaikinya dengan hanya menghitung bukaan ke luar.",
      "Temuan rumus lama: planElectrical memilih rekomendasi daya dari total VA × 1,15 dan daftar langkah yang tidak memuat 1300 VA; laporan ini mempertahankan total VA generator dan menyatakan faktor kebutuhan 0,80 secara eksplisit untuk kebutuhan daya.",
      "Temuan rumus lama: planPlumbingAndHvac menetapkan slope 2% tetapi tidak menyimpan elevasi awal/akhir; laporan ini menurunkannya dari panjang, slope, level, dan baseLevel tanpa mengubah jalur lama.",
    ],
  };
}
