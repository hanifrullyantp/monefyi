import type { Item, ProdMethod, ProjectSettings, V3 } from '../types';
import * as THREE from 'three';
import { buildPapanPanels } from './engine-papan';
import type { AcpLayer, Panel, ProductionPart, ProductionPartMaterial } from './types';
import { cornerBaseDepth } from '../lib/concreteExisting';

const PROFILE_DEFAULT = 20;
const BAR_MATERIAL: ProductionPartMaterial = 'hollow_acp';
export type ProductionView = 'frame_only' | 'frame_acp' | 'solid' | 'exploded';
const v = (x: number, y: number, z: number): V3 => ({ x, y, z });
const box = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number) => ({ cx, cy, cz, sx, sy, sz });
const rot = (p: V3, deg: number): V3 => {
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return { x: p.x * c + p.z * s, y: p.y, z: -p.x * s + p.z * c };
};

/**
 * Elevasi dunia dasar item. Untuk kabinet gantung (wall/hood/corner_wall), item.position.y
 * bisa 0 bila belum di-set via heightsForType — fallback ke baseHeight+wallGap. Untuk item
 * yang berdiri dari lantai (tall/fridge/electronic/base/dll.), 0 adalah nilai valid.
 */
function worldYOf(item: Item, settings: ProjectSettings): number {
  const isHanging = item.type === 'wall' || item.type === 'hood' || item.type === 'corner_wall';
  if (!isHanging) return item.position.y;
  return item.position.y > 0 ? item.position.y : (settings.baseHeight + settings.wallGap);
}

/** fillH Tutup Plafon = Math.max(0, ceilingY - (worldY + item.dims.h)) — BUKAN ceilingY - item.dims.h. */
function ceilingFillHOf(item: Item, settings: ProjectSettings): number {
  if (!item.config.ceilingFiller) return 0;
  const ceilingY = settings.ceilingHeightMm ?? 2700;
  return Math.max(0, ceilingY - (worldYOf(item, settings) + item.dims.h));
}


export interface CabinetFrameOptions {
  construction?: 'auto' | 'hollow_acp' | 'multiplek18';
  profileMm?: 20 | 25;
  defaultMethod?: ProdMethod;
}

function constructionOf(item: Item, settings: ProjectSettings, opts: CabinetFrameOptions): 'hollow_acp' | 'multiplek18' {
  const selected = opts.construction ?? settings.production.frameConstruction ?? 'auto';
  if (selected !== 'auto') return selected;
  return (item.config.method ?? opts.defaultMethod) === 'rangka_acp' || item.materials.doorMaterial === 'ACP' ? 'hollow_acp' : 'multiplek18';
}

function addPart(out: ProductionPart[], item: Item, tag: string, n: { value: number }, code: string, kind: ProductionPart['kind'], material: ProductionPartMaterial, b: { cx: number; cy: number; cz: number; sx: number; sy: number; sz: number }, role?: string, cut?: { w: number; h: number; d: number }, layer?: AcpLayer, sandwichId?: string) {
  n.value += 1;
  out.push({ id: `${tag}-${code}-${n.value}`, code, unitId: item.id, itemTag: tag, kind, material, cut: cut ?? { w: Math.round(b.sx), h: Math.round(b.sy), d: Math.round(b.sz) }, box: b, transform: { position: { ...item.position }, rotationY: item.rotationY }, role, concrete_existing: !!item.config.concrete_existing, layer, sandwichId });
}

function addAcpSandwich(out: ProductionPart[], item: Item, tag: string, n: { value: number }, code: string, b: ReturnType<typeof box>, role: string, cut: { w: number; h: number; d: number }, profile: number, axis: 'x' | 'y' | 'z') {
  const sandwichId = `${item.id}-${code}-${n.value + 1}`;
  const sizeKey = axis === 'x' ? 'sx' : axis === 'y' ? 'sy' : 'sz';
  const centerKey = axis === 'x' ? 'cx' : axis === 'y' ? 'cy' : 'cz';
  const bounds = axis === 'x' ? [-item.dims.w / 2, item.dims.w / 2] : axis === 'y' ? [0, item.dims.h] : [-item.dims.d / 2, item.dims.d / 2];
  const half = (profile + 8) / 2;
  if (bounds[1] - bounds[0] < half * 2) return;
  const center = Math.max(bounds[0] + half, Math.min(bounds[1] - half, b[centerKey]));
  const outerSign = axis === 'x' ? Math.sign(b.cx) || 1 : axis === 'z' ? Math.sign(b.cz) || 1 : b.cy > item.dims.h / 2 ? 1 : -1;
  const face = (sign: number, layer: AcpLayer) => {
    const layerBox = { ...b, [sizeKey]: 4, [centerKey]: center + sign * (profile / 2 + 2) };
    addPart(out, item, tag, n, code, 'panel', 'acp4', layerBox, role, { ...cut, d: 4 }, layer, sandwichId);
  };
  face(outerSign, 'acp_outer');
  const plane = (['x', 'y', 'z'] as const).filter((key) => key !== axis);
  const [u, v] = plane;
  const su = b[`s${u}`], sv = b[`s${v}`];
  const bar = (along: typeof u, across: typeof u, length: number, span: number, sign: number) => {
    if (length <= 0 || span < profile) return;
    const core = { ...b, [sizeKey]: profile, [centerKey]: center, [`s${along}`]: length,
      [`s${across}`]: profile, [`c${across}`]: b[`c${across}`] + sign * (span - profile) / 2 };
    addPart(out, item, tag, n, code, 'bar', 'hollow_acp', core, role, { w: Math.round(length), h: profile, d: profile }, 'hollow_core', sandwichId);
  };
  for (const sign of [-1, 1]) {
    bar(u, v, su, sv, sign);
    bar(v, u, sv - 2 * profile, su, sign);
  }
  face(-outerSign, 'acp_inner');
}

function panelParts(out: ProductionPart[], item: Item, tag: string, panels: Panel[], n: { value: number }, settings: ProjectSettings, acp = false, profile = PROFILE_DEFAULT) {
  for (const p of panels) {
    if (!p.box) continue;
    const b = { ...p.box };
    // Batas depth mengikuti wallTier2DepthMm bila lebih besar dari item.dims.d (Lapis 2
    // kabinet atas menonjol maju); batas tinggi mengikuti totalH = item.dims.h + fillH
    // (fillH dihitung dari elevasi dunia, BUKAN ceilingY - item.dims.h) agar panel tidak
    // terpotong ke 300 mm.
    const maxDepth = Math.max(item.dims.d, item.config.wallTier2DepthMm ?? 0);
    const totalH = item.dims.h + ceilingFillHOf(item, settings);
    const limit = { w: item.dims.w, h: totalH, d: maxDepth };
    // Clamp b.cz asimetris dari punggung dinding -item.dims.d / 2 sampai
    // -item.dims.d / 2 + maxDepth + 22, supaya pintu Lapis 2 (cz lebih maju, mis. ≈ +459)
    // tidak terdorong mundur ke batas simetris lama (mis. +300) saat maxDepth > item.dims.d.
    b.sx = Math.min(b.sx, limit.w); b.sy = Math.min(b.sy, limit.h); b.sz = Math.min(b.sz, limit.d);
    b.cx = Math.max(-limit.w / 2 + b.sx / 2, Math.min(limit.w / 2 - b.sx / 2, b.cx));
    b.cy = Math.max(b.sy / 2, Math.min(limit.h - b.sy / 2, b.cy));
    b.cz = Math.max(-item.dims.d / 2 + b.sz / 2, Math.min(-item.dims.d / 2 + maxDepth + 22 - b.sz / 2, b.cz));

    if (acp) {
      const axis = b.sx <= b.sy && b.sx <= b.sz ? 'x' : b.sy <= b.sz ? 'y' : 'z';
      addAcpSandwich(out, item, tag, n, p.code, b, p.kind, { w: p.w, h: p.h, d: 4 }, profile, axis);
    } else {
      const material = p.material === 'ply18' ? 'multiplek18' : p.material;
      addPart(out, item, tag, n, p.code, 'panel', material, b, p.kind, { w: p.w, h: p.h, d: p.t });
    }
  }
}

function splitRail(out: ProductionPart[], item: Item, tag: string, n: { value: number }, y: number, z: number, w: number, profile: number, holes: { x: number; w: number }[], role: string) {
  let cursor = -w / 2;
  for (const hole of holes.sort((a, b) => a.x - b.x)) {
    const left = hole.x - hole.w / 2;
    if (left > cursor + 1) addPart(out, item, tag, n, 'R', 'bar', BAR_MATERIAL, box((cursor + left) / 2, y, z, left - cursor, profile, profile), role);
    cursor = Math.max(cursor, hole.x + hole.w / 2);
  }
  if (cursor < w / 2 - 1) addPart(out, item, tag, n, 'R', 'bar', BAR_MATERIAL, box((cursor + w / 2) / 2, y, z, w / 2 - cursor, profile, profile), role);
}

function hollowParts(out: ProductionPart[], item: Item, tag: string, settings: ProjectSettings, n: { value: number }, seen: Set<string>, profile: number) {
  const { w, h, d } = item.dims;
  const tk = item.config.plinthMm ?? item.config.toeKickHeight ?? settings.toeKick;
  // Top rangka = h + fillH (totalH), fillH dihitung dari elevasi dunia (worldYOf), konsisten
  // dengan panelParts — BUKAN ceilingY - h langsung.
  const top = h + ceilingFillHOf(item, settings);
  // Majukan rangka Lapis 2 sesuai maxDepth (wallTier2DepthMm bila lebih dalam dari d standar)
  // agar rangka hollow mengikuti muka pintu Lapis 2, bukan tertinggal di d standar.
  const maxDepth = Math.max(d, item.config.wallTier2DepthMm ?? 0);
  const bottom = item.type === 'wall' ? 0 : tk;

  const frame = (code: string, b: ReturnType<typeof box>, role: string) => {
    const p = rot(v(b.cx, b.cy, b.cz), item.rotationY);
    const ca = Math.abs(Math.cos(item.rotationY * Math.PI / 180)), sa = Math.abs(Math.sin(item.rotationY * Math.PI / 180));
    const snap = (value: number, step = profile) => Math.round(value / step) * step;
    const grid = role === 'post' ? profile * 2 : profile;
    const endpointKey = `${role}|${snap(p.x + item.position.x, grid)}|${Math.round(p.y + item.position.y)}|${snap(p.z + item.position.z, grid)}|${Math.round(b.sx * ca + b.sz * sa)}|${Math.round(b.sy)}|${Math.round(b.sx * sa + b.sz * ca)}`;
    if (seen.has(endpointKey)) return;
    seen.add(endpointKey);
    addPart(out, item, tag, n, code, 'bar', BAR_MATERIAL, b, role);
  };
  const xL = -w / 2 + profile / 2, xR = w / 2 - profile / 2;
  const zF = d / 2 - profile / 2, zB = -d / 2 + profile / 2;
  if (item.type === 'corner_base' || item.type === 'corner_wall') {
    const armD = Math.min(w, d, item.type === 'corner_base' ? cornerBaseDepth(w, d) : settings.wallDepth || 300);
    const side = -w / 2 + profile / 2;
    const backX = -w / 2 + armD;
    const backZ = -d / 2 + armD;
    for (const [x, z] of [[side, zF], [side, zB], [xR, zB], [backX, zF], [xR, backZ]] as const) frame('P', box(x, (bottom + top) / 2, z, profile, top - bottom, profile), 'post');
    for (const y of [bottom + profile / 2, top - profile / 2]) {
      // Rel luar mengikuti dua kaki penuh; rel silang tetap dibatasi armD agar
      // tidak melintasi kuadran depan yang kosong.
      frame('L', box(0, y, zF, w, profile, profile), 'cornerRail');
      frame('L', box(xL, y, 0, profile, profile, d), 'cornerRail');
      frame('L', box(-w / 2 + armD / 2, y, zF, armD, profile, profile), 'cornerRail');
      frame('L', box(side, y, -d / 2 + armD / 2, profile, profile, armD), 'cornerRail');
      frame('X', box(xR, y, -d / 2 + armD / 2, profile, profile, armD), 'cross');
      frame('X', box(-w / 2 + armD / 2, y, zB, armD, profile, profile), 'cross');
      frame('X', box(backX, y, -d / 2 + (d + armD) / 2, profile, profile, d - armD), 'cross');
      frame('X', box(-w / 2 + (w + armD) / 2, y, backZ, profile, profile, w - armD), 'cross');
    }
    return;
  }
  const hasTier2 = item.type === 'wall' && (item.config.doubleStack || item.config.wallTier2HeightMm || item.config.upperTierHeight) && maxDepth > d;
  const tier2SplitY = item.config.wallTier1HeightMm ?? h - (item.config.wallTier2HeightMm ?? item.config.upperTierHeight ?? 350);
  if (hasTier2 && tier2SplitY > bottom + profile && tier2SplitY < top - profile) {
    // Majukan rangka Lapis 2 (post zF) sesuai maxDepth, bukan d standar, agar sejajar muka
    // pintu Lapis 2 — post dipecah di tier2SplitY: Lapis 1 tetap di zF (d standar), Lapis 2
    // digeser ke zF2 (maxDepth).
    const zF2 = maxDepth / 2 - profile / 2;
    for (const x of [xL, xR]) {
      frame('P', box(x, (bottom + tier2SplitY) / 2, zF, profile, tier2SplitY - bottom, profile), 'post');
      frame('P', box(x, (bottom + tier2SplitY) / 2, zB, profile, tier2SplitY - bottom, profile), 'post');
      frame('P', box(x, (tier2SplitY + top) / 2, zF2, profile, top - tier2SplitY, profile), 'post');
      frame('P', box(x, (tier2SplitY + top) / 2, zB, profile, top - tier2SplitY, profile), 'post');
    }
  } else {
    for (const x of [xL, xR]) for (const z of [zF, zB]) frame('P', box(x, (bottom + top) / 2, z, profile, top - bottom, profile), 'post');
  }
  if (item.type !== 'wall' && bottom > profile) {
    const py = bottom / 2;
    for (const z of [zF, zB]) frame('PL', box(0, py, z, w, profile, profile), 'plinth');
    for (const x of [xL, xR]) frame('PL', box(x, py, 0, profile, profile, d - 2 * profile), 'plinth');
  }
  const holes: { x: number; w: number }[] = [];
  if (item.type === 'sink_base') holes.push({ x: 0, w: Math.min(w - 2 * profile, Math.max(300, Math.min(w - 120, 760))) });
  if (item.type === 'cooktop_base') holes.push({ x: 0, w: Math.min(w - 2 * profile, Math.max(300, Math.min(w - 60, 760))) });
  for (const y of [bottom + profile / 2, top - profile / 2]) {
    const isTop = y === top - profile / 2;
    splitRail(out, item, tag, n, y, zF, w - 2 * profile, profile, isTop ? holes : [], isTop ? 'railTop' : 'railBottom');
    if (isTop) splitRail(out, item, tag, n, y, zB, w - 2 * profile, profile, holes, 'railTop');
    else frame('C', box(0, y, zB, w - 2 * profile, profile, profile), 'railBottom');
    for (const x of [xL, xR]) frame('X', box(x, y, 0, profile, profile, d - 2 * profile), 'cross');
    if (isTop) for (const hole of holes) for (const x of [hole.x - hole.w / 2, hole.x + hole.w / 2]) frame('H', box(x, y, 0, profile, profile, d - 2 * profile), 'openingFrame');
  }
  const doors = item.config.doorCount ?? (w > 500 ? 2 : 1);
  if (doors > 1) frame('M', box(0, (bottom + top) / 2, zF, profile, top - bottom, profile), 'mullion');
  const drawers = item.config.drawerRatios?.length ?? item.config.drawerCount ?? (item.type === 'drawer_base' ? 3 : item.type === 'cooktop_base' ? 1 : 0);
  if (drawers > 0) {
    const ratios = item.config.drawerRatios?.length === drawers ? item.config.drawerRatios : Array(drawers).fill(1);
    const sum = ratios.reduce((a, b) => a + b, 0);
    let y = top;
    ratios.forEach((r, i) => { y -= (top - bottom) * r / sum; frame(`D${i + 1}`, box(0, y, zF, w - 2 * profile, profile, profile), 'drawerRail'); });
  }
  if (item.type === 'electronic') {
    const s1 = { magiccom: 330, dispenser: 580, oven: 340, shelf: 350 }[item.config.slot1 ?? 'magiccom'];
    frame('S1', box(0, settings.baseHeight + s1, 0, w - 2 * profile, profile, d - 2 * profile), 'slot1');
    if (item.config.slot1Style === 'framed_pocket') frame('S1F', box(0, settings.baseHeight + s1 + profile, zF, w - 2 * profile, profile, profile), 'slot1Frame');
  }
  const tiers = item.config.cabinetTiers ?? [];
  let tierY = bottom;
  for (const tier of tiers.slice(0, -1)) {
    tierY += tier.hMm;
    if (tierY > bottom + profile && tierY < top - profile) frame('T', box(0, tierY, 0, w - 2 * profile, profile, d - 2 * profile), 'tier');
  }
  if (item.type === 'wall' && (item.config.doubleStack || item.config.wallTier2HeightMm || item.config.upperTierHeight)) {
    const split = item.config.wallTier1HeightMm ?? h - (item.config.wallTier2HeightMm ?? item.config.upperTierHeight ?? 350);
    if (split > profile && split < h - profile) frame('T', box(0, split, 0, w - 2 * profile, profile, d - 2 * profile), 'tier');
  }
  const shelves = item.config.shelfCount ?? (item.type === 'wall' && h > 500 ? 1 : 0);
  for (let i = 1; i <= shelves; i++) {
    const sy = bottom + (top - bottom) * i / (shelves + 1);
    frame(`S${i}`, box(0, sy, 0, w - 2 * profile, profile, d - 2 * profile), 'shelf');
  }
}

export function buildCabinetFrameLocal(items: Item[], settings: ProjectSettings, tags?: Record<string, string>, options: CabinetFrameOptions = {}): ProductionPart[] {
  const out: ProductionPart[] = [], n = { value: 0 }, seen = new Set<string>();
  const profile = options.profileMm ?? settings.production.hollowProfileMm ?? PROFILE_DEFAULT;
  for (const item of items) {
    const tag = tags?.[item.id] ?? item.id;
    const panels = buildPapanPanels(item, settings, tag);
    if (item.config.concrete_existing) {
      panelParts(out, item, tag, panels, n, settings);
      continue;
    }
    const hollow = constructionOf(item, settings, options) === 'hollow_acp';
    panelParts(out, item, tag, panels.filter((p) => !hollow || (p.box && p.kind !== 'drawerbox')), n, settings, hollow, profile);
    if (hollow) hollowParts(out, item, tag, settings, n, seen, profile);
  }
  const counts = new Map<string, number>();
  return out.map((part) => {
    const i = counts.get(part.unitId) ?? 0; counts.set(part.unitId, i + 1);
    const code = `${String.fromCharCode(65 + i % 26)}${Math.floor(i / 26) + 1}`;
    return { ...part, code, id: `${part.unitId}-${code}` };
  });
}

export function worldCenter(part: ProductionPart): V3 {
  const p = rot(v(part.box.cx, part.box.cy, part.box.cz), part.transform.rotationY);
  return { x: p.x + part.transform.position.x, y: p.y + part.transform.position.y, z: p.z + part.transform.position.z };
}

export function partEnvelope(part: ProductionPart): { min: V3; max: V3 } {
  const c = worldCenter(part), a = Math.abs(Math.cos(part.transform.rotationY * Math.PI / 180)), b = Math.abs(Math.sin(part.transform.rotationY * Math.PI / 180));
  const sx = part.box.sx * a + part.box.sz * b, sz = part.box.sx * b + part.box.sz * a;
  return { min: { x: c.x - sx / 2, y: c.y - part.box.sy / 2, z: c.z - sz / 2 }, max: { x: c.x + sx / 2, y: c.y + part.box.sy / 2, z: c.z + sz / 2 } };
}

/** Renderer produksi memakai hierarki unit yang sama dengan SceneController: position + rotationY pada parent. */
export function buildProductionPartGroup(parts: ProductionPart[], items: Item[]): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group(), geos = new Map<string, THREE.BoxGeometry>(), mats = new Map<string, THREE.MeshStandardMaterial>();
  const byId = new Map(items.map((item) => [item.id, item]));
  for (const part of parts) {
    let unit = group.children.find((child) => child.userData.unitId === part.unitId) as THREE.Group | undefined;
    if (!unit) {
      unit = new THREE.Group(); unit.userData.unitId = part.unitId;
      unit.position.set(part.transform.position.x, part.transform.position.y, part.transform.position.z);
      unit.rotation.y = part.transform.rotationY * Math.PI / 180;
      group.add(unit);
    }
    const d = part.box, gk = `${d.sx}|${d.sy}|${d.sz}`;
    let geometry = geos.get(gk); if (!geometry) { geometry = new THREE.BoxGeometry(d.sx, d.sy, d.sz); geos.set(gk, geometry); }
    const item = byId.get(part.unitId);
    const front = part.role === 'door' || part.role === 'drawer';
    const color = part.kind === 'bar' ? '#A9A9B2' : (front ? item?.materials.doorColor : item?.materials.bodyColor) ?? '#F2F2F0';
    const mk = `${color}|${part.kind}`;
    let material = mats.get(mk); if (!material) { material = new THREE.MeshStandardMaterial({ color, metalness: part.kind === 'bar' ? 0.75 : 0.02, roughness: 0.42, transparent: part.kind === 'panel' && part.material === 'acp4', opacity: part.kind === 'panel' && part.material === 'acp4' ? 0.3 : 1 }); mats.set(mk, material); }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(d.cx, d.cy, d.cz);
    mesh.userData.productionPartId = part.id;
    mesh.userData.itemId = part.unitId;
    mesh.userData.partId = part.id;
    mesh.userData.partRole = part.role;
    mesh.userData.prodLayer = part.kind === 'bar' ? 'frame' : part.material === 'acp4' ? 'cladding_acp' : 'panel';
    mesh.userData.isAcp = part.kind === 'panel' && part.material === 'acp4';
    mesh.userData.acpLayer = part.layer;
    mesh.userData.sandwichId = part.sandwichId;
    if (part.layer === 'acp_outer' || part.layer === 'acp_inner') {
      const mate = parts.find((other) => other.sandwichId === part.sandwichId && other.layer === (part.layer === 'acp_outer' ? 'acp_inner' : 'acp_outer'));
      if (mate) {
        const normal = new THREE.Vector3(d.cx - mate.box.cx, d.cy - mate.box.cy, d.cz - mate.box.cz).normalize();
        mesh.userData.acpNormal = normal.multiplyScalar(part.layer === 'acp_outer' ? 1 : -1);
      }
    }
    unit.add(mesh);
  }
  for (const unit of group.children) {
    const bounds = new THREE.Box3();
    for (const child of unit.children as THREE.Mesh<THREE.BoxGeometry>[]) {
      child.geometry.computeBoundingBox();
      bounds.union(child.geometry.boundingBox!.clone().translate(child.position));
    }
    unit.userData.localCenter = bounds.getCenter(new THREE.Vector3());
  }
  return { group, dispose: () => { restoreProductionView(group); geos.forEach((g) => g.dispose()); mats.forEach((m) => m.dispose()); } };
}

/** Terapkan mode produksi tanpa mengubah material bersama yang dipakai mesh lain. */
export function applyProductionView(root: THREE.Object3D, view: ProductionView, explodeMm = 160): void {
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const layer = object.userData.prodLayer;
    if (layer !== 'frame' && layer !== 'cladding_acp' && layer !== 'panel') return;

    if (!object.userData.productionOriginalMaterial) {
      object.userData.productionOriginalMaterial = object.material;
      object.userData.productionOriginalVisibility = object.visible;
      object.userData.productionOriginalPosition = object.position.clone();
      object.userData.productionOriginalRenderOrder = object.renderOrder;
      object.material = Array.isArray(object.material)
        ? object.material.map((material) => material.clone())
        : object.material.clone();
    }

    const showAll = view === 'solid' || view === 'exploded';
      object.visible = object.userData.productionOriginalVisibility && (showAll || layer === 'frame' || (view === 'frame_acp' && layer === 'cladding_acp'));
    object.position.copy(object.userData.productionOriginalPosition);
    if (view === 'exploded') {
      const direction = object.userData.acpNormal as THREE.Vector3 | undefined;
      const origin = object.parent?.userData.localCenter as THREE.Vector3 | undefined;
      const offset = object.position.clone().sub(origin ?? new THREE.Vector3()).normalize();
      object.position.addScaledVector(offset, explodeMm * 0.5);
      if (direction) object.position.addScaledVector(direction, (object.userData.acpLayer === 'acp_outer' ? 1 : -1) * explodeMm);
    }
    if (showAll) {
      object.renderOrder = 0;
      forEachMaterial(object.material, (material) => {
        material.transparent = false;
        material.opacity = 1;
        material.depthWrite = true;
        material.needsUpdate = true;
      });
      return;
    }
    if (layer === 'frame') {
      object.renderOrder = 1;
      forEachMaterial(object.material, (material) => {
        material.transparent = false;
        material.opacity = 1;
        material.depthWrite = true;
        material.needsUpdate = true;
      });
      return;
    }

    object.renderOrder = 2;
    forEachMaterial(object.material, (material) => {
      material.transparent = true;
      material.opacity = 0.28;
      material.depthWrite = false;
      material.needsUpdate = true;
    });
  });
}

/** Pulihkan material sebelum group produksi dibuang atau dipakai di luar mode produksi. */
export function restoreProductionView(root: THREE.Object3D): void {
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || !object.userData.productionOriginalMaterial) return;
    forEachMaterial(object.material, (material) => material.dispose());
    object.material = object.userData.productionOriginalMaterial as THREE.Material | THREE.Material[];
    object.position.copy(object.userData.productionOriginalPosition);
    delete object.userData.productionOriginalPosition;
    object.visible = object.userData.productionForcedHidden
      ? true
      : object.userData.productionOriginalVisibility as boolean;
    object.renderOrder = object.userData.productionOriginalRenderOrder as number;
    delete object.userData.productionOriginalMaterial;
    delete object.userData.productionOriginalVisibility;
    delete object.userData.productionOriginalRenderOrder;
    delete object.userData.productionForcedHidden;
  });
}

function forEachMaterial(material: THREE.Material | THREE.Material[], callback: (material: THREE.Material) => void): void {
  for (const entry of Array.isArray(material) ? material : [material]) callback(entry);
}
