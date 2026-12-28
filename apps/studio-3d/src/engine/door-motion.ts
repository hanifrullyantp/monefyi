import * as THREE from 'three';
import type { Item, Wall } from '../types';
import type { Animatable, LeafBox } from '../generators/common';
import { cornerBaseDepth } from '../lib/concreteExisting';
import { DEFAULT_SETTINGS } from '../lib/constants';
import { detectCornerOrientation, wallVec } from './walls';

export const PULL_RATIO = 0.72;

export type Targets = Map<string, number>;
export interface OpenPlan { targets: Targets; closeFirst: string[]; blocked: string[]; limited: string[] }
export interface OBB { c: THREE.Vector3; A: [THREE.Vector3, THREE.Vector3, THREE.Vector3]; h: [number, number, number] }

function penetration(a: OBB, b: OBB, eps: number): number {
  const delta = b.c.clone().sub(a.c);
  let depth = Infinity;
  const check = (axis: THREE.Vector3) => {
    const ra = a.h[0] * Math.abs(a.A[0].dot(axis)) + a.h[1] * Math.abs(a.A[1].dot(axis)) + a.h[2] * Math.abs(a.A[2].dot(axis));
    const rb = b.h[0] * Math.abs(b.A[0].dot(axis)) + b.h[1] * Math.abs(b.A[1].dot(axis)) + b.h[2] * Math.abs(b.A[2].dot(axis));
    depth = Math.min(depth, ra + rb - Math.abs(delta.dot(axis)));
    return depth > eps;
  };
  for (const axis of a.A) if (!check(axis)) return 0;
  for (const axis of b.A) if (!check(axis)) return 0;
  const cross = new THREE.Vector3();
  for (const x of a.A) for (const y of b.A) {
    cross.crossVectors(x, y);
    if (cross.lengthSq() >= 1e-8 && !check(cross.normalize())) return 0;
  }
  return depth;
}

export const overlap = (a: OBB, b: OBB, eps = 0.05): boolean => penetration(a, b, eps) > eps;

export function toOBB(matrix: THREE.Matrix4, box: LeafBox, inflate = 0): OBB {
  const c = new THREE.Vector3(...box.center).applyMatrix4(matrix);
  const A = [0, 1, 2].map((i) => new THREE.Vector3().setFromMatrixColumn(matrix, i)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
  const h = A.map((axis, i) => box.half[i] * axis.length() + inflate) as [number, number, number];
  A.forEach((axis) => axis.normalize());
  return { c, A, h };
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const smooth = (u: number) => u * u * (3 - 2 * u);
export const phaseT = (p: number, phase: [number, number] = [0, 1]) => smooth(clamp((p - phase[0]) / Math.max(1e-6, phase[1] - phase[0]), 0, 1));
export const valueAt = (a: Animatable, open: number, p: number) => a.closed + (open - a.closed) * phaseT(p, a.phase);

function itemMatrix(item: Item) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(item.position.x, item.position.y, item.position.z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, THREE.MathUtils.degToRad(item.rotationY), 0)),
    new THREE.Vector3(1, 1, 1),
  );
}

export const targetKey = (id: string, anim: Animatable, index: number) => `${id}:${anim.leafId ?? (index === 0 ? 'door' : `leaf-${index + 1}`)}`;

type Bounds = { box: OBB; aabb: THREE.Box3 };
type Sweep = { start: Bounds; bounds: THREE.Box3; poses: Bounds[]; baseline: Map<Bounds, number> };
type Obstacle = { itemId?: string; leaf?: MotionLeaf; sweeps: Sweep[] };
type MotionLeaf = {
  anim: Animatable; key: string; boxes: LeafBox[]; descendants: MotionLeaf[];
  nodes: THREE.Object3D[]; itemMatrix: THREE.Matrix4;
};

function bodyBox(matrix: THREE.Matrix4, x: number, z: number, w: number, h: number, d: number): Bounds {
  return boundsOf(matrix, { center: [x, h / 2, z], half: [w / 2, h / 2, d / 2], role: 'body' });
}

function boundsOf(matrix: THREE.Matrix4, leaf: LeafBox): Bounds {
  const box = toOBB(matrix, leaf);
  const [x, y, z] = box.A;
  const [w, h, d] = box.h;
  const extent = new THREE.Vector3(
    Math.abs(x.x) * w + Math.abs(y.x) * h + Math.abs(z.x) * d,
    Math.abs(x.y) * w + Math.abs(y.y) * h + Math.abs(z.y) * d,
    Math.abs(x.z) * w + Math.abs(y.z) * h + Math.abs(z.z) * d,
  );
  return { box, aabb: new THREE.Box3(box.c.clone().sub(extent), box.c.clone().add(extent)) };
}

function obstacleFor(boxes: Bounds[], itemId?: string): Obstacle {
  return { itemId, sweeps: boxes.map((start) => ({ start, bounds: start.aabb.clone(), poses: [start], baseline: new Map() })) };
}

function cabinetObstacle(item: Item, items: Item[], walls: Wall[]): Obstacle {
  const matrix = itemMatrix(item);
  const { w, h, d } = item.dims;
  if (item.type !== 'corner_base' && item.type !== 'corner_wall') return obstacleFor([bodyBox(matrix, 0, 0, w, h, d)], item.id);
  const handedness = detectCornerOrientation(item, items, walls) === 'right' ? 1 : -1;
  const depth = Math.min(w, d, item.type === 'corner_wall' ? DEFAULT_SETTINGS.wallDepth : cornerBaseDepth(w, d));
  return obstacleFor([
    bodyBox(matrix, 0, (depth - d) / 2, w, h, depth),
    bodyBox(matrix, handedness * (w - depth) / 2, depth / 2, depth, h, d - depth),
  ], item.id);
}

function wallObstacle(wall: Wall): Obstacle {
  const { angle, length, normal } = wallVec(wall);
  // Same wall slab as buildRoom; the wall line is its interior face.
  const thickness = 120;
  const matrix = new THREE.Matrix4().makeRotationY(angle).setPosition(
    (wall.start.x + wall.end.x - normal.x * thickness) / 2, 0,
    (wall.start.z + wall.end.z - normal.z * thickness) / 2,
  );
  return obstacleFor([bodyBox(matrix, 0, 0, length + thickness, 2800, thickness)]);
}

function geometryBoxes(anim: Animatable, animated: Set<THREE.Object3D>): LeafBox[] {
  const body = new THREE.Box3();
  const handle = new THREE.Box3();
  const bounds = (box: THREE.Box3, role: LeafBox['role']): LeafBox => ({
    center: box.getCenter(new THREE.Vector3()).toArray(),
    half: box.getSize(new THREE.Vector3()).multiplyScalar(0.5).toArray(), role,
  });
  function visit(node: THREE.Object3D, matrix: THREE.Matrix4, isHandle: boolean) {
    const mesh = node as THREE.Mesh;
    const onHandle = isHandle || !!node.userData.isHandle;
    if (mesh.isMesh && (onHandle || !anim.boxes)) {
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      if (mesh.geometry.boundingBox) (onHandle ? handle : body).union(mesh.geometry.boundingBox.clone().applyMatrix4(matrix));
    }
    for (const child of node.children) {
      if (!animated.has(child) && child.visible) visit(child, matrix.clone().multiply(localMatrix(child)), onHandle);
    }
  }
  if (anim.boxes?.some((box) => box.role === 'handle')) return anim.boxes;
  visit(anim.obj, new THREE.Matrix4(), false);
  return [...(anim.boxes ?? (body.isEmpty() ? [] : [bounds(body, 'body')])), ...(handle.isEmpty() ? [] : [bounds(handle, 'handle')])];
}

function localMatrix(node: THREE.Object3D, anim?: Animatable, value?: number): THREE.Matrix4 {
  if (value === undefined || !anim) return node.matrixAutoUpdate
    ? new THREE.Matrix4().compose(node.position, node.quaternion, node.scale)
    : node.matrix;
  const position = node.position.clone();
  const rotation = node.rotation.clone();
  if (anim.prop === 'position') position[anim.axis] = value;
  else rotation[anim.axis] = value;
  return new THREE.Matrix4().compose(position, new THREE.Quaternion().setFromEuler(rotation), node.scale);
}

function motionLeaves(item: Item, list: Animatable[], root?: THREE.Object3D): MotionLeaf[] {
  const matrix = itemMatrix(item);
  const animated = new Set(list.map(({ obj }) => obj));
  const leaves = list.flatMap((anim, index): MotionLeaf[] => {
    if (anim.spin) return [];
    const nodes = [anim.obj];
    for (let node = anim.obj.parent; node && node !== root; node = node.parent) {
      // Without a registered group, the top-level generator group is the item root.
      if (!root && (!node.parent || node.parent instanceof THREE.Scene ||
          (node.userData.itemId === item.id && node.parent.userData.itemId !== item.id))) break;
      nodes.unshift(node);
    }
    return [{ anim, key: targetKey(item.id, anim, index), boxes: geometryBoxes(anim, animated), nodes, itemMatrix: matrix, descendants: [] }];
  });
  for (const leaf of leaves) leaf.descendants = leaves.filter((child) => child !== leaf && child.nodes.includes(leaf.anim.obj));
  return leaves.sort((a, b) => (a.anim.phase?.[0] ?? 0) - (b.anim.phase?.[0] ?? 0) || a.nodes.length - b.nodes.length);
}

function poseOf(leaf: MotionLeaf, values: Map<Animatable, number>, nodeAnims: Map<THREE.Object3D, Animatable>): Bounds[] {
  const matrix = leaf.itemMatrix.clone();
  for (const node of leaf.nodes) {
    const anim = nodeAnims.get(node);
    matrix.multiply(localMatrix(node, anim, anim && (values.get(anim) ?? anim.closed)));
  }
  return leaf.boxes.map((box) => boundsOf(matrix, box));
}

function appendPose(sweeps: Sweep[], boxes: Bounds[]): void {
  boxes.forEach((box, i) => {
    const sweep = sweeps[i];
    sweep.poses.push(box);
    sweep.bounds.union(box.aabb);
  });
}

function hitsSweep(box: Bounds, start: Bounds, sweep: Sweep): boolean {
  if (!sweep.bounds.intersectsBox(box.aabb)) return false;
  // A touching or overlapping closed face (e.g. inset fronts in a tight fit)
  // can move away; motion must not deepen that overlap.
  let baseline = sweep.baseline.get(start);
  if (baseline === undefined) {
    baseline = sweep.start.aabb.intersectsBox(start.aabb) ? penetration(start.box, sweep.start.box, 0.05) : 0;
    sweep.baseline.set(start, baseline);
  }
  const tolerance = baseline + 0.05;
  return sweep.poses.some((other) => other.aabb.intersectsBox(box.aabb) && overlap(box.box, other.box, tolerance));
}

function stepsFor(a: Animatable, distance: number): number {
  return Math.max(1, Math.ceil(Math.abs(distance) / (a.prop === 'rotation' ? Math.PI / 360 : 3)));
}

type OpenInput = {
  items: Item[]; entries: Map<string, Animatable[]>; walls?: Wall[]; openIds: string[];
  requestIds: string[]; mode: 'single' | 'all'; groups?: Map<string, THREE.Object3D>; scheduled?: Targets;
};

export function computeSafeOpenTargets(input: OpenInput): OpenPlan {
  const { items, entries, walls = [], requestIds, openIds, mode, groups, scheduled } = input;
  const plan: OpenPlan = { targets: new Map(), closeFirst: [], blocked: [], limited: [] };
  const requested = new Set(requestIds);
  const open = new Set(openIds);
  const visible = items.filter((item) => item.visible);
  const leavesByItem = new Map(visible.map((item) => [item.id, motionLeaves(item, entries.get(item.id) ?? [], groups?.get(item.id))]));
  const nodeAnims = new Map([...leavesByItem.values()].flat().map(({ anim }) => [anim.obj, anim]));
  const obstacles = visible.map((item) => cabinetObstacle(item, visible, walls)).concat(walls.map(wallObstacle));
  const moving = new Map<MotionLeaf, Obstacle>();
  const values = new Map<Animatable, number>();
  for (const [id, leaves] of leavesByItem) {
    for (const leaf of leaves) {
      if (!requested.has(id)) values.set(leaf.anim, leaf.anim.obj[leaf.anim.prop][leaf.anim.axis]);
    }
  }
  for (const [id, leaves] of leavesByItem) for (const leaf of leaves) {
    const obstacle = obstacleFor(poseOf(leaf, values, nodeAnims), id);
    obstacle.leaf = leaf;
    moving.set(leaf, obstacle);
    obstacles.push(obstacle);
  }
  // Retain the remaining travel of previously scheduled leaves as obstacles.
  for (const [id, leaves] of leavesByItem) {
    if (requested.has(id)) continue;
    const opening = open.has(id);
    for (const leaf of opening ? leaves : [...leaves].reverse()) {
      const { anim, key, descendants } = leaf;
      const start = values.get(anim) ?? anim.closed;
      const end = opening ? scheduled?.get(key) ?? anim.open : anim.closed;
      if (start === end) continue;
      const steps = stepsFor(anim, end - start);
      for (let step = 1; step <= steps; step++) {
        values.set(anim, start + (end - start) * step / steps);
        for (const part of [leaf, ...descendants]) appendPose(moving.get(part)!.sweeps, poseOf(part, values, nodeAnims));
      }
    }
  }
  if (mode === 'single') plan.closeFirst = openIds.filter((id) => requested.has(id) && leavesByItem.get(id)?.length);

  for (const [id, leaves] of leavesByItem) {
    if (!requested.has(id) || !leaves.length) continue;
    let moved = false;
    let limited = false;
    for (const leaf of leaves) {
      const { anim, key, descendants } = leaf;
      const affected = [leaf, ...descendants];
      const candidates = obstacles.filter(({ itemId, leaf: other }) => {
        if (itemId !== id) return true;
        if (!other || affected.includes(other) || other.descendants.includes(leaf)) return false;
        // Sliding panels of one unit are designed to stack along separate rails.
        return anim.obj.userData.tag !== 'door-sliding' || other.anim.obj.userData.tag !== 'door-sliding';
      });
      const steps = stepsFor(anim, anim.open - anim.closed);
      let safe = anim.closed;
      for (let step = 1; step <= steps; step++) {
        const next = anim.closed + (anim.open - anim.closed) * step / steps;
        values.set(anim, next);
        const poses = affected.map((part) => poseOf(part, values, nodeAnims));
        const collision = poses.some((boxes, index) => boxes.some((box, boxIndex) =>
          candidates.some(({ sweeps }) => sweeps.some((sweep) => hitsSweep(box, moving.get(affected[index])!.sweeps[boxIndex].start, sweep)))));
        if (collision) break;
        safe = next;
        affected.forEach((part, i) => appendPose(moving.get(part)!.sweeps, poses[i]));
      }
      values.set(anim, safe);
      plan.targets.set(key, safe);
      moved ||= Math.abs(safe - anim.closed) > 1e-6;
      limited ||= Math.abs(safe - anim.open) > 1e-6;
    }
    if (!moved && limited) plan.blocked.push(id);
    else if (limited) plan.limited.push(id);
  }
  return plan;
}

export function planClose(ids: string[], entries: Map<string, Animatable[]>): OpenPlan {
  const targets: Targets = new Map();
  for (const id of ids) (entries.get(id) ?? []).forEach((anim, index) => {
    if (!anim.spin) targets.set(targetKey(id, anim, index), anim.closed);
  });
  return { targets, closeFirst: [], blocked: [], limited: [] };
}
