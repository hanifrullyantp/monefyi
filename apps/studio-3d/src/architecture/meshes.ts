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
import { resolveFacadeLayout } from './facadeLayout';
import { getLightingPreset, type LightingPresetConfig, type LightingPresetId } from '../three/lightingPresets';

const MM = 1000;
const STATIC_ARCH_TEXTURES = new Map<string, THREE.CanvasTexture>();

export interface ArchBuildOpts {
  activeLevel?: number;
  roofMode?: 'solid' | 'xray' | 'hidden';
  showFurniture?: boolean;
  openIds?: string[];
  selectedIds?: string[];
  clippingPlanes?: THREE.Plane[];
  soloActiveLevel?: boolean;
  lightingPreset?: LightingPresetId;
}

export interface BuiltArchScene {
  group: THREE.Group;
  centerMm: { x: number; z: number };
  radiusMm: number;
  updateClippingPlanes: (planes: THREE.Plane[]) => void;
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
  tex.userData.sharedStatic = true;
  cache.set(key, tex);
  return tex;
}

function softContactShadowTex(): THREE.CanvasTexture | null {
  return makeProceduralTex(
    STATIC_ARCH_TEXTURES,
    'arch-contact-shadow',
    256,
    256,
    (ctx) => {
      const gr = ctx.createRadialGradient(128, 128, 36, 128, 128, 126);
      gr.addColorStop(0, 'rgba(15, 23, 42, 0.34)');
      gr.addColorStop(0.62, 'rgba(15, 23, 42, 0.16)');
      gr.addColorStop(1, 'rgba(15, 23, 42, 0)');
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, 256, 256);
    },
    1,
    1,
  );
}

function applyBoxAO(geo: THREE.BoxGeometry, bottomFactor = 0.84): THREE.BoxGeometry {
  const pos = geo.getAttribute('position');
  if (!pos) return geo;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const shade = pos.getY(i) < 0 ? bottomFactor : 1.0;
    colors[i * 3] = shade;
    colors[i * 3 + 1] = shade;
    colors[i * 3 + 2] = shade;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

class ArchMatPool {
  private mats = new Map<string, THREE.MeshStandardMaterial>();
  private basicMats: THREE.Material[] = [];
  private edgeMats: THREE.LineBasicMaterial[] = [];
  private geos: THREE.BufferGeometry[] = [];
  readonly preset: LightingPresetConfig;

  constructor(private clippingPlanes: THREE.Plane[] = [], presetId: LightingPresetId = 'siang') {
    this.preset = getLightingPreset(presetId);
  }

  trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geos.push(g);
    return g;
  }

  trackBasicMat<T extends THREE.Material>(m: T): T {
    this.basicMats.push(m);
    return m;
  }

  addCreaseEdges(mesh: THREE.Mesh, thresholdDeg = 32): void {
    const geo = mesh.geometry;
    if (!geo) return;
    const edgeGeo = this.trackGeo(new THREE.EdgesGeometry(geo, thresholdDeg));
    const edgeMat = new THREE.LineBasicMaterial({
      color: 0x1e293b,
      transparent: true,
      opacity: this.preset.edgeOpacity,
      depthWrite: false,
      ...(this.clippingPlanes.length ? { clippingPlanes: this.clippingPlanes } : {}),
    });
    this.edgeMats.push(edgeMat);
    const lines = new THREE.LineSegments(edgeGeo, edgeMat);
    lines.userData.isCreaseEdge = true;
    lines.raycast = () => {};
    lines.castShadow = false;
    lines.receiveShadow = false;
    mesh.add(lines);
  }

  updateClippingPlanes(planes: THREE.Plane[]): void {
    this.clippingPlanes = planes;
    const apply = (m: THREE.Material) => {
      m.clippingPlanes = planes.length ? planes : null;
      m.clipShadows = true;
      m.needsUpdate = true;
    };
    for (const m of this.mats.values()) apply(m);
    for (const m of this.basicMats) apply(m);
    for (const m of this.edgeMats) {
      m.clippingPlanes = planes.length ? planes : null;
      m.needsUpdate = true;
    }
  }

  get(
    color: string,
    opts: {
      roughness?: number;
      metalness?: number;
      opacity?: number;
      map?: THREE.CanvasTexture | null;
      side?: THREE.Side;
      vertexColors?: boolean;
      emissive?: string;
      emissiveIntensity?: number;
      preserveColorInMaket?: boolean;
    } = {},
  ): THREE.MeshStandardMaterial {
    const resolvedColor =
      this.preset.maketMode && !opts.preserveColorInMaket ? '#EBE8E0' : color;
    const r = opts.roughness ?? 0.65;
    const m = this.preset.maketMode ? 0.02 : opts.metalness ?? 0.05;
    const o = opts.opacity ?? 1;
    const s = opts.side ?? THREE.FrontSide;
    const vc = Boolean(opts.vertexColors);
    const em = opts.emissive ?? '';
    const emI = opts.emissiveIntensity ?? 0;
    const mapToUse = this.preset.maketMode ? null : opts.map ?? null;
    const key = `${resolvedColor}|${r}|${m}|${o}|${s}|${vc}|${em}|${emI}|${mapToUse?.uuid ?? ''}|${this.clippingPlanes.length}`;
    let mat = this.mats.get(key);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(resolvedColor),
        roughness: r,
        metalness: m,
        transparent: o < 1,
        opacity: o,
        map: mapToUse,
        side: s,
        vertexColors: vc,
        ...(em ? { emissive: new THREE.Color(em), emissiveIntensity: emI } : {}),
        ...(this.clippingPlanes.length ? { clippingPlanes: this.clippingPlanes, clipShadows: true } : {}),
      });
      this.mats.set(key, mat);
    }
    return mat;
  }

  floorMat(kind: ArchFloorMaterial): THREE.MeshStandardMaterial {
    if (this.preset.maketMode) {
      return this.get('#DFDCD4', { roughness: 0.85, metalness: 0.02, preserveColorInMaket: true });
    }
    if (kind === 'parket_kayu') {
      const map = makeProceduralTex(STATIC_ARCH_TEXTURES, 'arch-parket', 256, 256, (ctx) => {
        ctx.fillStyle = '#B4885E';
        ctx.fillRect(0, 0, 256, 256);
        ctx.strokeStyle = 'rgba(70,40,15,0.22)';
        ctx.lineWidth = 2;
        for (let y = 0; y < 256; y += 32) {
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
        }
      }, 6, 6);
      return this.get('#EDE8DF', { roughness: 0.48, metalness: 0.04, map });
    }
    if (kind === 'granit') {
      const map = makeProceduralTex(STATIC_ARCH_TEXTURES, 'arch-granit', 256, 256, (ctx) => {
        ctx.fillStyle = '#E0DCD4';
        ctx.fillRect(0, 0, 256, 256);
        ctx.strokeStyle = 'rgba(110,110,105,0.26)';
        ctx.lineWidth = 2;
        ctx.strokeRect(0, 0, 128, 128);
        ctx.strokeRect(128, 0, 128, 128);
        ctx.strokeRect(0, 128, 128, 128);
        ctx.strokeRect(128, 128, 128, 128);
      }, 5, 5);
      return this.get('#ECEAE4', { roughness: 0.34, metalness: 0.05, map });
    }
    if (kind === 'beton_ekspos') {
      return this.get('#9CA3AF', { roughness: 0.85, metalness: 0.02 });
    }
    if (kind === 'batu_alam') {
      return this.get('#78716C', { roughness: 0.9, metalness: 0.04 });
    }
    const map = makeProceduralTex(STATIC_ARCH_TEXTURES, 'arch-keramik', 256, 256, (ctx) => {
      ctx.fillStyle = '#E6E2DA';
      ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = 'rgba(120,120,115,0.28)';
      ctx.lineWidth = 2;
      for (let i = 0; i <= 256; i += 64) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
      }
    }, 6, 6);
    return this.get('#ECEAE4', { roughness: 0.4, metalness: 0.04, map });
  }

  wallMat(kind: ArchWallMaterial, color: string, vertexColors = false): THREE.MeshStandardMaterial {
    if (this.preset.maketMode) {
      return this.get('#ECE9E1', { roughness: 0.84, vertexColors, preserveColorInMaket: true });
    }
    if (kind === 'bata_ekspos') {
      const map = makeProceduralTex(STATIC_ARCH_TEXTURES, 'arch-bata', 256, 256, (ctx) => {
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
      return this.get('#EDE8E2', { roughness: 0.88, map, vertexColors });
    }
    if (kind === 'batu_alam') return this.get('#73706B', { roughness: 0.92, vertexColors });
    if (kind === 'beton_ekspos') return this.get('#8D9297', { roughness: 0.85, vertexColors });
    if (kind === 'kayu_wpc') return this.get('#9A6B46', { roughness: 0.62, vertexColors });
    return this.get(color || '#EDEAE2', { roughness: 0.82, vertexColors });
  }

  dispose() {
    for (const m of this.mats.values()) m.dispose();
    for (const m of this.basicMats) m.dispose();
    for (const m of this.edgeMats) m.dispose();
    for (const g of this.geos) g.dispose();
    this.mats.clear();
    this.basicMats = [];
    this.edgeMats = [];
    this.geos = [];
  }
}

function tagArch(obj: THREE.Object3D, archId: string, archKind: string, archLabel: string, castShadow = true) {
  obj.userData.archId = archId;
  obj.userData.archKind = archKind;
  obj.userData.archLabel = archLabel;
  obj.traverse((child) => {
    child.userData.archId = archId;
    child.userData.archKind = archKind;
    child.userData.archLabel = archLabel;
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = castShadow;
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

  const wallMat = pool.wallMat(wall.material, wall.color, true);
  const sortedOps = [...openings]
    .filter((o) => o.wallId === wall.id)
    .sort((a, b) => a.t - b.t);

  const boxPiece = (xStartMm: number, xEndMm: number, yBotMm: number, yTopMm: number, mat: THREE.Material, zThick = thickMm) => {
    const w = xEndMm - xStartMm;
    const h = yTopMm - yBotMm;
    if (w < 10 || h < 10) return;
    const geo = pool.trackGeo(applyBoxAO(new THREE.BoxGeometry(w, h, zThick), yBotMm <= 20 ? 0.84 : 0.95));
    const m = new THREE.Mesh(geo, mat);
    m.position.set(xStartMm + w / 2, yBotMm + h / 2, 0);
    pool.addCreaseEdges(m, 34);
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
  const frameMat = pool.get(op.frameColor || '#3A2E26', { roughness: 0.45, metalness: 0.15, preserveColorInMaket: true });
  const glassMat = pool.preset.nightGlow
    ? pool.get('#FFCC80', { roughness: 0.12, metalness: 0.08, opacity: 0.88, emissive: '#FFB35C', emissiveIntensity: 0.95, preserveColorInMaket: true })
    : pool.get('#98C4E0', { roughness: 0.12, metalness: 0.22, opacity: 0.42, preserveColorInMaket: true });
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

  const roofMat = pool.get(
    pool.preset.maketMode ? '#D4D0C7' : scene.roof.color || '#4A4E4B',
    { roughness: 0.76, opacity, side: THREE.DoubleSide, preserveColorInMaket: true },
  );
  const trimMat = pool.get(pool.preset.maketMode ? '#ECE9E1' : '#E8E4DA', { roughness: 0.58, opacity, preserveColorInMaket: true });
  const wallMat = pool.wallMat('plester_cat', scene.materials?.exteriorWallColor || '#EDEAE2', false);

  const fasciaH = 200;
  const fasciaT = 50;
  const addBox = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, rx = 0, rz = 0, withEdges = true) => {
    const m = new THREE.Mesh(pool.trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    if (rx) m.rotation.x = rx;
    if (rz) m.rotation.z = rz;
    if (withEdges && mode !== 'xray') pool.addCreaseEdges(m, 34);
    g.add(m);
    return m;
  };

  if (scene.roof.type === 'datar') {
    addBox(wMm, 160, dMm, roofMat, cx, baseY + 80, cz);
    const parH = 460;
    const parT = 150;
    const copingMat = pool.get('#64748B', { roughness: 0.65, opacity });
    addBox(wMm, parH, parT, wallMat, cx, baseY + parH / 2 + 80, cz - dMm / 2 + parT / 2);
    addBox(wMm, parH, parT, wallMat, cx, baseY + parH / 2 + 80, cz + dMm / 2 - parT / 2);
    addBox(parT, parH, dMm, wallMat, cx - wMm / 2 + parT / 2, baseY + parH / 2 + 80, cz);
    addBox(parT, parH, dMm, wallMat, cx + wMm / 2 - parT / 2, baseY + parH / 2 + 80, cz);
    // Coping cap di atas parapet
    addBox(wMm + 40, 45, parT + 40, copingMat, cx, baseY + parH + 100, cz - dMm / 2 + parT / 2);
    addBox(wMm + 40, 45, parT + 40, copingMat, cx, baseY + parH + 100, cz + dMm / 2 - parT / 2);
    addBox(parT + 40, 45, dMm + 40, copingMat, cx - wMm / 2 + parT / 2, baseY + parH + 100, cz);
    addBox(parT + 40, 45, dMm + 40, copingMat, cx + wMm / 2 - parT / 2, baseY + parH + 100, cz);
    tagArch(g, 'roof', 'roof', 'Atap Dak Beton');
    return g;
  }

  const pitchRad = Math.max(0.18, (Math.max(12, scene.roof.pitchDeg) * Math.PI) / 180);
  const alongX = wMm >= dMm;
  const span = Math.min(wMm, dMm);
  const ridgeH = Math.min(3600, Math.max(850, (span / 2) * Math.tan(pitchRad)));

  if (scene.roof.type === 'pelana') {
    const halfSpan = (alongX ? dMm : wMm) / 2;
    const len = alongX ? wMm : dMm;
    const theta = Math.atan2(ridgeH, halfSpan);
    const slopeLen = Math.hypot(halfSpan, ridgeH) + 60;
    const slabT = 95;
    const midY = baseY + ridgeH / 2 + (slabT / 2) * Math.cos(theta);
    const buildingSpanMm = (alongX ? bb.d : bb.w) * MM;
    const gableWallH = Math.max(300, (buildingSpanMm / 2) * (ridgeH / halfSpan));

    if (alongX) {
      // Dua bidang atap miring simetris sepanjang sumbu X
      addBox(len, slabT, slopeLen, roofMat, cx, midY, cz - halfSpan / 2, -theta, 0);
      addBox(len, slabT, slopeLen, roofMat, cx, midY, cz + halfSpan / 2, theta, 0);
      addBox(len, 80, 180, pool.get(scene.roof.color || '#4A4E4B', { roughness: 0.65, opacity }), cx, baseY + ridgeH + 35, cz);
      // Lisplang horizontal tepi depan/belakang flush dengan overstek
      addBox(len, fasciaH, fasciaT, trimMat, cx, baseY - fasciaH * 0.35, cz - dMm / 2 + fasciaT / 2);
      addBox(len, fasciaH, fasciaT, trimMat, cx, baseY - fasciaH * 0.35, cz + dMm / 2 - fasciaT / 2);
      // Lisplang miring (rake fascia) pada kedua sisi sopi-sopi
      for (const sx of [cx - wMm / 2 + fasciaT / 2, cx + wMm / 2 - fasciaT / 2]) {
        addBox(fasciaT, fasciaH * 0.85, slopeLen, trimMat, sx, midY - 40, cz - halfSpan / 2, -theta, 0);
        addBox(fasciaT, fasciaH * 0.85, slopeLen, trimMat, sx, midY - 40, cz + halfSpan / 2, theta, 0);
      }
      // Sopi-sopi dinding bata segitiga tepat di garis dinding luar lantai teratas
      const gableShape = new THREE.Shape();
      gableShape.moveTo(-buildingSpanMm / 2, 0);
      gableShape.lineTo(buildingSpanMm / 2, 0);
      gableShape.lineTo(0, gableWallH);
      gableShape.closePath();
      const gableGeo = pool.trackGeo(new THREE.ExtrudeGeometry(gableShape, { depth: 150, bevelEnabled: false }));
      for (const wallX of [bb.minX * MM, bb.maxX * MM - 150]) {
        const gm = new THREE.Mesh(gableGeo, wallMat);
        gm.rotation.y = -Math.PI / 2;
        gm.position.set(wallX + 150, baseY, cz);
        g.add(gm);
      }
    } else {
      addBox(slopeLen, slabT, len, roofMat, cx - halfSpan / 2, midY, cz, 0, theta);
      addBox(slopeLen, slabT, len, roofMat, cx + halfSpan / 2, midY, cz, 0, -theta);
      addBox(180, 80, len, pool.get(scene.roof.color || '#4A4E4B', { roughness: 0.65, opacity }), cx, baseY + ridgeH + 35, cz);
      addBox(fasciaT, fasciaH, len, trimMat, cx - wMm / 2 + fasciaT / 2, baseY - fasciaH * 0.35, cz);
      addBox(fasciaT, fasciaH, len, trimMat, cx + wMm / 2 - fasciaT / 2, baseY - fasciaH * 0.35, cz);
      for (const sz of [cz - dMm / 2 + fasciaT / 2, cz + dMm / 2 - fasciaT / 2]) {
        addBox(slopeLen, fasciaH * 0.85, fasciaT, trimMat, cx - halfSpan / 2, midY - 40, sz, 0, theta);
        addBox(slopeLen, fasciaH * 0.85, fasciaT, trimMat, cx + halfSpan / 2, midY - 40, sz, 0, -theta);
      }
      const gableShape = new THREE.Shape();
      gableShape.moveTo(-buildingSpanMm / 2, 0);
      gableShape.lineTo(buildingSpanMm / 2, 0);
      gableShape.lineTo(0, gableWallH);
      gableShape.closePath();
      const gableGeo = pool.trackGeo(new THREE.ExtrudeGeometry(gableShape, { depth: 150, bevelEnabled: false }));
      for (const wallZ of [bb.minZ * MM, bb.maxZ * MM - 150]) {
        const gm = new THREE.Mesh(gableGeo, wallMat);
        gm.position.set(cx, baseY, wallZ);
        g.add(gm);
      }
    }

    tagArch(g, 'roof', 'roof', 'Atap Pelana');
    return g;
  }

  // Limasan atau Perisai dengan geometri eksak berbasis koordinat overstek (bebas ConeGeometry terdistorsi)
  const x0 = cx - wMm / 2;
  const x1 = cx + wMm / 2;
  const z0 = cz - dMm / 2;
  const z1 = cz + dMm / 2;
  const y0 = baseY;
  const y1 = baseY + ridgeH;

  const isPerisai = scene.roof.type === 'perisai';
  const rawRidgeHalf = alongX ? Math.max(0, (wMm - dMm) / 2) : Math.max(0, (dMm - wMm) / 2);
  const ridgeHalf = isPerisai
    ? Math.min(260, rawRidgeHalf * 0.2)
    : Math.max(Math.min(350, (alongX ? wMm : dMm) * 0.15), rawRidgeHalf);

  const verts: number[] = [];
  const pushTri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    verts.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };
  const pushQuad = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number],
  ) => {
    pushTri(a, b, c);
    pushTri(a, c, d);
  };

  if (alongX) {
    const r0: [number, number, number] = [cx - ridgeHalf, y1, cz];
    const r1: [number, number, number] = [cx + ridgeHalf, y1, cz];
    pushQuad([x0, y0, z0], r0, r1, [x1, y0, z0]); // sisi depan (-Z)
    pushQuad([x1, y0, z1], r1, r0, [x0, y0, z1]); // sisi belakang (+Z)
    pushTri([x0, y0, z1], r0, [x0, y0, z0]); // sisi kiri (-X)
    pushTri([x1, y0, z0], r1, [x1, y0, z1]); // sisi kanan (+X)
    // Nok bubungan
    addBox(Math.max(200, ridgeHalf * 2 + 120), 75, 160, roofMat, cx, y1 + 20, cz);
  } else {
    const r0: [number, number, number] = [cx, y1, cz - ridgeHalf];
    const r1: [number, number, number] = [cx, y1, cz + ridgeHalf];
    pushQuad([x0, y0, z1], r1, r0, [x0, y0, z0]); // sisi kiri (-X)
    pushQuad([x1, y0, z0], r0, r1, [x1, y0, z1]); // sisi kanan (+X)
    pushTri([x0, y0, z0], r0, [x1, y0, z0]); // sisi depan (-Z)
    pushTri([x1, y0, z1], r1, [x0, y0, z1]); // sisi belakang (+Z)
    addBox(160, 75, Math.max(200, ridgeHalf * 2 + 120), roofMat, cx, y1 + 20, cz);
  }

  const hipGeo = new THREE.BufferGeometry();
  hipGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  hipGeo.computeVertexNormals();
  const hipMesh = new THREE.Mesh(pool.trackGeo(hipGeo), roofMat);
  if (mode !== 'xray') pool.addCreaseEdges(hipMesh, 22);
  g.add(hipMesh);

  // Plafon / soffit bawah atap agar tidak berlubang dari bawah
  addBox(wMm - fasciaT * 2, 30, dMm - fasciaT * 2, trimMat, cx, baseY - 15, cz);

  // Lisplang menempel rapat tepat di tepi luar overstek
  const fasciaY = baseY - fasciaH * 0.35;
  addBox(wMm, fasciaH, fasciaT, trimMat, cx, fasciaY, z0 + fasciaT / 2);
  addBox(wMm, fasciaH, fasciaT, trimMat, cx, fasciaY, z1 - fasciaT / 2);
  addBox(fasciaT, fasciaH, dMm, trimMat, x0 + fasciaT / 2, fasciaY, cz);
  addBox(fasciaT, fasciaH, dMm, trimMat, x1 - fasciaT / 2, fasciaY, cz);

  tagArch(g, 'roof', 'roof', `Atap ${scene.roof.type}`);
  return g;
}

function buildFacadeAccents(pool: ArchMatPool, scene: HouseSceneV1): THREE.Group {
  const g = new THREE.Group();
  const lv0 = scene.levels[0];
  const f = scene.facade;
  const layout = resolveFacadeLayout(scene);
  const trimMat = pool.get('#2F3733', { roughness: 0.42, metalness: 0.35 });
  const slabMat = pool.get('#D6D3CB', { roughness: 0.78 });
  const glassMat = pool.get('#93C5FD', { roughness: 0.12, metalness: 0.25, opacity: 0.38 });
  const woodMat = pool.get('#A9754F', { roughness: 0.65 });

  const addBox = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, edges = true) => {
    const m = new THREE.Mesh(pool.trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    if (edges) pool.addCreaseEdges(m, 34);
    g.add(m);
    return m;
  };

  if (layout.canopy.enabled) {
    const b = layout.canopy.box;
    const cw = (b.maxX - b.minX) * MM;
    const ch = Math.max(85, (b.maxY - b.minY) * MM);
    const cd = (b.maxZ - b.minZ) * MM;
    const x = ((b.minX + b.maxX) / 2) * MM;
    const y = ((b.minY + b.maxY) / 2) * MM;
    const z = ((b.minZ + b.maxZ) / 2) * MM;
    addBox(cw, ch, cd, trimMat, x, y, z);
    // Braket baja ramping di bawah kanopi menempel ke dinding
    for (const bx of [b.minX * MM + 160, b.maxX * MM - 160]) {
      addBox(55, 160, Math.min(cd * 0.55, 500), trimMat, bx, y - ch / 2 - 80, b.maxZ * MM - 260);
    }
  }

  if (f.columns > 0) {
    const fp0 = layout.fp0;
    const frontOpenings = layout.openings.filter((o) => o.wall.level === 0 && o.isFront);
    const step = (fp0.w * MM) / Math.max(1, f.columns);
    for (let i = 0; i < Math.min(4, f.columns); i++) {
      const xM = fp0.minX + 0.35 + i * (step / MM);
      const hitsOpening = frontOpenings.some((o) => xM >= o.box.minX - 0.15 && xM <= o.box.maxX + 0.15);
      if (hitsOpening) continue;
      addBox(220, lv0.heightM * MM, 220, pool.get('#EBE7DE', { roughness: 0.72 }), xM * MM, (lv0.heightM * MM) / 2, fp0.minZ * MM - 220);
    }
  }

  if (layout.balcony.enabled) {
    const b = layout.balcony.box;
    const bw = (b.maxX - b.minX) * MM;
    const bd = (b.maxZ - b.minZ) * MM;
    const slabTopY = (b.maxY - layout.balcony.railingHeightM) * MM;
    const slabH = Math.max(140, slabTopY - b.minY * MM);
    const cx = ((b.minX + b.maxX) / 2) * MM;
    const cz = ((b.minZ + b.maxZ) / 2) * MM;
    addBox(bw, slabH, bd, slabMat, cx, slabTopY - slabH / 2, cz);

    const railH = layout.balcony.railingHeightM * MM;
    const railMidY = slabTopY + railH / 2;
    const frontZ = b.minZ * MM + 25;
    // Railing depan + kiri + kanan (sisi dinding maxZ terbuka untuk pintu balkon)
    addBox(bw, railH - 60, 28, glassMat, cx, railMidY, frontZ);
    addBox(bw + 40, 45, 55, trimMat, cx, slabTopY + railH - 22, frontZ);
    addBox(28, railH - 60, bd, glassMat, b.minX * MM + 20, railMidY, cz);
    addBox(55, 45, bd, trimMat, b.minX * MM + 20, slabTopY + railH - 22, cz);
    addBox(28, railH - 60, bd, glassMat, b.maxX * MM - 20, railMidY, cz);
    addBox(55, 45, bd, trimMat, b.maxX * MM - 20, slabTopY + railH - 22, cz);
  }

  if (layout.secondarySkin.enabled) {
    const b = layout.secondarySkin.box;
    const count = Math.max(3, layout.secondarySkin.slatCount);
    const spanW = (b.maxX - b.minX) * MM;
    const h = (b.maxY - b.minY) * MM;
    const d = Math.max(85, (b.maxZ - b.minZ) * MM);
    const midY = ((b.minY + b.maxY) / 2) * MM;
    const midZ = ((b.minZ + b.maxZ) / 2) * MM;
    const step = spanW / Math.max(1, count - 1);
    for (let i = 0; i < count; i++) {
      addBox(45, h, d, woodMat, b.minX * MM + i * step, midY, midZ);
    }
  }

  if (layout.fence.enabled) {
    const wallBaseMat = pool.get('#64748B', { roughness: 0.85 });
    const renderFenceSeg = (seg: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number }) => {
      const segW = (seg.maxX - seg.minX) * MM;
      const sx = ((seg.minX + seg.maxX) / 2) * MM;
      const sz = ((seg.minZ + seg.maxZ) / 2) * MM;
      addBox(segW, 650, 150, wallBaseMat, sx, 325, sz);
      addBox(segW, 750, 50, trimMat, sx, 1025, sz);
    };
    if (layout.fence.leftBox) renderFenceSeg(layout.fence.leftBox);
    if (layout.fence.rightBox) renderFenceSeg(layout.fence.rightBox);
    // Pilar gerbang di sisi kiri & kanan bukaan gerbang
    const fz = layout.fence.frontZ * MM;
    addBox(220, 1480, 220, wallBaseMat, layout.fence.gateMinX * MM, 740, fz);
    addBox(220, 1480, 220, wallBaseMat, layout.fence.gateMaxX * MM, 740, fz);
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
  tagArch(g, item.id, 'furniture', item.label, false);
  return g;
}

export function buildHouseArchitectureGroup(scene: HouseSceneV1, opts: ArchBuildOpts = {}): BuiltArchScene {
  const pool = new ArchMatPool(opts.clippingPlanes ?? [], opts.lightingPreset ?? 'siang');
  const group = new THREE.Group();
  const openIds = new Set(opts.openIds ?? []);
  const selectedIds = new Set(opts.selectedIds ?? []);

  const fp0 = polygonBBox2D(scene.levels[0].footprint);
  const centerX = (fp0.minX + fp0.w / 2) * MM;
  const centerZ = (fp0.minZ + fp0.d / 2) * MM;

  // 1. Tapak / Lahan, Carport Driveway & Jalan Lingkungan Depan
  const landW = scene.site.landWidthM * MM;
  const landD = scene.site.landDepthM * MM;
  const setbackMm = scene.site.setbackFrontM * MM;
  const lotFrontZMm = fp0.minZ * MM - setbackMm;
  const lotCenterZMm = lotFrontZMm + landD / 2;

  const isMaket = pool.preset.maketMode;
  const grass = new THREE.Mesh(
    pool.trackGeo(new THREE.BoxGeometry(landW, 40, landD)),
    pool.get(isMaket ? '#B8C2CC' : '#B2CA9F', { roughness: 0.94, preserveColorInMaket: true }),
  );
  grass.position.set(centerX, -22, lotCenterZMm);
  grass.receiveShadow = true;
  grass.castShadow = false;
  pool.addCreaseEdges(grass, 36);
  group.add(grass);

  // List pembatas kapling tipis agar batas tanah dan rumput terbaca kontras terhadap lantai
  const lotCurb = new THREE.Mesh(
    pool.trackGeo(new THREE.BoxGeometry(landW + 160, 32, landD + 160)),
    pool.get(isMaket ? '#CFD5DC' : '#CFCBC2', { roughness: 0.85, preserveColorInMaket: true }),
  );
  lotCurb.position.set(centerX, -27, lotCenterZMm);
  lotCurb.receiveShadow = true;
  lotCurb.castShadow = false;
  group.add(lotCurb);

  // Soft Ground Contact Shadow di bawah tapak bangunan utama agar pertemuan dinding-lantai tegas
  const contactTex = softContactShadowTex();
  if (contactTex) {
    const contactMat = pool.trackBasicMat(
      new THREE.MeshBasicMaterial({
        map: contactTex,
        transparent: true,
        opacity: isMaket ? 0.34 : 0.28,
        depthWrite: false,
      }),
    );
    const contactPlane = new THREE.Mesh(
      pool.trackGeo(new THREE.PlaneGeometry(fp0.w * MM + 1200, fp0.d * MM + 1200)),
      contactMat,
    );
    contactPlane.rotation.x = -Math.PI / 2;
    contactPlane.position.set(centerX, 2, centerZ);
    contactPlane.castShadow = false;
    contactPlane.receiveShadow = false;
    contactPlane.raycast = () => {};
    group.add(contactPlane);
  }

  // Jalur driveway / akses masuk dari batas jalan menuju carport atau pintu depan
  const carportRoom = scene.rooms.find((r) => r.level === 0 && r.fungsi === 'carport');
  const driveBBox = carportRoom ? polygonBBox2D(carportRoom.polygon) : null;
  const driveX = driveBBox ? (driveBBox.minX + driveBBox.w / 2) * MM : centerX;
  const driveW = driveBBox ? Math.max(2600, driveBBox.w * MM) : 2400;
  const drivewayLen = Math.max(800, setbackMm + 150);
  const driveway = new THREE.Mesh(
    pool.trackGeo(new THREE.BoxGeometry(driveW, 38, drivewayLen)),
    pool.get(isMaket ? '#C5CCD4' : '#BFC8D4', { roughness: 0.88, preserveColorInMaket: true }),
  );
  driveway.position.set(driveX, -19, lotFrontZMm + drivewayLen / 2);
  driveway.receiveShadow = true;
  driveway.castShadow = false;
  group.add(driveway);

  // Trotoar & Badan Jalan Depan berorientasi sesuai roadDirection
  const roadGroup = new THREE.Group();
  const roadLen = landW + 6000;
  const roadMat = pool.get(isMaket ? '#8B95A1' : '#5E6976', { roughness: 0.88, preserveColorInMaket: true });
  const sidewalkMat = pool.get(isMaket ? '#CFD5DC' : '#D5DCE4', { roughness: 0.85, preserveColorInMaket: true });
  const stripeMat = pool.get(isMaket ? '#E2E7ED' : '#E2E8F0', { roughness: 0.7, preserveColorInMaket: true });

  const sidewalk = new THREE.Mesh(pool.trackGeo(new THREE.BoxGeometry(roadLen, 36, 900)), sidewalkMat);
  sidewalk.position.set(0, -21, -450);
  sidewalk.receiveShadow = true;
  sidewalk.castShadow = false;
  roadGroup.add(sidewalk);

  const asphalt = new THREE.Mesh(pool.trackGeo(new THREE.BoxGeometry(roadLen, 30, 3400)), roadMat);
  asphalt.position.set(0, -26, -2600);
  asphalt.receiveShadow = true;
  asphalt.castShadow = false;
  roadGroup.add(asphalt);

  const dashCount = Math.max(3, Math.floor(roadLen / 2600));
  const dashGeo = pool.trackGeo(new THREE.BoxGeometry(1100, 34, 140));
  for (let i = 0; i < dashCount; i++) {
    const dash = new THREE.Mesh(dashGeo, stripeMat);
    dash.position.set(-roadLen / 2 + 1300 + i * 2600, -24, -2600);
    dash.castShadow = false;
    roadGroup.add(dash);
  }

  const dir = scene.site.roadDirection ?? 0;
  if (dir === 180) {
    roadGroup.rotation.y = Math.PI;
    roadGroup.position.set(centerX, 0, lotFrontZMm + landD);
  } else if (dir === 90) {
    roadGroup.rotation.y = -Math.PI / 2;
    roadGroup.position.set(centerX + landW / 2, 0, lotCenterZMm);
  } else if (dir === 270) {
    roadGroup.rotation.y = Math.PI / 2;
    roadGroup.position.set(centerX - landW / 2, 0, lotCenterZMm);
  } else {
    roadGroup.position.set(centerX, 0, lotFrontZMm);
  }
  group.add(roadGroup);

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
      pool.get('#C5CCD4', { roughness: 0.85 }),
      elevMm - lv.slabThicknessM * MM,
      holes,
    );
    pool.addCreaseEdges(slab, 34);
    group.add(slab);

    // Lantai keramik/parket per ruangan
    for (const r of scene.rooms.filter((rm) => rm.level === lv.index)) {
      const rMesh = buildExtrudedPolygon(pool, r.polygon, 16, pool.floorMat(r.floorMaterial), elevMm + 1);
      if (selectedIds.has(r.id)) {
        const hl = buildExtrudedPolygon(
          pool,
          r.polygon,
          24,
          pool.get('#157F5F', { opacity: 0.24, roughness: 0.4, preserveColorInMaket: true }),
          elevMm + 4,
        );
        hl.castShadow = false;
        group.add(hl);
      }
      tagArch(rMesh, r.id, 'room', r.name, false);
      group.add(rMesh);
    }

    // Dinding & bukaan
    for (const w of scene.archWalls.filter((wl) => wl.level === lv.index)) {
      group.add(buildWallSegment(pool, w, scene.openings, elevMm, openIds));
    }

    // Kolom
    for (const col of scene.columns.filter((c) => c.level === lv.index)) {
      const colGeo = pool.trackGeo(new THREE.BoxGeometry(col.widthM * MM, col.heightM * MM, col.depthM * MM));
      const cm = new THREE.Mesh(
        colGeo,
        pool.get(col.style === 'dekoratif' ? '#D6C7B2' : '#94A3B8', { roughness: 0.7 }),
      );
      cm.position.set(col.xM * MM, elevMm + (col.heightM * MM) / 2, col.zM * MM);
      pool.addCreaseEdges(cm, 34);
      tagArch(cm, col.id, 'column', 'Kolom', true);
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

  // Pencahayaan hangat eksterior pada mode Malam
  if (pool.preset.nightGlow) {
    const porchLight = new THREE.PointLight(0xffb45c, 2.2, 8.5, 1.5);
    porchLight.position.set(centerX - fp0.w * MM * 0.15, 2450, fp0.minZ * MM - 650);
    porchLight.castShadow = false;
    group.add(porchLight);
    if (scene.levels.length > 1) {
      const upperLight = new THREE.PointLight(0xffc078, 1.4, 7.0, 1.5);
      upperLight.position.set(centerX, (scene.levels[1].elevationM + 2.2) * MM, fp0.minZ * MM - 700);
      upperLight.castShadow = false;
      group.add(upperLight);
    }
  }

  return {
    group,
    centerMm: { x: centerX, z: centerZ },
    radiusMm: Math.max(landW, landD) * 0.65,
    updateClippingPlanes: (planes: THREE.Plane[]) => {
      pool.updateClippingPlanes(planes);
    },
    dispose: () => {
      pool.dispose();
    },
  };
}
