import type { Room, RoomFunction } from "../data/types";
import { boundingBox, centroid, sharedEdgeLength, type Polygon } from "../geometry/polygon";
import { EVALUATE_THRESHOLDS } from "./standards";

export type AdjacencyLevel = "wajib" | "sebaiknya" | "boleh" | "hindari";

export interface AdjacencyRule {
  a: RoomFunction;
  b: RoomFunction;
  level: AdjacencyLevel;
  weight: number;
  reason: string;
}

/**
 * Matriks kedekatan berbobot berbasis prinsip tata ruang arsitektur tropis & higienitas
 * (Permenkes 2/2023 Pasal 6 & Lamp. II.B.1.b tentang higienitas udara dapur/KM; praktik desain hunian).
 */
export const ADJACENCY_RULES: readonly AdjacencyRule[] = [
  {
    a: "teras",
    b: "ruang_tamu",
    level: "wajib",
    weight: 18,
    reason: "Akses utama tamu dari teras langsung menuju ruang tamu",
  },
  {
    a: "carport",
    b: "teras",
    level: "wajib",
    weight: 16,
    reason: "Kedekatan carport dan teras memudahkan akses penghuni dari kendaraan ke pintu masuk",
  },
  {
    a: "ruang_makan",
    b: "dapur",
    level: "wajib",
    weight: 15,
    reason: "Sirkulasi saji makanan langsung antara dapur dan ruang makan",
  },
  {
    a: "ruang_keluarga",
    b: "ruang_makan",
    level: "sebaiknya",
    weight: 10,
    reason: "Keterbukaan visual dan aliran aktivitas harian keluarga",
  },
  {
    a: "ruang_tamu",
    b: "ruang_keluarga",
    level: "sebaiknya",
    weight: 8,
    reason: "Transisi ruang publik menuju ruang semi-privat tanpa melewati zona privat",
  },
  {
    a: "dapur",
    b: "cuci",
    level: "sebaiknya",
    weight: 10,
    reason: "Pengelompokan area servis dan jaringan utilitas air kotor",
  },
  {
    a: "tangga",
    b: "ruang_keluarga",
    level: "sebaiknya",
    weight: 9,
    reason: "Tangga terakses nyaman dari pusat sirkulasi/ruang keluarga",
  },
  {
    a: "kamar_utama",
    b: "kamar_mandi",
    level: "boleh",
    weight: 3,
    reason: "KM dalam untuk kamar utama diperbolehkan jika masih ada KM umum yang mudah diakses",
  },
  {
    a: "kamar_mandi",
    b: "ruang_tamu",
    level: "hindari",
    weight: -16,
    reason: "KM/WC sebaiknya tidak langsung terlihat atau bersebelahan pintu dengan ruang tamu/entri utama",
  },
  {
    a: "kamar_mandi",
    b: "teras",
    level: "hindari",
    weight: -14,
    reason: "KM/WC hindari berhadapan langsung dengan teras depan",
  },
  {
    a: "dapur",
    b: "kamar_utama",
    level: "hindari",
    weight: -8,
    reason: "Permenkes 2/2023 Pasal 6: udara kamar tidur harus bebas asap dapur",
  },
  {
    a: "dapur",
    b: "kamar_tidur",
    level: "hindari",
    weight: -7,
    reason: "Permenkes 2/2023 Pasal 6: kamar tidur diupayakan jauh dari asap dapur",
  },
  {
    a: "tangga",
    b: "teras",
    level: "hindari",
    weight: -8,
    reason: "Tangga sebaiknya tidak langsung di depan pintu masuk utama",
  },
];

export function getAdjacencyRule(a: RoomFunction, b: RoomFunction): AdjacencyRule | undefined {
  return ADJACENCY_RULES.find((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a));
}

/** Cek apakah dua ruang di lantai yang sama bersinggungan wall >= minEdgeM. */
export function roomsShareWall(a: Room, b: Room, minEdgeM = 0.6): boolean {
  if ((a.level ?? 0) !== (b.level ?? 0)) return false;
  return sharedEdgeLength(a.polygon, b.polygon) >= minEdgeM;
}

/**
 * Evaluasi skor kepatuhan matriks adjacency (0..100), termasuk:
 * - Pasangan wajib/sebaiknya/hindari antar-ruang per lantai
 * - Penempatan carport menempel tepi depan (y = 0)
 * - Penumpukan area basah antar lantai (kamar_mandi / dapur / cuci L2 di atas basah L1)
 */
export function evaluateAdjacencyScore(rooms: readonly Room[], footprint: Polygon): number {
  const fpBox = boundingBox(footprint);
  const byLevel = new Map<number, Room[]>();
  for (const r of rooms) {
    const lv = r.level ?? 0;
    const arr = byLevel.get(lv) ?? [];
    arr.push(r);
    byLevel.set(lv, arr);
  }

  let achieved = 0;
  let maxPossible = 0;

  // 1. Cek kedekatan carport dengan batas depan y = 0
  for (const r of byLevel.get(0) ?? []) {
    if (r.fungsi === "carport" || r.fungsi === "teras") {
      maxPossible += 12;
      const box = boundingBox(r.polygon);
      if (Math.abs(box.y - fpBox.y) <= EVALUATE_THRESHOLDS.frontEdgeToleranceM) {
        achieved += 12;
      }
    }
  }

  // 2. Cek aturan pasangan per lantai
  for (const levelRooms of byLevel.values()) {
    for (const rule of ADJACENCY_RULES) {
      const aRooms = levelRooms.filter((r) => r.fungsi === rule.a);
      const bRooms = levelRooms.filter((r) => r.fungsi === rule.b);
      if (aRooms.length === 0 || bRooms.length === 0) continue;

      if (rule.level === "wajib" || rule.level === "sebaiknya") {
        maxPossible += rule.weight;
        const connected = aRooms.some((a) => bRooms.some((b) => roomsShareWall(a, b, 0.6)));
        if (connected) {
          achieved += rule.weight;
        } else {
          // Bonus jarak dekat walaupun dipisahkan koridor sempit
          const minDist = Math.min(
            ...aRooms.flatMap((a) => {
              const ca = centroid(a.polygon);
              return bRooms.map((b) => {
                const cb = centroid(b.polygon);
                return Math.hypot(ca.x - cb.x, ca.y - cb.y);
              });
            }),
          );
          if (minDist <= 4.0) achieved += rule.weight * 0.4;
        }
      } else if (rule.level === "hindari") {
        maxPossible += Math.abs(rule.weight);
        const adjacent = aRooms.some((a) => bRooms.some((b) => roomsShareWall(a, b, 0.4)));
        if (!adjacent) {
          achieved += Math.abs(rule.weight);
        }
      }
    }
  }

  // 3. Penumpukan ruang basah L2 di atas ruang basah L1 (pipa vertikal efisien)
  const wetFns = new Set<RoomFunction>(["kamar_mandi", "dapur", "cuci"]);
  const l0Wet = (byLevel.get(0) ?? []).filter((r) => wetFns.has(r.fungsi));
  const l1Wet = (byLevel.get(1) ?? []).filter((r) => wetFns.has(r.fungsi));
  if (l0Wet.length > 0 && l1Wet.length > 0) {
    maxPossible += 12;
    const stacked = l1Wet.some((w1) => {
      const c1 = centroid(w1.polygon);
      return l0Wet.some((w0) => {
        const c0 = centroid(w0.polygon);
        return Math.hypot(c1.x - c0.x, c1.y - c0.y) <= 2.4;
      });
    });
    if (stacked) achieved += 12;
  }

  if (maxPossible <= 0) return 100;
  return Math.max(0, Math.min(100, Math.round((achieved / maxPossible) * 100)));
}
