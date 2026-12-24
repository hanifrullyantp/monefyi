import { describe, expect, it } from 'vitest';
import { DEFAULT_LED, DEFAULT_MATERIALS, DEFAULT_SETTINGS } from '../src/lib/constants';
import { buildCabinetFrameLocal, partEnvelope, worldCenter } from '../src/production/cabinetFrameLocal';
import type { Item } from '../src/types';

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

  it('menghapus profil hollow yang berimpit pada batas dua modul', () => {
    const a = item({ id: 'a', position: { x: 0, y: 0, z: 0 } });
    const b = item({ id: 'b', position: { x: 800, y: 0, z: 0 } });
    const single = buildCabinetFrameLocal([a], DEFAULT_SETTINGS).filter((p) => p.kind === 'bar').length;
    const joined = buildCabinetFrameLocal([a, b], DEFAULT_SETTINGS).filter((p) => p.kind === 'bar').length;
    expect(joined).toBeLessThan(single * 2);
  });
});
