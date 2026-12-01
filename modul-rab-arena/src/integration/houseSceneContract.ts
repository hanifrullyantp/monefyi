import { z } from "zod";
import { defaultFacade, defaultSpec, FACADE_PALETTES } from "../data/spec";
import type { FacadeSpec, Finishing, Level, Project, RabResult, Room, RoomFunction, SpecState } from "../data/types";
import { generateLayout } from "../geometry/layout";
import { boundingBox, polygonArea, polygonEdges, round2, sharedEdgeLength, type Pt } from "../geometry/polygon";
import { CONFIG, regionIndexFor } from "../data/config";

export const HOUSE_SCENE_VERSION = 1 as const;

export const ARCH_ROOM_FUNCTIONS = [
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

export const archLevelSchema = z.object({
  index: z.number().int().min(0).max(5),
  name: z.string().min(1),
  elevationM: z.number().min(0),
  heightM: z.number().min(2.2).max(6),
  slabThicknessM: z.number().min(0.08).max(0.4).default(0.14),
  footprint: z.array(pt2dSchema).min(3),
});

export const archRoomSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  fungsi: z.enum(ARCH_ROOM_FUNCTIONS),
  level: z.number().int().min(0).max(5),
  polygon: z.array(pt2dSchema).min(3),
  wet: z.boolean(),
  zone: z.enum(["depan", "tengah", "belakang"]).optional(),
  floorMaterial: z.enum(FLOOR_MATERIALS).default("keramik"),
  wallColor: z.string().default("#F5F2EB"),
  locked: z.boolean().optional(),
});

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
  custom: z.boolean().optional(),
});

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
});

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

export const archRoofSchema = z.object({
  type: z.enum(["pelana", "perisai", "limasan", "datar"]).default("pelana"),
  pitchDeg: z.number().min(0).max(55).default(28),
  overhangM: z.number().min(0).max(2).default(0.6),
  material: z.enum(["genteng_beton", "genteng_keramik", "metal_pasir", "dak_beton"]).default("genteng_beton"),
  color: z.string().default("#5A463C"),
});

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
});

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
    budgetTargetRp: z.number().nonnegative().optional(),
  }),
  site: z.object({
    landWidthM: z.number().min(3).max(80).default(8),
    landDepthM: z.number().min(4).max(100).default(15),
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
  furniture: z.array(archFurnitureSchema),
  spec: z.object({
    finishing: z.enum(["standar", "menengah", "premium"]).default("menengah"),
    foundation: z.enum(["batu_kali", "footplat", "cerucuk"]).default("batu_kali"),
    soil: z.enum(["baik", "sedang", "buruk"]).default("sedang"),
    specGroups: z.record(z.string(), z.string()).optional(),
  }),
  rabSnapshot: rabSnapshotSchema.optional(),
  interiorData: z.unknown().optional(),
});
export type HouseSceneV1 = z.infer<typeof houseSceneV1Schema>;

export const froyekBridgeMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("FROYEK_3D_READY"),
    sessionNonce: z.string().optional(),
    supportsArchitecture: z.literal(true),
  }),
  z.object({
    type: z.literal("FROYEK_3D_INIT"),
    sessionNonce: z.string().min(1),
    readOnly: z.boolean().default(false),
    scene: houseSceneV1Schema,
  }),
  z.object({
    type: z.literal("FROYEK_3D_SCENE_PATCH"),
    sessionNonce: z.string().min(1),
    revision: z.number().int().min(1),
    scene: houseSceneV1Schema,
  }),
  z.object({
    type: z.literal("FROYEK_3D_RAB_SNAPSHOT"),
    sessionNonce: z.string().min(1),
    revision: z.number().int().min(1),
    rabSnapshot: rabSnapshotSchema,
  }),
  z.object({
    type: z.literal("FROYEK_3D_SAVE"),
    sessionNonce: z.string().min(1),
    target: z.enum(["rab_project", "estimator_quotation", "both"]),
    scene: houseSceneV1Schema,
  }),
]);
export type FroyekBridgeMessage = z.infer<typeof froyekBridgeMessageSchema>;

export function rabResultToSnapshot(rab: RabResult, baselineTotalRp?: number): RabSnapshot {
  const packages: Record<string, number> = {};
  for (const p of rab.packages) packages[p.key] = p.amount;
  const wallM2 = rab.items
    .filter((it) => it.workItemId === "dinding.pasangan")
    .reduce((s, it) => s + it.volume, 0);
  const floorM2 = rab.items
    .filter((it) => it.workItemId === "lantai.keramik")
    .reduce((s, it) => s + it.volume, 0);
  const roofM2 = rab.items
    .filter((it) => it.workItemId === "atap.penutup")
    .reduce((s, it) => s + it.volume, 0);
  const doors = Math.round(
    rab.items.filter((it) => it.workItemId === "kusen.pintu").reduce((s, it) => s + it.volume, 0),
  );
  const windows = Math.round(
    rab.items.filter((it) => it.workItemId === "kusen.jendela").reduce((s, it) => s + it.volume, 0),
  );
  return {
    totalRp: rab.total,
    rapRp: rab.rap.rap,
    directRp: rab.subtotal,
    perM2Rp: rab.perM2,
    marginRp: rab.rap.margin,
    ...(baselineTotalRp !== undefined ? { baselineTotalRp } : {}),
    packages,
    keyVolumes: {
      wallM2: round2(wallM2),
      floorM2: round2(floorM2),
      roofM2: round2(roofM2),
      doors,
      windows,
    },
    warnings: rab.warnings.slice(0, 6),
    computedAt: new Date().toISOString(),
  };
}

function overlapSegment(a1: Pt, a2: Pt, b1: Pt, b2: Pt, tol = 0.08): { a: Pt; b: Pt; length: number } | null {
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
  if (hi - lo < 0.35) return null;
  return {
    a: { x: round2(a1.x + ux * lo), y: round2(a1.y + uy * lo) },
    b: { x: round2(a1.x + ux * hi), y: round2(a1.y + uy * hi) },
    length: round2(hi - lo),
  };
}

function defaultStarterFurniture(rooms: Room[], levelHeightMap: Map<number, number>): z.infer<typeof archFurnitureSchema>[] {
  const out: z.infer<typeof archFurnitureSchema>[] = [];
  let idx = 1;
  for (const r of rooms) {
    const bb = boundingBox(r.polygon);
    const cx = round2(bb.x + bb.w / 2);
    const cz = round2(bb.y + bb.h / 2);
    const add = (kind: ArchFurnitureKind, label: string, wM: number, hM: number, dM: number, dx = 0, dz = 0, rot = 0, color = "#C9A97A") => {
      if (wM > bb.w + 0.1 || dM > bb.h + 0.1) return;
      out.push({
        id: `furn-${idx++}`,
        level: r.level,
        roomId: r.id,
        kind,
        label,
        xM: round2(cx + dx),
        yM: 0,
        zM: round2(cz + dz),
        wM,
        hM,
        dM,
        rotationDeg: rot,
        color,
      });
    };
    if (r.fungsi === "kamar_utama") {
      add("kasur_queen", "Tempat Tidur Queen", Math.min(1.65, bb.w * 0.65), 0.55, Math.min(2.0, bb.h * 0.65), 0, -0.1, 0, "#EAE6DF");
      add("lemari_pakaian", "Lemari Pakaian", Math.min(1.4, bb.w * 0.45), 2.1, 0.55, bb.w * 0.25, bb.h * 0.3, 0, "#B8956A");
    } else if (r.fungsi === "kamar_tidur") {
      add("kasur_single", "Tempat Tidur", Math.min(1.1, bb.w * 0.5), 0.52, Math.min(1.9, bb.h * 0.62), -0.15, 0, 0, "#EAE6DF");
    } else if (r.fungsi === "ruang_tamu" || r.fungsi === "ruang_keluarga") {
      add("sofa_3", "Sofa Ruang", Math.min(1.9, bb.w * 0.65), 0.8, 0.85, 0, -0.25, 0, "#6E7D78");
      add("meja_tamu", "Meja Tamu", Math.min(1.0, bb.w * 0.4), 0.42, 0.55, 0, 0.45, 0, "#8B6A4A");
    } else if (r.fungsi === "ruang_makan") {
      add("meja_makan_4", "Set Meja Makan", Math.min(1.3, bb.w * 0.65), 0.76, Math.min(0.85, bb.h * 0.55), 0, 0, 0, "#9A7553");
    } else if (r.fungsi === "dapur") {
      add("kitchen_set_i", "Kitchen Set", Math.min(2.0, bb.w * 0.75), 0.85, 0.6, 0, -bb.h * 0.22, 0, "#D9CFC1");
    } else if (r.fungsi === "kamar_mandi") {
      add("kloset", "Kloset Duduk", 0.42, 0.75, 0.68, -bb.w * 0.2, 0, 0, "#FFFFFF");
      if (bb.w >= 1.5 && bb.h >= 1.5) add("wastafel_km", "Wastafel", 0.5, 0.85, 0.42, bb.w * 0.2, 0, 0, "#FFFFFF");
    } else if (r.fungsi === "carport") {
      add("mobil_mpv", "Mobil MPV", 1.75, 1.55, 3.8, 0, 0, 0, "#64748B");
    } else if (r.fungsi === "kerja") {
      add("meja_kerja", "Meja Kerja", Math.min(1.3, bb.w * 0.6), 0.75, 0.65, 0, 0, 0, "#9B7B58");
    }
    void levelHeightMap;
  }
  return out;
}

export function projectToHouseScene(project: Project, rab?: RabResult | null): HouseSceneV1 {
  const baselineTotalRp = rab?.total;
  const rabSnapshot = rab ? rabResultToSnapshot(rab, baselineTotalRp) : undefined;

  const existing = project.houseScene ? houseSceneV1Schema.safeParse(project.houseScene) : null;
  if (existing?.success) {
    return {
      ...existing.data,
      meta: {
        ...existing.data.meta,
        projectId: project.id,
        rabProjectId: project.id,
        projectName: project.name,
        location: project.location || existing.data.meta.location,
        updatedAt: project.updatedAt,
        budgetTargetRp: project.targets?.sellingPrice ?? existing.data.meta.budgetTargetRp,
      },
      ...(rabSnapshot ? { rabSnapshot } : {}),
    };
  }

  const m = project.model;
  const rooms = m.rooms.length ? m.rooms : generateLayout(m);
  const facade = project.facade ?? defaultFacade("minimalis", m.floors);
  const palette = FACADE_PALETTES.find((p) => p.id === facade.palette) ?? FACADE_PALETTES[0];
  const wallColor = palette.wall;

  let curElev = 0;
  const levelHeightMap = new Map<number, number>();
  const archLevels: z.infer<typeof archLevelSchema>[] = m.levels.map((lv) => {
    const elev = curElev;
    curElev += lv.height;
    levelHeightMap.set(lv.index, lv.height);
    return {
      index: lv.index,
      name: `Lantai ${lv.index + 1}`,
      elevationM: round2(elev),
      heightM: round2(lv.height),
      slabThicknessM: 0.14,
      footprint: lv.footprint.points.map((pt) => ({ x: round2(pt.x), z: round2(pt.y) })),
    };
  });

  const archRooms: z.infer<typeof archRoomSchema>[] = rooms.map((r) => ({
    id: r.id,
    name: r.name,
    fungsi: r.fungsi,
    level: r.level,
    polygon: r.polygon.map((pt) => ({ x: round2(pt.x), z: round2(pt.y) })),
    wet: r.wet,
    zone: r.zone,
    floorMaterial: r.wet ? "keramik" : m.finishing === "premium" ? "granit" : "keramik",
    wallColor,
    locked: r.locked,
  }));

  const archWalls: z.infer<typeof archWallSchema>[] = [];
  const archOpenings: z.infer<typeof archOpeningSchema>[] = [];
  let wallSeq = 1;
  let openSeq = 1;

  for (const lv of m.levels) {
    const fpEdges = polygonEdges(lv.footprint.points);
    const frontIdx = fpEdges.reduce((best, e, i) => {
      const mid = (e.a.y + e.b.y) / 2;
      const bestMid = (fpEdges[best].a.y + fpEdges[best].b.y) / 2;
      return mid < bestMid ? i : best;
    }, 0);

    fpEdges.forEach((e, i) => {
      const wallId = `w-ext-${lv.index}-${wallSeq++}`;
      archWalls.push({
        id: wallId,
        level: lv.index,
        start: { x: round2(e.a.x), z: round2(e.a.y) },
        end: { x: round2(e.b.x), z: round2(e.b.y) },
        thicknessM: 0.15,
        heightM: round2(lv.height),
        interior: false,
        color: wallColor,
        material: "plester_cat",
      });
      if (lv.index === 0 && i === frontIdx) {
        archOpenings.push({
          id: `op-${openSeq++}`,
          level: lv.index,
          wallId,
          kind: "pintu_ganda",
          t: 0.3,
          widthM: Math.min(1.2, round2(e.length * 0.3)),
          heightM: 2.15,
          sillM: 0,
          swing: "left",
          frameColor: palette.trim,
        });
        if (e.length >= 2.8) {
          archOpenings.push({
            id: `op-${openSeq++}`,
            level: lv.index,
            wallId,
            kind: facade.windows === "panjang" ? "jendela_panjang" : "jendela",
            t: 0.72,
            widthM: Math.min(1.6, round2(e.length * 0.3)),
            heightM: facade.windows === "panjang" ? 1.8 : 1.3,
            sillM: facade.windows === "panjang" ? 0.35 : 0.85,
            swing: "fixed",
            frameColor: palette.trim,
          });
        }
      } else if (e.length >= 1.8) {
        archOpenings.push({
          id: `op-${openSeq++}`,
          level: lv.index,
          wallId,
          kind: facade.windows === "kaca_mati" ? "kaca_mati" : "jendela",
          t: 0.5,
          widthM: Math.min(1.2, round2(e.length * 0.38)),
          heightM: 1.25,
          sillM: 0.85,
          swing: "fixed",
          frameColor: palette.trim,
        });
      }
    });

    // Dinding dalam antar ruangan di level sama (tanpa duplikasi)
    const lvRooms = rooms.filter((r) => r.level === lv.index);
    const seen = new Set<string>();
    for (let i = 0; i < lvRooms.length; i++) {
      for (let j = i + 1; j < lvRooms.length; j++) {
        const A = lvRooms[i];
        const B = lvRooms[j];
        if (sharedEdgeLength(A.polygon, B.polygon) < 0.4) continue;
        for (const ea of polygonEdges(A.polygon)) {
          for (const eb of polygonEdges(B.polygon)) {
            const ov = overlapSegment(ea.a, ea.b, eb.a, eb.b);
            if (!ov) continue;
            const k1 = `${ov.a.x.toFixed(2)},${ov.a.y.toFixed(2)}-${ov.b.x.toFixed(2)},${ov.b.y.toFixed(2)}`;
            const k2 = `${ov.b.x.toFixed(2)},${ov.b.y.toFixed(2)}-${ov.a.x.toFixed(2)},${ov.a.y.toFixed(2)}`;
            if (seen.has(k1) || seen.has(k2)) continue;
            seen.add(k1);
            const wallId = `w-int-${lv.index}-${wallSeq++}`;
            archWalls.push({
              id: wallId,
              level: lv.index,
              start: { x: ov.a.x, z: ov.a.y },
              end: { x: ov.b.x, z: ov.b.y },
              thicknessM: 0.12,
              heightM: round2(lv.height),
              interior: true,
              color: "#FAF8F5",
              material: "plester_cat",
            });
            if (ov.length >= 1.1) {
              archOpenings.push({
                id: `op-${openSeq++}`,
                level: lv.index,
                wallId,
                kind: "pintu",
                t: 0.5,
                widthM: Math.min(0.9, round2(ov.length * 0.55)),
                heightM: 2.1,
                sillM: 0,
                swing: "left",
                frameColor: palette.trim,
                roomIds: [A.id, B.id],
              });
            }
          }
        }
      }
    }
  }

  const stairs: z.infer<typeof archStairSchema>[] = [];
  for (let i = 0; i < m.levels.length - 1; i++) {
    const stairRoom = rooms.find((r) => r.level === i && r.fungsi === "tangga");
    const fpBox = boundingBox(m.levels[i].footprint.points);
    const bb = stairRoom ? boundingBox(stairRoom.polygon) : null;
    stairs.push({
      id: `stair-${i + 1}`,
      fromLevel: i,
      toLevel: i + 1,
      shape: "lurus",
      xM: round2(bb ? bb.x + bb.w / 2 : fpBox.x + fpBox.w * 0.75),
      zM: round2(bb ? bb.y + bb.h / 2 : fpBox.y + fpBox.h * 0.5),
      widthM: bb ? Math.max(0.9, Math.min(1.4, round2(bb.w * 0.75))) : 1.0,
      lengthM: bb ? Math.max(2.2, Math.min(4.0, round2(bb.h * 0.85))) : 3.0,
      rotationDeg: 0,
    });
  }

  const fp0Box = boundingBox(m.levels[0]?.footprint.points ?? [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 6 }, { x: 0, y: 6 }]);
  const landW = Math.max(round2(fp0Box.w + 2), round2(Math.sqrt(Math.max(m.landArea, m.area) * 0.65)));
  const landD = Math.max(round2(fp0Box.h + 4), round2(Math.max(m.landArea, m.area) / landW));

  const roadRaw = m.roadDirection ?? 0;
  const roadDirection: 0 | 90 | 180 | 270 =
    roadRaw === 90 || roadRaw === 180 || roadRaw === 270 ? roadRaw : 0;

  return {
    app: "froyek-3d",
    kind: "house_scene",
    version: HOUSE_SCENE_VERSION,
    meta: {
      projectId: project.id,
      rabProjectId: project.id,
      projectName: project.name,
      location: m.location || project.location || "Yogyakarta",
      createdAt: project.createdAt,
      updatedAt: project.updatedAt,
      revision: 1,
      ...(project.targets?.sellingPrice ? { budgetTargetRp: project.targets.sellingPrice } : {}),
    },
    site: {
      landWidthM: round2(landW),
      landDepthM: round2(landD),
      roadDirection,
      setbackFrontM: 2.5,
      kdbLimit: 0.6,
    },
    levels: archLevels,
    rooms: archRooms,
    archWalls,
    openings: archOpenings,
    stairs,
    columns: [],
    roof: {
      type: facade.roofType ?? m.roof.type,
      pitchDeg: facade.roofPitch ?? m.roof.pitch,
      overhangM: facade.overhang ?? m.roof.overhang,
      material: "genteng_beton",
      color: palette.roof,
    },
    facade: {
      style: facade.style,
      cantilever: facade.cantilever,
      splitLevel: facade.splitLevel,
      roofType: facade.roofType,
      roofPitch: facade.roofPitch,
      overhang: facade.overhang,
      canopy: facade.canopy,
      windows: facade.windows,
      louvre: facade.louvre,
      columns: facade.columns,
      secondarySkin: facade.secondarySkin,
      balcony: facade.balcony,
      carport: facade.carport,
      fence: facade.fence,
      accentWall: facade.accentWall,
      planter: facade.planter,
      frontStairs: facade.frontStairs,
      palette: facade.palette,
    },
    furniture: defaultStarterFurniture(rooms, levelHeightMap),
    spec: {
      finishing: m.finishing,
      foundation: m.foundation,
      soil: m.soil,
      ...(project.spec ? { specGroups: { ...project.spec } } : {}),
    },
    ...(rabSnapshot ? { rabSnapshot } : {}),
  };
}

function isDoorOpening(kind: ArchOpeningKind): boolean {
  return kind === "pintu" || kind === "pintu_ganda" || kind === "pintu_geser";
}

export function applyHouseSceneToProject(project: Project, sceneInput: HouseSceneV1): Project {
  const scene = houseSceneV1Schema.parse(sceneInput);
  const now = new Date().toISOString();

  const levels: Level[] = scene.levels.map((lv) => {
    const pts = lv.footprint.map((p) => ({ x: p.x, y: p.z }));
    const bb = boundingBox(pts);
    return {
      index: lv.index,
      height: lv.heightM,
      footprint: {
        shape: pts.length === 4 ? "persegi" : "polygon",
        width: round2(bb.w),
        depth: round2(bb.h),
        points: pts,
      },
    };
  });

  const rooms: Room[] = scene.rooms.map((r) => ({
    id: r.id,
    name: r.name,
    fungsi: r.fungsi as RoomFunction,
    level: r.level,
    polygon: r.polygon.map((p) => ({ x: p.x, y: p.z })),
    wet: r.wet,
    zone: r.zone,
    locked: r.locked,
  }));

  const footprintAreaSum = levels.reduce((s, lv) => s + polygonArea(lv.footprint.points), 0);
  const roomsAreaSum = rooms
    .filter((r) => r.fungsi !== "carport")
    .reduce((s, r) => s + polygonArea(r.polygon), 0);
  const carportArea = rooms
    .filter((r) => r.fungsi === "carport")
    .reduce((s, r) => s + polygonArea(r.polygon), 0);

  const computedArea = round2(
    Math.max(12, rooms.length > 0 ? Math.max(roomsAreaSum, footprintAreaSum - carportArea) : footprintAreaSum),
  );

  const doorCount = Math.max(1, scene.openings.filter((o) => isDoorOpening(o.kind)).length);
  const windowCount = Math.max(1, scene.openings.filter((o) => !isDoorOpening(o.kind)).length);
  const bedrooms = rooms.filter((r) => r.fungsi === "kamar_utama" || r.fungsi === "kamar_tidur").length;
  const bathrooms = Math.max(1, rooms.filter((r) => r.fungsi === "kamar_mandi").length);
  const hasCarport = scene.facade.carport !== "tidak" || carportArea > 0;
  const landArea = round2(Math.max(computedArea, scene.site.landWidthM * scene.site.landDepthM));
  const loc = scene.meta.location && scene.meta.location in CONFIG.regionIndex
    ? scene.meta.location
    : project.model.location;

  const facade: FacadeSpec = {
    style: scene.facade.style,
    cantilever: scene.facade.cantilever,
    splitLevel: scene.facade.splitLevel,
    roofType: scene.roof.type,
    roofPitch: scene.roof.pitchDeg,
    overhang: scene.roof.overhangM,
    canopy: scene.facade.canopy,
    windows: scene.facade.windows,
    louvre: scene.facade.louvre,
    columns: scene.facade.columns,
    secondarySkin: scene.facade.secondarySkin,
    balcony: scene.facade.balcony,
    carport: scene.facade.carport,
    fence: scene.facade.fence,
    accentWall: scene.facade.accentWall,
    planter: scene.facade.planter,
    frontStairs: scene.facade.frontStairs,
    palette: scene.facade.palette,
  };

  const nextSpec: SpecState = {
    ...(project.spec ?? defaultSpec({ floors: levels.length, soil: scene.spec.soil })),
    ...((scene.spec.specGroups ?? {}) as Partial<SpecState>),
  };

  const finishing: Finishing = scene.spec.finishing;
  const assumptions = {
    ...project.model.assumptions,
    area: { source: "pengguna" as const, confirmed: true, confidence: 1, answered: true },
    floors: { source: "pengguna" as const, confirmed: true, confidence: 1, answered: true },
    openings: { source: "pengguna" as const, confirmed: true, confidence: 1, answered: true },
    roof: { source: "pengguna" as const, confirmed: true, confidence: 1, answered: true },
  };

  return {
    ...project,
    name: scene.meta.projectName || project.name,
    location: loc,
    updatedAt: now,
    model: {
      ...project.model,
      name: scene.meta.projectName || project.model.name,
      area: computedArea,
      landArea,
      floors: levels.length,
      bedrooms: bedrooms || project.model.bedrooms,
      bathrooms,
      levels,
      rooms,
      roof: {
        type: scene.roof.type,
        pitch: scene.roof.pitchDeg,
        overhang: scene.roof.overhangM,
      },
      finishing,
      foundation: scene.spec.foundation,
      soil: scene.spec.soil,
      location: loc,
      regionIndex: regionIndexFor(loc).bahan,
      ceilingHeight: levels[0]?.height ?? project.model.ceilingHeight,
      doors: doorCount,
      windows: windowCount,
      carport: hasCarport,
      roadDirection: scene.site.roadDirection,
      updated: now,
      assumptions,
    },
    facade,
    spec: nextSpec,
    scope: {
      carport: hasCarport,
      canopy: scene.facade.canopy,
      balcony: scene.facade.balcony,
      secondarySkin: scene.facade.secondarySkin,
    },
    houseScene: scene,
  };
}
