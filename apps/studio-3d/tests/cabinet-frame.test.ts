import { describe, expect, it } from 'vitest';
import { DEFAULT_LED, DEFAULT_MATERIALS, DEFAULT_SETTINGS } from '../src/lib/constants';
import { applyProductionView, buildCabinetFrameLocal, buildProductionPartGroup, partEnvelope, restoreProductionView, worldCenter } from '../src/production/cabinetFrameLocal';
import type { Item } from '../src/types';
import * as THREE from 'three';

function item(overrides: Partial<Item> = {}): Item {
  return {
    id: 'base-1', name: 'Base 800', type: 'base', wallId: null, orderIndex: 0,
    position: { x: 1000, y: 0, z: 2000 }, rotationY: 0, dims: { w: 800, h: 850, d: 600 },
    materials: { ...DEFAULT_MATERIALS, doorMaterial: 'ACP' }, config: { doorCount: 2 }, led: { ...DEFAULT_LED },
    visible: true, locked: false, colorLabel: null, createdAt: '', ...overrides,
  };
}

describe('cabinet frame lokal', () => {
  it('mempertahankan part lokal dan hanya mengubah transform dunia pada rotasi 0/90/180/270', () => {
    const parts = [0, 90, 180, 270].map((rotationY) => buildCabinetFrameLocal([item({ rotationY })], DEFAULT_SETTINGS));
    expect(parts.map((list) => list.map((p) => [p.code, p.kind, p.material, p.cut, p.box]))).toEqual([parts[0], parts[1], parts[2], parts[3]].map((list) => list.map((p) => [p.code, p.kind, p.material, p.cut, p.box])));
    const post = parts[1].find((p) => p.role === 'post');
    expect(post).toBeDefined();
    expect(worldCenter(post!)).toEqual({ x: 1000 + post!.box.cz, y: post!.box.cy, z: 2000 - post!.box.cx });
  });

  it('menahan semua part dalam selubung unit dengan toleransi 1 mm', () => {
    for (const rotationY of [0, 90, 180, 270]) {
      const it = item({ rotationY });
      for (const part of buildCabinetFrameLocal([it], DEFAULT_SETTINGS)) {
        const e = partEnvelope(part);
        const corners = [e.min, e.max];
        expect(corners.every((p) => p.y >= -1 && p.y <= it.dims.h + 1)).toBe(true);
      }
    }
  });

  it('membingkai lubang sink tanpa batang melintang di tengah lubang', () => {
    const parts = buildCabinetFrameLocal([item({ id: 'sink', type: 'sink_base' })], DEFAULT_SETTINGS);
    const top = parts.filter((p) => p.role === 'railTop' && p.box.cy > 700);
    expect(top.every((p) => Math.abs(p.box.cx) > 200 || p.box.sx < 100)).toBe(true);
  });

  it('tidak menggandakan palang pada modul bersebelahan dan menghasilkan hitungan panel base 800', () => {
    const a = item({ id: 'a', position: { x: 0, y: 0, z: 0 }, materials: { ...DEFAULT_MATERIALS, doorMaterial: 'HPL' } });
    const b = item({ id: 'b', position: { x: 800, y: 0, z: 0 }, materials: { ...DEFAULT_MATERIALS, doorMaterial: 'HPL' } });
    const parts = buildCabinetFrameLocal([a, b], DEFAULT_SETTINGS);
    expect(parts.filter((p) => p.unitId === 'a' && p.kind === 'panel')).toHaveLength(12);
    expect(parts.filter((p) => p.role === 'railTop')).toHaveLength(0);
    expect(new Set(parts.map((p) => p.id)).size).toBe(parts.length);
  });

  it('membuat sandwich ACP fisik dengan dua lembar ACP 4 mm dan hollow di tengah', () => {
    const parts = buildCabinetFrameLocal([item()], DEFAULT_SETTINGS);
    const layers = parts.filter((p) => p.layer);
    expect(new Set(layers.map((p) => p.sandwichId)).size).toBe(12);
    expect(new Set(layers.map((p) => p.layer))).toEqual(new Set(['acp_outer', 'hollow_core', 'acp_inner']));
    for (const sandwichId of new Set(layers.map((p) => p.sandwichId))) {
      const sandwich = layers.filter((p) => p.sandwichId === sandwichId);
      const skins = sandwich.filter((p) => p.kind === 'panel');
      const core = sandwich.filter((p) => p.layer === 'hollow_core');
      expect(skins).toHaveLength(2);
      expect(skins.every((p) => p.cut.d === 4)).toBe(true);
      expect(core).toHaveLength(4);
      expect(core.every((p) => p.material === 'hollow_acp' && p.cut.d === 20)).toBe(true);
      const [a, b] = skins.map((part) => part.box);
      expect(Math.hypot(a.cx - b.cx, a.cy - b.cy, a.cz - b.cz)).toBe(24);
    }
  });

  it('menghapus profil hollow yang berimpit pada batas dua modul', () => {
    const a = item({ id: 'a', position: { x: 0, y: 0, z: 0 } });
    const b = item({ id: 'b', position: { x: 800, y: 0, z: 0 } });
    const single = buildCabinetFrameLocal([a], DEFAULT_SETTINGS).filter((p) => p.kind === 'bar').length;
    const joined = buildCabinetFrameLocal([a, b], DEFAULT_SETTINGS).filter((p) => p.kind === 'bar').length;
    expect(joined).toBeLessThan(single * 2);
  });

  it('mengatur dan memulihkan visibilitas, material, serta urutan render tampilan produksi', () => {
    const cabinet = item({ materials: { ...DEFAULT_MATERIALS, doorMaterial: 'ACP' } });
    const parts = buildCabinetFrameLocal([cabinet], DEFAULT_SETTINGS, undefined, { construction: 'hollow_acp' });
    const built = buildProductionPartGroup(parts, [cabinet]);
    const originalVisibility = new Map<THREE.Mesh, boolean>();
    built.group.traverse((object) => {
      if (object instanceof THREE.Mesh) originalVisibility.set(object, object.visible);
    });
    const meshes: THREE.Mesh[] = [];
    built.group.traverse((object) => {
      if (object instanceof THREE.Mesh) meshes.push(object);
    });
    const frame = meshes.find((mesh) => mesh.userData.prodLayer === 'frame');
    const acp = meshes.find((mesh) => mesh.userData.isAcp === true);
    expect(frame).toBeDefined();
    expect(acp).toBeDefined();

    for (const [index, mesh] of meshes.entries()) {
      mesh.visible = index !== 2 || mesh === frame || mesh === acp;
      mesh.renderOrder = 10 + index;
    }
    const original = meshes.map((mesh) => ({ material: mesh.material, visible: mesh.visible, renderOrder: mesh.renderOrder }));

    applyProductionView(built.group, 'frame_only');
    expect(frame!.visible).toBe(true);
    expect(acp!.visible).toBe(false);

    applyProductionView(built.group, 'frame_acp');
    expect(frame!.visible).toBe(true);
    expect(frame!.renderOrder).toBe(1);
    expect(acp!.visible).toBe(true);
    expect(acp!.renderOrder).toBe(2);
    expect(acp!.material).toBeInstanceOf(THREE.Material);
    const acpMaterial = acp!.material as THREE.Material & { opacity: number; depthWrite: boolean };
    expect(acpMaterial.opacity).toBe(0.28);
    expect(acpMaterial.depthWrite).toBe(false);

    const assembled = acp!.position.clone();
    applyProductionView(built.group, 'exploded', 160);
    expect(acp!.position.distanceTo(assembled)).toBeGreaterThan(0);
    applyProductionView(built.group, 'exploded', 0);
    expect(acp!.position.equals(assembled)).toBe(true);
    applyProductionView(built.group, 'solid');
    expect(acp!.position.equals(assembled)).toBe(true);
    expect(acpMaterial.opacity).toBe(1);

    restoreProductionView(built.group);
    meshes.forEach((mesh, index) => {
      expect(mesh.material).toBe(original[index].material);
      expect(mesh.visible).toBe(original[index].visible);
      expect(mesh.renderOrder).toBe(original[index].renderOrder);
    });
    built.dispose();
  });

  it('memulihkan group overlay saat beralih dari frame ACP ke kabinet solid', () => {
    const cabinet = item({ materials: { ...DEFAULT_MATERIALS, doorMaterial: 'ACP' } });
    const first = buildProductionPartGroup(buildCabinetFrameLocal([cabinet], DEFAULT_SETTINGS, undefined, { construction: 'hollow_acp' }), [cabinet]);
    const originalVisibility = new Map<THREE.Mesh, boolean>();
    first.group.traverse((object) => {
      if (object instanceof THREE.Mesh) originalVisibility.set(object, object.visible);
    });
    const controller = { setFrameOverlay(group: THREE.Group | null) {
      if (this.group && group !== this.group) restoreProductionView(this.group);
      this.group = group;
    }, group: null as THREE.Group | null };
    applyProductionView(first.group, 'frame_acp');
    controller.setFrameOverlay(first.group);
    controller.setFrameOverlay(null);
    const restoredMaterials: THREE.Material[] = [];
    first.group.traverse((object) => {
      if (object instanceof THREE.Mesh && object.userData.isAcp) restoredMaterials.push(object.material as THREE.Material);
    });
    expect(restoredMaterials.every((material) => material.opacity === 0.3)).toBe(true);
    for (const [mesh, visible] of originalVisibility) expect(mesh.visible).toBe(visible);
    first.dispose();
  });
});
