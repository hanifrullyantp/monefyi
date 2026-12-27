export const SETTING_CATEGORIES = [
  { id: 'project', label: 'Ringkasan Proyek' },
  { id: 'global', label: 'Pengaturan Global Dapur' },
  { id: 'structure', label: 'Struktur / Layer' },
  { id: 'transform', label: 'Ukuran & Posisi' },
  { id: 'material', label: 'Warna & Material' },
  { id: 'lighting', label: 'Lampu & Pelengkap' },
] as const;

export type SettingCategoryId = typeof SETTING_CATEGORIES[number]['id'];
export type SettingDefinition = { id: string; label: string; category: SettingCategoryId; keywords: string[]; info: string };

export const SETTING_REGISTRY: SettingDefinition[] = [
  { id: 'project-summary', label: 'Ringkasan Proyek', category: 'project', keywords: ['proyek', 'item', 'panjang'], info: 'Ringkasan jumlah dan ukuran komponen dalam proyek.' },
  { id: 'cabinet-total-height', label: 'Total Tinggi Kabinet', category: 'global', keywords: ['tinggi', 'total', 'kabinet', 'atas', 'bawah'], info: 'Tinggi dari lantai sampai puncak kabinet atas. Kabinet bawah dan jarak mengurangi tinggi kabinet atas.' },
  { id: 'base-height', label: 'Kabinet Bawah', category: 'global', keywords: ['base', 'bawah', 'tinggi'], info: 'Tinggi kabinet bawah, termasuk badan kabinet dan top table; plint diatur terpisah.' },
  { id: 'wall-gap', label: 'Tinggi Backsplash / Jarak Kabinet', category: 'global', keywords: ['backsplash', 'jarak', 'gap', 'dinding'], info: 'Jarak vertikal antara kabinet bawah dan kabinet atas. Nilai ini menyelaraskan tinggi backsplash.' },
  { id: 'wall-depth', label: 'Kedalaman Kabinet Atas', category: 'global', keywords: ['kedalaman', 'depth', 'atas'], info: 'Ukuran depan ke belakang kabinet atas.' },
  { id: 'upper-height', label: 'Tinggi Kabinet Atas', category: 'global', keywords: ['tinggi', 'upper'], info: 'Total tinggi dikurangi kabinet bawah dan jarak antar kabinet.' },
  { id: 'toe-kick', label: 'Plint / Kaki Kabinet Bawah (Toe Kick)', category: 'global', keywords: ['plint', 'kaki', 'toe kick'], info: 'Ruang kaki di bagian bawah kabinet bawah.' },
  { id: 'snap-gizmo', label: 'Snap Gizmo', category: 'global', keywords: ['snap', 'gizmo', 'grid'], info: 'Jarak langkah pergerakan gizmo agar objek mudah disejajarkan.' },
  { id: 'concrete-kitchen', label: 'Dapur Beton Eksisting', category: 'global', keywords: ['beton', 'slab', 'tiang', 'sekat'], info: 'Gunakan struktur beton pada kabinet bawah. Posisi sekat dapat diatur per kabinet.' },
  { id: 'structure-outliner', label: 'Struktur / Layer', category: 'structure', keywords: ['layer', 'objek', 'ruang', 'struktur'], info: 'Daftar objek, ruang, dan layer proyek.' },
  { id: 'object-dimensions', label: 'Ukuran & Transformasi', category: 'transform', keywords: ['ukuran', 'dimensi', 'posisi', 'rotasi', 'transformasi'], info: 'Atur dimensi, posisi, dan rotasi objek terpilih.' },
  { id: 'cabinet-quick-settings', label: 'Info kabinet di kanvas', category: 'lighting', keywords: ['kabinet', 'popup', 'nama', 'panjang', 'lebar', 'tinggi', 'pengaturan'], info: 'Tampilkan atau sembunyikan nama dan dimensi kabinet terpilih.' },
  { id: 'people-controls', label: 'Kontrol orang', category: 'lighting', keywords: ['orang', 'people', 'hide', 'hapus', 'undo', 'animasi'], info: 'Pilih orang di viewport untuk menyembunyikan atau menghapusnya. Penghapusan dapat dipulihkan dengan Undo.' },
  { id: 'material-color', label: 'Pewarnaan & Material', category: 'material', keywords: ['warna', 'material', 'pintu', 'handle'], info: 'Atur bahan dan warna objek atau kabinet.' },
  { id: 'overhang', label: 'Overhang', category: 'material', keywords: ['top table', 'countertop', 'tepi'], info: 'Lebar top table yang menonjol melewati badan kabinet.' },
  { id: 'kerf', label: 'Kerf', category: 'material', keywords: ['potong', 'panel', 'presisi'], info: 'Lebar material yang hilang akibat potongan mata gergaji.' },
  { id: 'lighting', label: 'Lampu & Pelengkap', category: 'lighting', keywords: ['lampu', 'led', 'hiasan', 'mesin kopi', 'stoples'], info: 'Atur lampu dan pelengkap dapur.' },
];

export function filterSettings(query: string): SettingDefinition[] {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  return SETTING_REGISTRY.filter((setting) => {
    const text = [setting.label, setting.id, ...setting.keywords, setting.category].join(' ').toLocaleLowerCase();
    return terms.every((term) => text.includes(term));
  });
}

export function cabinetUpperHeight(total: number, base: number, gap: number): number {
  return Math.max(300, total - base - gap);
}

export function cabinetTotalHeight(upper: number, base: number, gap: number): number {
  return upper + base + gap;
}

export function cabinetHeightParts(total: number, base: number, gap: number, minUpper = 300, maxUpper = 2800) {
  const upper = Math.max(minUpper, Math.min(maxUpper, total - base - gap));
  return { upper, total: cabinetTotalHeight(upper, base, gap) };
}
