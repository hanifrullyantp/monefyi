// 3D Intero — Corner Cabinet V2: footprint TRUE L-SHAPE, pintu bi-fold 168°, handle di KEDUA sub-pintu, auto-orientation
import * as THREE from 'three';
import type { Item } from '../types';
import { type Animatable, type Built, BACK_T, GAP, T, boxMin, handleSpecFrom, makeDoor, makeHandle, matsFor, mesh, type LeafBox } from './common';
import { type GenCtx, addLed } from './cabinets';
import { genLazySusan } from './accessories';
import { backsplashMaterial, countertopMaterial } from './countertop';
import { detectCornerOrientation } from '../engine/walls';
import { addKitchenConcrete } from './concrete';
import { cornerBaseDepth, concreteCornerOpenings } from '../lib/concreteExisting';

/** Shape L (bidang x,z): legA sepanjang +x, legB sepanjang +z, kedalaman D; inset = pengurangan di sisi depan. */
export function lShape(legA: number, legB: number, D: number, inset = 0): THREE.Shape {
  const d = D - inset;
  const s = new THREE.Shape();
  s.moveTo(0, 0); s.lineTo(legA, 0); s.lineTo(legA, d); s.lineTo(d, d); s.lineTo(d, legB); s.lineTo(0, legB); s.closePath();
  return s;
}
/** Extrude shape L menjadi pelat setebal t yang menempati y∈[y0, y0+t]; koordinat shape (x,y) → dunia (x,z). */
export function lPlate(shape: THREE.Shape, t: number, y0: number, mat: THREE.Material): THREE.Mesh {
  const geo = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false });
  geo.rotateX(Math.PI / 2); geo.translate(0, y0 + t, 0);
  return mesh(geo, mat);
}

export function genCorner(item: Item, ctx: GenCtx): Built {
  const isWall = item.type === 'corner_wall';
  const legA = item.dims.w, legB = item.dims.d, H = item.dims.h;
  // Kaki corner planner dapat berukuran 600 mm. Kedalaman efektif menyisakan
  // muka pintu minimum dan dipakai bersama modul produksi.
  const D = isWall ? ctx.settings.wallDepth : cornerBaseDepth(legA, legB);
  const baseMats = matsFor(ctx.cache, item.materials);
  const m = item.materials.toeKickFollowsDoor || !item.materials.toeKickColor
    ? baseMats
    : { ...baseMats, toe: ctx.cache.get(item.materials.toeKickColor, { roughness: 0.6, metalness: 0.02 }) };
  const cfg = item.config;
  const g = new THREE.Group();
  const anims: Animatable[] = [];
  const orientation = detectCornerOrientation(item, ctx.items, ctx.walls);
  const c = new THREE.Group();
  c.position.set(orientation === 'left' ? -legA / 2 : legA / 2, 0, -legB / 2);
  if (orientation === 'right') c.scale.x = -1;
  g.add(c);
  if (!isWall && cfg.concrete_existing) {
    const { height: openingH, a, b } = concreteCornerOpenings(item);
    addKitchenConcrete(c, item, ctx.cache, legA / 2, legB / 2);
    const handle = handleSpecFrom(item.materials, m.handle);
    const doorH = openingH - 2 * GAP;
    if (doorH > 0 && a.width > 2 * GAP) {
      const door = makeDoor({ w: a.width - 2 * GAP, h: doorH, mat: m.door, hinge: 'right', handle, leafId: `${item.id}:corner-a` });
      door.pivot.position.set(a.end - GAP, GAP, D - T / 2);
      c.add(door.pivot);
      anims.push(door.anim);
    }
    if (doorH > 0 && b.width > 2 * GAP) {
      const door = makeDoor({ w: b.width - 2 * GAP, h: doorH, mat: m.door, hinge: 'left', handle, leafId: `${item.id}:corner-b` });
      const side = new THREE.Group();
      side.rotation.y = Math.PI / 2;
      side.position.set(D - T / 2, GAP, b.end - GAP);
      side.add(door.pivot);
      c.add(side);
      anims.push(door.anim);
    }
    return { group: g, animatables: anims };
  }

  const tk = isWall ? 0 : (cfg.toeKickHeight ?? ctx.settings.toeKick);
  const corniceH = isWall && cfg.cornice ? (cfg.corniceHeight ?? 50) : 0;
  // Meja bawah s/d atas top table pas settings.baseHeight (H): karkas corner_base
  // berhenti ct.thickness di bawah puncak agar slab L-shape duduk tepat di Y = H.
  const ctThickness = !isWall && !cfg.concrete_existing ? ctx.settings.countertop.thickness : 0;
  const y0 = tk, bodyH = H - corniceH - tk - ctThickness;
  // Toe kick L tertutup
  if (tk > 0) c.add(lPlate(lShape(legA, legB, D, 50), tk, 0, m.toe));
  // Pelat bawah & atas L
  c.add(lPlate(lShape(legA, legB, D), T, y0, m.body));
  c.add(lPlate(lShape(legA, legB, D), T, y0 + bodyH - T, m.body));
  // Cornice / Topi L-shape untuk corner_wall
  if (corniceH > 0) {
    const cornW = cfg.corniceWidth ?? 40;
    c.add(lPlate(lShape(legA, legB, D + cornW), corniceH * 0.6, H - corniceH, m.door));
    c.add(lPlate(lShape(legA, legB, D + cornW + 18), corniceH * 0.4, H - corniceH * 0.4, m.door));
    if (cfg.corniceLight) addLed(g, ctx.cache, item, legA - 60, 0, H - corniceH - 6, -legB / 2 + D - 30, 'down');
  }
  // Soffit ACP Doff 2 Lapis (corner_wall) — menutup celah ketika Lapis 2 lebih
  // dalam dari D standar, rata dengan muka pintu Tier 1 pada kedua kaki L
  // (backplate/carcass utama tetap di D standar seperti genWall — tidak menembus dinding).
  if (isWall && cfg.doubleStack && cfg.wallTier2DepthMm && cfg.wallTier2DepthMm > D) {
    const tier1H = Math.max(0, Math.min(cfg.wallTier1HeightMm ?? bodyH - (cfg.wallTier2HeightMm ?? cfg.upperTierHeight ?? 350), bodyH));
    const overhang = cfg.wallTier2DepthMm - D;
    // Kaki A (sepanjang legA, muka z = D): soffit horizontal menjorok ke +z.
    c.add(boxMin(legA, T, overhang, m.door, 0, y0 + tier1H - T, D));
    // Kaki B (sepanjang legB, muka x = D): soffit horizontal menjorok ke +x.
    c.add(boxMin(overhang, T, legB, m.door, D, y0 + tier1H - T, 0));
  }
  // Karkas + pintu lift-up L-shape Lapis 2 (corner_wall, doubleStack) — ditumpuk di atas
  // Lapis 1 (y0wall2 = tier1H), kedalaman lengan D2 = min(legA-120, legB-120, tier2DepthMm ?? D1)
  // agar tidak melebihi kaki L yang tersedia, plus soffit bawah L-shape (sudah ditambahkan di atas).
  if (isWall && cfg.doubleStack && (cfg.wallTier2HeightMm ?? 0) > 0) {
    const tier1H = Math.max(0, Math.min(cfg.wallTier1HeightMm ?? bodyH - (cfg.wallTier2HeightMm ?? cfg.upperTierHeight ?? 350), bodyH));
    const tier2H = cfg.wallTier2HeightMm ?? 0;
    const D2 = Math.max(200, Math.min(legA - 120, legB - 120, cfg.wallTier2DepthMm ?? D));
    const y0wall2 = y0 + tier1H;
    c.add(lPlate(lShape(legA, legB, D2), T, y0wall2, m.body));
    c.add(lPlate(lShape(legA, legB, D2), T, y0wall2 + tier2H - T, m.body));
    c.add(boxMin(legA, tier2H - 2 * T, BACK_T, m.interior, 0, y0wall2 + T, 0));
    c.add(boxMin(BACK_T, tier2H - 2 * T, legB, m.interior, 0, y0wall2 + T, 0));
    c.add(boxMin(T, tier2H - 2 * T, D2, m.side, legA - T, y0wall2 + T, 0));
    c.add(boxMin(D2, tier2H - 2 * T, T, m.side, 0, y0wall2 + T, legB - T));
    // Pintu lift-up L-shape Lapis 2 (satu panel menutupi kedua kaki, mengangkat ke atas).
    const liftH = tier2H - 2 * GAP;
    if (liftH > 40) {
      const liftPlate = lPlate(lShape(legA - 2 * GAP, legB - 2 * GAP, D2), T, 0, m.door);
      liftPlate.userData.isDoor = true;
      const liftPivot = new THREE.Group();
      liftPivot.position.set(GAP, y0wall2 + tier2H - GAP, D2 + T / 2);
      liftPlate.position.set(0, 0, -D2 - T / 2);
      liftPivot.add(liftPlate);
      c.add(liftPivot);
      anims.push({ obj: liftPivot, prop: 'rotation', axis: 'x', closed: 0, open: -100 * (Math.PI / 180), duration: 0.6, delay: 0.1, leafId: `${item.id}:corner-tier2-lift` });
    }
  }

  // Tutup Plafon Mati (corner_wall) — BUKAN pintu: fascia ACP Doff L-shape rata muka pintu
  // dari puncak kabinet (elevasi dunia worldY + H) s/d settings.ceilingHeightMm. Mesh lokal
  // tetap digambar relatif H (lokal), tapi fillH dihitung dari elevasi dunia agar benar saat
  // item.position.y > 0 (mis. worldY = 1450 untuk corner_wall standar), bukan 2700 - 600.
  if (isWall && cfg.ceilingFiller) {
    const ceilingY = ctx.settings.ceilingHeightMm ?? 2700;
    const worldY = item.position.y > 0 ? item.position.y : (ctx.settings.baseHeight + ctx.settings.wallGap);
    const fillH = Math.max(0, ceilingY - (worldY + H));
    // doubleStack: Tutup Plafon memakai kedalaman lengan L tier2D agar rata dengan pintu Lapis 2.
    const fillerD = cfg.doubleStack ? Math.max(D, cfg.wallTier2DepthMm ?? D) : D;
    if (fillH > 1) {
      c.add(lPlate(lShape(legA, legB, fillerD), T, H, m.body));
      const fascia = lPlate(lShape(legA, legB, fillerD), fillH - T, H + T, m.door);
      fascia.userData.isCeilingFiller = true;
      c.add(fascia);
    }
  }

  // Panel belakang
  c.add(boxMin(legA, bodyH, BACK_T, m.interior, 0, y0, 0));
  c.add(boxMin(BACK_T, bodyH, legB, m.interior, 0, y0, 0));
  // Panel ujung (sisi)
  c.add(boxMin(T, bodyH, D, m.side, legA - T, y0, 0));
  c.add(boxMin(D, bodyH, T, m.side, 0, y0, legB - T));
  const style = cfg.cornerDoorStyle ?? 'bifold';
  // Open corner has one configurable shelf; other door styles keep the carcass shelf.
  const shelfCount = Math.max(0, Math.floor(cfg.shelfCount ?? 1));
  if (bodyH > 500 && style !== 'open_corner' && shelfCount > 0) {
    const shelf = lPlate(lShape(legA - T, legB - T, D - 30), T, y0 + bodyH / 2, m.body);
    shelf.userData.isInteriorShelf = true; c.add(shelf);
  }
  const doorH = bodyH - 2 * GAP;
  const w1 = legA - D - 2 * GAP;   // pintu di bidang z = D
  const w2 = legB - D - 2 * GAP;   // pintu di bidang x = D
  const hs = handleSpecFrom(item.materials, m.handle);
  const channel = hs.type === 'gola' || hs.type === 'j';
  const handleEdge = isWall ? 'bottom' : 'top';
  const panelH = (width: number) => doorH - (channel && width > 80 ? 34 : 0);
  const panelY = (width: number) => channel && handleEdge === 'bottom' && width > 80 ? 34 : 0;
  const addChannel = (pivot: THREE.Group, width: number, x: number, z: number, rotation: number) => {
    if (!channel || width <= 80) return;
    const profile = makeHandle({ ...hs, length: width - 4 }, 'h', width - 4);
    if (!profile) return;
    profile.position.set(x, handleEdge === 'top' ? doorH - 17 : 17, z);
    profile.rotation.y = rotation;
    pivot.add(profile);
  };
  const handleY = (h: number) => (hs.position === 'top' ? Math.max(hs.length / 2 + 20, h - 110 - hs.length / 2) : hs.position === 'bottom' ? Math.min(h - hs.length / 2 - 20, 110 + hs.length / 2) : h / 2);
  const doorBoxes = (w: number, h: number, axis: 'x' | 'z', direction: 1 | -1 = -1, depth = T): LeafBox[] => axis === 'x'
    ? [{ center: [-w / 2, h / 2, -depth / 2], half: [w / 2, h / 2, depth / 2], role: 'root' }]
    : [{ center: [0, h / 2, direction * w / 2], half: [depth / 2, h / 2, w / 2], role: 'root' }];

  const makeDoorA = () => {
    const pivot = new THREE.Group(); pivot.position.set(legA - GAP, y0 + GAP, D + T / 2);
    const dm = boxMin(w1, panelH(w1), T, m.door, -w1, panelY(w1), -T / 2); dm.userData.isDoor = true; pivot.add(dm);
    return pivot;
  };
  const addHandleTo = (pivot: THREE.Group, x: number, y: number, z: number, rotY: number) => {
    if (channel) return;
    const hg = makeHandle(hs, 'v', 300);
    if (!hg) return;
    hg.position.set(x, y, z); hg.rotation.y = rotY; pivot.add(hg);
  };

  if (style === 'open_corner') {
    // Open corner keeps the L-shaped carcass visible and has no door/front mesh.
    if (bodyH > 500 && shelfCount > 0) {
      const shelf = lPlate(lShape(legA - T, legB - T, D - 30), T, y0 + bodyH / 2, m.interior);
      shelf.userData.isInteriorShelf = true; c.add(shelf);
    }
  } else if (style === 'bifold' && w1 > 80 && w2 > 80) {
    // Pintu A (engsel di ujung legA) + pintu B terlipat via engsel 168° di sudut dalam
    const pivotA = makeDoorA();
    const pivotB = new THREE.Group(); pivotB.position.set(-w1, 0, 0);
    const dmB = boxMin(T, panelH(w2), w2, m.door, -T / 2, panelY(w2), 0); dmB.userData.isDoor = true; pivotB.add(dmB);
    addChannel(pivotA, w1, -w1 / 2, 0, 0);
    addChannel(pivotB, w2, 0, 0, Math.PI / 2);
    // Engsel 168° (visual): 3 knuckle kecil pada garis lipat
    for (let k = 0; k < 3; k++) pivotB.add(boxMin(12, 60, 12, m.steel, -6, 120 + k * ((doorH - 300) / 2), -6));
    pivotA.add(pivotB);
    // WAJIB: handle pada KEDUA sub-pintu (A dan B)
    const doors: { pivot: THREE.Group; which: 'A' | 'B' }[] = [{ pivot: pivotA, which: 'A' }, { pivot: pivotB, which: 'B' }];
    for (const door of doors) {
      if (door.which === 'A') addHandleTo(door.pivot, -(w1 - 45), handleY(doorH), T / 2, 0);
      else addHandleTo(door.pivot, T / 2, handleY(doorH), 45, Math.PI / 2);
    }
    c.add(pivotA);
    const rad = Math.PI / 180;
    anims.push({ obj: pivotA, prop: 'rotation', axis: 'y', closed: 0, open: 85 * rad, duration: 0.8, delay: 0, leafId: `${item.id}:corner-a`, phase: [0, 0.45], boxes: doorBoxes(Math.max(0, w1 - 4), doorH, 'x', -1, T - 2) });
    anims.push({ obj: pivotB, prop: 'rotation', axis: 'y', closed: 0, open: 83 * rad, duration: 0.8, delay: 0.05, leafId: `${item.id}:corner-b`, phase: [0.45, 1], boxes: doorBoxes(Math.max(0, w2 - 4), doorH, 'z', 1, T - 2) });
  } else {
    // Dua pintu independen (atau satu pintu + panel tetap)
    const pivotA = makeDoorA();
    addHandleTo(pivotA, -(w1 - 45), handleY(doorH), T / 2, 0);
    c.add(pivotA);
    anims.push({ obj: pivotA, prop: 'rotation', axis: 'y', closed: 0, open: 100 * (Math.PI / 180), duration: 0.6, delay: 0, leafId: `${item.id}:corner-a`, boxes: doorBoxes(w1, doorH, 'x') });
    if (style === 'two' && w2 > 80) {
      const pivotB = new THREE.Group(); pivotB.position.set(D + T / 2, y0 + GAP, legB - GAP);
      const dmB = boxMin(T, panelH(w2), w2, m.door, -T / 2, panelY(w2), -w2); dmB.userData.isDoor = true; pivotB.add(dmB);
      addChannel(pivotB, w2, T / 2, 0, Math.PI / 2);
      addHandleTo(pivotB, T / 2, handleY(doorH), -(w2 - 45), Math.PI / 2);
      c.add(pivotB);
      anims.push({ obj: pivotB, prop: 'rotation', axis: 'y', closed: 0, open: -85 * (Math.PI / 180), duration: 0.6, delay: 0.05, leafId: `${item.id}:corner-b`, boxes: doorBoxes(w2, doorH, 'z', -1) });
    } else if (w2 > 0) {
      const fixed = boxMin(T, panelH(w2), T, m.door, D - T / 2, y0 + GAP + panelY(w2), D + GAP); c.add(fixed);
    }
    // tiang sudut dalam
    c.add(boxMin(T, bodyH, T, m.side, D - T, y0, D - T));
  }

  // Lazy Susan (corner base)
  if (!isWall && cfg.lazySusan) {
    const r = Math.min(330, Math.min(legA, legB) / 2 - 60);
    const ls = genLazySusan({ w: legA, h: bodyH - 2 * T, d: legB, mats: m, cache: ctx.cache, handle: null, radius: r, cx: r + 30, cz: r + 30 });
    ls.group.position.y = y0 + T; c.add(ls.group); anims.push(...ls.animatables);
  }

  // Countertop L flat + backsplash (corner base)
  if (!isWall) {
    const ct = ctx.settings.countertop;
    // Permukaan atas slab tepat di Y = H (settings.baseHeight); bottom slab di H - ct.thickness.
    const slabY0 = H - ct.thickness;
    const slab = lPlate(lShape(legA, legB, D + ct.overhang), ct.thickness, slabY0, countertopMaterial(ctx.cache, ct.type, ct.color, ct.textureDataUrl));
    slab.userData.isCountertop = true; c.add(slab);
    const bsH = !ct.backsplash ? 0 : ct.backsplashAuto ? Math.max(100, ctx.settings.baseHeight + ctx.settings.wallGap - H - ct.thickness) : ct.backsplashHeight;
    if (bsH > 0) {
      const bm = backsplashMaterial(ctx.cache, ct.backsplashColor, ct.backsplashTextureDataUrl);
      // Backsplash mulai di Y = baseHeight (= H untuk corner_base saat ini).
      c.add(boxMin(legA, bsH, 10, bm, 0, H, 0));
      c.add(boxMin(10, bsH, legB, bm, 0, H, 0));
    }
  }
  if (isWall && item.led.underCabinet) { addLed(g, ctx.cache, item, legA - 60, 0, -6, -legB / 2 + D - 40, 'down'); }
  if (!isWall && item.led.insideBase) addLed(c, ctx.cache, item, legA - 2 * T - 40, legA / 2, y0 + bodyH - T - 8, D - 60, 'down');
  return { group: g, animatables: anims };
}
