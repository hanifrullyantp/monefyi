// 3D Intero — Magic Generator: auto-layout dari input wizard (bentuk, posisi appliance cm dari sudut, material)
import type { Accessory, ItemConfig, ItemType, Materials, ProjectSettings, Wall, WizardInput } from '../types';
import type { NewItemInput } from '../store';
import { makeRoomWalls, placeOnWall, wallJunctions, wallVec } from './walls';
import { STYLE_PRESETS } from '../lib/constants';
import { uid } from '../lib/utils';

const CORNER_BASE_LEG = 600, CORNER_WALL_LEG = 600, CORNER_CLEARANCE = 20;

const STRUCTURE_PRESETS = {
  'minimalis-hemat': { arrangement: 'doors', upper: 'full', upperToCeiling: false },
  'laci-modern': { arrangement: 'drawers', upper: 'full', upperToCeiling: false },
  'full-plafon': { arrangement: 'balanced', upper: 'full', upperToCeiling: true },
  'rak-terbuka': { arrangement: 'balanced', upper: 'open-shelf', upperToCeiling: false },
  'aksen-kaca': { arrangement: 'balanced', upper: 'glass-accent', upperToCeiling: false },
} as const;

export interface PlannedSlot {
  key: string;
  type: ItemType;
  wallId: string;
  row: 'base' | 'wall' | 'tall';
  offset: number;
  w: number;
  d: number;
}

const BASE_APPLIANCE_WIDTHS: Record<'sink' | 'cooktop' | 'fridge' | 'electronic', number> = {
  sink: 800,
  cooktop: 600,
  fridge: 940,
  electronic: 600,
};

function clampSlotOffset(offset: number, length: number, width: number, start: number, end: number) {
  return Math.max(start, Math.min(Math.max(start, length - end - width), offset));
}

/** Menyelesaikan posisi appliance di satu dinding tanpa tumpang tindih.
 * Item yang sedang dipindahkan mendapat prioritas posisi; item lain didorong
 * ke ruang kosong terdekat. Jika urutan awal bertabrakan, dua item ditukar
 * ketika pertukaran menghasilkan jarak dorong yang lebih kecil.
 */
export function resolveWallSlots<T extends { key: string; offset: number; w: number }>(entries: T[], start: number, end: number, priorityKey?: string): T[] {
  const ordered = [...entries].sort((a, b) => a.offset - b.offset || a.key.localeCompare(b.key));
  const priority = priorityKey ? ordered.find((entry) => entry.key === priorityKey) : undefined;
  const others = priority ? ordered.filter((entry) => entry.key !== priority.key) : ordered;
  const total = ordered.reduce((sum, entry) => sum + entry.w, 0);
  if (total > end - start) {
    let cursor = start;
    return ordered.map((entry) => {
      const offset = cursor;
      cursor += entry.w;
      return { ...entry, offset };
    });
  }

  // Tanpa item prioritas, planner mempertahankan offset yang diminta dan hanya menggeser tabrakan.
  if (!priority) {
    const packed: T[] = [];
    for (const entry of ordered) {
      const overlapping = packed.find((placed) => entry.offset < placed.offset + placed.w && entry.offset + entry.w > placed.offset);
      if (!overlapping) {
        packed.push(entry);
        continue;
      }
      const candidates = [
        Math.max(start, Math.min(end - entry.w, overlapping.offset - entry.w)),
        Math.max(start, Math.min(end - entry.w, overlapping.offset + overlapping.w)),
      ];
      const valid = candidates.filter((candidate) => packed.every((placed) => candidate + entry.w <= placed.offset || candidate >= placed.offset + placed.w));
      const offset = valid.sort((a, b) => Math.abs(a - entry.offset) - Math.abs(b - entry.offset))[0] ?? candidates[1];
      packed.push({ ...entry, offset });
    }
    return packed.sort((a, b) => a.offset - b.offset);
  }

  const priorityOffset = Math.max(start, Math.min(end - priority.w, priority.offset));
  const packed = [{ ...priority, offset: priorityOffset }];
  for (const entry of others) {
    const candidates = [
      Math.max(start, Math.min(end - entry.w, entry.offset)),
      Math.max(start, Math.min(end - entry.w, priorityOffset - entry.w)),
      Math.max(start, Math.min(end - entry.w, priorityOffset + priority.w)),
    ];
    const offset = candidates
      .filter((candidate) => packed.every((placed) => candidate + entry.w <= placed.offset || candidate >= placed.offset + placed.w))
      .sort((a, b) => Math.abs(a - entry.offset) - Math.abs(b - entry.offset))[0];
    packed.push({ ...entry, offset: offset ?? candidates[1] });
  }
  return packed.sort((a, b) => a.offset - b.offset);
}

/** Merencanakan slot satu kali agar denah dan generator memakai posisi yang sama. */
export function planLayout(input: WizardInput): { walls: Wall[]; slots: PlannedSlot[]; warnings: string[] } {
  const lengths = { left: input.lengths.left * 10, back: input.lengths.back * 10, right: input.lengths.right * 10, front: input.lengths.front * 10 };
  const walls = makeRoomWalls(input.shape, lengths);
  const slots: PlannedSlot[] = [];
  const warnings: string[] = [];
  const applianceInput = {
    sink: { ...input.sink },
    cooktop: { ...input.cooktop },
    fridge: { ...input.fridge },
    electronic: { ...input.electronic },
  };
  // Pada denah L, pisahkan zona basah dan panas bila keduanya diminta pada dinding yang sama.
  // Perubahan ini dilakukan sebelum slot dihitung agar diagram dan 3D tetap memakai rencana identik.
  if (!input.manualAppliancePlacement && input.shape === 'L' && applianceInput.sink.enabled && applianceInput.cooktop.enabled && applianceInput.sink.wallId === applianceInput.cooktop.wallId) {
    const current = walls.find((wall) => wall.id === applianceInput.cooktop.wallId);
    const other = walls.find((wall) => wall.id !== applianceInput.cooktop.wallId);
    if (current && other) {
      const usable = (wall: Wall) => wallVec(wall).length - (wallJunctions(walls, wall).atStart ? CORNER_BASE_LEG : 0) - (wallJunctions(walls, wall).atEnd ? CORNER_BASE_LEG : 0);
      if (usable(other) >= BASE_APPLIANCE_WIDTHS.sink && usable(current) >= BASE_APPLIANCE_WIDTHS.cooktop) {
        applianceInput.sink.wallId = other.id;
        applianceInput.sink.fromCorner = 0;
        warnings.push(`sink dipindahkan ke ${other.name} agar terpisah dari cooktop.`);
      }
    }
  }
  const appliances = [
    ['sink', applianceInput.sink, 'sink_base' as ItemType, BASE_APPLIANCE_WIDTHS.sink],
    ['cooktop', applianceInput.cooktop, 'cooktop_base' as ItemType, BASE_APPLIANCE_WIDTHS.cooktop],
    ['fridge', applianceInput.fridge, 'fridge' as ItemType, BASE_APPLIANCE_WIDTHS.fridge],
    ['electronic', applianceInput.electronic, 'electronic' as ItemType, BASE_APPLIANCE_WIDTHS.electronic],
  ] as const;
  for (const wall of walls) {
    const junction = wallJunctions(walls, wall);
    const cornerStart = junction.atStart ? CORNER_BASE_LEG : 0;
    const cornerEnd = junction.atEnd ? CORNER_BASE_LEG : 0;
    const start = cornerStart + (junction.atStart ? CORNER_CLEARANCE : 0);
    const end = cornerEnd + (junction.atEnd ? CORNER_CLEARANCE : 0);
    const length = wallVec(wall).length;
    const onWall = appliances.filter(([, appliance]) => appliance.enabled && appliance.wallId === wall.id).map(([key, appliance, type, w]) => {
      const requested = key === 'fridge' && !input.manualAppliancePlacement && (junction.atStart || (junction.atEnd && !junction.atStart))
        ? length - end - w
        : appliance.fromCorner * 10;
      const maxOffset = length - end - w;
      // Manual slot offsets come from the Wizard's 600 mm corner boundary;
      // keep them stable and add the small collision clearance only to auto placement.
      const slotStart = input.manualAppliancePlacement ? cornerStart : start;
      const slotEnd = input.manualAppliancePlacement ? cornerEnd : end;
      const offset = clampSlotOffset(requested, length, w, slotStart, slotEnd);
      if (maxOffset < start) warnings.push(`${key} (${w} mm) tidak muat di ${wall.name} setelah menyisihkan sudut.`);
      else if (offset !== requested) warnings.push(`${key} digeser di ${wall.name} agar tetap berada di dalam dinding.`);
      return { key, type, w, offset };
    });
    for (const entry of onWall) {
      if (entry.offset + entry.w > length - end) warnings.push(`${entry.key} tidak muat penuh di ${wall.name}.`);
    }
    const endFridge = onWall.find((entry) => entry.key === 'fridge' && entry.offset === length - end - entry.w);
    if (endFridge) {
      // Sisakan ruang kulkas di ujung dinding; appliance lain mundur agar kulkas tidak terlempar dari rencana.
      for (const entry of onWall) {
        if (entry !== endFridge) entry.offset = Math.min(entry.offset, endFridge.offset - entry.w);
      }
    }
    if (input.options.microwave) {
      onWall.sort((a, b) => a.offset - b.offset || a.key.localeCompare(b.key));
    }
    if (input.manualAppliancePlacement && !input.options.microwave) {
      onWall.splice(0, onWall.length, ...resolveWallSlots(onWall, cornerStart, length - cornerEnd));
    }
    if (!input.manualAppliancePlacement) {
      for (const entry of onWall) {
        if (junction.atStart && entry.offset >= cornerStart && entry.offset < start) entry.offset = start;
        if (junction.atEnd && entry.offset + entry.w > length - cornerEnd && entry.offset + entry.w <= length - end) {
          entry.offset = length - end - entry.w;
        }
      }
    }
    let cursor = start;
    const occupied: PlannedSlot[] = [];
    for (const entry of onWall) {
      let offset = Math.max(cursor, entry.offset);
      if (offset + entry.w > wallVec(wall).length - end) {
        warnings.push(`${entry.key} dipertahankan di ${wall.name}, tetapi kapasitas dinding tidak cukup.`);
        continue;
      }
      if (offset > cursor) {
        const gap = offset - cursor;
        if (gap >= 250) {
          for (const width of fillWidths(gap)) {
            occupied.push({ key: `fill-${wall.id}-${occupied.length}`, type: 'base', wallId: wall.id, row: 'base', offset: cursor, w: width, d: 600 });
            cursor += width;
          }
        } else {
          occupied.push({ key: `filler-${wall.id}-${occupied.length}`, type: 'base', wallId: wall.id, row: 'base', offset: cursor, w: gap, d: 600 });
          cursor += gap;
          offset = cursor;
        }
      }
      occupied.push({ key: entry.key, type: entry.type, wallId: wall.id, row: entry.type === 'fridge' || entry.type === 'electronic' ? 'tall' : 'base', offset, w: entry.w, d: 600 });
      cursor = offset + entry.w;
    }
    if (cursor < length - end) {
      const gap = length - end - cursor;
      for (const width of fillWidths(gap)) {
        occupied.push({ key: `fill-${wall.id}-${occupied.length}`, type: 'base', wallId: wall.id, row: 'base', offset: cursor, w: width, d: 600 });
        cursor += width;
      }
    }
    slots.push(...occupied);
    if (junction.atStart) {
      slots.push({ key: `corner-base-${wall.id}`, type: 'corner_base', wallId: wall.id, row: 'base', offset: 0, w: CORNER_BASE_LEG, d: CORNER_BASE_LEG });
      slots.push({ key: `corner-wall-${wall.id}`, type: 'corner_wall', wallId: wall.id, row: 'wall', offset: 0, w: CORNER_WALL_LEG, d: CORNER_WALL_LEG });
    }
  }
  return { walls, slots, warnings };
}

function fillWidths(gap: number): number[] {
  if (gap <= 0) return [];
  const out: number[] = [];
  const count = Math.max(1, Math.ceil(gap / 800));
  const base = Math.floor(gap / count), extra = gap % count;
  for (let i = 0; i < count; i++) out.push(base + (i < extra ? 1 : 0));
  return out;
}

export function generateLayout(input: WizardInput, settings: ProjectSettings): { walls: Wall[]; items: NewItemInput[]; countertop: ProjectSettings['countertop']['type']; warnings: string[] } {
  const planned = planLayout(input);
  const walls = planned.walls;
  const style = STYLE_PRESETS.find((s) => s.id === input.style);
  const preset = input.modelPreset;
  const structure = STRUCTURE_PRESETS[input.structurePreset as keyof typeof STRUCTURE_PRESETS] ?? STRUCTURE_PRESETS['full-plafon'];
  const mat: Partial<Materials> = preset
    ? { doorMaterial: preset.doorMaterial, doorColor: preset.doorColor, bodyFollowsDoor: preset.bodyFollowsDoor, bodyColor: preset.bodyColor, handleType: preset.handleType, handleColor: preset.handleColor }
    : style
    ? { doorMaterial: style.doorMaterial, doorColor: style.doorColor, bodyFollowsDoor: style.bodyFollowsDoor, bodyColor: style.bodyColor, handleType: style.handleType, handleColor: style.handleColor }
    : { doorMaterial: input.material.doorMaterial, doorColor: input.material.doorColor, bodyFollowsDoor: input.material.bodyFollowsDoor, bodyColor: input.material.bodyColor, handleType: input.material.handleType, handleColor: input.material.handleColor };
  const ledOn = input.material.led;
  const countertop = input.material.countertop;
  const items: NewItemInput[] = [];
  const opt = input.options;
  const wantWall = opt.wallCabinets !== false;
  const wantHood = opt.hood !== false;
  const countertopAppliances: NonNullable<ItemConfig['countertopAppliance']>[] = [];
  if (opt.magiccom && !input.electronic.enabled) countertopAppliances.push('magiccom');
  if (opt.airFryer) countertopAppliances.push('air_fryer');
  const upperAppliances: NonNullable<ItemConfig['upperAppliance']>[] = [];
  if (opt.oven) upperAppliances.push('oven');
  if (opt.microwave && !planned.slots.some((slot) => slot.type === 'electronic')) {
    upperAppliances.push('microwave');
  }
  for (const wall of walls) {
    const j = wallJunctions(walls, wall);

    const wallSlots = planned.slots.filter((slot) => slot.wallId === wall.id && slot.row !== 'wall' && slot.type !== 'corner_base');
    const seq: { type: ItemType; w: number; config: ItemConfig; name?: string; offset: number }[] = [];
    for (const slot of wallSlots.filter((slot) => slot.type !== 'corner_base' && !(opt.microwave && slot.type === 'electronic'))) {
      const config: ItemConfig = slot.key === 'sink' ? { doorCount: structure.arrangement === 'drawers' ? 0 : 2, drawerCount: structure.arrangement === 'drawers' ? 2 : 0, leftAccessory: opt.dishRack ? 'dish_rack' : opt.spiceRack ? 'spice_rack' : 'shelf', rightAccessory: 'trash_bin' }
        : slot.key === 'cooktop' ? { doorCount: structure.arrangement === 'drawers' ? 0 : 2, drawerCount: 1, rightAccessory: opt.gasRack ? 'gas_rack' : 'shelf', gasType: '12kg', gasAccessStyle: 'swing_door' }
          : slot.key === 'fridge' ? { fridgeType: 'sbs', fridgeW: 900, fridgeH: 1750, fridgeD: 650 }
            : slot.key === 'electronic' ? { slot1: opt.dispenser ? 'dispenser' : opt.magiccom ? 'magiccom' : 'shelf', slot2: opt.microwave ? 'microwave' : 'shelf', electronicPreset: 'custom' } : {};
      const type = structure.arrangement === 'drawers' && slot.type === 'base' ? 'drawer_base' : slot.type;
      seq.push({ type, w: slot.w, config, offset: slot.offset, name: slot.key === 'sink' ? 'Sink Cabinet 80cm' : slot.key === 'cooktop' ? 'Cooktop Cabinet' : slot.key === 'fridge' ? 'Kulkas Side-by-Side' : slot.key === 'electronic' ? 'Electronic Cabinet' : undefined });
    }
    const electronicSlot = opt.microwave
      ? wallSlots.find((slot) => slot.key === 'electronic')
      : undefined;
    if (electronicSlot) {
      seq.push({
        type: 'electronic',
        w: electronicSlot.w,
        offset: electronicSlot.offset,
        name: 'Electronic Cabinet',
        config: {
          slot1: opt.dispenser ? 'dispenser' : opt.magiccom ? 'magiccom' : 'shelf',
          slot2: 'microwave',
          electronicPreset: 'custom',
        },
      });
      seq.sort((a, b) => a.offset - b.offset);
    }
    // Emit: corner (jika junction di start) + base + wall child
    let order = 0;
    const ledCfg = ledOn ? { underCabinet: true } : {};
    if (j.atStart) {
      const cid = uid('CB');
      const cornerBase = planned.slots.find((slot) => slot.key === `corner-base-${wall.id}`)!;
      const cornerWall = planned.slots.find((slot) => slot.key === `corner-wall-${wall.id}`)!;
      const cornerBasePosition = placeOnWall(wall, cornerBase.offset, cornerBase.w, cornerBase.d);
      items.push({ id: cid, type: cornerBase.type, dims: { w: cornerBase.w, h: settings.baseHeight, d: cornerBase.d }, name: 'Corner Base L', wallId: wall.id, orderIndex: order++, position: { x: cornerBasePosition.x, y: 0, z: cornerBasePosition.z }, rotationY: cornerBasePosition.rotationY, materials: mat, config: { cornerDoorStyle: 'bifold', lazySusan: true, cornerOrientation: 'auto', concrete_existing: input.concreteExisting } });
      if (wantWall) {
        const cornerWallPosition = placeOnWall(wall, cornerWall.offset, cornerWall.w, cornerWall.d);
        items.push({ id: uid('CW'), type: cornerWall.type, dims: { w: cornerWall.w, h: 700, d: cornerWall.d }, name: 'Corner Wall L', wallId: wall.id, orderIndex: order++, position: { x: cornerWallPosition.x, y: 0, z: cornerWallPosition.z }, rotationY: cornerWallPosition.rotationY, materials: mat, config: { cornerDoorStyle: 'bifold', cornerOrientation: 'auto', parentId: cid }, led: ledCfg });
      }
    }
    let baseCursor = j.atStart && !input.manualAppliancePlacement ? CORNER_BASE_LEG + CORNER_CLEARANCE : j.atStart ? CORNER_BASE_LEG : 0;
    seq.forEach((s, idx) => {
      const id = uid('BC');
      const isTall = s.type === 'fridge' || s.type === 'electronic' || s.type === 'tall';
      if (s.type === 'base' || s.type === 'drawer_base') {
        if (s.w >= 400 && countertopAppliances.length) s.config.countertopAppliance = countertopAppliances.shift();
      }
      if (!isTall && s.type !== 'custom') s.config.concrete_existing = input.concreteExisting;
      if (s.offset > baseCursor) s.config.wallGapBeforeMm = s.offset - baseCursor;
      baseCursor = s.offset + s.w;
      const placed = placeOnWall(wall, s.offset, s.w, 600);
      items.push({ id, type: s.type, dims: { w: s.w, h: isTall ? settings.globalCabinetHeight : settings.baseHeight, d: 600 }, name: s.name, wallId: wall.id, orderIndex: order++, position: { x: placed.x, y: 0, z: placed.z }, rotationY: placed.rotationY, materials: mat, config: s.config });
      if (isTall || s.type === 'custom') return;
      let ww = s.w;
      if (j.atStart && idx === 0) ww += CORNER_BASE_LEG - CORNER_WALL_LEG;
      if (j.atEnd && idx === seq.length - 1) ww += CORNER_BASE_LEG - CORNER_WALL_LEG;
      if (s.type === 'cooktop_base') {
        if (wantHood) items.push({ id: uid('HD'), type: 'hood', dims: { w: ww, h: 1050, d: settings.wallDepth }, name: `Cooker Hood ${Math.round(ww / 10)}cm`, wallId: wall.id, orderIndex: order++, materials: mat, config: { hoodHeight: 70, parentId: id }, led: { underCabinet: true } });
      } else if (wantWall) {
        const cfg: ItemConfig = { doorCount: ww > 600 ? 2 : 1, parentId: id };
        if (ww >= 560 && s.type !== 'sink_base' && upperAppliances.length) cfg.upperAppliance = upperAppliances.shift();
        if (s.type === 'sink_base') cfg.glassDoor = structure.upper === 'glass-accent';
        if (structure.upper === 'open-shelf') cfg.openShelf = true;
        const upperHeight = structure.upperToCeiling ? Math.max(700, settings.globalCabinetHeight - 300) : 700;
        items.push({ id: uid('WC'), type: 'wall', dims: { w: ww, h: upperHeight, d: cfg.upperAppliance ? Math.max(450, settings.wallDepth) : settings.wallDepth }, name: cfg.upperAppliance === 'oven' ? 'Kabinet Atas Oven' : cfg.upperAppliance === 'microwave' ? 'Kabinet Atas Microwave' : `Wall Cabinet ${Math.round(ww / 10)}cm`, wallId: wall.id, orderIndex: order++, materials: mat, config: cfg, led: ledCfg });
      }
    });
  }

  // Island & Meja Bar (bebas)
  if (input.island) {
    const iw = input.islandDims.w * 10, idp = input.islandDims.d * 10;
    const cc = islandCenter(input);
    const cx = cc.x, cz = cc.z;
    const islandId = uid('IS');
    items.push({ id: islandId, type: 'island', dims: { w: iw, h: settings.baseHeight, d: idp }, name: 'Island Table', wallId: null, position: { x: cx, y: 0, z: cz }, rotationY: 0, materials: mat, config: { islandDoorsPerSide: iw >= 1500 ? 3 : 2, stools: opt.bar ? 0 : 3 } });
    if (opt.bar) {
      items.push({ id: uid('BR'), type: 'bar', dims: { w: iw, h: 1100, d: 600 }, name: 'Meja Bar', wallId: null, position: { x: cx, y: 0, z: cz + idp / 2 + 300 }, rotationY: 0, materials: mat, config: { barOverhang: 300, footRest: true, stools: 3 } });
    }
  }
  return { walls, items: items.map((item) => ({ ...item, config: { hingeSideSource: 'auto', ...item.config } })), countertop, warnings: planned.warnings };
}

export const ACCESSORY_FOR_OPTION: Record<string, Accessory> = { dishRack: 'dish_rack', spiceRack: 'spice_rack', gasRack: 'gas_rack' };

/** Pusat island (mm). Menggunakan posisi hasil drag di diagram bila ada. */
export function islandCenter(input: WizardInput): { x: number; z: number } {
  if (input.islandPos) return { x: input.islandPos.x * 10, z: input.islandPos.z * 10 };
  const iw = input.islandDims.w * 10, idp = input.islandDims.d * 10;
  const xOff = input.shape === 'I' || input.shape === 'G' ? 0 : 700;
  return { x: Math.max(xOff + 600 + 1000 + iw / 2, (input.lengths.back * 10) / 2 + xOff / 2), z: 600 + 1100 + idp / 2 };
}
