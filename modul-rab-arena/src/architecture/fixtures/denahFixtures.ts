import type { LayoutBrief } from "../../data/types";

export interface DenahExtendedRequirements {
  carportCars: 0 | 1 | 2;
  hasPool?: boolean;
  isHook?: boolean;
  roadSides?: number[];
  desiredShape?: "persegi" | "L" | "courtyard" | "U" | "bebas";
  lotWidthM: number;
  lotDepthM: number;
  setbacks?: { front: number; left: number; right: number; back: number };
  freeText?: string;
}

export interface DenahFixture {
  id: string;
  title: string;
  category: "feasible" | "infeasible";
  expectedInfeasibleReason?: string;
  brief: LayoutBrief;
  extendedRequirements: DenahExtendedRequirements;
}

/**
 * 12 fixture uji untuk audit baseline & regresi Generator Denah v2:
 * mencakup lahan kompak, sedang, kotak, carport 2 mobil, kasus screenshot 9 Des 2026,
 * 2 lantai, lahan hook + kolam, courtyard, tanpa carport, serta brief mustahil.
 */
export const DENAH_FIXTURES: readonly DenahFixture[] = [
  {
    id: "f01-compact-6x15-1l-2kt",
    title: "Rumah Kompak 6×15 m · 45 m² · 1L · 2 KT · 1 Carport",
    category: "feasible",
    brief: {
      area: 45,
      floors: 1,
      bedrooms: 2,
      bathrooms: 1,
      landWidth: 6,
      landDepth: 15,
      roadDirection: 0,
      typologyHint: null,
      seed: 101,
    },
    extendedRequirements: {
      carportCars: 1,
      lotWidthM: 6,
      lotDepthM: 15,
      setbacks: { front: 3, left: 0, right: 0, back: 1.5 },
      desiredShape: "persegi",
      freeText: "Rumah tipe 45 kompak di kavling 6×15 m, 2 kamar tidur, 1 kamar mandi, 1 carport mobil.",
    },
  },
  {
    id: "f02-medium-8x12-1l-3kt",
    title: "Rumah Menengah 8×12 m · 65 m² · 1L · 3 KT · 2 KM · 1 Carport",
    category: "feasible",
    brief: {
      area: 65,
      floors: 1,
      bedrooms: 3,
      bathrooms: 2,
      landWidth: 8,
      landDepth: 12,
      roadDirection: 90,
      typologyHint: null,
      seed: 102,
    },
    extendedRequirements: {
      carportCars: 1,
      lotWidthM: 8,
      lotDepthM: 12,
      setbacks: { front: 3, left: 0, right: 0, back: 1.5 },
      desiredShape: "bebas",
      freeText: "Rumah 1 lantai luas 65 m² di lahan 8×12 m hadap timur (90°), 3 kamar tidur, 2 kamar mandi, 1 carport.",
    },
  },
  {
    id: "f03-square-10x10-1l-3kt",
    title: "Kavling Kotak 10×10 m · 70 m² · 1L · 3 KT · Bentuk L",
    category: "feasible",
    brief: {
      area: 70,
      floors: 1,
      bedrooms: 3,
      bathrooms: 2,
      landWidth: 10,
      landDepth: 10,
      roadDirection: 180,
      typologyHint: "L",
      seed: 103,
    },
    extendedRequirements: {
      carportCars: 1,
      lotWidthM: 10,
      lotDepthM: 10,
      setbacks: { front: 2.5, left: 0, right: 1, back: 1.5 },
      desiredShape: "L",
      freeText: "Kavling 10×10 m minta massa bentuk L, 3 kamar tidur, 2 kamar mandi, 1 mobil.",
    },
  },
  {
    id: "f04-carport2-10x15-1l-3kt",
    title: "Rumah 10×15 m · 95 m² · 1L · 3 KT · 2 KM · Carport 2 Mobil",
    category: "feasible",
    brief: {
      area: 95,
      floors: 1,
      bedrooms: 3,
      bathrooms: 2,
      landWidth: 10,
      landDepth: 15,
      roadDirection: 0,
      typologyHint: null,
      seed: 104,
    },
    extendedRequirements: {
      carportCars: 2,
      lotWidthM: 10,
      lotDepthM: 15,
      setbacks: { front: 3, left: 0, right: 0, back: 2 },
      desiredShape: "bebas",
      freeText: "Rumah 1 lantai 95 m², 3 KT, 2 KM, wajib carport 2 mobil (≥ 25 m²).",
    },
  },
  {
    id: "f05-screenshot-repro-8x12-2kt-2car",
    title: "Repro Screenshot 9 Des 2026 · 8×12 m · 54 m² · 2 KT · 2 Carport",
    category: "infeasible",
    expectedInfeasibleReason:
      "Carport 2 mobil saja membutuhkan ≥ 25 m² (5×5 m); di total luas 54 m² hanya tersisa ≤ 29 m² untuk teras, ruang tamu, makan, dapur (≥ 4,5 m²), KM (≥ 3 m²), dan 2 KT (≥ 9 + 7,2 m²).",
    brief: {
      area: 54,
      floors: 1,
      bedrooms: 2,
      bathrooms: 1,
      landWidth: 8,
      landDepth: 12,
      roadDirection: 0,
      typologyHint: null,
      seed: 105,
    },
    extendedRequirements: {
      carportCars: 2,
      lotWidthM: 8,
      lotDepthM: 12,
      setbacks: { front: 3, left: 0, right: 0, back: 1.5 },
      desiredShape: "bebas",
      freeText: "Repro screenshot: 54 m², 2 KT, 1 KM, minta carport 2 mobil di lahan 8×12 m.",
    },
  },
  {
    id: "f06-twofloor-6x15-2l-3kt",
    title: "Rumah 2 Lantai 6×15 m · 90 m² · 3 KT · 2 KM · 1 Carport",
    category: "feasible",
    brief: {
      area: 90,
      floors: 2,
      bedrooms: 3,
      bathrooms: 2,
      landWidth: 6,
      landDepth: 15,
      roadDirection: 0,
      typologyHint: null,
      seed: 106,
    },
    extendedRequirements: {
      carportCars: 1,
      lotWidthM: 6,
      lotDepthM: 15,
      setbacks: { front: 3, left: 0, right: 0, back: 2 },
      desiredShape: "persegi",
      freeText: "Rumah 2 lantai total 90 m² di kavling 6×15 m, 3 KT, 2 KM, tangga nyaman, 1 mobil.",
    },
  },
  {
    id: "f07-twofloor-8x15-2l-4kt",
    title: "Rumah 2 Lantai 8×15 m · 130 m² · 4 KT · 3 KM · Carport 2 Mobil",
    category: "feasible",
    brief: {
      area: 130,
      floors: 2,
      bedrooms: 4,
      bathrooms: 3,
      landWidth: 8,
      landDepth: 15,
      roadDirection: 270,
      typologyHint: null,
      seed: 107,
    },
    extendedRequirements: {
      carportCars: 2,
      lotWidthM: 8,
      lotDepthM: 15,
      setbacks: { front: 3, left: 0, right: 1, back: 2 },
      desiredShape: "bebas",
      freeText: "Rumah 2 lantai 130 m², 4 KT, 3 KM, carport 2 mobil, hadap barat (270°).",
    },
  },
  {
    id: "f08-hook-18x12-2l-4kt-pool",
    title: "Rumah Hook 18×12 m · 180 m² · 2L · 4 KT · 3 KM · 2 Carport · Kolam",
    category: "feasible",
    brief: {
      area: 180,
      floors: 2,
      bedrooms: 4,
      bathrooms: 3,
      landWidth: 18,
      landDepth: 12,
      roadDirection: 0,
      typologyHint: "L",
      seed: 108,
    },
    extendedRequirements: {
      carportCars: 2,
      hasPool: true,
      isHook: true,
      roadSides: [0, 90],
      lotWidthM: 18,
      lotDepthM: 12,
      setbacks: { front: 4, left: 0, right: 3, back: 2 },
      desiredShape: "L",
      freeText: "Lahan hook 18×12 m (jalan di sisi depan 0° dan samping kanan 90°), 2 lantai 180 m², 4 KT, 3 KM, 2 mobil, dan kolam renang.",
    },
  },
  {
    id: "f09-nocarport-6x10-1l-2kt",
    title: "Rumah Tanpa Carport 6×10 m · 36 m² · 1L · 2 KT · 1 KM",
    category: "feasible",
    brief: {
      area: 36,
      floors: 1,
      bedrooms: 2,
      bathrooms: 1,
      landWidth: 6,
      landDepth: 10,
      roadDirection: 0,
      typologyHint: null,
      seed: 109,
    },
    extendedRequirements: {
      carportCars: 0,
      lotWidthM: 6,
      lotDepthM: 10,
      setbacks: { front: 2, left: 0, right: 0, back: 1 },
      desiredShape: "persegi",
      freeText: "Rumah sederhana tipe 36 tanpa carport di lahan 6×10 m, 2 KT, 1 KM.",
    },
  },
  {
    id: "f10-courtyard-12x15-1l-3kt-pool",
    title: "Rumah Courtyard + Kolam 12×15 m · 110 m² · 1L · 3 KT · 2 KM",
    category: "feasible",
    brief: {
      area: 110,
      floors: 1,
      bedrooms: 3,
      bathrooms: 2,
      landWidth: 12,
      landDepth: 15,
      roadDirection: 180,
      typologyHint: "courtyard",
      seed: 110,
    },
    extendedRequirements: {
      carportCars: 1,
      hasPool: true,
      lotWidthM: 12,
      lotDepthM: 15,
      setbacks: { front: 3, left: 1, right: 1, back: 2 },
      desiredShape: "courtyard",
      freeText: "Rumah courtyard tropis 1 lantai 110 m² dengan kolam renang/taman dalam, 3 KT, 2 KM, 1 mobil.",
    },
  },
  {
    id: "f11-impossible-4kt-36m2",
    title: "Brief Mustahil · 6×10 m · 36 m² · 1L · 4 KT · 2 KM · 1 Carport",
    category: "infeasible",
    expectedInfeasibleReason:
      "4 KT (9,0 + 3×7,2 = 30,6 m²) + 2 KM (6,0 m²) + dapur (4,5 m²) + ruang tamu/sirkulasi + carport (12,5 m²) melampaui total 36 m².",
    brief: {
      area: 36,
      floors: 1,
      bedrooms: 4,
      bathrooms: 2,
      landWidth: 6,
      landDepth: 10,
      roadDirection: 0,
      typologyHint: null,
      seed: 111,
    },
    extendedRequirements: {
      carportCars: 1,
      lotWidthM: 6,
      lotDepthM: 10,
      setbacks: { front: 2, left: 0, right: 0, back: 1 },
      desiredShape: "persegi",
      freeText: "Mustahil: minta 4 kamar tidur, 2 kamar mandi, dan carport di luas bangunan 36 m².",
    },
  },
  {
    id: "f12-impossible-narrow-4x10-3kt-2car",
    title: "Lahan Sempit Mustahil · 4×10 m · 40 m² · 1L · 3 KT · 2 KM · 2 Carport",
    category: "infeasible",
    expectedInfeasibleReason:
      "Lebar lahan 4,0 m mustahil untuk carport 2 mobil berdampingan (butuh lebar ≥ 5,0 m) sekaligus 3 KT dan 2 KM dalam 40 m² 1 lantai.",
    brief: {
      area: 40,
      floors: 1,
      bedrooms: 3,
      bathrooms: 2,
      landWidth: 4,
      landDepth: 10,
      roadDirection: 0,
      typologyHint: null,
      seed: 112,
    },
    extendedRequirements: {
      carportCars: 2,
      lotWidthM: 4,
      lotDepthM: 10,
      setbacks: { front: 2, left: 0, right: 0, back: 1 },
      desiredShape: "persegi",
      freeText: "Lahan sangat sempit 4×10 m, 40 m², 1 lantai, minta 3 KT, 2 KM, dan carport 2 mobil.",
    },
  },
];

