import { beforeEach, describe, expect, it } from 'vitest';
import {
  aiDesignInputSchema,
  compileDesignJsonToHouseScene,
  MCP_EXAMPLE_DESIGNS,
} from '../src/mcp/designSchema';
import { useStore } from '../src/store';
import { buildHouseArchitectureGroup } from '../src/architecture/meshes';
import { buildArchitectureSyncKey } from '../src/three/SceneController';
import {
  inspectImportJson,
  shouldRevealFurnitureForImport,
} from '../src/components/architecture/ImportJsonModal';
import type { HouseSceneV1 } from '../src/architecture/contract';

function doorMeshes(scene: HouseSceneV1, openIds: string[]) {
  const built = buildHouseArchitectureGroup(scene, { openFurnitureIds: openIds });
  const doors: { w: number; x: number; y: number }[] = [];
  built.group.traverse((o) => {
    const mesh = o as unknown as {
      isMesh?: boolean;
      geometry?: { parameters?: { width?: number; depth?: number; height?: number } };
      position: { x: number; y: number };
    };
    const p = mesh.geometry?.parameters;
    if (mesh.isMesh && p && p.depth === 18 && (p.width ?? 0) > 300) {
      doors.push({ w: p.width ?? 0, x: mesh.position.x, y: mesh.position.y });
    }
  });
  const worldPositions: number[] = [];
  built.group.updateMatrixWorld(true);
  built.group.traverse((o) => {
    const m = o as unknown as { isMesh?: boolean; matrixWorld?: { elements: number[] } };
    if (m.isMesh && m.matrixWorld) worldPositions.push(m.matrixWorld.elements[12], m.matrixWorld.elements[13], m.matrixWorld.elements[14]);
  });
  built.dispose();
  return { doors, worldPositions };
}

function withCabinet(cabinetSpec: unknown) {
  const base = structuredClone(MCP_EXAMPLE_DESIGNS[0].json) as Record<string, unknown>;
  return {
    ...base,
    furniture: [
      {
        id: 'kb-1',
        level: 0,
        roomId: null,
        kind: 'lemari_pakaian',
        label: 'Kabinet Dapur',
        xM: 2,
        zM: 2,
        wM: 1.6,
        hM: 2.2,
        dM: 0.6,
        rotationDeg: 0,
        color: '#D9D4CA',
        cabinetSpec,
      },
    ],
  };
}

describe('FroyekFurnitureV1 — cabinetSpec (partial override)', () => {
  it('melengkapi field tier/spesifikasi yang tidak dikirim dengan default (sliding handleless, interior putih, sabuk stainless aktif)', () => {
    const parsed = aiDesignInputSchema.parse(
      withCabinet({
        tiers: [{ hM: 0.9 }, { hM: 0.7, shelves: 2, door: 'swing' }],
        accentBand: { color: '#AAB1B8' },
      }),
    );
    const scene = compileDesignJsonToHouseScene(parsed);
    expect(scene.furniture[0].cabinetSpec).toEqual({
      tiers: [
        { hM: 0.9, door: 'sliding', doorCount: 2, shelves: 1 },
        { hM: 0.7, door: 'swing', doorCount: 2, shelves: 2 },
      ],
      bays: 1,
      boardM: 0.018,
      plinthM: 0.08,
      crownMolding: false,
      handleless: true,
      grainDirection: 'vertical',
      interiorColor: '#F5F5F3',
      accentBand: { enabled: true, color: '#AAB1B8', heightM: 0.065, wrapSides: true, metalness: 0.96, roughness: 0.06 },
      shelfSupport: 'l_bracket_white',
    });
  });

  it('menolak tier tidak valid, pintu tak dikenal, dan field liar', () => {
    expect(() => aiDesignInputSchema.parse(withCabinet({ tiers: [{ hM: 0 }] }))).toThrow();
    expect(() => aiDesignInputSchema.parse(withCabinet({ tiers: [{ hM: 0.5, door: 'lipat' }] }))).toThrow();
    expect(() => aiDesignInputSchema.parse(withCabinet({ tiers: [{ hM: 0.5 }], foo: 1 }))).toThrow();
    expect(() => aiDesignInputSchema.parse(withCabinet({ prow: 1 }))).toThrow();
  });

  it('toggleAllCabinetDoors membuka lalu menutup pintu geser semua kabinet', () => {
    const scene = compileDesignJsonToHouseScene(
      aiDesignInputSchema.parse(withCabinet({ tiers: [{ hM: 0.9 }] })),
    );
    useStore.setState({ houseScene: scene, openCabinetIds: [] });
    useStore.getState().toggleAllCabinetDoors();
    expect(useStore.getState().openCabinetIds).toContain('kb-1');
    useStore.getState().toggleAllCabinetDoors();
    expect(useStore.getState().openCabinetIds).toEqual([]);
  });

  it('mengimpor dua JSON berbeda secara berurutan menghasilkan houseScene dan mesh 3D yang berbeda', () => {
    const jsonA = JSON.stringify(withCabinet({ tiers: [{ hM: 0.9 }] }));
    const second = withCabinet({ tiers: [{ hM: 0.9 }] });
    second.furniture = [{ ...(second.furniture as Record<string, unknown>[])[0], id: 'kb-2', xM: 4.5, label: 'Kabinet Kedua' }];
    const jsonB = JSON.stringify(second);

    const resA = inspectImportJson(jsonA);
    const resB = inspectImportJson(jsonB);
    expect(resA?.valid).toBe(true);
    expect(resB?.valid).toBe(true);
    expect(resA?.opened?.kind).toBe('house_scene');
    expect(resB?.opened?.kind).toBe('house_scene');
    const sceneA = (resA!.opened as { kind: 'house_scene'; scene: HouseSceneV1 }).scene;
    const sceneB = (resB!.opened as { kind: 'house_scene'; scene: HouseSceneV1 }).scene;
    expect(sceneA).not.toEqual(sceneB);
    expect(sceneA.furniture[0].id).toBe('kb-1');
    expect(sceneB.furniture[0].id).toBe('kb-2');
    expect(shouldRevealFurnitureForImport(jsonA, resA!.opened)).toBe(true);
    expect(shouldRevealFurnitureForImport(jsonB, resB!.opened)).toBe(true);

    const viewA = doorMeshes(sceneA, []);
    const viewB = doorMeshes(sceneB, []);
    expect(viewA.worldPositions.length).toBeGreaterThan(0);
    expect(viewA.worldPositions).not.toEqual(viewB.worldPositions);
  });

  it('toggleAllCabinetDoors mengubah archKey dan membangun ulang posisi pintu geser dalam batas karkas', () => {
    const scene = compileDesignJsonToHouseScene(
      aiDesignInputSchema.parse(withCabinet({ tiers: [{ hM: 0.9 }] })),
    );
    useStore.setState({ houseScene: scene, openCabinetIds: [] });
    const before = useStore.getState().openCabinetIds;
    useStore.getState().toggleAllCabinetDoors();
    const after = useStore.getState().openCabinetIds;
    expect(after).toContain('kb-1');
    expect(after.length).toBeGreaterThan(before.length);

    const keyClosed = buildArchitectureSyncKey(scene, { openFurnitureIds: before }, false, 'siang');
    const keyOpen = buildArchitectureSyncKey(scene, { openFurnitureIds: after }, false, 'siang');
    expect(keyOpen).not.toBe(keyClosed);

    const closed = doorMeshes(scene, before).doors;
    const opened = doorMeshes(scene, after).doors;
    expect(closed.length).toBeGreaterThan(0);
    expect(opened.length).toBe(closed.length);
    expect(opened.map((d) => d.x)).not.toEqual(closed.map((d) => d.x));
    const w = 1.6 * 1000;
    const panelW = (w - 4 * 3) / 2;
    const maxX = w / 2 - 4 - panelW / 2;
    const minX = -w / 2 + 4 + panelW / 2;
    for (const d of opened) {
      expect(d.x).toBeGreaterThanOrEqual(minX - 1e-6);
      expect(d.x).toBeLessThanOrEqual(maxX + 1e-6);
    }
  });
});
