import { z } from 'zod';
import {
  cabinetDetailSpecSchema,
  type ArchCabinetSpec,
  type ArchFurniture,
  type ArchFurnitureKind,
} from '../architecture/contract';
import { DEFAULT_LED, DEFAULT_MATERIALS, DEFAULT_SETTINGS } from '../lib/constants';
import type {
  CabinetTierSpec,
  DoorMaterial,
  FroyekNotice,
  FurnitureWindowZone,
  Item,
  ItemConfig,
  ItemType,
  LedConfig,
  Materials,
  ProjectData,
  Wall,
} from '../types';
import { compileFroyekDesignV3, parseFroyekDesignV3 } from '../design/froyekDesignV3';

export const FROYEK_FURNITURE_SCHEMA_VERSIONS = ['FroyekFurnitureV1', 'FroyekFurnitureV2', 'FroyekDesignV3'] as const;
export type FroyekFurnitureSchemaVersion = (typeof FROYEK_FURNITURE_SCHEMA_VERSIONS)[number];

export const FURNITURE_UNIT_KINDS = [
  'kitchen_base',
  'kitchen_wall',
  'kitchen_tall',
  'kitchen_corner_base',
  'kitchen_corner_wall',
  'kitchen_island',
  'kitchen_peninsula',
  'floating_shelf',
  'ceiling_canopy',
  'hanging_rack',
  'appliance_freestanding',
  'lemari',
  'kabinet_rendah',
  'tv_backdrop',
  'study_desk',
  'shoe_bench',
  'vanity',
] as const;
export type FurnitureUnitKind = (typeof FURNITURE_UNIT_KINDS)[number];

const DOOR_ENUM = ['sliding', 'swing', 'open', 'flap_down'] as const;
const FACE_ENUM = ['flat', 'shaker', 'beadboard', 'wood_slat'] as const;
const GLASS_ENUM = ['clear', 'fluted', 'smoked'] as const;
const SUPPORT_ENUM = ['plinth', 'open_legs_wood', 'open_legs_metal', 'wall_hung'] as const;
const WATERFALL_ENUM = ['none', 'left', 'right', 'both'] as const;
const END_SHAPE_ENUM = ['rect', 'chamfer_left', 'chamfer_right', 'quarter_round_left', 'quarter_round_right'] as const;
const UNDER_MODULE_ENUM = ['none', 'open_cubby', 'slim_hood_black'] as const;
const CANOPY_ENUM = ['none', 'wood_slat_pergola', 'hanging_iron_rack'] as const;
const GRAIN_ENUM = ['vertical', 'horizontal', 'none'] as const;
const DOOR_MATERIALS_ENUM = ['HPL', 'Duco', 'PVC', 'ACP', 'Solid Wood', 'Glass'] as const;

const noticeSchema = z.object({
  severity: z.enum(['info', 'warning', 'limitation']).default('info'),
  element: z.string().optional(),
  requested: z.string().optional(),
  appliedAlternative: z.string().optional(),
  userMessage: z.string().min(1),
});

const skillTierDoorsSchema = z
  .object({
    type: z.string().max(40).optional(),
    panels: z.number().int().min(0).max(6).optional(),
    tracks: z.number().int().min(1).max(4).optional(),
    overlapM: z.number().nonnegative().optional(),
    drawers: z.number().int().min(0).max(6).optional(),
  })
  .passthrough();

const tierInputSchema = z
  .object({
    hM: z.number().positive().optional(),
    hMm: z.number().positive().optional(),
    heightM: z.number().positive().optional(),
    door: z.enum(DOOR_ENUM).optional(),
    doorCount: z.number().int().min(0).max(6).optional(),
    shelves: z.number().int().min(0).max(8).optional(),
    label: z.string().max(60).optional(),
    doors: skillTierDoorsSchema.optional(),
  })
  .passthrough();

const accentBandInputSchema = z
  .object({
    enabled: z.boolean().optional(),
    color: z.string().optional(),
    yBottomM: z.number().nonnegative().optional(),
    yM: z.number().nonnegative().optional(),
    heightM: z.number().positive().max(0.5).optional(),
    wrapSides: z.boolean().optional(),
    metalness: z.number().min(0).max(1).optional(),
    roughness: z.number().min(0).max(1).optional(),
  })
  .passthrough();

const unitSchema = z
  .object({
    id: z.string().min(1).max(64),
    kind: z.enum(FURNITURE_UNIT_KINDS),
    label: z.string().max(120).optional(),
    roomId: z.string().max(64).optional(),
    level: z.number().int().min(0).max(5).optional(),
    xM: z.number().finite().optional(),
    zM: z.number().finite().optional(),
    yM: z.number().finite().optional(),
    x: z.number().finite().optional(),
    z: z.number().finite().optional(),
    y: z.number().finite().optional(),
    lengthM: z.number().positive(),
    heightM: z.number().positive(),
    depthM: z.number().positive(),
    rotationDeg: z.number().finite().optional(),
    rotation: z.number().finite().optional(),
    orientation: z.enum(['back', 'left', 'right', 'front', 'bar', 'island']).optional(),
    color: z.string().optional(),
    doorColor: z.string().optional(),
    bodyColor: z.string().optional(),
    doorMaterial: z.enum(DOOR_MATERIALS_ENUM).optional(),
    faceStyle: z.enum(FACE_ENUM).optional(),
    glassStyle: z.enum(GLASS_ENUM).optional(),
    frameColor: z.string().optional(),
    handleless: z.boolean().optional(),
    handleType: z.enum(['bar', 'knob', 'j', 'gola', 'push']).optional(),
    grainDirection: z.enum(GRAIN_ENUM).optional(),
    interiorColor: z.string().optional(),
    shelfSupport: z.enum(['standard', 'l_bracket_white']).optional(),
    boardM: z.number().positive().max(0.2).optional(),
    plinthM: z.number().nonnegative().max(0.5).optional(),
    crownMolding: z.boolean().optional(),
    bays: z.number().int().min(1).max(6).optional(),
    doorCount: z.number().int().min(0).max(6).optional(),
    doors: z.union([z.number().int().min(0).max(6), z.enum(DOOR_ENUM)]).optional(),
    doorType: z.enum(['swing', 'liftup', 'flap_down']).optional(),
    tiers: z.array(tierInputSchema).min(1).max(8).optional(),
    shelves: z.number().int().min(0).max(8).optional(),
    drawers: z.number().int().min(0).max(6).optional(),
    drawerCount: z.number().int().min(0).max(6).optional(),
    drawerRatios: z.array(z.number().positive()).max(8).optional(),
    accentBand: accentBandInputSchema.optional(),
    sink: z
      .object({
        type: z.string().optional(),
        finish: z.enum(['steel', 'matte_black']).optional(),
      })
      .passthrough()
      .optional(),
    sinkFinish: z.enum(['steel', 'matte_black']).optional(),
    cooktop: z.boolean().optional(),
    cooktopType: z.string().optional(),
    stove: z.boolean().optional(),
    cornerDoorStyle: z.enum(['bifold', 'two', 'one', 'diagonal', 'open_corner']).optional(),
    endShape: z.enum(END_SHAPE_ENUM).optional(),
    floatingShelf: z.boolean().optional(),
    plankThickness: z.number().positive().optional(),
    kneeSpace: z.boolean().optional(),
    baseSupport: z.enum(SUPPORT_ENUM).optional(),
    waterfall: z.enum(WATERFALL_ENUM).optional(),
    underModule: z.enum(UNDER_MODULE_ENUM).optional(),
    underModuleHeight: z.number().positive().optional(),
    slot1Style: z.enum(['standard', 'framed_pocket']).optional(),
    slot1BottomY: z.number().nonnegative().optional(),
    slot1PocketW: z.number().positive().optional(),
    overheadCanopy: z.enum(CANOPY_ENUM).optional(),
    utensilRail: z.boolean().optional(),
    applianceGap: z.boolean().optional(),
    benchSeat: z.boolean().optional(),
    mirrorLed: z.boolean().optional(),
    backdropStyle: z.enum(['wood_slat', 'marble', 'panel']).optional(),
    countertop: z.string().optional(),
    led: z
      .object({
        underCabinet: z.boolean().optional(),
        insideUpper: z.boolean().optional(),
        insideBase: z.boolean().optional(),
        plinth: z.boolean().optional(),
        temperature: z.number().optional(),
        trigger: z.enum(['always', 'onOpen']).optional(),
        intensity: z.number().min(0).max(100).optional(),
      })
      .passthrough()
      .optional(),
    ext: z.array(z.unknown()).optional(),
  })
  .passthrough();

const windowZoneSchema = z
  .object({
    wall: z.string().default('back'),
    xM: z.number().nonnegative(),
    widthM: z.number().positive(),
    sillM: z.number().nonnegative().optional(),
    heightM: z.number().positive().optional(),
  })
  .passthrough();

const roomSchema = z
  .object({
    widthM: z.number().positive().optional(),
    depthM: z.number().positive().optional(),
    walls: z.union([z.enum(['I', 'L', 'U']), z.array(z.string())]).optional(),
    windowZones: z.array(windowZoneSchema).optional(),
    backsplash: z
      .object({
        heightM: z.number().positive().optional(),
        color: z.string().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

const extSchema = z
  .object({
    capability: z.string().min(1),
    target: z.string().min(1),
    data: z.record(z.string(), z.unknown()).default({}),
    fallback: z.record(z.string(), z.unknown()).optional(),
  })
  .passthrough();

const furnitureInputSchema = z
  .object({
    schemaVersion: z.enum(FROYEK_FURNITURE_SCHEMA_VERSIONS),
    projectName: z.string().max(120).optional(),
    room: roomSchema.optional(),
    notices: z.array(noticeSchema).optional(),
    ext: z.array(extSchema).optional(),
    units: z.array(unitSchema).min(1),
  })
  .passthrough();

export type FroyekFurnitureUnit = z.infer<typeof unitSchema>;
export type FroyekFurnitureRaw = z.infer<typeof furnitureInputSchema>;

class FroyekFurnitureCompileError extends Error {
  constructor(public readonly errors: string[]) {
    super(errors.join(' · '));
    this.name = 'FroyekFurnitureCompileError';
  }
}

const round = (n: number) => Math.round(n);
const mm = (m: number) => round(m * 1000);

function isRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function deepMerge<T extends Record<string, unknown>>(base: T, patch: Record<string, unknown>): T {
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    if (isRecord(v) && isRecord(out[k])) out[k] = deepMerge(out[k] as Record<string, unknown>, v);
    else out[k] = v;
  }
  return out as T;
}

function parseExtTargetId(target: string): { scope: 'unit' | 'room' | 'other'; id: string | null } {
  const trimmed = target.trim();
  const unitBracket = trimmed.match(/^units?\[(?:id=)?([^\]]+)\]$/i);
  if (unitBracket) return { scope: 'unit', id: unitBracket[1].trim() };
  const unitDot = trimmed.match(/^units?\.([^\s]+)$/i);
  if (unitDot) return { scope: 'unit', id: unitDot[1].trim() };
  const unitCall = trimmed.match(/^units?\((?:id=)?([^)]+)\)$/i);
  if (unitCall) return { scope: 'unit', id: unitCall[1].trim() };
  if (/^room/i.test(trimmed)) return { scope: 'room', id: trimmed };
  if (/^[a-z0-9_-]+$/i.test(trimmed)) return { scope: 'unit', id: trimmed };
  return { scope: 'other', id: null };
}

const KNOWN_UNIT_DATA_KEYS = new Set<string>([
  ...Object.keys(unitSchema.shape),
  'led',
  'sink',
  'accentBand',
]);

export function getFroyekFurnitureIssues(raw: unknown): string[] {
  const parsed = furnitureInputSchema.safeParse(raw);
  if (parsed.success) return [];
  return parsed.error.issues.map((issue) => `${issue.path.join('.') || '$'}: ${issue.message}`);
}

interface PreparedInput {
  raw: FroyekFurnitureRaw;
  units: FroyekFurnitureUnit[];
  notices: FroyekNotice[];
  windowZones: FurnitureWindowZone[];
  room: { widthMm: number; depthMm: number; walls: 'I' | 'L' | 'U' } | null;
  backsplash: { heightMm: number | null; color: string | null };
}

function prepareInput(raw: unknown): PreparedInput {
  const parsed = furnitureInputSchema.safeParse(raw);
  if (!parsed.success) {
    throw new FroyekFurnitureCompileError(parsed.error.issues.map((i) => `${i.path.join('.') || '$'}: ${i.message}`));
  }
  const input = parsed.data;
  const notices: FroyekNotice[] = [...(input.notices ?? [])];
  let units: FroyekFurnitureUnit[] = input.units.map((u) => ({ ...u }) as FroyekFurnitureUnit);

  // Terapkan ext[] yang menargetkan units[id=...] atau unit id langsung.
  const pendingExts = [...(input.ext ?? [])];
  for (const unit of units) {
    if (Array.isArray(unit.ext)) pendingExts.push(...unit.ext.map((e) => extSchema.parse(e)));
  }
  for (const ext of pendingExts) {
    const target = parseExtTargetId(ext.target);
    if (target.scope === 'unit' && target.id) {
      const idx = units.findIndex((u) => u.id === target.id);
      if (idx >= 0) {
        const dataKeys = Object.keys(ext.data ?? {});
        const useful = dataKeys.some((k) => KNOWN_UNIT_DATA_KEYS.has(k));
        if (useful || dataKeys.length === 0) {
          if (dataKeys.length > 0) {
            units[idx] = deepMerge(units[idx] as Record<string, unknown>, ext.data) as FroyekFurnitureUnit;
          }
          continue;
        }
        if (ext.fallback) {
          units[idx] = deepMerge(units[idx] as Record<string, unknown>, ext.fallback) as FroyekFurnitureUnit;
        }
        notices.push({
          severity: 'limitation',
          element: target.id,
          requested: ext.capability,
          appliedAlternative: ext.fallback ? Object.keys(ext.fallback).join(', ') : 'properti native terdekat',
          userMessage: `Pengayaan "${ext.capability}" pada unit ${target.id} tidak sepenuhnya didukung JSON; data fallback/native diterapkan.`,
        });
        continue;
      }
    }
    if (ext.fallback && Object.keys(ext.fallback).length > 0) {
      notices.push({
        severity: 'info',
        element: ext.target,
        requested: ext.capability,
        appliedAlternative: Object.keys(ext.fallback).join(', '),
        userMessage: `Ekstensi "${ext.capability}" tidak memiliki target unit yang cocok; nilai fallback dicatat.`,
      });
    }
  }

  const room = input.room
    ? {
        widthMm: input.room.widthM ? mm(input.room.widthM) : 4000,
        depthMm: input.room.depthM ? mm(input.room.depthM) : 3000,
        walls: (Array.isArray(input.room.walls) ? 'I' : (input.room.walls ?? 'I')) as 'I' | 'L' | 'U',
      }
    : null;

  const windowZones: FurnitureWindowZone[] = (input.room?.windowZones ?? []).map((wz) => ({
    wall: wz.wall ?? 'back',
    xMm: mm(wz.xM),
    widthMm: mm(wz.widthM),
    sillMm: wz.sillM !== undefined ? mm(wz.sillM) : 1000,
    heightMm: wz.heightM !== undefined ? mm(wz.heightM) : 600,
  }));

  // Potong / lewati kabinet atas yang menabrak windowZones[] pada dinding yang sama.
  if (windowZones.length > 0) {
    const kept: FroyekFurnitureUnit[] = [];
    for (const unit of units) {
      const upperKind = unit.kind === 'kitchen_wall' || unit.kind === 'kitchen_corner_wall';
      if (!upperKind) {
        kept.push(unit);
        continue;
      }
      const xMm = mm(unit.xM ?? unit.x ?? 0);
      const wMm = mm(unit.lengthM);
      const yMm = unit.yM !== undefined ? mm(unit.yM) : 1500;
      const hMm = mm(unit.heightM);
      const collision = windowZones.find((wz) => {
        if (wz.wall !== 'back') return false;
        const overlapX = xMm - wMm / 2 < wz.xMm + wz.widthMm && xMm + wMm / 2 > wz.xMm;
        const overlapY = yMm < wz.sillMm + wz.heightMm && yMm + hMm > wz.sillMm;
        return overlapX && overlapY;
      });
      if (collision) {
        notices.push({
          severity: 'limitation',
          element: unit.label ?? unit.id,
          requested: `Kabinet atas ${unit.id} pada zona jendela`,
          appliedAlternative: 'Kabinet atas dilewati; jendela & kaca backsplash bening ditempatkan di zona tersebut',
          userMessage: `${unit.label ?? unit.id} menabrak zona jendela dan tidak ditempatkan; bukaan jendela tetap dibuat.`,
        });
        continue;
      }
      kept.push(unit);
    }
    units = kept;
  }

  if (room) units = units.map((unit) => wallAttachedUnit(unit, room));
  appendFurnitureCollisionNotices(units, notices);

  return {
    raw: input,
    units,
    notices,
    windowZones,
    room,
    backsplash: {
      heightMm: input.room?.backsplash?.heightM ? mm(input.room.backsplash.heightM) : null,
      color: input.room?.backsplash?.color ?? null,
    },
  };
}

function rotationOf(unit: FroyekFurnitureUnit): number {
  if (unit.rotationDeg !== undefined) return unit.rotationDeg;
  if (unit.rotation !== undefined) return unit.rotation;
  switch (unit.orientation) {
    case 'left':
      return 90;
    case 'right':
      return -90;
    case 'front':
    case 'bar':
    case 'island':
      return 180;
    default:
      return 0;
  }
}

function wallAttachedUnit(unit: FroyekFurnitureUnit, room: PreparedInput['room']): FroyekFurnitureUnit {
  if (!room || unit.kind === 'kitchen_island' || unit.kind === 'kitchen_peninsula') return unit;
  const orientation = unit.orientation ?? 'back';
  const x = unit.xM ?? unit.x ?? 0;
  const z = unit.zM ?? unit.z ?? 0;
  if (orientation === 'left') return { ...unit, xM: unit.depthM / 2, zM: z, rotationDeg: unit.rotationDeg ?? unit.rotation ?? 90 };
  if (orientation === 'right') return { ...unit, xM: room.widthMm / 1000 - unit.depthM / 2, zM: z, rotationDeg: unit.rotationDeg ?? unit.rotation ?? -90 };
  if (orientation === 'front') return { ...unit, xM: x, zM: unit.depthM / 2, rotationDeg: unit.rotationDeg ?? unit.rotation ?? 180 };
  return { ...unit, xM: x, zM: room.depthMm / 1000 - unit.depthM / 2, rotationDeg: unit.rotationDeg ?? unit.rotation ?? 0 };
}

function appendFurnitureCollisionNotices(units: FroyekFurnitureUnit[], notices: FroyekNotice[]): void {
  const boxes = units.map((unit) => {
    const x = unit.xM ?? unit.x ?? 0; const z = unit.zM ?? unit.z ?? 0;
    const rotated = Math.abs(rotationOf(unit)) % 180 === 90;
    const w = rotated ? unit.depthM : unit.lengthM; const d = rotated ? unit.lengthM : unit.depthM;
    const y = unit.yM ?? unit.y ?? defaultElevationMm(unit) / 1000;
    return { unit, minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, minY: y, maxY: y + unit.heightM };
  });
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i]; const b = boxes[j];
    if (a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ && a.minY < b.maxY && a.maxY > b.minY) {
      notices.push({ severity: 'warning', element: `${a.unit.id},${b.unit.id}`, userMessage: `Tabrakan furnitur antara ${a.unit.id} dan ${b.unit.id} terdeteksi; posisi dipertahankan.` });
    }
  }
}

function defaultElevationMm(unit: FroyekFurnitureUnit): number {
  if (unit.yM !== undefined) return mm(unit.yM);
  if (unit.y !== undefined) return mm(unit.y);
  switch (unit.kind) {
    case 'kitchen_wall':
    case 'kitchen_corner_wall':
    case 'hanging_rack':
      return 1500;
    case 'floating_shelf':
      return 1450;
    case 'ceiling_canopy':
      return 2400;
    case 'vanity':
      return 450;
    default:
      return 0;
  }
}

function hasExplicitElevation(unit: FroyekFurnitureUnit): boolean {
  return unit.yM !== undefined || unit.y !== undefined;
}

function tierDoorFromSkillType(type: string | undefined, hasDrawers: boolean, hasPanels: boolean): CabinetTierSpec['door'] | undefined {
  if (!type) return undefined;
  const t = type.toLowerCase();
  if (t === 'geser' || t === 'kaca_fluted' || t === 'lapping') return 'sliding';
  if (t === 'engsel') return 'swing';
  if (t === 'laci') return 'sliding';
  if (t === 'terbuka' || t === 'ceruk_berbingkai' || t === 'ceruk_terbuka' || t === 'open' || t === 'niche') return 'open';
  if (t === 'flap' || t === 'lift' || t === 'flap_down') return 'flap_down';
  if (hasDrawers && !hasPanels) return 'sliding';
  return undefined;
}

function buildTiers(unit: FroyekFurnitureUnit, heightMm: number, widthMm: number): CabinetTierSpec[] {
  if (unit.tiers && unit.tiers.length > 0) {
    const tierHeight = (t: NonNullable<FroyekFurnitureUnit['tiers']>[number]) =>
      t.hMm ?? (t.hM ? t.hM * 1000 : t.heightM ? t.heightM * 1000 : 0);
    const sum = unit.tiers.reduce((acc, t) => acc + tierHeight(t), 0);
    const scale = sum > 0 && Math.abs(sum - heightMm) > 1 ? heightMm / sum : 1;
    return unit.tiers.map((t, i) => {
      const rawH = tierHeight(t) || heightMm / unit.tiers!.length;
      const skillDoors = t.doors;
      const door =
        t.door ??
        tierDoorFromSkillType(skillDoors?.type, (skillDoors?.drawers ?? 0) > 0, (skillDoors?.panels ?? 0) > 0) ??
        (i === 0 ? 'swing' : 'sliding');
      const panels = t.doorCount ?? skillDoors?.panels ?? skillDoors?.drawers;
      return {
        hMm: round(rawH * scale),
        door,
        doorCount: panels ?? (widthMm >= 2400 ? 4 : widthMm >= 900 ? 2 : 1),
        shelves: t.shelves ?? 1,
        label: t.label,
      };
    });
  }
  const doorFromEnum = typeof unit.doors === 'string' ? unit.doors : null;
  const sliding = doorFromEnum === 'sliding' || unit.kind === 'lemari';
  const door = doorFromEnum === 'open' ? 'open' : sliding ? 'sliding' : unit.doorType === 'flap_down' ? 'flap_down' : 'swing';
  const doorCount =
    unit.doorCount ??
    (typeof unit.doors === 'number' ? unit.doors : widthMm >= 900 ? 2 : unit.kind === 'lemari' || unit.kind === 'kitchen_tall' ? 2 : 1);
  const shelves = unit.shelves ?? (unit.kind === 'kitchen_base' || unit.kind === 'kitchen_tall' || unit.kind === 'lemari' ? 1 : 0);
  return [{ hMm: heightMm, door, doorCount: Math.min(doorCount, 6), shelves: Math.min(shelves, 8) }];
}

function mapItemTypeAndConfig(unit: FroyekFurnitureUnit): { type: ItemType; config: ItemConfig; name: string } {
  const widthMm = mm(unit.lengthM);
  const heightMm = mm(unit.heightM);
  const tiers = buildTiers(unit, heightMm, widthMm);
  const doorCount = Math.min(6, unit.doorCount ?? (typeof unit.doors === 'number' ? unit.doors : (tiers[0]?.doorCount ?? 2))) as 0 | 1 | 2;
  const drawerCount = unit.drawerCount ?? unit.drawers ?? 0;
  const glass = unit.glassStyle ?? ((unit.kind === 'kitchen_wall' || unit.kind === 'kitchen_tall') && unit.glassStyle ? unit.glassStyle : undefined);

  const baseConfig: ItemConfig = {
    doorCount: Math.min(2, doorCount) as 0 | 1 | 2,
    drawerCount,
    drawerRatios: unit.drawerRatios,
    bays: unit.bays,
    boardMm: unit.boardM ? mm(unit.boardM) : 18,
    plinthMm: unit.plinthM !== undefined ? mm(unit.plinthM) : undefined,
    crownMolding: unit.crownMolding,
    handleless: unit.handleless ?? (unit.handleType === 'push' || unit.kind === 'lemari' ? true : undefined),
    grainDirection: unit.grainDirection,
    interiorColor: unit.interiorColor,
    shelfSupport: unit.shelfSupport,
    cabinetTiers: tiers,
    faceStyle: unit.faceStyle,
    glassStyle: glass,
    frameColor: unit.frameColor,
    glassDoor: Boolean(glass) || undefined,
    doorType: unit.doorType,
    slidingDoors: tiers.some((t) => t.door === 'sliding') || undefined,
    doorsStyle: tiers[0]?.door,
    accentBand: unit.accentBand
      ? {
          enabled: unit.accentBand.enabled ?? true,
          color: unit.accentBand.color ?? '#C7CCD1',
          heightMm: unit.accentBand.heightM ? mm(unit.accentBand.heightM) : 65,
          yBottomMm: unit.accentBand.yBottomM !== undefined ? mm(unit.accentBand.yBottomM) : unit.accentBand.yM !== undefined ? mm(unit.accentBand.yM) : undefined,
          wrapSides: unit.accentBand.wrapSides ?? true,
        }
      : undefined,
    customElevation: hasExplicitElevation(unit) || undefined,
    note: unit.label,
  };

  switch (unit.kind) {
    case 'kitchen_base': {
      const isSink = Boolean(unit.sink) || unit.sinkFinish;
      const isCooktop = Boolean(unit.cooktop || unit.stove || unit.cooktopType);
      const type: ItemType = isSink ? 'sink_base' : isCooktop ? 'cooktop_base' : drawerCount > 0 && doorCount === 0 ? 'drawer_base' : 'base';
      return {
        type,
        name: unit.label ?? (isSink ? 'Base Sink' : isCooktop ? 'Base Kompor' : 'Base Cabinet'),
        config: {
          ...baseConfig,
          sinkFinish: unit.sinkFinish ?? unit.sink?.finish,
          doorType: unit.doorType ?? (tiers[0]?.door === 'flap_down' ? 'flap_down' : undefined),
          baseSupport: unit.baseSupport,
          waterfall: unit.waterfall,
          endShape: unit.endShape,
          kneeSpace: unit.kneeSpace,
          applianceGap: unit.applianceGap,
          kindLabel: unit.kind,
        },
      };
    }
    case 'kitchen_wall':
    case 'kitchen_corner_wall': {
      return {
        type: unit.kind === 'kitchen_corner_wall' ? 'corner_wall' : 'wall',
        name: unit.label ?? (unit.kind === 'kitchen_corner_wall' ? 'Corner Wall' : 'Wall Cabinet'),
        config: {
          ...baseConfig,
          cornerDoorStyle: unit.kind === 'kitchen_corner_wall' ? (unit.cornerDoorStyle ?? 'diagonal') : undefined,
          underModule: unit.underModule,
          underModuleHeight: unit.underModuleHeight ? mm(unit.underModuleHeight) : undefined,
          floatingShelf: unit.floatingShelf,
          endShape: unit.endShape,
          kindLabel: unit.kind,
        },
      };
    }
    case 'kitchen_tall': {
      const isElectronic = Boolean(unit.slot1Style || unit.slot1BottomY !== undefined || unit.slot1PocketW !== undefined);
      return {
        type: isElectronic ? 'electronic' : 'tall',
        name: unit.label ?? (isElectronic ? 'Menara Elektronik' : 'Tall Cabinet'),
        config: {
          ...baseConfig,
          slot1Style: unit.slot1Style,
          slot1BottomY: unit.slot1BottomY !== undefined ? mm(unit.slot1BottomY) : 340,
          slot1PocketW: unit.slot1PocketW !== undefined ? mm(unit.slot1PocketW) : 440,
          slot1: isElectronic ? 'dispenser' : undefined,
          slot2: isElectronic ? 'microwave' : undefined,
          applianceGap: unit.applianceGap,
          baseSupport: unit.baseSupport,
          waterfall: unit.waterfall,
          kindLabel: unit.kind,
        },
      };
    }
    case 'kitchen_corner_base': {
      return {
        type: 'corner_base',
        name: unit.label ?? 'Corner Base',
        config: {
          ...baseConfig,
          cornerDoorStyle: unit.cornerDoorStyle ?? 'diagonal',
          cornerOrientation: 'auto',
          baseSupport: unit.baseSupport,
          waterfall: unit.waterfall,
          kindLabel: unit.kind,
        },
      };
    }
    case 'kitchen_island':
    case 'kitchen_peninsula': {
      return {
        type: 'island',
        name: unit.label ?? (unit.kind === 'kitchen_peninsula' ? 'Kitchen Peninsula' : 'Kitchen Island'),
        config: {
          ...baseConfig,
          islandDoorsPerSide: Math.max(1, Math.min(4, doorCount || 2)),
          overheadCanopy: unit.overheadCanopy,
          waterfall: unit.waterfall,
          baseSupport: unit.baseSupport,
          endShape: unit.endShape,
          kindLabel: unit.kind,
        },
      };
    }
    case 'floating_shelf':
      return {
        type: 'wall',
        name: unit.label ?? 'Ambalan Melayang',
        config: {
          ...baseConfig,
          doorCount: 0,
          floatingShelf: true,
          openShelf: true,
          plankThickness: unit.plankThickness ? mm(unit.plankThickness) : heightMm,
          underModule: 'none',
          shelfSupport: unit.shelfSupport ?? 'standard',
          kindLabel: unit.kind,
        },
      };
    case 'ceiling_canopy':
      return {
        type: 'wall',
        name: unit.label ?? 'Kanopi Plafon',
        config: {
          ...baseConfig,
          doorCount: 0,
          openShelf: true,
          overheadCanopy: unit.overheadCanopy ?? 'wood_slat_pergola',
          kindLabel: unit.kind,
        },
      };
    case 'hanging_rack':
      return {
        type: 'wall',
        name: unit.label ?? 'Rak Gantung',
        config: {
          ...baseConfig,
          doorCount: 0,
          openShelf: true,
          hangingRack: true,
          overheadCanopy: unit.overheadCanopy ?? 'hanging_iron_rack',
          kindLabel: unit.kind,
        },
      };
    case 'appliance_freestanding':
      return {
        type: 'custom',
        name: unit.label ?? 'Alat Freestanding',
        config: { ...baseConfig, doorCount: 0, drawerCount: 0, applianceGap: true, openShelf: true, kindLabel: unit.kind },
      };
    case 'lemari':
      return {
        type: 'tall',
        name: unit.label ?? 'Lemari Pakaian',
        config: {
          ...baseConfig,
          handleless: unit.handleless ?? true,
          slidingDoors: true,
          crownMolding: unit.crownMolding,
          kindLabel: unit.kind,
        },
      };
    case 'kabinet_rendah':
      return {
        type: 'base',
        name: unit.label ?? 'Kabinet Rendah',
        config: {
          ...baseConfig,
          baseSupport: unit.baseSupport ?? 'plinth',
          waterfall: unit.waterfall,
          endShape: unit.endShape,
          kindLabel: unit.kind,
        },
      };
    case 'tv_backdrop':
      return {
        type: 'wall',
        name: unit.label ?? 'Backdrop TV',
        config: {
          ...baseConfig,
          tvBackdrop: true,
          faceStyle: unit.faceStyle ?? 'wood_slat',
          backdropStyle: unit.backdropStyle ?? 'wood_slat',
          baseSupport: unit.baseSupport,
          kindLabel: unit.kind,
        },
      };
    case 'study_desk':
      return {
        type: 'base',
        name: unit.label ?? 'Meja Belajar',
        config: {
          ...baseConfig,
          kneeSpace: unit.kneeSpace ?? true,
          bays: unit.bays ?? 2,
          baseSupport: unit.baseSupport ?? 'plinth',
          kindLabel: unit.kind,
        },
      };
    case 'shoe_bench':
      return {
        type: 'base',
        name: unit.label ?? 'Shoe Bench',
        config: {
          ...baseConfig,
          benchSeat: unit.benchSeat ?? true,
          baseSupport: unit.baseSupport ?? 'plinth',
          kindLabel: unit.kind,
        },
      };
    case 'vanity':
      return {
        type: 'wall',
        name: unit.label ?? 'Vanity Kamar Mandi',
        config: {
          ...baseConfig,
          mirrorLed: unit.mirrorLed ?? true,
          baseSupport: unit.baseSupport ?? 'wall_hung',
          drawerCount: unit.drawerCount ?? unit.drawers ?? 2,
          doorCount: unit.doorCount !== undefined ? (Math.min(2, unit.doorCount) as 0 | 1 | 2) : 0,
          kindLabel: unit.kind,
        },
      };
    default:
      return { type: 'base', name: unit.label ?? unit.id, config: { ...baseConfig, kindLabel: unit.kind } };
  }
}

function buildMaterials(unit: FroyekFurnitureUnit, materialOverride?: string): Materials {
  const doorColor = unit.doorColor ?? unit.color ?? DEFAULT_MATERIALS.doorColor;
  const bodyColor = unit.bodyColor ?? unit.color ?? doorColor;
  const doorMaterial = (unit.doorMaterial ?? (materialOverride as DoorMaterial | undefined) ?? DEFAULT_MATERIALS.doorMaterial) as DoorMaterial;
  const handleless = unit.handleless ?? (unit.handleType === 'push' || unit.kind === 'lemari' || unit.kind === 'floating_shelf');
  const handleType = handleless ? 'push' : (unit.handleType ?? DEFAULT_MATERIALS.handleType);
  return {
    ...DEFAULT_MATERIALS,
    doorMaterial,
    doorColor,
    bodyFollowsDoor: !unit.bodyColor,
    bodyColor,
    sidesFollowDoor: true,
    handleType,
    handleColor: unit.color === '#1A1B1E' ? '#C7CCD1' : DEFAULT_MATERIALS.handleColor,
  };
}

function buildLed(unit: FroyekFurnitureUnit): LedConfig {
  if (!unit.led) return { ...DEFAULT_LED };
  const temp = unit.led.temperature;
  const temperature: LedConfig['temperature'] = temp === 3000 || temp === 2700 || temp === 4000 || temp === 6500 ? (temp as LedConfig['temperature']) : 3000;
  return {
    ...DEFAULT_LED,
    underCabinet: unit.led.underCabinet ?? false,
    insideUpper: unit.led.insideUpper ?? false,
    insideBase: unit.led.insideBase ?? false,
    plinth: unit.led.plinth ?? false,
    temperature,
    trigger: unit.led.trigger ?? 'always',
    intensity: unit.led.intensity ?? 75,
  };
}

function buildWalls(prep: PreparedInput, items: Item[]): Wall[] {
  if (prep.room) {
    const { widthMm: w, walls } = prep.room;
    const d = prep.room.depthMm;
    const list: Wall[] = [{ id: 'w-back', name: 'Dinding Belakang', start: { x: 0, z: d }, end: { x: w, z: d } }];
    if (walls === 'L' || walls === 'U') list.push({ id: 'w-left', name: 'Dinding Kiri', start: { x: 0, z: 0 }, end: { x: 0, z: d } });
    if (walls === 'U') list.push({ id: 'w-right', name: 'Dinding Kanan', start: { x: w, z: 0 }, end: { x: w, z: d } });
    return list;
  }
  if (items.length === 0) return [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const it of items) {
    minX = Math.min(minX, it.position.x - it.dims.w / 2);
    maxX = Math.max(maxX, it.position.x + it.dims.w / 2);
    minZ = Math.min(minZ, it.position.z - it.dims.d / 2);
    maxZ = Math.max(maxZ, it.position.z + it.dims.d / 2);
  }
  if (!Number.isFinite(minX) || maxZ === -Infinity) return [];
  const pad = 100;
  // Kabinet menghadap +Z (kamera di +Z): dinding belakang WAJIB di belakang punggung kabinet (-Z),
  // bukan di maxZ yang menutupi muka kabinet.
  void maxZ;
  return [{ id: 'w-back', name: 'Dinding Belakang', start: { x: minX - pad, z: minZ - 10 }, end: { x: maxX + pad, z: minZ - 10 } }];
}

export function compileFroyekFurnitureToProjectData(raw: unknown): ProjectData {
  if (isRecord(raw) && raw.schemaVersion === 'FroyekDesignV3') {
    const parsed = parseFroyekDesignV3(raw);
    if (!parsed.success) throw new FroyekFurnitureCompileError(parsed.errors);
    return compileFroyekDesignV3(parsed.design);
  }
  const prep = prepareInput(raw);
  const countertopOverride = prep.units.find((u) => typeof u.countertop === 'string')?.countertop;
  const countertopType = (() => {
    switch (countertopOverride) {
      case 'marble_grey':
      case 'marble_putih':
      case 'marble_hitam':
      case 'carrara':
      case 'calacatta':
      case 'granit_hitam':
      case 'granit_putih':
      case 'granit_grey':
      case 'quartz_white':
      case 'quartz_grey':
      case 'quartz_black':
      case 'solid_surface':
      case 'butcher_block':
      case 'hpl':
        return countertopOverride;
      default:
        return undefined;
    }
  })();

  const now = new Date().toISOString();
  const items: Item[] = prep.units.map((unit, index) => {
    const { type, config, name } = mapItemTypeAndConfig(unit);
    const x = mm(unit.xM ?? unit.x ?? 0);
    const z = mm(unit.zM ?? unit.z ?? 0);
    const y = defaultElevationMm(unit);
    const w = mm(unit.lengthM);
    const h = mm(unit.heightM);
    const d = mm(unit.depthM);
    const materials = buildMaterials(unit, unit.kind === 'tv_backdrop' ? (unit.doorMaterial ?? 'HPL') : undefined);
    const led = buildLed(unit);
    return {
      id: `ff-${unit.id}`,
      name,
      type,
      wallId: null,
      orderIndex: index,
      position: { x, y, z },
      rotationY: rotationOf(unit),
      dims: { w, h, d },
      materials,
      config,
      led,
      visible: true,
      locked: false,
      colorLabel: unit.color ?? null,
      createdAt: now,
    };
  });

  const walls = buildWalls(prep, items);
  const project: ProjectData = {
    formatVersion: '1.0',
    appVersion: '3d-studio-3.3',
    projectName: prep.raw.projectName ?? 'Froyek Furniture',
    createdAt: now,
    modifiedAt: now,
    settings: {
      ...DEFAULT_SETTINGS,
      wallGap: prep.backsplash.heightMm === null ? DEFAULT_SETTINGS.wallGap : DEFAULT_SETTINGS.countertop.thickness + prep.backsplash.heightMm,
      countertop: {
        ...DEFAULT_SETTINGS.countertop,
        type: countertopType ?? DEFAULT_SETTINGS.countertop.type,
        backsplashHeight: prep.backsplash.heightMm ?? DEFAULT_SETTINGS.countertop.backsplashHeight,
        backsplashAuto: prep.backsplash.heightMm === null ? DEFAULT_SETTINGS.countertop.backsplashAuto : false,
        backsplashColor: prep.backsplash.color ?? DEFAULT_SETTINGS.countertop.backsplashColor,
      },
    },
    walls,
    cabinets: items,
    dimensions: [],
    customComponents: [],
    notices: prep.notices,
    windowZones: prep.windowZones.length > 0 ? prep.windowZones : undefined,
  };
  return project;
}

function archKindFor(unit: FroyekFurnitureUnit): ArchFurnitureKind {
  switch (unit.kind) {
    case 'kitchen_corner_base':
    case 'kitchen_corner_wall':
      return 'kitchen_set_l';
    case 'kitchen_base':
    case 'kitchen_wall':
    case 'kitchen_tall':
    case 'kitchen_island':
    case 'kitchen_peninsula':
    case 'floating_shelf':
    case 'ceiling_canopy':
    case 'hanging_rack':
    case 'appliance_freestanding':
      return 'kitchen_set_i';
    case 'lemari':
    case 'kabinet_rendah':
    case 'tv_backdrop':
    case 'shoe_bench':
      return 'lemari_pakaian';
    case 'study_desk':
      return 'meja_kerja';
    case 'vanity':
      return 'wastafel_km';
    default:
      return 'lemari_pakaian';
  }
}

export function compileFroyekFurnitureToArchFurniture(raw: unknown): ArchFurniture[] {
  const prep = prepareInput(raw);
  return prep.units.map((unit) => {
    const { type, config } = mapItemTypeAndConfig(unit);
    const heightMm = mm(unit.heightM);
    const widthMm = mm(unit.lengthM);
    const tiers = config.cabinetTiers ?? buildTiers(unit, heightMm, widthMm);
    const bodyColor = unit.bodyColor ?? unit.color ?? '#C9A97A';
    const band = unit.accentBand;
    const specInput = {
      tiers: tiers.map((t) => ({
        hM: t.hMm / 1000,
        door: t.door,
        doorCount: t.doorCount,
        shelves: t.shelves,
        label: t.label,
      })),
      bays: unit.bays ?? 1,
      boardM: unit.boardM ?? 0.018,
      plinthM: unit.plinthM ?? (type === 'base' || type === 'sink_base' || type === 'cooktop_base' || type === 'drawer_base' || type === 'tall' || type === 'electronic' || type === 'corner_base' || type === 'island' ? 0.08 : 0),
      crownMolding: Boolean(unit.crownMolding),
      handleless: unit.handleless ?? config.handleless ?? true,
      handleType: unit.handleType,
      doorColor: unit.doorColor ?? unit.color,
      bodyColor,
      grainDirection: unit.grainDirection ?? 'vertical',
      interiorColor: unit.interiorColor ?? '#F5F5F3',
      accentBand: band
        ? {
            enabled: band.enabled ?? true,
            color: band.color ?? '#C7CCD1',
            yBottomM: band.yBottomM ?? band.yM,
            heightM: band.heightM ?? 0.065,
            wrapSides: band.wrapSides ?? true,
            metalness: band.metalness ?? 0.96,
            roughness: band.roughness ?? 0.06,
          }
        : { enabled: false, color: '#C7CCD1', heightM: 0.065, wrapSides: true, metalness: 0.96, roughness: 0.06 },
      shelfSupport: unit.shelfSupport ?? config.shelfSupport ?? 'l_bracket_white',
    };
    const cabinetSpec: ArchCabinetSpec = cabinetDetailSpecSchema.parse(specInput);
    return {
      id: `ff-${unit.id}`,
      level: unit.level ?? 0,
      roomId: unit.roomId ?? null,
      kind: archKindFor(unit),
      label: unit.label ?? unit.id,
      xM: unit.xM ?? unit.x ?? 0,
      yM: defaultElevationMm(unit) / 1000,
      zM: unit.zM ?? unit.z ?? 0,
      wM: unit.lengthM,
      hM: unit.heightM,
      dM: unit.depthM,
      rotationDeg: rotationOf(unit),
      color: bodyColor,
      cabinetSpec,
    };
  });
}

export function isFroyekFurnitureCandidate(raw: unknown): boolean {
  if (!isRecord(raw)) return false;
  const v = raw.schemaVersion;
  return typeof v === 'string' && (FROYEK_FURNITURE_SCHEMA_VERSIONS as readonly string[]).includes(v);
}
