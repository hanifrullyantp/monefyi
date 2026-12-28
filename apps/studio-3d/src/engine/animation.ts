// 3D Intero — Animation Controller: Open Mode per-item atau serentak dengan stagger cascade (GSAP)
import gsap from 'gsap';
import * as THREE from 'three';
import type { Animatable } from '../generators/common';
import { computeSafeOpenTargets, planClose, targetKey, type OpenPlan } from './door-motion';
import type { Item, Wall } from '../types';

export class AnimationController {
  private entries = new Map<string, Animatable[]>();
  private openSet = new Set<string>();
  private groups = new Map<string, THREE.Object3D>();
  private targets = new Map<string, number>();
  private solvedOpen = new Set<string>();
  private openSeq = 0;

  constructor(private readonly onUpdate?: () => void) {}

  get openCount() { return this.openSet.size; }
  get openIds(): string[] { return [...this.openSet]; }
  isOpen(id: string) { return this.openSet.has(id); }

  register(id: string, list: Animatable[]) {
    this.unregister(id, true);
    // Semua daun harus memiliki kunci yang stabil. Tanpa ini beberapa generator
    // memakai fallback `door` yang sama dan target solver dapat saling menimpa.
    list.forEach((a, index) => { a.leafId ??= `${id}:leaf-${index + 1}`; });
    this.entries.set(id, list);
    if (this.openSet.has(id)) {
      list.forEach((anim, index) => {
        const key = targetKey(id, anim, index);
        const target = this.targets.get(key);
        this.apply(anim, true, 0, true, target ?? (this.solvedOpen.has(id) ? anim.closed : undefined));
      });
    }
    this.syncLedTriggers(id);
  }

  unregister(id: string, keepPose = false) {
    const prev = this.entries.get(id);
    prev?.forEach((anim, index) => {
      gsap.killTweensOf(anim.obj[anim.prop], anim.axis);
      if (!keepPose) this.targets.delete(targetKey(id, anim, index));
    });
    if (!keepPose) {
      this.openSet.delete(id);
      this.solvedOpen.delete(id);
    }
    this.entries.delete(id);
  }

  private apply(a: Animatable, open: boolean, delay: number, instant = false, targetOverride?: number, phaseDuration?: number) {
    const target = a.obj[a.prop];
    gsap.killTweensOf(target, a.axis);
    if (a.spin) {
      if (open) {
        if (instant) { target[a.axis] = a.closed; this.onUpdate?.(); }
        gsap.to(target, { [a.axis]: '+=6.283185', duration: a.duration, ease: 'none', repeat: -1, delay, onUpdate: this.onUpdate });
      } else if (instant) { target[a.axis] = a.closed; this.onUpdate?.(); }
      else gsap.to(target, { [a.axis]: a.closed, duration: 0.6, ease: 'power2.out', onUpdate: this.onUpdate });
      return;
    }
    const value = targetOverride ?? (open ? a.open : a.closed);
    if (instant) { target[a.axis] = value; this.onUpdate?.(); return; }
    const from = target[a.axis] as number;
    if (value === from) return;
    const phase = a.phase && phaseDuration !== undefined ? a.phase : undefined;
    const duration = phase && phaseDuration !== undefined ? (phase[1] - phase[0]) * phaseDuration
      : (open ? a.duration : a.duration * 0.8) * Math.abs(value - from) / Math.max(0.001, Math.abs(a.open - a.closed));
    const offset = phase && phaseDuration !== undefined ? (open ? phase[0] : 1 - phase[1]) * phaseDuration : open ? a.delay : 0;
    gsap.to(target, { [a.axis]: value, duration, delay: delay + offset, ease: open ? 'expo.out' : 'power2.inOut', onUpdate: this.onUpdate });
  }

  /** Buka/tutup daftar item tertentu. */
  setOpenFor(ids: string[], open: boolean, instant = false): Promise<void> {
    const waits: Promise<void>[] = [];
    let i = 0;
    for (const id of ids) {
      const list = this.entries.get(id);
      if (open) this.openSet.add(id); else {
        this.openSet.delete(id);
        this.solvedOpen.delete(id);
      }
      if (list) {
        const stagger = instant ? 0 : Math.min(i * 0.05, 1.2);
        const phaseDuration = aDuration(list, open);
        list.forEach((anim, index) => {
          const key = targetKey(id, anim, index);
          if (!open) this.targets.delete(key);
          this.apply(anim, open, stagger, instant, this.targets.get(key), phaseDuration);
        });
        if (!instant) waits.push(new Promise((resolve) => gsap.delayedCall(Math.max(0, aDuration(list, open) + stagger), resolve)));
      }
      this.syncLedTriggers(id);
      i++;
    }
    return Promise.all(waits).then(() => undefined);
  }

  /** Buka/tutup SEMUA item terdaftar. */
  setOpenAll(open: boolean, instant = false) { return this.setOpenFor([...this.entries.keys()], open, instant); }

  /** Merencanakan dan menjalankan pose pintu. Seq lama menjadi superseded. */
  setOpenItems(items: Item[], walls: Wall[], ids: string[], open: boolean, mode: 'single' | 'all' = 'single', instant = false): Promise<OpenPlan | undefined> {
    const seq = ++this.openSeq;
    const requests = open && mode === 'all' ? ids.filter((id) => !this.openSet.has(id)) : ids;
    if (requests.length === 0) return Promise.resolve(planClose([], this.entries));
    const plan = open
      ? computeSafeOpenTargets({ items, walls, entries: this.entries, openIds: this.openIds, requestIds: requests, mode, groups: this.groups, scheduled: this.targets })
      : planClose(requests, this.entries);
    if (!open) return this.setOpenFor(requests, false, instant).then(() => seq === this.openSeq ? plan : undefined);

    const run = async () => {
      if (plan.closeFirst.length) await this.setOpenFor(plan.closeFirst, false, instant);
      if (seq !== this.openSeq) return undefined;
      const requested = new Set(requests);
      const blocked = new Set(plan.blocked);
      const accepted = items.filter(({ id, visible }) => visible && requested.has(id) && !blocked.has(id) &&
        this.entries.get(id)?.some((anim) => anim.spin || anim.open !== anim.closed)).map(({ id }) => id);
      for (const id of accepted) {
        this.solvedOpen.add(id);
        for (const [index, anim] of (this.entries.get(id) ?? []).entries()) {
          const key = targetKey(id, anim, index);
          const value = plan.targets.get(key);
          if (value !== undefined) this.targets.set(key, value);
        }
      }
      await this.setOpenFor(accepted, true, instant);
      return seq === this.openSeq ? plan : undefined;
    };
    return run();
  }

  attachGroup(id: string, group: THREE.Object3D) { this.groups.set(id, group); this.syncLedTriggers(id); }
  detachGroup(id: string) { this.groups.delete(id); }
  /** LED dengan trigger "nyala saat pintu dibuka" mengikuti state open item induknya. */
  private syncLedTriggers(id: string) {
    const g = this.groups.get(id);
    if (!g) return;
    g.traverse((o) => {
      if (o.userData.ledTrigger === 'onOpen') {
        const on = this.openSet.has(id);
        o.traverse((c) => {
          const l = c as THREE.PointLight;
          if (l.isLight) l.intensity = on ? (l.userData.baseIntensity as number) : 0;
          const m = c as THREE.Mesh;
          if (m.isMesh && m.userData.isLed) (m.material as THREE.MeshStandardMaterial).emissiveIntensity = on ? 2 : 0.15;
        });
      }
    });
  }

  dispose() { for (const id of [...this.entries.keys()]) this.unregister(id); this.groups.clear(); this.openSet.clear(); }
}

function aDuration(list: Animatable[], open: boolean) {
  return Math.max(0, ...list.filter((a) => !a.spin).map((a) => a.duration * (open ? 1 : 0.8)));
}

/** Explode view: pisahkan anak langsung group secara radial. */
export function setExplode(group: THREE.Object3D, on: boolean, distance = 100) {
  const center = new THREE.Vector3();
  const bb = new THREE.Box3().setFromObject(group);
  bb.getCenter(center); group.worldToLocal(center);
  for (const child of group.children) {
    if (on) {
      if (!child.userData.explodeBase) child.userData.explodeBase = child.position.clone();
      const dir = child.position.clone().sub(center);
      if (dir.lengthSq() < 1) dir.set(0, 1, 0.3);
      dir.normalize();
      gsap.to(child.position, { x: child.userData.explodeBase.x + dir.x * distance, y: child.userData.explodeBase.y + dir.y * distance, z: child.userData.explodeBase.z + dir.z * distance, duration: 0.6, ease: 'expo.out' });
    } else if (child.userData.explodeBase) {
      const b = child.userData.explodeBase as THREE.Vector3;
      gsap.to(child.position, { x: b.x, y: b.y, z: b.z, duration: 0.5, ease: 'power2.inOut' });
    }
  }
}

export interface ExplodePart { position: THREE.Vector3; localAxis: THREE.Vector3; amount: number; base?: THREE.Vector3 }

export function explodedPartPosition(base: THREE.Vector3, localAxis: THREE.Vector3, amount: number, rotationYDeg: number): THREE.Vector3 {
  return base.clone().add(localAxis.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(rotationYDeg)).multiplyScalar(amount));
}

export function applyExplodeParts(parts: readonly ExplodePart[], amount: number, rotationYDeg: number): void {
  for (const part of parts) {
    part.base ??= part.position.clone();
    part.position.copy(amount <= 0 ? part.base : explodedPartPosition(part.base, part.localAxis, amount * part.amount, rotationYDeg));
  }
}

export function resetExplodeParts(parts: readonly ExplodePart[]): void {
  for (const part of parts) if (part.base) part.position.copy(part.base);
}

export function explodeHouseOffset(level: number, activeLevel: number, amount: number, roof = false): number {
  if (roof) return amount * (activeLevel + 1);
  return level > activeLevel ? amount * (level - activeLevel) : level < activeLevel ? -amount * (activeLevel - level) : 0;
}

export function withTemporaryVisibility<T>(objects: readonly THREE.Object3D[], visible: boolean, capture: () => T): T {
  const saved = objects.map((object) => ({ object, visible: object.visible }));
  try {
    for (const item of saved) item.object.visible = visible;
    return capture();
  } finally {
    for (const item of saved) item.object.visible = item.visible;
  }
}
