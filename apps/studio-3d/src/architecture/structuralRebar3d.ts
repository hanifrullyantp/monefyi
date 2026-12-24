import * as THREE from 'three';
import type { HouseSceneV1, Pt2D } from './contract';

const MM = 1000;
const DEFAULT_COVER_MM = 25;

type RebarRole = 'pokok' | 'sengkang_tumpuan' | 'sengkang_lapangan' | 'pelat';
type RebarLine = { role: RebarRole; diameterMm: number; quantity: number; lengthM: number; spacingMm?: number; notation?: string };
type RebarMember = { elementId: string; lines: Array<RebarLine | undefined> };
type RebarSchedule = { id: string; elementType: string; elementIds: string[]; coverMm: number; lines: RebarLine[]; members: RebarMember[] };
type StructuralGraph = {
  columns: Array<{ id: string; kind: 'K1' | 'KP'; position: Pt2D; width: number; depth: number; height: number; elevationZ: number }>;
  foundations: Array<{ id: string; kind: 'strip_batu_kali' | 'footplat'; start: Pt2D; end: Pt2D; topWidth: number; bottomWidth: number; height: number; depth: number }>;
  beams: Array<{ id: string; kind: 'S1' | 'B1' | 'B2' | 'RB' | 'latei'; start: Pt2D; end: Pt2D; width: number; depth: number; elevationZ: number }>;
  slabs: Array<{ id: string; kind: 'slab_on_grade' | 'structural_slab'; polygon: Pt2D[]; thickness: number; elevationZ: number }>;
  rebarSchedules: RebarSchedule[];
};

export interface StructuralRebarBuild {
  group: THREE.Group;
  instanceCount: number;
  meshCount: number;
  skipped: string[];
  dispose: () => void;
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function validLine(line: RebarLine | undefined): line is RebarLine {
  if (!line) return false;
  return ['pokok', 'sengkang_tumpuan', 'sengkang_lapangan', 'pelat'].includes(line.role)
    && finite(line.diameterMm) && line.diameterMm > 0 && finite(line.quantity) && line.quantity > 0
    && finite(line.lengthM) && line.lengthM > 0;
}

function validSchedule(schedule: RebarSchedule | undefined): schedule is RebarSchedule {
  if (!schedule) return false;
  return typeof schedule.id === 'string' && Array.isArray(schedule.members)
    && schedule.members.every((member) => Boolean(member) && typeof member.elementId === 'string' && Array.isArray(member.lines));
}

function graphOf(scene: HouseSceneV1 | Record<string, unknown>): StructuralGraph | null {
  const graph = (scene as { structural?: unknown }).structural;
  if (!graph || typeof graph !== 'object') return null;
  const value = graph as Partial<StructuralGraph>;
  return Array.isArray(value.columns) && Array.isArray(value.beams) && Array.isArray(value.foundations)
    && Array.isArray(value.slabs) && Array.isArray(value.rebarSchedules) ? value as StructuralGraph : null;
}

function material(): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color: 0xb91c1c, depthWrite: false });
}

function rodGeometry(diameterMm: number): THREE.CylinderGeometry {
  return new THREE.CylinderGeometry(Math.max(1, diameterMm / 2), Math.max(1, diameterMm / 2), 1, 8);
}

function placeRod(matrix: THREE.Matrix4, from: THREE.Vector3, to: THREE.Vector3, diameterMm: number): void {
  const direction = to.clone().sub(from);
  const length = Math.max(1, direction.length());
  const midpoint = from.clone().add(to).multiplyScalar(0.5);
  const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  matrix.compose(midpoint, quaternion, new THREE.Vector3(1, length, 1));
  void diameterMm;
}

function beamAxis(start: Pt2D, end: Pt2D): { axis: THREE.Vector3; normal: THREE.Vector3; length: number } {
  const axis = new THREE.Vector3(end.x - start.x, 0, end.z - start.z).normalize();
  const normal = new THREE.Vector3(-axis.z, 0, axis.x);
  return { axis, normal, length: Math.hypot(end.x - start.x, end.z - start.z) * MM };
}

function addLineMesh(
  root: THREE.Group,
  schedule: RebarSchedule,
  member: RebarMember,
  line: RebarLine,
  element: Record<string, unknown>,
  coverMm: number,
): number {
  const quantity = Math.ceil(line.quantity);
  if (!validLine(line) || quantity <= 0) return 0;
  const mesh = new THREE.InstancedMesh(rodGeometry(line.diameterMm), material(), quantity);
  const matrix = new THREE.Matrix4();
  const kind = String(schedule.elementType);
  const id = member.elementId;
  const width = Number(element.width ?? element.topWidth ?? 0);
  const depth = Number(element.depth ?? element.bottomWidth ?? 0);
  const height = Number(element.height ?? element.thickness ?? 0);
  const baseY = Number(element.elevationZ ?? element.depth ?? 0);
  const safeCover = Math.max(0, coverMm) * MM;
  const radial = Math.max(0.001, Math.min(Math.max(0, width / 2 - coverMm / MM), Math.max(0, depth / 2 - coverMm / MM)));

  const setRod = (index: number, from: THREE.Vector3, to: THREE.Vector3) => {
    placeRod(matrix, from, to, line.diameterMm);
    mesh.setMatrixAt(index, matrix);
  };

  if ((kind === 'K1' || kind === 'KP') && 'position' in element) {
    const position = element.position as Pt2D;
    if (line.role === 'pokok') {
      const points = [
        [position.x * MM - radial, baseY * MM + safeCover, position.z * MM - radial],
        [position.x * MM + radial, baseY * MM + safeCover, position.z * MM - radial],
        [position.x * MM + radial, baseY * MM + safeCover, position.z * MM + radial],
        [position.x * MM - radial, baseY * MM + safeCover, position.z * MM + radial],
      ];
      for (let i = 0; i < quantity; i += 1) {
        const point = points[i % points.length];
        setRod(i, new THREE.Vector3(point[0], point[1], point[2]), new THREE.Vector3(point[0], (baseY + height) * MM - safeCover, point[2]));
      }
    } else {
      for (let i = 0; i < quantity; i += 1) {
        const y = baseY * MM + safeCover + ((height * MM - safeCover * 2) * (i / Math.max(1, quantity - 1)));
        setRod(i, new THREE.Vector3(position.x * MM - radial, y, position.z * MM - radial), new THREE.Vector3(position.x * MM + radial, y, position.z * MM + radial));
      }
    }
  } else if (['S1', 'B1', 'B2', 'RB', 'latei'].includes(kind) && 'start' in element && 'end' in element) {
    const start = element.start as Pt2D;
    const end = element.end as Pt2D;
    const { axis, normal, length } = beamAxis(start, end);
    const centerY = Number(element.elevationZ) * MM;
    if (line.role === 'pokok') {
      const offsets = [
        new THREE.Vector3(0, -Math.max(0, depth / 2 - coverMm / MM), 0),
        new THREE.Vector3(0, Math.max(0, depth / 2 - coverMm / MM), 0),
        normal.clone().multiplyScalar(-Math.max(0, width / 2 - coverMm / MM)),
        normal.clone().multiplyScalar(Math.max(0, width / 2 - coverMm / MM)),
      ];
      for (let i = 0; i < quantity; i += 1) {
        const offset = offsets[i % offsets.length];
        const from = new THREE.Vector3(start.x * MM, centerY, start.z * MM).add(offset).add(axis.clone().multiplyScalar(coverMm));
        const to = new THREE.Vector3(end.x * MM, centerY, end.z * MM).add(offset).sub(axis.clone().multiplyScalar(coverMm));
        setRod(i, from, to);
      }
    } else {
      for (let i = 0; i < quantity; i += 1) {
        const distance = Math.min(Math.max(coverMm, (line.spacingMm ?? 150) * i), Math.max(coverMm, length - coverMm));
        const center = new THREE.Vector3(start.x * MM, centerY, start.z * MM).add(axis.clone().multiplyScalar(distance));
        setRod(i, center.clone().add(new THREE.Vector3(0, -Math.max(0, depth / 2 - coverMm / MM), 0)), center.clone().add(new THREE.Vector3(0, Math.max(0, depth / 2 - coverMm / MM), 0)));
      }
    }
  } else if (kind === 'footplat' && 'start' in element) {
    const position = element.start as Pt2D;
    const size = Number(element.topWidth ?? element.bottomWidth) * MM;
    for (let i = 0; i < quantity; i += 1) {
      const offset = -size / 2 + safeCover + (size - safeCover * 2) * (i / Math.max(1, quantity - 1));
      setRod(i, new THREE.Vector3(position.x * MM - size / 2 + safeCover, baseY * MM + safeCover, position.z * MM + offset), new THREE.Vector3(position.x * MM + size / 2 - safeCover, baseY * MM + safeCover, position.z * MM + offset));
    }
  } else if (kind === 'slab' && 'polygon' in element && line.role === 'pelat') {
    const polygon = element.polygon as Pt2D[];
    const minX = Math.min(...polygon.map((point) => point.x));
    const maxX = Math.max(...polygon.map((point) => point.x));
    const minZ = Math.min(...polygon.map((point) => point.z));
    const maxZ = Math.max(...polygon.map((point) => point.z));
    for (let i = 0; i < quantity; i += 1) {
      const fraction = (i + 0.5) / quantity;
      const x = (minX + (maxX - minX) * fraction) * MM;
      setRod(i, new THREE.Vector3(x, baseY * MM + safeCover, minZ * MM + safeCover), new THREE.Vector3(x, baseY * MM + safeCover, maxZ * MM - safeCover));
    }
  } else {
    return 0;
  }

  mesh.instanceMatrix.needsUpdate = true;
  mesh.name = `${schedule.id}:${id}:${line.role}`;
  mesh.userData.archId = id;
  mesh.userData.archKind = 'rebar';
  mesh.userData.archLabel = line.notation ?? line.role;
  mesh.userData.rebarScheduleId = schedule.id;
  mesh.userData.rebarElementId = id;
  mesh.userData.rebarRole = line.role;
  mesh.userData.rebarDiameterMm = line.diameterMm;
  mesh.userData.expectedInstances = quantity;
  mesh.userData.instanceCount = quantity;
  root.add(mesh);
  return quantity;
}

export function buildStructuralRebarGroup(scene: HouseSceneV1 | Record<string, unknown>): StructuralRebarBuild {
  const group = new THREE.Group();
  group.name = 'engineering-rebar';
  group.userData.engineeringLayer = 'rebar';
  const graph = graphOf(scene);
  const skipped: string[] = [];
  const skippedDetails: Array<{ scheduleId: string; elementId?: string; role?: string; quantity: number; reason: string }> = [];
  if (!graph) {
    group.userData.rebarSkipped = ['missing structural graph'];
    group.userData.rebarSkippedDetails = [{ scheduleId: 'missing', quantity: 0, reason: 'missing structural graph' }];
    return { group, instanceCount: 0, meshCount: 0, skipped: ['missing structural graph'], dispose: () => group.clear() };
  }
  const elements = new Map<string, Record<string, unknown>>();
  const allElements = [...graph.columns, ...graph.beams, ...graph.foundations, ...graph.slabs];
  for (const element of allElements) elements.set(element.id, element as unknown as Record<string, unknown>);
  const elementAliases = new Map<string, Record<string, unknown>>();
  for (const element of allElements) {
    const record = element as unknown as Record<string, unknown>;
    const kind = typeof record.kind === 'string' ? record.kind : '';
    if (kind && !elementAliases.has(`${kind}:${record.id}`)) elementAliases.set(`${kind}:${record.id}`, record);
  }
  let instanceCount = 0;
  for (const schedule of graph.rebarSchedules) {
    if (!validSchedule(schedule)) {
      skipped.push('unknown schedule');
      skippedDetails.push({ scheduleId: 'unknown', quantity: 0, reason: 'invalid schedule' });
      continue;
    }
    for (const member of schedule.members) {
      const element = elements.get(member.elementId)
        ?? elementAliases.get(`${schedule.elementType}:${member.elementId}`)
        ?? allElements
          .map((candidate) => candidate as unknown as Record<string, unknown>)
          .find((candidate) => typeof candidate.id === 'string' && (candidate.id === member.elementId || candidate.id.endsWith(member.elementId)))
        ?? (() => {
          const parts = member.elementId.split('-').map(Number);
          const x = parts.length >= 3 ? parts[parts.length - 2] : NaN;
          const z = parts.length >= 2 ? parts[parts.length - 1] : NaN;
          return allElements
            .map((candidate) => candidate as unknown as Record<string, unknown>)
            .find((candidate) => candidate.kind === schedule.elementType
              && typeof candidate.position === 'object' && candidate.position !== null
              && Math.abs(Number((candidate.position as Pt2D).x) - x) < 0.01
              && Math.abs(Number((candidate.position as Pt2D).z) - z) < 0.01);
        })();
      if (!element || !Array.isArray(member.lines) || !member.lines.length) {
        skipped.push(`${schedule.id}:${member.elementId}`);
        for (const line of member.lines) {
          skippedDetails.push({ scheduleId: schedule.id, elementId: member.elementId, role: line?.role, quantity: line?.quantity ?? 0, reason: 'missing element or lines' });
        }
        continue;
      }
      const cover = finite(schedule.coverMm) ? schedule.coverMm : DEFAULT_COVER_MM;
      for (const line of member.lines) {
        if (!validLine(line)) {
          skipped.push(`${schedule.id}:${member.elementId}:invalid`);
          skippedDetails.push({ scheduleId: schedule.id, elementId: member.elementId, quantity: 0, reason: 'invalid line' });
          continue;
        }
        const elementType = schedule.elementType === 'slab' ? 'slab' : schedule.elementType;
        const normalized = elementType === 'footplat' ? 'footplat' : elementType;
        const normalizedSchedule = normalized === schedule.elementType ? schedule : { ...schedule, elementType: normalized };
        const added = addLineMesh(group, normalizedSchedule, member, line, element, cover);
        if (added === 0) {
          skipped.push(`${schedule.id}:${member.elementId}:${line.role}:unsupported`);
          skippedDetails.push({ scheduleId: schedule.id, elementId: member.elementId, role: line.role, quantity: line.quantity, reason: 'unsupported element geometry' });
        }
        instanceCount += added;
      }
    }
  }
  group.userData.rebarSkipped = skipped;
  group.userData.rebarSkippedDetails = skippedDetails;
  group.userData.instanceCount = instanceCount;
  return {
    group,
    instanceCount,
    meshCount: group.children.filter((child) => (child as THREE.InstancedMesh).isInstancedMesh).length,
    skipped,
    dispose: () => {
      const materials = new Set<THREE.Material>();
      group.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        if (Array.isArray(mesh.material)) mesh.material.forEach((current) => materials.add(current));
        else materials.add(mesh.material);
      });
      materials.forEach((current) => current.dispose());
      group.clear();
    },
  };
}
