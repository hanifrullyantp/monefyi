import { FROYEK_FURNITURE_SCHEMA_VERSIONS, FURNITURE_UNIT_KINDS } from './froyekFurnitureCompiler';

export const FURNITURE_KITCHEN_EXAMPLE = {
  schemaVersion: 'FroyekFurnitureV1',
  projectName: 'Kitchen Set Fluted Glass 3,0 x 2,5 m',
  room: {
    widthM: 3.2,
    depthM: 2.8,
    walls: 'I',
    backsplash: { heightM: 0.6, color: '#D9D4CC' },
  },
  notices: [],
  ext: [],
  units: [
    { id: 'base-sink', kind: 'kitchen_base', label: 'Base Sink Hitam', xM: 0.325, zM: 2.7, lengthM: 0.65, heightM: 0.86, depthM: 0.62, color: '#9A9590', sink: { type: 'sink_base', finish: 'matte_black' } },
    { id: 'base-drawer', kind: 'kitchen_base', label: '3 Laci', xM: 0.975, zM: 2.7, lengthM: 0.5, heightM: 0.86, depthM: 0.62, color: '#9A9590', drawers: 3, drawerRatios: [0.28, 0.36, 0.36] },
    { id: 'base-stove', kind: 'kitchen_base', label: 'Base Kompor', xM: 1.8, zM: 2.7, lengthM: 1.1, heightM: 0.86, depthM: 0.62, color: '#9A9590', drawers: 2 },
    { id: 'shelf-1', kind: 'floating_shelf', label: 'Ambalan Melayang 1', xM: 0.75, zM: 2.86, lengthM: 1.5, heightM: 0.038, depthM: 0.24, yM: 1.45, color: '#7A5843', led: { underCabinet: true } },
    { id: 'shelf-2', kind: 'floating_shelf', label: 'Ambalan Melayang 2', xM: 0.75, zM: 2.86, lengthM: 1.5, heightM: 0.038, depthM: 0.24, yM: 1.98, color: '#7A5843', led: { underCabinet: true } },
    { id: 'wall-glass', kind: 'kitchen_wall', label: 'Kabinet Atas Kaca Fluted', xM: 1.0, zM: 2.66, lengthM: 1.3, heightM: 0.75, depthM: 0.35, yM: 1.5, color: '#7A5843', glassStyle: 'fluted', frameColor: '#1E2022', doors: 2, underModule: 'open_cubby', underModuleHeight: 0.16 },
    { id: 'wall-hood', kind: 'kitchen_wall', label: 'Kabinet Atas Slim Hood', xM: 2.05, zM: 2.66, lengthM: 0.9, heightM: 0.75, depthM: 0.35, yM: 1.5, color: '#7A5843', glassStyle: 'fluted', frameColor: '#1E2022', doors: 2, underModule: 'slim_hood_black', underModuleHeight: 0.16 },
    { id: 'tall-tower', kind: 'kitchen_tall', label: 'Menara Elektronik', xM: 2.775, zM: 2.7, lengthM: 0.75, heightM: 2.5, depthM: 0.62, color: '#7A5843', slot1Style: 'framed_pocket', slot1BottomY: 0.34, slot1PocketW: 0.44 },
  ],
};

export const FURNITURE_SCHEMA_GUIDE = [
  'Format FroyekFurnitureV1/V2 (satuan meter) untuk kitchen set, lemari, kabinet, vanity, study desk, backdrop TV, dll.',
  'Root: { schemaVersion: "FroyekFurnitureV1" | "FroyekFurnitureV2", projectName?, room?: { widthM?, depthM?, walls?: "I"|"L"|"U", backsplash?, windowZones? }, units: Unit[] }',
  'Unit wajib: { id, kind, lengthM (> 0), heightM (> 0), depthM (> 0) }.',
  `kind yang didukung: ${FURNITURE_UNIT_KINDS.join(', ')}.`,
  'Koordinat: xM = pusat panjang (kiri→kanan), zM = pusat kedalaman (belakang→depan ruangan; dinding belakang di z kecil, kabinet dinding belakang biasanya zM ≈ room.depthM − depthM/2), yM = tinggi bawah unit (default 0; kabinet atas mis. 1.5).',
  'Atribut tampilan opsional: color, doorColor, bodyColor, doorMaterial (HPL|Duco|PVC|ACP|Solid Wood|Glass), faceStyle (flat|shaker|beadboard|wood_slat), glassStyle (clear|fluted|smoked), frameColor, handleless, handleType, doors/doorCount, drawers, drawerRatios, shelves, tiers[{hM, door, shelves, label}], sink { type, finish }, cooktop/stove, led { underCabinet, insideUpper, insideBase, plinth }, countertop, endShape, baseSupport, underModule, slot1Style/slot1BottomY, orientation.',
  'Tips kitchen set: base cabinet heightM ≈ 0.86, depthM ≈ 0.60–0.62; wall cabinet heightM ≈ 0.70–0.80, depthM ≈ 0.35, yM ≈ 1.45–1.55; tall unit heightM ≈ 2.2–2.6.',
  'Setelah JSON selesai, panggil validate_froyek_furniture lalu build_studio_link(furniture) untuk tautan satu-klik ke 3d.froyek.com.',
].join('\n');

export const FURNITURE_SCHEMA_VERSIONS = FROYEK_FURNITURE_SCHEMA_VERSIONS;

export function getFurnitureSchemaPayload() {
  return {
    schemaVersions: [...FURNITURE_SCHEMA_VERSIONS],
    unitKinds: [...FURNITURE_UNIT_KINDS],
    guide: FURNITURE_SCHEMA_GUIDE,
    example: FURNITURE_KITCHEN_EXAMPLE,
    workflow: [
      '1. Susun JSON FroyekFurnitureV1/V2 sesuai guide dan example.',
      '2. Panggil validate_froyek_furniture; jika ok=false, perbaiki semua errors[] lalu ulangi.',
      '3. Panggil build_studio_link({ furniture }) untuk mendapatkan openUrl yang langsung membuka hasil di 3d.froyek.com.',
      '4. Tampilkan pratinjau sketsa kabinet 2D + 3D memakai skill froyek-3d-design (assets/preview-template.html) dan tombol "Buka di 3d.froyek.com".',
    ],
  };
}
