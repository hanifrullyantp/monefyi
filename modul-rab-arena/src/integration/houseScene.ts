import { z } from "zod";
import { regionIndexFor } from "../data/config";
import { defaultFacade, defaultSpec, paletteFor, resolveSpec, SPEC_ORDER } from "../data/spec";
import type {
  BuildingModel,
  FacadeSpec,
  FootprintShape,
  FurnitureItem,
  Level,
  Opening,
  OpeningType,
  Project,
  Pt,
  RabResult,
  Room,
  SpecGroupKey,
  SpecLevel,
  SpecState,
} from "../data/types";
import { generateFurnitureForLayout } from "../architecture/furniture";
import { extractWallSegments } from "../architecture/wallsAndOpenings";
import { generateLayout } from "../geometry/layout";
import { boundingBox, polygonArea, polygonEdges, round2, sharedEdgeLength, type Polygon } from "../geometry/polygon";
import { buildStructuralGraph } from "../structural";
import { synthesizeMep } from "../mep";

export const HOUSE_SCENE_VERSION = 1 as const;
export const MAX_ENGINEERING_GRAPH_ELEMENTS = 4096;

export const ROOM_FUNCTIONS = [
  "kamar_utama",
  "kamar_tidur",
  "kamar_mandi",
  "dapur",
  "ruang_tamu",
  "ruang_makan",
  "ruang_keluarga",
  "teras",
  "carport",
  "cuci",
  "gudang",
  "tangga",
  "koridor",
  "kerja",
] as const;
export const ARCH_ROOM_FUNCTIONS = ROOM_FUNCTIONS;
export type ArchRoomFunction = (typeof ROOM_FUNCTIONS)[number];
export const WALL_ENCLOSURES = ["closed", "half", "open"] as const;
export type WallEnclosure = (typeof WALL_ENCLOSURES)[number];

export const FLOOR_MATERIALS = [
  "keramik",
  "granit",
  "parket_kayu",
  "beton_ekspos",
  "batu_alam",
] as const;
export type ArchFloorMaterial = (typeof FLOOR_MATERIALS)[number];

export const WALL_MATERIALS = [
  "plester_cat",
  "bata_ekspos",
  "batu_alam",
  "beton_ekspos",
  "kayu_wpc",
] as const;
export type ArchWallMaterial = (typeof WALL_MATERIALS)[number];

export const OPENING_KINDS = [
  "pintu",
  "pintu_ganda",
  "pintu_geser",
  "jendela",
  "jendela_panjang",
  "kaca_mati",
  "bouvenlight",
] as const;
export type ArchOpeningKind = (typeof OPENING_KINDS)[number];

export const ARCH_FURNITURE_KINDS = [
  "sofa_3",
  "meja_tamu",
  "meja_makan_4",
  "meja_makan_6",
  "kasur_queen",
  "kasur_single",
  "lemari_pakaian",
  "meja_kerja",
  "kloset",
  "wastafel_km",
  "shower_screen",
  "kitchen_set_i",
  "kitchen_set_l",
  "kulkas_2p",
  "mobil_mpv",
  "pohon_tropis",
  "tanaman_pot",
] as const;
export type ArchFurnitureKind = (typeof ARCH_FURNITURE_KINDS)[number];

export const pt2dSchema = z.object({
  x: z.number().finite(),
  z: z.number().finite(),
});
export type Pt2D = z.infer<typeof pt2dSchema>;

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
  zone: z.enum(["depan", "tengah", "belakang"]).optional(),
  floorMaterial: z.enum(FLOOR_MATERIALS).default("keramik"),
  /** Opsional agar round-trip scene lama tetap valid; warna belum dirender oleh RAB. */
  wallColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#F5F2EB"),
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
  color: z.string().default("#F4F1EA"),
  material: z.enum(WALL_MATERIALS).default("plester_cat"),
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
  swing: z.enum(["left", "right", "sliding", "fixed"]).default("left"),
  frameColor: z.string().default("#3A2E26"),
  roomIds: z.array(z.string()).optional(),
  toExterior: z.boolean().optional(),
  isEntry: z.boolean().optional(),
});
export type ArchOpening = z.infer<typeof archOpeningSchema>;

export const archStairSchema = z.object({
  id: z.string().min(1),
  fromLevel: z.number().int().min(0).max(4),
  toLevel: z.number().int().min(1).max(5),
  shape: z.enum(["lurus", "L", "U"]).default("lurus"),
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
  style: z.enum(["struktural", "dekoratif"]).default("struktural"),
});
export type ArchColumn = z.infer<typeof archColumnSchema>;

export const archRoofSchema = z.object({
  type: z.enum(["pelana", "perisai", "limasan", "datar"]).default("pelana"),
  pitchDeg: z.number().min(0).max(55).default(28),
  overhangM: z.number().min(0).max(2).default(0.6),
  material: z.enum(["genteng_beton", "genteng_keramik", "metal_pasir", "dak_beton"]).default("genteng_beton"),
  color: z.string().default("#5A463C"),
});
export type ArchRoof = z.infer<typeof archRoofSchema>;

export const archFacadeSchema = z.object({
  style: z.enum(["minimalis", "tropis", "skandinavia", "klasik_modern", "industrial"]).default("minimalis"),
  cantilever: z.number().min(0).max(2).default(0),
  splitLevel: z.boolean().default(false),
  roofType: z.enum(["pelana", "perisai", "limasan", "datar"]).default("pelana"),
  roofPitch: z.number().min(0).max(55).default(28),
  overhang: z.number().min(0).max(2).default(0.6),
  canopy: z.boolean().default(true),
  windows: z.enum(["standar", "panjang", "kaca_mati"]).default("standar"),
  louvre: z.boolean().default(false),
  columns: z.number().int().min(0).max(8).default(2),
  secondarySkin: z.boolean().default(false),
  balcony: z.boolean().default(false),
  carport: z.enum(["tidak", "terbuka", "tertutup"]).default("terbuka"),
  fence: z.boolean().default(false),
  accentWall: z.boolean().default(true),
  planter: z.boolean().default(true),
  frontStairs: z.boolean().default(true),
  palette: z.string().default("putih-kayu"),
});
export type ArchFacade = z.infer<typeof archFacadeSchema>;

const finite = z.number().finite();
const engineeringPointSchema = z.object({ x: finite, z: finite }).passthrough();
const engineeringElementSchema = z.object({ id: z.string().min(1) }).passthrough();
const structuralFoundationSchema = engineeringElementSchema.extend({ level: z.number().int().min(0).max(5), start: engineeringPointSchema, end: engineeringPointSchema, topWidth: finite, bottomWidth: finite, height: finite, aanstamping: finite, sand: finite, depth: finite, elevationZ: finite.optional() });
const structuralBeamSchema = engineeringElementSchema.extend({ level: z.number().int().min(0).max(5), start: engineeringPointSchema, end: engineeringPointSchema, width: finite, depth: finite, elevationZ: finite });
const structuralSlabSchema = engineeringElementSchema.extend({ level: z.number().int().min(0).max(5), thickness: finite, drop: finite, polygon: z.array(engineeringPointSchema).min(3).max(32), area: finite, elevationZ: finite });
const structuralRoofTrussSchema = engineeringElementSchema.extend({ level: z.number().int().min(0).max(5), start: engineeringPointSchema, end: engineeringPointSchema, spacing: finite, elevationZ: finite });
const structuralRebarSchema = engineeringElementSchema.extend({ elementIds: z.array(z.string().min(1)).max(MAX_ENGINEERING_GRAPH_ELEMENTS), coverMm: finite, totalWeightKg: finite, twelveMeterBars: finite, notation: z.string() });
const structuralAxisSchema = z.object({ id: z.string().min(1), coordinate: finite, spans: z.array(finite).max(128), total: finite }).passthrough();
const structuralGraphSchema = z.object({
  version: z.literal("StructuralGraphV1"),
  modelId: z.string().min(1),
  disclaimer: z.string().min(1),
  axesX: z.array(structuralAxisSchema).max(128),
  axesZ: z.array(structuralAxisSchema).max(128),
  columns: z.array(engineeringElementSchema.extend({ level: z.number().int().min(0).max(5), position: engineeringPointSchema, width: finite, depth: finite, height: finite, elevationZ: finite })).max(MAX_ENGINEERING_GRAPH_ELEMENTS),
  foundations: z.array(structuralFoundationSchema).max(MAX_ENGINEERING_GRAPH_ELEMENTS),
  beams: z.array(structuralBeamSchema).max(MAX_ENGINEERING_GRAPH_ELEMENTS),
  slabs: z.array(structuralSlabSchema).max(MAX_ENGINEERING_GRAPH_ELEMENTS),
  roofTrusses: z.array(structuralRoofTrussSchema).max(MAX_ENGINEERING_GRAPH_ELEMENTS),
  rebarSchedules: z.array(structuralRebarSchema).max(MAX_ENGINEERING_GRAPH_ELEMENTS),
  wallSource: z.enum(["provided", "derived_from_rooms", "derived_from_footprint"]).default("provided"),
  wallCountsByLevel: z.array(z.number().int().nonnegative()).max(6).default([]),
  reconciliation: z.object({
    columns: z.unknown(), kolomPraktis: z.unknown(), sloof: z.unknown(), stripBatuKali: z.unknown(), footplat: z.unknown(),
    foundations: z.unknown(), beams: z.unknown(), ringBalok: z.unknown(), slabs: z.unknown(), total: z.unknown(),
  }).passthrough(),
}).passthrough();

const mepPointSchema = z.object({ x: finite, z: finite }).passthrough();
const mepElementSchema = z.object({ id: z.string().min(1) }).passthrough();
const mepGraphSchema = z.object({
  version: z.literal("MepSystemGraphV1"),
  seed: finite,
  electrical: z.object({
    lighting: z.array(mepElementSchema.extend({ level: z.number().int().min(0).max(5), x: finite, z: finite, lumen: finite, watt: finite })).max(MAX_ENGINEERING_GRAPH_ELEMENTS),
    switches: z.array(mepElementSchema.extend({ level: z.number().int().min(0).max(5), x: finite, z: finite })).max(MAX_ENGINEERING_GRAPH_ELEMENTS),
    outlets: z.array(mepElementSchema.extend({ level: z.number().int().min(0).max(5), x: finite, z: finite, watt: finite })).max(MAX_ENGINEERING_GRAPH_ELEMENTS),
    panels: z.array(mepElementSchema.extend({ level: z.number().int().min(0).max(5), x: finite, z: finite })).max(128),
    circuits: z.array(mepElementSchema).max(512),
    luxSummary: z.array(z.object({ roomId: z.string().min(1), roomName: z.string().min(1), level: z.number().int().min(0).max(5), areaM2: finite, targetLux: finite, achievedLux: finite, requiredLumens: finite, installedLumens: finite, ok: z.boolean() }).passthrough()).max(512),
    totalVa: finite, recommendedVa: finite, cableBranchM: finite, feederM: finite, conduitM: finite, pointCount: finite,
  }).passthrough(),
  plumbing: z.object({
    fixtures: z.array(mepElementSchema.extend({ level: z.number().int().min(0).max(5), x: finite, z: finite })).max(MAX_ENGINEERING_GRAPH_ELEMENTS),
    pipes: z.array(mepElementSchema.extend({ level: z.number().int().min(0).max(5), lengthM: finite, points: z.array(mepPointSchema).max(256) })).max(MAX_ENGINEERING_GRAPH_ELEMENTS),
  }).passthrough(),
  hvac: z.object({
    acUnits: z.array(mepElementSchema).max(512), exhaustFans: z.array(mepElementSchema).max(512),
  }).passthrough(),
  lighting: z.array(mepElementSchema).max(MAX_ENGINEERING_GRAPH_ELEMENTS),
  switches: z.array(mepElementSchema).max(MAX_ENGINEERING_GRAPH_ELEMENTS),
  outlets: z.array(mepElementSchema).max(MAX_ENGINEERING_GRAPH_ELEMENTS),
  panels: z.array(mepElementSchema).max(128),
  circuits: z.array(mepElementSchema).max(512),
  takeoff: z.object({ lines: z.array(z.object({ code: z.string().min(1), name: z.string().min(1), unit: z.string().min(1), qty: finite, category: z.string().min(1), boqWorkItemId: z.string().min(1), includedInExistingItem: z.boolean(), formula: z.string().min(1) }).passthrough()).max(2048), electricalPointCount: finite, waterPointCount: finite, totalNewItems: finite, variables: z.record(z.string(), finite) }).passthrough(),
}).passthrough();

export type MepSystemGraphV1 = z.infer<typeof mepGraphSchema>;
export type StructuralGraphPayloadV1 = z.infer<typeof structuralGraphSchema>;
export const structuralGraphV1Schema = structuralGraphSchema;
export const mepSystemGraphV1Schema = mepGraphSchema;

export const archMaterialsSchema = z.object({
  paletteId: z.string().min(1),
  exteriorWall: z.enum(WALL_MATERIALS).default("plester_cat"),
  exteriorWallColor: z.string().min(1),
  interiorWallColor: z.string().min(1),
  defaultFloor: z.enum(FLOOR_MATERIALS).default("keramik"),
  wetFloor: z.enum(FLOOR_MATERIALS).default("keramik"),
  roofMaterial: z.enum(["genteng_beton", "genteng_keramik", "metal_pasir", "dak_beton"]).default("genteng_beton"),
  roofColor: z.string().min(1),
  frameColor: z.string().min(1),
  accentColor: z.string().min(1),
});
export type ArchMaterials = z.infer<typeof archMaterialsSchema>;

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
  color: z.string().default("#C9A97A"),
  cabinetSpec: z
    .object({
      tiers: z
        .array(
          z.object({
            hM: z.number().positive(),
            door: z.enum(["sliding", "swing", "open", "flap_down"]).default("sliding"),
            doorCount: z.number().int().min(0).max(6).default(2),
            shelves: z.number().int().min(0).max(8).default(1),
            label: z.string().max(60).optional(),
          }),
        )
        .min(1)
        .max(8),
      bays: z.number().int().min(1).max(6).default(1),
      boardM: z.number().positive().max(0.2).default(0.018),
      plinthM: z.number().nonnegative().max(0.5).default(0.08),
      crownMolding: z.boolean().default(false),
      handleless: z.boolean().default(true),
      handleType: z.enum(["push", "bar", "knob", "j", "gola"]).optional(),
      doorColor: z.string().optional(),
      bodyColor: z.string().optional(),
      grainDirection: z.enum(["vertical", "horizontal", "none"]).default("vertical"),
      interiorColor: z.string().default("#F5F5F3"),
      accentBand: z
        .object({
          enabled: z.boolean().default(true),
          color: z.string().default("#C7CCD1"),
          yBottomM: z.number().nonnegative().optional(),
          heightM: z.number().positive().max(0.5).default(0.065),
          wrapSides: z.boolean().default(true),
          metalness: z.number().min(0).max(1).default(0.96),
          roughness: z.number().min(0).max(1).default(0.06),
        })
        .default({ enabled: true, color: "#C7CCD1", heightM: 0.065, wrapSides: true, metalness: 0.96, roughness: 0.06 }),
      shelfSupport: z.enum(["standard", "l_bracket_white"]).default("l_bracket_white"),
    })
    .optional(),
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

export const houseSceneV1Schema = z.object({
  schemaVersion: z.literal("HouseSceneV1"),
  app: z.literal("froyek-3d"),
  kind: z.literal("house_scene"),
  version: z.literal(HOUSE_SCENE_VERSION),
  meta: z.object({
    projectId: z.string().min(1),
    rabProjectId: z.string().optional(),
    plannerProjectId: z.string().optional(),
    estimationId: z.string().optional(),
    projectName: z.string().min(1),
    clientName: z.string().optional(),
    location: z.string().default("Yogyakarta"),
    createdAt: z.string(),
    updatedAt: z.string(),
    revision: z.number().int().min(1).default(1),
    modelVersion: z.number().int().min(1).default(1),
    geometryHash: z.string().regex(/^[0-9a-f]{16}$/),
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
  materials: archMaterialsSchema,
  furniture: z.array(archFurnitureSchema),
  spec: z.object({
    finishing: z.enum(["standar", "menengah", "premium"]).default("menengah"),
    foundation: z.enum(["batu_kali", "footplat", "cerucuk"]).default("batu_kali"),
    soil: z.enum(["baik", "sedang", "buruk"]).default("sedang"),
    ceilingHeightM: z.number().min(2).max(6).optional(),
    electricalPoints: z.number().int().nonnegative().optional(),
    waterPoints: z.number().int().nonnegative().optional(),
    carport: z.boolean().optional(),
    specGroups: z.record(z.string(), z.string()).optional(),
  }),
  rabSnapshot: rabSnapshotSchema.optional(),
  /** Hash geometri arsitektur saat graph dihitung; graph tidak ikut computeGeometryHash. */
  sourceGeometryHash: z.string().regex(/^[0-9a-f]{16}$/).optional(),
  structural: structuralGraphSchema.optional(),
  mep: mepGraphSchema.optional(),
  engineeringOmitted: z.object({ structural: z.boolean().optional(), mep: z.boolean().optional() }).optional(),
  interiorData: z.unknown().optional(),
});
export type HouseSceneV1 = z.infer<typeof houseSceneV1Schema>;

/** Graph internal uses x/y for plan coordinates; the wire contract uses x/z. */
function toCanonicalEngineeringCoordinates<T>(value: T): T {
  if (Array.isArray(value)) return value.map(toCanonicalEngineeringCoordinates) as T;
  if (!value || typeof value !== "object") return value;
  const record = value as Record<string, unknown>;
  if (typeof record.x === "number" && typeof record.y === "number" && record.z === undefined) {
    const { y, ...rest } = record;
    return { ...rest, z: y } as T;
  }
  return Object.fromEntries(Object.entries(record).map(([key, child]) => [key, toCanonicalEngineeringCoordinates(child)])) as T;
}

export const froyek3dReadyMessageSchema = z.object({
  type: z.literal("FROYEK_3D_READY"),
  nonce: z.string().min(1).optional(),
  sessionNonce: z.string().min(1).optional(),
  version: z.number().int().min(1).optional(),
  supportsArchitecture: z.boolean().optional(),
});

export const froyek3dInitMessageSchema = z.object({
  type: z.literal("FROYEK_3D_INIT"),
  scene: houseSceneV1Schema.optional(),
  payload: houseSceneV1Schema.optional(),
  rabSnapshot: rabSnapshotSchema.optional(),
  nonce: z.string().min(1).optional(),
  sessionNonce: z.string().min(1).optional(),
  readOnly: z.boolean().default(false),
});

export const froyek3dAckMessageSchema = z.object({
  type: z.literal("FROYEK_3D_ACK"),
  nonce: z.string().min(1).optional(),
  sessionNonce: z.string().min(1).optional(),
  revision: z.number().int().min(1).optional(),
  geometryHash: z.string().optional(),
  receivedType: z.string().optional(),
});

export const froyek3dSaveMessageSchema = z.object({
  type: z.literal("FROYEK_3D_SAVE"),
  scene: houseSceneV1Schema.optional(),
  payload: houseSceneV1Schema.optional(),
  nonce: z.string().min(1).optional(),
  sessionNonce: z.string().min(1).optional(),
  target: z.enum(["rab_project", "estimator_quotation", "both"]).default("rab_project"),
});

export const froyek3dErrorMessageSchema = z.object({
  type: z.literal("FROYEK_3D_ERROR"),
  code: z.string().optional(),
  message: z.string().min(1),
  nonce: z.string().min(1).optional(),
  sessionNonce: z.string().min(1).optional(),
});

export const froyek3dScenePatchMessageSchema = z.object({
  type: z.literal("FROYEK_3D_SCENE_PATCH"),
  scene: houseSceneV1Schema.optional(),
  payload: houseSceneV1Schema.optional(),
  revision: z.number().int().min(1).default(1),
  nonce: z.string().min(1).optional(),
  sessionNonce: z.string().min(1).optional(),
});

export const froyek3dRabSnapshotMessageSchema = z.object({
  type: z.literal("FROYEK_3D_RAB_SNAPSHOT"),
  rabSnapshot: rabSnapshotSchema,
  revision: z.number().int().min(1).default(1),
  nonce: z.string().min(1).optional(),
  sessionNonce: z.string().min(1).optional(),
});

export const froyekBridgeMessageSchema = z
  .discriminatedUnion("type", [
    froyek3dReadyMessageSchema,
    froyek3dInitMessageSchema,
    froyek3dAckMessageSchema,
    froyek3dSaveMessageSchema,
    froyek3dErrorMessageSchema,
    froyek3dScenePatchMessageSchema,
    froyek3dRabSnapshotMessageSchema,
  ])
  .superRefine((msg, ctx) => {
    if (
      (msg.type === "FROYEK_3D_INIT" || msg.type === "FROYEK_3D_SAVE" || msg.type === "FROYEK_3D_SCENE_PATCH") &&
      !msg.scene &&
      !msg.payload
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["scene"],
        message: "Field scene atau payload wajib berisi HouseSceneV1.",
      });
    }
  });
export type FroyekBridgeMessage = z.infer<typeof froyekBridgeMessageSchema>;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const round4 = (value: number) => Math.round(value * 10000) / 10000;

/** Payload kanonik memakai x/z; graph RAB internal memakai x/y denah. */
function buildEngineeringGraphs(
  model: BuildingModel,
  geometryHash: string,
  resolvedRooms: readonly Room[],
  site: Pick<HouseSceneV1["site"], "landWidthM" | "landDepthM">,
): Pick<HouseSceneV1, "sourceGeometryHash" | "structural" | "mep"> {
  const structural = toCanonicalEngineeringCoordinates(buildStructuralGraph(model)) as unknown as StructuralGraphPayloadV1;
  const technicalWalls = model.walls?.length ? model.walls : extractWallSegments(resolvedRooms, model.levels);
  const mep = toCanonicalEngineeringCoordinates(synthesizeMep({
    // Legacy projects can persist an empty rooms array while the canonical scene
    // already derives the same layout through generateLayout(model).
    rooms: resolvedRooms,
    levels: model.levels,
    // Seed/legacy projects may omit walls; technical graph placement still needs them.
    walls: technicalWalls,
    openings: model.openings,
    furniture: model.furniture,
    gardens: model.gardens,
    landWidthM: site.landWidthM,
    landDepthM: site.landDepthM,
    footprint: model.levels[0]?.footprint.points,
    seed: 1,
  }));
  return {
    sourceGeometryHash: geometryHash,
    structural,
    mep: { ...mep, version: "MepSystemGraphV1" },
  } as unknown as Pick<HouseSceneV1, "sourceGeometryHash" | "structural" | "mep">;
}

export function isEngineeringStale(scene: Pick<HouseSceneV1, "meta" | "sourceGeometryHash">): boolean {
  return Boolean(scene.sourceGeometryHash && scene.sourceGeometryHash !== scene.meta.geometryHash);
}

export function omitEngineeringGraphs<T extends HouseSceneV1>(scene: T, omitted: { structural?: boolean; mep?: boolean } = {}): T {
  const next = { ...scene, engineeringOmitted: { ...omitted } } as T;
  if (omitted.structural) delete (next as HouseSceneV1).structural;
  if (omitted.mep) delete (next as HouseSceneV1).mep;
  return next;
}

const FURNITURE_KIND_MAP: Record<string, ArchFurnitureKind> = {
  sofa: "sofa_3",
  sofa_3: "sofa_3",
  meja_tamu: "meja_tamu",
  meja_makan: "meja_makan_4",
  meja_makan_4: "meja_makan_4",
  meja_makan_6: "meja_makan_6",
  kasur_queen: "kasur_queen",
  kasur_king: "kasur_queen",
  kasur_single: "kasur_single",
  lemari: "lemari_pakaian",
  lemari_pakaian: "lemari_pakaian",
  meja_kerja: "meja_kerja",
  kursi: "meja_kerja",
  kloset: "kloset",
  wastafel: "wastafel_km",
  wastafel_km: "wastafel_km",
  shower: "shower_screen",
  shower_screen: "shower_screen",
  bak_mandi: "shower_screen",
  kitchen_set_i: "kitchen_set_i",
  kitchen_set_l: "kitchen_set_l",
  kulkas: "kulkas_2p",
  kulkas_2p: "kulkas_2p",
  mobil: "mobil_mpv",
  mobil_mpv: "mobil_mpv",
  pohon: "pohon_tropis",
  pohon_tropis: "pohon_tropis",
  tanaman: "tanaman_pot",
  tanaman_pot: "tanaman_pot",
  paving: "tanaman_pot",
};

const FURNITURE_LABELS: Record<ArchFurnitureKind, string> = {
  sofa_3: "Sofa 3 Dudukan",
  meja_tamu: "Meja Tamu",
  meja_makan_4: "Meja Makan 4 Kursi",
  meja_makan_6: "Meja Makan 6 Kursi",
  kasur_queen: "Kasur Queen",
  kasur_single: "Kasur Single",
  lemari_pakaian: "Lemari Pakaian",
  meja_kerja: "Meja Kerja",
  kloset: "Kloset",
  wastafel_km: "Wastafel",
  shower_screen: "Shower Screen",
  kitchen_set_i: "Kitchen Set I",
  kitchen_set_l: "Kitchen Set L",
  kulkas_2p: "Kulkas 2 Pintu",
  mobil_mpv: "Mobil MPV",
  pohon_tropis: "Pohon Tropis",
  tanaman_pot: "Tanaman Pot",
};

const FURNITURE_HEIGHT_M: Record<ArchFurnitureKind, number> = {
  sofa_3: 0.82,
  meja_tamu: 0.42,
  meja_makan_4: 0.75,
  meja_makan_6: 0.75,
  kasur_queen: 0.55,
  kasur_single: 0.55,
  lemari_pakaian: 2.0,
  meja_kerja: 0.75,
  kloset: 0.78,
  wastafel_km: 0.85,
  shower_screen: 2.0,
  kitchen_set_i: 0.88,
  kitchen_set_l: 0.88,
  kulkas_2p: 1.75,
  mobil_mpv: 1.65,
  pohon_tropis: 2.6,
  tanaman_pot: 0.85,
};

const FURNITURE_COLORS: Partial<Record<ArchFurnitureKind, string>> = {
  sofa_3: "#62736D",
  mobil_mpv: "#64748B",
  pohon_tropis: "#3F7D4C",
  tanaman_pot: "#4D8B55",
  kloset: "#F8FAFC",
  wastafel_km: "#F8FAFC",
  shower_screen: "#BAE6FD",
  kulkas_2p: "#CBD5E1",
};

/** Peta `kind` furnitur dari Fase 1 ke enum aman `ARCH_FURNITURE_KINDS` Intero 3D. */
export function mapFurnitureKind(kind: string): ArchFurnitureKind {
  return FURNITURE_KIND_MAP[kind] ?? "meja_tamu";
}

/** Nama berkas ekspor standar `<slug>.froyek3d.json` yang didukung `3d-intero-app`. */
export function houseSceneFilename(project: Pick<Project, "name">): string {
  const slug = project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "proyek";
  return `${slug}.froyek3d.json`;
}

function normalizeRoadDirection(deg?: number): 0 | 90 | 180 | 270 {
  if (deg === 90 || deg === 180 || deg === 270) return deg;
  const normalized = ((Math.round((deg ?? 0) / 90) * 90) % 360 + 360) % 360;
  if (normalized === 90 || normalized === 180 || normalized === 270) return normalized;
  return 0;
}

function overlapOnEdge(a1: Pt, a2: Pt, b1: Pt, b2: Pt, tol = 0.08): { a: Pt; b: Pt; length: number } | null {
  const dx = a2.x - a1.x;
  const dy = a2.y - a1.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return null;
  const ux = dx / len;
  const uy = dy / len;
  const off = (p: Pt) => Math.abs((p.x - a1.x) * uy - (p.y - a1.y) * ux);
  if (off(b1) > tol || off(b2) > tol) return null;
  const proj = (p: Pt) => (p.x - a1.x) * ux + (p.y - a1.y) * uy;
  const lo = Math.max(0, Math.min(proj(b1), proj(b2)));
  const hi = Math.min(len, Math.max(proj(b1), proj(b2)));
  if (hi - lo < 0.05) return null;
  return {
    a: { x: a1.x + ux * lo, y: a1.y + uy * lo },
    b: { x: a1.x + ux * hi, y: a1.y + uy * hi },
    length: hi - lo,
  };
}

function buildArchWalls(
  levels: ArchLevel[],
  rooms: Room[],
  exteriorWallColor: string,
  interiorWallColor: string,
): ArchWall[] {
  const walls: ArchWall[] = [];

  for (const level of levels) {
    const fp2d: Polygon = level.footprint.map((p) => ({ x: p.x, y: p.z }));
    const edges = polygonEdges(fp2d);
    edges.forEach((edge, idx) => {
      if (edge.length < 0.05) return;
      walls.push({
        id: `w-ext-${level.index}-${idx}`,
        level: level.index,
        start: { x: round4(edge.a.x), z: round4(edge.a.y) },
        end: { x: round4(edge.b.x), z: round4(edge.b.y) },
        thicknessM: 0.15,
        heightM: clamp(round4(level.heightM), 0.8, 6),
        interior: false,
        color: exteriorWallColor,
        material: "plester_cat",
        custom: false,
        ...(rooms.find((r) => r.level === level.index && r.wallEnclosure)?.wallEnclosure
          ? { wallEnclosure: rooms.find((r) => r.level === level.index && r.wallEnclosure)!.wallEnclosure }
          : {}),
      });
    });

    const levelRooms = rooms.filter((r) => r.level === level.index);
    const seen = new Set<string>();
    let intIdx = 0;
    for (let i = 0; i < levelRooms.length; i++) {
      for (let j = i + 1; j < levelRooms.length; j++) {
        const A = levelRooms[i];
        const B = levelRooms[j];
        if (sharedEdgeLength(A.polygon, B.polygon) < 0.35) continue;
        for (const ea of polygonEdges(A.polygon)) {
          for (const eb of polygonEdges(B.polygon)) {
            const ov = overlapOnEdge(ea.a, ea.b, eb.a, eb.b);
            if (!ov || ov.length < 0.35) continue;
            const key = `${ov.a.x.toFixed(2)},${ov.a.y.toFixed(2)}-${ov.b.x.toFixed(2)},${ov.b.y.toFixed(2)}`;
            const rev = `${ov.b.x.toFixed(2)},${ov.b.y.toFixed(2)}-${ov.a.x.toFixed(2)},${ov.a.y.toFixed(2)}`;
            if (seen.has(key) || seen.has(rev)) continue;
            seen.add(key);
            walls.push({
              id: `w-int-${level.index}-${intIdx++}`,
              level: level.index,
              start: { x: round4(ov.a.x), z: round4(ov.a.y) },
              end: { x: round4(ov.b.x), z: round4(ov.b.y) },
              thicknessM: 0.12,
              heightM: clamp(round4(level.heightM), 0.8, 6),
              interior: true,
              color: interiorWallColor,
              material: "plester_cat",
              custom: false,
            });
          }
        }
      }
    }
  }

  return walls;
}

function projectPointToWall(
  pt: { x: number; z: number },
  wall: ArchWall,
): { dist: number; t: number; len: number } {
  const dx = wall.end.x - wall.start.x;
  const dz = wall.end.z - wall.start.z;
  const len2 = dx * dx + dz * dz;
  if (len2 < 1e-8) return { dist: Infinity, t: 0.5, len: 0 };
  const len = Math.sqrt(len2);
  const rawT = ((pt.x - wall.start.x) * dx + (pt.z - wall.start.z) * dz) / len2;
  const segT = clamp(rawT, 0, 1);
  const clampedT = clamp(rawT, 0.02, 0.98);
  const px = wall.start.x + segT * dx;
  const pz = wall.start.z + segT * dz;
  return { dist: Math.hypot(pt.x - px, pt.z - pz), t: round4(clampedT), len };
}

function resolveOpeningKind(op: Opening, facade: FacadeSpec): ArchOpeningKind {
  if (op.kind === "kaca_mati") return "kaca_mati";
  if (op.kind === "pintu_ganda") return "pintu_ganda";
  if (op.kind === "jendela_panjang") return "jendela_panjang";
  if (op.type === "pintu_geser") return "pintu_geser";
  if (op.type === "bouvenlight") return "bouvenlight";
  if (op.type === "jendela" || op.kind === "jendela" || op.kind === "window") {
    if (facade.windows === "panjang") return "jendela_panjang";
    if (facade.windows === "kaca_mati") return "kaca_mati";
    return "jendela";
  }
  return "pintu";
}

function mapExplicitOpenings(
  modelOpenings: readonly Opening[],
  archWalls: readonly ArchWall[],
  facade: FacadeSpec,
  frameColor: string,
): ArchOpening[] {
  const result: ArchOpening[] = [];

  for (const op of modelOpenings) {
    const level = clamp(Math.round(op.level ?? 0), 0, 5);
    const seg = op.wallSegment ?? (op.a && op.b ? { x1: op.a.x, y1: op.a.y, x2: op.b.x, y2: op.b.y } : null);
    const levelWalls = archWalls.filter((w) => w.level === level);
    const candidates = levelWalls.length > 0 ? levelWalls : archWalls;
    if (!seg || candidates.length === 0) continue;

    const mid = { x: (seg.x1 + seg.x2) / 2, z: (seg.y1 + seg.y2) / 2 };
    const segLen = Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1);
    const segUx = segLen > 1e-6 ? (seg.x2 - seg.x1) / segLen : 1;
    const segUz = segLen > 1e-6 ? (seg.y2 - seg.y1) / segLen : 0;

    let bestWall = candidates[0];
    let bestScore = Infinity;
    let bestT = 0.5;

    for (const wall of candidates) {
      const proj = projectPointToWall(mid, wall);
      if (proj.len < 0.05) continue;
      const wUx = (wall.end.x - wall.start.x) / proj.len;
      const wUz = (wall.end.z - wall.start.z) / proj.len;
      const parallelPenalty = segLen > 1e-6 ? (1 - Math.abs(segUx * wUx + segUz * wUz)) * 0.5 : 0;
      const exteriorBias = op.toExterior !== undefined && op.toExterior === wall.interior ? 0.25 : 0;
      const score = proj.dist + parallelPenalty + exteriorBias;
      if (score < bestScore) {
        bestScore = score;
        bestWall = wall;
        bestT = proj.t;
      }
    }

    const kind = resolveOpeningKind(op, facade);
    const isWindow = kind === "jendela" || kind === "jendela_panjang" || kind === "kaca_mati" || kind === "bouvenlight";
    const defaultW = isWindow ? 1.1 : 0.9;
    const widthM = clamp(round4(Number.isFinite(op.width) && op.width > 0 ? op.width : segLen || defaultW), 0.35, 4.5);
    const defaultH =
      kind === "bouvenlight" ? 0.45 : kind === "jendela_panjang" ? 1.85 : kind === "jendela" || kind === "kaca_mati" ? 1.25 : 2.1;
    const heightM = clamp(round4(op.height && op.height > 0 ? op.height : defaultH), 0.35, 3.5);
    const sillM = kind === "bouvenlight" ? 1.85 : kind === "jendela" ? 0.88 : kind === "jendela_panjang" || kind === "kaca_mati" ? 0.35 : 0;
    const swing =
      kind === "pintu_geser"
        ? "sliding"
        : op.swing === "right"
          ? "right"
          : op.swing === "none" || isWindow
            ? "fixed"
            : "left";

    result.push({
      id: op.id,
      level,
      wallId: bestWall.id,
      kind,
      t: bestT,
      widthM,
      heightM,
      sillM,
      swing,
      frameColor,
      ...(op.roomIds?.length ? { roomIds: [...op.roomIds] } : {}),
      ...(op.toExterior !== undefined ? { toExterior: op.toExterior } : {}),
      ...(op.isEntry !== undefined ? { isEntry: op.isEntry } : {}),
    });
  }

  return result;
}

function synthesizeFallbackOpenings(
  archWalls: readonly ArchWall[],
  facade: FacadeSpec,
  frameColor: string,
): ArchOpening[] {
  const openings: ArchOpening[] = [];
  let seq = 1;

  const wallsByLevel = new Map<number, ArchWall[]>();
  for (const w of archWalls) {
    const list = wallsByLevel.get(w.level) ?? [];
    list.push(w);
    wallsByLevel.set(w.level, list);
  }

  for (const [level, walls] of wallsByLevel.entries()) {
    const extWalls = walls.filter((w) => !w.interior);
    const frontWall = extWalls.reduce<ArchWall | null>((best, w) => {
      if (!best) return w;
      const midZ = (w.start.z + w.end.z) / 2;
      const bestZ = (best.start.z + best.end.z) / 2;
      return midZ < bestZ ? w : best;
    }, null);

    for (const w of extWalls) {
      const len = Math.hypot(w.end.x - w.start.x, w.end.z - w.start.z);
      if (w === frontWall && level === 0) {
        openings.push({
          id: `op-auto-${seq++}`,
          level,
          wallId: w.id,
          kind: "pintu",
          t: 0.28,
          widthM: clamp(round4(Math.min(1.0, len * 0.25)), 0.35, 4.5),
          heightM: 2.1,
          sillM: 0,
          swing: "left",
          frameColor,
          toExterior: true,
          isEntry: true,
        });
        if (len > 3.2) {
          const wKind = facade.windows === "panjang" ? "jendela_panjang" : facade.windows === "kaca_mati" ? "kaca_mati" : "jendela";
          openings.push({
            id: `op-auto-${seq++}`,
            level,
            wallId: w.id,
            kind: wKind,
            t: 0.7,
            widthM: clamp(round4(Math.min(1.6, len * 0.3)), 0.35, 4.5),
            heightM: wKind === "jendela_panjang" ? 1.85 : 1.25,
            sillM: wKind === "jendela" ? 0.88 : 0.35,
            swing: "fixed",
            frameColor,
            toExterior: true,
          });
        }
      } else if (len >= 1.6) {
        const count = len > 5 ? 2 : 1;
        const wKind = facade.windows === "panjang" ? "jendela_panjang" : facade.windows === "kaca_mati" ? "kaca_mati" : "jendela";
        for (let k = 0; k < count; k++) {
          openings.push({
            id: `op-auto-${seq++}`,
            level,
            wallId: w.id,
            kind: wKind,
            t: round4((k + 1) / (count + 1)),
            widthM: clamp(round4(Math.min(1.3, (len / (count + 1)) * 0.55)), 0.35, 4.5),
            heightM: wKind === "jendela_panjang" ? 1.85 : 1.25,
            sillM: wKind === "jendela" ? 0.88 : 0.35,
            swing: "fixed",
            frameColor,
            toExterior: true,
          });
        }
      }
    }

    for (const w of walls.filter((wall) => wall.interior)) {
      const len = Math.hypot(w.end.x - w.start.x, w.end.z - w.start.z);
      if (len >= 1.2) {
        openings.push({
          id: `op-auto-${seq++}`,
          level,
          wallId: w.id,
          kind: "pintu",
          t: 0.5,
          widthM: clamp(round4(Math.min(0.9, len * 0.6)), 0.35, 4.5),
          heightM: 2.05,
          sillM: 0,
          swing: "left",
          frameColor,
          toExterior: false,
        });
      }
    }
  }

  return openings;
}

function buildStairs(levels: ArchLevel[], rooms: Room[]): ArchStair[] {
  if (levels.length <= 1) return [];
  const stairs: ArchStair[] = [];
  const maxFrom = Math.min(4, levels.length - 2);

  for (let fromLevel = 0; fromLevel <= maxFrom; fromLevel++) {
    const toLevel = fromLevel + 1;
    const stairRoom =
      rooms.find((r) => r.level === fromLevel && r.fungsi === "tangga") ??
      rooms.find((r) => r.fungsi === "tangga");

    if (stairRoom) {
      const box = boundingBox(stairRoom.polygon);
      stairs.push({
        id: `stair-${fromLevel + 1}`,
        fromLevel,
        toLevel,
        shape: Math.min(box.w, box.h) >= 1.8 ? "L" : "lurus",
        xM: round4(box.x + box.w / 2),
        zM: round4(box.y + box.h / 2),
        widthM: clamp(round4(Math.min(box.w, box.h)), 0.8, 2.2),
        lengthM: clamp(round4(Math.max(box.w, box.h)), 2.0, 6.0),
        rotationDeg: box.w > box.h ? 90 : 0,
      });
    } else {
      const fp2d: Polygon = levels[fromLevel].footprint.map((p) => ({ x: p.x, y: p.z }));
      const box = boundingBox(fp2d);
      stairs.push({
        id: `stair-${fromLevel + 1}`,
        fromLevel,
        toLevel,
        shape: "lurus",
        xM: round4(box.x + box.w * 0.65),
        zM: round4(box.y + box.h * 0.5),
        widthM: 1.0,
        lengthM: clamp(round4(Math.min(3.2, Math.max(2.0, box.h * 0.45))), 2.0, 6.0),
        rotationDeg: 0,
      });
    }
  }

  return stairs;
}

function mapFurniture(
  items: readonly FurnitureItem[],
  roomLevelMap: ReadonlyMap<string, number>,
): ArchFurniture[] {
  return items.map((item) => {
    const kind = mapFurnitureKind(item.kind);
    const wM = Math.max(0.1, round4(item.w));
    const dM = Math.max(0.1, round4(item.d));
    const level = clamp(Math.round(item.level ?? roomLevelMap.get(item.roomId) ?? 0), 0, 5);
    return {
      id: item.id,
      level,
      roomId: item.roomId || null,
      kind,
      label: FURNITURE_LABELS[kind],
      xM: round4(item.x + item.w / 2),
      yM: 0,
      zM: round4(item.y + item.d / 2),
      wM,
      hM: FURNITURE_HEIGHT_M[kind],
      dM,
      rotationDeg: Number.isFinite(item.rotation) ? round4(item.rotation) : 0,
      color: FURNITURE_COLORS[kind] ?? "#C9A97A",
    };
  });
}

function canonicalSortValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalSortValue);
  }
  if (value !== null && typeof value === "object") {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const entry = (value as Record<string, unknown>)[key];
      if (entry !== undefined) sorted[key] = canonicalSortValue(entry);
    }
    return sorted;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return round4(value);
  }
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
 * Menghitung hash deterministik 16-hex dari elemen geometri struktural
 * (`levels`, `rooms`, `openings`) memakai serialisasi JSON kanonik terurut kunci.
 * Tidak terpengaruh oleh perubahan furnitur dekoratif maupun warna cat/material.
 */
export function computeGeometryHash(input: {
  levels: Pick<ArchLevel, "index" | "elevationM" | "heightM" | "slabThicknessM" | "footprint">[];
  rooms: Pick<ArchRoom, "id" | "fungsi" | "level" | "polygon" | "wet">[];
  openings: Pick<ArchOpening, "id" | "level" | "wallId" | "kind" | "t" | "widthM" | "heightM" | "sillM">[];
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
  const hi = fnv1a32(canonical, 0x811c9dc5).toString(16).padStart(8, "0");
  const lo = fnv1a32(`${canonical.length}:${canonical}`, 0x9e3779b9).toString(16).padStart(8, "0");
  return `${hi}${lo}`;
}
export const computeHouseGeometryHash = computeGeometryHash;

function normalizeFacade(model: BuildingModel, facade?: FacadeSpec): ArchFacade {
  const base = facade ?? defaultFacade("minimalis", model.floors);
  return {
    ...base,
    cantilever: clamp(base.cantilever, 0, 2),
    roofPitch: clamp(base.roofPitch, 0, 55),
    overhang: clamp(base.overhang, 0, 2),
    columns: clamp(Math.round(base.columns), 0, 8),
  };
}

/**
 * Mengonversi hasil kalkulasi `RabResult` menjadi ringkasan read-only `RabSnapshot`
 * untuk ditampilkan di HUD Studio 3D tanpa mengekspos katalog harga satuan AHSP.
 */
export function rabResultToSnapshot(
  rab: RabResult,
  baselineTotalRp?: number,
  computedAt: string = new Date().toISOString(),
): RabSnapshot {
  const packages: Record<string, number> = {};
  for (const pkg of rab.packages) {
    packages[pkg.key] = pkg.amount;
  }
  const sumVol = (ids: string[]) =>
    rab.items
      .filter((it) => ids.includes(it.workItemId))
      .reduce((sum, it) => sum + it.volume, 0);

  const wallM2 = round2(Math.max(0, sumVol(["dinding.pasangan"])));
  const floorM2 = round2(Math.max(0, sumVol(["lantai.keramik"])));
  const roofM2 = round2(
    Math.max(
      0,
      rab.items.find((it) => it.workItemId === "atap.penutup")?.volume ??
        rab.items.find((it) => it.workItemId === "atap.rangka")?.volume ??
        0,
    ),
  );
  const doors = Math.max(0, Math.round(sumVol(["kusen.pintu"])));
  const windows = Math.max(0, Math.round(sumVol(["kusen.jendela"])));

  return rabSnapshotSchema.parse({
    totalRp: Math.max(0, Math.round(rab.total)),
    rapRp: Math.max(0, Math.round(rab.rap.rap)),
    directRp: Math.max(0, Math.round(rab.rap.direct)),
    perM2Rp: Math.max(0, Math.round(rab.perM2)),
    marginRp: Math.round(rab.rap.margin),
    ...(baselineTotalRp !== undefined ? { baselineTotalRp: Math.max(0, Math.round(baselineTotalRp)) } : {}),
    packages,
    keyVolumes: {
      wallM2,
      floorM2,
      roofM2,
      doors,
      windows,
    },
    warnings: [...rab.warnings],
    computedAt,
  });
}

/**
 * Mengonversi proyek RAB (`Project` + `BuildingModel`) menjadi payload kanonik `HouseSceneV1`
 * yang kompatibel penuh dengan skema `contract.ts` pada Studio 3D.
 */
export function exportHouseScene(project: Project, rab?: RabResult): HouseSceneV1 {
  const { model } = project;
  const facade = normalizeFacade(model, project.facade);
  const palette = paletteFor(facade.palette);
  const defaultFloor: ArchFloorMaterial = model.finishing === "premium" ? "granit" : "keramik";
  const roofMaterial =
    model.roof.type === "datar"
      ? "dak_beton"
      : model.finishing === "premium"
        ? "genteng_keramik"
        : "genteng_beton";

  const sortedModelLevels = [...model.levels].sort((a, b) => a.index - b.index);
  let cumulativeElevation = 0;
  const levels: ArchLevel[] = sortedModelLevels.map((lvl, idx) => {
    const heightM = clamp(round4(lvl.height), 2.2, 6);
    const elevationM = round4(cumulativeElevation);
    cumulativeElevation += heightM;
    const pts = lvl.footprint.points?.length >= 3
      ? lvl.footprint.points
      : [
          { x: 0, y: 0 },
          { x: lvl.footprint.width || 6, y: 0 },
          { x: lvl.footprint.width || 6, y: lvl.footprint.depth || 7 },
          { x: 0, y: lvl.footprint.depth || 7 },
        ];
    return {
      index: clamp(lvl.index ?? idx, 0, 5),
      name: `Lantai ${(lvl.index ?? idx) + 1}`,
      elevationM,
      heightM,
      slabThicknessM: 0.14,
      footprint: pts.map((p) => ({ x: round4(p.x), z: round4(p.y) })),
    };
  });

  const resolvedRooms = generateLayout(model);
  const rooms: ArchRoom[] = resolvedRooms.map((r) => ({
    id: r.id,
    name: r.name,
    fungsi: r.fungsi,
    level: clamp(r.level, 0, 5),
    polygon: r.polygon.map((p) => ({ x: round4(p.x), z: round4(p.y) })),
    wet: Boolean(r.wet),
    ...(r.wallEnclosure ? { wallEnclosure: r.wallEnclosure } : {}),
    ...(r.zone ? { zone: r.zone } : {}),
    floorMaterial: r.wet ? "keramik" : defaultFloor,
    wallColor: r.wallColor ?? palette.wall,
    ...(r.locked !== undefined ? { locked: r.locked } : {}),
  }));

  const archWalls = buildArchWalls(levels, resolvedRooms, palette.wall, "#FAF8F5");

  const openings =
    Array.isArray(model.openings) && model.openings.length > 0
      ? mapExplicitOpenings(model.openings, archWalls, facade, palette.trim)
      : synthesizeFallbackOpenings(archWalls, facade, palette.trim);

  const stairs = buildStairs(levels, resolvedRooms);

  const roomLevelMap = new Map(resolvedRooms.map((r) => [r.id, r.level]));
  const resolvedFurniture =
    Array.isArray(model.furniture) && model.furniture.length > 0
      ? model.furniture
      : generateFurnitureForLayout(resolvedRooms, model.openings ?? []);
  const furniture = mapFurniture(resolvedFurniture, roomLevelMap);

  const fp0: Polygon = levels[0].footprint.map((p) => ({ x: p.x, y: p.z }));
  const box0 = boundingBox(fp0);
  const landAreaM2 = Math.max(12, round2(model.landArea));
  const landWidthM = clamp(round2(Math.max(box0.w + 1, Math.sqrt(landAreaM2 * 0.68))), 3, 80);
  const landDepthM = clamp(round2(Math.max(box0.h + 3, landAreaM2 / landWidthM)), 4, 100);

  const geometryHash = computeGeometryHash({ levels, rooms, openings });
  const roofType = facade.roofType ?? model.roof.type;
  const roofPitchDeg = clamp(round4(facade.roofPitch ?? model.roof.pitch), 0, 55);
  const roofOverhangM = clamp(round4(facade.overhang ?? model.roof.overhang), 0, 2);

  const scene: HouseSceneV1 = {
    schemaVersion: "HouseSceneV1",
    app: "froyek-3d",
    kind: "house_scene",
    version: HOUSE_SCENE_VERSION,
    meta: {
      projectId: project.id,
      rabProjectId: project.id,
      projectName: project.name || model.name || "Proyek RAB",
      location: project.location || model.location || "Yogyakarta",
      createdAt: project.createdAt || model.created,
      updatedAt: project.updatedAt || model.updated,
      revision: 1,
      modelVersion: 1,
      geometryHash,
      ...(typeof project.targets?.sellingPrice === "number" && project.targets.sellingPrice > 0
        ? { budgetTargetRp: project.targets.sellingPrice }
        : {}),
    },
    site: {
      landWidthM,
      landDepthM,
      landAreaM2,
      roadDirection: normalizeRoadDirection(model.roadDirection),
      setbackFrontM: 3,
      kdbLimit: 0.6,
    },
    levels,
    rooms,
    archWalls,
    openings,
    stairs,
    columns: [],
    roof: {
      type: roofType,
      pitchDeg: roofPitchDeg,
      overhangM: roofOverhangM,
      material: roofMaterial,
      color: palette.roof,
    },
    facade,
    materials: {
      paletteId: palette.id,
      exteriorWall: "plester_cat",
      exteriorWallColor: palette.wall,
      interiorWallColor: "#FAF8F5",
      defaultFloor,
      wetFloor: "keramik",
      roofMaterial,
      roofColor: palette.roof,
      frameColor: palette.trim,
      accentColor: palette.accent,
    },
    furniture,
    ...buildEngineeringGraphs(model, geometryHash, resolvedRooms, { landWidthM, landDepthM }),
    spec: {
      finishing: model.finishing,
      foundation: model.foundation,
      soil: model.soil,
      ceilingHeightM: model.ceilingHeight,
      electricalPoints: model.electricalPoints,
      waterPoints: model.waterPoints,
      carport: model.carport,
      ...(project.spec ? { specGroups: { ...project.spec } } : {}),
    },
    ...(rab ? { rabSnapshot: rabResultToSnapshot(rab) } : {}),
  };

  return houseSceneV1Schema.parse(scene);
}

/** Alias kanonik konversi Project -> HouseSceneV1. */
export const projectToHouseScene = exportHouseScene;

function mapOpeningFromArch(op: ArchOpening, wallMap: ReadonlyMap<string, ArchWall>): Opening {
  const wall = wallMap.get(op.wallId);
  let wallSegment: Opening["wallSegment"];
  if (wall) {
    const dx = wall.end.x - wall.start.x;
    const dz = wall.end.z - wall.start.z;
    const len = Math.hypot(dx, dz);
    const ux = len > 1e-6 ? dx / len : 1;
    const uz = len > 1e-6 ? dz / len : 0;
    const cx = wall.start.x + op.t * dx;
    const cz = wall.start.z + op.t * dz;
    const hw = Math.min(op.widthM, len > 0 ? len : op.widthM) / 2;
    wallSegment = {
      x1: round4(cx - ux * hw),
      y1: round4(cz - uz * hw),
      x2: round4(cx + ux * hw),
      y2: round4(cz + uz * hw),
    };
  } else {
    wallSegment = {
      x1: 0,
      y1: 0,
      x2: round4(op.widthM),
      y2: 0,
    };
  }

  const type: OpeningType =
    op.kind === "pintu_geser"
      ? "pintu_geser"
      : op.kind === "bouvenlight"
        ? "bouvenlight"
        : op.kind === "jendela" || op.kind === "jendela_panjang" || op.kind === "kaca_mati"
          ? "jendela"
          : "pintu";

  const swing: Opening["swing"] =
    op.swing === "left"
      ? "left"
      : op.swing === "right"
        ? "right"
        : "none";

  return {
    id: op.id,
    roomIds: op.roomIds ? [...op.roomIds] : [],
    wallSegment,
    type,
    kind: op.kind,
    width: round4(op.widthM),
    height: round4(op.heightM),
    swing,
    level: op.level,
    ...(op.toExterior !== undefined ? { toExterior: op.toExterior } : {}),
    ...(op.isEntry !== undefined ? { isEntry: op.isEntry } : {}),
  };
}

/**
 * Menerapkan kembali perubahan `HouseSceneV1` dari Froyek 3D Studio ke `Project` RAB
 * secara deterministik tanpa merusak harga satuan AHSP, `boqOverrides`, `ratesLocked`,
 * maupun `priceSnapshot` milik proyek.
 */
export function applyHouseSceneToProject(project: Project, scene: HouseSceneV1): Project {
  const valid = houseSceneV1Schema.parse(scene);
  const prevModel = project.model;

  const sortedLevels = [...valid.levels].sort((a, b) => a.index - b.index);
  const nextLevels: Level[] = sortedLevels.map((lvl, idx) => {
    const pts: Pt[] = lvl.footprint.map((p) => ({ x: round4(p.x), y: round4(p.z) }));
    const box = boundingBox(pts);
    const prevShape = prevModel.levels.find((l) => l.index === lvl.index)?.footprint.shape;
    const shape: FootprintShape =
      pts.length === 4
        ? prevShape ?? "persegi"
        : prevShape && prevShape !== "persegi"
          ? prevShape
          : "polygon";
    return {
      index: lvl.index ?? idx,
      height: clamp(round4(lvl.heightM), 2.2, 6),
      footprint: {
        shape,
        width: round2(box.w),
        depth: round2(box.h),
        points: pts,
      },
    };
  });

  const nextRooms: Room[] = valid.rooms.map((r) => ({
    id: r.id,
    name: r.name,
    fungsi: r.fungsi,
    level: r.level,
    polygon: r.polygon.map((p) => ({ x: round4(p.x), y: round4(p.z) })),
    wet: Boolean(r.wet),
    wallColor: r.wallColor,
    ...(r.zone ? { zone: r.zone } : {}),
    ...(r.locked !== undefined ? { locked: r.locked } : {}),
  }));

  const wallMap = new Map(valid.archWalls.map((w) => [w.id, w]));
  const nextOpenings: Opening[] = valid.openings.map((op) => mapOpeningFromArch(op, wallMap));

  // Konversi titik pusat (xM, zM) kembali ke pojok kiri-atas (x, y) sesuai kontrak Fase 1
  const fallbackRoomId = nextRooms[0]?.id ?? "exterior";
  const nextFurniture: FurnitureItem[] = valid.furniture.map((f) => ({
    id: f.id,
    roomId: f.roomId && f.roomId.trim().length > 0 ? f.roomId : fallbackRoomId,
    kind: f.kind,
    x: round4(f.xM - f.wM / 2),
    y: round4(f.zM - f.dM / 2),
    w: round4(f.wM),
    d: round4(f.dM),
    rotation: round4(f.rotationDeg),
    level: clamp(f.level, 0, 3),
  }));

  const nextFloors = Math.max(1, Math.min(3, nextLevels.length));
  const footprintAreaSum = nextLevels.reduce((sum, lv) => sum + polygonArea(lv.footprint.points), 0);
  const nextArea = footprintAreaSum > 0 ? round2(footprintAreaSum) : prevModel.area;

  const bedroomCount = nextRooms.filter((r) => r.fungsi === "kamar_utama" || r.fungsi === "kamar_tidur").length;
  const bathroomCount = nextRooms.filter((r) => r.fungsi === "kamar_mandi").length;
  const nextBedrooms = bedroomCount > 0 ? bedroomCount : prevModel.bedrooms;
  const nextBathrooms = bathroomCount > 0 ? bathroomCount : prevModel.bathrooms;

  const doorCount = nextOpenings.filter((o) => o.type === "pintu" || o.type === "pintu_geser").length;
  const windowCount = nextOpenings.filter((o) => o.type === "jendela" || o.type === "bouvenlight").length;
  const nextDoors = nextOpenings.length > 0 ? Math.max(1, doorCount) : prevModel.doors;
  const nextWindows = nextOpenings.length > 0 ? Math.max(1, windowCount) : prevModel.windows;

  const nextLocation = valid.meta.location || project.location || prevModel.location;
  const nextLandArea = valid.site.landAreaM2
    ? round2(valid.site.landAreaM2)
    : round2(valid.site.landWidthM * valid.site.landDepthM);

  const nextRoof = {
    type: valid.roof.type,
    pitch: round4(valid.roof.pitchDeg),
    overhang: round4(valid.roof.overhangM),
  };

  const nextFacade: FacadeSpec = {
    ...valid.facade,
    roofType: valid.roof.type,
    roofPitch: round4(valid.roof.pitchDeg),
    overhang: round4(valid.roof.overhangM),
  };

  const hasCarportRoom = nextRooms.some((r) => r.fungsi === "carport");
  const nextCarport = valid.spec.carport ?? (nextFacade.carport !== "tidak" || hasCarportRoom);

  const baseSpec: SpecState = {
    ...(project.spec ?? defaultSpec({ floors: nextFloors, soil: valid.spec.soil })),
  };
  if (valid.spec.specGroups) {
    for (const [k, v] of Object.entries(valid.spec.specGroups)) {
      if (k in baseSpec && SPEC_ORDER.includes(v as SpecLevel)) {
        baseSpec[k as SpecGroupKey] = v as SpecLevel;
      }
    }
  }
  const resolvedSpec = resolveSpec({ floors: nextFloors, soil: valid.spec.soil }, baseSpec).spec;

  const nextScope: NonNullable<Project["scope"]> = {
    ...(project.scope ?? {
      carport: nextCarport,
      canopy: nextFacade.canopy,
      balcony: nextFloors > 1,
      secondarySkin: false,
    }),
    carport: nextFacade.carport !== "tidak",
    canopy: nextFacade.canopy,
    balcony: nextFacade.balcony,
    secondarySkin: nextFacade.secondarySkin,
  };

  const nowIso = valid.meta.updatedAt || new Date().toISOString();

  const nextModel: BuildingModel = {
    ...prevModel,
    name: valid.meta.projectName || prevModel.name,
    type: String(Math.round(nextArea)),
    area: nextArea,
    landArea: nextLandArea,
    floors: nextFloors,
    bedrooms: nextBedrooms,
    bathrooms: nextBathrooms,
    levels: nextLevels,
    rooms: nextRooms,
    roof: nextRoof,
    finishing: valid.spec.finishing,
    foundation: valid.spec.foundation,
    soil: valid.spec.soil,
    location: nextLocation,
    regionIndex: regionIndexFor(nextLocation).bahan,
    ceilingHeight: valid.spec.ceilingHeightM ?? nextLevels[0]?.height ?? prevModel.ceilingHeight,
    doors: nextDoors,
    windows: nextWindows,
    electricalPoints: valid.spec.electricalPoints ?? prevModel.electricalPoints,
    waterPoints: valid.spec.waterPoints ?? prevModel.waterPoints,
    carport: nextCarport,
    roadDirection: valid.site.roadDirection,
    openings: nextOpenings,
    furniture: nextFurniture,
    updated: nowIso,
  };

  return {
    ...project,
    name: valid.meta.projectName || project.name,
    location: nextLocation,
    updatedAt: nowIso,
    model: nextModel,
    facade: nextFacade,
    spec: resolvedSpec,
    scope: nextScope,
    houseScene: valid,
  };
}
