import { z } from 'zod';
import {
  ensureHouseSceneV1,
  FLOOR_MATERIALS,
  HOUSE_SCENE_SCHEMA_VERSION,
  HOUSE_SCENE_VERSION,
  OPENING_KINDS,
  resolveFacadePalette,
  ROOF_MATERIALS,
  ROOF_TYPES,
  ROOM_FUNCTIONS,
  WALL_MATERIALS,
  type ArchColumn,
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
export const MAX_DESIGN_ROOMS = 48;
export const MAX_POLYGON_VERTICES = 32;

const pt2dAiSchema = z.object({
  x: z.number().finite().min(-10).max(120),
  z: z.number().finite().min(-10).max(150),
});

export const aiRoomInputSchema = z.object({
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
});

export const aiDesignInputSchema = z.object({
  schemaVersion: z.literal(HOUSE_SCENE_SCHEMA_VERSION).default(HOUSE_SCENE_SCHEMA_VERSION),
  app: z.literal('froyek-3d').default('froyek-3d'),
  kind: z.literal('house_scene').default('house_scene'),
  version: z.literal(HOUSE_SCENE_VERSION).default(HOUSE_SCENE_VERSION),
  meta: z
    .object({
      projectId: z.string().min(1).max(80).optional(),
      projectName: z.string().min(1).max(120).default('Desain Rumah AI Froyek'),
      clientName: z.string().max(100).optional(),
      location: z.string().max(100).default('Yogyakarta'),
      createdAt: z.string().optional(),
      updatedAt: z.string().optional(),
      revision: z.number().int().min(1).default(1),
      modelVersion: z.number().int().min(1).default(1),
      geometryHash: z.string().optional(),
      budgetTargetRp: z.number().nonnegative().optional(),
    })
    .default({
      projectName: 'Desain Rumah AI Froyek',
      location: 'Yogyakarta',
      revision: 1,
      modelVersion: 1,
    }),
  site: z
    .object({
      landWidthM: z.number().min(3.5).max(80).default(8),
      landDepthM: z.number().min(5).max(100).default(15),
      landAreaM2: z.number().positive().optional(),
      roadDirection: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).default(0),
      setbackFrontM: z.number().min(0).max(20).default(3),
      kdbLimit: z.number().min(0.2).max(0.95).default(0.6),
    })
    .default({
      landWidthM: 8,
      landDepthM: 15,
      roadDirection: 0,
      setbackFrontM: 3,
      kdbLimit: 0.6,
    }),
  rooms: z.array(aiRoomInputSchema).min(1).max(MAX_DESIGN_ROOMS),
  levels: z.array(z.any()).optional(),
  archWalls: z.array(z.any()).optional(),
  openings: z.array(z.any()).optional(),
  stairs: z
    .array(
      z.object({
        id: z.string().min(1).optional(),
        fromLevel: z.number().int().min(0).max(2).default(0),
        toLevel: z.number().int().min(1).max(3).default(1),
        shape: z.enum(['lurus', 'L', 'U']).default('L'),
        xM: z.number().finite(),
        zM: z.number().finite(),
        widthM: z.number().min(0.8).max(2.2).default(0.95),
        lengthM: z.number().min(2.1).max(6.0).default(2.5),
        rotationDeg: z.number().finite().default(0),
      }),
    )
    .optional(),
  columns: z.array(z.any()).optional(),
  roof: z
    .object({
      type: z.enum(ROOF_TYPES).default('limasan'),
      pitchDeg: z.number().min(0).max(55).optional(),
      overhangM: z.number().min(0).max(2).optional(),
      material: z.enum(ROOF_MATERIALS).optional(),
      color: z.string().optional(),
    })
    .default({ type: 'limasan' }),
  facade: z
    .object({
      style: z.enum(['minimalis', 'tropis', 'skandinavia', 'klasik_modern', 'industrial']).default('tropis'),
      palette: z.string().default('putih-kayu'),
      canopy: z.boolean().default(true),
      balcony: z.boolean().optional(),
      secondarySkin: z.boolean().default(false),
      fence: z.boolean().default(false),
      carport: z.enum(['tidak', 'terbuka', 'tertutup']).default('terbuka'),
      roofType: z.enum(ROOF_TYPES).optional(),
      roofPitch: z.number().min(0).max(55).optional(),
      overhang: z.number().min(0).max(2).optional(),
    })
    .passthrough()
    .default({
      style: 'tropis',
      palette: 'putih-kayu',
      canopy: true,
      secondarySkin: false,
      fence: false,
      carport: 'terbuka',
    }),
  materials: z.record(z.string(), z.unknown()).optional(),
  furniture: z.array(z.any()).optional(),
  spec: z
    .object({
      finishing: z.enum(['standar', 'menengah', 'premium']).default('menengah'),
      foundation: z.enum(['batu_kali', 'footplat', 'cerucuk']).optional(),
      soil: z.enum(['baik', 'sedang', 'buruk']).default('sedang'),
      ceilingHeightM: z.number().min(2.4).max(5.5).default(3.2),
      carport: z.boolean().optional(),
    })
    .default({
      finishing: 'menengah',
      soil: 'sedang',
      ceilingHeightM: 3.2,
    }),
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
  const levels: ArchLevel[] = [];
  for (let lvIdx = 0; lvIdx <= maxLevel; lvIdx++) {
    const lvRooms = rooms.filter((r) => r.level === lvIdx);
    const fallbackRooms = lvRooms.length ? lvRooms : rooms.filter((r) => r.level === 0);
    const unionPoly = orthogonalUnionPolygon2D(fallbackRooms.map((r) => r.polygon));
    const bbs = fallbackRooms.map((r) => polygonBBox2D(r.polygon));
    const minX = Math.min(...bbs.map((b) => b.minX));
    const maxX = Math.max(...bbs.map((b) => b.maxX));
    const minZ = Math.min(...bbs.map((b) => b.minZ));
    const maxZ = Math.max(...bbs.map((b) => b.maxZ));
    levels.push({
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

  // Bangun atau pertahankan dinding
  const hasExplicitWalls = Array.isArray(parsed.archWalls) && parsed.archWalls.length > 0;
  const hasExplicitOpenings = Array.isArray(parsed.openings) && parsed.openings.length > 0;

  let archWalls: ArchWall[];
  let openings: ArchOpening[];
  const roofType = parsed.roof.type;
  const hasBalcony = parsed.facade.balcony ?? (levels.length > 1 && roofType !== 'sandar');

  if (hasExplicitWalls && hasExplicitOpenings) {
    archWalls = parsed.archWalls as ArchWall[];
    openings = parsed.openings as ArchOpening[];
  } else {
    const derived = deriveWallsFromRooms(levels, rooms, [], [], pal.wall);
    archWalls = derived.walls;
    openings = hasExplicitOpenings
      ? (parsed.openings as ArchOpening[])
      : populateSmartOpenings(levels, rooms, archWalls, parsed.facade.style, pal.trim, hasBalcony);
  }

  // Tangga: gunakan yang dikirim AI bila ada; jika kosong di rumah bertingkat, biarkan validator memeriksanya bila strict,
  // atau tambahkan tangga otomatis di ruang sirkulasi tengah bila AI hanya mengirim daftar ruang.
  let stairs: ArchStair[] = (parsed.stairs ?? []).map((st, idx) => ({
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

  const columns: ArchColumn[] = Array.isArray(parsed.columns) && parsed.columns.length > 0
    ? (parsed.columns as ArchColumn[])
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

  const pitchDeg =
    parsed.roof.pitchDeg ??
    (roofType === 'datar' ? 2 : roofType === 'sandar' ? 14 : parsed.facade.style === 'skandinavia' ? 35 : 28);
  const overhangM = parsed.roof.overhangM ?? (roofType === 'datar' ? 0.25 : 0.6);
  const roofMat =
    parsed.roof.material ??
    (roofType === 'datar' ? 'dak_beton' : roofType === 'sandar' ? 'metal_pasir' : 'genteng_beton');

  const scene = ensureHouseSceneV1({
    schemaVersion: HOUSE_SCENE_SCHEMA_VERSION,
    app: 'froyek-3d',
    kind: 'house_scene',
    version: HOUSE_SCENE_VERSION,
    meta: {
      projectId: parsed.meta.projectId || `mcp-${Date.now().toString(36)}`,
      projectName: parsed.meta.projectName,
      ...(parsed.meta.clientName ? { clientName: parsed.meta.clientName } : {}),
      location: parsed.meta.location || 'Yogyakarta',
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
      cantilever: 0,
      splitLevel: false,
      roofType,
      roofPitch: pitchDeg,
      overhang: overhangM,
      canopy: parsed.facade.canopy ?? true,
      windows: 'panjang',
      louvre: parsed.facade.style === 'tropis',
      columns: 2,
      secondarySkin: parsed.facade.secondarySkin ?? false,
      balcony: hasBalcony,
      carport: parsed.facade.carport ?? 'terbuka',
      fence: parsed.facade.fence ?? false,
      accentWall: true,
      planter: true,
      frontStairs: true,
      palette: parsed.facade.palette,
    },
    materials: parsed.materials,
    furniture: Array.isArray(parsed.furniture) ? (parsed.furniture as HouseSceneV1['furniture']) : [],
    spec: {
      finishing: parsed.spec.finishing,
      foundation: parsed.spec.foundation ?? (levels.length > 1 ? 'footplat' : 'batu_kali'),
      soil: parsed.spec.soil,
      ceilingHeightM: ceilingH,
      carport: parsed.spec.carport ?? rooms.some((r) => r.fungsi === 'carport'),
    },
  });

  const withDoors = ensureBalconyAccessDoor(scene);
  return Array.isArray(parsed.furniture) && parsed.furniture.length > 0
    ? withDoors
    : autoFurnishScene(withDoors);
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
        location: 'Yogyakarta',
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
        { id: 'stair-1', fromLevel: 0, toLevel: 1, shape: 'L', xM: 1.2, zM: 4.6, widthM: 0.95, lengthM: 2.4, rotationDeg: 0 },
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
    enums: {
      roomFunctions: ROOM_FUNCTIONS,
      roofTypes: ROOF_TYPES,
      facadeStyles: ['minimalis', 'tropis', 'skandinavia', 'klasik_modern', 'industrial'],
      palettes: ['putih-kayu', 'krem-terakota', 'hijau-tropis', 'abu-beton', 'putih-klasik', 'gelap-modern'],
      floorMaterials: FLOOR_MATERIALS,
      wallMaterials: WALL_MATERIALS,
      roofMaterials: ROOF_MATERIALS,
      openingKinds: OPENING_KINDS,
    },
    architecturalRules: [
      '1. Ruang pada lantai yang sama TIDAK BOLEH tumpang tindih (overlap > 0,02 m² ditolak).',
      '2. Tapak ruang tertutup lantai dasar (level=0, di luar carport terbuka) tidak boleh melebihi site.landWidthM * site.landDepthM * site.kdbLimit.',
      '3. Kedalaman bangunan tidak boleh melebihi landDepthM - setbackFrontM - 1,0 m sempadan belakang.',
      '4. Luas minimum: kamar_utama >= 7,5 m² (lebar >= 2,4 m), kamar_tidur >= 5,8 m² (lebar >= 2,0 m), kamar_mandi >= 2,1 m² (lebar >= 1,15 m), dapur >= 3,2 m², ruang_keluarga >= 6,5 m².',
      '5. Semua ruang harus terhubung dengan ruang sirkulasi/keluarga tanpa harus melewati kamar_utama atau kamar_tidur.',
      '6. Setiap kamar_utama dan kamar_tidur wajib memiliki minimal satu sisi luar (atau menghadap courtyard terbuka) agar mendapat jendela cahaya & ventilasi alami.',
      '7. Rumah > 1 lantai wajib memiliki tangga (stairs[]) dengan widthM >= 0,85 m dan lengthM >= 2,1 m.',
      '8. AI HANYA mengirim data JSON deklaratif; JANGAN mengirim kode JavaScript/Three.js dan JANGAN mengarang harga satuan RAB.',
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
