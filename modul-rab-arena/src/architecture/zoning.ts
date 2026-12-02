import type { Room, RoomFunction } from "../data/types";
import { boundingBox, centroid, type Polygon } from "../geometry/polygon";

export type ArchitecturalZone = "publik" | "semi_privat" | "privat" | "servis" | "sirkulasi";

export interface ZoneProfile {
  zone: ArchitecturalZone;
  /** Posisi kedalaman ideal sepanjang sumbu Y dari depan (0) ke belakang (1). */
  idealDepthRange: [number, number];
  /** Urutan kedalaman relatif: 0 (depan) -> 3 (belakang). */
  depthRank: number;
  label: string;
}

export const ZONE_PROFILES: Record<ArchitecturalZone, ZoneProfile> = {
  publik: {
    zone: "publik",
    idealDepthRange: [0.0, 0.38],
    depthRank: 0,
    label: "Zona Publik (Depan)",
  },
  semi_privat: {
    zone: "semi_privat",
    idealDepthRange: [0.22, 0.72],
    depthRank: 1,
    label: "Zona Semi-Privat (Tengah)",
  },
  sirkulasi: {
    zone: "sirkulasi",
    idealDepthRange: [0.2, 0.75],
    depthRank: 1,
    label: "Zona Sirkulasi",
  },
  servis: {
    zone: "servis",
    idealDepthRange: [0.45, 1.0],
    depthRank: 2,
    label: "Zona Servis",
  },
  privat: {
    zone: "privat",
    idealDepthRange: [0.45, 1.0],
    depthRank: 3,
    label: "Zona Privat (Belakang/Atas)",
  },
};

export const ROOM_ZONE_MAP: Record<RoomFunction, ArchitecturalZone> = {
  teras: "publik",
  carport: "publik",
  ruang_tamu: "publik",
  ruang_keluarga: "semi_privat",
  ruang_makan: "semi_privat",
  dapur: "semi_privat",
  kerja: "semi_privat",
  kamar_utama: "privat",
  kamar_tidur: "privat",
  kamar_mandi: "servis",
  cuci: "servis",
  gudang: "servis",
  koridor: "sirkulasi",
  tangga: "sirkulasi",
};

export function getRoomZone(fungsi: RoomFunction): ArchitecturalZone {
  return ROOM_ZONE_MAP[fungsi];
}

/**
 * Hitung skor kepatuhan zoning (0..100) berdasarkan urutan kedalaman ruang dari jalan (y = 0)
 * ke belakang bangunan. Ruang publik seharusnya lebih dekat ke depan dibanding ruang privat.
 */
export function evaluateZoningScore(rooms: readonly Room[], footprint: Polygon): number {
  if (rooms.length === 0) return 0;
  const fpBox = boundingBox(footprint);
  const depth = Math.max(1e-3, fpBox.h);

  let totalScore = 0;
  let weightSum = 0;

  for (const r of rooms) {
    const zone = getRoomZone(r.fungsi);
    const profile = ZONE_PROFILES[zone];
    const level = r.level ?? 0;

    // Lantai 2 (level >= 1) secara alami lebih privat/semi-privat; kamar di L2 selalu sesuai.
    if (level >= 1 && (zone === "privat" || zone === "semi_privat" || zone === "sirkulasi")) {
      totalScore += 1;
      weightSum += 1;
      continue;
    }

    const c = centroid(r.polygon);
    const normY = Math.max(0, Math.min(1, (c.y - fpBox.y) / depth));
    const [minY, maxY] = profile.idealDepthRange;

    let dist = 0;
    if (normY < minY) dist = minY - normY;
    else if (normY > maxY) dist = normY - maxY;

    const roomScore = Math.max(0, 1 - dist * 2.2);
    totalScore += roomScore;
    weightSum += 1;
  }

  return weightSum > 0 ? Math.round((totalScore / weightSum) * 100) : 100;
}
