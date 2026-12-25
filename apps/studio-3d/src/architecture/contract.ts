import { z } from 'zod';

export const HOUSE_SCENE_VERSION = 1 as const;
export const HOUSE_SCENE_SCHEMA_VERSION = 'HouseSceneV1' as const;
export const GEOMETRY_HASH_REGEX = /^[0-9a-f]{16}$/;
export const MAX_ENGINEERING_GRAPH_ELEMENTS = 4096;
const finite = z.number().finite();
/**
 * Engineering graph coordinates keep the RAB planner's `y` as the second
 * plan axis for round-trip compatibility and add canonical Studio `z`.
 * `y` is never world elevation; elevation belongs to `level` plus the scene's
 * `levels[].elevationM` (and element-specific mounting height).
 */
const engineeringPointSchema = z.object({ x: finite, z: finite }).passthrough();
const engineeringElementSchema = z.object({ id: z.string().min(1) }).passthrough();
const structuralFoundationSchema = engineeringElementSchema.extend({ level: z.number().int().min(0).max(5), start: engineeringPointSchema, end: engineeringPointSchema, topWidth: finite, bottomWidth: finite, height: finite, aanstamping: finite, sand: finite, depth: finite, elevationZ: finite.optional() });
const structuralBeamSchema = engineeringElementSchema.extend({ level: z.number().int().min(0).max(5), start: engineeringPointSchema, end: engineeringPointSchema, width: finite, depth: finite, elevationZ: finite });
const structuralSlabSchema = engineeringElementSchema.extend({ level: z.number().int().min(0).max(5), thickness: finite, drop: finite, polygon: z.array(engineeringPointSchema).min(3).max(32), area: finite, elevationZ: finite });
const structuralRoofTrussSchema = engineeringElementSchema.extend({ level: z.number().int().min(0).max(5), start: engineeringPointSchema, end: engineeringPointSchema, spacing: finite, elevationZ: finite });
const structuralRebarSchema = engineeringElementSchema.extend({ elementIds: z.array(z.string().min(1)).max(MAX_ENGINEERING_GRAPH_ELEMENTS), coverMm: finite, totalWeightKg: finite, twelveMeterBars: finite, notation: z.string() });
const engineeringArray = <T extends z.ZodTypeAny>(schema: T) => z.array(schema).max(MAX_ENGINEERING_GRAPH_ELEMENTS);

export const structuralGraphV1Schema = z.object({
  version: z.literal('StructuralGraphV1'), modelId: z.string().min(1), disclaimer: z.string().min(1),
  axesX: engineeringArray(z.object({ id: z.string().min(1), coordinate: finite, spans: z.array(finite).max(128), total: finite }).passthrough()).max(128),
  axesZ: engineeringArray(z.object({ id: z.string().min(1), coordinate: finite, spans: z.array(finite).max(128), total: finite }).passthrough()).max(128),
  columns: engineeringArray(engineeringElementSchema.extend({ level: z.number().int().min(0).max(5), position: engineeringPointSchema, width: finite, depth: finite, height: finite, elevationZ: finite })),
  foundations: engineeringArray(structuralFoundationSchema), beams: engineeringArray(structuralBeamSchema), slabs: engineeringArray(structuralSlabSchema),
  roofTrusses: engineeringArray(structuralRoofTrussSchema), rebarSchedules: engineeringArray(structuralRebarSchema),
  reconciliation: z.object({
    columns: z.object({}).passthrough(), kolomPraktis: z.object({}).passthrough(), sloof: z.object({}).passthrough(), stripBatuKali: z.object({}).passthrough(), footplat: z.object({}).passthrough(), foundations: z.object({}).passthrough(), beams: z.object({}).passthrough(), ringBalok: z.object({}).passthrough(), slabs: z.object({}).passthrough(), total: z.object({}).passthrough(),
  }).passthrough(),
}).passthrough();

export const mepSystemGraphV1Schema = z.object({
  version: z.literal('MepSystemGraphV1'), seed: finite,
  electrical: z.object({
    lighting: engineeringArray(engineeringElementSchema.extend({ level: z.number().int().min(0).max(5), x: finite, z: finite, lumen: finite, watt: finite })),
    switches: engineeringArray(engineeringElementSchema.extend({ level: z.number().int().min(0).max(5), x: finite, z: finite })),
    outlets: engineeringArray(engineeringElementSchema.extend({ level: z.number().int().min(0).max(5), x: finite, z: finite, watt: finite })),
    panels: z.array(engineeringElementSchema.extend({ level: z.number().int().min(0).max(5), x: finite, z: finite })).max(128), circuits: z.array(engineeringElementSchema).max(512), luxSummary: z.array(z.object({ roomId: z.string().min(1), roomName: z.string().min(1), level: z.number().int().min(0).max(5), areaM2: finite, targetLux: finite, achievedLux: finite, requiredLumens: finite, installedLumens: finite, ok: z.boolean() }).passthrough()).max(512),
    totalVa: finite, recommendedVa: finite, cableBranchM: finite, feederM: finite, conduitM: finite, pointCount: finite,
  }).passthrough(),
  plumbing: z.object({ fixtures: engineeringArray(engineeringElementSchema.extend({ level: z.number().int().min(0).max(5), x: finite, z: finite })), pipes: engineeringArray(engineeringElementSchema.extend({ level: z.number().int().min(0).max(5), lengthM: finite, points: z.array(engineeringPointSchema).max(256) })) }).passthrough(),
  hvac: z.object({ acUnits: z.array(engineeringElementSchema).max(512), exhaustFans: z.array(engineeringElementSchema).max(512) }).passthrough(),
  lighting: engineeringArray(engineeringElementSchema), switches: engineeringArray(engineeringElementSchema), outlets: engineeringArray(engineeringElementSchema), panels: z.array(engineeringElementSchema).max(128), circuits: z.array(engineeringElementSchema).max(512),
  takeoff: z.object({ lines: z.array(z.object({ code: z.string().min(1), name: z.string().min(1), unit: z.string().min(1), qty: finite, category: z.string().min(1), boqWorkItemId: z.string().min(1), includedInExistingItem: z.boolean(), formula: z.string().min(1) }).passthrough()).max(2048), electricalPointCount: finite, waterPointCount: finite, totalNewItems: finite, variables: z.record(z.string(), finite) }).passthrough(),
}).passthrough();

export const ROOM_FUNCTIONS = [
  'kamar_utama',
  'kamar_tidur',
  'kamar_mandi',
  'dapur',
  'ruang_tamu',
  'ruang_makan',
  'ruang_keluarga',
  'teras',
  'carport',
  'cuci',
  'gudang',
  'tangga',
  'koridor',
  'kerja',
] as const;

export type RoomFunction = (typeof ROOM_FUNCTIONS)[number];
export const WALL_ENCLOSURES = ['closed', 'half', 'open'] as const;
export type WallEnclosure = (typeof WALL_ENCLOSURES)[number];

export const pt2dSchema = z.object({
  x: z.number().finite(),
  z: z.number().finite(),
});
export type Pt2D = z.infer<typeof pt2dSchema>;

export const FLOOR_MATERIALS = [
  'keramik',
  'granit',
  'parket_kayu',
  'beton_ekspos',
  'batu_alam',
] as const;
export type ArchFloorMaterial = (typeof FLOOR_MATERIALS)[number];

export const WALL_MATERIALS = [
  'plester_cat',
  'bata_ekspos',
  'batu_alam',
  'beton_ekspos',
  'kayu_wpc',
] as const;
export type ArchWallMaterial = (typeof WALL_MATERIALS)[number];

export const ROOF_MATERIALS = [
  'genteng_beton',
  'genteng_keramik',
  'metal_pasir',
  'dak_beton',
] as const;
export type ArchRoofMaterial = (typeof ROOF_MATERIALS)[number];

export const OPENING_KINDS = [
  'pintu',
  'pintu_ganda',
  'pintu_geser',
  'jendela',
  'jendela_panjang',
  'kaca_mati',
  'bouvenlight',
] as const;
export type ArchOpeningKind = (typeof OPENING_KINDS)[number];

export const ARCH_FURNITURE_KINDS = [
  'sofa_3',
  'meja_tamu',
  'meja_makan_4',
  'meja_makan_6',
  'kasur_queen',
  'kasur_single',
  'lemari_pakaian',
  'meja_kerja',
  'kloset',
  'wastafel_km',
  'shower_screen',
  'kitchen_set_i',
  'kitchen_set_l',
  'kulkas_2p',
  'mobil_mpv',
  'pohon_tropis',
  'tanaman_pot',
] as const;
export type ArchFurnitureKind = (typeof ARCH_FURNITURE_KINDS)[number];

const FACADE_PALETTES_BY_ID: Record<
  string,
  { id: string; wall: string; accent: string; roof: string; trim: string }
> = {
  'putih-kayu': { id: 'putih-kayu', wall: '#F5F1E8', accent: '#A9754F', roof: '#4A4E4B', trim: '#2F3733' },
  'abu-beton': { id: 'abu-beton', wall: '#DDD9D2', accent: '#5B6360', roof: '#33383A', trim: '#22262A' },
  'krem-terakota': { id: 'krem-terakota', wall: '#F1E4CE', accent: '#B4533C', roof: '#8C4A34', trim: '#5A382C' },
  'hijau-tropis': { id: 'hijau-tropis', wall: '#E9EDE4', accent: '#3F6B52', roof: '#38493F', trim: '#25332B' },
  'putih-klasik': { id: 'putih-klasik', wall: '#FBF7EF', accent: '#C9A227', roof: '#5A4632', trim: '#3B3126' },
  'gelap-modern': { id: 'gelap-modern', wall: '#3B4145', accent: '#C1794A', roof: '#23282B', trim: '#14181A' },
};

export function resolveFacadePalette(paletteId?: string | null) {
  if (paletteId && FACADE_PALETTES_BY_ID[paletteId]) {
    return FACADE_PALETTES_BY_ID[paletteId];
  }
  const cleanId = paletteId?.trim() || 'putih-kayu';
  return { ...FACADE_PALETTES_BY_ID['putih-kayu'], id: cleanId };
}

export const archLevelSchema = z.object({
  index: z.number().int().min(0).max(5),
  name: z.string().min(1),
  elevationM: z.number().min(0),
  heightM: z.number().min(2.2).max(6),
  slabThicknessM: z.number().min(0.08).max(0.4).default(0.14),
  footprint: z.array(pt2dSchema).min(3),
});
export type ArchLevel = z.infer<typeof archLevelSchema>;

export const archRoomSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  fungsi: z.enum(ROOM_FUNCTIONS),
  level: z.number().int().min(0).max(5),
  polygon: z.array(pt2dSchema).min(3),
  wet: z.boolean(),
  zone: z.enum(['depan', 'tengah', 'belakang']).optional(),
  floorMaterial: z.enum(FLOOR_MATERIALS).default('keramik'),
  /** Warna dinding per ruang; metadata material ini sengaja tidak masuk geometryHash. */
  wallColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#F5F2EB'),
  wallEnclosure: z.enum(WALL_ENCLOSURES).optional(),
  locked: z.boolean().optional(),
});
export type ArchRoom = z.infer<typeof archRoomSchema>;

export const archWallSchema = z.object({
  id: z.string().min(1),
  level: z.number().int().min(0).max(5),
  start: pt2dSchema,
  end: pt2dSchema,
  thicknessM: z.number().min(0.06).max(0.5).default(0.15),
  heightM: z.number().min(0.8).max(6),
  interior: z.boolean(),
  color: z.string().default('#F4F1EA'),
  material: z.enum(WALL_MATERIALS).default('plester_cat'),
  wallEnclosure: z.enum(WALL_ENCLOSURES).optional(),
  custom: z.boolean().optional(),
});
export type ArchWall = z.infer<typeof archWallSchema>;

export const archOpeningSchema = z.object({
  id: z.string().min(1),
  level: z.number().int().min(0).max(5),
  wallId: z.string().min(1),
  kind: z.enum(OPENING_KINDS),
  t: z.number().min(0.02).max(0.98),
  widthM: z.number().min(0.35).max(4.5),
  heightM: z.number().min(0.35).max(3.5),
  sillM: z.number().min(0).max(2.6),
  swing: z.enum(['left', 'right', 'sliding', 'fixed']).default('left'),
  frameColor: z.string().default('#3A2E26'),
  roomIds: z.array(z.string()).optional(),
  toExterior: z.boolean().optional(),
  isEntry: z.boolean().optional(),
});
export type ArchOpening = z.infer<typeof archOpeningSchema>;

export const archStairSchema = z.object({
  id: z.string().min(1),
  fromLevel: z.number().int().min(0).max(4),
  toLevel: z.number().int().min(1).max(5),
  shape: z.enum(['lurus', 'L', 'U']).default('lurus'),
  xM: z.number().finite(),
  zM: z.number().finite(),
  widthM: z.number().min(0.8).max(2.2).default(1.0),
  lengthM: z.number().min(2.0).max(6.0).default(3.2),
  rotationDeg: z.number().finite().default(0),
});
export type ArchStair = z.infer<typeof archStairSchema>;

export const archColumnSchema = z.object({
  id: z.string().min(1),
  level: z.number().int().min(0).max(5),
  xM: z.number().finite(),
  zM: z.number().finite(),
  widthM: z.number().min(0.12).max(0.8).default(0.25),
  depthM: z.number().min(0.12).max(0.8).default(0.25),
  heightM: z.number().min(1.5).max(6).default(3.2),
  style: z.enum(['struktural', 'dekoratif']).default('struktural'),
});
export type ArchColumn = z.infer<typeof archColumnSchema>;

export const ROOF_TYPES = ['pelana', 'perisai', 'limasan', 'datar', 'sandar'] as const;
export type ArchRoofType = (typeof ROOF_TYPES)[number];

export const archRoofSchema = z.object({
  type: z.enum(ROOF_TYPES).default('pelana'),
  pitchDeg: z.number().min(0).max(55).default(28),
  overhangM: z.number().min(0).max(2).default(0.6),
  material: z.enum(ROOF_MATERIALS).default('genteng_beton'),
  color: z.string().default('#5A463C'),
});
export type ArchRoof = z.infer<typeof archRoofSchema>;

export const archFacadeSchema = z.object({
  style: z.enum(['minimalis', 'tropis', 'skandinavia', 'klasik_modern', 'industrial']).default('minimalis'),
  cantilever: z.number().min(0).max(2).default(0),
  splitLevel: z.boolean().default(false),
  roofType: z.enum(ROOF_TYPES).default('pelana'),
  roofPitch: z.number().min(0).max(55).default(28),
  overhang: z.number().min(0).max(2).default(0.6),
  canopy: z.boolean().default(true),
  windows: z.enum(['standar', 'panjang', 'kaca_mati']).default('standar'),
  louvre: z.boolean().default(false),
  columns: z.number().int().min(0).max(8).default(2),
  secondarySkin: z.boolean().default(false),
  balcony: z.boolean().default(false),
  carport: z.enum(['tidak', 'terbuka', 'tertutup']).default('terbuka'),
  fence: z.boolean().default(false),
  accentWall: z.boolean().default(true),
  planter: z.boolean().default(true),
  frontStairs: z.boolean().default(true),
  palette: z.string().default('putih-kayu'),
});
export type ArchFacade = z.infer<typeof archFacadeSchema>;

/**
 * Skema kanonik `materials` yang 100% kompatibel dengan `modul-rab-arena` (`archMaterialsSchema`)
 * sekaligus mempertahankan properti tambahan / `overrides`.
 */
export const archMaterialsSchema = z
  .object({
    paletteId: z.string().min(1),
    exteriorWall: z.enum(WALL_MATERIALS).default('plester_cat'),
    exteriorWallColor: z.string().min(1),
    interiorWallColor: z.string().min(1),
    defaultFloor: z.enum(FLOOR_MATERIALS).default('keramik'),
    wetFloor: z.enum(FLOOR_MATERIALS).default('keramik'),
    roofMaterial: z.enum(ROOF_MATERIALS).default('genteng_beton'),
    roofColor: z.string().min(1),
    frameColor: z.string().min(1),
    accentColor: z.string().min(1),
    overrides: z.record(z.string(), z.unknown()).optional(),
  })
  .catchall(z.unknown());
export type ArchMaterials = z.infer<typeof archMaterialsSchema>;

const archMaterialsInputSchema = z
  .object({
    paletteId: z.string().min(1).optional(),
    exteriorWall: z.enum(WALL_MATERIALS).optional(),
    exteriorWallColor: z.string().min(1).optional(),
    interiorWallColor: z.string().min(1).optional(),
    defaultFloor: z.enum(FLOOR_MATERIALS).optional(),
    wetFloor: z.enum(FLOOR_MATERIALS).optional(),
    roofMaterial: z.enum(ROOF_MATERIALS).optional(),
    roofColor: z.string().min(1).optional(),
    frameColor: z.string().min(1).optional(),
    accentColor: z.string().min(1).optional(),
    overrides: z.record(z.string(), z.unknown()).optional(),
  })
  .catchall(z.unknown());

export const CABINET_DOOR_TYPES = ['sliding', 'swing', 'open', 'flap_down'] as const;
export type CabinetDoorType = (typeof CABINET_DOOR_TYPES)[number];

export const archCabinetAccentBandSchema = z.object({
  enabled: z.boolean().default(true),
  color: z.string().default('#C7CCD1'),
  yBottomM: z.number().nonnegative().optional(),
  heightM: z.number().positive().max(0.5).default(0.065),
  wrapSides: z.boolean().default(true),
  metalness: z.number().min(0).max(1).default(0.96),
  roughness: z.number().min(0).max(1).default(0.06),
});
export type ArchCabinetAccentBand = z.infer<typeof archCabinetAccentBandSchema>;

// FroyekFurnitureV1/V2 — detail kabinet multitier: setiap tier punya tinggi, tipe daun pintu
// (geser handleless / ayun / terbuka / rebah), jumlah daun, dan jumlah ambalan interior putih.
export const archCabinetTierSchema = z.object({
  hM: z.number().positive(),
  door: z.enum(CABINET_DOOR_TYPES).default('sliding'),
  doorCount: z.number().int().min(0).max(6).default(2),
  shelves: z.number().int().min(0).max(8).default(1),
  label: z.string().max(60).optional(),
});
export type ArchCabinetTier = z.infer<typeof archCabinetTierSchema>;

export const cabinetDetailSpecSchema = z.object({
  tiers: z.array(archCabinetTierSchema).min(1).max(8),
  bays: z.number().int().min(1).max(6).default(1),
  boardM: z.number().positive().max(0.2).default(0.018),
  plinthM: z.number().nonnegative().max(0.5).default(0.08),
  crownMolding: z.boolean().default(false),
  handleless: z.boolean().default(true),
  handleType: z.enum(['push', 'bar', 'knob', 'j', 'gola']).optional(),
  doorColor: z.string().optional(),
  bodyColor: z.string().optional(),
  grainDirection: z.enum(['vertical', 'horizontal', 'none']).default('vertical'),
  interiorColor: z.string().default('#F5F5F3'),
  accentBand: archCabinetAccentBandSchema.default({ enabled: true, color: '#C7CCD1', heightM: 0.065, wrapSides: true, metalness: 0.96, roughness: 0.06 }),
  shelfSupport: z.enum(['standard', 'l_bracket_white']).default('l_bracket_white'),
});
export const archCabinetSpecSchema = cabinetDetailSpecSchema;
export type ArchCabinetSpec = z.infer<typeof archCabinetSpecSchema>;

export const archFurnitureSchema = z.object({
  id: z.string().min(1),
  level: z.number().int().min(0).max(5),
  roomId: z.string().nullable(),
  kind: z.enum(ARCH_FURNITURE_KINDS),
  label: z.string().min(1),
  xM: z.number().finite(),
  yM: z.number().finite().default(0),
  zM: z.number().finite(),
  wM: z.number().positive(),
  hM: z.number().positive(),
  dM: z.number().positive(),
  rotationDeg: z.number().finite().default(0),
  color: z.string().default('#C9A97A'),
  cabinetSpec: archCabinetSpecSchema.optional(),
});
export type ArchFurniture = z.infer<typeof archFurnitureSchema>;

export const rabSnapshotSchema = z.object({
  totalRp: z.number().nonnegative(),
  rapRp: z.number().nonnegative(),
  directRp: z.number().nonnegative(),
  perM2Rp: z.number().nonnegative(),
  marginRp: z.number(),
  baselineTotalRp: z.number().nonnegative().optional(),
  packages: z.record(z.string(), z.number()),
  keyVolumes: z.object({
    wallM2: z.number().nonnegative(),
    floorM2: z.number().nonnegative(),
    roofM2: z.number().nonnegative(),
    doors: z.number().int().nonnegative(),
    windows: z.number().int().nonnegative(),
  }),
  warnings: z.array(z.string()),
  computedAt: z.string(),
});
export type RabSnapshot = z.infer<typeof rabSnapshotSchema>;

const round4 = (v: number): number => Math.round(v * 10000) / 10000;

function canonicalSortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalSortValue);
  if (value !== null && typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const entry = (value as Record<string, unknown>)[key];
      if (entry !== undefined) sorted[key] = canonicalSortValue(entry);
    }
    return sorted;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return round4(value);
  return value;
}

function fnv1a32(str: string, seed: number): number {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Menghitung hash deterministik 16-hex lowercase (`/^[0-9a-f]{16}$/`) dari geometri struktural
 * (`levels`, `rooms`, `openings`), selaras 100% dengan `computeGeometryHash` di `modul-rab-arena`.
 */
export function computeGeometryHash(input: {
  levels: Pick<ArchLevel, 'index' | 'elevationM' | 'heightM' | 'slabThicknessM' | 'footprint'>[];
  rooms: Pick<ArchRoom, 'id' | 'fungsi' | 'level' | 'polygon' | 'wet'>[];
  openings: Pick<ArchOpening, 'id' | 'level' | 'wallId' | 'kind' | 't' | 'widthM' | 'heightM' | 'sillM'>[];
}): string {
  const payload = {
    levels: [...input.levels]
      .sort((a, b) => a.index - b.index)
      .map((l) => ({
        index: l.index,
        elevationM: l.elevationM,
        heightM: l.heightM,
        slabThicknessM: l.slabThicknessM,
        footprint: l.footprint.map((p) => ({ x: p.x, z: p.z })),
      })),
    rooms: [...input.rooms]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((r) => ({
        id: r.id,
        fungsi: r.fungsi,
        level: r.level,
        polygon: r.polygon.map((p) => ({ x: p.x, z: p.z })),
        wet: r.wet,
      })),
    openings: [...input.openings]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((o) => ({
        id: o.id,
        level: o.level,
        wallId: o.wallId,
        kind: o.kind,
        t: o.t,
        widthM: o.widthM,
        heightM: o.heightM,
        sillM: o.sillM,
      })),
  };

  const canonical = JSON.stringify(canonicalSortValue(payload));
  const hi = fnv1a32(canonical, 0x811c9dc5).toString(16).padStart(8, '0');
  const lo = fnv1a32(`${canonical.length}:${canonical}`, 0x9e3779b9).toString(16).padStart(8, '0');
  return `${hi}${lo}`;
}

export function resolveCanonicalMaterials(input: {
  materials?: Record<string, unknown> | null;
  facade: Pick<ArchFacade, 'palette'>;
  roof: Pick<ArchRoof, 'material' | 'color'>;
  spec?: { finishing?: 'standar' | 'menengah' | 'premium' };
  archWalls?: Pick<ArchWall, 'interior' | 'material' | 'color'>[];
  openings?: Pick<ArchOpening, 'frameColor'>[];
}): ArchMaterials {
  const raw = (input.materials && typeof input.materials === 'object' ? input.materials : {}) as Record<string, unknown>;
  const pal = resolveFacadePalette(
    typeof raw.paletteId === 'string' && raw.paletteId.trim() ? raw.paletteId.trim() : input.facade.palette,
  );
  const extWall = input.archWalls?.find((w) => !w.interior);
  const intWall = input.archWalls?.find((w) => w.interior);

  const isWallMat = (v: unknown): v is ArchWallMaterial =>
    typeof v === 'string' && (WALL_MATERIALS as readonly string[]).includes(v);
  const isFloorMat = (v: unknown): v is ArchFloorMaterial =>
    typeof v === 'string' && (FLOOR_MATERIALS as readonly string[]).includes(v);
  const isRoofMat = (v: unknown): v is ArchRoofMaterial =>
    typeof v === 'string' && (ROOF_MATERIALS as readonly string[]).includes(v);
  const nonEmptyStr = (v: unknown, fallback: string): string =>
    typeof v === 'string' && v.trim().length > 0 ? v.trim() : fallback;

  const fallbackFloor: ArchFloorMaterial = input.spec?.finishing === 'premium' ? 'granit' : 'keramik';

  return archMaterialsSchema.parse({
    ...raw,
    paletteId: nonEmptyStr(raw.paletteId, pal.id),
    exteriorWall: isWallMat(raw.exteriorWall) ? raw.exteriorWall : (extWall?.material ?? 'plester_cat'),
    exteriorWallColor: nonEmptyStr(raw.exteriorWallColor, extWall?.color || pal.wall),
    interiorWallColor: nonEmptyStr(raw.interiorWallColor, intWall?.color || '#FAF8F5'),
    defaultFloor: isFloorMat(raw.defaultFloor) ? raw.defaultFloor : fallbackFloor,
    wetFloor: isFloorMat(raw.wetFloor) ? raw.wetFloor : 'keramik',
    roofMaterial: isRoofMat(raw.roofMaterial) ? raw.roofMaterial : (input.roof.material ?? 'genteng_beton'),
    roofColor: nonEmptyStr(raw.roofColor, input.roof.color || pal.roof),
    frameColor: nonEmptyStr(raw.frameColor, input.openings?.[0]?.frameColor || pal.trim),
    accentColor: nonEmptyStr(raw.accentColor, pal.accent),
  });
}

const rawHouseSceneV1Schema = z.object({
  schemaVersion: z.literal(HOUSE_SCENE_SCHEMA_VERSION).default(HOUSE_SCENE_SCHEMA_VERSION),
  app: z.literal('froyek-3d').default('froyek-3d'),
  kind: z.literal('house_scene').default('house_scene'),
  version: z.literal(HOUSE_SCENE_VERSION).default(HOUSE_SCENE_VERSION),
  meta: z.object({
    projectId: z.string().min(1),
    rabProjectId: z.string().optional(),
    plannerProjectId: z.string().optional(),
    estimationId: z.string().optional(),
    projectName: z.string().min(1),
    clientName: z.string().optional(),
    location: z.string().default('Yogyakarta'),
    createdAt: z.string(),
    updatedAt: z.string(),
    revision: z.number().int().min(1).default(1),
    modelVersion: z.number().int().min(1).default(1),
    geometryHash: z.string().regex(GEOMETRY_HASH_REGEX).optional(),
    budgetTargetRp: z.number().nonnegative().optional(),
  }),
  site: z.object({
    landWidthM: z.number().min(3).max(80).default(8),
    landDepthM: z.number().min(4).max(100).default(15),
    landAreaM2: z.number().positive().optional(),
    roadDirection: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).default(0),
    setbackFrontM: z.number().min(0).max(20).default(3),
    kdbLimit: z.number().min(0.1).max(1).default(0.6),
  }),
  levels: z.array(archLevelSchema).min(1),
  rooms: z.array(archRoomSchema),
  archWalls: z.array(archWallSchema),
  openings: z.array(archOpeningSchema),
  stairs: z.array(archStairSchema),
  columns: z.array(archColumnSchema),
  roof: archRoofSchema,
  facade: archFacadeSchema,
  materials: archMaterialsInputSchema.optional(),
  furniture: z.array(archFurnitureSchema),
  spec: z.object({
    finishing: z.enum(['standar', 'menengah', 'premium']).default('menengah'),
    foundation: z.enum(['batu_kali', 'footplat', 'cerucuk']).default('batu_kali'),
    soil: z.enum(['baik', 'sedang', 'buruk']).default('sedang'),
    ceilingHeightM: z.number().min(2).max(6).optional(),
    electricalPoints: z.number().int().nonnegative().optional(),
    waterPoints: z.number().int().nonnegative().optional(),
    carport: z.boolean().optional(),
    specGroups: z.record(z.string(), z.string()).optional(),
  }),
  rabSnapshot: rabSnapshotSchema.optional(),
  /** Hash geometri arsitektur saat graph dihitung; graph tidak ikut computeGeometryHash. */
  sourceGeometryHash: z.string().regex(GEOMETRY_HASH_REGEX).optional(),
  structural: structuralGraphV1Schema.optional(),
  mep: mepSystemGraphV1Schema.optional(),
  engineeringOmitted: z.object({ structural: z.boolean().optional(), mep: z.boolean().optional() }).optional(),
  interiorData: z.unknown().optional(),
});

type RawHouseSceneV1 = z.infer<typeof rawHouseSceneV1Schema>;

export interface HouseSceneV1 extends Omit<RawHouseSceneV1, 'materials' | 'meta'> {
  meta: Omit<RawHouseSceneV1['meta'], 'geometryHash'> & {
    geometryHash: string;
  };
  materials: ArchMaterials;
}

export type HouseSceneV1Input = z.input<typeof rawHouseSceneV1Schema>;

export function ensureHouseSceneV1(scene: RawHouseSceneV1 | HouseSceneV1): HouseSceneV1 {
  const geometryHash = computeGeometryHash(scene);
  const baseMaterials = resolveCanonicalMaterials({
    materials: scene.materials as Record<string, unknown> | undefined,
    facade: scene.facade,
    roof: scene.roof,
    spec: scene.spec,
    archWalls: scene.archWalls,
    openings: scene.openings,
  });
  const overrideVariant =
    baseMaterials.overrides && typeof baseMaterials.overrides === 'object'
      ? (baseMaterials.overrides as Record<string, unknown>).roofVariant
      : undefined;
  const effectiveRoofType: ArchRoofType =
    scene.roof.type === 'sandar' || overrideVariant === 'sandar' ? 'sandar' : scene.roof.type;
  const nextOverrides = { ...(baseMaterials.overrides ?? {}) };
  if (effectiveRoofType === 'sandar') {
    nextOverrides.roofVariant = 'sandar';
  } else if (nextOverrides.roofVariant === 'sandar') {
    delete nextOverrides.roofVariant;
  }
  const materials: ArchMaterials = {
    ...baseMaterials,
    ...(Object.keys(nextOverrides).length > 0 ? { overrides: nextOverrides } : { overrides: undefined }),
  };
  return {
    ...scene,
    schemaVersion: HOUSE_SCENE_SCHEMA_VERSION,
    app: 'froyek-3d',
    kind: 'house_scene',
    version: HOUSE_SCENE_VERSION,
    meta: {
      ...scene.meta,
      modelVersion: scene.meta.modelVersion ?? 1,
      geometryHash,
    },
    roof: {
      ...scene.roof,
      type: effectiveRoofType,
    },
    facade: {
      ...scene.facade,
      roofType: effectiveRoofType,
    },
    materials,
  };
}

export function isEngineeringStale(scene: Pick<HouseSceneV1, 'meta' | 'sourceGeometryHash'>): boolean {
  return Boolean(scene.sourceGeometryHash && scene.sourceGeometryHash !== scene.meta.geometryHash);
}

export const houseSceneV1Schema = rawHouseSceneV1Schema.transform((parsed): HouseSceneV1 => ensureHouseSceneV1(parsed));

export const froyekBridgeMessageSchema = z
  .discriminatedUnion('type', [
    z.object({
      type: z.literal('FROYEK_3D_READY'),
      nonce: z.string().optional(),
      sessionNonce: z.string().optional(),
      supportsArchitecture: z.literal(true).default(true),
    }),
    z.object({
      type: z.literal('FROYEK_3D_INIT'),
      nonce: z.string().min(1).optional(),
      sessionNonce: z.string().min(1).optional(),
      readOnly: z.boolean().default(false),
      scene: rawHouseSceneV1Schema.optional(),
      payload: rawHouseSceneV1Schema.optional(),
    }),
    z.object({
      type: z.literal('FROYEK_3D_ACK'),
      nonce: z.string().optional(),
      sessionNonce: z.string().optional(),
      projectId: z.string().optional(),
      revision: z.number().int().min(1).optional(),
      modelVersion: z.number().int().min(1).optional(),
      geometryHash: z.string().regex(GEOMETRY_HASH_REGEX).optional(),
    }),
    z.object({
      type: z.literal('FROYEK_3D_SCENE_PATCH'),
      nonce: z.string().min(1).optional(),
      sessionNonce: z.string().min(1).optional(),
      revision: z.number().int().min(1),
      scene: rawHouseSceneV1Schema.optional(),
      payload: rawHouseSceneV1Schema.optional(),
    }),
    z.object({
      type: z.literal('FROYEK_3D_RAB_SNAPSHOT'),
      nonce: z.string().min(1).optional(),
      sessionNonce: z.string().min(1).optional(),
      revision: z.number().int().min(1).optional(),
      rabSnapshot: rabSnapshotSchema.optional(),
      payload: rabSnapshotSchema.optional(),
    }),
    z.object({
      type: z.literal('FROYEK_3D_SAVE'),
      nonce: z.string().min(1).optional(),
      sessionNonce: z.string().min(1).optional(),
      target: z.enum(['rab_project', 'estimator_quotation', 'both']).default('both'),
      scene: rawHouseSceneV1Schema.optional(),
      payload: rawHouseSceneV1Schema.optional(),
    }),
    z.object({
      type: z.literal('FROYEK_3D_ERROR'),
      nonce: z.string().optional(),
      sessionNonce: z.string().optional(),
      code: z.string().min(1),
      message: z.string().min(1),
    }),
  ])
  .superRefine((msg, ctx) => {
    if (msg.type === 'FROYEK_3D_INIT') {
      const hasNonce =
        (typeof msg.nonce === 'string' && msg.nonce.trim().length > 0) ||
        (typeof msg.sessionNonce === 'string' && msg.sessionNonce.trim().length > 0);
      if (!hasNonce) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['nonce'],
          message: 'FROYEK_3D_INIT wajib menyertakan nonce atau sessionNonce non-kosong.',
        });
      }
      if (!msg.scene && !msg.payload) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['scene'],
          message: 'FROYEK_3D_INIT wajib menyertakan scene atau payload HouseSceneV1.',
        });
      }
    }
  });
export type FroyekBridgeMessage = z.infer<typeof froyekBridgeMessageSchema>;

export function isHouseSceneCandidate(input: unknown): boolean {
  if (!input || typeof input !== 'object') return false;
  const rec = input as Record<string, unknown>;
  if (rec.kind !== 'house_scene') return false;
  const meta = rec.meta as Record<string, unknown> | undefined;
  return (
    Array.isArray(rec.archWalls) &&
    Array.isArray(rec.openings) &&
    Array.isArray(rec.furniture) &&
    Array.isArray(rec.columns) &&
    !!meta &&
    typeof meta === 'object' &&
    typeof meta.projectId === 'string' &&
    meta.projectId.length > 0
  );
}

export function stripJsonText(raw: string): string {
  let text = raw.replace(/^\uFEFF/, '').trim();
  const fence = /^```[a-zA-Z0-9_-]*\s*\n?([\s\S]*?)\n?```\s*$/.exec(text);
  if (fence) text = fence[1].trim();
  return text;
}

export function parseJsonLoose(raw: string): unknown {
  const text = stripJsonText(raw);
  try {
    return JSON.parse(text);
  } catch {
    const start = text.search(/[{[]/);
    const end = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'));
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1));
      } catch {
        return undefined;
      }
    }
    return undefined;
  }
}

export function parseHouseSceneV1(input: unknown): HouseSceneV1 | null {
  let target = input;
  if (typeof target === 'string') {
    target = parseJsonLoose(target);
  }
  if (!target || typeof target !== 'object') return null;
  if (!Array.isArray((target as Record<string, unknown>).rooms) || !Array.isArray((target as Record<string, unknown>).levels)) return null;
  const record = target as Record<string, unknown>;
  const rawSize = new TextEncoder().encode(JSON.stringify(record)).byteLength;
  if (rawSize > 256 * 1024) {
    const graphSize = (value: unknown) => value === undefined ? 0 : new TextEncoder().encode(JSON.stringify(value)).byteLength;
    const structuralBytes = graphSize(record.structural);
    const mepBytes = graphSize(record.mep);
    if (structuralBytes + mepBytes > 0) {
      const withoutMep = { ...record, mep: undefined, engineeringOmitted: { ...(record.engineeringOmitted as object ?? {}), mep: true } };
      if (new TextEncoder().encode(JSON.stringify(withoutMep)).byteLength <= 256 * 1024) target = withoutMep;
      else {
        const withoutStructural = { ...record, structural: undefined, engineeringOmitted: { ...(record.engineeringOmitted as object ?? {}), structural: true } };
        if (new TextEncoder().encode(JSON.stringify(withoutStructural)).byteLength <= 256 * 1024) target = withoutStructural;
        else target = { ...record, structural: undefined, mep: undefined, engineeringOmitted: { ...(record.engineeringOmitted as object ?? {}), structural: true, mep: true } };
      }
    }
  }
  const parsed = houseSceneV1Schema.safeParse(target);
  return parsed.success ? parsed.data : null;
}
