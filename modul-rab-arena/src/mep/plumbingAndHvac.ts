import type { Pt, Room } from "../data/types";
import {
  computeWetClusteringScore,
  openingRoomIds,
  type GardenZone,
} from "../architecture/openingsAndBioclimatic";
import { mulberry32 } from "../engine/prng";
import { boundingBox, centroid, pointInPolygon, polygonArea, polygonPerimeter, round2 } from "../geometry/polygon";
import {
  clampInsideRoom,
  distanceM,
  hasLevel2,
  orthoRoute,
  pointOnRoomWall,
  roomCentroid,
  sampleRoomPoints,
} from "./geometryUtils";
import type {
  AcUnitPlan,
  ExhaustFanPlan,
  HvacResult,
  MepPlanInput,
  PipeNetwork,
  PipeSegment,
  PlumbingFixture,
  PlumbingResult,
} from "./types";

/* ============================================================================
 * Perencanaan Plumbing, Sanitasi, Air Hujan & AC/HVAC
 * ========================================================================== */

export interface PlumbingHvacPlan {
  plumbing: PlumbingResult;
  hvac: HvacResult;
}

const LARGE_BATHROOM_AREA_M2 = 5;
const OUTDOOR_POINT_CLEARANCE_M = 0.35;

function pointOnPolygonBoundary(pt: Pt, polygon: readonly Pt[], tolerance = 0.01): boolean {
  return polygon.some((a, index) => {
    const b = polygon[(index + 1) % polygon.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length2 = dx * dx + dy * dy;
    if (length2 < 1e-9) return Math.hypot(pt.x - a.x, pt.y - a.y) <= tolerance;
    const t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / length2));
    return Math.hypot(pt.x - (a.x + t * dx), pt.y - (a.y + t * dy)) <= tolerance;
  });
}

function pointInOrOnPolygon(pt: Pt, polygon: readonly Pt[]): boolean {
  return pointOnPolygonBoundary(pt, polygon) || pointInPolygon(pt, [...polygon]);
}

function siteCandidates(siteW: number, siteD: number): Pt[] {
  const inset = Math.min(OUTDOOR_POINT_CLEARANCE_M, siteW / 2, siteD / 2);
  const points: Pt[] = [];
  const addEdge = (length: number, makePoint: (offset: number) => Pt) => {
    const divisions = Math.max(1, Math.ceil(length));
    for (let i = 0; i <= divisions; i++) points.push(makePoint((length * i) / divisions));
  };
  addEdge(siteW - inset * 2, (offset) => ({ x: round2(inset + offset), y: round2(inset) }));
  addEdge(siteD - inset * 2, (offset) => ({ x: round2(siteW - inset), y: round2(inset + offset) }));
  addEdge(siteW - inset * 2, (offset) => ({ x: round2(siteW - inset - offset), y: round2(siteD - inset) }));
  addEdge(siteD - inset * 2, (offset) => ({ x: round2(inset), y: round2(siteD - inset - offset) }));
  return points.filter((point, index) => points.findIndex((other) => other.x === point.x && other.y === point.y) === index);
}

function resolveOutdoorPoint(
  preferred: Pt,
  footprint: readonly Pt[],
  siteW: number,
  siteD: number,
  knownSite: boolean,
  used: readonly Pt[] = [],
  minimumDistanceM = 0.5,
): { point: Pt; constrained: boolean } {
  if (!knownSite) return { point: preferred, constrained: false };
  const candidates = siteCandidates(siteW, siteD)
    .filter((candidate) => !pointInOrOnPolygon(candidate, footprint))
    .filter((candidate) => used.every((other) => distanceM(candidate, other) >= minimumDistanceM))
    .sort((a, b) => distanceM(a, preferred) - distanceM(b, preferred) || a.x - b.x || a.y - b.y);
  if (candidates.length) return { point: candidates[0], constrained: true };
  const distinctSiteCandidate = siteCandidates(siteW, siteD)
    .filter((candidate) => used.every((other) => distanceM(candidate, other) >= minimumDistanceM))
    .sort((a, b) => distanceM(a, preferred) - distanceM(b, preferred) || a.x - b.x || a.y - b.y)[0];
  return distinctSiteCandidate ? { point: distinctSiteCandidate, constrained: false } : { point: preferred, constrained: false };
}

function outdoorNote(constrained: boolean): string | undefined {
  return constrained
    ? undefined
    : "Posisi luar tidak dapat dipastikan: lahan tidak diketahui atau ruang di luar footprint tidak cukup; posisi dipertahankan.";
}

function outdoorLabel(constrained: boolean): string {
  return constrained ? "" : " [PERLU VERIFIKASI LAHAN]";
}

function wetRoomOverlap(a: Room, b: Room): number {
  const ba = boundingBox(a.polygon);
  const bb = boundingBox(b.polygon);
  const ox = Math.max(0, Math.min(ba.x + ba.w, bb.x + bb.w) - Math.max(ba.x, bb.x));
  const oy = Math.max(0, Math.min(ba.y + ba.h, bb.y + bb.h) - Math.max(ba.y, bb.y));
  return ox * oy;
}

function nearestGarden(gardens: readonly GardenZone[], kinds: readonly GardenZone["kind"][]): GardenZone | undefined {
  return gardens
    .filter((g) => kinds.includes(g.kind))
    .sort((a, b) => b.areaM2 - a.areaM2 || a.id.localeCompare(b.id))[0];
}

function gardenCenter(g: GardenZone): Pt {
  const c = centroid(g.polygon);
  return { x: round2(c.x), y: round2(c.y) };
}

export function planPlumbingAndHvac(input: MepPlanInput): PlumbingHvacPlan {
  const rand = mulberry32((((input.seed ?? 1) * 3571 + 233) >>> 0) || 1);
  const rooms = [...input.rooms].sort((a, b) => a.level - b.level || a.id.localeCompare(b.id));
  const gardens = input.gardens ?? [];
  const openings = input.openings ?? [];
  const baseLevel = rooms.length ? Math.min(...rooms.map((r) => r.level)) : 0;
  const maxLevel = rooms.length ? Math.max(...rooms.map((r) => r.level)) : baseLevel;
  const floorCount = rooms.length ? maxLevel - baseLevel + 1 : 1;
  const levelHeightM = 3.2;

  const roomPoints = rooms.flatMap((r) => r.polygon);
  const roomBox = roomPoints.length ? boundingBox(roomPoints) : { x: 0, y: 0, w: 10, h: 10 };
  const siteW = input.landWidthM ?? Math.max(roomBox.x + roomBox.w + 1.5, 8);
  const siteD = input.landDepthM ?? Math.max(roomBox.y + roomBox.h + 1.5, 8);
  const knownSite = Number.isFinite(input.landWidthM) && Number.isFinite(input.landDepthM);
  const footprint =
    input.footprint && input.footprint.length >= 3
      ? [...input.footprint]
      : [
          { x: roomBox.x, y: roomBox.y },
          { x: roomBox.x + roomBox.w, y: roomBox.y },
          { x: roomBox.x + roomBox.w, y: roomBox.y + roomBox.h },
          { x: roomBox.x, y: roomBox.y + roomBox.h },
        ];

  const fixtures: PlumbingFixture[] = [];
  const pipes: PipeSegment[] = [];
  let fixtureSeq = 0;
  let pipeSeq = 0;

  const addFixture = (f: Omit<PlumbingFixture, "id">): PlumbingFixture => {
    fixtureSeq += 1;
    const fixture: PlumbingFixture = { id: `F-${fixtureSeq}-${f.kind}`, ...f };
    fixtures.push(fixture);
    return fixture;
  };
  const addPipe = (
    network: PipeNetwork,
    from: string,
    fromPt: Pt,
    to: string,
    toPt: Pt,
    diameterInch: number,
    level: number,
    material: string,
    trunk: boolean,
    slopePct?: number,
    extraLengthM = 0,
  ): PipeSegment => {
    pipeSeq += 1;
    const route = orthoRoute(fromPt, toPt, level);
    const lengthM = round2(route.lengthM + extraLengthM);
    const seg: PipeSegment = {
      id: `P-${pipeSeq}-${network}`,
      network,
      from,
      to,
      diameterInch,
      lengthM,
      level,
      material,
      points: route.points,
      trunk,
      ...(slopePct !== undefined ? { slopePct } : {}),
    };
    if (lengthM > 0) pipes.push(seg);
    return seg;
  };

  /* ---------------------- 1. Fixture sanitasi & air bersih ---------------- */
  const waterPointKinds = new Set([
    "closet",
    "shower",
    "washbasin",
    "kitchen_sink",
    "garden_tap",
    "carport_tap",
    "washing_machine",
    "floor_drain",
  ]);

  const wetRooms = rooms.filter((r) => r.fungsi === "kamar_mandi" || r.fungsi === "dapur" || r.fungsi === "cuci");
  let mainKitchenSink: PlumbingFixture | undefined;
  let mainKitchenRoom: Room | undefined;
  const cleanFixtures: { fixture: PlumbingFixture; room: Room }[] = [];

  for (const room of rooms) {
    if (room.fungsi === "kamar_mandi") {
      const area = polygonArea(room.polygon);
      const hasWetZone = area > LARGE_BATHROOM_AREA_M2;
      const count = hasWetZone ? 5 : 4;
      const pts = sampleRoomPoints(room, count, rand, []);
      const roles: { kind: PlumbingFixture["kind"]; label: string; network: PipeNetwork; diameterInch: number }[] = [
        { kind: "closet", label: "Kloset", network: "blackwater", diameterInch: 4 },
        { kind: "shower", label: "Shower", network: "clean_water", diameterInch: 0.5 },
        { kind: "washbasin", label: "Wastafel", network: "clean_water", diameterInch: 0.5 },
        { kind: "floor_drain", label: "Floor drain KM", network: "greywater", diameterInch: 2 },
      ];
      if (hasWetZone) {
        roles.push({ kind: "floor_drain", label: "Floor drain KM (basah)", network: "greywater", diameterInch: 2 });
      }
      roles.forEach((role, i) => {
        const p = pts[i] ?? roomCentroid(room);
        const fx = addFixture({
          kind: role.kind,
          label: `${role.label} — ${room.name}`,
          roomId: room.id,
          level: room.level,
          x: p.x,
          y: p.y,
          network: role.network,
          diameterInch: role.diameterInch,
        });
        if (role.kind !== "floor_drain") cleanFixtures.push({ fixture: fx, room });
      });
    } else if (room.fungsi === "dapur") {
      const pts = sampleRoomPoints(room, 2, rand, []);
      const sink = addFixture({
        kind: "kitchen_sink",
        label: `Kitchen sink — ${room.name}`,
        roomId: room.id,
        level: room.level,
        x: pts[0].x,
        y: pts[0].y,
        network: "greywater",
        diameterInch: 3,
      });
      cleanFixtures.push({ fixture: sink, room });
      if (!mainKitchenSink) {
        mainKitchenSink = sink;
        mainKitchenRoom = room;
      }
      addFixture({
        kind: "floor_drain",
        label: `Floor drain dapur — ${room.name}`,
        roomId: room.id,
        level: room.level,
        x: pts[1].x,
        y: pts[1].y,
        network: "greywater",
        diameterInch: 2,
      });
    } else if (room.fungsi === "cuci") {
      const pts = sampleRoomPoints(room, 2, rand, []);
      const wm = addFixture({
        kind: "washing_machine",
        label: `Mesin cuci — ${room.name}`,
        roomId: room.id,
        level: room.level,
        x: pts[0].x,
        y: pts[0].y,
        network: "greywater",
        diameterInch: 2,
      });
      cleanFixtures.push({ fixture: wm, room });
      addFixture({
        kind: "floor_drain",
        label: `Floor drain cuci — ${room.name}`,
        roomId: room.id,
        level: room.level,
        x: pts[1].x,
        y: pts[1].y,
        network: "greywater",
        diameterInch: 2,
      });
    } else if (room.fungsi === "teras" || room.fungsi === "carport") {
      const p = pointOnRoomWall(room, 0, 0.2, 0.25);
      const tap = addFixture({
        kind: room.fungsi === "carport" ? "carport_tap" : "garden_tap",
        label: `Keran ${room.fungsi} — ${room.name}`,
        roomId: room.id,
        level: room.level,
        x: p.x,
        y: p.y,
        network: "clean_water",
        diameterInch: 0.5,
      });
      cleanFixtures.push({ fixture: tap, room });
    }
  }

  // Keran taman dari jaringan taman
  let gardenTapCount = 0;
  for (const g of gardens) {
    if (gardenTapCount >= 3 || g.areaM2 < 2.5) continue;
    if (g.kind !== "front_setback" && g.kind !== "rear_service_yard" && g.kind !== "inner_courtyard" && g.kind !== "side_lightwell") continue;
    gardenTapCount += 1;
    const c = gardenCenter(g);
    const tap = addFixture({
      kind: "garden_tap",
      label: `Keran taman — ${g.label}`,
      level: g.level,
      x: c.x,
      y: c.y,
      network: "clean_water",
      diameterInch: 0.5,
    });
    const host = rooms[0];
    if (host) cleanFixtures.push({ fixture: tap, room: host });
  }

  const waterMeterResolved = resolveOutdoorPoint(
    { x: round2(Math.min(1.0, siteW * 0.12)), y: round2(Math.min(0.8, siteD * 0.08)) },
    footprint,
    siteW,
    siteD,
    knownSite,
  );
  const outdoorPoints: Pt[] = [];
  const rememberOutdoorPoint = (point: Pt) => {
    outdoorPoints.push(point);
    return point;
  };
  const waterMeter = addFixture({
    kind: "water_meter",
    label: `Meter PDAM / sumber air bersih${outdoorLabel(waterMeterResolved.constrained)}`,
    level: baseLevel,
    x: waterMeterResolved.point.x,
    y: waterMeterResolved.point.y,
    ...(outdoorNote(waterMeterResolved.constrained) ? { note: outdoorNote(waterMeterResolved.constrained) } : {}),
    network: "clean_water",
    diameterInch: 0.75,
  });
  rememberOutdoorPoint(waterMeterResolved.point);

  /* -------------------- 2. Toren, pompa & wet-stack ----------------------- */
  const groundWet = wetRooms.filter((r) => r.level === baseLevel);
  const stackSource = groundWet.length ? groundWet : wetRooms.length ? wetRooms : rooms.slice(0, 1);
  const stackCentroid = stackSource.length
    ? {
        x: round2(stackSource.reduce((s, r) => s + roomCentroid(r).x, 0) / stackSource.length),
        y: round2(stackSource.reduce((s, r) => s + roomCentroid(r).y, 0) / stackSource.length),
      }
    : { x: round2(siteW / 2), y: round2(siteD / 2) };
  const roofTank = addFixture({
    kind: "roof_tank",
    label: "Toren air atas (Roof Tank)",
    level: baseLevel + floorCount,
    x: stackCentroid.x,
    y: stackCentroid.y,
    network: "clean_water",
    diameterInch: 0.75,
  });
  addFixture({
    kind: "booster_pump",
    label: "Booster pump / pompa distribusi",
    level: baseLevel,
    x: stackCentroid.x,
    y: stackCentroid.y,
    network: "clean_water",
    diameterInch: 0.75,
  });

  /* -------------------- 3. Bio-septic, grease trap, resapan --------------- */
  const frontGarden = gardens.find((g) => g.kind === "front_setback");
  const fallbackSeptic = { x: round2(siteW - 1.2), y: round2(Math.min(1.2, siteD * 0.1)) };
  let septicPos = frontGarden ? gardenCenter(frontGarden) : fallbackSeptic;
  if (distanceM(septicPos, { x: waterMeter.x, y: waterMeter.y }) < 3) {
    const alt = { x: round2(siteW - septicPos.x), y: septicPos.y };
    if (frontGarden && pointInPolygon(alt, frontGarden.polygon)) septicPos = alt;
    else if (frontGarden) {
      const c = gardenCenter(frontGarden);
      septicPos = { x: round2(Math.min(siteW - 0.6, Math.max(0.6, c.x + (c.x < siteW / 2 ? 2.5 : -2.5)))), y: c.y };
    } else {
      septicPos = { x: round2(siteW - 0.8), y: round2(siteD - 1.5) };
    }
  }
  const bedroomCount = rooms.filter((r) => r.fungsi === "kamar_tidur" || r.fungsi === "kamar_utama").length;
  const septicVolumeM3 = Math.max(2.4, Math.ceil((bedroomCount + 2) * 0.6 * 2) / 2);
  let septicResolved = resolveOutdoorPoint(septicPos, footprint, siteW, siteD, knownSite, outdoorPoints, 3);
  const septicDistanceNote = distanceM(septicResolved.point, { x: waterMeter.x, y: waterMeter.y }) < 3
    ? "; Jarak minimum 3 m dari meter air tidak tercapai karena lahan/titik luar terbatas"
    : "";
  if (septicDistanceNote) {
    septicResolved = resolveOutdoorPoint(septicPos, footprint, siteW, siteD, knownSite, outdoorPoints);
  }
  septicPos = septicResolved.point;
  const bioSeptic = addFixture({
    kind: "bio_septic_tank",
    label: `Bio-Septic Tank ${septicVolumeM3} m³${outdoorLabel(septicResolved.constrained)}`,
    level: baseLevel,
    x: septicPos.x,
    y: septicPos.y,
    network: "blackwater",
    diameterInch: 4,
    note: `Jarak dari meter air ${distanceM(septicPos, { x: waterMeter.x, y: waterMeter.y }).toFixed(1)} m${septicDistanceNote}`,
  });
  if (!septicResolved.constrained) bioSeptic.note = `${bioSeptic.note}; ${outdoorNote(false)}`;
  rememberOutdoorPoint(septicPos);

  let greaseTrap: PlumbingFixture | undefined;
  if (mainKitchenSink && mainKitchenRoom) {
    const sinkPt = { x: mainKitchenSink.x, y: mainKitchenSink.y };
    const trapPt = clampInsideRoom(mainKitchenRoom, { x: sinkPt.x + 0.4, y: sinkPt.y + 0.25 });
    greaseTrap = addFixture({
      kind: "grease_trap",
      label: "Grease trap / penangkap lemak dapur",
      roomId: mainKitchenRoom.id,
      level: mainKitchenRoom.level,
      x: trapPt.x,
      y: trapPt.y,
      network: "greywater",
      diameterInch: 3,
    });
  }
  const controlPreferred = {
    x: round2(Math.min(siteW - 0.5, Math.max(0.5, bioSeptic.x + (bioSeptic.x < siteW / 2 ? 1.6 : -1.6)))),
    y: round2(Math.min(siteD - 0.5, Math.max(0.5, bioSeptic.y + 0.8))),
  };
  const controlResolved = resolveOutdoorPoint(controlPreferred, footprint, siteW, siteD, knownSite, outdoorPoints);
  const controlPos = controlResolved.point;
  const controlTank = addFixture({
    kind: "control_tank",
    label: `Bak kontrol greywater${outdoorLabel(controlResolved.constrained)}`,
    level: baseLevel,
    x: controlPos.x,
    y: controlPos.y,
    network: "greywater",
    diameterInch: 3,
    ...(outdoorNote(controlResolved.constrained) ? { note: outdoorNote(controlResolved.constrained) } : {}),
  });
  rememberOutdoorPoint(controlPos);

  const footprintAreaM2 = polygonArea(footprint);
  const roofAreaForDrain = input.roofAreaM2 ?? footprintAreaM2 * 1.35;
  const soakawayCount = Math.max(1, Math.ceil(roofAreaForDrain / 40));
  const soakGarden =
    nearestGarden(gardens, ["rear_service_yard", "pocket_dry_garden", "front_setback"]) ??
    gardens.slice().sort((a, b) => b.areaM2 - a.areaM2)[0];
  const soakBase = soakGarden ? gardenCenter(soakGarden) : { x: round2(siteW * 0.25), y: round2(siteD * 0.25) };
  const soakaways: PlumbingFixture[] = [];
  for (let i = 0; i < soakawayCount; i++) {
    const offset = i * 0.8;
    const candidate = { x: round2(soakBase.x + offset), y: soakBase.y };
    const gardenCandidate = soakGarden && pointInOrOnPolygon(candidate, soakGarden.polygon) ? candidate : soakBase;
    const resolved = resolveOutdoorPoint(gardenCandidate, footprint, siteW, siteD, knownSite, [
      ...outdoorPoints,
      ...soakaways.map((soakaway) => ({ x: soakaway.x, y: soakaway.y })),
    ]);
    const pos = resolved.point;
    soakaways.push(
      addFixture({
        kind: "soakaway",
        label: `Sumur resapan #${i + 1}${outdoorLabel(resolved.constrained)}`,
        level: baseLevel,
        x: pos.x,
        y: pos.y,
        network: "rainwater",
        diameterInch: 3,
        ...(outdoorNote(resolved.constrained) ? { note: outdoorNote(resolved.constrained) } : {}),
      }),
    );
    rememberOutdoorPoint(pos);
  }

  /* ---------------- 4. Talang tegak / downpipe air hujan ------------------ */
  const perimeter = polygonPerimeter(footprint);
  const downpipeCount = Math.max(2, Math.ceil(perimeter / 12));
  const fpBox = boundingBox(footprint);
  const cornerPool: Pt[] = [
    ...footprint.map((p) => ({ x: round2(p.x), y: round2(p.y) })),
    { x: round2(fpBox.x), y: round2(fpBox.y) },
    { x: round2(fpBox.x + fpBox.w), y: round2(fpBox.y) },
    { x: round2(fpBox.x + fpBox.w), y: round2(fpBox.y + fpBox.h) },
    { x: round2(fpBox.x), y: round2(fpBox.y + fpBox.h) },
  ];
  const uniqueCorners: Pt[] = [];
  for (const c of cornerPool) {
    if (!uniqueCorners.some((u) => Math.hypot(u.x - c.x, u.y - c.y) < 0.3)) uniqueCorners.push(c);
  }
  const downpipes: PlumbingFixture[] = [];
  for (let i = 0; i < Math.min(downpipeCount, uniqueCorners.length); i++) {
    downpipes.push(
      addFixture({
        kind: "rain_downpipe",
        label: `Talang tegak (rainwater downpipe) #${i + 1}`,
        level: baseLevel,
        x: uniqueCorners[i].x,
        y: uniqueCorners[i].y,
        network: "rainwater",
        diameterInch: 3,
      }),
    );
  }

  /* ------------------------- 5. Unit AC & Exhaust ------------------------- */
  const acUnits: AcUnitPlan[] = [];
  const acFixturesOutdoor: { roomId: string; fixture: PlumbingFixture; indoor: Pt }[] = [];
  const outdoorGarden = nearestGarden(gardens, ["side_lightwell", "rear_service_yard", "pocket_dry_garden", "inner_courtyard"]);
  const outdoorBase = outdoorGarden ? gardenCenter(outdoorGarden) : { x: round2(siteW - 0.6), y: round2(siteD - 0.6) };
  const frontLineY = roomBox.y;
  const acEligible = rooms.filter(
    (r) =>
      r.fungsi === "kamar_utama" ||
      r.fungsi === "kamar_tidur" ||
      r.fungsi === "ruang_keluarga" ||
      (r.fungsi === "kerja" && polygonArea(r.polygon) >= 8),
  );
  acEligible.forEach((room, i) => {
    const indoor = sampleRoomPoints(room, 1, rand, [])[0] ?? roomCentroid(room);
    const area = polygonArea(room.polygon);
    const btuPerM2 = room.fungsi === "ruang_keluarga" ? 550 : 500;
    const btu = Math.max(5000, Math.ceil((area * btuPerM2) / 500) * 500);
    const upperFloorWallPoint = room.level > baseLevel
      ? room.polygon
          .map((_, edgeIndex) => pointOnRoomWall(room, edgeIndex, 0.5, 0.25))
          .find((point) => outdoorPoints.every((other) => distanceM(point, other) >= 0.5)) ?? pointOnRoomWall(room, i % room.polygon.length, 0.5, 0.25)
      : undefined;
    const outdoorResolved = upperFloorWallPoint
      ? { point: upperFloorWallPoint, constrained: false }
      : resolveOutdoorPoint(
          { x: round2(outdoorBase.x + (i % 3) * 0.7), y: round2(outdoorBase.y + Math.floor(i / 3) * 0.5) },
          footprint,
          siteW,
          siteD,
          knownSite,
          outdoorPoints,
        );
    const outdoorPos = outdoorResolved.point;
    const outdoorNoteText = outdoorNote(outdoorResolved.constrained);
    const outdoorFixtureNote = outdoorNoteText ? { note: outdoorNoteText } : {};
    const acIn = addFixture({
      kind: "ac_indoor",
      label: `AC indoor ${btu} BTU — ${room.name}`,
      roomId: room.id,
      level: room.level,
      x: indoor.x,
      y: indoor.y,
      network: "hvac_condensate",
      diameterInch: 0.75,
    });
    const acOut = addFixture({
      kind: "ac_outdoor",
      label: `AC outdoor ${btu} BTU — ${room.name}${outdoorLabel(outdoorResolved.constrained)}`,
      level: baseLevel,
      x: outdoorPos.x,
      y: outdoorPos.y,
      network: "hvac_condensate",
      diameterInch: 0.75,
      ...outdoorFixtureNote,
    });
    acFixturesOutdoor.push({ roomId: room.id, fixture: acOut, indoor });
    acUnits.push({
      id: `AC-${i + 1}-${room.id}`,
      roomId: room.id,
      level: room.level,
      indoor,
      outdoor: outdoorPos,
      outdoorHidden: outdoorPos.y > frontLineY + 0.5,
      btu,
      condensatePipeM: round2(orthoRoute(indoor, outdoorPos, room.level).lengthM),
      condenserToGardenM: 0,
    });
    rememberOutdoorPoint(outdoorPos);
    void acIn;
  });

  // Exhaust fan: dari laporan ventilasi (ruang basah landlocked) atau deteksi lokal
  const exhaustFans: ExhaustFanPlan[] = [];
  const landlockedIds = new Set(
    input.ventilation
      ? input.ventilation.rooms.filter((r) => r.needsExhaust).map((r) => r.roomId)
      : wetRooms
          .filter((r) => {
            const own = openings.filter((o) => openingRoomIds(o).includes(r.id));
            return !own.some((o) => o.toExterior || o.wall === "luar");
          })
          .map((r) => r.id),
  );
  for (const room of wetRooms) {
    if (!landlockedIds.has(room.id)) continue;
    const p = sampleRoomPoints(room, 1, rand, [])[0] ?? roomCentroid(room);
    const nearestEdge = Math.min(p.x, siteW - p.x, p.y, siteD - p.y);
    const ductLengthM = round2(nearestEdge + 0.5);
    addFixture({
      kind: "exhaust_fan",
      label: `Exhaust fan + ducting — ${room.name}`,
      roomId: room.id,
      level: room.level,
      x: p.x,
      y: p.y,
      network: "hvac_condensate",
      diameterInch: 4,
      note: "Ruangan basah landlocked — wajib exhaust + ducting plafon",
    });
    exhaustFans.push({
      id: `EX-${exhaustFans.length + 1}-${room.id}`,
      roomId: room.id,
      level: room.level,
      x: p.x,
      y: p.y,
      ductLengthM,
      reason: "Ruangan basah terkunci di tengah (landlocked) — exhaust fan + ducting plafon",
    });
  }

  /* --------------------------- 6. Rute perpipaan -------------------------- */
  // 6a. Air bersih: meter -> toren (naik) -> header basah; cabang ke setiap fixture
  const meterPt = { x: waterMeter.x, y: waterMeter.y };
  const tankPt = { x: roofTank.x, y: roofTank.y };
  const riseM = floorCount * levelHeightM;
  const tMeterTank = addPipe(
    "clean_water",
    waterMeter.id,
    meterPt,
    roofTank.id,
    tankPt,
    0.75,
      baseLevel,
    'PVC AW 3/4"',
    true,
    undefined,
    riseM,
  );
  const tTankHeader = addPipe(
    "clean_water",
    roofTank.id,
    tankPt,
    "header-basah",
    stackCentroid,
    0.75,
      baseLevel,
    'PVC AW 3/4"',
    true,
    undefined,
    0,
  );
  const cleanWaterTrunkM = round2(tMeterTank.lengthM + tTankHeader.lengthM);
  let cleanWaterBranchM = 0;
  for (const { fixture } of cleanFixtures) {
    const seg = addPipe(
      "clean_water",
      "header-basah",
      stackCentroid,
      fixture.id,
      { x: fixture.x, y: fixture.y },
      0.5,
      fixture.level,
      'PVC AW 1/2"',
      false,
      undefined,
      fixture.level > baseLevel ? (fixture.level - baseLevel) * levelHeightM : 0,
    );
    cleanWaterBranchM += seg.lengthM;
  }

  // 6b. Blackwater: kloset -> stack -> bio-septic (PVC 4", slope >= 2%)
  let blackwaterTrunkM = 0;
  let blackwaterBranchM = 0;
  for (const closet of fixtures.filter((f) => f.kind === "closet")) {
    const seg = addPipe(
      "blackwater",
      closet.id,
      { x: closet.x, y: closet.y },
      "wet-stack",
      stackCentroid,
      4,
      closet.level,
      'PVC D 4"',
      false,
      2,
      closet.level > baseLevel ? (closet.level - baseLevel) * levelHeightM : 0,
    );
    blackwaterBranchM += seg.lengthM;
  }
  const closets = fixtures.filter((f) => f.kind === "closet");
  if (closets.length) {
    const trunk = addPipe(
      "blackwater",
      "wet-stack",
      stackCentroid,
      bioSeptic.id,
      { x: bioSeptic.x, y: bioSeptic.y },
      4,
      baseLevel,
      'PVC D 4"',
      true,
      2,
    );
    blackwaterTrunkM = trunk.lengthM;
  }

  const septicSoakaway = soakaways[0];
  if (septicSoakaway) {
    const effluent = addPipe(
      "blackwater",
      bioSeptic.id,
      { x: bioSeptic.x, y: bioSeptic.y },
      septicSoakaway.id,
      { x: septicSoakaway.x, y: septicSoakaway.y },
      4,
      baseLevel,
      'PVC D 4"',
      true,
      2,
    );
    blackwaterTrunkM += effluent.lengthM;
  }

  // 6c. Greywater: dapur -> grease trap -> bak kontrol; KM/cuci -> bak kontrol; bak kontrol -> resapan/drainase
  let greywaterTrunkM = 0;
  let greywaterBranchM = 0;
  const sinkFixtures = fixtures.filter((f) => f.kind === "kitchen_sink");
  for (const sink of sinkFixtures) {
    const target = greaseTrap ?? controlTank;
    const seg = addPipe(
      "greywater",
      sink.id,
      { x: sink.x, y: sink.y },
      target.id,
      { x: target.x, y: target.y },
      3,
      sink.level,
      'PVC D 3"',
      false,
      2,
    );
    greywaterBranchM += seg.lengthM;
  }
  if (greaseTrap) {
    const trunk = addPipe(
      "greywater",
      greaseTrap.id,
      { x: greaseTrap.x, y: greaseTrap.y },
      controlTank.id,
      { x: controlTank.x, y: controlTank.y },
      3,
      greaseTrap.level,
      'PVC D 3"',
      true,
      2,
    );
    greywaterTrunkM += trunk.lengthM;
  }
  const greySources = fixtures.filter(
    (f) => f.kind === "floor_drain" || f.kind === "washbasin" || f.kind === "washing_machine",
  );
  for (const src of greySources) {
    const seg = addPipe(
      "greywater",
      src.id,
      { x: src.x, y: src.y },
      controlTank.id,
      { x: controlTank.x, y: controlTank.y },
      3,
      src.level,
      'PVC D 3"',
      false,
      2,
    );
    greywaterBranchM += seg.lengthM;
  }
  const dischargeTarget = soakaways[0] ?? bioSeptic;
  const gwDischarge = addPipe(
    "greywater",
    controlTank.id,
    { x: controlTank.x, y: controlTank.y },
    dischargeTarget.id,
    { x: dischargeTarget.x, y: dischargeTarget.y },
    3,
      baseLevel,
    'PVC D 3"',
    true,
    2,
  );
  greywaterTrunkM += gwDischarge.lengthM;

  // 6d. Air hujan: downpipe -> sumur resapan
  let rainwaterM = 0;
  downpipes.forEach((dp, i) => {
    const target = soakaways[i % soakaways.length];
    const seg = addPipe(
      "rainwater",
      dp.id,
      { x: dp.x, y: dp.y },
      target.id,
      { x: target.x, y: target.y },
      3,
    baseLevel,
      'PVC D 3"',
      true,
      undefined,
      riseM,
    );
    rainwaterM += seg.lengthM;
  });
  rainwaterM = round2(rainwaterM);

  // 6e. Kondensat AC: indoor -> outdoor -> taman/sumur resapan
  let condensateM = 0;
  acFixturesOutdoor.forEach(({ fixture: outdoor, indoor }, i) => {
    const ac = acUnits[i];
    if (!ac) return;
    const seg1 = addPipe(
      "hvac_condensate",
      `ac-indoor-${ac.roomId}`,
      indoor,
      outdoor.id,
      { x: outdoor.x, y: outdoor.y },
      0.75,
      ac.level,
      'PVC D 3/4"',
      false,
      undefined,
      ac.level > baseLevel ? (ac.level - baseLevel) * levelHeightM : 0,
    );
    const gardenTarget = soakaways[0] ?? controlTank;
    const seg2 = addPipe(
      "hvac_condensate",
      outdoor.id,
      { x: outdoor.x, y: outdoor.y },
      gardenTarget.id,
      { x: gardenTarget.x, y: gardenTarget.y },
      0.75,
      baseLevel,
      'PVC D 3/4"',
      false,
    );
    ac.condenserToGardenM = seg2.lengthM;
    ac.condensatePipeM = round2(seg1.lengthM + seg2.lengthM);
    condensateM += ac.condensatePipeM;
  });
  condensateM = round2(condensateM);

  /* ------------------------ 7. Ringkasan & skor --------------------------- */
  const wetClustering = input.wetClusteringScore ?? computeWetClusteringScore(rooms);
  let verticalShaftOk = false;
  for (const upper of wetRooms.filter((r) => r.level > baseLevel)) {
    for (const lower of wetRooms.filter((r) => r.level === baseLevel)) {
      if (wetRoomOverlap(upper, lower) >= 1) verticalShaftOk = true;
    }
  }

  const fixtureBreakdown: Record<string, number> = {};
  for (const f of fixtures) fixtureBreakdown[f.kind] = (fixtureBreakdown[f.kind] ?? 0) + 1;
  const fixturePointCount = fixtures.filter((f) => waterPointKinds.has(f.kind)).length;

  const plumbing: PlumbingResult = {
    fixtures,
    pipes,
    cleanWaterTrunkM,
    cleanWaterBranchM: round2(cleanWaterBranchM),
    blackwaterTrunkM,
    blackwaterBranchM: round2(blackwaterBranchM),
    greywaterTrunkM: round2(greywaterTrunkM),
    greywaterBranchM: round2(greywaterBranchM),
    rainwaterM,
    condensateM,
    septicVolumeM3,
    soakawayCount,
    greaseTrapCount: greaseTrap ? 1 : 0,
    floorDrainCount: fixtures.filter((f) => f.kind === "floor_drain").length,
    wetWallBonus: wetClustering,
    verticalShaftOk: verticalShaftOk || !hasLevel2(rooms),
    fixturePointCount,
    fixtureBreakdown,
  };
  return { plumbing, hvac: { acUnits, exhaustFans } };
}
