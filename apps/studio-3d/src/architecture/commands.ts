import { z } from 'zod';
import {
  ARCH_FURNITURE_KINDS,
  FLOOR_MATERIALS,
  OPENING_KINDS,
  ROOM_FUNCTIONS,
  type ArchFacade,
  type ArchFloorMaterial,
  type ArchFurnitureKind,
  type ArchRoom,
  type HouseSceneV1,
  computeGeometryHash,
} from './contract';
import {
  addUpperLevel,
  autoFurnishScene,
  drawRoomRect,
  ensureBalconyAccessDoor,
  generateArchitecturalHouse,
  hasBalconyAccessDoor,
  moveRoomOrElement,
  placeOpeningOnNearestWall,
  polygonBBox2D,
  orthogonalUnionPolygon2D,
  removeLevel,
  resizeRoomRect,
  round2,
  syncWallsAfterEdit,
} from './geometry';

export const archCommandSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('generate_house'),
    areaM2: z.number().min(24).max(300),
    floors: z.number().int().min(1).max(3),
    bedrooms: z.number().int().min(1).max(8).optional(),
    bathrooms: z.number().int().min(1).max(6).optional(),
    style: z.enum(['minimalis', 'tropis', 'skandinavia', 'klasik_modern', 'industrial']).optional(),
    roofType: z.enum(['pelana', 'perisai', 'limasan', 'datar', 'sandar']).optional(),
    finishing: z.enum(['standar', 'menengah', 'premium']).optional(),
    budgetTargetRp: z.number().nonnegative().optional(),
  }),
  z.object({
    type: z.literal('add_room'),
    level: z.number().int().min(0).max(3).default(0),
    fungsi: z.enum(ROOM_FUNCTIONS),
    name: z.string().min(1).optional(),
    wM: z.number().min(1.2).max(15),
    dM: z.number().min(1.2).max(15),
  }),
  z.object({
    type: z.literal('resize_room'),
    targetId: z.string().min(1),
    wM: z.number().min(1.0).max(20),
    dM: z.number().min(1.0).max(20),
  }),
  z.object({
    type: z.literal('merge_rooms'),
    roomAId: z.string().min(1),
    roomBId: z.string().min(1),
  }),
  z.object({
    type: z.literal('set_furniture_color'),
    targetIds: z.array(z.string().min(1)).min(1),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  }),
  z.object({
    type: z.literal('move_opening'),
    targetId: z.string().min(1),
    deltaM: z.number().finite().min(-20).max(20),
  }),
  z.object({
    type: z.literal('set_l_floorplan'),
    level: z.number().int().min(0).max(3).default(0),
    widthM: z.number().min(3).max(20),
    depthM: z.number().min(3).max(20),
    notchWidthM: z.number().min(1.2).max(18),
    notchDepthM: z.number().min(1.2).max(18),
  }),
  z.object({
    type: z.literal('move_room'),
    targetId: z.string().min(1),
    dxM: z.number().finite(),
    dzM: z.number().finite(),
  }),
  z.object({
    type: z.literal('remove_room'),
    targetId: z.string().min(1),
  }),
  z.object({
    type: z.literal('swap_rooms'),
    roomAId: z.string().min(1),
    roomBId: z.string().min(1),
  }),
  z.object({
    type: z.literal('add_level'),
  }),
  z.object({
    type: z.literal('remove_level'),
    level: z.number().int().min(1).max(3),
  }),
  z.object({
    type: z.literal('set_ceiling_height'),
    level: z.number().int().min(0).max(3).optional(),
    heightM: z.number().min(2.4).max(5.0),
  }),
  z.object({
    type: z.literal('add_opening'),
    level: z.number().int().min(0).max(3).default(0),
    wallId: z.string().optional(),
    kind: z.enum(OPENING_KINDS),
    widthM: z.number().min(0.4).max(4.0).optional(),
    t: z.number().min(0.08).max(0.92).optional(),
  }),
  z.object({
    type: z.literal('remove_opening'),
    targetId: z.string().min(1),
  }),
  z.object({
    type: z.literal('set_roof'),
    roofType: z.enum(['pelana', 'perisai', 'limasan', 'datar', 'sandar']).optional(),
    pitchDeg: z.number().min(0).max(55).optional(),
    overhangM: z.number().min(0).max(2).optional(),
    color: z.string().optional(),
  }),
  z.object({
    type: z.literal('set_facade'),
    patch: z.object({
      style: z.enum(['minimalis', 'tropis', 'skandinavia', 'klasik_modern', 'industrial']).optional(),
      canopy: z.boolean().optional(),
      balcony: z.boolean().optional(),
      secondarySkin: z.boolean().optional(),
      fence: z.boolean().optional(),
      louvre: z.boolean().optional(),
      columns: z.number().int().min(0).max(8).optional(),
      carport: z.enum(['tidak', 'terbuka', 'tertutup']).optional(),
      windows: z.enum(['standar', 'panjang', 'kaca_mati']).optional(),
      palette: z.string().optional(),
    }),
  }),
  z.object({
    type: z.literal('set_room_material'),
    targetIds: z.array(z.string()).optional(),
    floorMaterial: z.enum(FLOOR_MATERIALS).optional(),
    wallColor: z.string().optional(),
  }),
  z.object({
    type: z.literal('auto_furnish'),
    roomId: z.string().optional(),
  }),
  z.object({
    type: z.literal('add_furniture'),
    level: z.number().int().min(0).max(3).default(0),
    roomId: z.string().nullable().optional(),
    kind: z.enum(ARCH_FURNITURE_KINDS),
    label: z.string().optional(),
  }),
  z.object({
    type: z.literal('remove_furniture'),
    targetId: z.string().min(1),
  }),
  z.object({
    type: z.literal('optimize_budget'),
    targetBudgetRp: z.number().positive(),
  }),
]);

export type ArchCommand = z.infer<typeof archCommandSchema>;

const DEFAULT_FURN_DIMS: Record<ArchFurnitureKind, { label: string; w: number; h: number; d: number; color: string }> = {
  sofa_3: { label: 'Sofa 3 Dudukan', w: 2.0, h: 0.82, d: 0.85, color: '#62736D' },
  meja_tamu: { label: 'Meja Tamu', w: 1.0, h: 0.42, d: 0.55, color: '#8D6E4E' },
  meja_makan_4: { label: 'Meja Makan 4 Kursi', w: 1.35, h: 0.76, d: 0.85, color: '#9B7451' },
  meja_makan_6: { label: 'Meja Makan 6 Kursi', w: 1.8, h: 0.76, d: 0.95, color: '#9B7451' },
  kasur_queen: { label: 'Tempat Tidur Queen', w: 1.65, h: 0.55, d: 2.0, color: '#EDE9E0' },
  kasur_single: { label: 'Tempat Tidur Single', w: 1.1, h: 0.52, d: 1.9, color: '#EDE9E0' },
  lemari_pakaian: { label: 'Lemari Pakaian', w: 1.4, h: 2.1, d: 0.55, color: '#B58E63' },
  meja_kerja: { label: 'Meja Kerja', w: 1.3, h: 0.75, d: 0.65, color: '#9B7B58' },
  kloset: { label: 'Kloset Duduk', w: 0.42, h: 0.75, d: 0.68, color: '#FFFFFF' },
  wastafel_km: { label: 'Wastafel', w: 0.48, h: 0.85, d: 0.42, color: '#FFFFFF' },
  shower_screen: { label: 'Area Shower', w: 0.85, h: 2.0, d: 0.85, color: '#D8F3FF' },
  kitchen_set_i: { label: 'Kitchen Set', w: 2.2, h: 0.85, d: 0.6, color: '#DDD4C6' },
  kitchen_set_l: { label: 'Kitchen Set L', w: 2.2, h: 0.85, d: 1.2, color: '#DDD4C6' },
  kulkas_2p: { label: 'Kulkas 2 Pintu', w: 0.8, h: 1.75, d: 0.68, color: '#CBD5E1' },
  mobil_mpv: { label: 'Mobil MPV', w: 1.75, h: 1.55, d: 4.1, color: '#64748B' },
  pohon_tropis: { label: 'Pohon Tropis', w: 1.6, h: 2.8, d: 1.6, color: '#3F7D4C' },
  tanaman_pot: { label: 'Tanaman Pot', w: 0.45, h: 0.9, d: 0.45, color: '#4D7C5A' },
};

export function applyArchCommand(
  scene: HouseSceneV1,
  cmd: ArchCommand,
): { scene: HouseSceneV1; summary: string; violation?: string } {
  switch (cmd.type) {
    case 'generate_house': {
      const next = generateArchitecturalHouse({
        projectId: scene.meta.projectId,
        projectName: scene.meta.projectName,
        location: scene.meta.location,
        areaM2: cmd.areaM2,
        floors: cmd.floors,
        bedrooms: cmd.bedrooms ?? Math.max(2, Math.round(cmd.areaM2 / 28)),
        bathrooms: cmd.bathrooms ?? (cmd.floors > 1 ? 2 : 1),
        style: cmd.style ?? scene.facade.style,
        roofType: cmd.roofType ?? scene.roof.type,
        finishing: cmd.finishing ?? scene.spec.finishing,
        budgetTargetRp: cmd.budgetTargetRp ?? scene.meta.budgetTargetRp,
      });
      next.meta.rabProjectId = scene.meta.rabProjectId;
      next.meta.plannerProjectId = scene.meta.plannerProjectId;
      next.meta.estimationId = scene.meta.estimationId;
      next.meta.revision = scene.meta.revision + 1;
      return {
        scene: next,
        summary: `Membuat desain rumah ${cmd.floors} lantai (${cmd.areaM2} m², gaya ${next.facade.style})`,
      };
    }
    case 'add_room': {
      const lv = scene.levels.find((l) => l.index === cmd.level) ?? scene.levels[0];
      const bb = polygonBBox2D(lv.footprint);
      const next = drawRoomRect(
        scene,
        lv.index,
        { x: bb.maxX, z: bb.minZ },
        { x: bb.maxX + cmd.wM, z: bb.minZ + cmd.dM },
        cmd.fungsi,
        cmd.name,
      );
      return { scene: next, summary: `Menambah ruang ${cmd.name ?? cmd.fungsi} (${cmd.wM}×${cmd.dM}m) di ${lv.name}` };
    }
    case 'resize_room': {
      const room = scene.rooms.find((r) => r.id === cmd.targetId);
      if (!room) return { scene, summary: 'Ruang tidak ditemukan', violation: 'Target ruang tidak ada.' };
      const next = resizeRoomRect(scene, cmd.targetId, cmd.wM, cmd.dM);
      return { scene: next, summary: `Mengubah ukuran ${room.name} menjadi ${cmd.wM.toFixed(1)} × ${cmd.dM.toFixed(1)} m` };
    }
    case 'merge_rooms': {
      const a = scene.rooms.find((room) => room.id === cmd.roomAId);
      const b = scene.rooms.find((room) => room.id === cmd.roomBId);
      if (!a || !b || a.id === b.id) return { scene, summary: 'Ruang tidak ditemukan', violation: 'Pilih dua ruang yang berbeda.' };
      if (a.level !== b.level) return { scene, summary: 'Ruang di lantai berbeda', violation: 'Dua ruang harus berada di lantai yang sama.' };
      const polygon = orthogonalUnionPolygon2D([a.polygon, b.polygon]);
      if (!polygon) return { scene, summary: 'Geometri ruang tidak cocok', violation: 'Ruang hanya dapat digabung jika bersentuhan pada sisi ortogonal tanpa tumpang tindih.' };
      const rooms = scene.rooms.filter((room) => room.id !== b.id).map((room) => room.id === a.id ? { ...room, polygon } : room);
      const furniture = scene.furniture.map((item) => item.roomId === b.id ? { ...item, roomId: a.id } : item);
      return { scene: syncWallsAfterEdit({ ...scene, rooms, furniture }), summary: `Menggabungkan ${a.name} dan ${b.name}` };
    }
    case 'set_furniture_color': {
      if (cmd.targetIds.some((id) => !scene.furniture.some((item) => item.id === id))) return { scene, summary: 'Furnitur tidak ditemukan', violation: 'Semua target furnitur harus ada pada scene.' };
      const ids = new Set(cmd.targetIds);
      const furniture = scene.furniture.map((item) => ids.has(item.id) ? { ...item, color: cmd.color } : item);
      return { scene: { ...scene, meta: { ...scene.meta, revision: scene.meta.revision + 1 }, furniture }, summary: `Mengubah warna ${ids.size} furnitur menjadi ${cmd.color}` };
    }
    case 'move_opening': {
      const opening = scene.openings.find((item) => item.id === cmd.targetId);
      const wall = opening && scene.archWalls.find((item) => item.id === opening.wallId);
      if (!opening || !wall) return { scene, summary: 'Jendela tidak ditemukan', violation: 'Target bukaan atau dindingnya tidak ada.' };
      const length = Math.hypot(wall.end.x - wall.start.x, wall.end.z - wall.start.z);
      if (length <= 0) return { scene, summary: 'Geometri dinding tidak valid', violation: 'Panjang dinding harus positif.' };
      const nextT = opening.t + cmd.deltaM / length;
      const halfT = (opening.widthM / 2 + 0.05) / length;
      if (nextT - halfT < 0 || nextT + halfT > 1) return { scene, summary: 'Jendela keluar dari batas dinding', violation: 'Geseran ditolak karena bukaan akan melewati ujung dinding.' };
      if (scene.openings.some((other) => other.id !== opening.id && other.wallId === opening.wallId && Math.abs(nextT - other.t) < (opening.widthM / 2 + other.widthM / 2 + 0.05) / length)) return { scene, summary: 'Jendela bertabrakan dengan bukaan lain', violation: 'Geseran ditolak karena bukaan bertumpuk.' };
      const openings = scene.openings.map((item) => item.id === opening.id ? { ...item, t: round2(nextT) } : item);
      return { scene: { ...scene, meta: { ...scene.meta, revision: scene.meta.revision + 1, geometryHash: computeGeometryHash({ levels: scene.levels, rooms: scene.rooms, openings }) }, openings }, summary: `Menggeser ${opening.kind} ${cmd.deltaM.toFixed(2)} m` };
    }
    case 'set_l_floorplan': {
      if (!scene.levels.some((level) => level.index === cmd.level)) return { scene, summary: 'Lantai tidak ditemukan', violation: 'Lantai target tidak ada.' };
      if (cmd.notchWidthM >= cmd.widthM || cmd.notchDepthM >= cmd.depthM) return { scene, summary: 'Dimensi denah L tidak valid', violation: 'Ukuran potongan denah L harus lebih kecil daripada lebar dan kedalaman total.' };
      const footprint = [{ x: 0, z: 0 }, { x: cmd.widthM, z: 0 }, { x: cmd.widthM, z: cmd.depthM - cmd.notchDepthM }, { x: cmd.notchWidthM, z: cmd.depthM - cmd.notchDepthM }, { x: cmd.notchWidthM, z: cmd.depthM }, { x: 0, z: cmd.depthM }];
      const currentLevelRooms = scene.rooms.filter((item) => item.level === cmd.level);
      const room: ArchRoom = { id: currentLevelRooms[0]?.id ?? `ai-l-${cmd.level}`, name: currentLevelRooms[0]?.name ?? 'Ruang Denah L', fungsi: currentLevelRooms[0]?.fungsi ?? 'ruang_keluarga', level: cmd.level, polygon: footprint, wet: currentLevelRooms[0]?.wet ?? false, floorMaterial: currentLevelRooms[0]?.floorMaterial ?? 'keramik', wallColor: currentLevelRooms[0]?.wallColor ?? '#F5F2EB' };
      const levels = scene.levels.map((item) => item.index === cmd.level ? { ...item, footprint } : item);
      const rooms = [...scene.rooms.filter((item) => item.level !== cmd.level), room];
      const next = syncWallsAfterEdit({ ...scene, levels, rooms, furniture: scene.furniture.filter((item) => item.level !== cmd.level), openings: scene.openings.filter((item) => item.level !== cmd.level), stairs: scene.stairs.filter((item) => item.fromLevel !== cmd.level && item.toLevel !== cmd.level) });
      return { scene: next, summary: `Membuat denah berbentuk L ${cmd.widthM} × ${cmd.depthM} m` };
    }
    case 'move_room': {
      const next = moveRoomOrElement(scene, cmd.targetId, cmd.dxM, cmd.dzM);
      return { scene: next, summary: `Menggeser elemen sebesar (${cmd.dxM}m, ${cmd.dzM}m)` };
    }
    case 'remove_room': {
      const room = scene.rooms.find((r) => r.id === cmd.targetId);
      if (!room) return { scene, summary: 'Ruang tidak ditemukan', violation: 'Ruang tidak ada.' };
      if (scene.rooms.length <= 1) return { scene, summary: 'Minimal 1 ruang harus tersisa', violation: 'Tidak bisa menghapus ruang terakhir.' };
      const rooms = scene.rooms.filter((r) => r.id !== cmd.targetId);
      const furniture = scene.furniture.filter((f) => f.roomId !== cmd.targetId);
      return { scene: syncWallsAfterEdit({ ...scene, rooms, furniture }), summary: `Menghapus ruang ${room.name}` };
    }
    case 'swap_rooms': {
      const a = scene.rooms.find((r) => r.id === cmd.roomAId);
      const b = scene.rooms.find((r) => r.id === cmd.roomBId);
      if (!a || !b) return { scene, summary: 'Ruang tidak ditemukan', violation: 'Target tukar ruang tidak lengkap.' };
      const rooms = scene.rooms.map((r) =>
        r.id === a.id
          ? { ...r, polygon: b.polygon, level: b.level, zone: b.zone }
          : r.id === b.id
            ? { ...r, polygon: a.polygon, level: a.level, zone: a.zone }
            : r,
      );
      return { scene: syncWallsAfterEdit({ ...scene, rooms }), summary: `Menukar posisi ${a.name} ↔ ${b.name}` };
    }
    case 'add_level': {
      if (scene.levels.length >= 3) return { scene, summary: 'Maksimal 3 lantai', violation: 'Batas modul rumah 3 lantai.' };
      const next = addUpperLevel(scene);
      return { scene: next, summary: `Menambahkan Lantai ${next.levels.length} beserta tangga & ruang utama` };
    }
    case 'remove_level': {
      const next = removeLevel(scene, cmd.level);
      return { scene: next, summary: `Menghapus Lantai ${cmd.level + 1}` };
    }
    case 'set_ceiling_height': {
      let curElev = 0;
      const levels = scene.levels.map((lv) => {
        const heightM = cmd.level === undefined || lv.index === cmd.level ? round2(cmd.heightM) : lv.heightM;
        const out = { ...lv, elevationM: round2(curElev), heightM };
        curElev += heightM;
        return out;
      });
      const hByLevel = new Map(levels.map((l) => [l.index, l.heightM]));
      const archWalls = scene.archWalls.map((w) => ({ ...w, heightM: hByLevel.get(w.level) ?? w.heightM }));
      return {
        scene: { ...scene, meta: { ...scene.meta, revision: scene.meta.revision + 1 }, levels, archWalls },
        summary: `Mengubah tinggi plafon menjadi ${cmd.heightM.toFixed(2)} m`,
      };
    }
    case 'add_opening': {
      const wall = cmd.wallId
        ? scene.archWalls.find((w) => w.id === cmd.wallId)
        : scene.archWalls.find((w) => w.level === cmd.level && !w.interior) ?? scene.archWalls[0];
      if (!wall) return { scene, summary: 'Dinding tidak tersedia', violation: 'Tidak ada dinding di lantai target.' };
      const t = cmd.t ?? 0.5;
      const pt = {
        x: wall.start.x + (wall.end.x - wall.start.x) * t,
        z: wall.start.z + (wall.end.z - wall.start.z) * t,
      };
      const next = placeOpeningOnNearestWall(scene, wall.level, pt, cmd.kind, cmd.widthM);
      return { scene: next, summary: `Memasang ${cmd.kind.replace('_', ' ')} pada dinding Lantai ${wall.level + 1}` };
    }
    case 'remove_opening': {
      const openings = scene.openings.filter((o) => o.id !== cmd.targetId);
      let nextScene: HouseSceneV1 = {
        ...scene,
        meta: { ...scene.meta, revision: scene.meta.revision + 1 },
        openings,
      };
      if (nextScene.facade.balcony && !hasBalconyAccessDoor(nextScene)) {
        nextScene = {
          ...nextScene,
          facade: { ...nextScene.facade, balcony: false },
        };
      }
      return {
        scene: nextScene,
        summary: 'Menghapus bukaan pintu/jendela',
      };
    }
    case 'set_roof': {
      const nextRoof = {
        ...scene.roof,
        ...(cmd.roofType ? { type: cmd.roofType } : {}),
        ...(cmd.pitchDeg !== undefined ? { pitchDeg: cmd.pitchDeg } : {}),
        ...(cmd.overhangM !== undefined ? { overhangM: cmd.overhangM } : {}),
        ...(cmd.color ? { color: cmd.color } : {}),
      };
      return {
        scene: {
          ...scene,
          meta: { ...scene.meta, revision: scene.meta.revision + 1 },
          roof: nextRoof,
          facade: { ...scene.facade, roofType: nextRoof.type, roofPitch: nextRoof.pitchDeg, overhang: nextRoof.overhangM },
        },
        summary: `Mengubah atap ke ${nextRoof.type} (kemiringan ${nextRoof.pitchDeg}°)`,
      };
    }
    case 'set_facade': {
      const nextFacade: ArchFacade = { ...scene.facade, ...cmd.patch };
      if (nextFacade.balcony && scene.levels.length < 2) {
        return {
          scene: {
            ...scene,
            meta: { ...scene.meta, revision: scene.meta.revision + 1 },
            facade: { ...nextFacade, balcony: false },
          },
          summary: `Memperbarui desain fasad (${nextFacade.style}) — balkon dinonaktifkan (butuh 2 lantai)`,
          violation: 'Balkon lantai atas membutuhkan minimal 2 lantai.',
        };
      }
      let nextScene: HouseSceneV1 = {
        ...scene,
        meta: { ...scene.meta, revision: scene.meta.revision + 1 },
        facade: nextFacade,
      };
      if (nextFacade.balcony) {
        nextScene = ensureBalconyAccessDoor(nextScene);
      }
      return {
        scene: nextScene,
        summary: `Memperbarui desain fasad (${nextScene.facade.style})`,
      };
    }
    case 'set_room_material': {
      const ids = cmd.targetIds?.length ? new Set(cmd.targetIds) : null;
      const rooms = scene.rooms.map((r) =>
        !ids || ids.has(r.id)
          ? {
            ...r,
            ...(cmd.floorMaterial ? { floorMaterial: cmd.floorMaterial as ArchFloorMaterial } : {}),
            ...(cmd.wallColor ? { wallColor: cmd.wallColor } : {}),
          }
          : r,
      );
      const archWalls = cmd.wallColor
        ? scene.archWalls.map((w) => (!ids || w.level === 0 ? { ...w, color: cmd.wallColor! } : w))
        : scene.archWalls;
      return {
        scene: { ...scene, meta: { ...scene.meta, revision: scene.meta.revision + 1 }, rooms, archWalls },
        summary: `Memperbarui material ${ids ? 'ruang terpilih' : 'seluruh rumah'}`,
      };
    }
    case 'auto_furnish': {
      return { scene: autoFurnishScene(scene, cmd.roomId), summary: 'Menata furnitur otomatis sesuai fungsi ruang' };
    }
    case 'add_furniture': {
      const spec = DEFAULT_FURN_DIMS[cmd.kind];
      const room = cmd.roomId ? scene.rooms.find((r) => r.id === cmd.roomId) : scene.rooms.find((r) => r.level === cmd.level);
      const bb = room ? polygonBBox2D(room.polygon) : polygonBBox2D(scene.levels[0].footprint);
      const nextFurn = {
        id: `furn-ai-${Date.now().toString(36)}-${scene.furniture.length + 1}`,
        level: room?.level ?? cmd.level,
        roomId: room?.id ?? null,
        kind: cmd.kind,
        label: cmd.label ?? spec.label,
        xM: round2(bb.minX + bb.w / 2),
        yM: 0,
        zM: round2(bb.minZ + bb.d / 2),
        wM: spec.w,
        hM: spec.h,
        dM: spec.d,
        rotationDeg: 0,
        color: spec.color,
      };
      return {
        scene: {
          ...scene,
          meta: { ...scene.meta, revision: scene.meta.revision + 1 },
          furniture: [...scene.furniture, nextFurn],
        },
        summary: `Menambahkan ${nextFurn.label}`,
      };
    }
    case 'remove_furniture': {
      return {
        scene: {
          ...scene,
          meta: { ...scene.meta, revision: scene.meta.revision + 1 },
          furniture: scene.furniture.filter((f) => f.id !== cmd.targetId),
        },
        summary: 'Menghapus furnitur terpilih',
      };
    }
    case 'optimize_budget': {
      const currentTotal = scene.rabSnapshot?.totalRp ?? 0;
      const budget = cmd.targetBudgetRp;
      let finishing = scene.spec.finishing;
      let facade = { ...scene.facade };
      const notes: string[] = [];
      if (currentTotal > budget || budget <= 320_000_000) {
        if (finishing === 'premium') finishing = 'menengah';
        else if (finishing === 'menengah' && budget < 260_000_000) finishing = 'standar';
        facade = { ...facade, secondarySkin: false, fence: false, columns: 0, cantilever: 0 };
        notes.push(`finishing → ${finishing}, elemen fasad dekoratif diringkas`);
      } else {
        finishing = budget > 650_000_000 ? 'premium' : 'menengah';
        notes.push(`finishing → ${finishing}`);
      }
      return {
        scene: {
          ...scene,
          meta: { ...scene.meta, budgetTargetRp: budget, revision: scene.meta.revision + 1 },
          facade,
          spec: { ...scene.spec, finishing },
        },
        summary: `Menyesuaikan desain untuk target budget Rp ${Math.round(budget).toLocaleString('id-ID')} (${notes.join('; ')})`,
      };
    }
  }
}

export function applyArchCommands(
  scene: HouseSceneV1,
  commands: ArchCommand[],
): { scene: HouseSceneV1; lines: string[]; violations: string[] } {
  let cur = scene;
  const lines: string[] = [];
  const violations: string[] = [];
  for (const c of commands) {
    const res = applyArchCommand(cur, c);
    cur = res.scene;
    lines.push(res.summary);
    if (res.violation) violations.push(res.violation);
  }
  return { scene: cur, lines, violations };
}
