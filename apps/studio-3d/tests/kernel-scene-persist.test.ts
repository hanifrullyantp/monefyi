import { beforeEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { useStore } from '../src/store';
import { fromProjectData, toProjectData } from '../src/projectdoc/adapter';
import { sceneToRootGroup } from '../src/kernel/threeBridge';
import type { FroyekSceneV2 } from '../src/kernel/scene';
import type { ProjectData } from '../src/types';

function makeScene(name: string, size: [number, number, number] = [1, 1, 1], withLight = false): FroyekSceneV2 {
  return {
    version: '2.0',
    name,
    units: 'm',
    materials: { beton: { baseColor: '#cccccc', roughness: 0.8, metalness: 0, opacity: 1, texture: 'concrete' } },
    nodes: [{ id: 'balok', type: 'box', at: [0, 0.5, 0], rotation: [0, 0, 0], scale: [1, 1, 1], material: 'beton', size, modifiers: [] }],
    booleans: [],
    lights: withLight ? [{ id: 'lampu', type: 'point', at: [0, 2, 0], intensity: 800, color: '#ffffff' }] : [],
    sections: [],
  };
}

describe('Persistensi kernel V2 di store & proyek', () => {
  beforeEach(() => {
    useStore.getState().newProject('Uji Kernel');
    useStore.setState({ kernelScene: null, kernelPast: [], kernelFuture: [], dirty: false });
  });

  it('setKernelScene menyimpan adegan, undo/redo, dan history:false tidak menumpuk undo', () => {
    const a = makeScene('A');
    const b = makeScene('B');
    useStore.getState().setKernelScene(a);
    expect(useStore.getState().kernelScene?.name).toBe('A');
    expect(useStore.getState().kernelPast).toHaveLength(1);

    useStore.getState().setKernelScene(b);
    expect(useStore.getState().kernelScene?.name).toBe('B');
    expect(useStore.getState().kernelPast).toHaveLength(2);

    useStore.getState().undoKernelScene();
    expect(useStore.getState().kernelScene?.name).toBe('A');
    useStore.getState().redoKernelScene();
    expect(useStore.getState().kernelScene?.name).toBe('B');

    useStore.getState().undoKernelScene();
    useStore.getState().undoKernelScene();
    expect(useStore.getState().kernelScene).toBeNull();
    useStore.getState().redoKernelScene();
    expect(useStore.getState().kernelScene?.name).toBe('A');

    const pastBefore = useStore.getState().kernelPast.length;
    useStore.getState().setKernelScene(b, { history: false });
    expect(useStore.getState().kernelPast).toHaveLength(pastBefore);
    expect(useStore.getState().kernelScene?.name).toBe('B');
  });

  it('toProjectData memuat kernelScene dan loadProject memulihkannya; data rusak diabaikan', () => {
    const scene = makeScene('Rumah Uji');
    useStore.getState().setKernelScene(scene);
    const data = useStore.getState().toProjectData();
    expect(data.kernelScene?.name).toBe('Rumah Uji');

    useStore.getState().newProject('Lain');
    expect(useStore.getState().kernelScene).toBeNull();
    useStore.getState().loadProject(data);
    expect(useStore.getState().kernelScene?.name).toBe('Rumah Uji');
    expect(useStore.getState().kernelPast).toEqual([]);
    expect(useStore.getState().kernelFuture).toEqual([]);

    const broken = { ...data, kernelScene: { version: '1.0', nodes: 'rusak' } } as unknown as ProjectData;
    useStore.getState().loadProject(broken);
    expect(useStore.getState().kernelScene).toBeNull();
  });

  it('adapter ProjectDoc mempertahankan kernelScene saat bolak-balik', () => {
    const scene = makeScene('Adapter');
    const data: ProjectData = { ...useStore.getState().toProjectData(), kernelScene: scene };
    const back = toProjectData(fromProjectData(data));
    expect(back.kernelScene?.name).toBe('Adapter');
    expect(back.kernelScene?.nodes[0]).toMatchObject({ id: 'balok', type: 'box', size: [1, 1, 1] });
  });

  it('sceneToRootGroup membungkus group kernel dengan skala 1000 dan menolak adegan kosong/error', () => {
    const g = sceneToRootGroup(makeScene('Utama', [2, 1, 1], true), { includeLights: false });
    expect(g).not.toBeNull();
    expect(g!.scale.x).toBe(1000);
    let meshes = 0;
    let lights = 0;
    g!.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes++; if ((o as THREE.Light).isLight) lights++; });
    expect(meshes).toBeGreaterThan(0);
    expect(lights).toBe(0);

    const withLight = sceneToRootGroup(makeScene('Lampu', [1, 1, 1], true));
    let lightCount = 0;
    withLight!.traverse((o) => { if ((o as THREE.Light).isLight) lightCount++; });
    expect(lightCount).toBe(1);

    expect(sceneToRootGroup({ ...makeScene('Kosong'), nodes: [] })).toBeNull();
    expect(sceneToRootGroup({ ...makeScene('Rusak'), nodes: [{ id: 'x', type: 'box' } as never] })).toBeNull();
  });
});
