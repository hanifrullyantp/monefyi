import type { ArchToolId } from '../store';
import { ARCH_FURNITURE_KINDS, type ArchFurnitureKind } from '../architecture/contract';

export type ToolGroupId = 'select' | 'build' | 'edit' | 'material' | 'measure' | 'view';
export interface ToolCatalogEntry { id: string; label: string; group: ToolGroupId; shortcut?: string; hint: string; action: 'select' | 'arch' | 'command' | 'view'; tool?: ArchToolId; command?: string; }
export type ToolPreset = 'easy' | 'architect';
export const TOOL_GROUPS: { id: ToolGroupId; label: string; shortcut: string; hint: string }[] = [
  { id: 'select', label: 'Pilih', shortcut: 'V', hint: 'Pilih objek dan cycle-pick objek di belakang.' },
  { id: 'build', label: 'Bangun', shortcut: 'R', hint: 'Buat ruang, dinding, bukaan, dan furnitur.' },
  { id: 'edit', label: 'Ubah', shortcut: 'M', hint: 'Geser, putar, skala, atau buka pintu.' },
  { id: 'material', label: 'Warna & Material', shortcut: 'B', hint: 'Terapkan warna dan material ke ruang atau kabinet.' },
  { id: 'measure', label: 'Ukur', shortcut: 'T', hint: 'Ukur jarak, garis dimensi, dan busur.' },
  { id: 'view', label: 'Lihat', shortcut: '2', hint: 'Atur tampak, atap, layer, dan navigasi.' },
];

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
  { id: 'build-door', label: 'Pintu', group: 'build', shortcut: 'D', hint: 'Pasang pintu pada dinding terdekat.', action: 'arch', tool: 'place_door' },
  { id: 'build-window', label: 'Jendela', group: 'build', shortcut: 'J', hint: 'Pasang jendela pada dinding terdekat.', action: 'arch', tool: 'place_window' },
  { id: 'dimension', label: 'Garis Dimensi', group: 'measure', shortcut: 'D', hint: 'Klik dua titik untuk membuat garis dimensi.', action: 'command', command: 'dimension' },
  { id: 'protractor', label: 'Busur Derajat', group: 'measure', shortcut: 'Shift+P', hint: 'Klik tiga titik untuk mengukur sudut.', action: 'command', command: 'protractor' },
];

export const EASY_TOOL_IDS = ['select', 'build-room', 'build-wall', 'move', 'paint'] as const;
export const EASY_PRESET_TOOLS = [
  { id: 'select', label: 'Pilih', group: 'select' as const, hint: 'Contoh: pilih kabinet atau ruang.' },
  { id: 'build-room', label: 'Ruang', group: 'build' as const, hint: 'Contoh: klik untuk menggambar batas ruang.', archTool: 'draw_room' as ArchToolId },
  { id: 'build-wall', label: 'Dinding', group: 'build' as const, hint: 'Contoh: klik dua titik untuk menambah dinding.', archTool: 'draw_wall' as ArchToolId },
  { id: 'move', label: 'Geser', group: 'edit' as const, hint: 'Contoh: seret kabinet ke posisi baru.' },
  { id: 'paint', label: 'Material', group: 'material' as const, hint: 'Contoh: pilih warna lalu klik objek.' },
] as const;
export function catalogHasNoEmptyActions(catalog = ARCH_TOOL_CATALOG): boolean { return catalog.every((entry) => entry.action !== 'command' || Boolean(entry.command)); }
export function toolEntryChangesState(entry: ToolCatalogEntry): boolean {
  return entry.action === 'arch' ? Boolean(entry.tool) : entry.action === 'view' ? true : entry.action === 'command' ? Boolean(entry.command) : entry.action === 'select';
}
