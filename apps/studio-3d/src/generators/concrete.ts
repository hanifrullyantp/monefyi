import * as THREE from 'three';
import type { Item } from '../types';
import { buildKitchenConcrete } from '../production/kitchenConcrete';
import { boxMin, cyl, type MatCache } from './common';

export function addKitchenConcrete(group: THREE.Group, item: Item, cache: MatCache, offsetX = 0, offsetZ = 0) {
  const concrete = buildKitchenConcrete(item);
  if (!concrete) return;
  const showRebar = item.config.concrete_existing?.cast?.showRebar;
  const material = cache.get('#A5A29B', { roughness: 0.86 });
  const parts = new THREE.Group();
  parts.position.set(offsetX, 0, offsetZ);
  group.add(parts);
  for (const block of [...concrete.slab, ...concrete.partitions]) {
    if (block.h <= 0) continue;
    const mesh = boxMin(block.w, block.h, block.d, material, block.x, block.y, block.z);
    if (showRebar) {
      mesh.visible = false;
      const outline = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), new THREE.LineBasicMaterial({ color: '#A5A29B' }));
      outline.position.copy(mesh.position);
      parts.add(outline);
    }
    parts.add(mesh);
  }
  if (!showRebar) return concrete;
  const steel = cache.get('#6F4639', { roughness: 0.6, metalness: 0.35 });
  const vertical = new THREE.Vector3(0, 1, 0);
  for (const { from, to, diameterMm } of concrete.rebar) {
    const direction = new THREE.Vector3(to.x - from.x, to.y - from.y, to.z - from.z);
    const rod = cyl(diameterMm / 2, diameterMm / 2, direction.length(), steel, (from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2, 8);
    rod.quaternion.setFromUnitVectors(vertical, direction.normalize());
    parts.add(rod);
  }
  return concrete;
}
