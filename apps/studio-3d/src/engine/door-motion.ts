import * as THREE from 'three';
import type { Item, Wall } from '../types';
import type { Animatable, LeafBox } from '../generators/common';

export const STATIC_CLEARANCE = 15;
export const LEAF_CLEARANCE = 3;
export const ROOT_CLEARANCE = 1;
export const CORNER_CLEARANCE = 50;
export const PULL_RATIO = 0.72;
export const PHASE_SPLIT = 0.45;
export const MIN_DOOR_FOR_PULL = 85;

export type Targets = Map<string, number>;
export interface OpenPlan { targets: Targets; closeFirst: string[]; blocked: string[] }
export interface OBB { c: THREE.Vector3; A: [THREE.Vector3, THREE.Vector3, THREE.Vector3]; h: [number, number, number] }

export function overlap(a: OBB, b: OBB, eps = 0.05): boolean {
  const axes: THREE.Vector3[] = [...a.A, ...b.A];
  for (const x of a.A) for (const y of b.A) axes.push(new THREE.Vector3().crossVectors(x, y));
  const delta = b.c.clone().sub(a.c);
  for (const raw of axes) {
    if (raw.lengthSq() < 1e-8) continue;
    const axis = raw.normalize();
    const ra = a.h.reduce((sum, h, i) => sum + h * Math.abs(a.A[i].dot(axis)), 0);
    const rb = b.h.reduce((sum, h, i) => sum + h * Math.abs(b.A[i].dot(axis)), 0);
    if (Math.abs(delta.dot(axis)) >= ra + rb - eps) return false;
  }
  return true;
}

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

function staticBox(item: Item): OBB {
  return toOBB(itemMatrix(item), { center: [0, item.dims.h / 2, 0], half: [item.dims.w / 2, item.dims.h / 2, item.dims.d / 2], role: 'body' });
}

function firstAnim(list: Animatable[]) { return list.find((a) => !a.spin && a.prop === 'rotation'); }

function collides(item: Item, list: Animatable[], angle: number, others: Item[], entries: Map<string, Animatable[]>): boolean {
  const anim = firstAnim(list);
  if (!anim || !anim.boxes?.length) return false;
  const parent = itemMatrix(item);
  const pose = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, anim.axis === 'y' ? angle : 0, anim.axis === 'x' ? angle : 0));
  const leafMatrix = parent.clone().multiply(pose);
  for (const other of others) {
    if (!other.visible || other.id === item.id) continue;
    const target = staticBox(other);
    for (const box of anim.boxes) {
      if (overlap(toOBB(leafMatrix, box, box.role === 'root' ? ROOT_CLEARANCE : STATIC_CLEARANCE), target)) return true;
    }
    const otherAnim = firstAnim(entries.get(other.id) ?? []);
    if (otherAnim?.boxes) for (const box of otherAnim.boxes) if (overlap(toOBB(leafMatrix, box, LEAF_CLEARANCE), toOBB(itemMatrix(other), box, LEAF_CLEARANCE))) return true;
  }
  return false;
}

function maxSafeAngle(item: Item, list: Animatable[], items: Item[], entries: Map<string, Animatable[]>, desired: number): number {
  const anim = firstAnim(list);
  if (!anim) return 0;
  const max = Math.abs(desired - anim.closed) * 180 / Math.PI;
  let ok = 0;
  for (let deg = 1; deg <= Math.ceil(max); deg++) {
    const angle = anim.closed + Math.sign(anim.open - anim.closed) * Math.min(deg, max) * Math.PI / 180;
    if (collides(item, list, angle, items, entries)) return Math.max(0, ok);
    ok = deg;
  }
  return max;
}

export function computeSafeOpenTargets(input: { items: Item[]; entries: Map<string, Animatable[]>; walls?: Wall[]; openIds: string[]; requestIds: string[]; mode: 'single' | 'all' }): OpenPlan {
  const targets: Targets = new Map();
  const blocked: string[] = [];
  const closeFirst: string[] = [];
  const requests = input.mode === 'all' ? input.items.map((item) => item.id) : input.requestIds;
  const open = new Set(input.openIds);
  const accepted = new Set(requests);
  const requestedItems = input.items.filter((item) => accepted.has(item.id));
  const requestedOpenItems = requestedItems.filter((item) => firstAnim(input.entries.get(item.id) ?? []));
  const closingFirst = input.mode === 'all'
    ? requestedOpenItems.length > 1
    : requestedOpenItems.some((item) => open.has(item.id));
  if (closingFirst) {
    if (input.mode === 'all') closeFirst.push(...input.openIds.filter((id) => !accepted.has(id)));
    else closeFirst.push(...requestedItems.filter((item) => open.has(item.id)).map((item) => item.id));
  }
  for (const item of input.items) {
    const list = input.entries.get(item.id) ?? [];
    const isRequested = requests.includes(item.id);
    const opening = isRequested || open.has(item.id);
    if (!opening) continue;
    const anim = firstAnim(list);
    if (!anim) continue;
    const desired = anim.open;
    const safe = maxSafeAngle(item, list, input.items, input.entries, desired);
    const direction = Math.sign(desired - anim.closed);
    const target = anim.closed + direction * Math.min(Math.abs(desired - anim.closed), safe * Math.PI / 180);
    if (isRequested && Math.abs(target - anim.closed) < Math.PI / 180) blocked.push(item.id);
    targets.set(`${item.id}:${anim.leafId ?? 'door'}`, target);
  }
  return { targets, closeFirst, blocked };
}

export function planClose(ids: string[], entries: Map<string, Animatable[]>): OpenPlan {
  const targets: Targets = new Map();
  for (const id of ids) for (const anim of entries.get(id) ?? []) if (!anim.spin) targets.set(`${id}:${anim.leafId ?? 'door'}`, anim.closed);
  return { targets, closeFirst: [], blocked: [] };
}
