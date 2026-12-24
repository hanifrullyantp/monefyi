import * as THREE from 'three';
import { parseHouseSceneV1, type HouseSceneV1, type Pt2D } from './contract';
import { buildRoofSurfaceTriangles } from './roofGeometry';
import { insetPolygon2D } from './geometry';
import type { EngineeringLayers } from './engineeringLayers';
import { DEFAULT_ENGINEERING_LAYERS, setEngineeringLayers } from './engineeringLayers';
import { buildStructuralRebarGroup, type StructuralRebarBuild } from './structuralRebar3d';
import { buildRoofTrussGroup, type RoofTrussBuild } from './roofTruss3d';

const MM = 1000;
interface StructuralGraph {
  columns: Array<{ id: string; kind: 'K1' | 'KP'; position: Pt2D; width: number; depth: number; height: number; elevationZ: number }>;
  foundations: Array<{ id: string; kind: 'strip_batu_kali' | 'footplat'; start: Pt2D; end: Pt2D; topWidth: number; bottomWidth: number; height: number; aanstamping: number; sand: number; depth: number; pedestal?: { width: number; depth: number; height: number }; workingSlab?: number }>;
  beams: Array<{ id: string; kind: 'S1' | 'B1' | 'B2' | 'RB' | 'latei'; start: Pt2D; end: Pt2D; width: number; depth: number; elevationZ: number }>;
  slabs: Array<{ id: string; kind: 'slab_on_grade' | 'structural_slab'; polygon: Pt2D[]; voids: Pt2D[][]; dropZones: Array<{ kind: string; polygon: Pt2D[]; drop: number }>; thickness: number; elevationZ: number }>;
}
type StructuralStatus = 'ok' | 'missing' | 'stale';

export interface StructuralGroupBuild {
  group: THREE.Group;
  status: StructuralStatus;
  layers: EngineeringLayers;
  dispose: () => void;
  ensureRebar: () => StructuralRebarBuild | null;
  ensureTrusses: () => RoofTrussBuild | null;
}

function tag(object: THREE.Object3D, archId: string, archKind: string, archLabel: string, layer: keyof EngineeringLayers): void {
  object.userData.archId = archId;
  object.userData.archKind = archKind;
  object.userData.archLabel = archLabel;
  object.userData.engineeringLayer = layer;
  object.traverse((child) => {
    child.userData.archId = child.userData.archId ?? archId;
    child.userData.archKind = child.userData.archKind ?? archKind;
    child.userData.archLabel = child.userData.archLabel ?? archLabel;
    child.userData.engineeringLayer = child.userData.engineeringLayer ?? layer;
  });
}

function material(color: number, opacity = 1): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.82,
    metalness: 0.02,
    transparent: opacity < 1,
    opacity,
    depthWrite: opacity >= 1,
  });
}

function xrayMaterial(color: number): THREE.MeshStandardMaterial {
  return material(color, 0.22);
}

function finiteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isPt2D(value: unknown): value is Pt2D {
  if (!value || typeof value !== 'object') return false;
  const point = value as { x?: unknown; z?: unknown };
  return finiteNumber(point.x) && finiteNumber(point.z);
}

function isPointList(value: unknown, minimum: number): value is Pt2D[] {
  return Array.isArray(value) && value.length >= minimum && value.every(isPt2D);
}

function isStructuralGraph(value: unknown): value is StructuralGraph {
  if (!value || typeof value !== 'object') return false;
  const graph = value as Partial<StructuralGraph>;
  return Array.isArray(graph.columns)
    && Array.isArray(graph.foundations)
    && Array.isArray(graph.beams)
    && Array.isArray(graph.slabs)
    && graph.columns.every((column) => Boolean(column) && typeof column.id === 'string' && isPt2D(column.position)
      && [column.width, column.depth, column.height, column.elevationZ].every(finiteNumber))
    && graph.foundations.every((foundation) => Boolean(foundation) && typeof foundation.id === 'string'
      && isPt2D(foundation.start) && isPt2D(foundation.end)
      && [foundation.topWidth, foundation.bottomWidth, foundation.height, foundation.aanstamping, foundation.sand, foundation.depth].every(finiteNumber))
    && graph.beams.every((beam) => Boolean(beam) && typeof beam.id === 'string' && isPt2D(beam.start) && isPt2D(beam.end)
      && [beam.width, beam.depth, beam.elevationZ].every(finiteNumber))
    && graph.slabs.every((slab) => Boolean(slab) && typeof slab.id === 'string' && isPointList(slab.polygon, 3)
      && finiteNumber(slab.thickness) && finiteNumber(slab.elevationZ));
}

function meshWithMaterials(
  geometry: THREE.BufferGeometry,
  solid: THREE.Material,
  xray: THREE.Material,
  position?: THREE.Vector3,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, solid);
  if (position) mesh.position.copy(position);
  mesh.userData.engineeringMaterial = solid;
  mesh.userData.engineeringXrayMaterial = xray;
  return mesh;
}

function box(
  width: number,
  height: number,
  depth: number,
  y: number,
  solid: THREE.Material,
  xray: THREE.Material,
  x = 0,
  z = 0,
): THREE.Mesh {
  return meshWithMaterials(new THREE.BoxGeometry(width, height, depth), solid, xray, new THREE.Vector3(x, y, z));
}

function segmentBox(
  start: Pt2D,
  end: Pt2D,
  widthM: number,
  heightM: number,
  bottomY: number,
  solid: THREE.Material,
  xray: THREE.Material,
): THREE.Mesh {
  const length = Math.hypot(end.x - start.x, end.z - start.z) * MM;
  const mesh = box(length, heightM * MM, widthM * MM, bottomY * MM + (heightM * MM) / 2, solid, xray,
    ((start.x + end.x) / 2) * MM, ((start.z + end.z) / 2) * MM);
  mesh.rotation.y = Math.atan2(-(end.z - start.z), end.x - start.x);
  return mesh;
}

function trapezoidSegment(
  start: Pt2D,
  end: Pt2D,
  topWidthM: number,
  bottomWidthM: number,
  heightM: number,
  bottomY: number,
  solid: THREE.Material,
  xray: THREE.Material,
): THREE.Mesh {
  const length = Math.hypot(end.x - start.x, end.z - start.z) * MM;
  const halfTop = (topWidthM * MM) / 2;
  const halfBottom = (bottomWidthM * MM) / 2;
  const h = heightM * MM;
  const vertices = new Float32Array([
    -length / 2, bottomY * MM, -halfBottom, length / 2, bottomY * MM, -halfBottom,
    length / 2, bottomY * MM, halfBottom, -length / 2, bottomY * MM, halfBottom,
    -length / 2, bottomY * MM + h, -halfTop, length / 2, bottomY * MM + h, -halfTop,
    length / 2, bottomY * MM + h, halfTop, -length / 2, bottomY * MM + h, halfTop,
  ]);
  const indices = [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 4, 5, 0, 5, 1, 1, 5, 6, 1, 6, 2, 2, 6, 7, 2, 7, 3, 3, 7, 4, 3, 4, 0];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = meshWithMaterials(geometry, solid, xray, new THREE.Vector3(((start.x + end.x) / 2) * MM, 0, ((start.z + end.z) / 2) * MM));
  mesh.rotation.y = Math.atan2(-(end.z - start.z), end.x - start.x);
  return mesh;
}

function polygonShape(points: Pt2D[], holes: Pt2D[][]): THREE.Shape {
  const shape = new THREE.Shape();
  points.forEach((point, index) => index === 0 ? shape.moveTo(point.x * MM, -point.z * MM) : shape.lineTo(point.x * MM, -point.z * MM));
  shape.closePath();
  for (const hole of holes) {
    if (hole.length < 3) continue;
    const path = new THREE.Path();
    hole.forEach((point, index) => index === 0 ? path.moveTo(point.x * MM, -point.z * MM) : path.lineTo(point.x * MM, -point.z * MM));
    path.closePath();
    shape.holes.push(path);
  }
  return shape;
}

function polygonMesh(points: Pt2D[], holes: Pt2D[][], thicknessM: number, bottomY: number, solid: THREE.Material, xray: THREE.Material): THREE.Mesh {
  const geometry = new THREE.ExtrudeGeometry(polygonShape(points, holes), { depth: thicknessM * MM, bevelEnabled: false });
  geometry.rotateX(-Math.PI / 2);
  return meshWithMaterials(geometry, solid, xray, new THREE.Vector3(0, bottomY * MM, 0));
}

function elementGroup(id: string, kind: string, label: string, layer: keyof EngineeringLayers): THREE.Group {
  const group = new THREE.Group();
  tag(group, id, kind, label, layer);
  return group;
}

function foundationMesh(foundation: StructuralGraph['foundations'][number], concrete: THREE.Material, concreteXray: THREE.Material): THREE.Group {
  const group = elementGroup(foundation.id, foundation.kind, foundation.kind === 'strip_batu_kali' ? 'Pondasi Batu Kali' : 'Footplat', 'foundation');
  group.name = foundation.id;
  const depth = foundation.depth < 0 ? foundation.depth : -Math.abs(foundation.depth || foundation.height);
  if (foundation.kind === 'strip_batu_kali') {
    const batuKali = trapezoidSegment(foundation.start, foundation.end, foundation.topWidth, foundation.bottomWidth, foundation.height, depth, concrete, concreteXray);
    batuKali.userData.foundationLayer = 'batu kali';
    group.add(batuKali);
    // `depth` is the bottom elevation of the batu kali. The layers below it
    // are contiguous: pasir, aanstamping, then the batu kali base.
    const stampBottom = depth - foundation.aanstamping;
    const sandBottom = stampBottom - foundation.sand;
    if (foundation.sand > 0) {
      const sandSolid = material(0xc8a878);
      const sandXray = xrayMaterial(0xc8a878);
      const sand = segmentBox(foundation.start, foundation.end, foundation.bottomWidth + 0.08, foundation.sand, sandBottom, sandSolid, sandXray);
      sand.userData.foundationLayer = 'pasir';
      group.add(sand);
    }
    if (foundation.aanstamping > 0) {
      const stampSolid = material(0x8b7355);
      const stampXray = xrayMaterial(0x8b7355);
      const stamp = segmentBox(foundation.start, foundation.end, foundation.bottomWidth + 0.04, foundation.aanstamping, stampBottom, stampSolid, stampXray);
      stamp.userData.foundationLayer = 'aanstamping';
      group.add(stamp);
    }
  } else {
    const centerY = depth + foundation.height / 2;
    group.add(box(foundation.bottomWidth * MM, foundation.height * MM, foundation.topWidth * MM, centerY * MM, concrete, concreteXray, foundation.start.x * MM, foundation.start.z * MM));
    if (foundation.pedestal) {
      const pedestalY = depth + foundation.height + foundation.pedestal.height / 2;
      group.add(box(foundation.pedestal.width * MM, foundation.pedestal.height * MM, foundation.pedestal.depth * MM, pedestalY * MM, concrete, concreteXray, foundation.start.x * MM, foundation.start.z * MM));
    }
    if (foundation.workingSlab && foundation.workingSlab > 0) {
      const slabY = depth - foundation.workingSlab / 2;
      group.add(box((foundation.bottomWidth + 0.2) * MM, foundation.workingSlab * MM, (foundation.topWidth + 0.2) * MM, slabY * MM, material(0xa9a9a9), xrayMaterial(0xa9a9a9), foundation.start.x * MM, foundation.start.z * MM));
    }
  }
  return group;
}

function buildStructuralElements(scene: HouseSceneV1, graph: StructuralGraph): THREE.Group {
  const root = new THREE.Group();
  const concrete = material(0x89939b);
  const concreteXray = xrayMaterial(0x9ca3af);
  const foundationConcrete = material(0x806b56);
  const foundationXray = xrayMaterial(0x9b8068);

  for (const foundation of graph.foundations) root.add(foundationMesh(foundation, foundationConcrete, foundationXray));
  for (const column of graph.columns) {
    const group = elementGroup(column.id, column.kind, column.kind === 'K1' ? 'Kolom Struktur K1' : 'Kolom Praktis KP', 'concrete');
    const bottom = column.elevationZ;
    group.add(box(column.width * MM, column.height * MM, column.depth * MM, (bottom + column.height / 2) * MM, concrete, concreteXray, column.position.x * MM, column.position.z * MM));
    root.add(group);
  }
  for (const beam of graph.beams) {
    const group = elementGroup(beam.id, beam.kind, beam.kind === 'S1' ? 'Sloof S1' : beam.kind === 'latei' ? 'Latei' : `Balok ${beam.kind}`, 'concrete');
    group.add(segmentBox(beam.start, beam.end, beam.width, beam.depth, beam.elevationZ, concrete, concreteXray));
    root.add(group);
  }
  for (const slab of graph.slabs) {
    const group = elementGroup(slab.id, slab.kind, slab.kind === 'slab_on_grade' ? 'Lantai Kerja / Slab On Grade' : 'Pelat Struktur', 'concrete');
    group.name = slab.id;
      const dropPolygons = (slab.dropZones ?? []).map((drop) => drop.polygon);
      const slabVoids = [...(slab.voids ?? []), ...dropPolygons];
      group.add(polygonMesh(slab.polygon, slabVoids, slab.thickness, slab.elevationZ, concrete, concreteXray));
    for (const drop of slab.dropZones ?? []) {
      const dropGroup = polygonMesh(drop.polygon, [], Math.abs(drop.drop), slab.elevationZ + Math.min(0, drop.drop), concrete, concreteXray);
      dropGroup.userData.archId = `${slab.id}-${drop.kind}`;
      dropGroup.userData.archKind = 'drop';
      dropGroup.userData.archLabel = `Drop ${drop.kind}`;
      group.add(dropGroup);
    }
    root.add(group);
  }
  // Keep the roof module as the single source of roof surface heights; trusses are added separately.
  const topLevel = scene.levels[scene.levels.length - 1];
  if (scene.roof.type === 'datar' || !topLevel) root.userData.roofSurfaceTriangles = [];
  else {
    const overhang = scene.roof.overhangM;
    const eave = overhang > 0 ? insetPolygon2D(topLevel.footprint, -overhang) ?? topLevel.footprint : topLevel.footprint;
    root.userData.roofSurfaceTriangles = buildRoofSurfaceTriangles(topLevel.footprint, eave, scene.roof.pitchDeg, scene.roof.type === 'pelana' ? 'gable' : 'hip');
  }
  return root;
}

export function buildStructuralGroup(scene: HouseSceneV1 | Record<string, unknown>): StructuralGroupBuild {
  const group = new THREE.Group();
  group.name = 'engineering-structural';
  const source = scene instanceof Object && 'meta' in scene && 'levels' in scene
    ? scene as HouseSceneV1
    : parseHouseSceneV1(scene);
  if (!source) {
    group.userData.engineeringStatus = 'missing';
    setEngineeringLayers(group, DEFAULT_ENGINEERING_LAYERS);
    return {
      group,
      status: 'missing',
      layers: { ...DEFAULT_ENGINEERING_LAYERS },
      dispose: () => group.clear(),
      ensureRebar: () => null,
      ensureTrusses: () => null,
    };
  }
  const graph = isStructuralGraph(source.structural) ? source.structural : undefined;
  const status: StructuralStatus = !graph ? 'missing' : source.sourceGeometryHash !== source.meta.geometryHash ? 'stale' : 'ok';
  group.userData.engineeringStatus = status;
  group.userData.engineeringLayers = { ...DEFAULT_ENGINEERING_LAYERS };
  if (status === 'ok' && graph) group.add(buildStructuralElements(source, graph));
  let rebarBuild: StructuralRebarBuild | null = null;
  let trussBuild: RoofTrussBuild | null = null;
  const ensureRebar = (): StructuralRebarBuild | null => {
    if (status !== 'ok') return null;
    if (!rebarBuild) {
      rebarBuild = buildStructuralRebarGroup(source);
      group.add(rebarBuild.group);
      rebarBuild.group.visible = Boolean((group.userData.engineeringLayers as EngineeringLayers).rebar);
    }
    return rebarBuild;
  };
  const ensureTrusses = (): RoofTrussBuild | null => {
    if (status !== 'ok') return null;
    if (!trussBuild) {
      trussBuild = buildRoofTrussGroup(source);
      group.add(trussBuild.group);
      trussBuild.group.visible = Boolean((group.userData.engineeringLayers as EngineeringLayers).trusses);
    }
    return trussBuild;
  };
  group.userData.engineeringLazyBuild = { rebar: ensureRebar, trusses: ensureTrusses };
  setEngineeringLayers(group, DEFAULT_ENGINEERING_LAYERS);

  return {
    group,
    status,
    layers: { ...DEFAULT_ENGINEERING_LAYERS },
    ensureRebar,
    ensureTrusses,
    dispose: () => {
      const disposedMaterials = new Set<THREE.Material>();
      group.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        const xray = object.userData.engineeringXrayMaterial;
        const allMaterials = xray && !Array.isArray(xray) ? [...materials, xray] : materials;
        for (const current of allMaterials) {
          if (!disposedMaterials.has(current)) {
            disposedMaterials.add(current);
            current.dispose();
          }
        }
      });
      rebarBuild?.dispose();
      trussBuild?.dispose();
      group.clear();
    },
  };
}

export { setEngineeringLayers } from './engineeringLayers';
