import { z } from 'zod';
import {
  ARCH_FURNITURE_KINDS,
  archCabinetSpecSchema,
  CABINET_DOOR_TYPES,
  ensureHouseSceneV1,
  FLOOR_MATERIALS,
  GEOMETRY_HASH_REGEX,
  HOUSE_SCENE_SCHEMA_VERSION,
  HOUSE_SCENE_VERSION,
  OPENING_KINDS,
  rabSnapshotSchema,
  mepSystemGraphV1Schema,
  structuralGraphV1Schema,
  resolveFacadePalette,
  ROOF_MATERIALS,
  ROOF_TYPES,
  ROOM_FUNCTIONS,
  WALL_MATERIALS,
  type ArchColumn,
  type ArchFurniture,
  type ArchLevel,
  type ArchOpening,
  type ArchRoom,
  type ArchStair,
  type ArchWall,
  type HouseSceneV1,
} from '../architecture/contract';
import { populateSmartOpenings } from '../architecture/floorPlanSolver';
import {
  autoFurnishScene,
  deriveWallsFromRooms,
  ensureBalconyAccessDoor,
  orthogonalUnionPolygon2D,
  polygonBBox2D,
  round2,
} from '../architecture/geometry';

export const MAX_DESIGN_PAYLOAD_BYTES = 256 * 1024; // 256 KB
export const MAX_DESIGN_LEVELS = 4;
export const MAX_DESIGN_ROOMS = 48;
export const MAX_DESIGN_WALLS = 240;
export const MAX_DESIGN_OPENINGS = 160;
export const MAX_DESIGN_COLUMNS = 96;
export const MAX_DESIGN_FURNITURE = 160;
export const MAX_POLYGON_VERTICES = 32;

export const DEFAULT_SITE_SETBACK_FRONT_M = 3;
export const DEFAULT_SITE_KDB_LIMIT = 0.6;
export const MAX_DESIGN_FILE_BYTES = MAX_DESIGN_PAYLOAD_BYTES;

export function prepareHouseSceneForDesignPayload(scene: HouseSceneV1, maxBytes = MAX_DESIGN_PAYLOAD_BYTES): HouseSceneV1 {
  scene = compactHouseSceneForDesignPayload(scene);
  const byteLength = (value: HouseSceneV1) => new TextEncoder().encode(JSON.stringify(value)).byteLength;
  if (byteLength(scene) <= maxBytes) return scene;
  const structuralOnly = { ...scene, mep: undefined, engineeringOmitted: { ...scene.engineeringOmitted, mep: true } };
  if (byteLength(structuralOnly) <= maxBytes) return structuralOnly;
  const mepOnly = { ...scene, structural: undefined, engineeringOmitted: { ...scene.engineeringOmitted, structural: true } };
  if (byteLength(mepOnly) <= maxBytes) return mepOnly;
  return { ...scene, structural: undefined, mep: undefined, engineeringOmitted: { ...scene.engineeringOmitted, structural: true, mep: true } };
}

export function compactHouseSceneForDesignPayload(scene: HouseSceneV1): HouseSceneV1 {
  const compact = <T>(value: T): T => {
    if (typeof value === 'number' && Number.isFinite(value)) return (Math.round(value * 10000) / 10000) as T;
    if (Array.isArray(value)) return value.map(compact) as T;
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, compact(child)])) as T;
  };
  return compact(scene);
}

const pt2dAiSchema = z
  .object({
    x: z.number().finite().min(-10).max(120),
    z: z.number().finite().min(-10).max(150),
  })
  .strict();

export const aiLevelInputSchema = z
  .object({
    index: z.number().int().min(0).max(3),
    name: z.string().min(1).max(60),
    elevationM: z.number().finite().min(0).max(25),
    heightM: z.number().finite().min(2.2).max(6),
    slabThicknessM: z.number().finite().min(0.08).max(0.4).default(0.14),
    footprint: z.array(pt2dAiSchema).min(3).max(MAX_POLYGON_VERTICES),
  })
  .strict();

export const aiRoomInputSchema = z
  .object({
    id: z.string().min(1).max(64).optional(),
    name: z.string().min(1).max(80),
    fungsi: z.enum(ROOM_FUNCTIONS),
    level: z.number().int().min(0).max(3).default(0),
    polygon: z.array(pt2dAiSchema).min(3).max(MAX_POLYGON_VERTICES),
    wet: z.boolean().optional(),
    zone: z.enum(['depan', 'tengah', 'belakang']).optional(),
    floorMaterial: z.enum(FLOOR_MATERIALS).optional(),
    wallColor: z.string().max(32).optional(),
    locked: z.boolean().optional(),
  })
  .strict();

export const aiWallInputSchema = z
  .object({
    id: z.string().min(1).max(64),
    level: z.number().int().min(0).max(3),
    start: pt2dAiSchema,
    end: pt2dAiSchema,
    thicknessM: z.number().finite().min(0.06).max(0.5).default(0.15),
    heightM: z.number().finite().min(0.8).max(6),
    interior: z.boolean(),
    color: z.string().min(1).max(32).default('#F4F1EA'),
    material: z.enum(WALL_MATERIALS).default('plester_cat'),
    custom: z.boolean().optional(),
  })
  .strict()
  .refine((w) => Math.hypot(w.end.x - w.start.x, w.end.z - w.start.z) >= 0.05, {
    message: 'Panjang segmen dinding minimal 0,05 m (titik start dan end tidak boleh berimpit).',
  });

export const aiOpeningInputSchema = z
  .object({
    id: z.string().min(1).max(64),
    level: z.number().int().min(0).max(3),
    wallId: z.string().min(1).max(64),
    kind: z.enum(OPENING_KINDS),
    t: z.number().finite().min(0.02).max(0.98),
    widthM: z.number().finite().min(0.35).max(4.5),
    heightM: z.number().finite().min(0.35).max(3.5),
    sillM: z.number().finite().min(0).max(2.6),
    swing: z.enum(['left', 'right', 'sliding', 'fixed']).default('left'),
    frameColor: z.string().min(1).max(32).default('#3A2E26'),
    roomIds: z.array(z.string().min(1).max(64)).max(8).optional(),
    toExterior: z.boolean().optional(),
    isEntry: z.boolean().optional(),
  })
  .strict();

export const aiStairInputSchema = z
  .object({
    id: z.string().min(1).max(64).optional(),
    fromLevel: z.number().int().min(0).max(2).default(0),
    toLevel: z.number().int().min(1).max(3).default(1),
    shape: z.enum(['lurus', 'L', 'U']).default('L'),
    xM: z.number().finite().min(-10).max(120),
    zM: z.number().finite().min(-10).max(150),
    widthM: z.number().finite().min(0.8).max(2.2).default(0.95),
    lengthM: z.number().finite().min(2.1).max(6.0).default(2.5),
    rotationDeg: z.number().finite().min(-360).max(360).default(0),
  })
  .strict();

export const aiColumnInputSchema = z
  .object({
    id: z.string().min(1).max(64),
    level: z.number().int().min(0).max(3),
    xM: z.number().finite().min(-10).max(120),
    zM: z.number().finite().min(-10).max(150),
    widthM: z.number().finite().min(0.12).max(0.8).default(0.25),
    depthM: z.number().finite().min(0.12).max(0.8).default(0.25),
    heightM: z.number().finite().min(1.5).max(6).default(3.2),
    style: z.enum(['struktural', 'dekoratif']).default('struktural'),
  })
  .strict();

export const aiFurnitureInputSchema = z
  .object({
    id: z.string().min(1).max(64),
    level: z.number().int().min(0).max(3),
    roomId: z.string().min(1).max(64).nullable(),
    kind: z.enum(ARCH_FURNITURE_KINDS),
    label: z.string().min(1).max(80),
    xM: z.number().finite().min(-10).max(120),
    yM: z.number().finite().min(-2).max(25).default(0),
    zM: z.number().finite().min(-10).max(150),
    wM: z.number().finite().gt(0).max(15),
    hM: z.number().finite().gt(0).max(10),
    dM: z.number().finite().gt(0).max(15),
    rotationDeg: z.number().finite().min(-360).max(360).default(0),
    color: z.string().min(1).max(32).default('#C9A97A'),
    // FroyekFurnitureV1: detail kabinet multitier (parsial boleh — field opsional
    // dilengkapi default di kontrak archCabinetSpecSchema saat transform).
    cabinetSpec: z
      .object({
        tiers: z
          .array(
            z
              .object({
                hM: z.number().finite().gt(0).max(3),
                door: z.enum(CABINET_DOOR_TYPES).optional(),
                doorCount: z.number().int().min(0).max(6).optional(),
                shelves: z.number().int().min(0).max(8).optional(),
                label: z.string().max(60).optional(),
              })
              .strict(),
          )
          .min(1)
          .max(8),
        bays: z.number().int().min(1).max(6).optional(),
        boardM: z.number().positive().max(0.2).optional(),
        plinthM: z.number().nonnegative().max(0.5).optional(),
        crownMolding: z.boolean().optional(),
        handleless: z.boolean().optional(),
        handleType: z.enum(['bar', 'knob', 'j', 'gola', 'push']).optional(),
        doorColor: z.string().min(1).max(32).optional(),
        bodyColor: z.string().min(1).max(32).optional(),
        grainDirection: z.enum(['vertical', 'horizontal', 'none']).optional(),
        interiorColor: z.string().min(1).max(32).optional(),
        shelfSupport: z.enum(['standard', 'l_bracket_white']).optional(),
        accentBand: z
          .object({
            enabled: z.boolean().optional(),
            color: z.string().min(1).max(32).optional(),
            yBottomM: z.number().nonnegative().optional(),
            heightM: z.number().positive().max(0.5).optional(),
            wrapSides: z.boolean().optional(),
            metalness: z.number().min(0).max(1).optional(),
            roughness: z.number().min(0).max(1).optional(),
          })
          .strict()
          .optional(),
      })
      .strict()
      .optional(),
    // Ekstensi kapabilitas & catatan mesin: jangan gagal Zod .strict(); datanya diekstrak di kompilator.
    ext: z
      .array(
        z
          .object({
            capability: z.string().min(1).max(80),
            target: z.string().min(1).max(120),
            data: z.record(z.string(), z.unknown()).default({}),
            fallback: z.record(z.string(), z.unknown()).optional(),
          })
          .strict(),
      )
      .max(24)
      .optional(),
    notices: z
      .array(
        z
          .object({
            severity: z.enum(['info', 'warning', 'limitation']).default('info'),
            element: z.string().max(120).optional(),
            requested: z.string().max(160).optional(),
            appliedAlternative: z.string().max(240).optional(),
            userMessage: z.string().min(1).max(400),
          })
          .strict(),
      )
      .max(24)
      .optional(),
  })
  .strict();

export const aiMaterialsInputSchema = z
  .object({
    paletteId: z.string().min(1).max(64).optional(),
    exteriorWall: z.enum(WALL_MATERIALS).optional(),
    exteriorWallColor: z.string().min(1).max(32).optional(),
    interiorWallColor: z.string().min(1).max(32).optional(),
    defaultFloor: z.enum(FLOOR_MATERIALS).optional(),
    wetFloor: z.enum(FLOOR_MATERIALS).optional(),
    roofMaterial: z.enum(ROOF_MATERIALS).optional(),
    roofColor: z.string().min(1).max(32).optional(),
    frameColor: z.string().min(1).max(32).optional(),
    accentColor: z.string().min(1).max(32).optional(),
    overrides: z.record(z.string().max(64), z.union([z.string().max(120), z.number().finite(), z.boolean()])).optional(),
  })
  .strict();

export const aiDesignInputSchema = z
  .object({
    schemaVersion: z.literal(HOUSE_SCENE_SCHEMA_VERSION).default(HOUSE_SCENE_SCHEMA_VERSION),
    app: z.literal('froyek-3d').default('froyek-3d'),
    kind: z.literal('house_scene').default('house_scene'),
    version: z.literal(HOUSE_SCENE_VERSION).default(HOUSE_SCENE_VERSION),
    meta: z
      .object({
        projectId: z.string().min(1).max(80).optional(),
        rabProjectId: z.string().min(1).max(80).optional(),
        plannerProjectId: z.string().min(1).max(80).optional(),
        estimationId: z.string().min(1).max(80).optional(),
        projectName: z.string().min(1).max(120).default('Desain Rumah AI Froyek'),
        clientName: z.string().max(100).optional(),
        location: z.string().trim().max(100).optional(),
        createdAt: z.string().max(64).optional(),
        updatedAt: z.string().max(64).optional(),
        revision: z.number().int().min(1).default(1),
        modelVersion: z.number().int().min(1).default(1),
        geometryHash: z.string().regex(GEOMETRY_HASH_REGEX).optional(),
        budgetTargetRp: z.number().nonnegative().optional(),
      })
      .strict()
      .default({
        projectName: 'Desain Rumah AI Froyek',
        revision: 1,
        modelVersion: 1,
      }),
    site: z
      .object({
        landWidthM: z.number().min(3.5).max(80).default(8),
        landDepthM: z.number().min(5).max(100).default(15),
        landAreaM2: z.number().positive().optional(),
        roadDirection: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).default(0),
        setbackFrontM: z.number().min(0).max(20).default(DEFAULT_SITE_SETBACK_FRONT_M),
        kdbLimit: z.number().min(0.2).max(0.95).default(DEFAULT_SITE_KDB_LIMIT),
      })
      .strict()
      .default({
        landWidthM: 8,
        landDepthM: 15,
        roadDirection: 0,
        setbackFrontM: DEFAULT_SITE_SETBACK_FRONT_M,
        kdbLimit: DEFAULT_SITE_KDB_LIMIT,
      }),
    rooms: z.array(aiRoomInputSchema).min(1).max(MAX_DESIGN_ROOMS),
    levels: z.array(aiLevelInputSchema).min(1).max(MAX_DESIGN_LEVELS).optional(),
    archWalls: z.array(aiWallInputSchema).max(MAX_DESIGN_WALLS).optional(),
    openings: z.array(aiOpeningInputSchema).max(MAX_DESIGN_OPENINGS).optional(),
    stairs: z.array(aiStairInputSchema).max(12).optional(),
    columns: z.array(aiColumnInputSchema).max(MAX_DESIGN_COLUMNS).optional(),
    roof: z
      .object({
        type: z.enum(ROOF_TYPES).default('limasan'),
        pitchDeg: z.number().min(0).max(55).optional(),
        overhangM: z.number().min(0).max(2).optional(),
        material: z.enum(ROOF_MATERIALS).optional(),
        color: z.string().max(32).optional(),
      })
      .strict()
      .default({ type: 'limasan' }),
    facade: z
      .object({
        style: z.enum(['minimalis', 'tropis', 'skandinavia', 'klasik_modern', 'industrial']).default('tropis'),
        cantilever: z.number().min(0).max(2).optional(),
        splitLevel: z.boolean().optional(),
        palette: z.string().max(64).default('putih-kayu'),
        canopy: z.boolean().default(true),
        windows: z.enum(['standar', 'panjang', 'kaca_mati']).optional(),
        louvre: z.boolean().optional(),
        columns: z.number().int().min(0).max(8).optional(),
        balcony: z.boolean().optional(),
        secondarySkin: z.boolean().default(false),
        fence: z.boolean().default(false),
        carport: z.enum(['tidak', 'terbuka', 'tertutup']).default('terbuka'),
        accentWall: z.boolean().optional(),
        planter: z.boolean().optional(),
        frontStairs: z.boolean().optional(),
        roofType: z.enum(ROOF_TYPES).optional(),
        roofPitch: z.number().min(0).max(55).optional(),
        overhang: z.number().min(0).max(2).optional(),
      })
      .strict()
      .default({
        style: 'tropis',
        palette: 'putih-kayu',
        canopy: true,
        secondarySkin: false,
        fence: false,
        carport: 'terbuka',
      }),
    materials: aiMaterialsInputSchema.optional(),
    furniture: z.array(aiFurnitureInputSchema).max(MAX_DESIGN_FURNITURE).optional(),
    spec: z
      .object({
        finishing: z.enum(['standar', 'menengah', 'premium']).default('menengah'),
        foundation: z.enum(['batu_kali', 'footplat', 'cerucuk']).optional(),
        soil: z.enum(['baik', 'sedang', 'buruk']).default('sedang'),
        ceilingHeightM: z.number().min(2.4).max(5.5).default(3.2),
        electricalPoints: z.number().int().nonnegative().optional(),
        waterPoints: z.number().int().nonnegative().optional(),
        carport: z.boolean().optional(),
        specGroups: z.record(z.string().max(64), z.string().max(64)).optional(),
      })
      .strict()
      .default({
        finishing: 'menengah',
        soil: 'sedang',
        ceilingHeightM: 3.2,
      }),
    rabSnapshot: rabSnapshotSchema.optional(),
    sourceGeometryHash: z.string().regex(GEOMETRY_HASH_REGEX).optional(),
    structural: structuralGraphV1Schema.optional(),
    mep: mepSystemGraphV1Schema.optional(),
    engineeringOmitted: z.object({ structural: z.boolean().optional(), mep: z.boolean().optional() }).optional(),
    // Ekstensi kapabilitas & catatan mesin dari skill AI (JSON A) — diekstrak ke properti native.
    ext: z
      .array(
        z
          .object({
            capability: z.string().min(1).max(80),
            target: z.string().min(1).max(120),
            data: z.record(z.string(), z.unknown()).default({}),
            fallback: z.record(z.string(), z.unknown()).optional(),
          })
          .strict(),
      )
      .max(24)
      .optional(),
    notices: z
      .array(
        z
          .object({
            severity: z.enum(['info', 'warning', 'limitation']).default('info'),
            element: z.string().max(120).optional(),
            requested: z.string().max(160).optional(),
            appliedAlternative: z.string().max(240).optional(),
            userMessage: z.string().min(1).max(400),
          })
          .strict(),
      )
      .max(24)
      .optional(),
    autoFurnish: z.boolean().optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.levels && data.levels.length > 0) {
      const seenLevels = new Set<number>();
      for (let i = 0; i < data.levels.length; i++) {
        const idx = data.levels[i].index;
        if (seenLevels.has(idx)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['levels', i, 'index'],
            message: `levels[${i}].index (${idx}) duplikat; setiap lantai harus memiliki index unik.`,
          });
        }
        seenLevels.add(idx);
      }
      for (let rIdx = 0; rIdx < data.rooms.length; rIdx++) {
        const rLv = data.rooms[rIdx].level;
        if (!seenLevels.has(rLv)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['levels'],
            message: `levels[] tidak mencakup level=${rLv} yang dipakai oleh rooms[${rIdx}] ("${data.rooms[rIdx].name}").`,
          });
          break;
        }
      }
    }

    if (data.archWalls && data.archWalls.length > 0) {
      const wallIds = new Set<string>();
      for (let i = 0; i < data.archWalls.length; i++) {
        const w = data.archWalls[i];
        if (wallIds.has(w.id)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['archWalls', i, 'id'],
            message: `archWalls[${i}].id ("${w.id}") duplikat.`,
          });
        }
        wallIds.add(w.id);
      }
    }

    if (data.openings && data.openings.length > 0) {
      if (!data.archWalls || data.archWalls.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['openings'],
          message: 'openings[] hanya boleh dikirim bersamaan dengan archWalls[] yang menjadi induk wallId-nya.',
        });
      } else {
        const wallLevelById = new Map<string, number>(data.archWalls.map((w) => [w.id, w.level]));
        for (let i = 0; i < data.openings.length; i++) {
          const op = data.openings[i];
          const wLv = wallLevelById.get(op.wallId);
          if (wLv === undefined) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['openings', i, 'wallId'],
              message: `openings[${i}].wallId ("${op.wallId}") tidak ditemukan pada archWalls[].`,
            });
          } else if (wLv !== op.level) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['openings', i, 'level'],
              message: `openings[${i}].level (${op.level}) tidak sama dengan level dinding "${op.wallId}" (${wLv}).`,
            });
          }
        }
      }
    }
  });

export type AiDesignInput = z.infer<typeof aiDesignInputSchema>;

/**
 * Mengompilasi JSON deklaratif dari AI (atau pengguna di "Impor JSON") menjadi `HouseSceneV1` kanonik lengkap:
 * dinding, pintu, jendela, tangga, kolom, plafon, atap, dan furnitur dibangun deterministik oleh aplikasi.
 */
export function compileDesignJsonToHouseScene(parsed: AiDesignInput): HouseSceneV1 {
  const now = new Date().toISOString();
  const pal = resolveFacadePalette(parsed.facade.palette);
  const ceilingH = parsed.spec.ceilingHeightM ?? 3.2;

  const rooms: ArchRoom[] = parsed.rooms.map((r, idx) => ({
    id: r.id?.trim() || `room-${r.level}-${idx + 1}`,
    name: r.name.trim(),
    fungsi: r.fungsi,
    level: r.level,
    polygon: r.polygon.map((p) => ({ x: round2(p.x), z: round2(p.z) })),
    wet: r.wet ?? (r.fungsi === 'kamar_mandi' || r.fungsi === 'dapur' || r.fungsi === 'cuci'),
    zone: r.zone,
    floorMaterial:
      r.floorMaterial ??
      (r.fungsi === 'carport'
        ? 'beton_ekspos'
        : r.fungsi === 'teras'
          ? 'batu_alam'
          : r.fungsi === 'kamar_utama' || r.fungsi === 'kamar_tidur'
            ? 'parket_kayu'
            : r.fungsi === 'kamar_mandi' || r.fungsi === 'dapur'
              ? 'keramik'
              : 'granit'),
    wallColor: r.wallColor || pal.wall,
    ...(r.locked ? { locked: true } : {}),
  }));

  const maxLevel = Math.max(0, ...rooms.map((r) => r.level));
  const levels: ArchLevel[] =
    parsed.levels && parsed.levels.length > 0
      ? [...parsed.levels]
          .sort((a, b) => a.index - b.index)
          .map((lv) => ({
            index: lv.index,
            name: lv.name.trim(),
            elevationM: round2(lv.elevationM),
            heightM: round2(lv.heightM),
            slabThicknessM: round2(lv.slabThicknessM),
            footprint: lv.footprint.map((p) => ({ x: round2(p.x), z: round2(p.z) })),
          }))
      : (() => {
          const generated: ArchLevel[] = [];
          for (let lvIdx = 0; lvIdx <= maxLevel; lvIdx++) {
            const lvRooms = rooms.filter((r) => r.level === lvIdx);
            const fallbackRooms = lvRooms.length ? lvRooms : rooms.filter((r) => r.level === 0);
            const unionPoly = orthogonalUnionPolygon2D(fallbackRooms.map((r) => r.polygon));
            const bbs = fallbackRooms.map((r) => polygonBBox2D(r.polygon));
            const minX = Math.min(...bbs.map((b) => b.minX));
            const maxX = Math.max(...bbs.map((b) => b.maxX));
            const minZ = Math.min(...bbs.map((b) => b.minZ));
            const maxZ = Math.max(...bbs.map((b) => b.maxZ));
            generated.push({
              index: lvIdx,
              name: `Lantai ${lvIdx + 1}`,
              elevationM: round2(lvIdx * ceilingH),
              heightM: round2(ceilingH),
              slabThicknessM: 0.14,
              footprint: unionPoly ?? [
                { x: minX, z: minZ },
                { x: maxX, z: minZ },
                { x: maxX, z: maxZ },
                { x: minX, z: maxZ },
              ],
            });
          }
          return generated;
        })();

  const hasExplicitWalls = Array.isArray(parsed.archWalls) && parsed.archWalls.length > 0;
  const hasExplicitOpenings = Array.isArray(parsed.openings) && parsed.openings.length > 0;

  const roofType = parsed.roof.type;
  const hasBalcony = parsed.facade.balcony ?? (levels.length > 1 && roofType !== 'sandar');

  const archWalls: ArchWall[] =
    hasExplicitWalls && parsed.archWalls
      ? parsed.archWalls.map((w) => ({
          id: w.id,
          level: w.level,
          start: { x: round2(w.start.x), z: round2(w.start.z) },
          end: { x: round2(w.end.x), z: round2(w.end.z) },
          thicknessM: round2(w.thicknessM),
          heightM: round2(w.heightM),
          interior: w.interior,
          color: w.color,
          material: w.material,
          ...(w.custom !== undefined ? { custom: w.custom } : {}),
        }))
      : deriveWallsFromRooms(levels, rooms, [], [], pal.wall).walls;

  const openings: ArchOpening[] =
    hasExplicitOpenings && parsed.openings
      ? parsed.openings.map((o) => ({
          id: o.id,
          level: o.level,
          wallId: o.wallId,
          kind: o.kind,
          t: round2(o.t),
          widthM: round2(o.widthM),
          heightM: round2(o.heightM),
          sillM: round2(o.sillM),
          swing: o.swing,
          frameColor: o.frameColor,
          ...(o.roomIds ? { roomIds: o.roomIds } : {}),
          ...(o.toExterior !== undefined ? { toExterior: o.toExterior } : {}),
          ...(o.isEntry !== undefined ? { isEntry: o.isEntry } : {}),
        }))
      : populateSmartOpenings(levels, rooms, archWalls, parsed.facade.style, pal.trim, hasBalcony);

  const stairs: ArchStair[] = (parsed.stairs ?? []).map((st, idx) => ({
    id: st.id || `stair-${idx + 1}`,
    fromLevel: st.fromLevel,
    toLevel: st.toLevel,
    shape: st.shape,
    xM: round2(st.xM),
    zM: round2(st.zM),
    widthM: round2(st.widthM),
    lengthM: round2(st.lengthM),
    rotationDeg: st.rotationDeg,
  }));

  if (parsed.stairs === undefined && levels.length > 1) {
    for (let lv = 0; lv < levels.length - 1; lv++) {
      const hub =
        rooms.find((r) => r.level === lv + 1 && (r.fungsi === 'koridor' || r.fungsi === 'ruang_keluarga' || r.fungsi === 'tangga')) ??
        rooms.find((r) => r.level === lv && (r.fungsi === 'ruang_keluarga' || r.fungsi === 'koridor' || r.fungsi === 'tangga')) ??
        rooms[0];
      const hbb = polygonBBox2D(hub.polygon);
      stairs.push({
        id: `stair-auto-${lv + 1}`,
        fromLevel: lv,
        toLevel: lv + 1,
        shape: 'L',
        xM: round2(hbb.minX + Math.min(1.1, hbb.w / 2)),
        zM: round2(hbb.minZ + hbb.d / 2),
        widthM: 0.95,
        lengthM: 2.4,
        rotationDeg: 0,
      });
    }
  }

  const columns: ArchColumn[] =
    parsed.columns && parsed.columns.length > 0
      ? parsed.columns.map((c) => ({
          id: c.id,
          level: c.level,
          xM: round2(c.xM),
          zM: round2(c.zM),
          widthM: round2(c.widthM),
          depthM: round2(c.depthM),
          heightM: round2(c.heightM),
          style: c.style,
        }))
      : rooms
          .filter((r) => r.level === 0 && (r.fungsi === 'carport' || r.fungsi === 'teras'))
          .flatMap((r) => {
            const ob = polygonBBox2D(r.polygon);
            return [
              {
                id: `col-${r.id}-1`,
                level: 0,
                xM: round2(ob.minX + 0.12),
                zM: round2(ob.minZ + 0.12),
                widthM: 0.2,
                depthM: 0.2,
                heightM: round2(ceilingH - 0.15),
                style: (r.fungsi === 'teras' ? 'dekoratif' : 'struktural') as 'dekoratif' | 'struktural',
              },
              {
                id: `col-${r.id}-2`,
                level: 0,
                xM: round2(ob.maxX - 0.12),
                zM: round2(ob.minZ + 0.12),
                widthM: 0.2,
                depthM: 0.2,
                heightM: round2(ceilingH - 0.15),
                style: (r.fungsi === 'teras' ? 'dekoratif' : 'struktural') as 'dekoratif' | 'struktural',
              },
            ];
          });

  const topLevelExts = parsed.ext ?? [];
  const extTargetsFurniture = (target: string, id: string): boolean => {
    const t = target.trim();
    if (t === id) return true;
    const bracket = t.match(/^furniture\[(?:id=)?([^\]]+)\]$/i);
    if (bracket) return bracket[1].trim() === id;
    const dot = t.match(/^furniture\.([^\s]+)$/i);
    if (dot) return dot[1].trim() === id;
    const call = t.match(/^furniture\((?:id=)?([^)]+)\)$/i);
    if (call) return call[1].trim() === id;
    return false;
  };
  const FURNITURE_NATIVE_KEYS = new Set(['id', 'level', 'roomId', 'kind', 'label', 'xM', 'yM', 'zM', 'wM', 'hM', 'dM', 'rotationDeg', 'color', 'cabinetSpec']);
  const furniture: ArchFurniture[] =
    parsed.furniture && parsed.furniture.length > 0
      ? parsed.furniture.map((f) => {
          const exts = [...(f.ext ?? []), ...topLevelExts.filter((e) => extTargetsFurniture(e.target, f.id))];
          let merged: Record<string, unknown> = { ...f };
          for (const e of exts) {
            const data = e.data ?? {};
            const native: Record<string, unknown> = {};
            const specPatch: Record<string, unknown> = {};
            for (const [k, v] of Object.entries(data)) {
              if (FURNITURE_NATIVE_KEYS.has(k)) native[k] = v;
              else specPatch[k] = v;
            }
            merged = { ...merged, ...native };
            if (Object.keys(specPatch).length > 0) {
              const prevSpec = (merged.cabinetSpec as Record<string, unknown> | undefined) ?? {};
              merged.cabinetSpec = { ...prevSpec, ...specPatch };
            }
            if (e.fallback && Object.keys(data).length === 0) {
              const prevSpec = (merged.cabinetSpec as Record<string, unknown> | undefined) ?? {};
              merged.cabinetSpec = { ...prevSpec, ...e.fallback };
            }
          }
          const m = merged as typeof f;
          return {
            id: m.id,
            level: m.level,
            roomId: m.roomId,
            kind: m.kind,
            label: m.label,
            xM: round2(m.xM),
            yM: round2(m.yM),
            zM: round2(m.zM),
            wM: round2(m.wM),
            hM: round2(m.hM),
            dM: round2(m.dM),
            rotationDeg: m.rotationDeg,
            color: m.color,
            ...(m.cabinetSpec ? { cabinetSpec: archCabinetSpecSchema.parse(m.cabinetSpec) } : {}),
          };
        })
      : [];

  const pitchDeg =
    parsed.roof.pitchDeg ??
    (roofType === 'datar' ? 2 : roofType === 'sandar' ? 14 : parsed.facade.style === 'skandinavia' ? 35 : 28);
  const overhangM = parsed.roof.overhangM ?? (roofType === 'datar' ? 0.25 : 0.6);
  const roofMat =
    parsed.roof.material ??
    (roofType === 'datar' ? 'dak_beton' : roofType === 'sandar' ? 'metal_pasir' : 'genteng_beton');

  const resolvedLocation = parsed.meta.location?.trim() ?? '';

  const scene = ensureHouseSceneV1({
    schemaVersion: HOUSE_SCENE_SCHEMA_VERSION,
    app: 'froyek-3d',
    kind: 'house_scene',
    version: HOUSE_SCENE_VERSION,
    meta: {
      projectId: parsed.meta.projectId || `mcp-${Date.now().toString(36)}`,
      ...(parsed.meta.rabProjectId ? { rabProjectId: parsed.meta.rabProjectId } : {}),
      ...(parsed.meta.plannerProjectId ? { plannerProjectId: parsed.meta.plannerProjectId } : {}),
      ...(parsed.meta.estimationId ? { estimationId: parsed.meta.estimationId } : {}),
      projectName: parsed.meta.projectName,
      ...(parsed.meta.clientName ? { clientName: parsed.meta.clientName } : {}),
      location: resolvedLocation,
      createdAt: parsed.meta.createdAt || now,
      updatedAt: now,
      revision: parsed.meta.revision || 1,
      modelVersion: parsed.meta.modelVersion || 1,
      ...(parsed.meta.budgetTargetRp ? { budgetTargetRp: parsed.meta.budgetTargetRp } : {}),
    },
    site: {
      landWidthM: parsed.site.landWidthM,
      landDepthM: parsed.site.landDepthM,
      landAreaM2: parsed.site.landAreaM2 ?? round2(parsed.site.landWidthM * parsed.site.landDepthM),
      roadDirection: parsed.site.roadDirection,
      setbackFrontM: parsed.site.setbackFrontM,
      kdbLimit: parsed.site.kdbLimit,
    },
    levels,
    rooms,
    archWalls,
    openings,
    stairs,
    columns,
    roof: {
      type: roofType,
      pitchDeg,
      overhangM,
      material: roofMat,
      color: parsed.roof.color || pal.roof,
    },
    facade: {
      style: parsed.facade.style,
      cantilever: parsed.facade.cantilever ?? 0,
      splitLevel: parsed.facade.splitLevel ?? false,
      roofType,
      roofPitch: pitchDeg,
      overhang: overhangM,
      canopy: parsed.facade.canopy ?? true,
      windows: parsed.facade.windows ?? 'panjang',
      louvre: parsed.facade.louvre ?? parsed.facade.style === 'tropis',
      columns: parsed.facade.columns ?? 2,
      secondarySkin: parsed.facade.secondarySkin ?? false,
      balcony: hasBalcony,
      carport: parsed.facade.carport ?? 'terbuka',
      fence: parsed.facade.fence ?? false,
      accentWall: parsed.facade.accentWall ?? true,
      planter: parsed.facade.planter ?? true,
      frontStairs: parsed.facade.frontStairs ?? true,
      palette: parsed.facade.palette,
    },
    materials: parsed.materials,
    furniture,
    spec: {
      finishing: parsed.spec.finishing,
      foundation: parsed.spec.foundation ?? (levels.length > 1 ? 'footplat' : 'batu_kali'),
      soil: parsed.spec.soil,
      ceilingHeightM: ceilingH,
      ...(parsed.spec.electricalPoints !== undefined ? { electricalPoints: parsed.spec.electricalPoints } : {}),
      ...(parsed.spec.waterPoints !== undefined ? { waterPoints: parsed.spec.waterPoints } : {}),
      carport: parsed.spec.carport ?? rooms.some((r) => r.fungsi === 'carport'),
      ...(parsed.spec.specGroups ? { specGroups: parsed.spec.specGroups } : {}),
    },
    ...(parsed.rabSnapshot ? { rabSnapshot: parsed.rabSnapshot } : {}),
    ...(parsed.sourceGeometryHash ? { sourceGeometryHash: parsed.sourceGeometryHash } : {}),
    ...(parsed.structural ? { structural: parsed.structural } : {}),
    ...(parsed.mep ? { mep: parsed.mep } : {}),
    ...(parsed.engineeringOmitted ? { engineeringOmitted: parsed.engineeringOmitted } : {}),
  });

  const withDoors = ensureBalconyAccessDoor(scene);
  const boundedScene = prepareHouseSceneForDesignPayload(withDoors);
  // furniture.partial-override: furnitur eksplisit hanya menggantikan auto-furnish di ruang yang disebut;
  // ruang lain tetap mendapat furnitur otomatis (kecuali autoFurnish: false).
  if (parsed.autoFurnish === false) return boundedScene;
  if (furniture.length === 0) return prepareHouseSceneForDesignPayload(autoFurnishScene(boundedScene));
  const explicitRoomIds = new Set(furniture.map((f) => f.roomId).filter((id): id is string => Boolean(id)));
  const autoScene = autoFurnishScene(boundedScene);
  const extraAuto = (autoScene.furniture ?? []).filter((a) => Boolean(a.roomId) && !explicitRoomIds.has(a.roomId as string));
  return prepareHouseSceneForDesignPayload(extraAuto.length > 0 ? { ...boundedScene, furniture: [...furniture, ...extraAuto] } : boundedScene);
}

/** 3 Contoh JSON Valid untuk Dokumentasi MCP & Prompt AI */
export const MCP_EXAMPLE_DESIGNS: { id: string; title: string; description: string; json: AiDesignInput }[] = [
  {
    id: 'tipe-45-linear-1lt',
    title: 'Rumah Kompak Tipe 45 (1 Lantai, Lahan 7×13 m, Linear Hemat)',
    description: '2 kamar tidur, 1 kamar mandi, ruang keluarga, dapur belakang, teras, dan carport.',
    json: {
      schemaVersion: 'HouseSceneV1',
      app: 'froyek-3d',
      kind: 'house_scene',
      version: 1,
      meta: {
        projectName: 'Rumah Kompak Tipe 45 Hemat',
        revision: 1,
        modelVersion: 1,
        budgetTargetRp: 240000000,
      },
      site: {
        landWidthM: 7,
        landDepthM: 13,
        roadDirection: 0,
        setbackFrontM: 3,
        kdbLimit: 0.65,
      },
      rooms: [
        { id: 'r-teras', name: 'Teras Depan', fungsi: 'teras', level: 0, polygon: [{ x: 0, z: 0 }, { x: 3.6, z: 0 }, { x: 3.6, z: 1.3 }, { x: 0, z: 1.3 }] },
        { id: 'r-carport', name: 'Carport', fungsi: 'carport', level: 0, polygon: [{ x: 3.6, z: 0 }, { x: 6.6, z: 0 }, { x: 6.6, z: 3.4 }, { x: 3.6, z: 3.4 }] },
        { id: 'r-keluarga', name: 'R. Tamu & Keluarga', fungsi: 'ruang_keluarga', level: 0, polygon: [{ x: 0, z: 1.3 }, { x: 3.6, z: 1.3 }, { x: 3.6, z: 7.0 }, { x: 0, z: 7.0 }] },
        { id: 'r-dapur', name: 'Dapur', fungsi: 'dapur', level: 0, polygon: [{ x: 0, z: 7.0 }, { x: 2.2, z: 7.0 }, { x: 2.2, z: 8.8 }, { x: 0, z: 8.8 }] },
        { id: 'r-km', name: 'Kamar Mandi', fungsi: 'kamar_mandi', level: 0, polygon: [{ x: 2.2, z: 7.0 }, { x: 3.6, z: 7.0 }, { x: 3.6, z: 8.8 }, { x: 2.2, z: 8.8 }] },
        { id: 'r-ku', name: 'Kamar Utama', fungsi: 'kamar_utama', level: 0, polygon: [{ x: 3.6, z: 3.4 }, { x: 6.6, z: 3.4 }, { x: 6.6, z: 6.0 }, { x: 3.6, z: 6.0 }] },
        { id: 'r-kt2', name: 'Kamar Tidur Anak', fungsi: 'kamar_tidur', level: 0, polygon: [{ x: 3.6, z: 6.0 }, { x: 6.6, z: 6.0 }, { x: 6.6, z: 8.6 }, { x: 3.6, z: 8.6 }] },
      ],
      roof: { type: 'pelana', pitchDeg: 28, overhangM: 0.6 },
      facade: { style: 'minimalis', palette: 'putih-kayu', canopy: true, secondarySkin: false, fence: false, carport: 'terbuka' },
      spec: { finishing: 'standar', soil: 'sedang', ceilingHeightM: 3.1 },
    },
  },
  {
    id: 'tipe-105-courtyard-2lt',
    title: 'Rumah Tropis Inner Courtyard Tipe 105 (2 Lantai, Lahan 8×15 m)',
    description: '3 kamar tidur, 2 kamar mandi, taman dalam (courtyard) di sisi kanan tengah untuk ventilasi silang.',
    json: {
      schemaVersion: 'HouseSceneV1',
      app: 'froyek-3d',
      kind: 'house_scene',
      version: 1,
      meta: {
        projectName: 'Rumah Tropis Courtyard 2 Lantai',
        location: 'Bandung',
        revision: 1,
        modelVersion: 1,
        budgetTargetRp: 550000000,
      },
      site: {
        landWidthM: 8,
        landDepthM: 15,
        roadDirection: 0,
        setbackFrontM: 3,
        kdbLimit: 0.6,
      },
      rooms: [
        { id: 'r0-teras', name: 'Teras Tropis', fungsi: 'teras', level: 0, polygon: [{ x: 0, z: 0 }, { x: 4.6, z: 0 }, { x: 4.6, z: 1.4 }, { x: 0, z: 1.4 }] },
        { id: 'r0-carport', name: 'Carport', fungsi: 'carport', level: 0, polygon: [{ x: 4.6, z: 0 }, { x: 7.6, z: 0 }, { x: 7.6, z: 4.0 }, { x: 4.6, z: 4.0 }] },
        { id: 'r0-keluarga', name: 'R. Keluarga Menghadap Taman', fungsi: 'ruang_keluarga', level: 0, polygon: [{ x: 0, z: 1.4 }, { x: 4.6, z: 1.4 }, { x: 4.6, z: 6.6 }, { x: 0, z: 6.6 }] },
        { id: 'r0-km1', name: 'Kamar Mandi Bawah', fungsi: 'kamar_mandi', level: 0, polygon: [{ x: 0, z: 6.6 }, { x: 1.5, z: 6.6 }, { x: 1.5, z: 9.4 }, { x: 0, z: 9.4 }] },
        { id: 'r0-dapur', name: 'Dapur & Makan Taman', fungsi: 'dapur', level: 0, polygon: [{ x: 1.5, z: 6.6 }, { x: 3.5, z: 6.6 }, { x: 3.5, z: 9.4 }, { x: 1.5, z: 9.4 }] },
        { id: 'r0-kt1', name: 'Kamar Tamu Taman', fungsi: 'kamar_tidur', level: 0, polygon: [{ x: 3.5, z: 6.6 }, { x: 7.6, z: 6.6 }, { x: 7.6, z: 9.4 }, { x: 3.5, z: 9.4 }] },
        { id: 'r1-ku', name: 'Kamar Utama Lt.2', fungsi: 'kamar_utama', level: 1, polygon: [{ x: 0, z: 0 }, { x: 7.6, z: 0 }, { x: 7.6, z: 3.4 }, { x: 0, z: 3.4 }] },
        { id: 'r1-hall', name: 'Lounge Atas', fungsi: 'ruang_keluarga', level: 1, polygon: [{ x: 0, z: 3.4 }, { x: 4.6, z: 3.4 }, { x: 4.6, z: 5.8 }, { x: 0, z: 5.8 }] },
        { id: 'r1-km2', name: 'Kamar Mandi Atas', fungsi: 'kamar_mandi', level: 1, polygon: [{ x: 0, z: 5.8 }, { x: 1.8, z: 5.8 }, { x: 1.8, z: 8.6 }, { x: 0, z: 8.6 }] },
        { id: 'r1-kt2', name: 'Kamar Tidur Anak', fungsi: 'kamar_tidur', level: 1, polygon: [{ x: 1.8, z: 5.8 }, { x: 4.6, z: 5.8 }, { x: 4.6, z: 8.6 }, { x: 1.8, z: 8.6 }] },
      ],
      stairs: [
        { id: 'stair-1', fromLevel: 0, toLevel: 1, shape: 'L', xM: 1.2, zM: 4.6, widthM: 0.95, lengthM: 3.3, rotationDeg: 0 },
      ],
      roof: { type: 'limasan', pitchDeg: 28, overhangM: 0.65 },
      facade: { style: 'tropis', palette: 'krem-terakota', canopy: true, balcony: true, secondarySkin: true, fence: true, carport: 'terbuka' },
      spec: { finishing: 'menengah', soil: 'sedang', ceilingHeightM: 3.2 },
    },
  },
  {
    id: 'tipe-85-hook-sandar',
    title: 'Rumah Sudut Hook Modern Atap Sandar (1 Lantai + Ruang Kerja, Lahan 10×14 m)',
    description: '2 kamar tidur + 1 ruang kerja WFH, atap sandar kontemporer, palet hijau tropis.',
    json: {
      schemaVersion: 'HouseSceneV1',
      app: 'froyek-3d',
      kind: 'house_scene',
      version: 1,
      meta: {
        projectName: 'Rumah Hook Kontemporer Atap Sandar',
        location: 'Surabaya',
        revision: 1,
        modelVersion: 1,
        budgetTargetRp: 420000000,
      },
      site: {
        landWidthM: 10,
        landDepthM: 14,
        roadDirection: 0,
        setbackFrontM: 3,
        kdbLimit: 0.6,
      },
      rooms: [
        { id: 'rh-teras', name: 'Teras Lebar', fungsi: 'teras', level: 0, polygon: [{ x: 0, z: 0 }, { x: 5.4, z: 0 }, { x: 5.4, z: 1.5 }, { x: 0, z: 1.5 }] },
        { id: 'rh-carport', name: 'Carport', fungsi: 'carport', level: 0, polygon: [{ x: 5.4, z: 0 }, { x: 9.0, z: 0 }, { x: 9.0, z: 4.3 }, { x: 5.4, z: 4.3 }] },
        { id: 'rh-tamu', name: 'R. Keluarga & Makan', fungsi: 'ruang_keluarga', level: 0, polygon: [{ x: 0, z: 1.5 }, { x: 5.4, z: 1.5 }, { x: 5.4, z: 6.2 }, { x: 0, z: 6.2 }] },
        { id: 'rh-kerja', name: 'Ruang Kerja Hook', fungsi: 'kerja', level: 0, polygon: [{ x: 5.4, z: 4.3 }, { x: 9.0, z: 4.3 }, { x: 9.0, z: 6.2 }, { x: 5.4, z: 6.2 }] },
        { id: 'rh-koridor', name: 'Koridor Privat', fungsi: 'koridor', level: 0, polygon: [{ x: 3.8, z: 6.2 }, { x: 6.6, z: 6.2 }, { x: 6.6, z: 7.2 }, { x: 3.8, z: 7.2 }] },
        { id: 'rh-km', name: 'Kamar Mandi', fungsi: 'kamar_mandi', level: 0, polygon: [{ x: 0, z: 6.2 }, { x: 1.6, z: 6.2 }, { x: 1.6, z: 9.2 }, { x: 0, z: 9.2 }] },
        { id: 'rh-dapur', name: 'Dapur Bersih', fungsi: 'dapur', level: 0, polygon: [{ x: 1.6, z: 6.2 }, { x: 3.8, z: 6.2 }, { x: 3.8, z: 9.2 }, { x: 1.6, z: 9.2 }] },
        { id: 'rh-ku', name: 'Kamar Utama', fungsi: 'kamar_utama', level: 0, polygon: [{ x: 3.8, z: 7.2 }, { x: 6.6, z: 7.2 }, { x: 6.6, z: 10.0 }, { x: 3.8, z: 10.0 }] },
        { id: 'rh-kt2', name: 'Kamar Anak', fungsi: 'kamar_tidur', level: 0, polygon: [{ x: 6.6, z: 6.2 }, { x: 9.0, z: 6.2 }, { x: 9.0, z: 9.8 }, { x: 6.6, z: 9.8 }] },
      ],
      roof: { type: 'sandar', pitchDeg: 14, overhangM: 0.6 },
      facade: { style: 'minimalis', palette: 'hijau-tropis', canopy: true, secondarySkin: true, fence: true, carport: 'terbuka' },
      spec: { finishing: 'menengah', soil: 'baik', ceilingHeightM: 3.3 },
    },
  },
];

export function getDesignSchemaPayload() {
  return {
    schemaVersion: HOUSE_SCENE_SCHEMA_VERSION,
    version: HOUSE_SCENE_VERSION,
    units: 'meter (Y-up right-handed; Z=0 adalah garis sempadan bangunan depan menghadap jalan -Z)',
    defaults: {
      kdbLimit: DEFAULT_SITE_KDB_LIMIT,
      setbackFrontM: DEFAULT_SITE_SETBACK_FRONT_M,
      location: '',
    },
    enums: {
      roomFunctions: ROOM_FUNCTIONS,
      roofTypes: ROOF_TYPES,
      facadeStyles: ['minimalis', 'tropis', 'skandinavia', 'klasik_modern', 'industrial'],
      palettes: ['putih-kayu', 'krem-terakota', 'hijau-tropis', 'abu-beton', 'putih-klasik', 'gelap-modern'],
      floorMaterials: FLOOR_MATERIALS,
      wallMaterials: WALL_MATERIALS,
      roofMaterials: ROOF_MATERIALS,
      openingKinds: OPENING_KINDS,
      furnitureKinds: ARCH_FURNITURE_KINDS,
    },
    architecturalRules: [
      '1. Ruang pada lantai yang sama TIDAK BOLEH tumpang tindih (overlap > 0,02 m² ditolak).',
      '2. Tapak ruang tertutup lantai dasar (level=0, di luar carport terbuka) tidak boleh melebihi site.landWidthM * site.landDepthM * site.kdbLimit (default kdbLimit=0,60; perubahan di luar default menghasilkan peringatan regulasi).',
      '3. Kedalaman bangunan tidak boleh melebihi landDepthM - setbackFrontM - 1,0 m sempadan belakang (default setbackFrontM=3,0 m; perubahan di luar default menghasilkan peringatan regulasi).',
      '4. Luas minimum: kamar_utama >= 7,5 m² (lebar >= 2,4 m), kamar_tidur >= 5,8 m² (lebar >= 2,0 m), kamar_mandi >= 2,1 m² (lebar >= 1,15 m), dapur >= 3,2 m², ruang_keluarga >= 6,5 m².',
      '5. Semua ruang harus terhubung dengan ruang sirkulasi/keluarga tanpa harus melewati kamar_utama atau kamar_tidur.',
      '6. Setiap kamar_utama dan kamar_tidur wajib memiliki minimal satu sisi luar (atau menghadap courtyard terbuka) agar mendapat jendela cahaya & ventilasi alami.',
      '7. Rumah > 1 lantai wajib memiliki tangga (stairs[]) dengan widthM >= 0,85 m dan lengthM >= 2,1 m.',
      '8. Field opsional levels[], archWalls[], openings[], columns[], dan furniture[] divalidasi dengan skema ketat; cukup kirim rooms[] bila ingin aplikasi menurunkan geometri dinding/bukaan/furnitur secara otomatis.',
      '9. meta.location bersifat opsional (tanpa default kota tertentu); isi hanya jika kota/kabupaten proyek disebutkan pengguna.',
      '10. AI HANYA mengirim data JSON deklaratif; JANGAN mengirim kode JavaScript/Three.js dan JANGAN mengarang harga satuan RAB.',
    ],
    sampleMinimalValidDesign: MCP_EXAMPLE_DESIGNS[0].json,
  };
}

/**
 * Menghasilkan teks instruksi lengkap siap salin ("Salin instruksi untuk AI") untuk Claude / Gemini / ChatGPT
 * ketika pengguna memakai halaman cadangan "Impor JSON" tanpa konektor MCP.
 */
export function buildAiPromptInstructionText(): string {
  const schemaInfo = getDesignSchemaPayload();
  return `Kamu adalah arsitek rumah tinggal Indonesia. Susun SATU objek JSON murni (tanpa markdown penjelasan panjang, tanpa kode program) dengan format "${HOUSE_SCENE_SCHEMA_VERSION}" untuk diimpor ke Froyek 3D Studio (https://3d.froyek.com).

ATURAN WAJIB GEOMETRI & ARSITEKTUR:
${schemaInfo.architecturalRules.join('\n')}

ENUM VALID:
- fungsi ruang: ${ROOM_FUNCTIONS.join(', ')}
- jenis atap (roof.type): ${ROOF_TYPES.join(', ')}
- gaya fasad (facade.style): minimalis, tropis, skandinavia, klasik_modern, industrial
- palet warna (facade.palette): putih-kayu, krem-terakota, hijau-tropis, abu-beton, putih-klasik, gelap-modern

CONTOH JSON VALID (Rumah Tipe 45 1 Lantai di Lahan 7×13 m):
${JSON.stringify(MCP_EXAMPLE_DESIGNS[0].json, null, 2)}

Sekarang buatkan JSON "${HOUSE_SCENE_SCHEMA_VERSION}" yang valid sesuai kebutuhan rumah saya berikut:
[TULIS KEBUTUHAN LAHAN, JUMLAH LANTAI, & RUANG ANDA DI SINI]`;
}
