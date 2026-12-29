// 3D Intero — Preset Katalog Kitchen Set ACP Doff (10 Model, 6 Warna)
// Sumber: gambar referensi resmi "KATALOG KITCHEN SET ACP DOFF" (16:9).
// Koordinat crop/hotspot dinormalisasi 0..1 terhadap gambar katalog.
import type { CountertopType, DoorMaterial, KitchenShape } from '../types';

/** Lokasi gambar katalog (disalin dari lampiran pengguna). */
export const ACP_CATALOG_IMAGE_URL = '/catalog/katalog-acp-doff.jpg';

export type AcpColorId = 'asphalt' | 'dark_champagne' | 'silver' | 'white_doff' | 'light_wood' | 'dark_wood';

export interface AcpColorPreset {
  id: AcpColorId;
  name: string;
  subtitle: string;
  hex: string;
  doorMaterial: 'ACP';
  bodyFollowsDoor: true;
  sidesFollowDoor: true;
  toeKickFollowsDoor: true;
  interiorColor: string;
  roughness: number;
  metalness: number;
  woodGrain?: 'oak' | 'walnut';
  /** Warna handle gola/J-pull yang serasi — menghindari sabuk hitam #1A1A1A tebal di pintu terang/kayu. */
  recommendedHandleColor: string;
}

/** 6 Pilihan Warna ACP Doff — frameless, body/sisi/toe-kick mengikuti pintu. */
export const ACP_CATALOG_COLORS: Record<AcpColorId, AcpColorPreset> = {
  asphalt: {
    id: 'asphalt', name: 'Asphalt', subtitle: 'Matte Charcoal', hex: '#383B3F',
    doorMaterial: 'ACP', bodyFollowsDoor: true, sidesFollowDoor: true, toeKickFollowsDoor: true,
    interiorColor: '#F5F5F3', roughness: 0.74, metalness: 0.08,
    recommendedHandleColor: '#232528',
  },
  dark_champagne: {
    id: 'dark_champagne', name: 'Dark Champagne', subtitle: 'Matte Bronze', hex: '#8B7D6E',
    doorMaterial: 'ACP', bodyFollowsDoor: true, sidesFollowDoor: true, toeKickFollowsDoor: true,
    interiorColor: '#F5F5F3', roughness: 0.64, metalness: 0.22,
    recommendedHandleColor: '#665B4F',
  },
  silver: {
    id: 'silver', name: 'Silver', subtitle: 'Matte Silver', hex: '#B3B7BC',
    doorMaterial: 'ACP', bodyFollowsDoor: true, sidesFollowDoor: true, toeKickFollowsDoor: true,
    interiorColor: '#F5F5F3', roughness: 0.62, metalness: 0.26,
    recommendedHandleColor: '#8E9399',
  },
  white_doff: {
    id: 'white_doff', name: 'White Doff', subtitle: 'Matte White', hex: '#F2F2EE',
    doorMaterial: 'ACP', bodyFollowsDoor: true, sidesFollowDoor: true, toeKickFollowsDoor: true,
    interiorColor: '#F5F5F3', roughness: 0.76, metalness: 0.04,
    recommendedHandleColor: '#DCDCD6',
  },
  light_wood: {
    id: 'light_wood', name: 'Light Wood', subtitle: 'Matte Oak', hex: '#C8A882',
    doorMaterial: 'ACP', bodyFollowsDoor: true, sidesFollowDoor: true, toeKickFollowsDoor: true,
    interiorColor: '#F5F5F3', roughness: 0.75, metalness: 0.04, woodGrain: 'oak',
    recommendedHandleColor: '#9E805E',
  },
  dark_wood: {
    id: 'dark_wood', name: 'Dark Wood', subtitle: 'Matte Walnut', hex: '#684A36',
    doorMaterial: 'ACP', bodyFollowsDoor: true, sidesFollowDoor: true, toeKickFollowsDoor: true,
    interiorColor: '#F5F5F3', roughness: 0.74, metalness: 0.05, woodGrain: 'walnut',
    recommendedHandleColor: '#473122',
  },
};


export const ACP_CATALOG_COLOR_IDS: AcpColorId[] = ['asphalt', 'dark_champagne', 'silver', 'white_doff', 'light_wood', 'dark_wood'];

export interface NormalizedRect { x: number; y: number; w: number; h: number }

export interface AcpCatalogModel {
  /** Nomor model pada katalog (01..10). */
  code: string;
  title: string;
  subtitle: string;
  materialLabel: string;
  /** Crop foto model (hanya area foto render) pada gambar katalog, 0..1. */
  photoCrop: NormalizedRect;
  /** Hotspot kartu utuh (foto + teks) pada gambar katalog, 0..1. */
  cardHotspot: NormalizedRect;
  recommendedShapes: KitchenShape[];
  /** Warna ACP default untuk kabinet bawah (base/tall/corner_base). */
  lowerColorId: AcpColorId;
  /** Warna ACP default untuk kabinet atas (wall/corner_wall/hood). Sama dengan lowerColorId kecuali two-tone. */
  upperColorId: AcpColorId;
  twoTone?: boolean;
  countertop?: CountertopType;
  flags?: {
    electronicTowerAtEnd?: boolean;
    suggestDoubleStack?: boolean;
    suggestCeilingFiller?: boolean;
    suggestIsland?: boolean;
    peninsulaMiniBar?: boolean;
    accentOpenUpperShelf?: boolean;
    handleType?: 'j';
    compactSink600WhenTight?: boolean;
    underCounterOven?: boolean;
    autoFillSideWithTallPantry?: boolean;
  };
}

const col = (x: number) => x;
const PHOTO_X = [0.0365, 0.2290, 0.4215, 0.6140, 0.8065];
const PHOTO_W = 0.157;
const PHOTO_ROW1 = { y: 0.307, h: 0.184 };
const PHOTO_ROW2 = { y: 0.603, h: 0.191 };
const HOTSPOT_X = [0.027, 0.219, 0.412, 0.605, 0.797];
const HOTSPOT_W = 0.176;
const HOTSPOT_ROW1 = { y: 0.228, h: 0.278 };
const HOTSPOT_ROW2 = { y: 0.526, h: 0.282 };

function photoCrop(colIndex: number, row: 1 | 2): NormalizedRect {
  const r = row === 1 ? PHOTO_ROW1 : PHOTO_ROW2;
  return { x: col(PHOTO_X[colIndex]), y: r.y, w: PHOTO_W, h: r.h };
}
function cardHotspot(colIndex: number, row: 1 | 2): NormalizedRect {
  const r = row === 1 ? HOTSPOT_ROW1 : HOTSPOT_ROW2;
  return { x: HOTSPOT_X[colIndex], y: r.y, w: HOTSPOT_W, h: r.h };
}

/** 10 Model Katalog Kitchen Set ACP Doff, sesuai teks pada gambar katalog resmi. */
export const ACP_CATALOG_MODELS: AcpCatalogModel[] = [
  {
    code: '01', title: 'MODEL SINGLE LINE COMPACT', subtitle: 'Linier Lurus (2.4 m)',
    materialLabel: 'Asphalt Doff (Matte Charcoal)',
    photoCrop: photoCrop(0, 1), cardHotspot: cardHotspot(0, 1),
    recommendedShapes: ['I'], lowerColorId: 'asphalt', upperColorId: 'asphalt',
  },
  {
    code: '02', title: 'MODEL LETTER L ERGONOMIC', subtitle: 'Sudut Letter L (2.8 x 2.2 m)',
    materialLabel: 'Dark Wood Doff (Matte Walnut)',
    photoCrop: photoCrop(1, 1), cardHotspot: cardHotspot(1, 1),
    recommendedShapes: ['L'], lowerColorId: 'dark_wood', upperColorId: 'dark_wood',
    flags: { electronicTowerAtEnd: true },
  },
  {
    code: '03', title: 'MODEL LETTER U FULL STORAGE', subtitle: 'Letter U (2.6 x 3.0 x 2.6 m)',
    materialLabel: 'White Doff (Matte Pure White)',
    photoCrop: photoCrop(2, 1), cardHotspot: cardHotspot(2, 1),
    recommendedShapes: ['U'], lowerColorId: 'white_doff', upperColorId: 'white_doff',
    flags: { suggestDoubleStack: true, suggestCeilingFiller: true },
  },
  {
    code: '04', title: 'MODEL ISLAND LUXURY', subtitle: 'Straight Wall + Island (3.0 m)',
    materialLabel: 'Dark Champagne Doff (Matte Bronze-Champagne)',
    photoCrop: photoCrop(3, 1), cardHotspot: cardHotspot(3, 1),
    recommendedShapes: ['I', 'L'], lowerColorId: 'dark_champagne', upperColorId: 'dark_champagne',
    flags: { suggestIsland: true, electronicTowerAtEnd: true, suggestDoubleStack: true },
  },
  {
    code: '05', title: 'MODEL GALLEY / PARALLEL', subtitle: 'Koridor Dua Sisi (2.4 m)',
    materialLabel: 'Silver Doff (Matte Metallic Silver)',
    photoCrop: photoCrop(4, 1), cardHotspot: cardHotspot(4, 1),
    recommendedShapes: ['G'], lowerColorId: 'silver', upperColorId: 'silver',
  },
  {
    code: '06', title: 'MODEL PENINSULA MINI BAR', subtitle: 'Letter L + Breakfast Bar (2.8 m)',
    materialLabel: 'Light Wood Doff (Matte Natural Oak)',
    photoCrop: photoCrop(0, 2), cardHotspot: cardHotspot(0, 2),
    recommendedShapes: ['L', 'I'], lowerColorId: 'light_wood', upperColorId: 'light_wood',
    flags: { peninsulaMiniBar: true, accentOpenUpperShelf: true },
  },
  {
    code: '07', title: 'MODEL SEAMLESS HANDLELESS L', subtitle: 'Sudut J-Pull (2.5 x 2.5 m)',
    materialLabel: 'Asphalt Doff (Matte Dark Asphalt)',
    photoCrop: photoCrop(1, 2), cardHotspot: cardHotspot(1, 2),
    recommendedShapes: ['L'], lowerColorId: 'asphalt', upperColorId: 'asphalt',
    countertop: 'granit_hitam',
    flags: { handleType: 'j' },
  },
  {
    code: '08', title: 'MODEL APARTMENT COMPACT', subtitle: 'Micro Linier (1.8 m)',
    materialLabel: 'White Doff (Matte Pure White)',
    photoCrop: photoCrop(2, 2), cardHotspot: cardHotspot(2, 2),
    recommendedShapes: ['I'], lowerColorId: 'white_doff', upperColorId: 'white_doff',
    flags: { compactSink600WhenTight: true, underCounterOven: true },
  },
  {
    code: '09', title: 'MODEL TALL CABINET PANTRY', subtitle: 'Kabinet Plafon Tinggi (3.2 m)',
    materialLabel: 'Dark Champagne Doff (Matte Dark Champagne)',
    photoCrop: photoCrop(3, 2), cardHotspot: cardHotspot(3, 2),
    recommendedShapes: ['I', 'L'], lowerColorId: 'dark_champagne', upperColorId: 'dark_champagne',
    flags: { autoFillSideWithTallPantry: true, electronicTowerAtEnd: true, suggestDoubleStack: true },
  },
  {
    code: '10', title: 'MODEL TWO-TONE SCANDINAVIAN', subtitle: 'Kombinasi L-Shape (2.8 x 2.2 m)',
    materialLabel: 'Light Wood & White Doff (Matte Oak & White)',
    photoCrop: photoCrop(4, 2), cardHotspot: cardHotspot(4, 2),
    recommendedShapes: ['L', 'I', 'U'], lowerColorId: 'light_wood', upperColorId: 'white_doff',
    twoTone: true,
  },
];

export function getAcpCatalogModel(code: string): AcpCatalogModel | undefined {
  return ACP_CATALOG_MODELS.find((model) => model.code === code);
}

export function getAcpColorPreset(id: AcpColorId | string | undefined): AcpColorPreset | undefined {
  if (!id) return undefined;
  return ACP_CATALOG_COLORS[id as AcpColorId];
}

/** Material pintu baku untuk seluruh preset katalog ACP Doff. */
export const ACP_DOOR_MATERIAL: DoorMaterial = 'ACP';
