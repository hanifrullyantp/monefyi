import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createBuildingModel, DEFAULT_SETTINGS, footprintFromPoints } from '../../../modul-rab-arena/src/data/config';
import { SEED_CATALOG } from '../../../modul-rab-arena/src/data/catalog';
import { defaultFacade, defaultSpec } from '../../../modul-rab-arena/src/data/spec';
import type { Project, Pt } from '../../../modul-rab-arena/src/data/types';
import { computeRab } from '../../../modul-rab-arena/src/engine/rab';
import { buildAutoRooms } from '../../../modul-rab-arena/src/geometry/layout';
import { projectToHouseScene } from '../../../modul-rab-arena/src/integration/houseSceneContract';
import { buildStructuralGroup } from '../src/architecture/structuralMeshes3d';
import { setEngineeringLayers } from '../src/architecture/engineeringLayers';

const lFootprint: Pt[] = [
  { x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 3 },
  { x: 4, y: 3 }, { x: 4, y: 7 }, { x: 0, y: 7 },
];

function makeProjectScene() {
  const base = createBuildingModel({ area: 70, floors: 2, bedrooms: 3, bathrooms: 2, foundation: 'footplat' });
  const levels = base.levels.map((level) => ({ ...level, footprint: footprintFromPoints(lFootprint) }));
  const model = { ...base, levels, rooms: buildAutoRooms({ ...base, levels }) };
  const project: Project = {
    id: 'structural-mesh-test', name: 'Structural Mesh Test', createdAt: '2026-12-24T00:00:00.000Z', updatedAt: '2026-12-24T00:00:00.000Z',
    status: 'indikatif', archived: false, location: model.location, model,
    facade: defaultFacade('tropis', 2), spec: defaultSpec({ floors: 2, soil: 'sedang' }),
    scope: { carport: true, canopy: true, balcony: false, secondarySkin: false }, ppnEnabled: true,
    lastSavedAt: '2026-12-24T00:00:00.000Z', stage: 2, answers: [],
  };
  const rab = computeRab({ model, settings: DEFAULT_SETTINGS, catalog: SEED_CATALOG, facade: project.facade, spec: project.spec, scope: project.scope });
  return { project, rab };
}

function isInside(point: { x: number; z: number }, polygon: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if ((a.y > point.z) !== (b.y > point.z) && point.x < ((b.x - a.x) * (point.z - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

describe('structural meshes', () => {
  it('builds one tagged mesh group per graph element and keeps foundations below ground', () => {
    const { project, rab } = makeProjectScene();
    const scene = projectToHouseScene(project, rab);
    const built = buildStructuralGroup(scene);
    expect(built.status).toBe('ok');
    const elements = new Map<string, THREE.Object3D>();
    built.group.traverse((object) => {
      if (typeof object.userData.archId === 'string' && object.userData.archKind) elements.set(object.userData.archId, object);
    });
    const graph = scene.structural!;
    expect([...elements.values()].filter((item) => item.userData.archKind === 'K1' || item.userData.archKind === 'KP')).toHaveLength(graph.columns.length);
    expect([...elements.values()].filter((item) => ['S1', 'B1', 'B2', 'RB', 'latei'].includes(item.userData.archKind))).toHaveLength(graph.beams.length);
    expect([...elements.values()].filter((item) => item.userData.archKind === 'slab_on_grade' || item.userData.archKind === 'structural_slab')).toHaveLength(graph.slabs.length);
    expect([...elements.values()].filter((item) => item.userData.archKind === 'strip_batu_kali' || item.userData.archKind === 'footplat')).toHaveLength(graph.foundations.length);
    expect(graph.columns.every((item) => elements.has(item.id))).toBe(true);
    expect(graph.beams.every((item) => elements.has(item.id))).toBe(true);
    expect(graph.slabs.every((item) => elements.has(item.id))).toBe(true);
    expect(graph.foundations.every((item) => elements.has(item.id))).toBe(true);
    expect([...elements.values()].every((item) => item.userData.archLabel)).toBe(true);
    for (const foundation of graph.foundations) {
      const item = elements.get(foundation.id)!;
      item.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.computeBoundingBox();
        expect(mesh.geometry.boundingBox!.max.y + mesh.position.y).toBeLessThanOrEqual(0.001);
      });
    }
    built.dispose();
  });

  it('keeps L footprint columns inside and starts hidden until the concrete layer is enabled', () => {
    const { project, rab } = makeProjectScene();
    const scene = projectToHouseScene(project, rab);
    const built = buildStructuralGroup(scene);
    const columns = scene.structural!.columns;
    expect(columns.length).toBeGreaterThan(0);
    expect(columns.every((column) => isInside({ x: column.position.x, z: column.position.z }, lFootprint))).toBe(true);
    const structuralMeshes: THREE.Object3D[] = [];
    built.group.traverse((object) => { if (object.userData.engineeringLayer === 'concrete') structuralMeshes.push(object); });
    expect(structuralMeshes.length).toBeGreaterThan(0);
    expect(structuralMeshes.every((object) => !object.visible)).toBe(true);
    const before = structuralMeshes[0];
    expect(setEngineeringLayers(built.group, { concrete: true }).concrete).toBe(true);
    expect(structuralMeshes[0]).toBe(before);
    expect(structuralMeshes.every((object) => object.visible)).toBe(true);
    built.dispose();
  });

  it('reports missing and stale graphs without inventing geometry', () => {
    const { project, rab } = makeProjectScene();
    const scene = projectToHouseScene(project, rab);
    const missing = buildStructuralGroup({ ...scene, structural: undefined });
    expect(missing.status).toBe('missing');
    expect(missing.group.children).toHaveLength(0);
    missing.dispose();

    const stale = buildStructuralGroup({ ...scene, sourceGeometryHash: '0000000000000000' });
    expect(stale.status).toBe('stale');
    expect(stale.group.children).toHaveLength(0);
    stale.dispose();
  });

  it('keeps foundation layers contiguous from bottom to top and cuts drop zones out of the main slab', () => {
    const { project, rab } = makeProjectScene();
    const scene = projectToHouseScene(project, rab);
    const built = buildStructuralGroup(scene);
    const foundation = scene.structural!.foundations.find((item) => item.kind === 'strip_batu_kali')!;
    const foundationGroup = built.group.getObjectByName(foundation.id) ?? built.group.getObjectByProperty('userData.archId', foundation.id);
    expect(foundationGroup).toBeDefined();
    const ranges: Array<{ label: string; min: number; max: number }> = [];
    foundationGroup!.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.computeBoundingBox();
      const min = mesh.geometry.boundingBox!.min.y + mesh.position.y;
      const max = mesh.geometry.boundingBox!.max.y + mesh.position.y;
      if (object.userData.foundationLayer === 'pasir' || object.userData.foundationLayer === 'aanstamping' || object.userData.foundationLayer === 'batu kali') ranges.push({ label: String(object.userData.foundationLayer), min, max });
    });
    const sand = ranges.find((range) => range.label === 'pasir')!;
    const stamp = ranges.find((range) => range.label === 'aanstamping')!;
    const batu = ranges.find((range) => range.label === 'batu kali')!;
    expect(sand).toBeDefined();
    expect(stamp).toBeDefined();
    expect(batu).toBeDefined();
    expect(sand.max).toBeCloseTo(stamp.min, 5);
    expect(stamp.max).toBeCloseTo(batu.min, 5);
    expect(batu.max).toBeCloseTo(foundation.depth * 1000 + foundation.height * 1000, 5);
    expect(sand.min).toBeLessThan(sand.max);
    const slab = scene.structural!.slabs.find((item) => item.dropZones.length > 0);
    if (slab) {
      const slabGroup = built.group.getObjectByName(slab.id) ?? built.group.getObjectByProperty('userData.archId', slab.id);
      expect(slabGroup).toBeDefined();
      const drop = slab.dropZones[0];
      const dropMesh = slabGroup!.children.find((child) => child.userData.archKind === 'drop') as THREE.Mesh | undefined;
      expect(dropMesh).toBeDefined();
      expect(dropMesh!.userData.archId).toBe(`${slab.id}-${drop.kind}`);
    }
    built.dispose();
  });
});
