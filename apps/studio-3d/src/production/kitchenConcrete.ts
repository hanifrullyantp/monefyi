import { CONCRETE_CORNER_DEPTH, concreteCornerOpenings, concreteOpening, concretePostX } from '../lib/concreteExisting';
import type { Item, V3 } from '../types';

export const DEFAULT_CONCRETE_CAST = { rebarDiameterMm: 10, rebarSpacingMm: 150, showRebar: false };

interface Rect { x: number; z: number; w: number; d: number }
interface ConcreteBlock extends Rect { y: number; h: number }
interface Rebar { from: V3; to: V3; diameterMm: number }

export function buildKitchenConcrete(item: Item) {
  const config = item.config.concrete_existing;
  if (!config) return null;
  const { w, d } = item.dims;
  const corner = item.type === 'corner_base' ? concreteCornerOpenings(item) : null;
  const opening = concreteOpening(item);
  const depth = Math.min(w, d, CONCRETE_CORNER_DEPTH);
  const footprint: Rect[] = corner
    ? [{ x: -w / 2, z: -d / 2, w, d: depth }, { x: -w / 2, z: -d / 2 + depth, w: depth, d: d - depth }]
    : [{ x: -w / 2, z: -d / 2, w, d }];
  const cutoutW = item.type === 'sink_base' ? Math.min(w - 160, 760) : Math.min(w - 90, 730);
  const cutoutD = item.type === 'sink_base' ? d - 240 : d - 150;
  const cutout = (item.type === 'sink_base' || item.type === 'cooktop_base') && cutoutW > 0 && cutoutD > 0
    ? { x: -cutoutW / 2, z: -cutoutD / 2 - (item.type === 'sink_base' ? 20 : 0), w: cutoutW, d: cutoutD }
    : null;
  const slabRects = cutout ? [
    { ...footprint[0], w: cutout.x + w / 2 },
    { ...footprint[0], x: cutout.x + cutout.w, w: w / 2 - cutout.x - cutout.w },
    { ...cutout, z: -d / 2, d: cutout.z + d / 2 },
    { ...cutout, z: cutout.z + cutout.d, d: d / 2 - cutout.z - cutout.d },
  ] : footprint;
  const slab = slabRects.filter((rect) => rect.w > 0 && rect.d > 0).map((rect) => ({ ...rect, y: opening.height, h: opening.slabMm }));
  const postRects = corner ? [
    { x: w / 2 - corner.a.post, z: -d / 2, w: corner.a.post, d: depth },
    { x: -w / 2, z: d / 2 - corner.b.post, w: depth, d: corner.b.post },
  ] : opening.postSides.map((side) => ({ x: concretePostX(item, side, opening.post) - opening.post / 2, z: -d / 2, w: opening.post, d }));
  const partitions = postRects.filter((rect) => rect.w > 0 && rect.d > 0 && opening.height > 0).map((rect) => ({ ...rect, y: 0, h: opening.height }));
  const rebar: Rebar[] = [];
  if (config.cast) {
    const diameterMm = Math.min(25, Math.max(6, config.cast.rebarDiameterMm || DEFAULT_CONCRETE_CAST.rebarDiameterMm));
    const spacing = Math.min(400, Math.max(50, config.cast.rebarSpacingMm || DEFAULT_CONCRETE_CAST.rebarSpacingMm));
    const cover = 25 + diameterMm / 2;
    const at = (min: number, max: number) => {
      const count = Math.ceil((max - min) / spacing);
      return count > 0 ? Array.from({ length: count + 1 }, (_, i) => min + i * (max - min) / count) : [];
    };
    const add = (from: V3, to: V3) => { if (from.x !== to.x || from.y !== to.y || from.z !== to.z) rebar.push({ from, to, diameterMm }); };
    for (const rect of footprint) {
      const y = opening.height + opening.slabMm / 2;
      if (opening.slabMm < cover * 2) continue;
      const x0 = rect.x + cover, x1 = rect.x + rect.w - cover;
      const z0 = rect.z + cover, z1 = rect.z + rect.d - cover;
      if (x1 <= x0 || z1 <= z0) continue;
      for (const z of at(z0, z1)) {
        if (cutout && z > cutout.z - cover && z < cutout.z + cutout.d + cover) {
          if (cutout.x - cover > x0) add({ x: x0, y, z }, { x: cutout.x - cover, y, z });
          if (cutout.x + cutout.w + cover < x1) add({ x: cutout.x + cutout.w + cover, y, z }, { x: x1, y, z });
        } else add({ x: x0, y, z }, { x: x1, y, z });
      }
      for (const x of at(x0, x1)) {
        if (cutout && x > cutout.x - cover && x < cutout.x + cutout.w + cover) {
          if (cutout.z - cover > z0) add({ x, y, z: z0 }, { x, y, z: cutout.z - cover });
          if (cutout.z + cutout.d + cover < z1) add({ x, y, z: cutout.z + cutout.d + cover }, { x, y, z: z1 });
        } else add({ x, y, z: z0 }, { x, y, z: z1 });
      }
    }
    for (const post of partitions) {
      if (post.w < cover * 2 || post.d < cover * 2 || post.h < cover) continue;
      for (const x of at(post.x + cover, post.x + post.w - cover)) {
        for (const z of at(post.z + cover, post.z + post.d - cover)) {
          add({ x, y: cover, z }, { x, y: post.h, z });
        }
      }
    }
  }
  const volume = (blocks: ConcreteBlock[]) => blocks.reduce((sum, block) => sum + block.w * block.d * block.h, 0) / 1e9;
  const rebarKg = rebar.reduce((sum, { from, to, diameterMm }) => {
    const lengthMm = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
    return sum + lengthMm * Math.PI * (diameterMm / 2) ** 2 * 7850 / 1e9;
  }, 0);
  return { cutout, slab, partitions, rebar, slabM3: volume(slab), partitionsM3: volume(partitions), rebarKg };
}

export function kitchenConcreteCosts(items: Item[]) {
  const totals = { slab: 0, partitions: 0, rebar: 0 };
  for (const item of items) {
    if (!item.config.concrete_existing?.cast) continue;
    const concrete = buildKitchenConcrete(item);
    if (!concrete) continue;
    totals.slab += concrete.slabM3;
    totals.partitions += concrete.partitionsM3;
    totals.rebar += concrete.rebarKg;
  }
  return [
    { id: 'ct_cast_slab', name: 'Cor beton meja dapur', unit: 'm³', qty: totals.slab, price: 1250000 },
    { id: 'ct_cast_partitions', name: 'Cor sekat beton dapur', unit: 'm³', qty: totals.partitions, price: 1250000 },
    { id: 'ct_cast_rebar', name: 'Besi tulangan meja dan sekat', unit: 'kg', qty: totals.rebar, price: 16500 },
  ];
}
