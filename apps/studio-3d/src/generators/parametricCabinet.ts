// ParametricCabinet — satu builder geometri kabinet presisi tinggi yang dipakai bersama
// oleh generator interior (cabinets.ts) dan renderer arsitektur (buildCabinetDetail).
// Satuan kerja: milimeter. Origin: pusat lantai kabinet, depan menghadap +Z, kamera di +Z.
import * as THREE from 'three';
import type { CabinetDoorType } from '../architecture/contract';
import { addArchitecturalCreaseLines } from '../three/creaseEdges';

export const CABINET_BOARD_MM = 18;
export const CABINET_PLINTH_RECESS_MM = 28;
export const SLIDING_OVERLAP_MM = 28;
export const SLIDING_TRACK_GAP_MM = 22;
export const SLIDING_TRACK_INNER_Z_OFFSET_MM = 34;
export const SLIDING_TRACK_OUTER_Z_OFFSET_MM = 12;
export const ACCENT_BAND_HEIGHT_MM = 65;
export const ACCENT_BAND_HEIGHT_SINGLE_TIER_MM = 60;
export const ACCENT_BAND_PROTRUDE_MM = 16;
export const ACCENT_BAND_SIDE_PROTRUDE_MM = 6;
export const ACCENT_BAND_WOOD_LIP_MM = 18;
export const CROWN_MOLDING_HEIGHT_MM = 38;
export const SHELF_BRACKET_SIZE_MM = 22;
export const SHELF_BRACKET_DEPTH_MM = 16;
export const DEFAULT_WOOD_BASE_COLOR = '#A97B56';
export const DEFAULT_INTERIOR_COLOR = '#F5F5F3';
export const DEFAULT_STAINLESS_COLOR = '#F1F5F9';
export const CROWN_MOLDING_COLOR = '#CBD5E1';

export interface ParametricCabinetTier {
  hM: number;
  door: CabinetDoorType;
  doorCount: number;
  shelves: number;
  label?: string;
}

export interface ParametricCabinetSpec {
  tiers: ParametricCabinetTier[];
  bays: number;
  boardM: number;
  plinthM: number;
  crownMolding: boolean;
  handleless: boolean;
  grainDirection: 'vertical' | 'horizontal' | 'none';
  interiorColor: string;
  accentBand: {
    enabled: boolean;
    color: string;
    yBottomM?: number;
    heightM: number;
    wrapSides: boolean;
    metalness: number;
    roughness: number;
  };
  shelfSupport: 'standard' | 'l_bracket_white' | 'none';
}

export interface CabinetMaterialProvider {
  wood(baseColor: string, grain: 'vertical' | 'horizontal' | 'none'): THREE.Material;
  matte(color: string, roughness: number): THREE.Material;
  metal(color: string, metalness: number, roughness: number, envBoost: number): THREE.Material;
  emissive(color: string, intensity: number, opacity?: number): THREE.Material;
  glass(color: string, opacity: number, metalness: number): THREE.Material;
}

export interface CabinetExtras {
  glassStyle?: 'clear' | 'fluted' | 'none';
  glassFrameColor?: string;
  floatingShelf?: boolean;
  shelfLed?: boolean;
  underModule?: 'none' | 'open_cubby' | 'slim_hood_black';
  slot1Style?: 'none' | 'framed_pocket';
  sinkFinish?: 'steel' | 'matte_black';
}

export interface ParametricCabinetInput {
  wMm: number;
  dMm: number;
  /** Tinggi total unit (mm). Jika diberikan, tinggi tier di-scale agar plinth + body + crown tepat sama. */
  hMm?: number;
  baseColor: string;
  spec: ParametricCabinetSpec;
  isOpen?: boolean;
  extras?: CabinetExtras;
}

export interface BuiltCabinetPart extends THREE.Mesh {
  userData: {
    tag: string;
    [k: string]: unknown;
  };
}

function box(
  g: THREE.Group,
  geoCache: Map<string, THREE.BoxGeometry>,
  bw: number,
  bh: number,
  bd: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  tag: string,
  extra: Record<string, unknown> = {},
) {
  const key = `${bw}|${bh}|${bd}`;
  let geo = geoCache.get(key);
  if (!geo) {
    geo = new THREE.BoxGeometry(bw, bh, bd);
    geoCache.set(key, geo);
  }
  const m = new THREE.Mesh(geo, mat) as unknown as BuiltCabinetPart;
  m.position.set(x, y, z);
  m.userData = { tag, ...extra };
  if (tag === 'door-sliding' || tag === 'door-frame' || tag === 'door-track') {
    addArchitecturalCreaseLines(m, { opacity: tag === 'door-sliding' ? 0.18 : 0.1 });
  }
  g.add(m);
  return m;
}

/** Serat kayu vertikal prosedural (CanvasTexture) — aman dipanggil di lingkungan tanpa DOM. */
export function makeWoodGrainTexture(
  baseColor = DEFAULT_WOOD_BASE_COLOR,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * canvas.width;
    const w = 0.6 + Math.random() * 2.2;
    const alpha = 0.05 + Math.random() * 0.13;
    ctx.strokeStyle = Math.random() < 0.34 ? `rgba(60, 38, 20, ${alpha})` : `rgba(255, 236, 200, ${alpha * 0.8})`;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + (Math.random() - 0.5) * 6, canvas.height * 0.33, x + (Math.random() - 0.5) * 6, canvas.height * 0.66, x, canvas.height);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function tiersOf(spec: ParametricCabinetSpec): ParametricCabinetTier[] {
  return spec.tiers;
}

/** Kunci deterministik untuk SceneController: perubahan open/spesifikasi memicu rebuild. */
export function parametricCabinetKey(input: ParametricCabinetInput, open: boolean): string {
  const s = input.spec;
  return [
    input.wMm,
    input.dMm,
    input.baseColor,
    open ? 1 : 0,
    s.tiers.map((t) => `${t.hM}:${t.door}:${t.doorCount}:${t.shelves}`).join(','),
    s.bays,
    s.plinthM,
    s.crownMolding,
    s.interiorColor,
    s.accentBand.enabled ? s.accentBand.color : '-',
    s.accentBand.wrapSides ? 1 : 0,
    s.accentBand.yBottomM ?? '',
    s.shelfSupport,
    s.grainDirection,
    input.hMm ?? '',
  ].join('|');
}

/**
 * Bangun kabinet parametrik penuh: plint kaki mundur, karkas dua-permukaan (luar serat kayu
 * vertikal, dalam putih), tutup atas kedalaman penuh, sekat bay, ambalan putih + siku L,
 * daun geser handleless 2 jalur Z nyata, sabuk stainless pembungkus pipi, list plafon.
 */
export function buildParametricCabinet(
  mats: CabinetMaterialProvider,
  input: ParametricCabinetInput,
): THREE.Group {
  const { wMm: w, dMm: d, baseColor, spec, isOpen = false, extras = {} } = input;
  const g = new THREE.Group();
  g.name = 'parametric-cabinet';
  const geoCache = new Map<string, THREE.BoxGeometry>();

  const woodMat = mats.wood(baseColor, spec.grainDirection);
  const interiorMat = mats.matte(spec.interiorColor, 0.72);
  const bandMat = mats.metal(spec.accentBand.color, spec.accentBand.metalness, spec.accentBand.roughness, 1.35);
  const trackMat = mats.metal('#9CA3AF', 0.85, 0.32, 1.1);
  const crownMat = mats.matte(CROWN_MOLDING_COLOR, 0.5);
  const frameMat = mats.metal(extras.glassFrameColor ?? '#1E2022', 0.7, 0.35, 1.0);
  const blackMat = mats.matte('#1E2022', 0.45);
  const sinkMat = mats.metal(extras.sinkFinish === 'matte_black' ? '#232527' : '#C7CCD1', 0.9, extras.sinkFinish === 'matte_black' ? 0.55 : 0.1, 1.3);

  const board = Math.max(6, spec.boardM * 1000);
  const plinthH = spec.plinthM * 1000;
  const totalTierMmRaw = tiersOf(spec).reduce((s, t) => s + t.hM * 1000, 0);
  const hasCrown = Boolean(spec.crownMolding || (input.hMm ?? plinthH + totalTierMmRaw) >= 2400);
  const crownH = hasCrown ? CROWN_MOLDING_HEIGHT_MM : 0;
  const scale = input.hMm != null && totalTierMmRaw > 0
    ? Math.max(120, input.hMm - plinthH - crownH) / totalTierMmRaw
    : 1;
  const bodyH = totalTierMmRaw * scale;
  const totalH = plinthH + bodyH;

  // — Plint kaki: mundur 28 mm di depan, serat kayu eksterior —
  if (plinthH > 0) {
    box(g, geoCache, w - board * 2, plinthH, d - CABINET_PLINTH_RECESS_MM, woodMat, 0, plinthH / 2, -CABINET_PLINTH_RECESS_MM / 2, 'plinth');
  }

  // — Karkas: pipi kiri-kanan (eksterior kayu) + liner interior putih —
  box(g, geoCache, board, bodyH, d, woodMat, -w / 2 + board / 2, plinthH + bodyH / 2, 0, 'side-cheek');
  box(g, geoCache, board, bodyH, d, woodMat, w / 2 - board / 2, plinthH + bodyH / 2, 0, 'side-cheek');
  // Muka dalam pipi dilapisi putih
  box(g, geoCache, 4, bodyH - board * 2, d - board * 2, interiorMat, -w / 2 + board + 2, plinthH + bodyH / 2, 0, 'interior-liner');
  box(g, geoCache, 4, bodyH - board * 2, d - board * 2, interiorMat, w / 2 - board - 2, plinthH + bodyH / 2, 0, 'interior-liner');
  // Dinding punggung dalam putih
  box(g, geoCache, w - board * 2, bodyH - board * 2, 12, interiorMat, 0, plinthH + bodyH / 2, -d / 2 + 18, 'back-liner');

  const bays = spec.bays >= 1 && spec.bays <= 6 ? spec.bays : w >= 2000 ? 2 : 1;
  const innerW = w - board * 2;
  const bayInnerW = (innerW - (bays - 1) * board) / bays;

  const outerTrackZ = d / 2 - SLIDING_TRACK_OUTER_Z_OFFSET_MM;
  const innerTrackZ = d / 2 - SLIDING_TRACK_INNER_Z_OFFSET_MM;
  const doorThick = CABINET_BOARD_MM;

  let yMm = plinthH;
  let bandPlaced = false;
  let tierIndex = 0;
  const tierList = tiersOf(spec);
  for (const tier of tierList) {
    const th = tier.hM * 1000 * scale;
    // Dasar & tutup atas tier: kedalaman PENUH (tanpa bug d * 0.6)
    box(g, geoCache, w - board * 2, board, d, woodMat, 0, yMm + board / 2, 0, 'tier-floor');
    const isLastTier = tierIndex === tierList.length - 1;
    box(g, geoCache, w, board, d, woodMat, 0, yMm + th - board / 2, 0, 'top-cover', { depthMm: d });
    // Sisi bawah tutup atas dilapisi putih
    box(g, geoCache, w - board * 2, 4, d - board * 2, interiorMat, 0, yMm + th - board - 2, 0, 'interior-liner');

    // Sekat vertikal antar-bay (putih)
    for (let b = 1; b < bays; b++) {
      const dx = -innerW / 2 + b * bayInnerW + (b - 1) * board + board / 2;
      box(g, geoCache, board, th - board * 2, d - board * 2, interiorMat, dx, yMm + th / 2, 0, 'bay-divider');
    }

    // Ambalan putih per bay + siku L penahan putih
    const innerH = th - board * 2;
    for (let b = 0; b < bays; b++) {
      const bayLeft = -innerW / 2 + b * (bayInnerW + board);
      const bayCx = bayLeft + bayInnerW / 2;
      for (let sIdx = 1; sIdx <= tier.shelves; sIdx++) {
        const sy = yMm + board + (innerH * sIdx) / (tier.shelves + 1);
        box(g, geoCache, bayInnerW, board, d - board * 2, interiorMat, bayCx, sy, 0, 'shelf');
        if (spec.shelfSupport === 'l_bracket_white') {
          for (const sideSign of [-1, 1]) {
            const bx = bayCx + sideSign * (bayInnerW / 2 - SHELF_BRACKET_SIZE_MM / 2);
            box(g, geoCache, SHELF_BRACKET_SIZE_MM, SHELF_BRACKET_SIZE_MM, SHELF_BRACKET_DEPTH_MM, interiorMat, bx, sy - board / 2 - SHELF_BRACKET_SIZE_MM / 2, d / 2 - board - SHELF_BRACKET_DEPTH_MM / 2 - 4, 'shelf-bracket');
          }
        }
        if (extras.shelfLed) {
          box(g, geoCache, bayInnerW * 0.8, 6, 14, mats.emissive('#FFD9A0', 1.6), bayCx, sy - board / 2 - 4, d / 2 - 60, 'shelf-led');
        }
      }
    }

    // Daun pintu per bay
    const doorH = th - board - 8;
    const doorY = yMm + board + doorH / 2 + 4;
    const panelsPerBay =
      bays > 1 && tier.doorCount >= bays * 2
        ? Math.max(2, Math.round(tier.doorCount / bays))
        : Math.max(tier.doorCount > 0 ? 1 : 0, Math.ceil(tier.doorCount / bays));
    for (let b = 0; b < bays; b++) {
      const bayLeft = -innerW / 2 + b * (bayInnerW + board);
      const bayRight = bayLeft + bayInnerW;
      const bayCx = (bayLeft + bayRight) / 2;
      if (tier.door === 'sliding' && panelsPerBay > 0 && spec.handleless !== false) {
        const panelW = (bayInnerW + (panelsPerBay - 1) * SLIDING_OVERLAP_MM) / panelsPerBay;
        for (let p = 0; p < panelsPerBay; p++) {
          const isOuterTrack = p % 2 === 1;
          // Tertutup: rata tepi dalam bay (p=0 menempel bayLeft, p=terakhir menempel bayRight)
          const closedX = bayLeft + panelW / 2 + p * (panelW - SLIDING_OVERLAP_MM);
          // Terbuka: SELURUH panel bay menumpuk di satu sisi yang sama (tidak bertukar tempat)
          const stackRight = bays === 1 || b === 0;
          const openX = stackRight ? bayRight - panelW / 2 : bayLeft + panelW / 2;
          const mat = extras.glassStyle === 'fluted' && p === panelsPerBay - 1
            ? mats.glass('#DDE7EE', 0.55, 0.15)
            : woodMat;
          const door = box(g, geoCache, panelW, doorH, doorThick, mat, isOpen ? openX : closedX, doorY, isOuterTrack ? outerTrackZ : innerTrackZ, 'door-sliding', {
            closedX,
            openX,
            initialX: isOpen ? openX : closedX,
            track: isOuterTrack ? 'outer' : 'inner',
            bayIndex: b,
            panelW,
          });
          if (extras.glassStyle === 'fluted' && p === panelsPerBay - 1) {
            // Bingkai aluminium hitam di sekeliling daun kaca
            box(g, geoCache, panelW, 10, doorThick + 3, frameMat, closedX, doorY + doorH / 2 - 5, isOuterTrack ? outerTrackZ : innerTrackZ, 'door-frame');
            box(g, geoCache, panelW, 10, doorThick + 3, frameMat, closedX, doorY - doorH / 2 + 5, isOuterTrack ? outerTrackZ : innerTrackZ, 'door-frame');
          }
          void door;
        }
        // Profil rel aluminium tipis atas & bawah per jalur
        for (const tz of [innerTrackZ, outerTrackZ]) {
          box(g, geoCache, bayInnerW + SLIDING_OVERLAP_MM, 10, 14, trackMat, bayCx, yMm + board + 5, tz, 'door-track');
          box(g, geoCache, bayInnerW + SLIDING_OVERLAP_MM, 10, 14, trackMat, bayCx, yMm + th - board - 5, tz, 'door-track');
        }
      } else if ((tier.door === 'swing' || tier.door === 'flap_down') && panelsPerBay > 0) {
        // Daun ayun: pivot di tepi kiri bay (grup), rotasi -95deg saat terbuka
        const pivot = new THREE.Group();
        pivot.name = 'door-swing-pivot';
        pivot.position.set(bayLeft, doorY, outerTrackZ);
        const leaf = new THREE.Mesh(new THREE.BoxGeometry(bayInnerW, doorH, doorThick), woodMat) as unknown as BuiltCabinetPart;
        leaf.position.set(bayInnerW / 2, 0, 0);
        leaf.userData = { tag: 'door-swing', openAngle: tier.door === 'flap_down' ? -Math.PI / 2.2 : -Math.PI * 0.53, bayIndex: b };
        addArchitecturalCreaseLines(leaf, { opacity: 0.18 });
        pivot.add(leaf);
        if (isOpen) pivot.rotation.y = leaf.userData.openAngle as number;
        g.add(pivot);
      }
      // door 'open': tanpa daun
    }

    // Sabuk stainless mirror penahan pintu:
    // - multi-tier: HANYA di perbatasan Tier 1 ↔ Tier 2 (tidak di puncak plafon)
    // - 1-tier rendah (<= 1.2 m): sabuk 60 mm tepat di atas ambang pintu
    if (spec.accentBand.enabled && !bandPlaced) {
      const bandH = spec.accentBand.heightM * 1000;
      let bandY: number | null = null;
      if (tierList.length >= 2 && tierIndex === 0) {
        bandY = spec.accentBand.yBottomM != null
          ? spec.accentBand.yBottomM * 1000 + bandH / 2
          : yMm + th;
      } else if (tierList.length === 1 && totalH <= 1200) {
        bandY = yMm + th - ACCENT_BAND_HEIGHT_SINGLE_TIER_MM / 2 - 10;
      }
      if (bandY != null) {
        const outerDoorFrontZ = outerTrackZ + doorThick / 2;
        const bandFrontZ = outerDoorFrontZ + ACCENT_BAND_PROTRUDE_MM;
        box(g, geoCache, w, bandH, ACCENT_BAND_PROTRUDE_MM, bandMat, 0, bandY, bandFrontZ - ACCENT_BAND_PROTRUDE_MM / 2, 'accent-band-front');
        // Bibir kayu penahan pintu di bawah sabuk
        box(g, geoCache, w, ACCENT_BAND_WOOD_LIP_MM, 14, woodMat, 0, bandY - bandH / 2 - ACCENT_BAND_WOOD_LIP_MM / 2, bandFrontZ - 7, 'band-wood-lip');
        if (spec.accentBand.wrapSides) {
          // Sayap U membungkus pipi kiri & kanan dari depan sampai dinding belakang
          const wingLen = bandFrontZ - -d / 2;
          const wingCz = (bandFrontZ + -d / 2) / 2;
          box(g, geoCache, ACCENT_BAND_SIDE_PROTRUDE_MM, bandH, wingLen, bandMat, -w / 2 - ACCENT_BAND_SIDE_PROTRUDE_MM / 2 + 1, bandY, wingCz, 'accent-band-side-l');
          box(g, geoCache, ACCENT_BAND_SIDE_PROTRUDE_MM, bandH, wingLen, bandMat, w / 2 + ACCENT_BAND_SIDE_PROTRUDE_MM / 2 - 1, bandY, wingCz, 'accent-band-side-r');
        }
        bandPlaced = true;
      }
    }

    // List plafon (crown molding) di puncak kabinet teratas
    if (isLastTier && hasCrown) {
      box(g, geoCache, w, CROWN_MOLDING_HEIGHT_MM, board, crownMat, 0, plinthH + bodyH + CROWN_MOLDING_HEIGHT_MM / 2, d / 2 - board / 2, 'crown-molding');
    }

    yMm += th;
    tierIndex += 1;
  }

  // — Ekstra kitchen set modern —
  if (extras.floatingShelf) {
    box(g, geoCache, w * 0.7, board, d * 0.55, woodMat, 0, totalH + 260, d * 0.05, 'floating-shelf');
    if (extras.shelfLed !== false) {
      box(g, geoCache, w * 0.6, 6, 14, mats.emissive('#FFD9A0', 1.8), 0, totalH + 260 - board / 2 - 4, d * 0.18, 'shelf-led');
    }
  }
  if (extras.underModule === 'open_cubby') {
    box(g, geoCache, w * 0.5, 140, d * 0.7, interiorMat, -w * 0.22, plinthH / 2 + 70, 10, 'under-module-cubby');
  } else if (extras.underModule === 'slim_hood_black') {
    box(g, geoCache, w * 0.5, 120, d * 0.8, blackMat, 0, plinthH / 2 + 60, 0, 'under-module-hood');
  }
  if (extras.slot1Style === 'framed_pocket') {
    box(g, geoCache, w * 0.32, 180, 10, frameMat, 0, plinthH + bodyH * 0.62, d / 2 - 5, 'slot-framed-pocket');
    box(g, geoCache, w * 0.28, 150, 14, blackMat, 0, plinthH + bodyH * 0.62, d / 2 + 2, 'slot-framed-pocket');
  }
  if (extras.sinkFinish) {
    box(g, geoCache, w * 0.3, 60, d * 0.45, sinkMat, 0, plinthH + 10, d * 0.1, 'sink-basin');
    box(g, geoCache, 30, 260, 30, sinkMat, w * 0.28, plinthH + 130, d * 0.05, 'sink-tap');
  }

  return g;
}
