import * as THREE from 'three';
import type {
  ArchFloorMaterial,
  ArchFurniture,
  ArchOpening,
  ArchStair,
  ArchWall,
  ArchWallMaterial,
  HouseSceneV1,
  Pt2D,
} from './contract';
import { dist2D, polygonBBox2D } from './geometry';

const MM = 1000;

export interface ArchBuildOpts {
  activeLevel?: number;
  roofMode?: 'solid' | 'xray' | 'hidden';
  showFurniture?: boolean;
  openIds?: string[];
  selectedIds?: string[];
  clippingPlanes?: THREE.Plane[];
  soloActiveLevel?: boolean;
}

export interface BuiltArchScene {
  group: THREE.Group;
  centerMm: { x: number; z: number };
  radiusMm: number;
  dispose: () => void;
}

function makeProceduralTex(
  cache: Map<string, THREE.CanvasTexture>,
  key: string,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
  repX = 4,
  repY = 4,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  draw(ctx);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repX, repY);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cache.set(key, tex);
  return tex;
}

class ArchMatPool {
  private mats = new Map<string, THREE.MeshStandardMaterial>();
  private texs = new Map<string, THREE.CanvasTexture>();
  private geos: THREE.BufferGeometry[] = [];
  constructor(private clippingPlanes: THREE.Plane[] = []) {}

  trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geos.push(g);
    return g;
  }

  get(
    color: string,
    opts: { roughness?: number; metalness?: number; opacity?: number; map?: THREE.CanvasTexture | null; side?: THREE.Side } = {},
  ): THREE.MeshStandardMaterial {
    const r = opts.roughness ?? 0.65;
    const m = opts.metalness ?? 0.05;
    const o = opts.opacity ?? 1;
    const s = opts.side ?? THREE.FrontSide;
    const key = `${color}|${r}|${m}|${o}|${s}|${opts.map?.uuid ?? ''}|${this.clippingPlanes.length}`;
    let mat = this.mats.get(key);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(color),
        roughness: r,
        metalness: m,
        transparent: o < 1,
        opacity: o,
        map: opts.map ?? null,
        side: s,
        ...(this.clippingPlanes.length ? { clippingPlanes: this.clippingPlanes, clipShadows: true } : {}),
      });
      this.mats.set(key, mat);
    }
    return mat;
  }

  floorMat(kind: ArchFloorMaterial): THREE.MeshStandardMaterial {
    if (kind === 'parket_kayu') {
      const map = makeProceduralTex(this.texs, 'arch-parket', 256, 256, (ctx) => {
        ctx.fillStyle = '#B88D63';
        ctx.fillRect(0, 0, 256, 256);
        ctx.strokeStyle = 'rgba(70,40,15,0.22)';
        ctx.lineWidth = 2;
        for (let y = 0; y < 256; y += 32) {
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
        }
      }, 6, 6);
      return this.get('#FFFFFF', { roughness: 0.45, metalness: 0.05, map });
    }
    if (kind === 'granit') {
      const map = makeProceduralTex(this.texs, 'arch-granit', 256, 256, (ctx) => {
        ctx.fillStyle = '#ECE9E2';
        ctx.fillRect(0, 0, 256, 256);
        ctx.strokeStyle = 'rgba(120,120,115,0.22)';
        ctx.lineWidth = 2;
        ctx.strokeRect(0, 0, 128, 128);
        ctx.strokeRect(128, 0, 128, 128);
        ctx.strokeRect(0, 128, 128, 128);
        ctx.strokeRect(128, 128, 128, 128);
      }, 5, 5);
      return this.get('#FFFFFF', { roughness: 0.25, metalness: 0.08, map });
    }
    if (kind === 'beton_ekspos') {
      return this.get('#9CA3AF', { roughness: 0.85, metalness: 0.02 });
    }
    if (kind === 'batu_alam') {
      return this.get('#78716C', { roughness: 0.9, metalness: 0.04 });
    }
    const map = makeProceduralTex(this.texs, 'arch-keramik', 256, 256, (ctx) => {
      ctx.fillStyle = '#F3F1EB';
      ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = 'rgba(140,140,135,0.28)';
      ctx.lineWidth = 2;
      for (let i = 0; i <= 256; i += 64) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
      }
    }, 6, 6);
    return this.get('#FFFFFF', { roughness: 0.35, metalness: 0.04, map });
  }

  wallMat(kind: ArchWallMaterial, color: string): THREE.MeshStandardMaterial {
    if (kind === 'bata_ekspos') {
      const map = makeProceduralTex(this.texs, 'arch-bata', 256, 256, (ctx) => {
        ctx.fillStyle = '#9A4B38';
        ctx.fillRect(0, 0, 256, 256);
        ctx.strokeStyle = 'rgba(235,225,210,0.45)';
        ctx.lineWidth = 3;
        for (let row = 0; row < 8; row++) {
          const y = row * 32;
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
          const off = (row % 2) * 32;
          for (let x = off; x < 256; x += 64) {
            ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 32); ctx.stroke();
          }
        }
      }, 3, 2);
      return this.get('#FFFFFF', { roughness: 0.88, map });
    }
    if (kind === 'batu_alam') return this.get('#73706B', { roughness: 0.92 });
    if (kind === 'beton_ekspos') return this.get('#8D9297', { roughness: 0.85 });
    if (kind === 'kayu_wpc') return this.get('#9A6B46', { roughness: 0.6 });
    return this.get(color, { roughness: 0.78 });
  }

  dispose() {
    for (const m of this.mats.values()) m.dispose();
    for (const t of this.texs.values()) t.dispose();
    for (const g of this.geos) g.dispose();
    this.mats.clear();
    this.texs.clear();
    this.geos = [];
  }
}

function tagArch(obj: THREE.Object3D, archId: string, archKind: string, archLabel: string) {
  obj.userData.archId = archId;
  obj.userData.archKind = archKind;
  obj.userData.archLabel = archLabel;
  obj.traverse((child) => {
    child.userData.archId = archId;
    child.userData.archKind = archKind;
    child.userData.archLabel = archLabel;
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
}

function polygonShapeMm(pts: Pt2D[]): THREE.Shape {
  const shape = new THREE.Shape();
  pts.forEach((p, i) => {
    const x = p.x * MM;
    const y = -p.z * MM; // Rotasi -PI/2 pada sumbu X: +Y shape -> -Z dunia
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  });
  shape.closePath();
  return shape;
}

function buildExtrudedPolygon(
  pool: ArchMatPool,
  pts: Pt2D[],
  thicknessMm: number,
  mat: THREE.Material,
  yMm: number,
  holePts?: Pt2D[][],
): THREE.Mesh {
  const shape = polygonShapeMm(pts);
  if (holePts) {
    for (const h of holePts) {
      if (h.length >= 3) shape.holes.push(polygonShapeMm(h));
    }
  }
  const geo = pool.trackGeo(
    new THREE.ExtrudeGeometry(shape, { depth: thicknessMm, bevelEnabled: false }),
  );
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = yMm;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function buildWallSegment(
  pool: ArchMatPool,
  wall: ArchWall,
  openings: ArchOpening[],
  baseYMm: number,
  openIds: Set<string>,
): THREE.Group {
  const g = new THREE.Group();
  const lenM = dist2D(wall.start, wall.end);
  if (lenM < 0.05) return g;

  const lenMm = lenM * MM;
  const hMm = wall.heightM * MM;
  const thickMm = wall.thicknessM * MM;
  const angle = Math.atan2(-(wall.end.z - wall.start.z), wall.end.x - wall.start.x);
  g.position.set(wall.start.x * MM, baseYMm, wall.start.z * MM);
  g.rotation.y = angle;

  const wallMat = pool.wallMat(wall.material, wall.color);
  const sortedOps = [...openings]
    .filter((o) => o.wallId === wall.id)
    .sort((a, b) => a.t - b.t);

  const boxPiece = (xStartMm: number, xEndMm: number, yBotMm: number, yTopMm: number, mat: THREE.Material, zThick = thickMm) => {
    const w = xEndMm - xStartMm;
    const h = yTopMm - yBotMm;
    if (w < 10 || h < 10) return;
    const m = new THREE.Mesh(pool.trackGeo(new THREE.BoxGeometry(w, h, zThick)), mat);
    m.position.set(xStartMm + w / 2, yBotMm + h / 2, 0);
    g.add(m);
  };

  if (!sortedOps.length) {
    boxPiece(0, lenMm, 0, hMm, wallMat);
    tagArch(g, wall.id, 'wall', wall.interior ? 'Dinding Dalam' : 'Dinding Luar');
    return g;
  }

  let cursor = 0;
  for (const op of sortedOps) {
    const centerMm = op.t * lenMm;
    const opWMm = Math.min(lenMm - 100, op.widthM * MM);
    const x0 = Math.max(cursor, centerMm - opWMm / 2);
    const x1 = Math.min(lenMm, x0 + opWMm);
    const y0 = Math.max(0, op.sillM * MM);
    const y1 = Math.min(hMm - 50, y0 + op.heightM * MM);

    if (x0 > cursor + 10) boxPiece(cursor, x0, 0, hMm, wallMat);
    if (y0 > 10) boxPiece(x0, x1, 0, y0, wallMat);
    if (hMm > y1 + 10) boxPiece(x0, x1, y1, hMm, wallMat);

    // Build kusen + kaca / daun pintu
    const opGroup = buildOpeningMesh(pool, op, x1 - x0, y1 - y0, thickMm, openIds.has(op.id));
    opGroup.position.set(x0, y0, 0);
    tagArch(opGroup, op.id, 'opening', `${op.kind} (${op.widthM}m)`);
    g.add(opGroup);

    cursor = x1;
  }
  if (cursor < lenMm - 10) {
    boxPiece(cursor, lenMm, 0, hMm, wallMat);
  }

  tagArch(g, wall.id, 'wall', wall.interior ? 'Dinding Dalam' : 'Dinding Luar');
  return g;
}

function buildOpeningMesh(
  pool: ArchMatPool,
  op: ArchOpening,
  wMm: number,
  hMm: number,
  thickMm: number,
  isOpen: boolean,
): THREE.Group {
  const g = new THREE.Group();
  const frameT = 48;
  const frameD = thickMm + 22;
  const frameMat = pool.get(op.frameColor || '#3A2E26', { roughness: 0.45, metalness: 0.15 });
  const glassMat = pool.get('#BEE3F8', { roughness: 0.1, metalness: 0.2, opacity: 0.36 });
  const doorMat = pool.get(op.kind === 'pintu_ganda' ? '#7C5338' : '#9B6E4C', { roughness: 0.55 });
  const handleMat = pool.get('#D4D4D8', { roughness: 0.25, metalness: 0.85 });

  const bar = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z = 0) => {
    const m = new THREE.Mesh(pool.trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    return m;
  };

  // Kusen kiri, kanan, atas (+ bawah untuk jendela)
  g.add(bar(frameT, hMm, frameD, frameMat, frameT / 2, hMm / 2));
  g.add(bar(frameT, hMm, frameD, frameMat, wMm - frameT / 2, hMm / 2));
  g.add(bar(wMm, frameT, frameD, frameMat, wMm / 2, hMm - frameT / 2));

  const isDoor = op.kind === 'pintu' || op.kind === 'pintu_ganda' || op.kind === 'pintu_geser';
  if (!isDoor) {
    g.add(bar(wMm, frameT, frameD, frameMat, wMm / 2, frameT / 2));
    const glassW = Math.max(40, wMm - frameT * 2);
    const glassH = Math.max(40, hMm - frameT * 2);
    g.add(bar(glassW, glassH, 14, glassMat, wMm / 2, hMm / 2));
    if (wMm > 1000) g.add(bar(36, glassH, 28, frameMat, wMm / 2, hMm / 2));
  } else if (op.kind === 'pintu_geser') {
    const panelW = (wMm - frameT * 2) * 0.54;
    const panelH = hMm - frameT - 10;
    const shift = isOpen ? panelW * 0.65 : 0;
    const leaf1 = new THREE.Group();
    leaf1.add(bar(panelW, panelH, 36, frameMat, panelW / 2, panelH / 2));
    leaf1.add(bar(Math.max(40, panelW - 120), Math.max(60, panelH - 160), 14, glassMat, panelW / 2, panelH / 2));
    leaf1.position.set(frameT + shift, 5, 16);
    const leaf2 = bar(panelW, panelH, 36, glassMat, frameT + (wMm - frameT * 2) - panelW / 2, panelH / 2 + 5, -16);
    g.add(leaf1, leaf2);
  } else {
    const leafCount = op.kind === 'pintu_ganda' ? 2 : 1;
    const innerW = wMm - frameT * 2;
    const leafW = innerW / leafCount;
    const leafH = hMm - frameT - 8;
    for (let i = 0; i < leafCount; i++) {
      const pivot = new THREE.Group();
      const hingeRight = (leafCount === 2 && i === 1) || (leafCount === 1 && op.swing === 'right');
      const px = frameT + i * leafW + (hingeRight ? leafW : 0);
      pivot.position.set(px, 4, 0);
      const sign = hingeRight ? -1 : 1;
      const leaf = bar(leafW - 6, leafH, 40, doorMat, sign * (leafW / 2), leafH / 2);
      const knob = bar(22, 130, 62, handleMat, sign * (leafW - 95), 980);
      pivot.add(leaf, knob);
      if (isOpen) pivot.rotation.y = hingeRight ? -Math.PI / 2.4 : Math.PI / 2.4;
      g.add(pivot);
    }
  }
  return g;
}

function buildStairMesh(pool: ArchMatPool, stair: ArchStair, scene: HouseSceneV1): THREE.Group {
  const g = new THREE.Group();
  const fromLv = scene.levels.find((l) => l.index === stair.fromLevel) ?? scene.levels[0];
  const riseTotalMm = fromLv.heightM * MM;
  const steps = Math.max(10, Math.round(riseTotalMm / 185));
  const stepH = riseTotalMm / steps;
  const wMm = stair.widthM * MM;
  const lMm = stair.lengthM * MM;
  const treadMm = lMm / steps;
  const stepMat = pool.get('#D6CEC2', { roughness: 0.65 });
  const railMat = pool.get('#272A2E', { roughness: 0.35, metalness: 0.7 });

  for (let i = 0; i < steps; i++) {
    const h = stepH * (i + 1);
    const step = new THREE.Mesh(pool.trackGeo(new THREE.BoxGeometry(wMm, stepH + 30, treadMm)), stepMat);
    step.position.set(0, h - stepH / 2, -lMm / 2 + treadMm * (i + 0.5));
    g.add(step);
  }
  // Railing kiri & kanan
  for (const side of [-wMm / 2 + 25, wMm / 2 - 25]) {
    const diagLen = Math.hypot(lMm, riseTotalMm);
    const handrail = new THREE.Mesh(pool.trackGeo(new THREE.BoxGeometry(40, 40, diagLen)), railMat);
    handrail.position.set(side, riseTotalMm / 2 + 900, 0);
    handrail.rotation.x = Math.atan2(riseTotalMm, lMm);
    g.add(handrail);
  }

  g.position.set(stair.xM * MM, fromLv.elevationM * MM, stair.zM * MM);
  g.rotation.y = (stair.rotationDeg * Math.PI) / 180;
  tagArch(g, stair.id, 'stair', 'Tangga');
  return g;
}

function buildRoofMesh(pool: ArchMatPool, scene: HouseSceneV1, mode: 'solid' | 'xray' | 'hidden'): THREE.Group {
  const g = new THREE.Group();
  if (mode === 'hidden') return g;
  const topLv = scene.levels[scene.levels.length - 1];
  const bb = polygonBBox2D(topLv.footprint);
  const baseY = (topLv.elevationM + topLv.heightM) * MM;
  const overMm = scene.roof.overhangM * MM;
  const wMm = bb.w * MM + overMm * 2;
  const dMm = bb.d * MM + overMm * 2;
  const cx = (bb.minX + bb.w / 2) * MM;
  const cz = (bb.minZ + bb.d / 2) * MM;
  const opacity = mode === 'xray' ? 0.25 : 1;

  const roofMat = pool.get(scene.roof.color || '#4A4E4B', { roughness: 0.72, opacity, side: THREE.DoubleSide });
  const trimMat = pool.get('#F3F4F6', { roughness: 0.5, opacity });

  // Lisplang keliling
  const fasciaH = 220;
  const fasciaT = 50;
  const addBox = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(pool.trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    g.add(m);
  };

  if (scene.roof.type === 'datar') {
    addBox(wMm, 160, dMm, roofMat, cx, baseY + 80, cz);
    // Parapet
    addBox(wMm, 550, 140, trimMat, cx, baseY + 360, cz - dMm / 2 + 70);
    addBox(wMm, 550, 140, trimMat, cx, baseY + 360, cz + dMm / 2 - 70);
    addBox(140, 550, dMm, trimMat, cx - wMm / 2 + 70, baseY + 360, cz);
    addBox(140, 550, dMm, trimMat, cx + wMm / 2 - 70, baseY + 360, cz);
    tagArch(g, 'roof', 'roof', 'Atap Dak Beton');
    return g;
  }

  const pitchRad = Math.max(0.15, (scene.roof.pitchDeg * Math.PI) / 180);
  const span = Math.min(wMm, dMm);
  const ridgeH = Math.min(3600, Math.max(900, (span / 2) * Math.tan(pitchRad)));

  if (scene.roof.type === 'pelana') {
    const alongX = wMm >= dMm;
    const halfSpan = (alongX ? dMm : wMm) / 2;
    const len = alongX ? wMm : dMm;
    const shape = new THREE.Shape();
    shape.moveTo(-halfSpan, 0);
    shape.lineTo(0, ridgeH);
    shape.lineTo(halfSpan, 0);
    shape.closePath();
    const geo = pool.trackGeo(new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false }));
    const gable = new THREE.Mesh(geo, roofMat);
    if (alongX) {
      gable.rotation.y = -Math.PI / 2;
      gable.position.set(cx + len / 2, baseY, cz);
    } else {
      gable.position.set(cx, baseY, cz - len / 2);
    }
    g.add(gable);
  } else {
    // Limasan / perisai via CylinderGeometry 4 sisi diputar 45 derajat dan discale ke wMm x dMm
    const cone = new THREE.Mesh(
      pool.trackGeo(new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1)),
      roofMat,
    );
    cone.rotation.y = Math.PI / 4;
    cone.scale.set(wMm, ridgeH, dMm);
    cone.position.set(cx, baseY + ridgeH / 2, cz);
    g.add(cone);
  }

  // Lisplang
  addBox(wMm, fasciaH, fasciaT, trimMat, cx, baseY + 40, cz - dMm / 2);
  addBox(wMm, fasciaH, fasciaT, trimMat, cx, baseY + 40, cz + dMm / 2);
  addBox(fasciaT, fasciaH, dMm, trimMat, cx - wMm / 2, baseY + 40, cz);
  addBox(fasciaT, fasciaH, dMm, trimMat, cx + wMm / 2, baseY + 40, cz);

  tagArch(g, 'roof', 'roof', `Atap ${scene.roof.type}`);
  return g;
}

function buildFacadeAccents(pool: ArchMatPool, scene: HouseSceneV1): THREE.Group {
  const g = new THREE.Group();
  const lv0 = scene.levels[0];
  const bb = polygonBBox2D(lv0.footprint);
  const f = scene.facade;
  const cx = (bb.minX + bb.w / 2) * MM;
  const frontZ = bb.minZ * MM;
  const trimMat = pool.get('#2F3733', { roughness: 0.4, metalness: 0.4 });
  const glassMat = pool.get('#BAE6FD', { roughness: 0.1, metalness: 0.2, opacity: 0.35 });
  const woodMat = pool.get('#A9754F', { roughness: 0.65 });

  const addBox = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(pool.trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    g.add(m);
  };

  if (f.canopy) {
    const canW = Math.min(3600, bb.w * MM * 0.55);
    addBox(canW, 80, 1400, trimMat, bb.minX * MM + canW / 2 + 200, 2750, frontZ - 700);
  }

  if (f.columns > 0) {
    for (let i = 0; i < Math.min(4, f.columns); i++) {
      const x = bb.minX * MM + 450 + i * Math.min(2400, (bb.w * MM) / Math.max(1, f.columns));
      addBox(240, lv0.heightM * MM, 240, pool.get('#F3EFE6', { roughness: 0.7 }), x, (lv0.heightM * MM) / 2, frontZ - 260);
    }
  }

  if (f.balcony && scene.levels.length > 1) {
    const lv1 = scene.levels[1];
    const bY = lv1.elevationM * MM;
    const balW = Math.min(4200, bb.w * MM * 0.6);
    addBox(balW, 140, 1100, pool.get('#D1D5DB', { roughness: 0.7 }), cx, bY + 70, frontZ - 550);
    addBox(balW, 950, 35, glassMat, cx, bY + 620, frontZ - 1080);
    addBox(balW, 45, 55, trimMat, cx, bY + 1110, frontZ - 1080);
  }

  if (f.secondarySkin && scene.levels.length > 1) {
    const lv1 = scene.levels[1];
    const bY = lv1.elevationM * MM + (lv1.heightM * MM) / 2;
    for (let i = 0; i < 8; i++) {
      addBox(45, lv1.heightM * MM * 0.85, 110, woodMat, (bb.minX + 0.6) * MM + i * 180, bY, frontZ - 130);
    }
  }

  if (f.fence) {
    const sw = scene.site.landWidthM * MM;
    const fZ = (bb.minZ - Math.max(1.8, scene.site.setbackFrontM * 0.85)) * MM;
    addBox(sw * 0.62, 1350, 140, pool.get('#52525B', { roughness: 0.8 }), bb.minX * MM + sw * 0.31, 675, fZ);
    addBox(sw * 0.35, 1300, 60, trimMat, bb.minX * MM + sw * 0.8, 650, fZ);
  }

  return g;
}

function buildArchFurnitureMesh(pool: ArchMatPool, item: ArchFurniture, elevMm: number): THREE.Group {
  const g = new THREE.Group();
  const w = item.wM * MM;
  const h = item.hM * MM;
  const d = item.dM * MM;
  const mainMat = pool.get(item.color || '#C9A97A', { roughness: 0.6 });
  const darkMat = pool.get('#2F353B', { roughness: 0.45, metalness: 0.25 });
  const cushionMat = pool.get('#F5F2EB', { roughness: 0.85 });

  const add = (bw: number, bh: number, bd: number, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(pool.trackGeo(new THREE.BoxGeometry(bw, bh, bd)), mat);
    m.position.set(x, y, z);
    g.add(m);
  };

  if (item.kind === 'kasur_queen' || item.kind === 'kasur_single') {
    add(w, h * 0.45, d, pool.get('#8D6E4E', { roughness: 0.6 }), 0, h * 0.22, 0);
    add(w * 0.94, h * 0.4, d * 0.94, cushionMat, 0, h * 0.62, 0);
    add(w * 0.85, 220, 320, cushionMat, 0, h * 0.9, -d * 0.32);
    add(w, h * 1.4, 80, pool.get('#6E4E34', { roughness: 0.55 }), 0, h * 0.7, -d / 2 + 40);
  } else if (item.kind === 'sofa_3') {
    add(w, h * 0.48, d * 0.86, mainMat, 0, h * 0.24, d * 0.05);
    add(w, h * 0.95, d * 0.2, mainMat, 0, h * 0.48, -d * 0.4);
    add(160, h * 0.65, d * 0.9, mainMat, -w / 2 + 80, h * 0.32, 0);
    add(160, h * 0.65, d * 0.9, mainMat, w / 2 - 80, h * 0.32, 0);
  } else if (item.kind === 'kloset') {
    add(w * 0.9, h * 0.5, d * 0.65, cushionMat, 0, h * 0.25, d * 0.12);
    add(w * 0.95, h * 0.95, d * 0.32, cushionMat, 0, h * 0.48, -d * 0.32);
  } else if (item.kind === 'mobil_mpv') {
    add(w, h * 0.45, d, mainMat, 0, h * 0.32, 0);
    add(w * 0.86, h * 0.42, d * 0.54, mainMat, 0, h * 0.75, -d * 0.05);
    add(w * 0.82, h * 0.32, d * 0.5, pool.get('#1E293B', { roughness: 0.15, metalness: 0.5 }), 0, h * 0.75, -d * 0.05);
  } else if (item.kind === 'pohon_tropis') {
    const trunk = new THREE.Mesh(pool.trackGeo(new THREE.CylinderGeometry(85, 130, h * 0.45, 12)), pool.get('#6D4C3D', { roughness: 0.9 }));
    trunk.position.y = h * 0.22;
    const crown = new THREE.Mesh(pool.trackGeo(new THREE.DodecahedronGeometry(w * 0.52, 1)), pool.get('#3F7D4C', { roughness: 0.85 }));
    crown.position.y = h * 0.68;
    g.add(trunk, crown);
  } else if (item.kind === 'meja_makan_4' || item.kind === 'meja_makan_6' || item.kind === 'meja_tamu' || item.kind === 'meja_kerja') {
    add(w, 45, d, mainMat, 0, h - 22, 0);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        add(50, h - 45, 50, darkMat, sx * (w / 2 - 45), (h - 45) / 2, sz * (d / 2 - 45));
      }
    }
  } else {
    add(w, h, d, mainMat, 0, h / 2, 0);
  }

  g.position.set(item.xM * MM, elevMm + item.yM * MM, item.zM * MM);
  g.rotation.y = (item.rotationDeg * Math.PI) / 180;
  tagArch(g, item.id, 'furniture', item.label);
  return g;
}

export function buildHouseArchitectureGroup(scene: HouseSceneV1, opts: ArchBuildOpts = {}): BuiltArchScene {
  const pool = new ArchMatPool(opts.clippingPlanes ?? []);
  const group = new THREE.Group();
  const openIds = new Set(opts.openIds ?? []);
  const selectedIds = new Set(opts.selectedIds ?? []);

  const fp0 = polygonBBox2D(scene.levels[0].footprint);
  const centerX = (fp0.minX + fp0.w / 2) * MM;
  const centerZ = (fp0.minZ + fp0.d / 2) * MM;

  // 1. Tapak / Lahan
  const landW = scene.site.landWidthM * MM;
  const landD = scene.site.landDepthM * MM;
  const grass = new THREE.Mesh(
    pool.trackGeo(new THREE.BoxGeometry(landW, 40, landD)),
    pool.get('#CFE3C8', { roughness: 0.95 }),
  );
  grass.position.set(centerX, -22, centerZ + 800);
  grass.receiveShadow = true;
  group.add(grass);

  const road = new THREE.Mesh(
    pool.trackGeo(new THREE.BoxGeometry(landW + 4000, 30, 3200)),
    pool.get('#4B5563', { roughness: 0.9 }),
  );
  road.position.set(centerX, -26, fp0.minZ * MM - scene.site.setbackFrontM * MM - 1600);
  road.receiveShadow = true;
  group.add(road);

  // 2. Per Lantai (Lantai, Ruangan, Dinding, Tangga, Kolom, Furnitur)
  for (const lv of scene.levels) {
    if (opts.soloActiveLevel && opts.activeLevel !== undefined && lv.index !== opts.activeLevel) continue;
    const elevMm = lv.elevationM * MM;

    // Lubang tangga bila level di atas 0
    const holes: Pt2D[][] = [];
    if (lv.index > 0) {
      for (const st of scene.stairs) {
        if (st.toLevel === lv.index) {
          holes.push([
            { x: st.xM - st.widthM / 2, z: st.zM - st.lengthM / 2 },
            { x: st.xM + st.widthM / 2, z: st.zM - st.lengthM / 2 },
            { x: st.xM + st.widthM / 2, z: st.zM + st.lengthM / 2 },
            { x: st.xM - st.widthM / 2, z: st.zM + st.lengthM / 2 },
          ]);
        }
      }
    }

    const slab = buildExtrudedPolygon(
      pool,
      lv.footprint,
      lv.slabThicknessM * MM,
      pool.get('#CBD5E1', { roughness: 0.85 }),
      elevMm - lv.slabThicknessM * MM,
      holes,
    );
    group.add(slab);

    // Lantai keramik/parket per ruangan
    for (const r of scene.rooms.filter((rm) => rm.level === lv.index)) {
      const rMesh = buildExtrudedPolygon(pool, r.polygon, 16, pool.floorMat(r.floorMaterial), elevMm + 1);
      if (selectedIds.has(r.id)) {
        const hl = buildExtrudedPolygon(
          pool,
          r.polygon,
          24,
          pool.get('#157F5F', { opacity: 0.24, roughness: 0.4 }),
          elevMm + 4,
        );
        group.add(hl);
      }
      tagArch(rMesh, r.id, 'room', r.name);
      group.add(rMesh);
    }

    // Dinding & bukaan
    for (const w of scene.archWalls.filter((wl) => wl.level === lv.index)) {
      group.add(buildWallSegment(pool, w, scene.openings, elevMm, openIds));
    }

    // Kolom
    for (const col of scene.columns.filter((c) => c.level === lv.index)) {
      const cm = new THREE.Mesh(
        pool.trackGeo(new THREE.BoxGeometry(col.widthM * MM, col.heightM * MM, col.depthM * MM)),
        pool.get(col.style === 'dekoratif' ? '#D6C7B2' : '#94A3B8', { roughness: 0.7 }),
      );
      cm.position.set(col.xM * MM, elevMm + (col.heightM * MM) / 2, col.zM * MM);
      tagArch(cm, col.id, 'column', 'Kolom');
      group.add(cm);
    }

    // Furnitur
    if (opts.showFurniture !== false) {
      for (const f of scene.furniture.filter((fn) => fn.level === lv.index)) {
        group.add(buildArchFurnitureMesh(pool, f, elevMm));
      }
    }
  }

  for (const st of scene.stairs) {
    if (opts.soloActiveLevel && opts.activeLevel !== undefined && st.fromLevel !== opts.activeLevel && st.toLevel !== opts.activeLevel) continue;
    group.add(buildStairMesh(pool, st, scene));
  }

  if (!opts.soloActiveLevel) {
    group.add(buildRoofMesh(pool, scene, opts.roofMode ?? 'solid'));
  }
  group.add(buildFacadeAccents(pool, scene));

  return {
    group,
    centerMm: { x: centerX, z: centerZ },
    radiusMm: Math.max(landW, landD) * 0.65,
    dispose: () => {
      pool.dispose();
    },
  };
}
