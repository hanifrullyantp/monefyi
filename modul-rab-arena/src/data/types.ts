import type { HouseSceneV1 } from "../integration/houseScene";
import type { ParsedRabDocument, UploadedRabSession } from "../upload/types";
import type { MassingCandidate } from "../architecture/massingTypologies";
import type { BioclimaticReport, GardenZone } from "../architecture/openingsAndBioclimatic";
import type { MepSynthesisResult, MepTakeoff } from "../mep/types";

export type Provenance = "pengguna" | "usulan_ai" | "aturan_parametrik" | "default_config";
export type Finishing = "standar" | "menengah" | "premium";
export type RoofType = "pelana" | "perisai" | "limasan" | "datar";
export type Foundation = "batu_kali" | "footplat" | "cerucuk";
export type Soil = "baik" | "sedang" | "buruk";
export type LabelRab = "INDIKATIF" | "RAB DETAIL";
export type ConfidenceLabel = "Akurat" | "Perlu cek" | "Tidak lengkap";
export type KomponenJenis = "tenaga" | "bahan" | "alat";
export type KelasSumber = "terukur" | "turunan" | "estimasi_struktur" | "persentase";

export interface Pt {
  x: number;
  y: number;
}

export type FootprintShape = "persegi" | "L" | "T" | "U" | "trapesium" | "polygon";

export interface Footprint {
  shape: FootprintShape;
  /** Kotak pembatas — dipertahankan untuk kompatibilitas & UI ringkas. */
  width: number;
  depth: number;
  /** Poligon batas lantai (CCW, meter). Sumber kebenaran geometri. */
  points: Pt[];
}

export type RoomFunction =
  | "kamar_utama" | "kamar_tidur" | "kamar_mandi" | "dapur" | "ruang_tamu" | "ruang_makan"
  | "ruang_keluarga" | "teras" | "carport" | "cuci" | "gudang" | "tangga" | "koridor" | "kerja";

export interface Room {
  id: string;
  name: string;
  fungsi: RoomFunction;
  level: number;
  /** Poligon ruangan (CCW, meter). */
  polygon: Pt[];
  wet: boolean;
  wallColor?: string;
  /** Zona penempatan dari solver: depan/tengah/belakang. */
  zone?: "depan" | "tengah" | "belakang";
  wallEnclosure?: "closed" | "half" | "open";
  locked?: boolean;
}

export interface Level {
  index: number;
  height: number;
  footprint: Footprint;
}

export interface RoofSpec {
  type: RoofType;
  pitch: number;
  overhang: number;
}

export interface Assumption {
  source: Provenance;
  /** true = nilai dikonfirmasi pengguna. "Belum tahu" => answered true, confirmed false. */
  confirmed: boolean;
  confidence: number;
  answered?: boolean;
  note?: string;
}

export interface WallSegment {
  id: string;
  level: number;
  a: Pt;
  b: Pt;
  length: number;
  thickness: number;
  kind: "exterior" | "interior";
  roomIds: string[];
  /** Sisi berbatasan lahan tetangga (untuk peringatan jendela bila setback < 1.5 m). */
  neighborBoundary?: boolean;
}

export interface Opening {
  id: string;
  width: number;
  type?: OpeningType;
  roomIds?: string[];
  wallSegment?: { x1: number; y1: number; x2: number; y2: number };
  swing?: "in" | "out" | "left" | "right" | "none";
  level?: number;
  wallId?: string;
  offsetM?: number;
  hingeEnd?: "start" | "end";
  swingRoomId?: string;
  height?: number;
  /** Kompatibilitas evaluator graf pintu Fase 1A+1B & Fase E bukaan denah. */
  kind?: "pintu" | "jendela" | "kaca_mati" | "door" | "window" | string;
  wall?: "luar" | "dalam";
  roomId?: string;
  roomA?: string;
  roomB?: string;
  toExterior?: boolean;
  isEntry?: boolean;
  a?: Pt;
  b?: Pt;
  /** Klasifikasi pintu cerdas (Fase 1): tipe fungsional pintu. */
  doorKind?: "double_swing" | "pivot" | "single_swing" | "sliding_glass" | "folding_glass" | "waterproof_swing";
  /** Ambang turun (cm) untuk pintu kamar mandi (waterproof_swing, -2 s.d. -3 cm). */
  thresholdDropCm?: number;
  /** Titik sisi gagang (latch-side) untuk penempatan saklar 15-25 cm dari kusen. */
  latchSide?: Pt;
  /** Peneduh termal untuk bukaan kaca menghadap Barat. */
  shade?: "overhang" | "canopy" | "secondary_skin" | "none";
  /** Luas kaca (m²) untuk perhitungan rasio terang alami. */
  glassAreaM2?: number;
}

export interface StructuralCrossSections {
  sloofW: number;
  sloofH: number;
  sloofSteelKgM3: number;
  kolomPraktisW: number;
  kolomPraktisD: number;
  kolomPraktisSteelKgM3: number;
  kolomPraktisSpacingM: number;
  kolomStrukturW: number;
  kolomStrukturD: number;
  kolomStrukturSteelKgM3: number;
  ringBalokW: number;
  ringBalokH: number;
  ringBalokSteelKgM3: number;
  balokW: number;
  balokH: number;
  balokSteelKgM3: number;
  platTebal: number;
  platSteelKgM3: number;
  tanggaBetonPerLantai: number;
  tanggaSteelKgM3: number;
  tanggaBekistingPerLantai: number;
}

export interface ElementTakeoff {
  count?: number;
  length?: number;
  area?: number;
  betonM3: number;
  besiKg: number;
  bekistingM2: number;
}

export interface StructuralTakeoffResult {
  status: "terkonfirmasi" | "asumsi_struktur";
  kalibrasiSumber: string;
  panjangPondasi: number;
  panjangPondasiMenerus?: number;
  sloof: ElementTakeoff;
  kolomStruktur: ElementTakeoff;
  kolomPraktis: ElementTakeoff;
  kolom: ElementTakeoff;
  ringBalok: ElementTakeoff;
  balokInduk: ElementTakeoff;
  balok: ElementTakeoff;
  plat: ElementTakeoff;
  tangga: ElementTakeoff;
  footplat?: ElementTakeoff;
  pondasiTambahan: {
    aanstampingM3: number;
    urugPasirPondasiM3: number;
    lantaiKerjaM3: number;
  };
  totalBetonM3: number;
  totalBesiKg: number;
  totalBekistingM2: number;
}

export interface SmkkLineItem {
  kode: "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H" | "I";
  uraian: string;
  satuan: string;
  volume: number;
  hargaSatuan: number;
  jumlah: number;
  catatan: string;
}

export interface SmkkBreakdown {
  total: number;
  items: SmkkLineItem[];
  citation: string;
  excludedFromOverheadProfit: true;
  workerCount: number;
  durationMonths: number;
}

export interface SiteScope {
  pagar?: boolean;
  panjangPagar?: number;
  sambunganUtilitas?: boolean;
  torenPompa?: boolean;
  drainase?: boolean;
  panjangDrainase?: number;
  railingBalkon?: boolean;
  panjangRailingBalkon?: number;
  pilarFasad?: boolean;
  kanopi?: boolean;
  luasKanopi?: number;
  platTipis?: boolean;
  volPlatTipis?: number;
}

export interface BuildingModel {
  id: string;
  name: string;
  type: string;
  area: number;
  landArea: number;
  floors: number;
  bedrooms: number;
  bathrooms: number;
  levels: Level[];
  rooms: Room[];
  roof: RoofSpec;
  finishing: Finishing;
  foundation: Foundation;
  soil: Soil;
  location: string;
  /** Disimpan untuk kompatibilitas; engine memakai indeks per jenis dari config wilayah. */
  regionIndex: number;
  ceilingHeight: number;
  doors: number;
  windows: number;
  /** Bukaan detail dari denah (opsional). Jika kosong, fallback ke doors*1.9 + windows*1.2. */
  openings?: Opening[];
  /** Segmen dinding terstruktur per lantai (opsional). */
  walls?: WallSegment[];
  /** Penampang & rasio besi tipikal (opsional). Berlabel "asumsi_struktur" bila !structureConfirmed. */
  structuralSpec?: Partial<StructuralCrossSections>;
  /** Lingkup pekerjaan tapak & utilitas (opsional). */
  siteScope?: SiteScope;
  electricalPoints: number;
  waterPoints: number;
  carport: boolean;
  created: string;
  updated: string;
  assumptions: Record<string, Assumption>;
  structureConfirmed: boolean;
  /** Denah dihasilkan solver? (untuk tombol "Reset ke hasil generator") */
  layoutSeed?: number;
  layoutTypology?: LayoutTypology;
  /** Arah jalan relatif terhadap denah (derajat, 0 = dari depan/bawah). */
  roadDirection?: number;
  /** Jumlah slot carport mobil (0 | 1 | 2). */
  carportCars?: 0 | 1 | 2;
  /** Elemen luar bangunan (kolam renang, taman, void courtyard). */
  outdoorFeatures?: OutdoorFeature[];
  /** Furnitur skala di dalam ruangan (visualisasi gambar kerja, tidak memengaruhi perhitungan RAB). */
  furniture?: FurnitureItem[];
  /** Takeoff MEP hasil sintesis otomatis (lampu/listrik/plumbing/AC) — mengganti agregat & menambah item mep.*. */
  mepTakeoff?: MepTakeoff;
  /** Graf MEP lengkap dari solver next-gen; opsional agar proyek legacy tetap valid. */
  mep?: MepSynthesisResult;
  /** Laporan bioiklim dan taman hasil solver next-gen. */
  gardens?: GardenZone[];
  bioclimatic?: BioclimaticReport;
}

export interface OutdoorFeature {
  id: string;
  kind: "kolam_renang" | "taman" | "void_courtyard";
  label: string;
  level: number;
  polygon: Pt[];
  areaM2: number;
}

export interface CompromiseOption {
  id: string;
  label: string;
  description: string;
  patchedBrief: LayoutBrief;
}

export interface SoftScoreV2Breakdown {
  total: number;
  circulationCompactness: number;
  kitchenDiningAdjacency: number;
  bathroomNearBedrooms: number;
  masterBedroomPrivacy: number;
  openingOrientation: number;
  wallCostEfficiency: number;
  roomProportion: number;
  shapeFidelity: number;
  /** Skor bioiklim & kesiapan MEP (aditif, tidak mengubah total skor legacy). */
  bioclimatic?: {
    total: number;
    crossVentilation: number;
    daylight: number;
    thermalOrientation: number;
    privacy: number;
    wetClustering: number;
  };
}

/* ---------- Denah: kebutuhan, alternatif, validasi ---------- */

export type LayoutTypology = "linear" | "L" | "courtyard" | "split" | "U";

export interface RoomRequirement {
  fungsi: RoomFunction;
  label: string;
  count: number;
  minArea: number;
  minSide: number;
  wet: boolean;
  zone: "depan" | "tengah" | "belakang";
  needsExterior: boolean;
}

export interface LayoutBrief {
  area: number;
  floors: number;
  bedrooms: number;
  bathrooms: number;
  landWidth?: number;
  landDepth?: number;
  landPolygon?: Pt[];
  roadDirection: number;
  typologyHint?: LayoutTypology | null;
  seed: number;
  priorities?: string[];
  carportCars?: 0 | 1 | 2;
  hasPool?: boolean;
  isHook?: boolean;
  roadSides?: number[];
  desiredShape?: "persegi" | "L" | "T" | "courtyard" | "U" | "bebas";
  setbacks?: { front: number; left: number; right: number; back: number };
  freeText?: string;
  strictV2?: boolean;
}

export interface LayoutScore {
  total: number;
  areaFit: number;
  circulation: number;
  plumbing: number;
  daylight: number;
  notes: string[];
}

export type OpeningType = "pintu" | "jendela" | "pintu_geser" | "bouvenlight";

export interface FurnitureItem {
  id: string;
  roomId: string;
  kind: string;
  x: number;
  y: number;
  rotation: number;
  w: number;
  d: number;
  level?: number;
}

export interface LayoutOpening {
  id?: string;
  kind?: "pintu" | "jendela" | "kaca_mati" | "door" | "window" | string;
  type?: OpeningType;
  level?: number;
  roomIds?: string[];
  roomA?: string;
  roomB?: string;
  toExterior?: boolean;
  isEntry?: boolean;
  width?: number;
  height?: number;
  swing?: "in" | "out" | "left" | "right" | "none";
  wallSegment?: { x1: number; y1: number; x2: number; y2: number };
  wallId?: string;
  offsetM?: number;
  hingeEnd?: "start" | "end";
  swingRoomId?: string;
  a?: Pt;
  b?: Pt;
}

export interface LayoutAlternative {
  id: string;
  typology: LayoutTypology;
  label: string;
  rooms: Room[];
  levels: Level[];
  score: LayoutScore;
  seed: number;
  area: number;
  architectNotes?: string[];
  feasible?: boolean;
  feasibilityReasons?: string[];
  compromiseOptions?: CompromiseOption[];
  limitations?: string[];
  softScoreBreakdown?: SoftScoreV2Breakdown;
  outdoorFeatures?: OutdoorFeature[];
  roadBearing?: number;
  walls?: WallSegment[];
  openings?: Opening[];
  furniture?: FurnitureItem[];
  /** Metadata next-gen (opsional): massa non-kotak, taman, bioiklim, sintesis MEP. */
  massing?: MassingCandidate;
  gardens?: GardenZone[];
  bioclimatic?: BioclimaticReport;
  mep?: MepSynthesisResult;
  mepTakeoff?: MepTakeoff;
}

export interface LayoutIssue {
  code: string;
  severity: "saran" | "info" | "warning" | "error";
  message: string;
  roomIds: string[];
  suggestion?: string;
  actionLabel?: string;
  actionType?: "expand-room" | "shrink-neighbor" | "expand-footprint" | "group-plumbing" | "shift-exterior" | "repair-tiling" | "ignore";
}

export interface ValidationResult {
  valid: boolean;
  issues: LayoutIssue[];
  areaDelta: number;
}

/* ---------- Katalog (komponen, analisis, mapping pekerjaan) ---------- */

export type SumberJenis =
  | "riset_resmi"
  | "ssh_daerah"
  | "input_pengguna"
  | "kalibrasi"
  | "eskalasi"
  | "asumsi"
  | "contoh";

export type AnalisisJenis = "se47" | "se47_diubah" | "komposit";
export type VerifikasiMetode = "per_analisis" | "massal" | "belum";

export interface Komponen {
  kode: string;
  uraian: string;
  jenis: KomponenJenis;
  satuan: string;
  harga: number;
  wilayah: string;
  tanggalBerlaku: string;
  sumber: string;
  sumberJenis?: SumberJenis;
  lokasi?: string;
  sumberUrl?: string;
  indeksTermasuk?: boolean;
}

export interface AnalisisKomponen {
  komponenId: string;
  koefisien: number;
  waste?: number;
}

export interface Analisis {
  id: string;
  pekerjaanId: string;
  uraian: string;
  satuan: string;
  komponen: AnalisisKomponen[];
  sumber: { regulasi: string; tahun: number | null; halaman: string | null };
  keyakinan: "terverifikasi" | "belum";
  jenisAnalisis?: AnalisisJenis;
  verifikasiMetode?: VerifikasiMetode;
  /** Untuk analisis komposit non-SE47: daftar kode penyusun & alasan eksplisit. */
  penyusun?: string[];
  alasan?: string;
}

export interface WorkItem {
  id: string;
  paket: string;
  uraian: string;
  satuan: string;
  /** Rumus dievaluasi parser (tanpa eval) dengan variabel dari geometri/model. */
  rumus: string;
  /** Rumus opsional; item aktif bila hasilnya > 0. */
  syaratAktif?: string;
  /** Boleh berisi {finishing} untuk memilih analisis per kelas finishing. */
  analisisId: string;
  /** Peta opsional per kelas finishing (lebih disukai dibanding template string). */
  analisisByFinishing?: Partial<Record<Finishing, string>>;
  kelasSumber: KelasSumber;
  /** Variabel model (kunci asumsi) yang menentukan volume. */
  slots: string[];
  /** Koefisien variasi volume bila slot belum dikonfirmasi. */
  cvVolume: number;
  relasi?: "lantai" | "basah" | "dinding" | "atap" | "plafon" | "bukaan" | "struktur" | "mep" | "umum";
  finishingSensitive?: boolean;
}

export interface Catalog {
  komponen: Komponen[];
  analisis: Analisis[];
  workItems: WorkItem[];
}

/* ---------- Hasil RAB ---------- */

export interface PackageBreakdown {
  key: string;
  label: string;
  percent: number;
  amount: number;
}

export interface AuditKomponen {
  kode: string;
  uraian: string;
  jenis: KomponenJenis;
  satuan: string;
  koefisien: number;
  waste: number;
  harga: number;
  indeks: number;
  tanggalBerlaku: string;
  sumber: string;
  sumberJenis?: SumberJenis;
  lokasi?: string;
  sumberUrl?: string;
  indeksTermasuk?: boolean;
  subtotal: number;
  specFactor?: number;
  directAmount?: number;
}

export interface BoqItem {
  id: string;
  workItemId: string;
  packageKey: string;
  packageLabel: string;
  uraian: string;
  satuan: string;
  volume: number;
  unitPrice: number;
  amount: number;
  /** Net BOQ before commercial markup. Always set on calculated rows. */
  directAmount?: number;
  directUnitPrice?: number;
  rumus: string;
  variables: Record<string, number>;
  kelasSumber: KelasSumber;
  keyakinan: ConfidenceLabel;
  relasi?: WorkItem["relasi"];
  analisisId?: string;
  analisisSumber?: string;
  analisisKeyakinan?: Analisis["keyakinan"];
  komponen: AuditKomponen[];
  faktor: { nama: string; nilai: number; sumber: string }[];
  priceDate: string;
  verified: boolean;
  custom?: boolean;
  isStructure?: boolean;
  /** True bila item dikecualikan dari overhead/profit (mis. SMKK SE 47 Lampiran III hlm. 28). */
  excludedFromOverheadProfit?: boolean;
}

export interface RekapRow {
  kode: string;
  uraian: string;
  jenis: KomponenJenis;
  satuan: string;
  qty: number;
  cost: number;
}

export interface RabResult {
  label: LabelRab;
  subtotal: number;
  overhead: number;
  profit: number;
  ppn: number;
  total: number;
  p10: number;
  p90: number;
  perM2: number;
  completeness: number;
  completenessDetail: { key: string; label: string; confirmed: boolean }[];
  confidence: ConfidenceLabel;
  packages: PackageBreakdown[];
  items: BoqItem[];
  materials: RekapRow[];
  labor: RekapRow[];
  equipment: RekapRow[];
  sCurve: { week: number; planned: number; actual?: number }[];
  terms: { label: string; percent: number; amount: number; note: string }[];
  verifiedPercent: number;
  priceConfidence: number;
  indikator: {
    koefisien: number;
    hargaDasar: number;
    volume: number;
  };
  /** Rencana anggaran proyek (biaya riil kontraktor) & margin. */
  rap: RapBreakdown;
  /** Item pekerjaan yang tidak punya analisis (tidak dihitung diam-diam). */
  missingAnalysis: string[];
  stalePrices: number;
  overheadMode: "rekap" | "dalam_harga";
  warnings: string[];
  checks: { id: string; severity: "error" | "warning" | "info"; title: string; detail: string; suggestion: string; action: "perbaiki" | "tambahkan" | "tinjau" }[];
  calibrationId?: string;
  computeMs: number;
  /** Rincian penerapan SMKK per SE 47 Lampiran III (hlm. 2, 28, 30–38). */
  smkk?: SmkkBreakdown;
  /** Ringkasan takeoff struktur per elemen (sloof, kolom, balok, plat, tangga). */
  structuralSummary?: StructuralTakeoffResult;
}

/* ---------- Proyek & state ---------- */

export interface ActualRecord {
  id: string;
  projectId: string;
  /** Nama proyek realisasi (opsional; dipakai saat input mandiri/impor tanpa proyek estimator). */
  projectName?: string;
  /** Identitas pengguna/perusahaan opsional untuk kalibrasi per pengguna (Fase G). */
  userId?: string;
  tanggal: string;
  perPaket: Record<string, number>;
  /** Total biaya realisasi (Rp); opsional bila seluruh rincian sudah ada di perPaket. */
  actualTotal?: number;
  /** Referensi dokumen/kontrak/BAST/nota untuk verifikasi T1/T3. */
  sumber?: string;
  /** Penanda data sintetik vs nyata (Rule A5: kalibrasi hanya memakai data non-sintetik). */
  synthetic?: boolean;
  /** Progres kumulatif per minggu (%) — opsional, untuk kurva S aktual. */
  progress?: number[];
  estimateAtRecord: { total: number; perPaket: Record<string, number> };
  context: { finishing: Finishing; location: string; area: number; floors: number };
}

export interface CalibrationFactors {
  finishing: Partial<Record<Finishing, number>>;
  wilayah: Record<string, number>;
  perPaket?: Record<string, number>;
  perPengguna?: Record<string, number>;
  produktivitas: number;
  sampleCounts?: {
    total: number;
    wilayah: Record<string, number>;
    perPaket: Record<string, number>;
    finishing: Record<string, number>;
    pengguna: Record<string, number>;
  };
}

export interface CalibrationVersion {
  id: string;
  createdAt: string;
  label: string;
  factors: CalibrationFactors;
  status: "aktif" | "dibatalkan";
  basis: string;
}

export interface Project {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  status: "draf" | "indikatif" | "detail";
  archived: boolean;
  location: string;
  model: BuildingModel;
  ratesLocked?: boolean;
  /** Snapshot harga komponen saat "Kunci harga" diaktifkan. */
  priceSnapshot?: Komponen[];
  boqOverrides?: Record<string, { volume?: number; unitPrice?: number; removed?: boolean; uraian?: string; formula?: string }>;
  /** Override harga komponen khusus proyek ini (Fase B3). */
  priceOverrides?: Record<string, { harga: number; satuan: string; alasan?: string; updatedAt?: string }>;
  /** Tingkat spesifikasi per kelompok (sumber kebenaran mutu). */
  spec?: SpecState;
  /** Spesifikasi tampak depan. */
  facade?: FacadeSpec;
  /** Lingkup opsional yang dapat dihapus optimizer. */
  scope?: { carport: boolean; canopy: boolean; balcony: boolean; secondarySkin: boolean };
  /** PPN aktif untuk proyek ini. */
  ppnEnabled?: boolean;
  /** Target planner harga (opsional, untuk selisih di dashboard). */
  targets?: PricingTargets;
  extraItems?: BoqItem[];
  lastSavedAt: string;
  thumbnail?: string;
  thumbnailKey?: string;
  stage: 1 | 2;
  answers: ConversationStep[];
  qualityFlag?: string;
  completed?: boolean;
  /** Model 3D arsitektur kanonik (HouseSceneV1) hasil sinkronisasi Studio 3D. */
  houseScene?: unknown;
}

export interface ConversationStep {
  question: string;
  answer: string;
  at: string;
  slot: string;
}

export interface ScenarioVersion {
  id: string;
  projectId: string;
  label: string;
  createdAt: string;
  total: number;
  p10: number;
  p90: number;
  completeness: number;
  pricesLocked: boolean;
  modelSnapshot: BuildingModel;
  pricingSnapshot?: RapBreakdown;
  specSnapshot?: SpecState;
  facadeSnapshot?: FacadeSpec;
  scopeSnapshot?: Project["scope"];
  rap?: number;
  margin?: number;
}

export interface Correction {
  id: string;
  projectId?: string;
  context: { type: string; area: number; floors: number; location: string; finishing: Finishing };
  field: string;
  proposed: string | number;
  corrected: string | number;
  at: string;
  approval?: "pending" | "approved" | "rejected";
  source?: "pengguna" | "seed";
  total?: number;
  perPackage?: Record<string, number>;
}

export interface LearnedPattern {
  id: string;
  field: string;
  value: string | number;
  label: string;
  count: number;
  total: number;
  status: "pending" | "approved" | "rejected";
  contexts: string[];
  updatedAt: string;
}

export type MarkupBasis = "direct" | "rap";
export type CommercialProfileId = "hps_pemerintah" | "kontraktor_swasta" | "borongan_tukang" | "kustom";

export interface CommercialProfile {
  id: CommercialProfileId;
  label: string;
  description: string;
  citation: string;
  indirectPercent: number;
  contingencyPercent: number;
  overheadPercent: number;
  profitPercent: number;
  ppnEnabled: boolean;
  ppnPercent: number;
  markupBasis: MarkupBasis;
}

export interface AppSettings {
  rapConfig?: { indirectPercent: number; contingencyPercent: number };
  /** Basis perhitungan overhead & profit ("direct" = SE 47 biaya langsung bersih; "rap" = termasuk kontingensi/tak langsung). */
  markupBasis?: MarkupBasis;
  /** Profil struktur komersial aktif. */
  commercialProfile?: CommercialProfileId;
  materialFactors?: Partial<Record<SpecGroupKey, MaterialFactorRow>>;
  overheadPercent: number;
  profitPercent: number;
  ppnPercent: number;
  overheadMode: "rekap" | "dalam_harga";
  priceStaleMonths: number;
  aiProvider: "mock" | "openai" | "anthropic";
  aiKey: string;
  aiModel: string;
  sampleMode: boolean;
  engineMode: "local" | "remote";
  remoteUrl: string;
}

export interface ToastMessage {
  id: string;
  title: string;
  detail?: string;
  tone: "success" | "info" | "warning" | "danger";
}

export interface EstimatorModuleProps {
  onNavigateBack?: () => void;
  onProjectCreated?: (project: Project) => void;
  onEvent?: (event: { type: string; payload?: unknown }) => void;
  currentUser?: { name: string; email?: string };
  theme?: { accent?: string; surface?: string };
  initialProjectId?: string;
  engineMode?: "local" | "remote";
  remoteUrl?: string;
  /** Muat state tersimpan dari host (mis. Supabase `rab_app_state`). Fallback: IndexedDB modul. */
  loadPersistedState?: () => Promise<unknown | null>;
  /** Simpan state ke host (dipanggil ter-debounce berdampingan dengan IndexedDB). */
  persistState?: (state: unknown) => Promise<void>;
  /** Jembatan "Buat Penawaran": proyek RAB -> draft estimasi/penawaran host. */
  onCreateQuotation?: (payload: QuotationRequest) => void | Promise<void>;
  /** Buka halaman impor & verifikasi AHSP milik host (jika tersedia). */
  onOpenAhspCatalog?: () => void;
  /** Buka Froyek 3D Studio milik host dan sinkronkan balik HouseSceneV1 ke proyek RAB. */
  onOpen3dStudio?: (payload: { project: Project; scene: HouseSceneV1; applyBack: (scene: HouseSceneV1) => void }) => void;
  /** Alias kompatibilitas launcher 3D Studio. */
  onOpen3DStudio?: (project: Project, applyBack: (scene: unknown) => void) => void;
  /** Muat draf referensi harga resmi dari host (mis. @rab-repo-harga JSON). */
  loadPriceReferenceDraft?: () => Promise<PriceReference[]>;
  /** Muat referensi harga terbit & IKK live dari host (mis. Supabase rab_price_reference & rab_region_index). */
  loadPublishedPrices?: () => Promise<{
    references?: PriceReference[];
    regionIkk?: RegionIndexEntry[];
    materialIndices?: MaterialPriceIndexPoint[];
  }>;
  /** Terbitkan referensi terpilih ke host/Supabase (khusus super admin). */
  publishReferencesToRemote?: (refs: PriceReference[]) => Promise<{ count: number; error?: string }>;
  /** Parse berkas unggahan RAB (.csv/.xlsx/.pdf) melalui adapter host (browser). */
  parseUploadedFile?: (file: File) => Promise<ParsedRabDocument>;
  /** Simpan sesi unggahan RAB ke penyimpanan host/cloud (opsional; fallback lokal tetap aktif). */
  saveUploadedSession?: (session: UploadedRabSession) => Promise<void>;
  /** Hapus berkas mentah dari bucket privat host (`rab-uploads-private`) kapan saja. */
  deleteUploadedRawFile?: (uploadId: string, fileName: string) => Promise<void>;
  /** Apakah pengguna saat ini adalah Super Admin terverifikasi (akses Moderasi Korpus U5). */
  isSuperAdmin?: boolean;
}

/* ---------- Bridge host: penawaran dari proyek RAB (GAP-01) ---------- */

export interface QuotationProjectSummary {
  id: string;
  name: string;
  customerName?: string;
  location?: string;
}

export interface QuotationItem {
  kode: string;
  uraian: string;
  jenis: KomponenJenis;
  satuan: string;
  harga: number;
  wilayah?: string;
  volume?: number;
  paket?: string;
}

export interface QuotationMeta {
  label: LabelRab;
  confidence: ConfidenceLabel;
  indikator: {
    koefisien: number;
    hargaDasar: number;
    volume: number;
  };
  overheadPercent: number;
  profitPercent: number;
  ppnPercent: number;
  ppnEnabled: boolean;
  commercialProfile?: CommercialProfileId;
  markupBasis?: MarkupBasis;
  structureConfirmed: boolean;
  isUncalibrated: boolean;
  p10?: number;
  p90?: number;
}

export interface QuotationRequest {
  project: QuotationProjectSummary;
  items: QuotationItem[];
  meta?: QuotationMeta;
}

/* ---------- Spesifikasi (tingkat geser) ---------- */

export type SpecLevel = "ekonomis" | "standar" | "menengah" | "premium";

export interface MaterialFactorRow {
  factors: Record<SpecLevel, number>;
  source: string;
  calibrated: boolean;
}

export type SpecGroupKey =
  | "struktur" | "dinding" | "atap" | "plafon" | "lantai" | "kusen" | "cat"
  | "sanitair" | "listrik" | "air" | "tampak" | "kitchen";

export interface SpecGroup {
  key: SpecGroupKey;
  label: string;
  hint: string;
  /** Paket pekerjaan yang terpengaruh. */
  packages: string[];
  /** Bobot "terlihat user" untuk kendala lunak optimizer (0..1). */
  visibility: number;
  /** Boleh diturunkan di bawah standar? */
  structural?: boolean;
}

export type SpecState = Record<SpecGroupKey, SpecLevel>;

export interface SpecConstraint {
  when: { group: SpecGroupKey; level: SpecLevel };
  requires: { group: SpecGroupKey; minLevel: SpecLevel };
  reason: string;
}

/* ---------- Tampak depan ---------- */

export type FacadeStyle = "minimalis" | "tropis" | "skandinavia" | "klasik_modern" | "industrial";

export interface FacadeSpec {
  style: FacadeStyle;
  cantilever: number;
  splitLevel: boolean;
  roofType: RoofType;
  roofPitch: number;
  overhang: number;
  canopy: boolean;
  windows: "standar" | "panjang" | "kaca_mati";
  louvre: boolean;
  columns: number;
  secondarySkin: boolean;
  balcony: boolean;
  carport: "tidak" | "terbuka" | "tertutup";
  fence: boolean;
  accentWall: boolean;
  planter: boolean;
  frontStairs: boolean;
  palette: string;
}

/* ---------- RAP / margin / planner harga ---------- */

export interface RapBreakdown {
  direct: number;
  indirect: number;
  contingency: number;
  rap: number;
  sellingPrice: number;
  ppn: number;
  margin: number;
  marginPercent: number;
  overhead: number;
  profit: number;
  total: number;
  ppnEnabled: boolean;
  /** Basis perhitungan overhead/profit yang diterapkan. */
  markupBasis?: MarkupBasis;
  /** Profil struktur komersial aktif. */
  commercialProfile?: CommercialProfileId;
  /** Kutipan aturan struktur harga. */
  markupCitation?: string;
}

export interface PricingTargets {
  sellingPrice: number | null;
  margin: number | null;
  rap: number | null;
  locked: "sellingPrice" | "margin" | "rap" | null;
  ppnEnabled: boolean;
}

export interface OptimizerStep {
  group: SpecGroupKey;
  label: string;
  from: SpecLevel;
  to: SpecLevel;
  saving: number;
  impact: "rendah" | "sedang" | "tinggi";
  reason: string;
}

export interface ScopeReduction {
  key: "carport" | "canopy" | "balcony" | "secondarySkin" | "area";
  label: string;
  saving: number;
  note: string;
}

export interface OptimizerResult {
  feasible: boolean;
  reachedTarget: boolean;
  steps: OptimizerStep[];
  spec: SpecState;
  rap: number;
  sellingPrice: number;
  margin: number;
  shortfall: number;
  safeFloorRap: number;
  scopeOptions: ScopeReduction[];
  notes: string[];
  elapsedMs: number;
}

export interface EfficiencyRow {
  group: SpecGroupKey;
  label: string;
  currentCost: number;
  maxSaving: number;
  impact: "rendah" | "sedang" | "tinggi";
  portion: number;
  blockedReason?: string;
}

export interface PricingScenario {
  id: string;
  projectId: string;
  name: string;
  createdAt: string;
  spec: SpecState;
  scope: { carport: boolean; canopy: boolean; balcony: boolean; secondarySkin: boolean };
  rap: number;
  sellingPrice: number;
  total?: number;
  ppn?: number;
  margin: number;
  marginPercent: number;
  /** Target harga saat skenario disusun; dipakai ulang saat diterapkan ke proyek. */
  targets?: PricingTargets;
}

export interface StructureRule {
  key: string;
  label: string;
  minSpecLevel: SpecLevel;
  appliesWhen?: { floors?: number; soil?: Soil; roofHeavy?: boolean };
  note: string;
}

export interface AhspDataset {
  id: string;
  name: string;
  year: number | null;
  region: string;
  effectiveDate: string;
  source: string;
  analysisCount: number;
  verifiedPercent: number;
  importedAt: string;
  sample: boolean;
}

/* ---------- Fase B1: Riset harga & buku harga pengguna ---------- */

export type PriceSourceJenis =
  | "bps_ikk"
  | "bps_indeks"
  | "ssh_daerah"
  | "hsbgn"
  | "ekatalog"
  | "marketplace"
  | "input_pengguna";

export interface PriceSource {
  id: string;
  nama: string;
  jenis: PriceSourceJenis;
  url: string;
  tanggalTerbit: string | null;
  filePath: string;
  sha256: string;
}

export interface PriceReference {
  id?: string;
  komponenKode: string;
  lokasi: string;
  harga: number;
  satuan: string;
  satuanSumber?: string;
  sourceId: string;
  halaman?: string | null;
  uraianAsli?: string;
  tanggalBerlaku: string;
  status: "draft" | "terbit" | "arsip";
  periode: string;
  outlier?: boolean;
  catatanTinjau?: string;
}

export interface RegionIndexEntry {
  kodeWilayah: string;
  nama: string;
  provinsi?: string;
  ikk: number;
  tahun: number;
  sourceId?: string;
}

export interface PriceBookEntry {
  kode: string;
  lokasi: string;
  harga: number;
  satuan: string;
  catatan?: string;
  alasan?: string;
  versi: number;
  updatedAt: string;
  history: { harga: number; at: string; alasan?: string }[];
}

export interface MaterialPriceIndexPoint {
  periode: string; // "YYYY-MM" atau "YYYY-MM-DD"
  indeks: number;
  basis?: string;
  sumber?: string;
}
