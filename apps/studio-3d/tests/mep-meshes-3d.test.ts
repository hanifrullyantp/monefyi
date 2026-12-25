import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { generateArchitecturalHouse } from '../src/architecture/geometry';
import { buildMepGroup } from '../src/architecture/mepMeshes3d';

describe('3D MEP meshes', () => {
  it('builds tagged pipe and points, skips missing coordinates, reports counts and disposes', () => {
    const source = generateArchitecturalHouse({ areaM2: 70, floors: 1, bedrooms: 2, bathrooms: 1, roofType: 'limasan' });
    const scene = {
      ...source,
      sourceGeometryHash: source.meta.geometryHash,
      mep: {
        version: 'MepSystemGraphV1', seed: 1,
        electrical: {
          lighting: [{ id: 'light-1', level: 0, x: 1, y: 2.6, z: 3, type: 'downlight_led', lumen: 900, watt: 9, circuitId: 'L1', targetLux: 300, roomLuxAchieved: 280 }],
          switches: [{ id: 'switch-1', level: 0, x: 1, y: 1.2, z: 2, type: 'single', controls: [], side: 'wall', distanceFromOpeningM: 0.2 }],
          outlets: [{ id: 'outlet-missing', level: 0, x: 1, y: 0.3, type: 'wall_general', heightCm: 30, watt: 100, circuitId: 'G1', waterproof: false }],
          panels: [{ id: 'mcb-1', level: 0, x: 0.5, y: 1.4, z: 0.5, label: 'MCB', mainBreakerA: 20, circuitIds: [] }], circuits: [], luxSummary: [], totalVa: 0, recommendedVa: 0, cableBranchM: 0, feederM: 0, conduitM: 0, pointCount: 0,
        },
        plumbing: { fixtures: [{ id: 'tank-1', kind: 'roof_tank', label: 'Toren', level: 1, x: 2, y: 3, z: 2 }], pipes: [{ id: 'pipe-1', network: 'clean_water', from: 'a', to: 'b', diameterInch: 1, lengthM: 2, level: 0, material: 'PPR', points: [{ x: 1, z: 1, y: 0.5 }, { x: 2, z: 1, y: 0.5 }], trunk: true }] },
        hvac: { acUnits: [], exhaustFans: [] }, lighting: [], switches: [], outlets: [], panels: [], circuits: [], takeoff: { lines: [], electricalPointCount: 0, waterPointCount: 0, totalNewItems: 0, variables: {} },
      },
    } as unknown as typeof source;
    const built = buildMepGroup(scene);
    expect(built.status).toBe('ok');
    expect(built.meshCount).toBe(5);
    expect(built.skipped).toBe(1);
    expect(Object.values(built.accounting).every((entry) => entry.drawn + entry.skipped === entry.graph)).toBe(true);
    expect(built.accounting.pipes).toEqual({ graph: 1, drawn: 1, skipped: 0 });
    expect(built.accounting.lighting).toEqual({ graph: 1, drawn: 1, skipped: 0 });
    expect(built.accounting.switches).toEqual({ graph: 1, drawn: 1, skipped: 0 });
    expect(built.accounting.outlets).toEqual({ graph: 1, drawn: 0, skipped: 1 });
    expect(built.accounting.panels).toEqual({ graph: 1, drawn: 1, skipped: 0 });
    const kinds = new Set<string>();
    built.group.traverse((object) => { if (object.userData.archKind) kinds.add(object.userData.archKind); });
    expect(kinds).toEqual(new Set(['pipe', 'light', 'switch', 'mcb', 'tank']));
    expect(built.buildMs).toBeGreaterThanOrEqual(0);
    built.dispose();
    expect(built.group.children).toHaveLength(0);
  });

  it('keeps elbow pipe vertices on the straight segment corridor and ignores coincident points', () => {
    const source = generateArchitecturalHouse({ areaM2: 70, floors: 2, bedrooms: 2, bathrooms: 1, roofType: 'limasan' });
    const scene = {
      ...source,
      sourceGeometryHash: source.meta.geometryHash,
      mep: {
        version: 'MepSystemGraphV1', seed: 1,
        electrical: { lighting: [], switches: [], outlets: [], panels: [], circuits: [], luxSummary: [], totalVa: 0, recommendedVa: 0, cableBranchM: 0, feederM: 0, conduitM: 0, pointCount: 0 },
        plumbing: { fixtures: [], pipes: [{ id: 'elbow', network: 'clean_water', from: 'a', to: 'b', diameterInch: 1, lengthM: 4, level: 0, material: 'PPR', points: [{ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 2, z: 2 }, { x: 2, z: 2 }], trunk: true }] },
        hvac: { acUnits: [], exhaustFans: [] }, lighting: [], switches: [], outlets: [], panels: [], circuits: [], takeoff: { lines: [], electricalPointCount: 0, waterPointCount: 0, totalNewItems: 0, variables: {} },
      },
    } as unknown as typeof source;
    const built = buildMepGroup(scene);
    const mesh = built.group.children.find((child) => child.userData.archKind === 'pipe') as THREE.Mesh;
    expect(mesh).toBeDefined();
    const position = mesh.geometry.getAttribute('position');
    for (let index = 0; index < position.count; index += 1) {
      const x = position.getX(index) / 1000;
      const z = position.getZ(index) / 1000;
      const distanceToCorridor = Math.min(Math.abs(z), Math.abs(x - 2));
      expect(distanceToCorridor).toBeLessThanOrEqual(0.0128);
    }
    mesh.geometry.computeBoundingBox();
    expect(mesh.geometry.boundingBox).toBeTruthy();
    expect(mesh.geometry.boundingBox!.min.y).toBeGreaterThan(0.38 * 1000);
    expect(mesh.geometry.boundingBox!.max.y).toBeLessThan(0.42 * 1000);
    built.dispose();
  });

  it('reports missing and stale graph states without inventing meshes', () => {
    const scene = generateArchitecturalHouse({ areaM2: 70, floors: 1, bedrooms: 2, bathrooms: 1, roofType: 'limasan' });
    expect(buildMepGroup(scene).status).toBe('missing');
    const stale = { ...scene, mep: { version: 'MepSystemGraphV1', seed: 1 } } as unknown as typeof scene;
    expect(buildMepGroup(stale).status).toBe('stale');
    expect(buildMepGroup(stale).meshCount).toBe(0);
  });
});
