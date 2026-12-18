import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { parseStudioDocument } from '../src/lib/persistence';
import { compileFroyekFurnitureToProjectData } from '../src/mcp/froyekFurnitureCompiler';
import { buildItem, type GenCtx } from '../src/generators';
import { MatCache } from '../src/generators/common';
import { DEFAULT_SETTINGS } from '../src/lib/constants';
import type { Item } from '../src/types';

const LEMARI_1 = {
  schemaVersion: 'FroyekFurnitureV1',
  units: [
    {
      id: 'lemari-1',
      kind: 'lemari',
      label: 'Lemari 1',
      lengthM: 3.03,
      heightM: 3.0,
      depthM: 0.65,
      xM: 0,
      zM: 0,
      rotationDeg: 0,
      tiers: [
        { hM: 0.9, door: 'sliding', doorCount: 2, shelves: 1 },
        { hM: 2.1, door: 'sliding', doorCount: 2, shelves: 2 },
      ],
      bays: 2,
      accentBand: { enabled: true },
    },
    {
      id: 'lemari-2',
      kind: 'lemari',
      label: 'Lemari 2',
      lengthM: 3.6,
      heightM: 0.84,
      depthM: 0.4,
      xM: 3.03,
      zM: 0,
      rotationDeg: 0,
      tiers: [{ hM: 0.84, door: 'sliding', doorCount: 4, shelves: 1 }],
      bays: 1,
      accentBand: { enabled: true },
    },
  ],
};

function ctx(): GenCtx {
  return { cache: new MatCache(), settings: { ...DEFAULT_SETTINGS }, items: [], walls: [] };
}

function compiled(json: unknown): Item[] {
  const project = compileFroyekFurnitureToProjectData(JSON.parse(JSON.stringify(json)));
  return project.cabinets as Item[];
}

function meshesByTag(group: THREE.Object3D): Map<string, THREE.Object3D[]> {
  const map = new Map<string, THREE.Object3D[]>();
  group.traverse((o) => {
    const tag = (o.userData as { tag?: string }).tag;
    if (!tag) return;
    const list = map.get(tag) ?? [];
    list.push(o);
    map.set(tag, list);
  });
  return map;
}

describe('Impor FroyekFurnitureV1 murni -> buildItem (jalur interior cabinets.ts)', () => {
  it('Lemari 1 & 2 menghasilkan parametric-cabinet dengan tinggi tepat 3000/840 mm, sabuk stainless, dan anims pintu geser', () => {
    const doc = parseStudioDocument(JSON.stringify(LEMARI_1), 'lemari.json');
    expect(doc).not.toBeNull();
    const items = compiled(LEMARI_1);
    expect(items.length).toBe(2);
    for (const [idx, expectedH] of [[0, 3000], [1, 840]] as const) {
      const built = buildItem(items[idx], ctx());
      const tags = meshesByTag(built.group);

      // Tinggi total puncak = plinth + tier ter-scale (+ crown bila >= 2400): tepat hMm
      built.group.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(built.group);
      expect(bb.max.y - bb.min.y).toBeCloseTo(expectedH, 5);
      const tagsList = [...tags.keys()];
      expect(tagsList).toContain('accent-band-front');
      expect(tagsList).toContain('accent-band-side-l');
      expect(tagsList).toContain('accent-band-side-r');
      const slidingAnims = built.animatables.filter((a) => (a.obj.userData as { tag?: string }).tag === 'door-sliding');
      expect(slidingAnims.length).toBeGreaterThan(0);
    }
  });

  it('Pintu geser terbuka: kedua panel satu bay menumpuk di sisi yang sama (bukan bertukar tempat)', async () => {
    // Gunakan builder langsung dengan bay 2-panel dan isOpen
    const { buildParametricCabinet } = await import('../src/generators/parametricCabinet');
    const provider = {
      wood: (c: string, g: string | null) => new THREE.MeshStandardMaterial({ color: c }),
      matte: (c: string) => new THREE.MeshStandardMaterial({ color: c }),
      metal: (c: string) => new THREE.MeshStandardMaterial({ color: c }),
      emissive: (c: string) => new THREE.MeshStandardMaterial({ color: c }),
      glass: (c: string) => new THREE.MeshStandardMaterial({ color: c }),
    };
    const mk = (open: boolean) => {
      const g = buildParametricCabinet(provider, {
        wMm: 1500,
        hMm: 2400,
        dMm: 600,
        baseColor: '#A97B56',
        spec: {
          tiers: [{ hM: 2.4, door: 'sliding', doorCount: 4, shelves: 1 }],
          bays: 2,
          boardM: 0.018,
          plinthM: 0.08,
          handleless: true,
          grainDirection: 'vertical',
          interiorColor: '#F5F5F3',
          accentBand: { enabled: true, color: '#C7CCD1', heightM: 0.065, wrapSides: true, metalness: 0.92, roughness: 0.12 },
          shelfSupport: 'l_bracket_white',
        },
        isOpen: open,
      });
      const xs: number[] = [];
      g.traverse((o) => {
        if ((o.userData as { tag?: string }).tag === 'door-sliding') xs.push(o.position.x);
      });
      return xs;
    };
    const closed = mk(false);
    const open = mk(true);
    expect(closed.length).toBe(4);
    // Bay kiri: panel 0 & 1; saat terbuka keduanya menumpuk di sisi kanan bay
    expect(Math.abs(open[0] - open[1])).toBeLessThan(5);
    // Bay kanan: panel 2 & 3 menumpuk di sisi kiri bay
    expect(Math.abs(open[2] - open[3])).toBeLessThan(5);
    // Dan tertutup tetap rata menutup bay
    expect(closed[0]).not.toBeCloseTo(closed[1], 2);
  });
});
