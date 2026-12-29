// 3D Intero — Magic Generator: auto-layout dari input wizard (bentuk, posisi appliance cm dari sudut, material)
import type { Accessory, ItemConfig, ItemType, Materials, ProjectSettings, Wall, WizardInput } from '../types';
import type { NewItemInput } from '../store';
import { makeRoomWalls, placeOnWall, wallJunctions, wallVec } from './walls';
import { STYLE_PRESETS } from '../lib/constants';
import { uid } from '../lib/utils';
import { ACP_DOOR_MATERIAL, getAcpCatalogModel, getAcpColorPreset, type AcpColorId } from '../lib/acpCatalogPresets';

const CORNER_BASE_LEG = 600, CORNER_WALL_LEG = 600, CORNER_CLEARANCE = 20;
/** Tipe item yang mengikuti Zona Atas ACP Doff (wall/corner_wall/hood). */
const ACP_UPPER_TYPES: ItemType[] = ['wall', 'corner_wall', 'hood'];
/** Tipe item yang mengikuti Zona Bawah &amp; Tall ACP Doff (base, corner_base, island, bar, tall, fridge, electronic). */
const ACP_LOWER_TYPES: ItemType[] = [
  'base', 'sink_base', 'cooktop_base', 'drawer_base', 'dishwasher', 'corner_base',
  'island', 'bar', 'tall', 'fridge', 'electronic',
];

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
  // Model katalog 02/04/09: electronic cabinet otomatis ke ujung dinding bila sisa ruang >= 600mm.
  const catalogModel = input.catalogPresetId ? getAcpCatalogModel(input.catalogPresetId) : undefined;
  if (!input.manualAppliancePlacement && catalogModel?.flags?.electronicTowerAtEnd && applianceInput.electronic.enabled) {
    const wall = walls.find((candidate) => candidate.id === applianceInput.electronic.wallId);
    if (wall) {
      const junction = wallJunctions(walls, wall);
      const length = wallVec(wall).length;
      const end = junction.atEnd ? CORNER_BASE_LEG : 0;
      if (length - end - BASE_APPLIANCE_WIDTHS.electronic >= 0 && length >= BASE_APPLIANCE_WIDTHS.electronic + end) {
        applianceInput.electronic.fromCorner = (length - end - BASE_APPLIANCE_WIDTHS.electronic) / 10;
      }
    }
  }
  // Model katalog 08 (Apartment Compact): sink dikecilkan jadi 600mm bila dinding utama sempit (< 2.0 m).
  const sinkWidth = catalogModel?.flags?.compactSink600WhenTight && input.lengths.back <= 200 ? 600 : BASE_APPLIANCE_WIDTHS.sink;
  const appliances = [
    ['sink', applianceInput.sink, 'sink_base' as ItemType, sinkWidth],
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

/** Tinggi tingkat 2 kabinet atas (mm) sesuai mode `verticalConfig.tier2HeightMode`. */
const TIER2_HEIGHT_MM: Record<400 | 500 | 600, number> = { 400: 400, 500: 500, 600: 600 };

/**
 * Menggabungkan `verticalConfig` Step 1 (tinggi kabinet bawah, backsplash,
 * kabinet atas 600/700/800/1000/Full, double-stack, ceiling filler) ke
 * `ProjectSettings` efektif yang dipakai generator. Tanpa `verticalConfig`,
 * `settings` asli dikembalikan apa adanya (kompatibel mundur).
 */
export function resolveVerticalSettings(input: WizardInput, settings: ProjectSettings): ProjectSettings {
  const vc = input.verticalConfig;
  if (!vc) return settings;
  const baseHeight = vc.baseTopMm;
  const wallGap = vc.backsplashMm;
  const ceilingMm = vc.ceilingHeightMm || settings.globalCabinetHeight;
  // tier1H = tinggi Lapis 1 (sendiri jika bukan double-stack, atau dasar tumpukan jika double-stack).
  const tier1H = vc.upperMode === 'full' ? Math.max(300, ceilingMm - baseHeight - wallGap) : vc.upperMode;
  // Saat doubleStack aktif (dan upperMode bukan 'full'), Lapis 2 DITUMPUK DI ATAS Lapis 1:
  // totalUpperH = tier1H + tier2H (bukan upperHeightMm - tier2Height).
  let totalUpperH = tier1H;
  if (vc.doubleStack && vc.upperMode !== 'full') {
    const tier2H = vc.tier2HeightMode === 'full' ? Math.max(250, ceilingMm - baseHeight - wallGap - tier1H) : TIER2_HEIGHT_MM[vc.tier2HeightMode];
    totalUpperH = tier1H + tier2H;
  }
  const globalCabinetHeight = baseHeight + wallGap + totalUpperH;
  return {
    ...settings,
    baseHeight,
    wallGap,
    globalCabinetHeight,
    ceilingHeightMm: vc.ceilingHeightMm,
    countertop: {
      ...settings.countertop,
      backsplash: true,
      backsplashAuto: false,
      backsplashHeight: wallGap,
    },
  };
}

/** Bagian config kabinet atas untuk double-stack & ceiling filler sesuai `verticalConfig`. */
function verticalWallConfig(input: WizardInput, upperHeightMm: number): Partial<ItemConfig> {
  const vc = input.verticalConfig;
  if (!vc) return {};
  const cfg: Partial<ItemConfig> = {};
  if (vc.doubleStack) {
    // tier1H = tinggi Lapis 1 (dasar tumpukan); upperHeightMm di sini adalah totalUpperH (tier1H + tier2H)
    // yang sudah dihitung resolveVerticalSettings, sehingga tier1H harus diturunkan ulang dari rumus yang sama.
    const tier1H = vc.upperMode === 'full' ? upperHeightMm : vc.upperMode;
    const tier2H = vc.tier2HeightMode === 'full' ? Math.max(250, upperHeightMm - tier1H) : TIER2_HEIGHT_MM[vc.tier2HeightMode];
    cfg.doubleStack = true;
    cfg.wallTier1HeightMm = tier1H;
    cfg.wallTier2HeightMm = tier2H;
    cfg.upperTierHeight = tier2H;
    cfg.wallTier2DepthMm = Math.min(600, Math.max(500, vc.tier2DepthMm));
  }
  if (vc.ceilingFiller) cfg.ceilingFiller = true;
  return cfg;
}

/** Kaki kabinet sudut bawah (mm) otomatis ketika tier-2 double-stack lebih dalam dari standar — tanpa overlap/gap. */
function cornerLegForVerticalConfig(input: WizardInput): number {
  const vc = input.verticalConfig;
  if (!vc?.doubleStack) return CORNER_BASE_LEG;
  return Math.max(CORNER_BASE_LEG, vc.tier2DepthMm + 180);
}

export function generateLayout(input: WizardInput, rawSettings: ProjectSettings): { walls: Wall[]; items: NewItemInput[]; countertop: ProjectSettings['countertop']['type']; warnings: string[] } {
  const settings = resolveVerticalSettings(input, rawSettings);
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
  const countertop = (input.catalogPresetId && getAcpCatalogModel(input.catalogPresetId)?.countertop) || input.material.countertop;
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
    const seq: { type: ItemType; w: number; config: ItemConfig; name?: string; offset: number; isFiller?: boolean }[] = [];
    for (const slot of wallSlots.filter((slot) => slot.type !== 'corner_base' && !(opt.microwave && slot.type === 'electronic'))) {
      const config: ItemConfig = slot.key === 'sink' ? { doorCount: structure.arrangement === 'drawers' ? 0 : 2, drawerCount: structure.arrangement === 'drawers' ? 2 : 0, leftAccessory: opt.dishRack ? 'dish_rack' : opt.spiceRack ? 'spice_rack' : 'shelf', rightAccessory: 'trash_bin' }
        : slot.key === 'cooktop' ? { doorCount: structure.arrangement === 'drawers' ? 0 : 2, drawerCount: 1, rightAccessory: opt.gasRack ? 'gas_rack' : 'shelf', gasType: '12kg', gasAccessStyle: 'swing_door' }
          : slot.key === 'fridge' ? { fridgeType: 'sbs', fridgeW: 900, fridgeH: Math.min(1750, settings.globalCabinetHeight - 260), fridgeD: 650 }
            : slot.key === 'electronic' ? { slot1: opt.dispenser ? 'dispenser' : opt.magiccom ? 'magiccom' : 'shelf', slot2: opt.microwave ? 'microwave' : 'shelf', electronicPreset: 'custom' } : {};
      const type = structure.arrangement === 'drawers' && slot.type === 'base' ? 'drawer_base' : slot.type;
      const isFiller = slot.key.startsWith('fill-') || slot.key.startsWith('filler-');
      seq.push({ type, w: slot.w, config, offset: slot.offset, name: slot.key === 'sink' ? 'Sink Cabinet 80cm' : slot.key === 'cooktop' ? 'Cooktop Cabinet' : slot.key === 'fridge' ? 'Kulkas Side-by-Side' : slot.key === 'electronic' ? 'Electronic Cabinet' : undefined, isFiller });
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
    const vc = input.verticalConfig;
    const upperHeightMm = vc ? settings.globalCabinetHeight - settings.baseHeight - settings.wallGap : 700;
    const cornerWallLeg = cornerLegForVerticalConfig(input);
    const cornerWallCfg = verticalWallConfig(input, upperHeightMm);
    if (j.atStart) {
      const cid = uid('CB');
      const cornerBase = planned.slots.find((slot) => slot.key === `corner-base-${wall.id}`)!;
      const cornerWall = planned.slots.find((slot) => slot.key === `corner-wall-${wall.id}`)!;
      const cornerBasePosition = placeOnWall(wall, cornerBase.offset, cornerBase.w, cornerBase.d);
      items.push({ id: cid, type: cornerBase.type, dims: { w: cornerBase.w, h: settings.baseHeight, d: cornerBase.d }, name: 'Corner Base L', wallId: wall.id, orderIndex: order++, position: { x: cornerBasePosition.x, y: 0, z: cornerBasePosition.z }, rotationY: cornerBasePosition.rotationY, materials: mat, config: { cornerDoorStyle: 'bifold', lazySusan: true, cornerOrientation: 'auto', concrete_existing: input.concreteExisting } });
      if (wantWall) {
        const cornerWallPosition = placeOnWall(wall, cornerWall.offset, cornerWallLeg, cornerWallLeg);
        items.push({ id: uid('CW'), type: cornerWall.type, dims: { w: cornerWallLeg, h: vc ? upperHeightMm : 700, d: cornerWallLeg }, name: 'Corner Wall L', wallId: wall.id, orderIndex: order++, position: { x: cornerWallPosition.x, y: 0, z: cornerWallPosition.z }, rotationY: cornerWallPosition.rotationY, materials: mat, config: { cornerDoorStyle: 'bifold', cornerOrientation: 'auto', parentId: cid, ...cornerWallCfg }, led: ledCfg });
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
      // Housing kulkas: jaga tinggi minimal 1850mm bila globalCabinetHeight lebih rendah,
      // agar puncak housing + kabinet over-fridge tetap rata satu garis dengan Wall Cabinet/
      // Corner Wall L/Cooker Hood saat globalCabinetHeight >= 2000 (fridgeH sudah disesuaikan di atas).
      const tallH = s.type === 'fridge' ? Math.max(settings.globalCabinetHeight, 1850) : settings.globalCabinetHeight;
      items.push({ id, type: s.type, dims: { w: s.w, h: isTall ? tallH : settings.baseHeight, d: 600 }, name: s.name, wallId: wall.id, orderIndex: order++, position: { x: placed.x, y: 0, z: placed.z }, rotationY: placed.rotationY, materials: mat, config: isTall ? { ...s.config, ...(vc?.ceilingFiller ? { ceilingFiller: true } : {}) } : { ...s.config, ...(s.isFiller ? { autoFillPantryCandidate: true } : {}) } });
      if (isTall || s.type === 'custom') return;
      let ww = s.w;
      // Saat cornerWallLeg (dinamis untuk double-stack tier2Depth besar) > CORNER_WALL_LEG standar,
      // kurangi lebar Wall Cabinet/Hood tetangga sudut sebesar selisihnya agar baris atas tetap
      // rapat 0mm overlap dan 0mm gap dengan Corner Wall L yang lebih lebar.
      if (j.atStart && idx === 0) ww += CORNER_BASE_LEG - cornerWallLeg;
      if (j.atEnd && idx === seq.length - 1) ww += CORNER_BASE_LEG - cornerWallLeg;
      if (s.type === 'cooktop_base') {
        if (wantHood) items.push({ id: uid('HD'), type: 'hood', dims: { w: ww, h: vc ? upperHeightMm : 700, d: settings.wallDepth }, name: `Cooker Hood ${Math.round(ww / 10)}cm`, wallId: wall.id, orderIndex: order++, materials: mat, config: { hoodHeight: 70, parentId: id, ...cornerWallCfg }, led: { underCabinet: true } });
      } else if (wantWall) {
        const cfg: ItemConfig = { doorCount: ww > 600 ? 2 : 1, parentId: id, ...cornerWallCfg };
        if (ww >= 560 && s.type !== 'sink_base' && upperAppliances.length) cfg.upperAppliance = upperAppliances.shift();
        if (s.type === 'sink_base') cfg.glassDoor = structure.upper === 'glass-accent';
        if (structure.upper === 'open-shelf') cfg.openShelf = true;
        const upperHeight = vc ? upperHeightMm : structure.upperToCeiling ? Math.max(700, settings.globalCabinetHeight - 300) : 700;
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
  const withZoneColors = applyAcpZoneColors(input, items);
  const withModelRules = applyAcpModelRules(input, withZoneColors, settings);
  return { walls, items: withModelRules.map((item) => ({ ...item, config: { hingeSideSource: 'auto', ...item.config } })), countertop, warnings: planned.warnings };
}

/** Materials untuk satu AcpColorId — dipakai saat mewarnai item hasil generate (bukan via applyMaterialZones). */
function acpMaterialsFor(colorId: AcpColorId | string | undefined): Partial<Materials> | null {
  const preset = getAcpColorPreset(colorId);
  if (!preset) return null;
  return {
    doorMaterial: ACP_DOOR_MATERIAL,
    doorColor: preset.hex,
    bodyFollowsDoor: preset.bodyFollowsDoor,
    sidesFollowDoor: preset.sidesFollowDoor,
    toeKickFollowsDoor: preset.toeKickFollowsDoor,
    interiorColor: preset.interiorColor,
    acpColorId: preset.id,
    handleColor: preset.recommendedHandleColor,
  };
}


/**
 * Menerapkan warna 2-zona ACP Doff ke item hasil generate: `upperColorId` pada
 * wall/corner_wall/hood, `lowerColorId` pada base, corner_base, tall, fridge,
 * electronic, island, bar (sesuai `tallFollowsZone`).
 */
function applyAcpZoneColors(input: WizardInput, items: NewItemInput[]): NewItemInput[] {
  const { upperColorId, lowerColorId } = input;
  if (!upperColorId && !lowerColorId) return items;
  const upperMaterials = acpMaterialsFor(upperColorId);
  const lowerMaterials = acpMaterialsFor(lowerColorId);
  const tallTypes: ItemType[] = ['tall', 'fridge', 'electronic'];
  const upperTypes = input.tallFollowsZone === 'upper' ? [...ACP_UPPER_TYPES, ...tallTypes] : ACP_UPPER_TYPES;
  const lowerTypes = input.tallFollowsZone === 'upper' ? ACP_LOWER_TYPES.filter((t) => !tallTypes.includes(t)) : ACP_LOWER_TYPES;
  return items.map((item) => {
    if (upperMaterials && upperTypes.includes(item.type)) return { ...item, materials: { ...item.materials, ...upperMaterials } };
    if (lowerMaterials && lowerTypes.includes(item.type)) return { ...item, materials: { ...item.materials, ...lowerMaterials } };
    return item;
  });
}

/**
 * Aturan tambahan per model katalog `01`-`10` (lihat acpCatalogPresets.ts):
 * - 02/04/09: electronic tower otomatis di ujung dinding bila sisa ruang >= 600mm (di planLayout).
 * - 06: peninsula mini bar — tambahkan/putar unit bar tegak lurus di ujung terbuka.
 * - 07: J-Pull sewarna pintu & countertop granit hitam.
 * - 08: oven tanam di bawah cooktop (dirender di genBase, cabinets.ts).
 * - 09: slot pengisi (filler) satu sisi >= 450mm dikonversi menjadi tall pantry plafon penuh.
 */
function applyAcpModelRules(input: WizardInput, items: NewItemInput[], settings: ProjectSettings): NewItemInput[] {
  const model = input.catalogPresetId ? getAcpCatalogModel(input.catalogPresetId) : undefined;
  let next = items;

  // Model 07 (Seamless Handleless L): J-Pull sewarna pintu — bukan 'gola' hitam tebal.
  if (model?.flags?.handleType === 'j') {
    const upperPreset = getAcpColorPreset(model.upperColorId);
    const lowerPreset = getAcpColorPreset(model.lowerColorId);
    next = next.map((item) => {
      const isUpper = ACP_UPPER_TYPES.includes(item.type);
      const preset = isUpper ? upperPreset : lowerPreset;
      const handleColor = preset?.hex ?? item.materials?.doorColor ?? item.materials?.handleColor;
      return { ...item, materials: { ...item.materials, handleType: 'j', ...(handleColor ? { handleColor } : {}) } };
    });
  }

  if (model?.flags?.underCounterOven) {
    next = next.map((item) => (item.name === 'Cooktop Cabinet' ? { ...item, config: { ...item.config, underCounterOven: true } } : item));
  }

  if (model?.flags?.accentOpenUpperShelf) {
    let assigned = false;
    next = next.map((item) => {
      if (assigned || item.type !== 'wall') return item;
      assigned = true;
      return { ...item, config: { ...item.config, openShelf: true } };
    });
  }

  // Model 02/04/09: electronic tower otomatis di ujung dinding sudah ditangani oleh planLayout
  // (lihat pengecekan catalogModel?.flags?.electronicTowerAtEnd di atas, sebelum slot dihitung).

  // Model 06: peninsula mini bar — bila belum ada item 'bar', tambahkan otomatis tegak lurus
  // di ujung terbuka dinding dapur (dekat island bila ada, atau dinding terakhir).
  if (model?.flags?.peninsulaMiniBar) {
    const hasBar = next.some((item) => item.type === 'bar');
    if (!hasBar) {
      const anchor = next.find((item) => item.type === 'island') ?? next.find((item) => item.wallId);
      const ax = anchor?.position?.x ?? 0;
      const az = anchor?.position?.z ?? 0;
      const ad = anchor?.type === 'island' ? anchor.dims.d : 600;
      next = [...next, {
        id: uid('BR'),
        type: 'bar',
        dims: { w: 1300, h: 850, d: 600 },
        name: 'Meja Bar',
        wallId: null,
        position: { x: ax, y: 0, z: az + ad / 2 + 300 },
        rotationY: 90,
        materials: next[0]?.materials ?? {},
        config: { barOverhang: 300, footRest: true, stools: 2 },
      }];
    } else {
      next = next.map((item) => (item.type === 'bar' ? { ...item, rotationY: ((item.rotationY ?? 0) + 90) % 360, config: { ...item.config, stools: 2 } } : item));
    }
  }

  // Model 09: filler (base >= 450mm) dikonversi menjadi tall pantry plafon penuh dengan
  // dims.h = settings.globalCabinetHeight; hapus wall anak (parentId === item.id) di atasnya
  // agar tidak bertumpuk.
  if (model?.flags?.autoFillSideWithTallPantry) {
    const convertedIds = new Set<string>();
    next = next.map((item) => {
      if (!item.config?.autoFillPantryCandidate || item.dims.w < 450 || !item.id) return item;
      convertedIds.add(item.id);
      return { ...item, type: 'tall', name: 'Tall Pantry', dims: { ...item.dims, h: settings.globalCabinetHeight }, config: { ...item.config, ceilingFiller: true } };
    });

    if (convertedIds.size) {
      next = next.filter((item) => !(item.config?.parentId && convertedIds.has(item.config.parentId) && item.type === 'wall'));
    }
  }

  // Bersihkan flag sementara generator — tidak pernah disimpan pada item final.
  return next.map((item) => {
    if (!item.config?.autoFillPantryCandidate) return item;
    const { autoFillPantryCandidate: _discard, ...rest } = item.config;
    return { ...item, config: rest };
  });

}

export const ACCESSORY_FOR_OPTION: Record<string, Accessory> = { dishRack: 'dish_rack', spiceRack: 'spice_rack', gasRack: 'gas_rack' };

/** Pusat island (mm). Menggunakan posisi hasil drag di diagram bila ada. */
export function islandCenter(input: WizardInput): { x: number; z: number } {
  if (input.islandPos) return { x: input.islandPos.x * 10, z: input.islandPos.z * 10 };
  const iw = input.islandDims.w * 10, idp = input.islandDims.d * 10;
  const xOff = input.shape === 'I' || input.shape === 'G' ? 0 : 700;
  return { x: Math.max(xOff + 600 + 1000 + iw / 2, (input.lengths.back * 10) / 2 + xOff / 2), z: 600 + 1100 + idp / 2 };
}
