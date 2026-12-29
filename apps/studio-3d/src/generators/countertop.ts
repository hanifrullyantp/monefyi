// 3D Intero — Countertop kontinu per dinding + backsplash
import * as THREE from 'three';
import type { CountertopType, Item, ProjectSettings, Wall } from '../types';
import { COUNTERTOP_TYPES, countertopSwatch } from '../lib/constants';
import { type MatCache, box, marbleTexture, speckleTexture, tileTexture, woodTexture } from './common';
import { offsetOnWall, placeOnWall, rowOf } from '../engine/walls';

const customTextures = new Map<string, THREE.Texture>();
function imageTexture(dataUrl: string): THREE.Texture {
  let texture = customTextures.get(dataUrl);
  if (!texture) {
    // TextureLoader constructs an ImageLoader that accesses document in Node.
    // Keep the normal browser path, but represent the source without loading in
    // non-DOM environments (Vitest/server rendering).
    texture = typeof document === 'undefined'
      ? new THREE.Texture()
      : new THREE.TextureLoader().load(dataUrl);
    if (typeof document === 'undefined') texture.userData.dataUrl = dataUrl;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(2, 2);
    customTextures.set(dataUrl, texture);
  }
  return texture;
}

export function countertopMaterial(cache: MatCache, type: CountertopType, color?: string | null, textureDataUrl?: string, finishType: ProjectSettings['countertop']['finishType'] = 'marble_granite'): THREE.MeshStandardMaterial {
  const spec = COUNTERTOP_TYPES[type] ?? COUNTERTOP_TYPES.granit_hitam;
  const base = countertopSwatch(type, color);
  const map = textureDataUrl ? imageTexture(textureDataUrl) : finishType === 'ceramic' ? tileTexture(base) : finishType === 'plain' ? null : spec.vein ? marbleTexture(base, spec.vein) : spec.speckle ? speckleTexture(base) : spec.wood ? woodTexture(base) : null;
  return cache.get(map ? '#FFFFFF' : base, { roughness: spec.roughness, metalness: spec.metalness, map });
}
export function backsplashMaterial(cache: MatCache, color: string, textureDataUrl?: string, finishType: ProjectSettings['countertop']['backsplashType'] = 'ceramic') {
  const map = textureDataUrl ? imageTexture(textureDataUrl) : finishType === 'ceramic' ? tileTexture(color) : null;
  return cache.get(map ? '#FFFFFF' : color, { roughness: finishType === 'marble_granite' ? 0.2 : 0.5, metalness: 0.02, map });
}

export const COUNTERTOP_TYPES_ELIGIBLE = new Set(['base', 'sink_base', 'cooktop_base', 'drawer_base', 'dishwasher']);

export interface CountertopCutout { start: number; end: number; depth: number }
export interface CountertopRun { wall: Wall; start: number; end: number; depth: number; cutouts?: CountertopCutout[] }

export function computeCountertopRuns(items: Item[], walls: Wall[]): CountertopRun[] {
  const runs: CountertopRun[] = [];
  for (const wall of walls) {
    const sinkItems = items.filter((item) => item.type === 'sink_base' && item.wallId === wall.id);
    const segs = items
      .filter((i) => i.wallId === wall.id && i.visible && !i.config.concrete_existing && rowOf(i) === 'base' && COUNTERTOP_TYPES_ELIGIBLE.has(i.type))
      .map((i) => { const c = offsetOnWall(wall, i.position.x, i.position.z); return { start: c - i.dims.w / 2, end: c + i.dims.w / 2, depth: i.dims.d }; })
      .sort((a, b) => a.start - b.start);
    let cur: CountertopRun | null = null;
    for (const s of segs) {
      if (cur && s.start - cur.end < 5) { cur.end = Math.max(cur.end, s.end); cur.depth = Math.max(cur.depth, s.depth); }
      else { cur = { wall, start: s.start, end: s.end, depth: s.depth, cutouts: [] }; runs.push(cur); }
    }
    for (const sink of sinkItems) {
      const center = offsetOnWall(wall, sink.position.x, sink.position.z);
      const run = runs.find((candidate) => candidate.wall.id === wall.id && center >= candidate.start && center <= candidate.end);
      if (run) {
        const width = Math.min(sink.dims.w - 120, 680);
        run.cutouts?.push({ start: center - width / 2, end: center + width / 2, depth: Math.min(sink.dims.d - 100, 520) });
      }
    }
  }
  return runs;
}

function bsHeight(settings: ProjectSettings) {
  const ct = settings.countertop;
  if (!ct.backsplash) return 0;
  // backsplashAuto: tinggi otomatis = wallGap (celah antara meja & kabinet atas).
  // !backsplashAuto: ikuti ct.backsplashHeight (600/700/800mm) agar menyentuh dasar kabinet atas
  // tanpa menabrak — bukan rumus turunan baseHeight yang bisa salah bila wallGap berubah.
  if (ct.backsplashAuto) return Math.max(100, settings.wallGap);
  return ct.backsplashHeight;
}
export function genCountertopRun(run: CountertopRun, settings: ProjectSettings, cache: MatCache): THREE.Group {
  const ct = settings.countertop;
  const bsH = bsHeight(settings);
  const L = run.end - run.start;
  const depth = run.depth + ct.overhang;
  const g = new THREE.Group();
  const p = placeOnWall(run.wall, run.start, L, depth);
  g.position.set(p.x, 0, p.z); g.rotation.y = (p.rotationY * Math.PI) / 180;
  const slabMaterial = countertopMaterial(cache, ct.type, ct.color, ct.textureDataUrl, ct.finishType);
  const cutouts = [...(run.cutouts ?? [])].sort((a, b) => a.start - b.start);
  let cursor = 0;
  // Permukaan ATAS meja tepat di Y = settings.baseHeight (850mm): posisi Y pusat slab diturunkan
  // ke baseHeight - thickness/2 (bukan + thickness/2) agar rata tanpa patahan dengan slab
  // Corner Base L dan menempel rapat di atas karkas bawah.
  const slabY = settings.baseHeight - ct.thickness / 2;
  for (const cutout of cutouts) {
    const cutStart = Math.max(0, cutout.start - run.start), cutEnd = Math.min(L, cutout.end - run.start);
    if (cutStart > cursor) {
      const slab = box(cutStart - cursor, ct.thickness, depth, slabMaterial, (cursor + cutStart) / 2 - L / 2, slabY, 0);
      slab.userData.isCountertop = true;
      g.add(slab);
    }
    cursor = Math.max(cursor, cutEnd);
  }
  if (cursor < L) {
    const slab = box(L - cursor, ct.thickness, depth, slabMaterial, (cursor + L) / 2 - L / 2, slabY, 0);
    slab.userData.isCountertop = true;
    g.add(slab);
  }
  for (const cutout of cutouts) {
    const cutStart = Math.max(run.start, cutout.start), cutEnd = Math.min(run.end, cutout.end);
    const well = box(cutEnd - cutStart, 8, cutout.depth, cache.get('#111827', { roughness: 0.4 }), (cutStart + cutEnd) / 2 - run.start - L / 2, settings.baseHeight - ct.thickness - 4, -Math.max(0, depth - cutout.depth) / 2);
    well.userData.isSinkCutout = true; g.add(well);
  }
  // tepi depan sedikit lebih gelap (edge profile)
  if (bsH > 0) {
    // Backsplash mulai tepat dari Y = settings.baseHeight (permukaan atas meja), bukan dari
    // baseHeight + thickness, agar tidak ada celah dengan permukaan meja yang sudah diturunkan.
    const bs = box(L, bsH, 10, backsplashMaterial(cache, ct.backsplashColor, ct.backsplashTextureDataUrl, ct.backsplashType), 0, settings.baseHeight + bsH / 2, -depth / 2 + 5);
    bs.userData.isBacksplash = true;
    bs.castShadow = false; g.add(bs);
  }
  g.userData.isCountertop = true;
  return g;
}
