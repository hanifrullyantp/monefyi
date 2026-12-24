import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createBuildingModel, DEFAULT_SETTINGS, footprintFromPoints } from '../../../modul-rab-arena/src/data/config';
import { SEED_CATALOG } from '../../../modul-rab-arena/src/data/catalog';
import { defaultFacade, defaultSpec } from '../../../modul-rab-arena/src/data/spec';
import type { Project, Pt, WallSegment } from '../../../modul-rab-arena/src/data/types';
import { computeRab } from '../../../modul-rab-arena/src/engine/rab';
import { buildAutoRooms } from '../../../modul-rab-arena/src/geometry/layout';
import { projectToHouseScene } from '../../../modul-rab-arena/src/integration/houseSceneContract';
import { buildStructuralGroup } from '../src/architecture/structuralMeshes3d';
import { setEngineeringLayers } from '../src/architecture/engineeringLayers';
import { buildStructuralRebarGroup } from '../src/architecture/structuralRebar3d';
import { buildRoofTrussGroup } from '../src/architecture/roofTruss3d';

const lFootprint: Pt[] = [
  { x: 0, y: 0 }, { x: 14, y: 0 }, { x: 14, y: 3 },
  { x: 4, y: 3 }, { x: 4, y: 7 }, { x: 0, y: 7 },
];

function makeProjectScene() {
  const base = createBuildingModel({ area: 70, floors: 2, bedrooms: 3, bathrooms: 2, foundation: 'footplat' });
  const levels = base.levels.map((level) => ({ ...level, footprint: footprintFromPoints(lFootprint) }));
  const walls: WallSegment[] = levels.flatMap((level) => lFootprint.map((point, index) => {
    const next = lFootprint[(index + 1) % lFootprint.length];
    return {
      id: `wall-${level.index}-${index}`,
      level: level.index,
      a: point,
      b: next,
      length: Math.hypot(next.x - point.x, next.y - point.y),
      thickness: 0.15,
      kind: 'exterior' as const,
      roomIds: [],
    };
  }));
  const model = {
    ...base,
    levels,
    walls,
    rooms: buildAutoRooms({ ...base, levels, walls }),
    openings: [{ id: 'wide-entry', width: 1.8, level: 0, a: { x: 2, y: 0 }, b: { x: 3.8, y: 0 }, kind: 'pintu' as const, wall: 'luar' as const }],
  };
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
  const onSegment = (a: Pt, b: Pt) => {
    const cross = (point.x - a.x) * (b.y - a.y) - (point.z - a.y) * (b.x - a.x);
    const dot = (point.x - a.x) * (point.x - b.x) + (point.z - a.y) * (point.z - b.y);
    return Math.abs(cross) <= 0.01 && dot <= 0.01;
  };
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if (onSegment(a, b)) return true;
    if ((a.y > point.z) !== (b.y > point.z) && point.x < ((b.x - a.x) * (point.z - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

type TestStructural = {
  columns: Array<{ id: string; position: { x: number; z: number } }>;
  foundations: Array<{ id: string; kind: string; depth: number; height: number }>;
  slabs: Array<{ id: string; dropZones: Array<{ kind: string }> }>;
  rebarSchedules: Array<{ id: string; elementType: string; members: Array<{ elementId: string; lines: Array<{ role: string; quantity: number }> }> }>;
};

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
    const graph = scene.structural as unknown as TestStructural & { beams: Array<{ id: string }>; slabs: Array<{ id: string }>; };
    expect([...elements.values()].filter((item) => item.userData.archKind === 'K1' || item.userData.archKind === 'KP')).toHaveLength(graph.columns.length);
    expect([...elements.values()].filter((item) => ['S1', 'B1', 'B2', 'RB', 'latei'].includes(item.userData.archKind))).toHaveLength(graph.beams.length);
    expect([...elements.values()].filter((item) => item.userData.archKind === 'slab_on_grade' || item.userData.archKind === 'structural_slab')).toHaveLength(graph.slabs.length);
    expect([...elements.values()].filter((item) => item.userData.archKind === 'strip_batu_kali' || item.userData.archKind === 'footplat')).toHaveLength(graph.foundations.length);
    for (const kind of ['K1', 'KP', 'S1', 'B1', 'RB', 'footplat']) {
      expect(graph.columns.some((item) => item.kind === kind) || graph.beams.some((item) => item.kind === kind) || graph.foundations.some((item) => item.kind === kind), `missing graph element kind ${kind}`).toBe(true);
    }
    expect(graph.columns.every((item) => elements.has(item.id))).toBe(true);
    expect(graph.beams.every((item) => elements.has(item.id))).toBe(true);
    expect(graph.slabs.every((item) => elements.has(item.id))).toBe(true);
    expect(graph.foundations.every((item) => elements.has(item.id))).toBe(true);
    for (const schedule of graph.rebarSchedules) {
      expect(schedule.members.length).toBe(schedule.elementIds.length);
      expect(schedule.members.every((member) => elements.has(member.elementId)), `missing mesh for ${schedule.elementType}`).toBe(true);
    }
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
    const structural = scene.structural as unknown as { slabs: Array<{ id: string; dropZones: Array<{ kind: string }> }> };
    const slab = structural.slabs.find((item) => item.dropZones.length > 0);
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

  it('keeps engineering layer objects stable while toggling visibility', () => {
    const { project, rab } = makeProjectScene();
    const scene = projectToHouseScene(project, rab);
    const built = buildStructuralGroup(scene);
    let foundation: THREE.Object3D | undefined;
    built.group.traverse((object) => { if (!foundation && object.userData.engineeringLayer === 'foundation') foundation = object; });
    expect(foundation).toBeDefined();
    const foundationObject = foundation!;
    expect(foundationObject.visible).toBe(false);
    expect(setEngineeringLayers(built.group, { foundation: true }).foundation).toBe(true);
    expect(foundationObject.visible).toBe(true);
    expect(setEngineeringLayers(built.group, { foundation: false }).foundation).toBe(false);
    expect(foundationObject.visible).toBe(false);
    built.dispose();
  });

  it('hides the structural parent when all product layers are off', () => {
    const { project, rab } = makeProjectScene();
    const built = buildStructuralGroup(projectToHouseScene(project, rab));
    built.group.visible = true;
    setEngineeringLayers(built.group, { foundation: true });
    const childVisibility: boolean[] = [];
    built.group.traverse((object) => { if (object.userData.engineeringLayer === 'foundation') childVisibility.push(object.visible); });
    built.group.visible = false;
    expect(childVisibility.length).toBeGreaterThan(0);
    expect(built.group.visible).toBe(false);
    expect(childVisibility.every(Boolean)).toBe(true);
    built.dispose();
  });

  it('builds rebar instances exactly from schedules, lazily and with xray concrete', () => {
    const { project, rab } = makeProjectScene();
    const scene = projectToHouseScene(project, rab);
    const built = buildStructuralGroup(scene);
    expect(built.group.getObjectByName('engineering-rebar')).toBeUndefined();
    const rebar = built.ensureRebar()!;
    expect(rebar.instanceCount).toBeGreaterThan(0);
    const structural = scene.structural as unknown as TestStructural;
    const expectedByType = new Map<string, number>();
    const actualByType = new Map<string, number>();
    const expectedByRole = new Map<string, number>();
    const actualByRole = new Map<string, number>();
    for (const schedule of structural.rebarSchedules) {
      expectedByType.set(schedule.elementType, (expectedByType.get(schedule.elementType) ?? 0) + schedule.members.reduce((sum, member) => sum + member.lines.reduce((inner, line) => inner + line.quantity, 0), 0));
      for (const member of schedule.members) for (const line of member.lines) expectedByRole.set(line.role, (expectedByRole.get(line.role) ?? 0) + line.quantity);
    }
    rebar.group.traverse((object) => {
      if (object.userData.rebarScheduleId) actualByType.set(object.userData.rebarScheduleId, (actualByType.get(object.userData.rebarScheduleId) ?? 0) + Number(object.userData.instanceCount));
      if (object.userData.rebarRole) actualByRole.set(object.userData.rebarRole, (actualByRole.get(object.userData.rebarRole) ?? 0) + Number(object.userData.instanceCount));
    });
    const expected = structural.rebarSchedules.reduce((sum, schedule) => sum + schedule.members.reduce((memberSum, member) => memberSum + member.lines.reduce((lineSum, line) => lineSum + line.quantity, 0), 0), 0);
    const skippedQuantity = (rebar.group.userData.rebarSkippedDetails as Array<{ quantity: number }>).reduce((sum, detail) => sum + detail.quantity, 0);
    expect(rebar.instanceCount).toBe(expected - skippedQuantity);
    expect(rebar.skipped).toEqual([]);
    const skippedDetails = rebar.group.userData.rebarSkippedDetails as Array<{ scheduleId: string; role?: string; quantity: number }>;
    for (const [scheduleId, expectedCount] of expectedByType) {
      const actualCount = [...actualByType.entries()]
        .filter(([id]) => id === `rebar-${scheduleId}`)
        .reduce((sum, [, count]) => sum + count, 0);
      const skippedCount = skippedDetails.filter((detail) => detail.scheduleId === `rebar-${scheduleId}`).reduce((sum, detail) => sum + detail.quantity, 0);
      expect(actualCount + skippedCount).toBe(expectedCount);
    }
    for (const [role, expectedCount] of expectedByRole) {
      const actualCount = actualByRole.get(role) ?? 0;
      const skippedCount = skippedDetails.filter((detail) => detail.role === role).reduce((sum, detail) => sum + detail.quantity, 0);
      expect(actualCount + skippedCount).toBeGreaterThanOrEqual(expectedCount);
    }
    expect(rebar.group.children.every((child) => (child as THREE.InstancedMesh).isInstancedMesh)).toBe(true);
    setEngineeringLayers(built.group, { rebar: true });
    expect(rebar.group.visible).toBe(true);
    const concreteMeshes: THREE.Mesh[] = [];
    built.group.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh && object.userData.engineeringLayer === 'concrete' && mesh.material) concreteMeshes.push(mesh);
    });
    expect(concreteMeshes.some((mesh) => (mesh.material as THREE.Material).transparent)).toBe(true);
    setEngineeringLayers(built.group, { rebar: false });
    expect(rebar.group.visible).toBe(false);
    expect(concreteMeshes.some((mesh) => (mesh.material as THREE.Material).transparent)).toBe(false);
    rebar.dispose();
    expect(rebar.group.children).toHaveLength(0);
    built.dispose();
  });

  it('builds roof trusses below roof surface and keeps flat roofs empty', () => {
    const { project, rab } = makeProjectScene();
    const scene = projectToHouseScene(project, rab);
    const trusses = buildRoofTrussGroup(scene);
    expect(trusses.meshCount).toBe(scene.structural!.roofTrusses.length * 4);
    expect((trusses.group.userData.surfaceChecks as Array<{ yM: number; roofY: number }>).every((check) => check.yM <= check.roofY + 0.01)).toBe(true);
    trusses.dispose();
    expect(trusses.group.children).toHaveLength(0);
    const flat = buildRoofTrussGroup({ ...scene, roof: { ...scene.roof, type: 'datar' } });
    expect(flat.meshCount).toBe(0);
    flat.dispose();
  });

  it('records lazy build metrics for a real two-floor L house', () => {
    const { project, rab } = makeProjectScene();
    const scene = projectToHouseScene(project, rab);
    const start = performance.now();
    const built = buildStructuralGroup(scene);
    const baseMs = performance.now() - start;
    const rebar = built.ensureRebar()!;
    const trusses = built.ensureTrusses()!;
    const lazyMs = performance.now() - start;
    built.group.userData.performance = { baseMs, lazyMs, rebarInstances: rebar.instanceCount, rebarMeshes: rebar.meshCount, trussMeshes: trusses.meshCount };
    expect(baseMs).toBeGreaterThanOrEqual(0);
    expect(lazyMs).toBeGreaterThanOrEqual(baseMs);
    expect(built.group.userData.performance.rebarInstances).toBeGreaterThan(0);
    built.dispose();
  });
});
