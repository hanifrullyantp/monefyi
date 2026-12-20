import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { formatVcbMeters, parseVcbDimensionInput } from '../src/lib/vcb';
import { useStore } from '../src/store';
import type { Item } from '../src/types';
import { addArchitecturalCreaseLines, disposeCreaseLines } from '../src/three/creaseEdges';
import { buildParametricCabinet } from '../src/generators/parametricCabinet';

function matProvider() {
  return {
    wood: (c: string, _g: string | null) => new THREE.MeshStandardMaterial({ color: c }),
    matte: (c: string) => new THREE.MeshStandardMaterial({ color: c }),
    metal: (c: string) => new THREE.MeshStandardMaterial({ color: c }),
    emissive: (c: string) => new THREE.MeshStandardMaterial({ color: c }),
    glass: (c: string) => new THREE.MeshStandardMaterial({ color: c }),
  };
}

describe('SketchUp VCB parser', () => {
  it('menerima format meter 3 nilai, 2 nilai, mm, dan cm', () => {
    expect(parseVcbDimensionInput('3.03, 0.65, 3.0')).toEqual({ wMm: 3030, hMm: 650, dMm: 3000 });
    expect(parseVcbDimensionInput('3.2 x 0.6')).toEqual({ wMm: 3200, hMm: 600, dMm: null });
    expect(parseVcbDimensionInput('3200x600x2800mm')).toEqual({ wMm: 3200, hMm: 600, dMm: 2800 });
    expect(parseVcbDimensionInput('240cm')).toEqual({ wMm: 2400, hMm: null, dMm: null });
  });

  it('menolak input kosong atau tidak valid', () => {
    expect(parseVcbDimensionInput('')).toBeNull();
    expect(parseVcbDimensionInput('abc')).toBeNull();
    expect(parseVcbDimensionInput('3,2,xyz')).toBeNull();
  });

  it('formatVcbMeters round-trip ke parser', () => {
    const s = formatVcbMeters(3030, 650, 3000);
    expect(s).toBe('3.03, 0.65, 3');
    expect(parseVcbDimensionInput(s)).toEqual({ wMm: 3030, hMm: 650, dMm: 3000 });
  });
});

describe('VCB memperbarui dimensi kabinet & tercatat di history Undo', () => {
  it('patchItem mengubah dims item lalu undo mengembalikan ukuran semula', () => {
    const base = {
      id: 'vcb-item-1', type: 'base', name: 'Kabinet VCB', dims: { w: 1500, h: 2400, d: 600 },
      materials: {}, position: { x: 0, y: 0, z: 0 }, rotationY: 0, config: {}, visible: true, locked: false,
    } as unknown as Item;
    useStore.setState({ designDomain: 'interior', items: [base], past: [], future: [], selectedIds: ['vcb-item-1'] });

    const parsed = parseVcbDimensionInput('3.2, 0.6, 2.8')!;
    useStore.getState().patchItem('vcb-item-1', { dims: { w: parsed.wMm, h: parsed.hMm ?? 0, d: parsed.dMm ?? 0 } });
    expect(useStore.getState().items[0].dims).toEqual({ w: 3200, h: 600, d: 2800 });
    expect(useStore.getState().past.length).toBe(1);

    useStore.getState().undo();
    expect(useStore.getState().items[0].dims).toEqual({ w: 1500, h: 2400, d: 600 });
  });
});

describe('Architectural crease lines', () => {
  it('menambahkan LineSegments EdgesGeometry pada kabinet parametrik dan dispose() membersihkan memori', () => {
    const g = buildParametricCabinet(matProvider() as never, {
      wMm: 1500, hMm: 2400, dMm: 600, baseColor: '#A97B56',
      spec: {
        tiers: [{ hM: 2.4, door: 'sliding', doorCount: 4, shelves: 1 }],
        bays: 2, boardM: 0.018, plinthM: 0.08, handleless: true, grainDirection: 'vertical',
        interiorColor: '#F5F5F3',
        accentBand: { enabled: true, color: '#C7CCD1', heightM: 0.065, wrapSides: true, metalness: 0.92, roughness: 0.12 },
        shelfSupport: 'l_bracket_white',
      },
      isOpen: false,
    } as never);
    const creases: THREE.LineSegments[] = [];
    g.traverse((o) => { if ((o as THREE.LineSegments).isLineSegments && o.userData?.crease) creases.push(o as THREE.LineSegments); });
    expect(creases.length).toBeGreaterThan(0);

    const spyGeos: Array<{ disposed: boolean }> = creases.map((c) => {
      const probe = { disposed: false };
      c.geometry.addEventListener('dispose', () => { probe.disposed = true; });
      return probe;
    });
    const removed = disposeCreaseLines(g);
    expect(removed).toBe(creases.length);
    expect(spyGeos.every((p) => p.disposed)).toBe(true);
    let remaining = 0;
    g.traverse((o) => { if ((o as THREE.LineSegments).isLineSegments && o.userData?.crease) remaining++; });
    expect(remaining).toBe(0);
  });

  it('helper mandiri menambahkan tepat satu crease dan tidak ikut raycast', () => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), new THREE.MeshBasicMaterial());
    const lines = addArchitecturalCreaseLines(mesh);
    expect(mesh.children).toContain(lines);
    expect(lines.raycast(new THREE.Raycaster(), [])).toBeUndefined();
    expect(disposeCreaseLines(mesh)).toBe(1);
  });
});
