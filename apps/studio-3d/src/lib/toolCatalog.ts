import type { ArchToolId } from '../store';
import { ARCH_FURNITURE_KINDS, type ArchFurnitureKind } from '../architecture/contract';

export type ToolGroupId = 'select' | 'build' | 'edit' | 'material' | 'measure' | 'view';
export interface ToolCatalogEntry { id: string; label: string; group: ToolGroupId; shortcut?: string; hint: string; action: 'select' | 'arch' | 'command' | 'view'; tool?: ArchToolId; command?: string; }

const ARCH_FURNITURE_LABELS: Record<ArchFurnitureKind, string> = {
  sofa_3: 'Sofa 3 Dudukan',
  meja_tamu: 'Meja Tamu',
  meja_makan_4: 'Meja Makan 4 Kursi',
  meja_makan_6: 'Meja Makan 6 Kursi',
  kasur_queen: 'Tempat Tidur Queen',
  kasur_single: 'Tempat Tidur Single',
  lemari_pakaian: 'Lemari Pakaian',
  meja_kerja: 'Meja Kerja',
  kloset: 'Kloset Duduk',
  wastafel_km: 'Wastafel',
  shower_screen: 'Area Shower',
  kitchen_set_i: 'Kitchen Set I',
  kitchen_set_l: 'Kitchen Set L',
  kulkas_2p: 'Kulkas 2 Pintu',
  mobil_mpv: 'Mobil MPV',
  pohon_tropis: 'Pohon Tropis',
  tanaman_pot: 'Tanaman Pot',
};

export const ARCH_FURNITURE_OPTIONS: { kind: ArchFurnitureKind; label: string }[] =
  ARCH_FURNITURE_KINDS.map((kind) => ({ kind, label: ARCH_FURNITURE_LABELS[kind] }));

export const ARCH_TOOL_CATALOG: ToolCatalogEntry[] = [
  { id: 'select', label: 'Pilih', group: 'select', shortcut: 'V', hint: 'Klik objek; klik ulang titik yang sama untuk memilih objek di belakang.', action: 'arch', tool: 'select' },
  { id: 'build-room', label: 'Gambar Ruang', group: 'build', shortcut: 'R', hint: 'Klik dua sudut untuk membuat ruang.', action: 'arch', tool: 'draw_room' },
  { id: 'build-wall', label: 'Gambar Dinding', group: 'build', shortcut: 'W', hint: 'Klik dua titik untuk menambah dinding.', action: 'arch', tool: 'draw_wall' },
  { id: 'move', label: 'Geser', group: 'edit', shortcut: 'M', hint: 'Seret objek rumah dengan satu langkah undo.', action: 'arch', tool: 'move' },
  { id: 'rotate', label: 'Putar', group: 'edit', shortcut: 'Q', hint: 'Putar furnitur 90 derajat atau seret gizmo.', action: 'arch', tool: 'rotate' },
  { id: 'paint', label: 'Warna & Material', group: 'material', shortcut: 'B', hint: 'Klik ruang untuk mengganti material lantai.', action: 'arch', tool: 'paint' },
  { id: 'measure', label: 'Meteran', group: 'measure', shortcut: 'T', hint: 'Klik dua titik untuk mengukur jarak.', action: 'arch', tool: 'tape' },
  { id: 'view-roof', label: 'Atap Dollhouse', group: 'view', hint: 'Siklus atap solid, transparan, dan tersembunyi.', action: 'view' },
];

export function catalogHasNoEmptyActions(catalog = ARCH_TOOL_CATALOG): boolean { return catalog.every((entry) => entry.action !== 'command' || Boolean(entry.command)); }
