import { z } from 'zod';
import {
  ROOF_TYPES,
  type ArchFacade,
  type ArchFloorMaterial,
  type ArchRoofType,
  type RoomFunction,
} from './contract';

export const FLOOR_PLAN_CONCEPT_SCHEMA_VERSION = 'FloorPlanConceptV1' as const;

export const LOT_SHAPES = ['persegi_panjang', 'melebar', 'memanjang', 'hook', 'trapesium'] as const;
export type LotShape = (typeof LOT_SHAPES)[number];

export const COMPASS_DIRECTIONS = ['U', 'TL', 'T', 'TG', 'S', 'BD', 'B', 'BL'] as const;
export type CompassDirection = (typeof COMPASS_DIRECTIONS)[number];

export const ROAD_POSITIONS = ['depan', 'hook_kanan', 'hook_kiri'] as const;
export type RoadPosition = (typeof ROAD_POSITIONS)[number];

export const HOUSE_MODELS = ['kompak', 'tumbuh', 'keluarga', 'vila'] as const;
export type HouseModel = (typeof HOUSE_MODELS)[number];

export const CONCEPT_ARCHETYPES = ['linear_hemat', 'inner_courtyard', 'split_zonasi'] as const;
export type ConceptArchetype = (typeof CONCEPT_ARCHETYPES)[number];

export const wizardRegulationsSchema = z.object({
  kdbLimit: z.number().min(0.2).max(0.95).default(0.6),
  gsbFrontM: z.number().min(0).max(15).default(3.0),
  gsbSideM: z.number().min(0).max(8).default(0),
  gsbBackM: z.number().min(0).max(10).default(1.5),
});
export type WizardRegulations = z.infer<typeof wizardRegulationsSchema>;

export const wizardBriefV1Schema = z.object({
  projectId: z.string().optional(),
  projectName: z.string().min(1).default('Rumah Keluarga Tropis'),
  location: z.string().default('Yogyakarta'),
  landWidthM: z.number().min(4).max(60).default(8),
  landDepthM: z.number().min(6).max(80).default(15),
  lotShape: z.enum(LOT_SHAPES).default('persegi_panjang'),
  compassDirection: z.enum(COMPASS_DIRECTIONS).default('U'),
  roadPosition: z.enum(ROAD_POSITIONS).default('depan'),
  floors: z.number().int().min(1).max(3).default(2),
  occupants: z.number().int().min(1).max(12).default(4),
  bedrooms: z.number().int().min(1).max(7).default(3),
  bathrooms: z.number().int().min(1).max(5).default(2),
  hasLiving: z.boolean().default(true),
  hasFamily: z.boolean().default(true),
  hasDining: z.boolean().default(true),
  hasKitchen: z.boolean().default(true),
  hasWorkspace: z.boolean().default(false),
  hasLaundry: z.boolean().default(true),
  hasStorage: z.boolean().default(false),
  hasTerrace: z.boolean().default(true),
  hasCarport: z.boolean().default(true),
  targetAreaM2: z.number().min(24).max(500).optional(),
  budgetTargetRp: z.number().nonnegative().optional(),
  houseModel: z.enum(HOUSE_MODELS).default('keluarga'),
  style: z.enum(['minimalis', 'tropis', 'skandinavia', 'klasik_modern', 'industrial']).default('tropis'),
  palette: z.string().default('putih-kayu'),
  roofType: z.enum(ROOF_TYPES).default('limasan'),
  finishing: z.enum(['standar', 'menengah', 'premium']).default('menengah'),
  regulations: wizardRegulationsSchema.default({
    kdbLimit: 0.6,
    gsbFrontM: 3.0,
    gsbSideM: 0,
    gsbBackM: 1.5,
  }),
  notes: z.string().default(''),
});

export type WizardBriefV1 = z.infer<typeof wizardBriefV1Schema>;
export type WizardBriefV1Input = z.input<typeof wizardBriefV1Schema>;

export interface ParsedNoteModifiers {
  areaMultipliers: Partial<Record<RoomFunction, number>>;
  zonePreferences: Partial<Record<RoomFunction, 'depan' | 'tengah' | 'belakang'>>;
  forceWorkspace: boolean;
  forceStorage: boolean;
  forceLaundry: boolean;
  openPlanLiving: boolean;
  preferCourtyard: boolean;
  compactCirculation: boolean;
  summaryTags: string[];
}

/**
 * Menerjemahkan catatan bebas bahasa Indonesia ("dapur lebih lega", "kamar utama di belakang",
 * "ruang kerja tenang", "taman dalam", dsb.) menjadi modifier topologi & target luas ruang deterministik.
 */
export function parseArchitectNotes(rawNotes: string): ParsedNoteModifiers {
  const txt = (rawNotes || '').toLowerCase();
  const areaMultipliers: Partial<Record<RoomFunction, number>> = {};
  const zonePreferences: Partial<Record<RoomFunction, 'depan' | 'tengah' | 'belakang'>> = {};
  const summaryTags: string[] = [];

  const boostIf = (re: RegExp, fn: RoomFunction, mult: number, tag: string) => {
    if (re.test(txt)) {
      areaMultipliers[fn] = Math.max(areaMultipliers[fn] ?? 1, mult);
      summaryTags.push(tag);
    }
  };

  boostIf(/dapur\s+(lebih\s+)?(lega|luas|besar)|island|pantry/, 'dapur', 1.35, 'Dapur diperlega (+35%)');
  boostIf(/dapur\s+(kecil|kompak|ringkas)/, 'dapur', 0.85, 'Dapur kompak');
  boostIf(/kamar\s+utama\s+(lebih\s+)?(lega|luas|besar)|master\s+luas/, 'kamar_utama', 1.28, 'Kamar Utama diperluas (+28%)');
  boostIf(/ruang\s+keluarga\s+(lebih\s+)?(lega|luas|besar)|living\s+luas/, 'ruang_keluarga', 1.3, 'R. Keluarga diperlega (+30%)');
  boostIf(/ruang\s+tamu\s+(lebih\s+)?(lega|luas|besar)/, 'ruang_tamu', 1.25, 'R. Tamu diperlega (+25%)');
  boostIf(/ruang\s+makan\s+(lebih\s+)?(lega|luas|besar)/, 'ruang_makan', 1.25, 'R. Makan diperlega (+25%)');
  boostIf(/kamar\s+mandi\s+(lebih\s+)?(lega|luas|besar)|bathtub/, 'kamar_mandi', 1.3, 'Kamar Mandi diperlega');
  boostIf(/carport\s*(2|dua|lebar|luas)|dua\s+mobil/, 'carport', 1.55, 'Carport lebar');
  boostIf(/teras\s+(lebih\s+)?(lega|luas|lebar)/, 'teras', 1.35, 'Teras santai diperlebar');

  if (/kamar\s+utama\s+(di\s+)?belakang|tenang\s+di\s+belakang/.test(txt)) {
    zonePreferences.kamar_utama = 'belakang';
    summaryTags.push('Kamar Utama zona belakang tenang');
  } else if (/kamar\s+utama\s+(di\s+)?depan|view\s+jalan/.test(txt)) {
    zonePreferences.kamar_utama = 'depan';
    summaryTags.push('Kamar Utama menghadap depan');
  }

  if (/dapur\s+(di\s+)?belakang/.test(txt)) {
    zonePreferences.dapur = 'belakang';
    summaryTags.push('Dapur di belakang');
  } else if (/dapur\s+(di\s+)?depan/.test(txt)) {
    zonePreferences.dapur = 'depan';
    summaryTags.push('Dapur di zona depan');
  }

  const forceWorkspace = /ruang\s+kerja|wfh|kantor|belajar/.test(txt);
  if (forceWorkspace) summaryTags.push('Tambah Ruang Kerja');

  const forceStorage = /gudang|storage/.test(txt);
  if (forceStorage) summaryTags.push('Tambah Gudang');

  const forceLaundry = /cuci|jemur|laundry/.test(txt);
  if (forceLaundry) summaryTags.push('Area Cuci/Jemur');

  const openPlanLiving = /open\s*plan|tanpa\s+sekat|nyatu|menyatu/.test(txt);
  if (openPlanLiving) summaryTags.push('Open-plan keluarga & makan');

  const preferCourtyard = /taman\s+dalam|courtyard|sirkulasi\s+silang|adem|cahaya\s+alami/.test(txt);
  if (preferCourtyard) summaryTags.push('Prioritas taman dalam & ventilasi silang');

  const compactCirculation = /hemat\s+(biaya|koridor|ruang)|efisien|minim\s+lorong/.test(txt);
  if (compactCirculation) summaryTags.push('Sirkulasi hemat koridor');

  return {
    areaMultipliers,
    zonePreferences,
    forceWorkspace,
    forceStorage,
    forceLaundry,
    openPlanLiving,
    preferCourtyard,
    compactCirculation,
    summaryTags,
  };
}

export interface ConceptRoomSpec {
  key: string;
  name: string;
  fungsi: RoomFunction;
  preferredLevel: number;
  targetAreaM2: number;
  minAreaM2: number;
  minWidthM: number;
  zone: 'depan' | 'tengah' | 'belakang';
  privacy: 'publik' | 'semi_publik' | 'privat' | 'servis';
  wet: boolean;
  floorMaterial: ArchFloorMaterial;
}

export interface FloorPlanConceptV1 {
  schemaVersion: typeof FLOOR_PLAN_CONCEPT_SCHEMA_VERSION;
  archetype: ConceptArchetype;
  conceptName: string;
  tagline: string;
  designRationale: string;
  pros: string[];
  cons: string[];
  roofType: ArchRoofType;
  style: ArchFacade['style'];
  palette: string;
  hasInnerCourtyard: boolean;
  hasVoidOrSplitZone: boolean;
  rooms: ConceptRoomSpec[];
  noteModifiers: ParsedNoteModifiers;
}

export function defaultFloorMaterialFor(
  fungsi: RoomFunction,
  finishing: 'standar' | 'menengah' | 'premium',
): ArchFloorMaterial {
  if (fungsi === 'carport') return 'beton_ekspos';
  if (fungsi === 'teras') return 'batu_alam';
  if (fungsi === 'kamar_mandi' || fungsi === 'cuci' || fungsi === 'dapur') return 'keramik';
  if (fungsi === 'kamar_utama' || fungsi === 'kamar_tidur' || fungsi === 'kerja') {
    return finishing === 'standar' ? 'keramik' : 'parket_kayu';
  }
  return finishing === 'standar' ? 'keramik' : 'granit';
}

/**
 * Menyusun program ruang & topologi untuk 3 konsep arsitektural yang benar-benar berbeda tipologi
 * (bukan sekadar cermin atau geser): Linear Hemat Biaya, Inner Courtyard Tropis, dan Split-Zonasi / Void Keluarga.
 */
export function buildThreeDistinctConcepts(rawBrief: WizardBriefV1Input): {
  brief: WizardBriefV1;
  concepts: [FloorPlanConceptV1, FloorPlanConceptV1, FloorPlanConceptV1];
} {
  const brief = wizardBriefV1Schema.parse(rawBrief);
  const mods = parseArchitectNotes(brief.notes);
  const landArea = brief.landWidthM * brief.landDepthM;
  const maxGroundCovered = Math.max(22, landArea * brief.regulations.kdbLimit);

  // Estimasi skala target bangunan berdasarkan input luas / budget / lahan
  const budgetImpliedArea =
    brief.budgetTargetRp && brief.budgetTargetRp > 50_000_000
      ? brief.budgetTargetRp / (brief.finishing === 'premium' ? 6_800_000 : brief.finishing === 'menengah' ? 4_800_000 : 3_600_000)
      : undefined;
  const rawTargetTotal =
    brief.targetAreaM2 ??
    budgetImpliedArea ??
    Math.min(maxGroundCovered * brief.floors * 0.82, Math.max(42, brief.bedrooms * 18 + brief.occupants * 6 + (brief.floors > 1 ? 24 : 10)));
  const compactScale = Math.max(0.76, Math.min(1.38, rawTargetTotal / (brief.floors === 1 ? 68 : brief.floors === 2 ? 115 : 165)));

  const buildRoomsForArchetype = (archetype: ConceptArchetype): ConceptRoomSpec[] => {
    const specs: ConceptRoomSpec[] = [];
    const mult = (fn: RoomFunction, archFactor = 1) =>
      compactScale * archFactor * (mods.areaMultipliers[fn] ?? 1);

    const push = (
      key: string,
      name: string,
      fungsi: RoomFunction,
      preferredLevel: number,
      baseArea: number,
      minAreaM2: number,
      minWidthM: number,
      defaultZone: 'depan' | 'tengah' | 'belakang',
      privacy: ConceptRoomSpec['privacy'],
      archFactor = 1,
    ) => {
      const zone = mods.zonePreferences[fungsi] ?? defaultZone;
      const targetAreaM2 = Math.max(minAreaM2, Number((baseArea * mult(fungsi, archFactor)).toFixed(1)));
      specs.push({
        key,
        name,
        fungsi,
        preferredLevel: Math.min(brief.floors - 1, Math.max(0, preferredLevel)),
        targetAreaM2,
        minAreaM2,
        minWidthM,
        zone,
        privacy,
        wet: fungsi === 'kamar_mandi' || fungsi === 'dapur' || fungsi === 'cuci',
        floorMaterial: defaultFloorMaterialFor(fungsi, brief.finishing),
      });
    };

    if (brief.hasTerrace) {
      push('teras', 'Teras Depan', 'teras', 0, archetype === 'inner_courtyard' ? 4.2 : 3.6, 2.2, 1.2, 'depan', 'publik');
    }
    if (brief.hasCarport) {
      push('carport', 'Carport', 'carport', 0, 13.5, 10.5, 2.5, 'depan', 'publik');
    }
    if (brief.hasLiving && !(archetype === 'linear_hemat' && landArea < 78)) {
      push('tamu', 'Ruang Tamu', 'ruang_tamu', 0, archetype === 'split_zonasi' ? 9.5 : 7.8, 6.0, 2.2, 'depan', 'publik');
    }

    push(
      'keluarga',
      mods.openPlanLiving || !brief.hasDining ? 'R. Keluarga & Makan' : 'Ruang Keluarga',
      'ruang_keluarga',
      0,
      archetype === 'split_zonasi' ? 15.0 : 12.0,
      7.0,
      2.4,
      'tengah',
      'semi_publik',
      archetype === 'split_zonasi' ? 1.14 : 1,
    );

    if (brief.hasDining && !mods.openPlanLiving && archetype !== 'linear_hemat') {
      push('makan', 'Ruang Makan', 'ruang_makan', 0, 7.6, 5.2, 2.1, 'tengah', 'semi_publik');
    }

    if (brief.hasKitchen) {
      push('dapur', 'Dapur', 'dapur', 0, archetype === 'linear_hemat' ? 5.6 : 6.8, 3.4, 1.6, 'belakang', 'servis');
    }

    // Distribusi kamar tidur lintas lantai sesuai konsep arsitektur
    const totalBeds = Math.max(1, brief.bedrooms);
    const masterLevel =
      brief.floors === 1
        ? 0
        : archetype === 'split_zonasi'
          ? 1
          : totalBeds >= 3 && archetype === 'inner_courtyard'
            ? 0
            : 1;

    push(
      'ku',
      'Kamar Utama',
      'kamar_utama',
      masterLevel,
      12.8,
      landArea < 75 ? 7.8 : 9.0,
      landArea < 75 ? 2.4 : 2.7,
      masterLevel === 0 ? 'belakang' : 'depan',
      'privat',
    );

    for (let i = 2; i <= totalBeds; i++) {
      let lv = 0;
      if (brief.floors === 2) {
        lv = i === 2 && masterLevel === 1 && totalBeds >= 3 ? 0 : 1;
      } else if (brief.floors === 3) {
        lv = i === 2 ? 1 : i >= 4 ? 2 : 1;
      }
      push(
        `kt${i}`,
        `Kamar Tidur ${i}`,
        'kamar_tidur',
        lv,
        8.6,
        6.0,
        2.1,
        lv === 0 ? 'belakang' : i % 2 === 0 ? 'depan' : 'belakang',
        'privat',
      );
    }

    // Kamar mandi terdistribusi agar setiap lantai hunian memiliki akses KM nyaman
    const totalBaths = Math.max(1, brief.bathrooms);
    for (let b = 1; b <= totalBaths; b++) {
      const lv = b === 1 ? 0 : Math.min(brief.floors - 1, b - 1);
      push(
        `km${b}`,
        totalBaths === 1 ? 'Kamar Mandi' : `Kamar Mandi ${b}`,
        'kamar_mandi',
        lv,
        3.2,
        2.25,
        1.25,
        'belakang',
        'servis',
      );
    }

    if (brief.hasWorkspace || mods.forceWorkspace) {
      push('kerja', 'Ruang Kerja', 'kerja', brief.floors > 1 ? 1 : 0, 6.2, 4.2, 1.8, brief.floors > 1 ? 'depan' : 'tengah', 'privat');
    }
    if (brief.hasLaundry || mods.forceLaundry) {
      push('cuci', 'Area Cuci', 'cuci', 0, 3.2, 2.2, 1.2, 'belakang', 'servis');
    }
    if (brief.hasStorage || mods.forceStorage) {
      push('gudang', 'Gudang', 'gudang', 0, 2.8, 2.0, 1.2, 'belakang', 'servis');
    }

    if (brief.floors > 1 && archetype === 'split_zonasi') {
      push('keluarga_atas', 'Lounge Atas / Void', 'ruang_keluarga', 1, 8.8, 5.8, 2.2, 'tengah', 'semi_publik');
    }
    if (brief.floors === 3) {
      const hasLv2 = specs.some((r) => r.preferredLevel === 2);
      if (!hasLv2) {
        push('lounge_lt3', 'Studio / Lounge Lt.3', 'kerja', 2, 10.0, 6.0, 2.2, 'depan', 'semi_publik');
      }
    }

    return specs;
  };

  const linearConcept: FloorPlanConceptV1 = {
    schemaVersion: FLOOR_PLAN_CONCEPT_SCHEMA_VERSION,
    archetype: 'linear_hemat',
    conceptName: 'Linear Efisien Hemat Biaya',
    tagline: 'Grid struktur lurus, jalur pipa terpusat, & nol lorong terbuang',
    designRationale:
      'Menyusun ruang dalam modul bentang kolom lurus yang ringkas serta mengelompokkan dapur, area cuci, dan kamar mandi pada satu poros pemipaan belakang untuk menekan biaya struktur & MEP.',
    pros: [
      'Biaya konstruksi & panjang pemipaan paling ekonomis per m²',
      'Rasio ruang efektif tinggi dengan sirkulasi koridor minimal',
      'Pelaksanaan struktur kolom-balok sederhana untuk tukang/kontraktor lokal',
    ],
    cons: [
      'Bentuk massa lebih kompak sehingga bukaan samping bergantung pada sisa halaman belakang/depan',
      'Pemisahan zona tamu dan keluarga lebih menyatu dibanding konsep split-wing',
    ],
    roofType: brief.roofType,
    style: brief.style,
    palette: brief.palette,
    hasInnerCourtyard: false,
    hasVoidOrSplitZone: false,
    rooms: buildRoomsForArchetype('linear_hemat'),
    noteModifiers: mods,
  };

  const courtyardConcept: FloorPlanConceptV1 = {
    schemaVersion: FLOOR_PLAN_CONCEPT_SCHEMA_VERSION,
    archetype: 'inner_courtyard',
    conceptName: 'Taman Dalam (Inner Courtyard) Tropis',
    tagline: 'Massa huruf L/C mengelilingi taman cahaya & ventilasi silang alami',
    designRationale:
      'Membuka ceruk taman dalam (inner courtyard) di sisi tengah lahan sehingga ruang keluarga, ruang makan, dapur, dan kamar tidur mendapat cahaya matahari pagi serta aliran angin silang khas iklim lembap Indonesia.',
    pros: [
      'Sirkulasi udara silang & pencahayaan alami optimal hingga ke tengah rumah',
      'Suasana rumah sejuk di siang hari tanpa ketergantungan AC berlebih',
      'Pemandangan taman privat dari ruang keluarga, ruang makan, dan kamar utama',
    ],
    cons: [
      'Keliling dinding luar & talang atap lebih panjang dibanding denah kotak murni',
      'Sebagian KDB lahan dialokasikan khusus untuk ruang terbuka hijau taman dalam',
    ],
    roofType: brief.roofType,
    style: brief.style,
    palette: brief.palette,
    hasInnerCourtyard: true,
    hasVoidOrSplitZone: false,
    rooms: buildRoomsForArchetype('inner_courtyard'),
    noteModifiers: mods,
  };

  const splitConcept: FloorPlanConceptV1 = {
    schemaVersion: FLOOR_PLAN_CONCEPT_SCHEMA_VERSION,
    archetype: 'split_zonasi',
    conceptName: brief.floors > 1 ? 'Zonasi Privat & Void Keluarga Lega' : 'Paviliun Split Publik–Privat',
    tagline:
      brief.floors > 1
        ? 'Poros ruang keluarga-makan lega terhubung lounge atas dengan sayap tidur tenang'
        : 'Sayap terima tamu & servis terpisah tegas dari sayap kamar tidur keluarga',
    designRationale:
      brief.floors > 1
        ? 'Memisahkan zona publik/tamu di depan dari poros ruang keluarga luas di tengah serta menempatkan zona tidur privat dengan koneksi visual vertikal antar-lantai.'
        : 'Membagi rumah menjadi sayap publik-servis dan sayap tidur privat sehingga tamu atau aktivitas dapur tidak mengganggu ketenangan area istirahat.',
    pros: [
      'Privasi akustik & visual kamar tidur sangat terjaga dari tamu',
      'Ruang kumpul keluarga terasa jauh lebih lapang dan representatif',
      'Alur tamu, penghuni, dan servis terpisah rapi tanpa tumpang tindih',
    ],
    cons: [
      'Membutuhkan porsi area transisi/penghubung sedikit lebih besar daripada denah linear',
      'Bentang ruang keluarga yang lebar memerlukan dimensi balok struktur yang terencana',
    ],
    roofType: brief.roofType,
    style: brief.style,
    palette: brief.palette,
    hasInnerCourtyard: false,
    hasVoidOrSplitZone: true,
    rooms: buildRoomsForArchetype('split_zonasi'),
    noteModifiers: mods,
  };

  return {
    brief,
    concepts: [linearConcept, courtyardConcept, splitConcept],
  };
}

