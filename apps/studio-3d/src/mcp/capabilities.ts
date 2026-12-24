export type CapabilityStatus = 'supported' | 'partial' | 'missing';

export interface StudioCapability {
  id: string;
  status: CapabilityStatus;
  description: string;
}

export const STUDIO_3D_CAPABILITY_REGISTRY_VERSION = '2026-12-24.1';

export const STUDIO_3D_CAPABILITIES: StudioCapability[] = [
  // Import & UX
  { id: 'import.froyek-furniture-v1', status: 'supported', description: 'Kompilasi FroyekFurnitureV1 (meter) menjadi ProjectData mm dan ArchFurniture.' },
  { id: 'import.froyek-furniture-v2', status: 'supported', description: 'Kompilasi FroyekFurnitureV2 dengan room, windowZones, ext[], notices[], orientasi dinding, dan laporan tabrakan.' },
  { id: 'import.projectdata-intero', status: 'supported', description: 'Buka dokumen ProjectData (.intero) melalui Buka File, Impor JSON, dan auto-import URL.' },
  { id: 'import.auto-url', status: 'supported', description: 'Auto-import via URL ?import=auto dengan hash #froyek_b64= atau #froyek_lz=.' },
  { id: 'import.postmessage', status: 'supported', description: 'Auto-import dari Canvas AI lewat window.postMessage { type: FROYEK_3D_AUTO_IMPORT }.' },
  { id: 'import.preserve-imported-scene', status: 'supported', description: 'Sesi impor terkunci sehingga draft Dexie dan starter house tidak menimpa scene.' },
  { id: 'ui.notices-banner', status: 'supported', description: 'Banner notices[] yang bisa ditutup untuk menjelaskan alternatif geometris mesin.' },
  { id: 'ui.import-modal-smart', status: 'supported', description: 'Modal Impor JSON kosong, deteksi jenis dokumen, tempel & ganti, dan tombol Buat via AI.' },
  { id: 'mcp.get-capabilities', status: 'supported', description: 'Tool MCP get_capabilities mengembalikan registry kapabilitas deterministik.' },

  // Furnitur detail kabinet
  { id: 'furniture.detail.tiers', status: 'partial', description: 'Karkas kabinet multi-tier bawah-atas dengan papan pembagi.' },
  { id: 'furniture.detail.sliding-door', status: 'partial', description: 'Pintu geser handleless 2/3 jalur dengan overlap dan rel aluminium.' },
  { id: 'furniture.detail.chrome-accent-stopper', status: 'partial', description: 'Sabuk stainless mirror horizontal penahan pintu membungkus pipi samping.' },
  { id: 'furniture.detail.white-interior-shelves', status: 'partial', description: 'Interior karkas putih matte dengan ambalan dan siku L putih.' },
  { id: 'furniture.detail.crown-molding', status: 'missing', description: 'List penutup plafon (crown molding) 40 mm di puncak unit.' },
  { id: 'furniture.partial-override', status: 'partial', description: 'Override parsial cabinetSpec dan auto-furnish hanya ruang tanpa furnitur eksplisit.' },

  // Kitchen set universal
  { id: 'kitchen.elevation-override', status: 'supported', description: 'Menghormati yM eksplisit untuk ambalan melayang dan kabinet bertumpuk.' },
  { id: 'kitchen.corner-45-diagonal', status: 'missing', description: 'Karkas sudut diagonal 45 derajat dengan pintu miring dan countertop menyatu.' },
  { id: 'kitchen.end-shape', status: 'missing', description: 'Rak ujung trapesium miring atau seperempat lingkaran.' },
  { id: 'kitchen.floating-shelf', status: 'partial', description: 'Papan ambalan kayu melayang tanpa pipi dengan dukungan LED; collision dengan kabinet dilaporkan.' },
  { id: 'kitchen.knee-space', status: 'missing', description: 'Ruang lutut kosong pada meja belajar, rias, atau bar.' },
  { id: 'kitchen.base-support', status: 'missing', description: 'Penumpu kaki: plinth, kaki kayu, kaki besi hollow, atau wall-hung.' },
  { id: 'kitchen.waterfall', status: 'missing', description: 'Countertop waterfall turun ke lantai pada ujung bebas.' },
  { id: 'kitchen.countertop-marble-grey', status: 'missing', description: 'Preset countertop marmer abu-abu hangat #9E9A95.' },
  { id: 'kitchen.side-backsplash-return', status: 'missing', description: 'Panel side backsplash return 14 mm pada pipi kabinet tinggi.' },
  { id: 'kitchen.window-zone', status: 'partial', description: 'Zona jendela dapur dipakai untuk melewati kabinet atas yang bertabrakan dan dicatat sebagai notice.' },
  { id: 'kitchen.sink-matte-black', status: 'missing', description: 'Bak sink dan keran leher angsa hitam matte.' },
  { id: 'kitchen.face-style', status: 'missing', description: 'Gaya muka pintu flat, shaker, beadboard, dan wood slat.' },
  { id: 'kitchen.fluted-glass-led', status: 'missing', description: 'Kaca fluted berbingkai aluminium hitam dengan LED ambalan hangat.' },
  { id: 'kitchen.acp-champagne', status: 'missing', description: 'Material ACP satin metalik (champagne/silver-gold).' },
  { id: 'kitchen.drawer-ratios', status: 'missing', description: 'Proporsi tinggi laci kustom.' },
  { id: 'kitchen.door-flap-down', status: 'missing', description: 'Pintu rebah bawah (flap down).' },
  { id: 'kitchen.appliance-gap', status: 'missing', description: 'Ruang kosong terukur untuk alat freestanding.' },
  { id: 'kitchen.under-module', status: 'missing', description: 'Sub-modul bawah kabinet atas: open cubby atau slim hood hitam.' },
  { id: 'kitchen.slot-framed-pocket', status: 'missing', description: 'Ceruk dispenser berbingkai kayu dan ceruk microwave terbuka pada menara elektronik.' },
  { id: 'kitchen.overhead-canopy', status: 'missing', description: 'Kanopi kisi kayu atau rak gantung besi di atas bar/island.' },
  { id: 'kitchen.utensil-rail', status: 'missing', description: 'Pipa hitam penggantung spatula di backsplash.' },

  // Furnitur rumah lain
  { id: 'furniture.tv-backdrop', status: 'missing', description: 'Backdrop TV wood slat/marmer dengan LED dan credenza melayang.' },
  { id: 'furniture.study-desk', status: 'missing', description: 'Meja belajar dengan knee space, laci samping, dan rak buku atas.' },
  { id: 'furniture.shoe-bench', status: 'missing', description: 'Kabinets sepatu dengan ceruk duduk berbantalan.' },
  { id: 'furniture.vanity', status: 'missing', description: 'Kabinet wastafel kamar mandi melayang dengan cermin LED.' },

  // Arsitektur & render
  { id: 'openings.per-room-window', status: 'missing', description: 'Bukaan jendela otomatis per ruang pada dinding luar lurus multi-ruang.' },
  { id: 'render.front-elevation', status: 'missing', description: 'Tangkapan tampak depan/samping/perspektif bersih tanpa cutaway.' },

  // Produksi
  { id: 'production.new-properties-safe', status: 'missing', description: 'Engine produksi (papan, rangka, hardware, HPP) aman untuk seluruh properti ItemConfig baru.' },
];

export function renderCapabilityReference(): string {
  const rows = STUDIO_3D_CAPABILITIES.map((capability) => `| ${capability.id} | ${capability.status} | ${capability.description} |`);
  return `# Froyek 3D Capability Reference\n\nGenerated from \`src/mcp/capabilities.ts\` registry version \`${STUDIO_3D_CAPABILITY_REGISTRY_VERSION}\`.\n\n| ID | Status | Description |\n| --- | --- | --- |\n${rows.join('\n')}\n`;
}

export function getStudioCapabilities() {
  return {
    registryVersion: STUDIO_3D_CAPABILITY_REGISTRY_VERSION,
    count: STUDIO_3D_CAPABILITIES.length,
    supported: STUDIO_3D_CAPABILITIES.filter((c) => c.status === 'supported').map((c) => c.id),
    partial: STUDIO_3D_CAPABILITIES.filter((c) => c.status === 'partial').map((c) => c.id),
    missing: STUDIO_3D_CAPABILITIES.filter((c) => c.status === 'missing').map((c) => c.id),
    capabilities: STUDIO_3D_CAPABILITIES,
  };
}
