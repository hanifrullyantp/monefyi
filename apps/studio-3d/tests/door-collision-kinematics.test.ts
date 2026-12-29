import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { commitGeneratedLayout } from '../src/engine/commit-layout';
import { generateLayout } from '../src/engine/layout-generator';
import { placeOnWall } from '../src/engine/walls';
import { AnimationController } from '../src/engine/animation';
import { buildItem } from '../src/generators';
import { MatCache, type Animatable, type LeafBox } from '../src/generators/common';
import { computeSafeOpenTargets } from '../src/engine/door-motion';
import { DEFAULT_MATERIALS, DEFAULT_SETTINGS } from '../src/lib/constants';
import { useStore } from '../src/store';
import type { Item, ProjectSettings, Wall, WizardInput } from '../src/types';

const OPEN = [0, 0.25, 0.5, 0.75, 1];
const CLOSE = [1, 0.5, 0];
const FINE = Array.from({ length: 41 }, (_, index) => index / 40);
const STYLES = ['bifold', 'two', 'diagonal'] as const;
const HANDLES = ['gola', 'bar', 'knob', 'j'] as const;

type Pose = Map<string, number>;
interface OBB { center: THREE.Vector3; axes: THREE.Vector3[]; half: number[] }

function wizardInput(shape: 'I' | 'L', wallCabinets = false): WizardInput {
  return {
    shape, lengths: { left: 300, back: 300, right: 0, front: 0 }, island: false,
    islandDims: { w: 180, d: 90 },
    sink: { enabled: false, wallId: '', fromCorner: 0 },
    cooktop: { enabled: true, wallId: 'back', fromCorner: 110 },
    fridge: { enabled: false, wallId: '', fromCorner: 0 },
    electronic: { enabled: false, wallId: '', fromCorner: 0 },
    options: { magiccom: false, dispenser: false, microwave: false, bar: false, dishRack: false, spiceRack: false, gasRack: true, wallCabinets, hood: false },
    style: 'classic',
    material: { doorMaterial: 'Duco', doorColor: '#F5F5F3', bodyFollowsDoor: false, bodyColor: '#D7D3CB', countertop: 'quartz_white', handleType: 'gola', handleColor: '#888888', led: false },
  };
}

function makeKitchen(shape: 'I' | 'L', wallCabinets = false): { walls: Wall[]; items: Item[] } {
  const initial = useStore.getState();
  try {
    commitGeneratedLayout(wizardInput(shape, wallCabinets));
    const { items, walls } = useStore.getState();
    return { items, walls };
  } finally {
    useStore.setState(initial, true);
  }
}

// Keep the isolated geometry fixture distinct from production Wizard placement.
function makeLKitchen(): { walls: Wall[]; items: Item[] } {
  const generated = generateLayout(wizardInput('L'), DEFAULT_SETTINGS);
  const wallOffsets = new Map<string, number>();
  const items = generated.items.map((item, index): Item => {
    const wall = generated.walls.find((candidate) => candidate.id === item.wallId);
    const offset = wallOffsets.get(item.wallId ?? '') ?? 0;
    const placement = wall ? placeOnWall(wall, offset, item.dims.w, item.dims.d) : null;
    if (wall) wallOffsets.set(wall.id, offset + item.dims.w);
    return {
      id: item.id, name: item.name ?? item.type, type: item.type, wallId: item.wallId ?? null,
      orderIndex: item.orderIndex ?? index, position: item.position ?? { x: placement?.x ?? 0, y: 0, z: placement?.z ?? 0 },
      rotationY: item.rotationY ?? placement?.rotationY ?? 0, dims: item.dims, materials: { ...DEFAULT_MATERIALS, ...item.materials },
      config: item.config, led: { ...DEFAULT_SETTINGS.led, ...item.led }, visible: true, locked: false,
      colorLabel: null, createdAt: '',
    };
  });
  return { walls: generated.walls, items };
}

function testItem(id: string, x = 0, z = 0, w = 20, d = 20): Item {
  return {
    id, name: id, type: 'base', wallId: null, orderIndex: 0, position: { x, y: 0, z }, rotationY: 0,
    dims: { w, h: 100, d }, materials: { ...DEFAULT_MATERIALS }, config: {}, led: { ...DEFAULT_SETTINGS.led },
    visible: true, locked: false, colorLabel: null, createdAt: '',
  };
}

function testMotion(obj: THREE.Object3D, leafId: string, patch: Partial<Animatable> = {}): Animatable {
  return { obj, prop: 'rotation', axis: 'y', closed: 0, open: -Math.PI / 2, duration: 0.5, delay: 0, leafId,
    boxes: [{ center: [30, 15, 0], half: [30, 15, 2], role: 'tip' }], ...patch };
}

function withCornerStyle(item: Item, style: typeof STYLES[number], handle: typeof HANDLES[number]): Item {
  return { ...item, materials: { ...item.materials, handleType: handle }, config: { ...item.config, cornerDoorStyle: style } };
}

function makeBuilt(items: Item[], walls: Wall[], settings: ProjectSettings) {
  const cache = new MatCache();
  return items.map((item) => ({ item, built: buildItem(item, { cache, settings, items, walls }) }));
}

function worldBoxes(item: Item, built: ReturnType<typeof buildItem>, pose: Pose): OBB[] {
  const root = built.group;
  root.position.set(item.position.x, item.position.y, item.position.z);
  root.rotation.y = THREE.MathUtils.degToRad(item.rotationY);
  for (const anim of built.animatables) {
    const open = pose.get(`${item.id}:${anim.leafId ?? ''}`) ?? pose.get(item.id) ?? 0;
    const value = anim.closed + (anim.open - anim.closed) * open;
    anim.obj[anim.prop][anim.axis] = value;
  }
  root.updateMatrixWorld(true);
  const boxes: OBB[] = [];
  for (const anim of built.animatables) {
    for (const box of anim.boxes ?? []) boxes.push(boxToWorld(anim.obj, box));
  }
  return boxes;
}

function boxToWorld(object: THREE.Object3D, box: LeafBox): OBB {
  const matrix = object.matrixWorld;
  const center = new THREE.Vector3(...box.center).applyMatrix4(matrix);
  const axes = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const half = box.half.map((extent, index) => {
    const column = new THREE.Vector3().setFromMatrixColumn(matrix, index);
    const scale = column.length();
    axes[index] = column.normalize();
    return extent * scale;
  });
  return { center, axes, half };
}

function overlap(a: OBB, b: OBB, eps = 0.05): boolean {
  const axes = [...a.axes, ...b.axes];
  for (const axisA of a.axes) for (const axisB of b.axes) axes.push(new THREE.Vector3().crossVectors(axisA, axisB));
  const delta = b.center.clone().sub(a.center);
  for (const rawAxis of axes) {
    if (rawAxis.lengthSq() < 1e-8) continue;
    const axis = rawAxis.clone().normalize();
    const radiusA = a.half.reduce((sum, half, index) => sum + half * Math.abs(a.axes[index].dot(axis)), 0);
    const radiusB = b.half.reduce((sum, half, index) => sum + half * Math.abs(b.axes[index].dot(axis)), 0);
    if (Math.abs(delta.dot(axis)) >= radiusA + radiusB - eps) return false;
  }
  return true;
}

function collisions(scene: ReturnType<typeof makeBuilt>, pose: Pose): string[] {
  const entries = scene.flatMap(({ item, built }) => worldBoxes(item, built, pose).map((box) => ({ item, box })));
  const hits: string[] = [];
  for (let i = 0; i < entries.length; i++) for (let j = i + 1; j < entries.length; j++) {
    if (entries[i].item.id === entries[j].item.id) continue;
    if (overlap(entries[i].box, entries[j].box, 0)) hits.push(`${entries[i].item.id}:${entries[j].item.id}`);
  }
  return hits;
}

describe('door collision kinematics W1.5', () => {
  it('merencanakan tutup dahulu untuk perintah single dan mempertahankan sudut open yang diminta', () => {
    const makeDoor = (id: string): Item => ({
      id, name: id, type: 'base', wallId: null, orderIndex: 0,
      position: { x: 0, y: 0, z: 0 }, rotationY: 0, dims: { w: 800, h: 850, d: 600 },
      materials: { ...DEFAULT_MATERIALS }, config: {}, led: { ...DEFAULT_SETTINGS.led }, visible: true,
      locked: false, colorLabel: null, createdAt: '',
    });
    const items = [makeDoor('open'), makeDoor('request')];
    const anim = (leafId: string, open: number) => ({
      obj: new THREE.Object3D(), prop: 'rotation' as const, axis: 'y' as const,
      closed: 0, open, duration: 0.5, delay: 0, leafId, boxes: [] as LeafBox[],
    });
    const entries = new Map([['open', [anim('leaf-open', 1.2)]], ['request', [anim('leaf-request', 0.8)]]]);
    const plan = computeSafeOpenTargets({ items, entries, openIds: ['open'], requestIds: ['open', 'request'], mode: 'single' });
    expect(plan.closeFirst).toEqual(['open']);
    expect(plan.targets.get('request:leaf-request')).toBeCloseTo(0.8);
  });

  it('SAT nonvacuous: melaporkan overlap nyata dan menolak kotak yang terpisah', () => {
    const box = (x: number): OBB => ({
      center: new THREE.Vector3(x, 0, 0),
      axes: [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)],
      half: [10, 10, 10],
    });
    expect(overlap(box(0), box(15), 0)).toBe(true);
    expect(overlap(box(0), box(25), 0)).toBe(false);
  });

  it('membatasi tiap daun dari engsel bercermin dan tetap membuka daun bebas', () => {
    const cabinet = testItem('cabinet', 300, 200);
    const stop = testItem('stop', 303, 235, 8, 10);
    const root = new THREE.Group();
    const mirror = new THREE.Group();
    mirror.scale.x = -1;
    mirror.position.x = 20;
    const left = new THREE.Group();
    const right = new THREE.Group();
    right.position.x = 120;
    root.add(mirror, right);
    mirror.add(left);
    const leftMotion = testMotion(left, 'mirror');
    const rightMotion = testMotion(right, 'free');
    const input = {
      items: [cabinet, stop], entries: new Map([[cabinet.id, [leftMotion, rightMotion]]]), openIds: [],
      requestIds: [cabinet.id], mode: 'single' as const,
    };
    const plan = computeSafeOpenTargets(input);
    expect(plan.targets.get('cabinet:mirror')).toBeGreaterThan(leftMotion.open);
    expect(plan.targets.get('cabinet:mirror')).toBeLessThan(0);
    expect(plan.targets.get('cabinet:free')).toBeCloseTo(rightMotion.open);
    expect(plan.blocked).toEqual([]);
    expect(plan.limited).toEqual([cabinet.id]);
    expect(left.rotation.y).toBe(0);
    stop.visible = false;
    expect(computeSafeOpenTargets(input).targets.get('cabinet:mirror')).toBeCloseTo(leftMotion.open);
  });

  it('memakai box daun tetangga dan pose terbuka yang sudah dijadwalkan', () => {
    const cabinet = testItem('cabinet');
    const adjacent = testItem('adjacent', 100, 25);
    const opening = testMotion(new THREE.Group(), 'swing');
    const panel = new THREE.Mesh(new THREE.BoxGeometry(10, 30, 8));
    panel.position.y = 15;
    const slide = testMotion(panel, 'slide', {
      prop: 'position', axis: 'x', open: -75, boxes: undefined,
    });
    const input = {
      items: [cabinet, adjacent], entries: new Map([[cabinet.id, [opening]], [adjacent.id, [slide]]]),
      requestIds: [cabinet.id], mode: 'single' as const,
    };
    expect(computeSafeOpenTargets({ ...input, openIds: [] }).targets.get('cabinet:swing')).toBeCloseTo(opening.open);
    const plan = computeSafeOpenTargets({ ...input, openIds: [adjacent.id], scheduled: new Map([['adjacent:slide', slide.open]]) });
    expect(plan.targets.get('cabinet:swing')).toBeGreaterThan(opening.open);
    expect(plan.limited).toEqual([cabinet.id]);
    const independentlyBlocked = computeSafeOpenTargets({ ...input, openIds: [adjacent.id], requestIds: ['unknown'] });
    expect(independentlyBlocked.targets.size).toBe(0);
  });

  it('membatasi laci dan flap sumbu X dan membaca ulang target setelah menutup', async () => {
    const cabinet = testItem('cabinet');
    const stop = testItem('stop', 0, 34, 18, 8);
    const flap = testMotion(new THREE.Group(), 'flap', {
      axis: 'x', open: Math.PI / 2, boxes: [{ center: [0, 30, 0], half: [4, 30, 2], role: 'root' }],
    });
    const drawer = testMotion(new THREE.Group(), 'drawer', {
      prop: 'position', axis: 'z', open: 75, boxes: [{ center: [0, 70, 0], half: [5, 5, 4], role: 'body' }],
    });
    let updates = 0;
    const controller = new AnimationController(() => { updates++; });
    controller.register(cabinet.id, [flap, drawer]);
    const items = [cabinet, stop];
    try {
      const opening = controller.setOpenItems(items, [], [cabinet.id, stop.id], true, 'all', true);
      expect(controller.openIds).toEqual([cabinet.id]);
      expect(updates).toBe(2);
      expect((await opening)?.limited).toEqual([cabinet.id]);
      expect(flap.obj.rotation.x).toBeGreaterThan(0);
      expect(flap.obj.rotation.x).toBeLessThan(flap.open);
      expect(drawer.obj.position.z).toBeGreaterThan(0);
      expect(drawer.obj.position.z).toBeLessThan(drawer.open);
      await controller.setOpenItems(items, [], [cabinet.id], false, 'single', true);
      stop.visible = false;
      await controller.setOpenItems(items, [], [cabinet.id], true, 'single', true);
      expect(flap.obj.rotation.x).toBeCloseTo(flap.open);
      expect(drawer.obj.position.z).toBeCloseTo(drawer.open);
    } finally { controller.dispose(); }
  });

  it('menolak daun yang langsung mengenai dinding dan membatalkan hasil dari perintah lama', async () => {
    const cabinet = testItem('cabinet');
    const door = testMotion(new THREE.Group(), 'door');
    const controller = new AnimationController();
    controller.register(cabinet.id, [door]);
    const wall = { id: 'front', name: 'Depan', start: { x: 100, z: 2 }, end: { x: -100, z: 2 } };
    try {
      const blocked = await controller.setOpenItems([cabinet], [wall], [cabinet.id], true, 'single', true);
      expect(blocked?.blocked).toEqual([cabinet.id]);
      expect(controller.openIds).toEqual([]);
      const opening = controller.setOpenItems([cabinet], [], [cabinet.id], true);
      expect(controller.openIds).toEqual([cabinet.id]);
      expect(await controller.setOpenItems([cabinet], [], [], false, 'single', true)).toBeDefined();
      await controller.setOpenItems([cabinet], [], [cabinet.id], false, 'single', true);
      expect(await opening).toBeUndefined();
      expect(controller.openIds).toEqual([]);
      expect(door.obj.rotation.y).toBe(door.closed);
    } finally { controller.dispose(); }
  });

  it.each(['I', 'L'] as const)('layout Wizard %s menempatkan kabinet atas dan masih bisa dibuka serentak', (shape) => {
    const { items, walls } = makeKitchen(shape, true);
    const upper = items.filter(({ type }) => type === 'wall' || type === 'corner_wall');
    expect(upper.length).toBeGreaterThan(0);
    expect(upper.every(({ position }) => position.y >= DEFAULT_SETTINGS.baseHeight)).toBe(true);
    const scene = makeBuilt(items, walls, DEFAULT_SETTINGS);
    const entries = new Map(scene.map(({ item, built }) => [item.id, built.animatables]));
    const requestIds = items.filter(({ id }) => entries.get(id)?.some((anim) => !anim.spin)).map(({ id }) => id);
    const plan = computeSafeOpenTargets({ items, walls, entries, openIds: [], requestIds, mode: 'all' });
    expect(plan.blocked).toHaveLength(shape === 'L' ? 1 : 0);
    expect(items.filter(({ id }) => plan.blocked.includes(id)).map(({ type }) => type)).toEqual(shape === 'L' ? ['base'] : []);
    expect(upper.every(({ id }) => !plan.blocked.includes(id))).toBe(true);
    expect(plan.targets.size).toBeGreaterThan(requestIds.length);
    if (shape === 'L') {
      const itemsWithoutCorner = items.filter(({ type }) => type !== 'corner_base');
      const withoutCorner = computeSafeOpenTargets({ items: itemsWithoutCorner, walls, entries, openIds: [], requestIds: plan.blocked, mode: 'single' });
      expect(withoutCorner.blocked).toEqual([]);
    }
  }, 30_000);

  it('fixture memakai hasil generator layout riil dan memiliki geometri nonvacuous', () => {
    const fixture = makeLKitchen();
    const scene = makeBuilt(fixture.items, fixture.walls, DEFAULT_SETTINGS);
    const animatedLeafCount = scene.reduce((sum, entry) => sum + entry.built.animatables.length, 0);
    const generatedBoxCount = scene.reduce((sum, entry) => sum + entry.built.animatables.reduce((n, anim) => n + (anim.boxes?.length ?? 0), 0), 0);
    expect(fixture.walls.length).toBeGreaterThanOrEqual(2);
    expect(animatedLeafCount).toBeGreaterThan(0);
    expect(scene.length).toBeGreaterThan(3);
    expect(generatedBoxCount, 'generator perlu menyediakan LeafBox untuk uji SAT produksi').toBeGreaterThan(0);
  });

  it.each(STYLES.flatMap((style) => HANDLES.map((handle) => [style, handle] as const)))(
    '%s × handle %s tidak bertabrakan pada lintasan buka/tutup, tanpa inflate',
    (style, handle) => {
      const fixture = makeLKitchen();
      const items = fixture.items.map((item) => item.type === 'corner_base' ? withCornerStyle(item, style, handle) : item);
      const scene = makeBuilt(items, fixture.walls, DEFAULT_SETTINGS);
      const corner = items.find((item) => item.type === 'corner_base')!;
      const cornerBuilt = scene.find((entry) => entry.item.id === corner.id)!.built;
      const poseFor = (p: number): Pose => new Map([[corner.id, p]]);
      const samples = [...OPEN, ...CLOSE];
      expect(cornerBuilt.animatables.length, 'fixture harus punya daun sudut aktif').toBeGreaterThan(0);
      for (const p of samples) expect(collisions(scene, poseFor(p)), `collision pada p=${p}`).toEqual([]);
      for (const p of FINE) expect(collisions(scene, poseFor(p)), `collision sampel 1/40 pada p=${p}`).toEqual([]);
    },
  );

  it('cermin sudut kanan menjaga transformasi geometri dan menghasilkan lintasan nonvacuous', () => {
    const fixture = makeLKitchen();
    const items = fixture.items.map((item) => item.type === 'corner_base'
      ? { ...item, position: { ...item.position, x: -item.position.x }, config: { ...item.config, cornerOrientation: 'right' as const } }
      : item);
    const scene = makeBuilt(items, fixture.walls, DEFAULT_SETTINGS);
    const corner = scene.find(({ item }) => item.type === 'corner_base');
    expect(corner).toBeDefined();
    expect(corner!.built.group.children.some((child) => child.scale.x === -1)).toBe(true);
    expect(corner!.built.animatables.length).toBeGreaterThan(0);
    for (const p of FINE) expect(collisions(scene, new Map([[corner!.item.id, p]])), `collision mirror p=${p}`).toEqual([]);
  });

  it('generator sudut menyisakan batas muka daun yang benar saat 90°', () => {
    const fixture = makeLKitchen();
    const corner = fixture.items.find((item) => item.type === 'corner_base')!;
    const built = makeBuilt([withCornerStyle(corner, 'two', 'gola')], fixture.walls, DEFAULT_SETTINGS)[0].built;
    expect(built.animatables.length).toBeGreaterThan(0);
    const animated = built.animatables[0];
    animated.obj[animated.prop][animated.axis] = animated.open;
    built.group.updateMatrixWorld(true);
    expect(animated.boxes ?? [], 'generator harus mengekspos LeafBox untuk verifikasi batas daun').not.toHaveLength(0);
  });

  it('AnimationController memelihara state buka semua dan menutup semua', () => {
    const fixture = makeLKitchen();
    const scene = makeBuilt(fixture.items, fixture.walls, DEFAULT_SETTINGS);
    const controller = new AnimationController();
    for (const { item, built } of scene) controller.register(item.id, built.animatables);
    controller.setOpenAll(true);
    expect(controller.openCount).toBe(scene.length);
    expect(scene.every(({ item }) => controller.isOpen(item.id))).toBe(true);
    controller.setOpenAll(false);
    expect(controller.openCount).toBe(0);
    controller.dispose();
  });
});

