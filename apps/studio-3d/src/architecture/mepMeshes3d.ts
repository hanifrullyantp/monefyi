import * as THREE from 'three';
import type { HouseSceneV1 } from './contract';

const MM = 1000;
type MepKind = 'pipe' | 'tank' | 'septic' | 'soakaway' | 'greaseTrap' | 'light' | 'switch' | 'outlet' | 'mcb';
export interface MepBuild {
  group: THREE.Group;
  status: 'ok' | 'missing' | 'stale';
  meshCount: number;
  skipped: number;
  buildMs: number;
  accounting: Record<string, { graph: number; drawn: number; skipped: number }>;
  dispose(): void;
}

const PIPE_COLORS: Record<string, number> = {
  clean_water: 0x1688e8,
  blackwater: 0xa43d2a,
  greywater: 0x8b9299,
  rainwater: 0x2867d7,
  hvac_condensate: 0x6c7f91,
};

function tagged<T extends THREE.Object3D>(object: T, id: string, kind: MepKind, label: string): T {
  object.userData.archId = id;
  object.userData.archKind = kind;
  object.userData.archLabel = label;
  object.userData.engineeringLayer = 'mep';
  return object;
}

function levelElevation(scene: HouseSceneV1, level: number): number {
  const exact = scene.levels.find((candidate) => candidate.index === level);
  if (exact) return exact.elevationM;
  const base = scene.levels[0];
  return (base?.elevationM ?? 0) + level * (base?.heightM ?? 3.2);
}

function pipe(group: THREE.Group, id: string, network: string, points: Array<{ x?: number; z?: number; y?: number }>, radius: number, worldY: number): boolean {
  if (points.length < 2 || points.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.z))) return false;
  const vectors = points.map((point) => new THREE.Vector3(point.x! * MM, worldY * MM, point.z! * MM));
  const unique: THREE.Vector3[] = [];
  for (const point of vectors) if (!unique.some((candidate) => candidate.distanceToSquared(point) <= 1e-12)) unique.push(point);
  if (unique.length < 2) return false;
  const segmentGeometries: THREE.BufferGeometry[] = [];
  const pipeRadius = Math.max(8, radius);
  for (let index = 1; index < unique.length; index += 1) {
    const start = unique[index - 1];
    const end = unique[index];
    const direction = end.clone().sub(start);
    const length = direction.length();
    if (!Number.isFinite(length) || length <= 1e-8) continue;
    const segment = new THREE.CylinderGeometry(pipeRadius, pipeRadius, length, 6, 1, false);
    segment.translate(0, length / 2, 0);
    segment.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()));
    segment.translate(start.x, start.y, start.z);
    segmentGeometries.push(segment);
  }
  if (!segmentGeometries.length) return false;
  const geometry = new THREE.BufferGeometry();
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vertexOffset = 0;
  for (const segment of segmentGeometries) {
    const position = segment.getAttribute('position');
    const normal = segment.getAttribute('normal');
    const uv = segment.getAttribute('uv');
    for (let index = 0; index < position.count; index += 1) {
      positions.push(position.getX(index), position.getY(index), position.getZ(index));
      normals.push(normal.getX(index), normal.getY(index), normal.getZ(index));
      uvs.push(uv.getX(index), uv.getY(index));
    }
    const segmentIndex = segment.getIndex();
    if (segmentIndex) for (let index = 0; index < segmentIndex.count; index += 1) indices.push(segmentIndex.getX(index) + vertexOffset);
    vertexOffset += position.count;
    segment.dispose();
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  const color = PIPE_COLORS[network] ?? 0x718096;
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.16 }));
  mesh.userData.mepNetwork = network;
  group.add(tagged(mesh, id, 'pipe', `Pipa ${network}`));
  return true;
}

function marker(group: THREE.Group, id: string, kind: MepKind, label: string, x: number, y: number, z: number, color: number, size = 70): void {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(size, 12, 8), new THREE.MeshStandardMaterial({ color, emissive: kind === 'light' ? color : 0x000000, emissiveIntensity: kind === 'light' ? 0.7 : 0 }));
  mesh.position.set(x * MM, y * MM, z * MM);
  group.add(tagged(mesh, id, kind, label));
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? value as Record<string, unknown> : null;
}
function numberField(value: unknown): number | null { return typeof value === 'number' && Number.isFinite(value) ? value : null; }
function stringField(value: unknown, fallback: string): string { return typeof value === 'string' ? value : fallback; }

function fixtureKind(kind: string): { meshKind: MepKind; label: string; color: number; size: number } {
  if (kind === 'roof_tank' || kind === 'control_tank') return { meshKind: 'tank', label: kind === 'roof_tank' ? 'Toren' : 'Bak kontrol', color: 0x2586c8, size: 240 };
  if (kind === 'bio_septic_tank') return { meshKind: 'septic', label: 'Septic tank', color: 0x735547, size: 300 };
  if (kind === 'soakaway') return { meshKind: 'soakaway', label: 'Sumur resapan', color: 0x518366, size: 220 };
  if (kind === 'grease_trap') return { meshKind: 'greaseTrap', label: 'Grease trap', color: 0x927c36, size: 140 };
  return { meshKind: 'tank', label: kind.replace(/_/g, ' '), color: 0x78909c, size: 90 };
}

export function buildMepGroup(scene: HouseSceneV1): MepBuild {
  const start = performance.now();
  const group = new THREE.Group();
  group.name = 'engineering-mep';
  group.userData.engineeringLayer = 'mep';
  const status = !scene.mep ? 'missing' : scene.sourceGeometryHash !== scene.meta.geometryHash ? 'stale' : 'ok';
  group.userData.engineeringStatus = status;
  let skipped = 0;
  const accounting: Record<string, { graph: number; drawn: number; skipped: number }> = {};
  const account = (type: string, graph: number, drawn: number, skippedCount: number) => { accounting[type] = { graph, drawn, skipped: skippedCount }; skipped += skippedCount; };
  if (status === 'ok' && scene.mep) {
    const plumbing = record(scene.mep.plumbing);
    const electrical = record(scene.mep.electrical);
    const pipes = Array.isArray(plumbing?.pipes) ? plumbing.pipes : [];
    let pipeDrawn = 0; let pipeSkipped = 0;
    for (const raw of pipes) {
      const segment = record(raw);
      const points = Array.isArray(segment?.points) ? segment.points.map((point) => record(point)).filter((point): point is Record<string, unknown> => Boolean(point)).map((point) => ({ x: numberField(point.x) ?? undefined, z: numberField(point.z) ?? undefined, y: numberField(point.y) ?? undefined })) : [];
      const diameter = numberField(segment?.diameterInch) ?? 1;
       const level = numberField(segment?.level) ?? 0;
       if (!segment || !pipe(group, stringField(segment.id, 'mep-pipe'), stringField(segment.network, 'unknown'), points, Math.max(12, diameter * 12.7), levelElevation(scene, level) + 0.4)) pipeSkipped += 1; else pipeDrawn += 1;
    }
    account('pipes', pipes.length, pipeDrawn, pipeSkipped);
    const fixtures = Array.isArray(plumbing?.fixtures) ? plumbing.fixtures : [];
    let fixtureDrawn = 0; let fixtureSkipped = 0;
    for (const raw of fixtures) {
      const fixture = record(raw); const x = numberField(fixture?.x); const z = numberField(fixture?.z);
      if (!fixture || x === null || z === null) { fixtureSkipped += 1; continue; }
      const spec = fixtureKind(stringField(fixture.kind, 'fixture'));
       marker(group, stringField(fixture.id, 'mep-fixture'), spec.meshKind, stringField(fixture.label, spec.label), x, levelElevation(scene, numberField(fixture.level) ?? 0), z, spec.color, spec.size);
      fixtureDrawn += 1;
    }
    account('fixtures', fixtures.length, fixtureDrawn, fixtureSkipped);
    const lighting = Array.isArray(electrical?.lighting) ? electrical.lighting : [];
    let lightingDrawn = 0; let lightingSkipped = 0;
    for (const raw of lighting) {
      const light = record(raw); const x = numberField(light?.x); const z = numberField(light?.z);
      if (!light || x === null || z === null) { lightingSkipped += 1; continue; }
       const level = numberField(light.level) ?? 0;
       const levelData = scene.levels.find((candidate) => candidate.index === level);
       marker(group, stringField(light.id, 'mep-light'), 'light', `Lampu ${stringField(light.type, 'LED')}`, x, levelElevation(scene, level) + (levelData?.heightM ?? 3.2) - (levelData?.slabThicknessM ?? 0.14) - 0.12, z, 0xf4c542, 85);
      lightingDrawn += 1;
    }
    account('lighting', lighting.length, lightingDrawn, lightingSkipped);
    let switchDrawn = 0; let switchSkipped = 0;
    for (const raw of Array.isArray(electrical?.switches) ? electrical.switches : []) {
      const point = record(raw); const x = numberField(point?.x); const z = numberField(point?.z);
      if (!point || x === null || z === null) { switchSkipped += 1; continue; }
       marker(group, stringField(point.id, 'mep-switch'), 'switch', 'Saklar', x, levelElevation(scene, numberField(point.level) ?? 0) + 1.2, z, 0x35a76f, 52);
      switchDrawn += 1;
    }
    account('switches', Array.isArray(electrical?.switches) ? electrical.switches.length : 0, switchDrawn, switchSkipped);
    let outletDrawn = 0; let outletSkipped = 0;
    for (const raw of Array.isArray(electrical?.outlets) ? electrical.outlets : []) {
      const point = record(raw); const x = numberField(point?.x); const z = numberField(point?.z);
      if (!point || x === null || z === null) { outletSkipped += 1; continue; }
       marker(group, stringField(point.id, 'mep-outlet'), 'outlet', 'Stopkontak', x, levelElevation(scene, numberField(point.level) ?? 0) + 0.3, z, 0x9c55bf, 55);
      outletDrawn += 1;
    }
    account('outlets', Array.isArray(electrical?.outlets) ? electrical.outlets.length : 0, outletDrawn, outletSkipped);
    let panelDrawn = 0; let panelSkipped = 0;
    for (const raw of Array.isArray(electrical?.panels) ? electrical.panels : []) {
      const panel = record(raw); const x = numberField(panel?.x); const z = numberField(panel?.z);
      if (!panel || x === null || z === null) { panelSkipped += 1; continue; }
      const box = new THREE.Mesh(new THREE.BoxGeometry(180, 260, 80), new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.35, roughness: 0.45 }));
       box.position.set(x * MM, (levelElevation(scene, numberField(panel.level) ?? 0) + 1.4) * MM, z * MM);
      group.add(tagged(box, stringField(panel.id, 'mep-panel'), 'mcb', stringField(panel.label, 'Panel MCB')));
      panelDrawn += 1;
    }
    account('panels', Array.isArray(electrical?.panels) ? electrical.panels.length : 0, panelDrawn, panelSkipped);
  }
  group.userData.mepSkipped = skipped;
  const meshCount = group.children.filter((child) => (child as THREE.Mesh).isMesh).length;
  const buildMs = performance.now() - start;
  return {
    group, status, meshCount, skipped, buildMs, accounting,
    dispose: () => {
      const materials = new Set<THREE.Material>();
      group.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material);
      });
      materials.forEach((material) => material.dispose());
      group.clear();
    },
  };
}
