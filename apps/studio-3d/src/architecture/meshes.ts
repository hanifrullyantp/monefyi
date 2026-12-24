import * as THREE from 'three';
import { addArchitecturalCreaseLines } from '../three/creaseEdges';
import type {
  ArchCabinetSpec,
  ArchFloorMaterial,
  ArchFurniture,
  ArchFurnitureKind,
  ArchOpening,
  ArchStair,
  ArchWall,
  ArchWallMaterial,
  HouseSceneV1,
  Pt2D,
} from './contract';
import { buildRoofBands2D, dist2D, isOpenOutdoorPerimeterWall, orthogonalUnionPolygon2D, polygonBBox2D, polygonEdges2D } from './geometry';
import { buildRoofSurfaceTriangles } from './roofGeometry';
import { wallNormal2D } from './frontWallVisibility';
import { resolveFacadeLayout } from './facadeLayout';
import { getLightingPreset, type LightingPresetConfig, type LightingPresetId } from '../three/lightingPresets';
import {
  buildParametricCabinet,
  DEFAULT_WOOD_BASE_COLOR,
  type CabinetMaterialProvider,
} from '../generators/parametricCabinet';

const MM = 1000;
const STATIC_ARCH_TEXTURES = new Map<string, THREE.CanvasTexture>();

export interface ArchBuildOpts {
  activeLevel?: number;
  roofMode?: 'solid' | 'xray' | 'hidden';
  showFurniture?: boolean;
  hideCeilings?: boolean;
  openIds?: string[];
  openFurnitureIds?: string[];
  selectedIds?: string[];
  clippingPlanes?: THREE.Plane[];
  soloActiveLevel?: boolean;
  lightingPreset?: LightingPresetId;
}

export interface BuiltArchScene {
  group: THREE.Group;
  centerMm: { x: number; z: number };
  radiusMm: number;
  stats: {
    instancedCount: number;
    mergedEdgeSegments: number;
  };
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
  private pendingEdges: { mesh: THREE.Mesh; thresholdDeg: number }[] = [];
  instancedMeshCount = 0;
  mergedEdgeSegments = 0;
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
    if (!mesh.geometry) return;
    this.pendingEdges.push({ mesh, thresholdDeg });
  }

  /**
   * Menggabungkan seluruh garis tepi arsitektur menjadi SATU LineSegments tunggal
   * untuk memangkas ratusan draw call menjadi 1 draw call.
   */
  flushMergedCreaseEdges(rootGroup: THREE.Group): void {
    if (!this.pendingEdges.length) return;
    rootGroup.updateMatrixWorld(true);
    const invRoot = rootGroup.matrixWorld.clone().invert();
    const chunks: Float32Array[] = [];
    let totalFloats = 0;
    const v = new THREE.Vector3();

    for (const { mesh, thresholdDeg } of this.pendingEdges) {
      if (!mesh.geometry) continue;
      const eGeo = new THREE.EdgesGeometry(mesh.geometry, thresholdDeg);
      const pos = eGeo.getAttribute('position');
      if (pos && pos.count > 0) {
        const mat = invRoot.clone().multiply(mesh.matrixWorld);
        const arr = new Float32Array(pos.count * 3);
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(mat);
          arr[i * 3] = v.x;
          arr[i * 3 + 1] = v.y;
          arr[i * 3 + 2] = v.z;
        }
        chunks.push(arr);
        totalFloats += arr.length;
      }
      eGeo.dispose();
    }
    this.pendingEdges = [];
    if (!totalFloats) return;

    const merged = new Float32Array(totalFloats);
    let offset = 0;
    for (const ch of chunks) {
      merged.set(ch, offset);
      offset += ch.length;
    }
    this.mergedEdgeSegments = totalFloats / 6;
    const mergedGeo = this.trackGeo(new THREE.BufferGeometry());
    mergedGeo.setAttribute('position', new THREE.BufferAttribute(merged, 3));
    const edgeMat = new THREE.LineBasicMaterial({
      color: 0x1e293b,
      transparent: true,
      opacity: this.preset.edgeOpacity,
      depthWrite: false,
      ...(this.clippingPlanes.length ? { clippingPlanes: this.clippingPlanes } : {}),
    });
    this.edgeMats.push(edgeMat);
    const lines = new THREE.LineSegments(mergedGeo, edgeMat);
    lines.userData.isCreaseEdge = true;
    lines.raycast = () => {};
    lines.castShadow = false;
    lines.receiveShadow = false;
    rootGroup.add(lines);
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
      }, 1 / 0.6, 1 / 0.6);
       map?.repeat.set(1 / 0.6, 1 / 0.6);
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
      }, 1 / 0.6, 1 / 0.6);
       map?.repeat.set(1 / 0.6, 1 / 0.6);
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
    }, 1 / 0.6, 1 / 0.6);
     map?.repeat.set(1 / 0.6, 1 / 0.6);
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
    if (kind === 'batu_alam') {
      const map = makeProceduralTex(STATIC_ARCH_TEXTURES, 'arch-batu-alam', 256, 256, (ctx) => {
        ctx.fillStyle = '#78736D';
        ctx.fillRect(0, 0, 256, 256);
        ctx.strokeStyle = 'rgba(35,33,30,0.38)';
        ctx.lineWidth = 3;
        for (let y = 0; y < 256; y += 42) {
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
          const shift = ((y / 42) % 2) * 48;
          for (let x = shift; x < 256; x += 96) {
            ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 42); ctx.stroke();
          }
        }
      }, 3, 3);
      return this.get('#85807A', { roughness: 0.92, map, vertexColors });
    }
    if (kind === 'beton_ekspos') {
      const map = makeProceduralTex(STATIC_ARCH_TEXTURES, 'arch-beton-ekspos', 256, 256, (ctx) => {
        ctx.fillStyle = '#969CA2';
        ctx.fillRect(0, 0, 256, 256);
        ctx.strokeStyle = 'rgba(55,60,66,0.22)';
        ctx.lineWidth = 2;
        ctx.strokeRect(2, 2, 252, 124);
        ctx.strokeRect(2, 130, 252, 124);
        ctx.fillStyle = 'rgba(60,65,70,0.35)';
        for (const [px, py] of [[24, 24], [232, 24], [24, 104], [232, 104], [24, 154], [232, 154], [24, 232], [232, 232]]) {
          ctx.beginPath(); ctx.arc(px, py, 3.5, 0, Math.PI * 2); ctx.fill();
        }
      }, 2, 2);
      return this.get('#9DA3A9', { roughness: 0.84, map, vertexColors });
    }
    if (kind === 'kayu_wpc') {
      const map = makeProceduralTex(STATIC_ARCH_TEXTURES, 'arch-kayu-wpc', 256, 256, (ctx) => {
        ctx.fillStyle = '#9C6C44';
        ctx.fillRect(0, 0, 256, 256);
        ctx.strokeStyle = 'rgba(48,28,12,0.34)';
        ctx.lineWidth = 3;
        for (let x = 0; x < 256; x += 24) {
          ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 256); ctx.stroke();
        }
      }, 4, 2);
      return this.get('#A6764E', { roughness: 0.58, map, vertexColors });
    }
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
    // Keep a more specific tag already assigned to an opening/furniture child.
    // The parent wall/house group is tagged after its children are built.
    if (child !== obj && child.userData.archId) return;
    child.userData.archId = archId;
    child.userData.archKind = archKind;
    child.userData.archLabel = archLabel;
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = castShadow;
      child.receiveShadow = true;
    }
  });
}

function tagRoofCover(mesh: THREE.Mesh, label: string): void {
  mesh.userData.roofCover = true;
  tagArch(mesh, 'roof', 'roof', label, false);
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

function resolveWallCornerTrimMm(wall: ArchWall, levelWalls: ArchWall[]): { startOffsetMm: number; endOffsetMm: number } {
  const dx = wall.end.x - wall.start.x;
  const dz = wall.end.z - wall.start.z;
  const isHoriz = Math.abs(dx) >= Math.abs(dz);
  let startOffsetMm = 0;
  let endOffsetMm = 0;

  for (const other of levelWalls) {
    if (other.id === wall.id) continue;
    const odx = other.end.x - other.start.x;
    const odz = other.end.z - other.start.z;
    const otherHoriz = Math.abs(odx) >= Math.abs(odz);
    if (isHoriz === otherHoriz) continue;

    const halfOtherMm = (other.thicknessM * MM) / 2;
    const touchesStart = dist2D(wall.start, other.start) < 0.08 || dist2D(wall.start, other.end) < 0.08;
    const touchesEnd = dist2D(wall.end, other.start) < 0.08 || dist2D(wall.end, other.end) < 0.08;
    // Dinding sumbu X diperpanjang menutup ujung sudut, sedangkan dinding sumbu Z dipangkas agar nol celah & nol z-fighting
    if (touchesStart) {
      startOffsetMm = isHoriz ? Math.min(startOffsetMm, -halfOtherMm) : Math.max(startOffsetMm, halfOtherMm);
    }
    if (touchesEnd) {
      endOffsetMm = isHoriz ? Math.max(endOffsetMm, halfOtherMm) : Math.min(endOffsetMm, -halfOtherMm);
    }
  }
  return { startOffsetMm, endOffsetMm };
}

function buildWallSegment(
  pool: ArchMatPool,
  wall: ArchWall,
  openings: ArchOpening[],
  baseYMm: number,
  openIds: Set<string>,
  levelSolidWalls: ArchWall[] = [],
  rooms: HouseSceneV1['rooms'] = [],
): THREE.Group {
  const g = new THREE.Group();
  const lenM = dist2D(wall.start, wall.end);
  if (lenM < 0.05) return g;

  const lenMm = lenM * MM;
  const hMm = wall.heightM * (wall.wallEnclosure === 'half' ? 0.5 : 1) * MM;
  const thickMm = wall.thicknessM * MM;
  const angle = Math.atan2(-(wall.end.z - wall.start.z), wall.end.x - wall.start.x);
  g.position.set(wall.start.x * MM, baseYMm, wall.start.z * MM);
  g.rotation.y = angle;

  const trim = levelSolidWalls.length ? resolveWallCornerTrimMm(wall, levelSolidWalls) : { startOffsetMm: 0, endOffsetMm: 0 };
  const xMinWall = trim.startOffsetMm;
  const xMaxWall = lenMm + trim.endOffsetMm;

  const wallMat = pool.wallMat(wall.material, wall.color, true);
  const roomFaces = findRoomWallFaces(wall, rooms);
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
    boxPiece(xMinWall, xMaxWall, 0, hMm, wallMat);
    addRoomWallFaces(g, wall.id, thickMm, lenMm, roomFaces, xMinWall, xMaxWall, hMm, sortedOps, pool);
    tagArch(g, wall.id, 'wall', wall.interior ? 'Dinding Dalam' : 'Dinding Luar');
    return g;
  }

  let cursor = xMinWall;
  for (const op of sortedOps) {
    // Validasi eksak: bukaan TIDAK di-clamp diam-diam. Bukaan yang melebihi dinding atau
    // bertumpuk dengan bukaan sebelumnya dilewati (lebar visual = lebar input pengguna).
    const opWMm = op.widthM * MM;
    const centerMm = op.t * lenMm;
    const x0 = centerMm - opWMm / 2;
    const x1 = centerMm + opWMm / 2;
    if (x0 < Math.max(0, cursor) - 1 || x1 > Math.min(lenMm, xMaxWall) + 1) continue;
    const y0 = Math.max(0, op.sillM * MM);
    const y1 = Math.min(hMm - 50, y0 + op.heightM * MM);

    if (x0 > cursor + 10) boxPiece(cursor, x0, 0, hMm, wallMat);
    if (y0 > 10) boxPiece(x0, x1, 0, y0, wallMat);
    if (hMm > y1 + 10) boxPiece(x0, x1, y1, hMm, wallMat);

    // Build kusen + ambang + kaca / daun pintu
    const opGroup = buildOpeningMesh(pool, op, x1 - x0, y1 - y0, thickMm, openIds.has(op.id));
    opGroup.position.set(x0, y0, 0);
    tagArch(opGroup, op.id, 'opening', `${op.kind} (${op.widthM}m)`);
    opGroup.traverse((child) => { child.userData.parentWallId = wall.id; });
    g.add(opGroup);

    cursor = x1;
  }
  if (cursor < xMaxWall - 10) {
    boxPiece(cursor, xMaxWall, 0, hMm, wallMat);
  }
  addRoomWallFaces(g, wall.id, thickMm, lenMm, roomFaces, xMinWall, xMaxWall, hMm, sortedOps, pool);

  g.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && !mesh.userData?.crease) addArchitecturalCreaseLines(mesh, { opacity: wall.interior ? 0.1 : 0.14 });
  });
  tagArch(g, wall.id, 'wall', wall.interior ? 'Dinding Dalam' : 'Dinding Luar');
  return g;
}

function findRoomWallFaces(wall: ArchWall, rooms: HouseSceneV1['rooms']): { color: string; side: 1 | -1; startMm: number; endMm: number }[] {
  const dx = wall.end.x - wall.start.x;
  const dz = wall.end.z - wall.start.z;
  const len = Math.hypot(dx, dz) || 1;
  const nx = -dz / len;
  const nz = dx / len;
  return rooms.filter((room) => room.level === wall.level && room.wallColor && room.polygon.length >= 3).flatMap((room) => {
    const matches: { t: number; side: 1 | -1 }[] = [];
    for (let index = 0; index < room.polygon.length; index += 1) {
      const a = room.polygon[index];
      const b = room.polygon[(index + 1) % room.polygon.length];
      const near = Math.abs((a.x - wall.start.x) * dz - (a.z - wall.start.z) * dx) / len < 0.03 && Math.abs((b.x - wall.start.x) * dz - (b.z - wall.start.z) * dx) / len < 0.03;
      if (!near) continue;
      const t0 = ((a.x - wall.start.x) * dx + (a.z - wall.start.z) * dz) / (len * len);
      const t1 = ((b.x - wall.start.x) * dx + (b.z - wall.start.z) * dz) / (len * len);
      const centroid = room.polygon.reduce((sum, point) => ({ x: sum.x + point.x / room.polygon.length, z: sum.z + point.z / room.polygon.length }), { x: 0, z: 0 });
      const midpoint = { x: wall.start.x + dx * ((t0 + t1) / 2), z: wall.start.z + dz * ((t0 + t1) / 2) };
      const side = (nx * (centroid.x - midpoint.x) + nz * (centroid.z - midpoint.z) >= 0 ? 1 : -1) as 1 | -1;
      matches.push({ t: Math.min(t0, t1), side }, { t: Math.max(t0, t1), side });
    }
    if (matches.length < 2) return [];
    const ordered = matches.sort((a, b) => a.t - b.t);
    return [{ color: room.wallColor, side: ordered[0].side, startMm: Math.max(0, ordered[0].t * len * MM), endMm: Math.min(len * MM, ordered.at(-1)!.t * len * MM) }];
  });
}

function addRoomWallFaces(g: THREE.Group, wallId: string, thickMm: number, wallLenMm: number, faces: { color: string; side: 1 | -1; startMm: number; endMm: number }[], xMinWall: number, xMaxWall: number, hMm: number, openings: ArchOpening[], pool: ArchMatPool) {
  for (const face of faces) {
    const start = Math.max(xMinWall, face.startMm);
    const end = Math.min(xMaxWall, face.endMm);
    if (end <= start) continue;
    const material = pool.get(face.color, { roughness: 0.82, preserveColorInMaket: true });
    const cutouts = openings.map((opening) => ({ x0: opening.t * wallLenMm - opening.widthM * MM / 2, x1: opening.t * wallLenMm + opening.widthM * MM / 2, y0: opening.sillM * MM, y1: opening.sillM * MM + opening.heightM * MM }));
    const intervals = [{ x0: start, x1: end, y0: 0, y1: hMm }];
    for (const cutout of cutouts) {
      const next: typeof intervals = [];
      for (const interval of intervals) {
        const x0 = Math.max(interval.x0, cutout.x0), x1 = Math.min(interval.x1, cutout.x1);
        const y0 = Math.max(interval.y0, cutout.y0), y1 = Math.min(interval.y1, cutout.y1);
        if (x0 >= x1 || y0 >= y1) { next.push(interval); continue; }
        if (interval.x0 < x0) next.push({ ...interval, x1: x0 });
        if (x1 < interval.x1) next.push({ ...interval, x0: x1 });
        if (interval.y0 < y0) next.push({ x0, x1, y0: interval.y0, y1: y0 });
        if (y1 < interval.y1) next.push({ x0, x1, y0: y1, y1: interval.y1 });
      }
      intervals.splice(0, intervals.length, ...next);
    }
    for (const interval of intervals) {
      if (interval.x1 - interval.x0 < 1 || interval.y1 - interval.y0 < 1) continue;
      const mesh = new THREE.Mesh(pool.trackGeo(new THREE.BoxGeometry(interval.x1 - interval.x0, interval.y1 - interval.y0, 2)), material);
      mesh.position.set((interval.x0 + interval.x1) / 2, (interval.y0 + interval.y1) / 2, face.side * (thickMm / 2 + 1));
      mesh.userData.wallColorFace = true;
      mesh.userData.archId = wallId;
      mesh.userData.archKind = 'wall';
      mesh.userData.wallColorSide = face.side;
      mesh.userData.wallColorRoom = face.color;
      mesh.userData.wallColorOpenings = openings.map((opening) => opening.id);
      g.add(mesh);
    }
  }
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
    // Ambang bawah jendela (window sill lip) menonjol tipis agar bayangan bukaan tegas
    const sillMat = pool.get('#CFCBC2', { roughness: 0.75 });
    g.add(bar(wMm + 50, 32, thickMm + 64, sillMat, wMm / 2, -14));
    const glassW = Math.max(40, wMm - frameT * 2);
    const glassH = Math.max(40, hMm - frameT * 2);
    g.add(bar(glassW, glassH, 14, glassMat, wMm / 2, hMm / 2));
    if (wMm > 950) g.add(bar(34, glassH, 28, frameMat, wMm / 2, hMm / 2));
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
  // Standar kenyamanan (SNI/ergonomi): tinggi ondak 150–200 mm — pilih jumlah anak tangga
  // sehingga riser masuk rentang itu, lalu jaga pijakan (tread) ≥ 250 mm bila panjang cukup.
  const idealSteps = Math.round(riseTotalMm / 175);
  const minSteps = Math.ceil(riseTotalMm / 200);
  const maxSteps = Math.floor(riseTotalMm / 150);
  const steps = Math.max(2, Math.min(Math.max(2, maxSteps), Math.max(minSteps, idealSteps)));
  const stepH = riseTotalMm / steps;
  const wMm = stair.widthM * MM;
  const lMm = stair.lengthM * MM;
  const stepMat = pool.get('#D6CEC2', { roughness: 0.62 });
  const stringerMat = pool.get('#B5AEA2', { roughness: 0.75 });
  const railMat = pool.get('#272A2E', { roughness: 0.35, metalness: 0.7 });

  if (stair.shape === 'U' || stair.shape === 'L') {
    const halfSteps = Math.floor(steps / 2);
    const remSteps = steps - halfSteps;
    const landingD = Math.min(950, lMm * 0.32);
    const flightLen = Math.max(900, lMm - landingD);
    const flightW = Math.max(420, (wMm - 80) / 2);
    const tread1 = flightLen / halfSteps;
    const tread2 = flightLen / Math.max(1, remSteps);

    // Bordes tengah
    const landingY = stepH * halfSteps;
    const landing = new THREE.Mesh(pool.trackGeo(new THREE.BoxGeometry(wMm, 110, landingD)), stepMat);
    landing.position.set(0, landingY - 55, lMm / 2 - landingD / 2);
    pool.addCreaseEdges(landing, 34);
    g.add(landing);

    // Anak tangga dengan InstancedMesh (1 draw call untuk seluruh pijakan)
    const stepGeo = pool.trackGeo(new THREE.BoxGeometry(flightW, Math.max(42, stepH * 0.35), Math.min(tread1, tread2) + 24));
    const instSteps = new THREE.InstancedMesh(stepGeo, stepMat, steps);
    pool.instancedMeshCount++;
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (let i = 0; i < halfSteps; i++) {
      dummy.position.set(-wMm / 2 + flightW / 2, stepH * (i + 1), -lMm / 2 + tread1 * (i + 0.5));
      dummy.updateMatrix();
      instSteps.setMatrixAt(idx++, dummy.matrix);
    }
    for (let j = 0; j < remSteps; j++) {
      dummy.position.set(wMm / 2 - flightW / 2, landingY + stepH * (j + 1), lMm / 2 - landingD - tread2 * (j + 0.5));
      dummy.updateMatrix();
      instSteps.setMatrixAt(idx++, dummy.matrix);
    }
    instSteps.instanceMatrix.needsUpdate = true;
    g.add(instSteps);

    // Railing pelindung tengah & tepi
    const postGeo = pool.trackGeo(new THREE.BoxGeometry(28, 900, 28));
    const postCount = 6;
    const instPosts = new THREE.InstancedMesh(postGeo, railMat, postCount);
    pool.instancedMeshCount++;
    for (let p = 0; p < postCount; p++) {
      const frac = p / Math.max(1, postCount - 1);
      dummy.position.set(0, frac * riseTotalMm + 450, -lMm / 2 + frac * flightLen);
      dummy.updateMatrix();
      instPosts.setMatrixAt(p, dummy.matrix);
    }
    instPosts.instanceMatrix.needsUpdate = true;
    g.add(instPosts);
  } else {
    const treadMm = lMm / steps;
    const stepGeo = pool.trackGeo(new THREE.BoxGeometry(wMm, stepH + 24, treadMm + 18));
    const instSteps = new THREE.InstancedMesh(stepGeo, stepMat, steps);
    pool.instancedMeshCount++;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < steps; i++) {
      dummy.position.set(0, stepH * (i + 0.5), -lMm / 2 + treadMm * (i + 0.5));
      dummy.updateMatrix();
      instSteps.setMatrixAt(i, dummy.matrix);
    }
    instSteps.instanceMatrix.needsUpdate = true;
    g.add(instSteps);

    const diagLen = Math.hypot(lMm, riseTotalMm);
    const pitch = Math.atan2(riseTotalMm, lMm);
    const waist = new THREE.Mesh(pool.trackGeo(new THREE.BoxGeometry(wMm - 40, 110, diagLen)), stringerMat);
    waist.position.set(0, riseTotalMm / 2 - 70, 0);
    waist.rotation.x = pitch;
    g.add(waist);

    for (const side of [-wMm / 2 + 25, wMm / 2 - 25]) {
      const handrail = new THREE.Mesh(pool.trackGeo(new THREE.BoxGeometry(38, 38, diagLen)), railMat);
      handrail.position.set(side, riseTotalMm / 2 + 880, 0);
      handrail.rotation.x = pitch;
      g.add(handrail);
    }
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
  const rectangularFootprint = topLv.footprint.length === 4;
  const opacity = mode === 'xray' ? 0.25 : 1;

  const roofMat = pool.get(
    pool.preset.maketMode ? '#D4D0C7' : scene.roof.color || '#4A4E4B',
    { roughness: 0.76, opacity, side: THREE.DoubleSide, preserveColorInMaket: true },
  );
  const trimMat = pool.get(pool.preset.maketMode ? '#ECE9E1' : '#E8E4DA', { roughness: 0.58, opacity, preserveColorInMaket: true });
  const wallMat = pool.wallMat('plester_cat', scene.materials?.exteriorWallColor || '#EDEAE2', false);

  const fasciaH = 200;
  const fasciaT = 50;
  const addBox = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, rx = 0, rz = 0, withEdges = true, roofCover = false) => {
    const m = new THREE.Mesh(pool.trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    if (rx) m.rotation.x = rx;
    if (rz) m.rotation.z = rz;
    if (withEdges && mode !== 'xray') pool.addCreaseEdges(m, 34);
    if (roofCover || mat === roofMat) tagRoofCover(m, 'Penutup Atap');
    g.add(m);
    return m;
  };
  const addSurface = (type: 'hip' | 'gable' | 'shed' | 'flat', label: string): THREE.Mesh | null => {
    const bands = buildRoofBands2D(topLv.footprint, scene.roof.overhangM, scene.roof.pitchDeg);
    const coverPoly = bands?.eavePoly ?? topLv.footprint;
    const triangles = buildRoofSurfaceTriangles(topLv.footprint, coverPoly, scene.roof.pitchDeg, type);
    if (!triangles.length) return null;
    const positions: number[] = [];
    for (const t of triangles) positions.push(
      t.a.x * MM, baseY + t.heightA * MM, t.a.z * MM,
      t.b.x * MM, baseY + t.heightB * MM, t.b.z * MM,
      t.c.x * MM, baseY + t.heightC * MM, t.c.z * MM,
    );
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(pool.trackGeo(geo), roofMat);
    tagRoofCover(mesh, label);
    if (mode !== 'xray') pool.addCreaseEdges(mesh, 22);
    g.add(mesh);
    return mesh;
  };
  const addPolygonEdgeTrim = (material: THREE.Material, height: number, depth: number) => {
    const poly = buildRoofBands2D(topLv.footprint, scene.roof.overhangM, scene.roof.pitchDeg)?.eavePoly ?? topLv.footprint;
    for (const e of polygonEdges2D(poly)) {
      const angle = Math.atan2(-(e.b.z - e.a.z), e.b.x - e.a.x);
      const mesh = new THREE.Mesh(pool.trackGeo(new THREE.BoxGeometry(e.length * MM, height, depth)), material);
      mesh.rotation.y = angle;
      mesh.position.set(((e.a.x + e.b.x) / 2) * MM, baseY + height / 2, ((e.a.z + e.b.z) / 2) * MM);
      g.add(mesh);
    }
  };
  const addPolygonParapet = (height: number, thickness: number, material: THREE.Material) => {
    const poly = buildRoofBands2D(topLv.footprint, scene.roof.overhangM, 0)?.eavePoly ?? topLv.footprint;
    for (const e of polygonEdges2D(poly)) {
      const angle = Math.atan2(-(e.b.z - e.a.z), e.b.x - e.a.x);
      const wall = new THREE.Mesh(pool.trackGeo(new THREE.BoxGeometry(e.length * MM, height, thickness)), material);
      wall.rotation.y = angle;
      wall.position.set(((e.a.x + e.b.x) / 2) * MM, baseY + 80 + height / 2, ((e.a.z + e.b.z) / 2) * MM);
      g.add(wall);
      const cap = new THREE.Mesh(pool.trackGeo(new THREE.BoxGeometry(e.length * MM + 40, 45, thickness + 40)), pool.get('#64748B', { roughness: 0.65, opacity }));
      cap.rotation.y = angle;
      cap.position.set(((e.a.x + e.b.x) / 2) * MM, baseY + height + 100, ((e.a.z + e.b.z) / 2) * MM);
      g.add(cap);
    }
  };

  if (scene.roof.type === 'datar') {
    if (!rectangularFootprint) {
      addSurface('flat', 'Atap Dak Beton');
      addPolygonParapet(460, 150, wallMat);
      tagArch(g, 'roof', 'roof', 'Atap Dak Beton');
      return g;
    }
    if (rectangularFootprint) addBox(wMm, 160, dMm, roofMat, cx, baseY + 80, cz, 0, 0, true, true);
    else addSurface('flat', 'Atap Dak Beton');
    const parH = 460;
    const parT = 150;
    const copingMat = pool.get('#64748B', { roughness: 0.65, opacity });
    addBox(wMm, parH, parT, wallMat, cx, baseY + parH / 2 + 80, cz - dMm / 2 + parT / 2);
    addBox(wMm, parH, parT, wallMat, cx, baseY + parH / 2 + 80, cz + dMm / 2 - parT / 2);
    addBox(parT, parH, dMm, wallMat, cx - wMm / 2 + parT / 2, baseY + parH / 2 + 80, cz);
    addBox(parT, parH, dMm, wallMat, cx + wMm / 2 - parT / 2, baseY + parH / 2 + 80, cz);
    // Coping cap di atas parapet
    if (rectangularFootprint) {
      addBox(wMm + 40, 45, parT + 40, copingMat, cx, baseY + parH + 100, cz - dMm / 2 + parT / 2);
      addBox(wMm + 40, 45, parT + 40, copingMat, cx, baseY + parH + 100, cz + dMm / 2 - parT / 2);
      addBox(parT + 40, 45, dMm + 40, copingMat, cx - wMm / 2 + parT / 2, baseY + parH + 100, cz);
      addBox(parT + 40, 45, dMm + 40, copingMat, cx + wMm / 2 - parT / 2, baseY + parH + 100, cz);
    } else addPolygonEdgeTrim(copingMat, 45, parT + 40);
    tagArch(g, 'roof', 'roof', 'Atap Dak Beton');
    return g;
  }

  if (scene.roof.type === 'sandar') {
    const slopeMarker = new THREE.Mesh(pool.trackGeo(new THREE.BoxGeometry(1, 1, 1)), trimMat);
    slopeMarker.rotation.x = Math.max(0.14, Math.min(0.42, (Math.max(8, Math.min(24, scene.roof.pitchDeg)) * Math.PI) / 180));
    tagArch(slopeMarker, 'roof', 'roof', 'Arah Kemiringan Atap Sandar', false);
    g.add(slopeMarker);
    if (!rectangularFootprint) {
      addSurface('shed', 'Atap Sandar');
      addPolygonEdgeTrim(trimMat, fasciaH, fasciaT);
      tagArch(g, 'roof', 'roof', 'Atap Sandar');
      return g;
    }
    // Atap Sandar (Mono-Pitch / Shed Roof): miring satu arah naik ke fasad depan (-Z) lengkap dengan sopi-sopi trapesium & dinding atas depan
    const shedPitchRad = Math.max(0.14, Math.min(0.42, (Math.max(8, Math.min(24, scene.roof.pitchDeg)) * Math.PI) / 180));
    const totalRise = Math.min(2400, Math.max(750, dMm * Math.tan(shedPitchRad)));
    const slopeLen = Math.hypot(dMm, totalRise) + 50;
    const theta = Math.atan2(totalRise, dMm);
    const slabT = 110;
    const midY = baseY + totalRise / 2 + (slabT / 2) * Math.cos(theta);

    // Bidang atap miring tunggal (tinggi di z = cz - dMm/2, rendah di z = cz + dMm/2)
    addBox(wMm, slabT, slopeLen, roofMat, cx, midY, cz, theta, 0, true, true);
    // Soffit bawah atap miring
    addBox(wMm - fasciaT * 2, 26, slopeLen - 40, trimMat, cx, midY - slabT * 0.65, cz, theta, 0, false);
    // Lisplang horizontal depan (atas) & belakang (bawah)
    addBox(wMm, fasciaH, fasciaT, trimMat, cx, baseY + totalRise - fasciaH * 0.25, cz - dMm / 2 + fasciaT / 2);
    addBox(wMm, fasciaH, fasciaT, trimMat, cx, baseY - fasciaH * 0.35, cz + dMm / 2 - fasciaT / 2);
    // Lisplang miring kiri & kanan (rake fascia)
    for (const sx of [cx - wMm / 2 + fasciaT / 2, cx + wMm / 2 - fasciaT / 2]) {
      addBox(fasciaT, fasciaH * 0.9, slopeLen, trimMat, sx, midY - 35, cz, theta, 0);
    }

    // Dinding sopi-sopi samping (segitiga/trapesium) + spandrel dinding depan agar nol celah di bawah atap sandar
    const zRoofBack = cz + dMm / 2;
    const hAtZ = (zWorldMm: number) => Math.max(40, ((zRoofBack - zWorldMm) / dMm) * totalRise);
    const hFrontWall = hAtZ(bb.minZ * MM);
    const hBackWall = hAtZ(bb.maxZ * MM);
    const bDepthMm = bb.d * MM;

    const sideShape = new THREE.Shape();
    // Setelah rotasi Y = -PI/2, sumbu +X lokal menghadap +Z dunia (dari minZ ke maxZ)
    sideShape.moveTo(0, 0);
    sideShape.lineTo(bDepthMm, 0);
    sideShape.lineTo(bDepthMm, hBackWall);
    sideShape.lineTo(0, hFrontWall);
    sideShape.closePath();
    const sideGeo = pool.trackGeo(new THREE.ExtrudeGeometry(sideShape, { depth: 150, bevelEnabled: false }));
    for (const wx of [bb.minX * MM, bb.maxX * MM - 150]) {
      const sm = new THREE.Mesh(sideGeo, wallMat);
      sm.rotation.y = -Math.PI / 2;
      sm.position.set(wx + 150, baseY, bb.minZ * MM);
      pool.addCreaseEdges(sm, 34);
      g.add(sm);
    }
    // Dinding penutup atas fasad depan & belakang
    if (hFrontWall > 60) {
      addBox(bb.w * MM, hFrontWall, 150, wallMat, cx, baseY + hFrontWall / 2, bb.minZ * MM + 75);
    }
    if (hBackWall > 60) {
      addBox(bb.w * MM, hBackWall, 150, wallMat, cx, baseY + hBackWall / 2, bb.maxZ * MM - 75);
    }

    tagArch(g, 'roof', 'roof', 'Atap Sandar');
    return g;
  }

  const pitchRad = Math.max(0.18, (Math.max(12, scene.roof.pitchDeg) * Math.PI) / 180);
  const alongX = wMm >= dMm;
  const span = Math.min(wMm, dMm);
  const ridgeH = Math.min(3600, Math.max(850, (span / 2) * Math.tan(pitchRad)));

  if (scene.roof.type === 'pelana') {
    if (!rectangularFootprint) {
      addSurface('gable', 'Atap Pelana');
      addPolygonEdgeTrim(trimMat, fasciaH, fasciaT);
      tagArch(g, 'roof', 'roof', 'Atap Pelana');
      return g;
    }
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

  const hipSurface = addSurface('hip', `Atap ${scene.roof.type}`);
  if (hipSurface) {
    addPolygonEdgeTrim(trimMat, fasciaH, fasciaT);
    tagArch(g, 'roof', 'roof', `Atap ${scene.roof.type}`);
    return g;
  }
  if (!rectangularFootprint) return g;

  // Fallback bila poligon tidak bisa di-offset (jejak sangat kecil): bbox lama
  const verts: number[] = [];
  const pushTri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => verts.push(...a, ...b, ...c);
  const pushQuad = (a: [number, number, number], b: [number, number, number], c: [number, number, number], d: [number, number, number]) => { pushTri(a, b, c); pushTri(a, c, d); };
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
  tagRoofCover(hipMesh, `Atap ${scene.roof.type}`);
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
    const slatGeo = pool.trackGeo(new THREE.BoxGeometry(45, h, d));
    const instLouvers = new THREE.InstancedMesh(slatGeo, woodMat, count);
    pool.instancedMeshCount++;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      dummy.position.set(b.minX * MM + i * step, midY, midZ);
      dummy.updateMatrix();
      instLouvers.setMatrixAt(i, dummy.matrix);
    }
    instLouvers.instanceMatrix.needsUpdate = true;
    instLouvers.castShadow = true;
    g.add(instLouvers);
  }

  if (layout.fence.enabled) {
    const wallBaseMat = pool.get('#64748B', { roughness: 0.85 });
    const slatPositions: number[] = [];
    const renderFenceSeg = (seg: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number }) => {
      const segW = (seg.maxX - seg.minX) * MM;
      const sx = ((seg.minX + seg.maxX) / 2) * MM;
      const sz = ((seg.minZ + seg.maxZ) / 2) * MM;
      addBox(segW, 620, 150, wallBaseMat, sx, 310, sz);
      addBox(segW, 40, 60, trimMat, sx, 1380, sz);
      const nSlats = Math.max(2, Math.floor(segW / 140));
      for (let i = 0; i < nSlats; i++) {
        slatPositions.push(seg.minX * MM + 70 + i * ((segW - 140) / Math.max(1, nSlats - 1)), sz);
      }
    };
    if (layout.fence.leftBox) renderFenceSeg(layout.fence.leftBox);
    if (layout.fence.rightBox) renderFenceSeg(layout.fence.rightBox);

    if (slatPositions.length > 0) {
      const fSlatGeo = pool.trackGeo(new THREE.BoxGeometry(28, 760, 32));
      const count = slatPositions.length / 2;
      const instFence = new THREE.InstancedMesh(fSlatGeo, trimMat, count);
      pool.instancedMeshCount++;
      const dummy = new THREE.Object3D();
      for (let i = 0; i < count; i++) {
        dummy.position.set(slatPositions[i * 2], 1000, slatPositions[i * 2 + 1]);
        dummy.updateMatrix();
        instFence.setMatrixAt(i, dummy.matrix);
      }
      instFence.instanceMatrix.needsUpdate = true;
      g.add(instFence);
    }

    // Pilar gerbang & daun pintu gerbang geser semi-terbuka di depan carport
    const fz = layout.fence.frontZ * MM;
    addBox(220, 1480, 220, wallBaseMat, layout.fence.gateMinX * MM, 740, fz);
    addBox(220, 1480, 220, wallBaseMat, layout.fence.gateMaxX * MM, 740, fz);
    const gateW = Math.max(800, (layout.fence.gateMaxX - layout.fence.gateMinX) * MM - 240);
    addBox(gateW, 1280, 42, trimMat, ((layout.fence.gateMinX + layout.fence.gateMaxX) / 2) * MM, 680, fz + 20);
  }

  // Kanopi Carport Terbuka & Planter Box Taman Teras
  const carportRoom = scene.rooms.find((r) => r.level === 0 && r.fungsi === 'carport');
  if (carportRoom && f.carport !== 'tidak') {
    const cb = polygonBBox2D(carportRoom.polygon);
    const coveredByUpper = scene.levels.length > 1 && scene.rooms.some((ur) => {
      if (ur.level !== 1) return false;
      const ub = polygonBBox2D(ur.polygon);
      return ub.minX < cb.maxX - 0.5 && ub.maxX > cb.minX + 0.5 && ub.minZ < cb.minZ + 1.2;
    });
    if (!coveredByUpper) {
      const canY = Math.min(2650, lv0.heightM * MM - 350);
      const cw = cb.w * MM + 200;
      const cd = cb.d * MM + 200;
      const ccx = (cb.minX + cb.w / 2) * MM;
      const ccz = (cb.minZ + cb.d / 2) * MM;
      addBox(cw, 70, cd, glassMat, ccx, canY + 35, ccz, false);
      addBox(cw + 40, 95, 75, trimMat, ccx, canY, cb.minZ * MM - 60);
      addBox(75, 95, cd, trimMat, cb.minX * MM + 40, canY, ccz);
      addBox(75, 95, cd, trimMat, cb.maxX * MM - 40, canY, ccz);
    }
  }

  if (f.planter) {
    const teras = scene.rooms.find((r) => r.level === 0 && r.fungsi === 'teras');
    const tb = teras ? polygonBBox2D(teras.polygon) : polygonBBox2D(lv0.footprint);
    const pw = Math.min(1800, Math.max(900, tb.w * MM * 0.55));
    const px = (tb.minX * MM) + pw / 2 + 80;
    const pz = tb.minZ * MM - 260;
    addBox(pw, 420, 420, slabMat, px, 210, pz);
    addBox(pw - 100, 220, 320, pool.get('#3F7D4C', { roughness: 0.88 }), px, 460, pz, false);
  }

  return g;
}

const CABINET_KINDS: ArchFurnitureKind[] = ['lemari_pakaian', 'kitchen_set_i', 'kitchen_set_l'];

// Detail kabinet memakai builder bersama (src/generators/parametricCabinet.ts).

// Default kabinet untuk jenis furnitur kabinet tanpa cabinetSpec: satu tier geser
// dua daun handleless, satu ambalan, interior putih, sabuk stainless aktif.
function woodGrainTexture(baseColor: string): THREE.CanvasTexture | null {
  return makeProceduralTex(
    STATIC_ARCH_TEXTURES,
    `wood-grain-v:${baseColor}`,
    128,
    512,
    (ctx) => {
      ctx.fillStyle = baseColor;
      ctx.fillRect(0, 0, 128, 512);
      for (let i = 0; i < 90; i++) {
        const x = Math.random() * 128;
        const lw = 0.6 + Math.random() * 2.2;
        const alpha = 0.05 + Math.random() * 0.13;
        ctx.strokeStyle = i % 3 === 0 ? `rgba(60, 38, 20, ${alpha})` : `rgba(255, 236, 200, ${alpha * 0.8})`;
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.bezierCurveTo(x + (Math.random() - 0.5) * 6, 170, x + (Math.random() - 0.5) * 6, 340, x, 512);
        ctx.stroke();
      }
    },
    1,
    2,
  );
}

function defaultCabinetSpec(item: ArchFurniture): ArchCabinetSpec {
  return {
    tiers: [{ hM: item.hM, door: 'sliding', doorCount: 2, shelves: 1 }],
    bays: 1,
    boardM: 0.018,
    plinthM: 0.08,
    crownMolding: false,
    handleless: true,
    grainDirection: 'vertical',
    interiorColor: '#F5F5F3',
    accentBand: { enabled: true, color: '#F1F5F9', heightM: 0.065, wrapSides: true, metalness: 0.92, roughness: 0.07 },
    shelfSupport: 'l_bracket_white',
  };
}

const CABINET_MATERIAL_PROVIDERFactory = (pool: ArchMatPool): CabinetMaterialProvider => ({
  wood: (baseColor, grain) => {
    const map = grain === 'none' ? null : woodGrainTexture(baseColor);
    return pool.get(baseColor, { roughness: 0.58, metalness: 0.04, map });
  },
  matte: (color, roughness) => pool.get(color, { roughness }),
  metal: (color, metalness, roughness, envBoost) => {
    const m = pool.get(color, { roughness, metalness: Math.max(metalness, pool.preset.maketMode ? 0.02 : 0) });
    m.userData.envBoost = envBoost;
    m.envMapIntensity = envBoost;
    return m;
  },
  emissive: (color, intensity, opacity) => pool.get(color, { roughness: 0.4, emissive: color, emissiveIntensity: intensity, opacity }),
  glass: (color, opacity, metalness) => pool.get(color, { roughness: 0.08, metalness, opacity }),
});

function buildCabinetDetail(
  pool: ArchMatPool,
  item: ArchFurniture,
  spec: ArchCabinetSpec,
  isOpen: boolean,
  w: number,
  d: number,
): THREE.Group {
  const g = buildParametricCabinet(CABINET_MATERIAL_PROVIDERFactory(pool), {
    wMm: w,
    hMm: item.hM * MM,
    dMm: d,
    baseColor: spec.bodyColor ?? item.color ?? DEFAULT_WOOD_BASE_COLOR,
    spec,
    isOpen,
  });
  g.userData.furnitureId = item.id;
  g.traverse((o) => {
    if (o.userData && (o.userData.tag === 'door-sliding' || o.userData.tag === 'door-swing')) {
      o.userData.furnitureId = item.id;
    }
  });
  return g;
}

// (helper add() lama dihapus — buildCabinetDetail memakai buildParametricCabinet)

function buildArchFurnitureMesh(pool: ArchMatPool, item: ArchFurniture, elevMm: number, openFurnitureIds: Set<string>): THREE.Group {
  const g = new THREE.Group();
  const w = item.wM * MM;
  const h = item.hM * MM;
  const d = item.dM * MM;
  const mainMat = pool.get(item.color || '#C9A97A', { roughness: 0.6 });
  g.userData.archFurnitureShadow = true;
  g.traverse((object) => { const mesh = object as THREE.Mesh; if (mesh.isMesh) { mesh.castShadow = true; mesh.receiveShadow = true; } });
  const darkMat = pool.get('#2F353B', { roughness: 0.45, metalness: 0.25 });
  const cushionMat = pool.get('#F5F2EB', { roughness: 0.85 });

  const add = (bw: number, bh: number, bd: number, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(pool.trackGeo(new THREE.BoxGeometry(bw, bh, bd)), mat);
    m.position.set(x, y, z);
    g.add(m);
  };

  const cabinetSpec = item.cabinetSpec ?? (CABINET_KINDS.includes(item.kind) ? defaultCabinetSpec(item) : null);
  if (cabinetSpec) {
    g.add(buildCabinetDetail(pool, item, cabinetSpec, openFurnitureIds.has(item.id), w, d));
  } else if (item.kind === 'kasur_queen' || item.kind === 'kasur_single') {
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
    const trunkMat = pool.get('#6D4C3D', { roughness: 0.9 });
    const leafMat = pool.get('#3F7D4C', { roughness: 0.85 });
    const lod = new THREE.LOD();
    // Level detail dekat (< 22 m)
    const hi = new THREE.Group();
    const trunkHi = new THREE.Mesh(pool.trackGeo(new THREE.CylinderGeometry(80, 130, h * 0.46, 10)), trunkMat);
    trunkHi.position.y = h * 0.23;
    const crownMain = new THREE.Mesh(pool.trackGeo(new THREE.DodecahedronGeometry(w * 0.48, 1)), leafMat);
    crownMain.position.y = h * 0.68;
    const crownSub = new THREE.Mesh(pool.trackGeo(new THREE.DodecahedronGeometry(w * 0.34, 0)), leafMat);
    crownSub.position.set(w * 0.2, h * 0.56, w * 0.14);
    hi.add(trunkHi, crownMain, crownSub);
    // Level detail jauh (>= 22 m)
    const lo = new THREE.Group();
    const trunkLo = new THREE.Mesh(pool.trackGeo(new THREE.BoxGeometry(140, h * 0.45, 140)), trunkMat);
    trunkLo.position.y = h * 0.22;
    const crownLo = new THREE.Mesh(pool.trackGeo(new THREE.OctahedronGeometry(w * 0.48, 0)), leafMat);
    crownLo.position.y = h * 0.68;
    lo.add(trunkLo, crownLo);
    lod.addLevel(hi, 0);
    lod.addLevel(lo, 22000);
    g.add(lod);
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
  tagArch(g, item.id, 'furniture', item.label, true);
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
  grass.userData.engineeringGround = true;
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
  const instDashes = new THREE.InstancedMesh(dashGeo, stripeMat, dashCount);
  pool.instancedMeshCount++;
  const dashDummy = new THREE.Object3D();
  for (let i = 0; i < dashCount; i++) {
    dashDummy.position.set(-roadLen / 2 + 1300 + i * 2600, -24, -2600);
    dashDummy.updateMatrix();
    instDashes.setMatrixAt(i, dashDummy.matrix);
  }
  instDashes.instanceMatrix.needsUpdate = true;
  instDashes.castShadow = false;
  roadGroup.add(instDashes);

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
    const levelChildren = new Set(group.children);
    const levelGroup = new THREE.Group();
    levelGroup.name = `architecture-level-${lv.index}`;
    levelGroup.userData.archKind = 'level';
    levelGroup.userData.level = lv.index;
    levelGroup.userData.archId = `level-${lv.index}`;
    group.add(levelGroup);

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
      rMesh.userData.floorUvRepeat = 1 / 0.6;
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

    // Dinding & bukaan (tepi luar terbuka carport & teras diganti kanstin rendah agar semi-outdoor terbuka nyata)
    const lvWalls = scene.archWalls.filter((wl) => wl.level === lv.index);
    const solidWalls = lvWalls.filter((wl) => !isOpenOutdoorPerimeterWall(wl, scene.rooms));
    for (const w of lvWalls) {
      if (isOpenOutdoorPerimeterWall(w, scene.rooms)) {
        const lenM = dist2D(w.start, w.end);
        if (lenM >= 0.2) {
          const curb = new THREE.Mesh(
            pool.trackGeo(new THREE.BoxGeometry(lenM * MM, 70, 120)),
            pool.get('#CBD5E1', { roughness: 0.85 }),
          );
          curb.position.set(((w.start.x + w.end.x) / 2) * MM, elevMm + 35, ((w.start.z + w.end.z) / 2) * MM);
          curb.rotation.y = Math.atan2(-(w.end.z - w.start.z), w.end.x - w.start.x);
          tagArch(curb, w.id, 'wall', 'Kanstin Dinding Terbuka');
          curb.userData.wallNormal = wallNormal2D(w);
          curb.castShadow = false;
          group.add(curb);
        }
        continue;
      }
      const wallGroup = buildWallSegment(pool, w, scene.openings, elevMm, openIds, solidWalls, scene.rooms);
      wallGroup.userData.wallNormal = wallNormal2D(w);
      group.add(wallGroup);
    }

    // Plafon gipsum per lantai di atas ruang dalam (dengan bukaan void tangga, otomatis disembunyikan saat Dollhouse / Tampak Atas)
    const shouldShowCeiling =
      !opts.hideCeilings &&
      !opts.soloActiveLevel &&
      opts.roofMode !== 'hidden';
    if (shouldShowCeiling) {
      const indoorPolys = scene.rooms
        .filter((rm) => rm.level === lv.index && rm.fungsi !== 'carport')
        .map((rm) => rm.polygon);
      const ceilingPoly = orthogonalUnionPolygon2D(indoorPolys);
      if (ceilingPoly && ceilingPoly.length >= 3) {
        const stairHolesThisFloor: Pt2D[][] = scene.stairs
          .filter((st) => st.fromLevel === lv.index)
          .map((st) => [
            { x: st.xM - st.widthM / 2, z: st.zM - st.lengthM / 2 },
            { x: st.xM + st.widthM / 2, z: st.zM - st.lengthM / 2 },
            { x: st.xM + st.widthM / 2, z: st.zM + st.lengthM / 2 },
            { x: st.xM - st.widthM / 2, z: st.zM + st.lengthM / 2 },
          ]);
        const ceilMesh = buildExtrudedPolygon(
          pool,
          ceilingPoly,
          26,
          pool.get('#F7F5F0', { roughness: 0.9, side: THREE.DoubleSide }),
          elevMm + lv.heightM * MM - 30,
          stairHolesThisFloor,
        );
        ceilMesh.castShadow = false;
        ceilMesh.raycast = () => {};
        group.add(ceilMesh);
      }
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
        group.add(buildArchFurnitureMesh(pool, f, elevMm, new Set(opts.openFurnitureIds ?? [])));
      }
    }
    for (const child of [...group.children]) {
      if (child !== levelGroup && !levelChildren.has(child)) {
        group.remove(child);
        levelGroup.add(child);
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

  // Taman Dalam (Inner Courtyard) bila tersedia pada metadata konsep denah
  const rawConcept = (scene.materials?.overrides as Record<string, unknown> | undefined)?.planConcept as
    | { courtyardBox?: { minX: number; minZ: number; maxX: number; maxZ: number } | null }
    | undefined;
  if (rawConcept?.courtyardBox) {
    const cb = rawConcept.courtyardBox;
    const cw = (cb.maxX - cb.minX) * MM;
    const cd = (cb.maxZ - cb.minZ) * MM;
    if (cw > 600 && cd > 600) {
      const turf = new THREE.Mesh(
        pool.trackGeo(new THREE.BoxGeometry(cw - 80, 26, cd - 80)),
        pool.get(isMaket ? '#C5CED6' : '#7CB368', { roughness: 0.92, preserveColorInMaket: true }),
      );
      turf.position.set(((cb.minX + cb.maxX) / 2) * MM, 4, ((cb.minZ + cb.maxZ) / 2) * MM);
      turf.receiveShadow = true;
      turf.castShadow = false;
      group.add(turf);
    }
  }

  // Gabungkan seluruh garis tepi arsitektur menjadi 1 LineSegments (1 draw call)
  pool.flushMergedCreaseEdges(group);

  return {
    group,
    centerMm: { x: centerX, z: centerZ },
    radiusMm: Math.max(landW, landD) * 0.65,
    stats: {
      instancedCount: pool.instancedMeshCount,
      mergedEdgeSegments: pool.mergedEdgeSegments,
    },
    updateClippingPlanes: (planes: THREE.Plane[]) => {
      pool.updateClippingPlanes(planes);
    },
    dispose: () => {
      pool.dispose();
    },
  };
}
