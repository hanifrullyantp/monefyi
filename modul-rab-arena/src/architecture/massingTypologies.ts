import type { Footprint, FootprintShape, Pt } from "../data/types";
import { mulberry32 } from "../engine/prng";
import {
  boundingBox,
  countReflexVertices,
  ensureCCW,
  isOrthogonalPolygon,
  isSimplePolygon,
  polygonArea,
  polygonPerimeter,
  round2,
} from "../geometry/polygon";
import {
  computePolygonColumnSites,
  computePolygonalRoofTakeoff,
  type PolygonColumnSites,
  type PolygonalRoofTakeoff,
} from "../geometry/structuralTakeoff";
import { planGardens, type GardenZone } from "./openingsAndBioclimatic";

/* ============================================================================
 * FASE 1 — Generator Tipologi Massa Non-Kotak
 * Koordinat lokal: x = kiri→kanan, y = depan (jalan di y≈0) → belakang.
 * Deterministik: seed sama → kandidat & geometri identik.
 * ========================================================================== */

export type MassingTypologyId =
  | "RECTANGULAR"
  | "L_SHAPE_GARDEN"
  | "U_COURTYARD"
  | "INNER_COURTYARD"
  | "PAVILION_BREEZEWAY"
  | "H_SHAPE"
  | "STAGGERED_STEPPING"
  | "CORNER_HOOK_DUAL_FACADE"
  | "VOID_MEZZANINE_2F";

export interface MassingInput {
  landWidthM: number;
  landDepthM: number;
  floors: number;
  /** Target luas lantai tipikal (m²). */
  levelAreaM2: number;
  gsbFrontM?: number;
  sideSetbackM?: number;
  rearSetbackM?: number;
  kdbMaxRatio?: number;
  kdhMinRatio?: number;
  roadSides?: ("front" | "left" | "right" | "back")[];
  lotShape?: "persegi" | "hook" | "sempit" | "trapesium";
  preferredTypology?: MassingTypologyId | null;
  style?: string;
  seed?: number;
}

export interface MassingLevelFootprint {
  level: number;
  polygon: Pt[];
  voidPolygons: Pt[][];
}

export interface MassingCandidate {
  id: string;
  typology: MassingTypologyId;
  label: string;
  description: string;
  style: string;
  levels: MassingLevelFootprint[];
  footprintAreaM2: number;
  totalAreaM2: number;
  perimeterM: number;
  cornerCount: number;
  reflexVertexCount: number;
  kdbRatio: number;
  kdbMaxRatio: number;
  kdbOk: boolean;
  kdhRatio: number;
  kdhMinRatio: number;
  kdhOk: boolean;
  gsbOk: boolean;
  gsbFrontM: number;
  gardens: GardenZone[];
  roof: PolygonalRoofTakeoff;
  columnSites: PolygonColumnSites;
  score: number;
  rationale: string[];
}

interface TypologyMeta {
  label: string;
  description: string;
  gardenStrategy: string;
}

export const MASSING_CATALOG: Record<MassingTypologyId, TypologyMeta> = {
  RECTANGULAR: {
    label: "Massa Persegi Panjang",
    description: "Massa dasar persegi panjang efisien untuk lahan kecil/sempit dengan KDB tinggi.",
    gardenStrategy: "Taman depan & belakang linear",
  },
  L_SHAPE_GARDEN: {
    label: "Massa L Peluk Taman (L-Shape Garden)",
    description:
      "Massa berbentuk L yang memeluk taman samping/belakang sehingga keluarga, ruang makan, dan kamar utama mendapat bukaan langsung ke taman.",
    gardenStrategy: "Taman samping-belakang di sudut takikan L",
  },
  U_COURTYARD: {
    label: "Massa U Taman Dalam (U-Courtyard)",
    description:
      "Dua sayap massa memeluk taman tengah terbuka ke belakang; ruang tengah tetap terang dan bernapas.",
    gardenStrategy: "Inner courtyard di takik tengah belakang",
  },
  INNER_COURTYARD: {
    label: "Massa C Inner Courtyard",
    description:
      "Massa memanjang dengan courtyard masuk dari samping untuk kavling sempit 5–7 m × 15–20 m (ruko/townhouse) agar tengah tetap terang.",
    gardenStrategy: "Lightwell inner courtyard di flank samping",
  },
  PAVILION_BREEZEWAY: {
    label: "Paviliun + Breezeway",
    description:
      "Zona publik (tamu/keluarga/dapur) dan privat (kamar) dipisah dua paviliun yang dihubungkan selasar kaca pengapit taman.",
    gardenStrategy: "Dua taman kantong (kiri & kanan) mengapit breezeway",
  },
  H_SHAPE: {
    label: "Massa H (Dual Pavilion)",
    description:
      "Dua bar massa sejajar terhubung inti tengah lebar — pencahayaan dua sisi dan zonasi publik-privat tegas.",
    gardenStrategy: "Taman kantong ganda di flank kiri-kanan",
  },
  STAGGERED_STEPPING: {
    label: "Massa Bertingkat Stepping",
    description:
      "Fasad dan dinding samping maju-mundur membentuk teras teduh, bay window, carport terintegrasi, dan bayangan fasad alami.",
    gardenStrategy: "Teras/planter menghadap fasad depan",
  },
  CORNER_HOOK_DUAL_FACADE: {
    label: "Massa Hook Sudut (Dual Facade)",
    description:
      "Khusus lahan sudut 2 muka jalan: akses tamu utama & carport/servis dipisah dari sisi jalan berbeda dengan fasad ganda.",
    gardenStrategy: "Taman sudut + halaman servis sisi jalan kedua",
  },
  VOID_MEZZANINE_2F: {
    label: "Massa 2 Lantai + Void Mezzanine",
    description:
      "Rumah 2 lantai dengan ruang keluarga double-height void yang menghubungkan visual dan aliran udara Lantai 1–2.",
    gardenStrategy: "Taman L + void vertikal sebagai stack-effect",
  },
};

const TYPOLOGY_ORDER: MassingTypologyId[] = [
  "RECTANGULAR",
  "L_SHAPE_GARDEN",
  "U_COURTYARD",
  "INNER_COURTYARD",
  "PAVILION_BREEZEWAY",
  "H_SHAPE",
  "STAGGERED_STEPPING",
  "CORNER_HOOK_DUAL_FACADE",
  "VOID_MEZZANINE_2F",
];

interface Envelope {
  x0: number;
  y0: number;
  w: number;
  h: number;
}

function buildableEnvelope(input: MassingInput): Envelope {
  const W = Math.max(3, input.landWidthM);
  const D = Math.max(3, input.landDepthM);
  let side = input.sideSetbackM ?? (W < 7 ? 0.5 : 1.0);
  let gsb = input.gsbFrontM ?? (D < 10 ? 2 : 3);
  let rear = input.rearSetbackM ?? (D < 10 ? 1 : 1.5);
  // Jaga agar amplop tetap minimal 3×3 m
  if (W - 2 * side < 3) side = Math.max(0, (W - 3) / 2);
  if (D - gsb - rear < 3) {
    const excess = gsb + rear - (D - 3);
    const cut = excess / 2;
    gsb = Math.max(0, gsb - cut);
    rear = Math.max(0, rear - cut);
  }
  return { x0: side, y0: gsb, w: Math.max(3, W - 2 * side), h: Math.max(3, D - gsb - rear) };
}

interface ShapeDraft {
  polygon: Pt[];
  voidPolygons: Pt[][];
  variant: string;
}

function shapeForTypology(
  typology: MassingTypologyId,
  env: Envelope,
  input: MassingInput,
  rand: () => number,
): ShapeDraft {
  const { x0, y0, w, h } = env;
  const pt = (x: number, y: number): Pt => ({ x: round2(x0 + x), y: round2(y0 + y) });
  const jitter = (base: number, spread: number) => base + rand() * spread;
  let pts: Pt[] = [];
  let voids: Pt[][] = [];
  let variant = "default";

  switch (typology) {
    case "RECTANGULAR": {
      pts = [pt(0, 0), pt(w, 0), pt(w, h), pt(0, h)];
      break;
    }
    case "L_SHAPE_GARDEN":
    case "VOID_MEZZANINE_2F": {
      const cutW = w * jitter(0.34, 0.08);
      const cutD = h * jitter(0.38, 0.08);
      const mirror = rand() > 0.5;
      const base: [number, number][] = [
        [0, 0],
        [w, 0],
        [w, h - cutD],
        [w - cutW, h - cutD],
        [w - cutW, h],
        [0, h],
      ];
      pts = base.map(([x, y]) => pt(mirror ? w - x : x, y));
      variant = mirror ? "L_mirrored" : "L_rear_right";
      if (typology === "VOID_MEZZANINE_2F") {
        const vw = Math.min(3.4, w * 0.45);
        const vd = Math.min(2.8, h * 0.32);
        const vx = (w - vw) / 2;
        const vy = Math.max(0.6, h * 0.14);
        voids = [[pt(vx, vy), pt(vx + vw, vy), pt(vx + vw, vy + vd), pt(vx, vy + vd)]];
        variant = "L_with_void";
      }
      break;
    }
    case "U_COURTYARD": {
      const narrow = w < 7;
      const notchW = w * (narrow ? 0.34 : jitter(0.4, 0.06));
      const notchD = h * jitter(0.42, 0.1);
      const nx1 = (w - notchW) / 2;
      const nx2 = nx1 + notchW;
      pts = [
        pt(0, 0),
        pt(w, 0),
        pt(w, h),
        pt(nx2, h),
        pt(nx2, h - notchD),
        pt(nx1, h - notchD),
        pt(nx1, h),
        pt(0, h),
      ];
      variant = "U_rear_courtyard";
      break;
    }
    case "INNER_COURTYARD": {
      const notchW = w * jitter(0.26, 0.06);
      const notchD = h * jitter(0.26, 0.08);
      const ny1 = h * 0.28;
      const ny2 = Math.min(h - 0.8, ny1 + notchD);
      const side = rand() > 0.5 ? "right" : "left";
      const base: [number, number][] = [
        [0, 0],
        [w, 0],
        [w, ny1],
        [w - notchW, ny1],
        [w - notchW, ny2],
        [w, ny2],
        [w, h],
        [0, h],
      ];
      pts = base.map(([x, y]) => pt(side === "right" ? x : w - x, y));
      variant = `C_${side}_courtyard`;
      break;
    }
    case "PAVILION_BREEZEWAY":
    case "H_SHAPE": {
      const isH = typology === "H_SHAPE";
      const dFront = h * jitter(isH ? 0.34 : 0.3, 0.05);
      const dRear = h * jitter(isH ? 0.36 : 0.34, 0.05);
      const bw = w * (isH ? jitter(0.4, 0.05) : jitter(0.3, 0.06));
      const bx1 = (w - bw) / 2;
      const bx2 = bx1 + bw;
      const y1 = dFront;
      const y2 = Math.max(y1 + 1.2, h - dRear);
      pts = [
        pt(0, 0),
        pt(w, 0),
        pt(w, y1),
        pt(bx2, y1),
        pt(bx2, y2),
        pt(w, y2),
        pt(w, h),
        pt(0, h),
        pt(0, y2),
        pt(bx1, y2),
        pt(bx1, y1),
        pt(0, y1),
      ];
      variant = isH ? "H_bridge_wide" : "breezeway_glass";
      break;
    }
    case "STAGGERED_STEPPING": {
      const w1 = w * jitter(0.34, 0.05);
      const w2 = w * jitter(0.68, 0.06);
      const s1 = h * jitter(0.04, 0.03);
      const s2 = Math.min(h * 0.2, h * jitter(0.09, 0.04));
      pts = [
        pt(0, h),
        pt(0, s1),
        pt(w1, s1),
        pt(w1, 0),
        pt(w2, 0),
        pt(w2, s2),
        pt(w, s2),
        pt(w, h),
      ];
      variant = "front_stepping_3";
      break;
    }
    case "CORNER_HOOK_DUAL_FACADE": {
      const wingW = w * jitter(0.38, 0.05);
      const barD = h * jitter(0.4, 0.06);
      const roads = input.roadSides ?? ["front"];
      const sideRoadLeft = roads.includes("left") && !roads.includes("right");
      const base: [number, number][] = [
        [0, 0],
        [w, 0],
        [w, h],
        [w - wingW, h],
        [w - wingW, barD],
        [0, barD],
      ];
      pts = base.map(([x, y]) => pt(sideRoadLeft ? w - x : x, y));
      variant = sideRoadLeft ? "hook_left_road" : "hook_right_road";
      break;
    }
  }

  let polygon = ensureCCW(pts.map((p) => ({ ...p })));
  return { polygon, voidPolygons: voids.map((v) => ensureCCW(v)), variant };
}

function scalePolygonAbout(poly: Pt[], factor: number): Pt[] {
  if (Math.abs(factor - 1) < 0.001) return poly;
  const box = boundingBox(poly);
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  return poly.map((p) => ({ x: round2(cx + (p.x - cx) * factor), y: round2(cy + (p.y - cy) * factor) }));
}

export function toFootprintFromPolygon(polygon: Pt[], shape?: FootprintShape): Footprint {
  const box = boundingBox(polygon);
  return {
    shape: shape ?? (polygon.length <= 4 ? "persegi" : isOrthogonalPolygon(polygon) ? "polygon" : "polygon"),
    width: round2(box.w),
    depth: round2(box.h),
    points: polygon.map((p) => ({ x: round2(p.x), y: round2(p.y) })),
  };
}

function enclosesPolygon(outer: Pick<Pt, "x" | "y">[] & { x0?: number }, inner: Pt[]): boolean {
  // Dipakai untuk cek GSB: seluruh verteks berada di dalam amplop buildable.
  const env = outer as unknown as Envelope;
  return inner.every(
    (p) => p.x >= env.x0 - 0.011 && p.x <= env.x0 + env.w + 0.011 && p.y >= env.y0 - 0.011 && p.y <= env.y0 + env.h + 0.011,
  );
}

/** Bangun satu kandidat massa untuk tipologi tertentu (deterministik per seed). */
export function buildMassingCandidate(
  typology: MassingTypologyId,
  input: MassingInput,
): MassingCandidate | null {
  if (typology === "VOID_MEZZANINE_2F" && (input.floors ?? 1) < 2) return null;
  const seed = (input.seed ?? 1) >>> 0;
  const orderIdx = TYPOLOGY_ORDER.indexOf(typology);
  const rand = mulberry32(seed * 7919 + (orderIdx + 1) * 104729);
  const env = buildableEnvelope(input);
  const W = Math.max(3, input.landWidthM);
  const D = Math.max(3, input.landDepthM);
  const landArea = W * D;
  const kdbMaxRatio = input.kdbMaxRatio ?? 0.6;
  const kdhMinRatio = input.kdhMinRatio ?? 0.2;
  const maxFootprintArea = kdbMaxRatio * landArea;
  const targetLevelArea = Math.max(12, Math.min(input.levelAreaM2, maxFootprintArea * 0.98));

  const draft = shapeForTypology(typology, env, input, rand);
  let polygon = draft.polygon;
  const baseArea = polygonArea(polygon);
  const envArea = env.w * env.h;
  // Batasi ke KDB & target luas lantai; tetap di dalam amplop karena skala dari pusat.
  let factor = 1;
  if (baseArea > targetLevelArea) factor = Math.sqrt(targetLevelArea / baseArea);
  else if (baseArea > envArea) factor = Math.sqrt(envArea / baseArea);
  polygon = scalePolygonAbout(polygon, factor);
  const voidPolygons = draft.voidPolygons.map((v) => scalePolygonAbout(v, factor));
  if (!isSimplePolygon(polygon) || polygonArea(polygon) < 4) return null;

  const footprintArea = round2(polygonArea(polygon));
  const perimeter = round2(polygonPerimeter(polygon));
  const reflex = countReflexVertices(polygon);
  const floorCount = Math.max(1, Math.floor(input.floors ?? 1));
  const levels: MassingLevelFootprint[] = [];
  for (let lv = 1; lv <= floorCount; lv++) {
    levels.push({
      level: lv,
      polygon,
      voidPolygons: lv === 2 && voidPolygons.length ? voidPolygons : [],
    });
  }

  const site = { x: 0, y: 0, w: W, h: D };
  const gardenPlan = planGardens({
    site,
    footprints: [polygon],
    kdhMinRatio,
    frontSetbackM: input.gsbFrontM,
  });

  const roof = computePolygonalRoofTakeoff(
    polygon,
    typology === "VOID_MEZZANINE_2F" || typology === "INNER_COURTYARD" ? "limasan" : typology === "STAGGERED_STEPPING" ? "dak" : "pelana",
    typology === "STAGGERED_STEPPING" ? 0 : 30,
    0.5,
  );
  const columnSites = computePolygonColumnSites(polygon, 3.6);

  const kdbRatio = round2(footprintArea / landArea * 100) / 100;
  const kdbOk = footprintArea <= maxFootprintArea + 0.05;
  const gsbOk = enclosesPolygon(env as unknown as Pick<Pt, "x" | "y">[] & { x0?: number }, polygon) &&
    polygon.every((p) => p.y >= (input.gsbFrontM ?? 0) - 0.011);
  const kdhOk = gardenPlan.kdhOk;
  const compactness = perimeter > 0 ? (4 * Math.PI * footprintArea) / (perimeter * perimeter) : 0;

  const meta = MASSING_CATALOG[typology];
  const rationale: string[] = [
    `Luas tapak ${footprintArea.toFixed(1)} m² (KDB ${(kdbRatio * 100).toFixed(0)}% ≤ ${(kdbMaxRatio * 100).toFixed(0)}%).`,
    `Keliling poligon ${perimeter.toFixed(1)} m, ${polygon.length} verteks (${reflex} sudut cekung) — sudut kolom praktis otomatis di setiap verteks.`,
    `Atap ${roof.wingKind} ${roof.wings.length} sayap: luas ${roof.roofAreaM2.toFixed(1)} m², nok ${roof.ridgeLengthM.toFixed(1)} m, talang ${roof.gutterLengthM.toFixed(1)} m, ${roof.downpipeCount} downpipe.`,
    `KDH ${(gardenPlan.kdhRatio * 100).toFixed(0)}% (target ≥ ${(kdhMinRatio * 100).toFixed(0)}%), ${gardenPlan.gardens.length} zona taman.`,
  ];
  if (typology === "VOID_MEZZANINE_2F" && voidPolygons.length) {
    rationale.push("Void lantai 2 di atas ruang keluarga untuk double-height & stack-effect ventilasi.");
  }

  let score = 50;
  score += kdbOk ? 12 : -30;
  score += kdhOk ? 10 : -10;
  score += gsbOk ? 8 : -20;
  score += compactness * 10;
  score -= Math.max(0, reflex - 2) * 0.8;
  score += Math.min(6, gardenPlan.gardens.length) * 2;
  if (input.preferredTypology === typology) score += 15;
  const lotShape = input.lotShape ?? (W <= 7 ? "sempit" : (input.roadSides?.length ?? 1) >= 2 ? "hook" : "persegi");
  if (lotShape === "hook") score += typology === "CORNER_HOOK_DUAL_FACADE" ? 22 : 0;
  if (lotShape === "sempit") {
    score += ["INNER_COURTYARD", "U_COURTYARD", "VOID_MEZZANINE_2F", "RECTANGULAR"].includes(typology) ? 8 : 0;
  }
  if (floorCount >= 2 && typology === "VOID_MEZZANINE_2F") score += 8;
  if (typology === "PAVILION_BREEZEWAY" || typology === "H_SHAPE" || typology === "L_SHAPE_GARDEN") score += 4;
  score = Math.round(Math.max(0, Math.min(100, score)) * 10) / 10;

  return {
    id: `massing_${typology.toLowerCase()}_s${seed}`,
    typology,
    label: meta.label,
    description: meta.description,
    style: input.style ?? "tropis_modern",
    levels,
    footprintAreaM2: footprintArea,
    totalAreaM2: round2(footprintArea * floorCount),
    perimeterM: perimeter,
    cornerCount: polygon.length,
    reflexVertexCount: reflex,
    kdbRatio,
    kdbMaxRatio,
    kdbOk,
    kdhRatio: gardenPlan.kdhRatio,
    kdhMinRatio,
    kdhOk,
    gsbOk,
    gsbFrontM: input.gsbFrontM ?? 0,
    gardens: gardenPlan.gardens,
    roof,
    columnSites,
    score,
    rationale,
  };
}

/** Hasilkan seluruh kandidat tipologi yang layak untuk konteks lahan (terurut skor menurun). */
export function generateMassingCandidates(input: MassingInput): MassingCandidate[] {
  const candidates: MassingCandidate[] = [];
  for (const typology of TYPOLOGY_ORDER) {
    if (typology === "VOID_MEZZANINE_2F" && (input.floors ?? 1) < 2) continue;
    const cand = buildMassingCandidate(typology, input);
    if (cand) candidates.push(cand);
  }
  return candidates.sort((a, b) => b.score - a.score || a.typology.localeCompare(b.typology));
}

/** Keberagaman tipologi: jumlah tipologi unik dengan KDB/GSB valid. */
export function summarizeMassingDiversity(candidates: readonly MassingCandidate[]): {
  count: number;
  distinctTypologies: number;
  validCount: number;
  avgScore: number;
  maxReflexVertices: number;
} {
  const distinct = new Set(candidates.map((c) => c.typology));
  const valid = candidates.filter((c) => c.kdbOk && c.gsbOk);
  const avg = candidates.length ? candidates.reduce((s, c) => s + c.score, 0) / candidates.length : 0;
  return {
    count: candidates.length,
    distinctTypologies: distinct.size,
    validCount: valid.length,
    avgScore: Math.round(avg * 10) / 10,
    maxReflexVertices: candidates.reduce((m, c) => Math.max(m, c.reflexVertexCount), 0),
  };
}
