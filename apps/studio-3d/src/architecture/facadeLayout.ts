import type { ArchLevel, ArchOpening, ArchRoom, ArchWall, HouseSceneV1, Pt2D } from './contract';

export interface Box3M {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface OpeningWorldBox {
  opening: ArchOpening;
  wall: ArchWall;
  box: Box3M;
  cx: number;
  cz: number;
  isDoor: boolean;
  isFront: boolean;
}

export interface FacadeElementPlacement {
  enabled: boolean;
  box: Box3M;
}

export interface FacadeSecondarySkinPlacement {
  enabled: boolean;
  level: number;
  box: Box3M;
  slatCount: number;
}

export interface FacadeFencePlacement {
  enabled: boolean;
  lotMinX: number;
  lotMaxX: number;
  frontZ: number;
  gateMinX: number;
  gateMaxX: number;
  heightM: number;
  leftBox: Box3M | null;
  rightBox: Box3M | null;
}

export interface FacadeLayoutResult {
  frontZ0: number;
  frontZ1: number | null;
  fp0: { minX: number; maxX: number; minZ: number; maxZ: number; w: number; d: number };
  fp1: { minX: number; maxX: number; minZ: number; maxZ: number; w: number; d: number } | null;
  openings: OpeningWorldBox[];
  mainDoor: OpeningWorldBox | null;
  balconyDoors: OpeningWorldBox[];
  hasBalconyAccessDoor: boolean;
  balcony: FacadeElementPlacement & { railingHeightM: number };
  canopy: FacadeElementPlacement;
  secondarySkin: FacadeSecondarySkinPlacement;
  fence: FacadeFencePlacement;
  carportRoom: ArchRoom | null;
}

export interface FacadeCollision {
  element: 'canopy' | 'balcony' | 'secondarySkin' | 'fence';
  against: string;
  message: string;
}

const DOOR_KINDS = new Set(['pintu', 'pintu_ganda', 'pintu_geser']);

export function isDoorOpeningKind(kind: ArchOpening['kind'] | string): boolean {
  return DOOR_KINDS.has(kind);
}

function bbox2D(pts: Pt2D[]): { minX: number; maxX: number; minZ: number; maxZ: number; w: number; d: number } {
  if (!pts.length) return { minX: 0, maxX: 0, minZ: 0, maxZ: 0, w: 0, d: 0 };
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  return { minX, maxX, minZ, maxZ, w: maxX - minX, d: maxZ - minZ };
}

function rectsOverlapXY(a: Box3M, b: Box3M, eps = 0.01): boolean {
  return (
    a.minX < b.maxX - eps &&
    a.maxX > b.minX + eps &&
    a.minY < b.maxY - eps &&
    a.maxY > b.minY + eps
  );
}

function intervalsOverlap1D(a0: number, a1: number, b0: number, b1: number, eps = 0.02): boolean {
  return a0 < b1 - eps && a1 > b0 + eps;
}

export function resolveOpeningWorldBox(opening: ArchOpening, wall: ArchWall, level: ArchLevel | undefined, frontZ: number): OpeningWorldBox {
  const elev = level?.elevationM ?? 0;
  const dx = wall.end.x - wall.start.x;
  const dz = wall.end.z - wall.start.z;
  const len = Math.max(0.01, Math.hypot(dx, dz));
  const cx = wall.start.x + dx * opening.t;
  const cz = wall.start.z + dz * opening.t;
  const ux = Math.abs(dx / len);
  const uz = Math.abs(dz / len);
  const hw = opening.widthM / 2;
  const ht = wall.thicknessM / 2 + 0.02;
  const spanX = ux * hw + ht;
  const spanZ = uz * hw + ht;
  const minY = elev + opening.sillM;
  const maxY = minY + opening.heightM;
  const isFront = !wall.interior && Math.abs(cz - frontZ) <= 0.55;
  return {
    opening,
    wall,
    cx,
    cz,
    isDoor: isDoorOpeningKind(opening.kind),
    isFront,
    box: {
      minX: cx - spanX,
      maxX: cx + spanX,
      minY,
      maxY,
      minZ: cz - spanZ,
      maxZ: cz + spanZ,
    },
  };
}

export function resolveFacadeLayout(scene: HouseSceneV1): FacadeLayoutResult {
  const lv0 = scene.levels[0];
  const lv1 = scene.levels.find((l) => l.index === 1) ?? (scene.levels.length > 1 ? scene.levels[1] : undefined);
  const fp0 = bbox2D(lv0?.footprint ?? []);
  const fp1 = lv1 ? bbox2D(lv1.footprint) : null;
  const wallById = new Map(scene.archWalls.map((w) => [w.id, w]));
  const levelByIdx = new Map(scene.levels.map((l) => [l.index, l]));

  const openings: OpeningWorldBox[] = [];
  for (const op of scene.openings) {
    const wall = wallById.get(op.wallId);
    if (!wall) continue;
    const lvl = levelByIdx.get(op.level) ?? lv0;
    const lvlFp = lvl ? bbox2D(lvl.footprint) : fp0;
    openings.push(resolveOpeningWorldBox(op, wall, lvl, lvlFp.minZ));
  }

  const frontLv0 = openings.filter((o) => o.wall.level === 0 && o.isFront);
  const frontLv1 = fp1 ? openings.filter((o) => o.wall.level === 1 && o.isFront) : [];

  const mainDoor =
    frontLv0.find((o) => o.isDoor && o.opening.isEntry) ??
    frontLv0.find((o) => o.isDoor) ??
    openings.find((o) => o.wall.level === 0 && o.isDoor) ??
    null;

  const balconyDoors = frontLv1.filter((o) => o.isDoor);
  const hasBalconyAccessDoor = Boolean(lv1 && fp1 && balconyDoors.length > 0);
  const frontWindowsLv0 = frontLv0.filter((o) => !o.isDoor);
  const frontWindowsLv1 = frontLv1.filter((o) => !o.isDoor);

  // 1. Balkon lantai atas — wajib ada pintu akses lantai atas & bebas tabrakan jendela
  let balconyEnabled = Boolean(scene.facade.balcony && hasBalconyAccessDoor && lv1 && fp1);
  let balconyBox: Box3M = { minX: 0, maxX: 0, minY: 0, maxY: 0, minZ: 0, maxZ: 0 };
  if (balconyEnabled && lv1 && fp1) {
    const primaryDoor = balconyDoors[0];
    const desiredW = Math.max(primaryDoor.opening.widthM + 0.7, Math.min(2.8, fp1.w - 0.3));
    let bMinX = Math.max(fp1.minX + 0.12, primaryDoor.cx - desiredW / 2);
    let bMaxX = Math.min(fp1.maxX - 0.12, bMinX + desiredW);
    if (bMaxX - bMinX < desiredW) {
      bMinX = Math.max(fp1.minX + 0.12, bMaxX - desiredW);
    }

    for (const win of frontWindowsLv1) {
      if (!intervalsOverlap1D(bMinX, bMaxX, win.box.minX, win.box.maxX, 0.08)) continue;
      if (win.cx < primaryDoor.cx) {
        bMinX = Math.max(bMinX, win.box.maxX + 0.12);
      } else {
        bMaxX = Math.min(bMaxX, win.box.minX - 0.12);
      }
    }
    bMinX = Math.min(bMinX, primaryDoor.box.minX - 0.12);
    bMaxX = Math.max(bMaxX, primaryDoor.box.maxX + 0.12);

    if (bMaxX - bMinX < primaryDoor.opening.widthM) {
      balconyEnabled = false;
    } else {
      const minSafeBalconyBottomY = Math.max(
        lv1.elevationM - 0.15,
        ...frontLv0
          .filter((o) => intervalsOverlap1D(bMinX, bMaxX, o.box.minX, o.box.maxX, 0.05))
          .map((o) => o.box.maxY + 0.18),
      );
      const slabTopY = Math.max(lv1.elevationM, minSafeBalconyBottomY + 0.15);
      const slabBottomY = slabTopY - 0.15;
      balconyBox = {
        minX: bMinX,
        maxX: bMaxX,
        minY: slabBottomY,
        maxY: slabTopY + 0.95,
        minZ: fp1.minZ - 1.12,
        maxZ: fp1.minZ - 0.075,
      };
    }
  }

  // 2. Kanopi teras — tepat di atas pintu utama dengan clearance aman di atas jendela & di bawah balkon/Lt2
  let canopyEnabled = Boolean(scene.facade.canopy);
  let canopyBox: Box3M = { minX: 0, maxX: 0, minY: 0, maxY: 0, minZ: 0, maxZ: 0 };
  if (canopyEnabled && lv0) {
    const anchorX = mainDoor ? mainDoor.cx : fp0.minX + Math.min(1.6, fp0.w * 0.3);
    const baseW = Math.min(fp0.w - 0.35, Math.max(1.5, (mainDoor?.opening.widthM ?? 1.0) + 0.7));
    let cMinX = Math.max(fp0.minX + 0.1, anchorX - baseW / 2);
    let cMaxX = Math.min(fp0.maxX - 0.1, cMinX + baseW);
    if (cMaxX - cMinX < baseW) {
      cMinX = Math.max(fp0.minX + 0.1, cMaxX - baseW);
    }

    const overlappingWinsLv0 = frontWindowsLv0.filter((w) =>
      intervalsOverlap1D(cMinX, cMaxX, w.box.minX, w.box.maxX, 0.05),
    );
    const maxUnderlyingTop = Math.max(
      mainDoor ? mainDoor.box.maxY : 2.1,
      ...overlappingWinsLv0.map((w) => w.box.maxY),
    );
    const upperCeilingCap = balconyEnabled
      ? balconyBox.minY - 0.12
      : (lv1 ? lv1.elevationM - 0.12 : lv0.heightM - 0.06);
    const canopyBottomY = Math.min(upperCeilingCap - 0.1, Math.max(maxUnderlyingTop + 0.14, 2.34));
    const canopyTopY = canopyBottomY + 0.1;

    // Jika terlalu sempit secara vertikal terhadap jendela di bawahnya, geser horizontal agar tak menutupi jendela
    if (canopyBottomY <= maxUnderlyingTop + 0.04) {
      for (const win of overlappingWinsLv0) {
        if (win.cx < anchorX) cMinX = Math.max(cMinX, win.box.maxX + 0.1);
        else cMaxX = Math.min(cMaxX, win.box.minX - 0.1);
      }
    }

    if (cMaxX - cMinX < 0.7 || canopyTopY > upperCeilingCap + 0.01) {
      canopyEnabled = false;
    } else {
      canopyBox = {
        minX: cMinX,
        maxX: cMaxX,
        minY: canopyBottomY,
        maxY: canopyTopY,
        minZ: fp0.minZ - 1.02,
        maxZ: fp0.minZ - 0.075,
      };
    }
  }

  // 3. Secondary skin kisi kayu — hanya pada zona dinding masif tanpa menabrak jendela/pintu/balkon
  let skinEnabled = Boolean(scene.facade.secondarySkin);
  const skinLevel = lv1 && fp1 ? 1 : 0;
  const skinFp = skinLevel === 1 && fp1 ? fp1 : fp0;
  const skinLvl = skinLevel === 1 && lv1 ? lv1 : lv0;
  const skinLevelOpenings = skinLevel === 1 ? frontLv1 : frontLv0;
  let skinBox: Box3M = { minX: 0, maxX: 0, minY: 0, maxY: 0, minZ: 0, maxZ: 0 };
  let skinSlats = 0;

  if (skinEnabled && skinLvl) {
    const blocked: Array<[number, number]> = skinLevelOpenings.map((o) => [o.box.minX - 0.12, o.box.maxX + 0.12]);
    if (skinLevel === 1 && balconyEnabled) {
      blocked.push([balconyBox.minX - 0.12, balconyBox.maxX + 0.12]);
    }
    if (skinLevel === 0 && canopyEnabled) {
      blocked.push([canopyBox.minX - 0.1, canopyBox.maxX + 0.1]);
    }
    blocked.sort((a, b) => a[0] - b[0]);

    const freeSpans: Array<[number, number]> = [];
    let cursor = skinFp.minX + 0.18;
    const endLimit = skinFp.maxX - 0.18;
    for (const [b0, b1] of blocked) {
      if (b0 > cursor + 0.45) {
        freeSpans.push([cursor, Math.min(b0, endLimit)]);
      }
      cursor = Math.max(cursor, b1);
    }
    if (endLimit > cursor + 0.45) {
      freeSpans.push([cursor, endLimit]);
    }

    if (freeSpans.length > 0) {
      freeSpans.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]));
      const best = freeSpans[0];
      const maxSpanW = Math.min(1.8, best[1] - best[0]);
      const x0 = best[0];
      const x1 = x0 + maxSpanW;
      skinBox = {
        minX: x0,
        maxX: x1,
        minY: skinLvl.elevationM + 0.18,
        maxY: skinLvl.elevationM + skinLvl.heightM - 0.18,
        minZ: skinFp.minZ - 0.1,
        maxZ: skinFp.minZ - 0.01,
      };
      skinSlats = Math.max(3, Math.floor(maxSpanW / 0.16));
    } else {
      // Fallback: kisi-kisi horizontal header tepat di atas seluruh bukaan bila tidak ada pier masif
      const highestOpeningTop = Math.max(
        skinLvl.elevationM + 2.1,
        ...skinLevelOpenings.map((o) => o.box.maxY),
      );
      const maxTop = skinLvl.elevationM + skinLvl.heightM - 0.12;
      if (maxTop - (highestOpeningTop + 0.1) >= 0.32 && skinFp.w >= 1.2) {
        skinBox = {
          minX: skinFp.minX + 0.25,
          maxX: skinFp.maxX - 0.25,
          minY: highestOpeningTop + 0.1,
          maxY: maxTop,
          minZ: skinFp.minZ - 0.1,
          maxZ: skinFp.minZ - 0.01,
        };
        skinSlats = Math.max(4, Math.floor((skinBox.maxX - skinBox.minX) / 0.18));
      } else {
        skinEnabled = false;
      }
    }
  }

  // 4. Carport & Pagar Depan dengan bukaan gerbang di jalur carport / pintu masuk
  const carportRoom = scene.rooms.find((r) => r.level === 0 && r.fungsi === 'carport') ?? null;
  const lotCenterX = (fp0.minX + fp0.maxX) / 2;
  const lotMinX = lotCenterX - scene.site.landWidthM / 2;
  const lotMaxX = lotCenterX + scene.site.landWidthM / 2;
  const fenceFrontZ = fp0.minZ - scene.site.setbackFrontM;
  const carportBBox = carportRoom ? bbox2D(carportRoom.polygon) : null;
  const gateCenterX = carportBBox
    ? (carportBBox.minX + carportBBox.maxX) / 2
    : (mainDoor ? mainDoor.cx : lotCenterX);
  const gateWidth = Math.min(scene.site.landWidthM * 0.45, carportBBox ? Math.max(2.6, carportBBox.w * 0.85) : 2.2);
  const gateMinX = Math.max(lotMinX + 0.25, gateCenterX - gateWidth / 2);
  const gateMaxX = Math.min(lotMaxX - 0.25, gateMinX + gateWidth);

  const fenceEnabled = Boolean(scene.facade.fence);
  const fenceH = 1.45;
  const leftBox =
    fenceEnabled && gateMinX - lotMinX > 0.25
      ? { minX: lotMinX, maxX: gateMinX, minY: 0, maxY: fenceH, minZ: fenceFrontZ - 0.08, maxZ: fenceFrontZ + 0.08 }
      : null;
  const rightBox =
    fenceEnabled && lotMaxX - gateMaxX > 0.25
      ? { minX: gateMaxX, maxX: lotMaxX, minY: 0, maxY: fenceH, minZ: fenceFrontZ - 0.08, maxZ: fenceFrontZ + 0.08 }
      : null;

  return {
    frontZ0: fp0.minZ,
    frontZ1: fp1 ? fp1.minZ : null,
    fp0,
    fp1,
    openings,
    mainDoor,
    balconyDoors,
    hasBalconyAccessDoor,
    balcony: {
      enabled: balconyEnabled,
      box: balconyBox,
      railingHeightM: 0.95,
    },
    canopy: {
      enabled: canopyEnabled,
      box: canopyBox,
    },
    secondarySkin: {
      enabled: skinEnabled,
      level: skinLevel,
      box: skinBox,
      slatCount: skinSlats,
    },
    fence: {
      enabled: fenceEnabled,
      lotMinX,
      lotMaxX,
      frontZ: fenceFrontZ,
      gateMinX,
      gateMaxX,
      heightM: fenceH,
      leftBox,
      rightBox,
    },
    carportRoom,
  };
}

export function detectFacadeCollisions(scene: HouseSceneV1, layout = resolveFacadeLayout(scene)): FacadeCollision[] {
  const out: FacadeCollision[] = [];
  const frontOpenings = layout.openings.filter((o) => o.isFront);
  const checkXY = (element: FacadeCollision['element'], box: Box3M, targetOps: OpeningWorldBox[]) => {
    for (const op of targetOps) {
      if (rectsOverlapXY(box, op.box, 0.02)) {
        out.push({
          element,
          against: op.opening.id,
          message: `${element} bertabrakan dengan ${op.opening.kind} (${op.opening.id})`,
        });
      }
    }
  };

  if (layout.canopy.enabled) {
    checkXY('canopy', layout.canopy.box, frontOpenings);
    if (layout.balcony.enabled && rectsOverlapXY(layout.canopy.box, layout.balcony.box, 0.01)) {
      out.push({ element: 'canopy', against: 'balcony', message: 'canopy bertabrakan dengan balcony' });
    }
  }

  if (layout.balcony.enabled) {
    const slabTopY = layout.balcony.box.maxY - layout.balcony.railingHeightM;
    const validDoors = layout.balconyDoors.filter(
      (d) =>
        d.box.minX >= layout.balcony.box.minX - 0.02 &&
        d.box.maxX <= layout.balcony.box.maxX + 0.02 &&
        d.box.minY >= slabTopY - 0.05,
    );
    if (!layout.hasBalconyAccessDoor || validDoors.length === 0) {
      out.push({ element: 'balcony', against: 'no_access_door', message: 'balcony aktif tanpa pintu akses lantai atas yang terhubung' });
    }
    const nonDoorFrontOpenings = frontOpenings.filter((o) => !o.isDoor || o.wall.level === 0);
    checkXY('balcony', layout.balcony.box, nonDoorFrontOpenings);
  }

  if (layout.secondarySkin.enabled) {
    checkXY('secondarySkin', layout.secondarySkin.box, frontOpenings);
    if (layout.balcony.enabled && rectsOverlapXY(layout.secondarySkin.box, layout.balcony.box, 0.01)) {
      out.push({ element: 'secondarySkin', against: 'balcony', message: 'secondarySkin bertabrakan dengan balcony' });
    }
    if (layout.canopy.enabled && rectsOverlapXY(layout.secondarySkin.box, layout.canopy.box, 0.01)) {
      out.push({ element: 'secondarySkin', against: 'canopy', message: 'secondarySkin bertabrakan dengan canopy' });
    }
  }

  return out;
}
