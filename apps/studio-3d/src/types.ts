// 3D Intero — Tipe data inti (semua ukuran dalam mm)
import type { FroyekSceneV2 } from './kernel/scene';

export interface V2 { x: number; z: number }
export interface V3 { x: number; y: number; z: number }

export interface Wall {
  id: string;
  name: string;
  start: V2;
  end: V2;
}

export type ItemType =
  | 'base' | 'sink_base' | 'cooktop_base' | 'drawer_base' | 'dishwasher'
  | 'wall' | 'tall' | 'corner_base' | 'corner_wall'
  | 'fridge' | 'electronic' | 'hood' | 'island' | 'bar' | 'custom';

export type DoorMaterial = 'HPL' | 'Duco' | 'PVC' | 'ACP' | 'Solid Wood' | 'Glass';
export type HandleType = 'bar' | 'knob' | 'j' | 'gola' | 'push';
export type HandlePosition = 'top' | 'middle' | 'bottom';
export type Accessory = 'shelf' | 'dish_rack' | 'spice_rack' | 'gas_rack' | 'cutlery_drawer' | 'trash_bin' | 'lazy_susan';
export type GasType = '12kg' | '3kg' | '5.5kg';
export type Slot1 = 'magiccom' | 'dispenser' | 'oven' | 'shelf';
export type Slot2 = 'oven' | 'microwave' | 'coffee' | 'shelf' | 'door';
export type FridgeType = 'single' | 'french' | 'sbs';
export type CountertopType =
  | 'granit_hitam' | 'granit_putih' | 'granit_grey' | 'marble_putih' | 'marble_hitam' | 'carrara' | 'calacatta'
  | 'quartz_white' | 'quartz_grey' | 'quartz_black' | 'solid_surface' | 'butcher_block' | 'hpl' | 'marble_grey';
export type FinishType = 'plain' | 'marble_granite' | 'ceramic';
export type ToolId = 'select' | 'hand' | 'orbit' | 'zoom' | 'move' | 'rotate' | 'scale' | 'tape' | 'dimension' | 'protractor' | 'paint' | 'eyedropper';
export type ViewMode = 'perspective' | 'top' | 'front' | 'back' | 'left' | 'right' | 'iso';
export type TopSubMode = 'all' | 'base' | 'wall' | 'split';
export type RowKind = 'base' | 'wall' | 'tall' | 'free';
export type LedTemp = 3000 | 4000 | 6500;
export type UiMode = 'simple' | 'advanced';
export type Theme = 'light' | 'dark';
export type LayerGrouping = 'wall' | 'type' | 'material';

export interface Materials {
  doorMaterial: DoorMaterial;
  doorColor: string;
  doorTextureDataUrl?: string;
  bodyFollowsDoor: boolean;
  bodyColor: string;
  bodyTextureDataUrl?: string;
  sidesFollowDoor: boolean;
  toeKickFollowsDoor: boolean;
  toeKickColor?: string;
  handleColor: string;
  handleType: HandleType;
  handleLength: number;
  handlePosition: HandlePosition;
  softClose: boolean;
  interiorColor?: string;
  /** ID preset warna ACP Doff (lihat acpCatalogPresets.ts) ketika doorMaterial === 'ACP'. */
  acpColorId?: string;
}

export interface LedConfig {
  underCabinet: boolean;
  insideUpper: boolean;
  insideBase: boolean;
  plinth: boolean;
  temperature: LedTemp;
  trigger: 'always' | 'onOpen';
  intensity: number; // 0-100
}

export interface CustomShape {
  id: string;
  kind: 'box' | 'cylinder' | 'sphere' | 'torus' | 'prism';
  w: number; h: number; d: number;
  x: number; y: number; z: number;
  color: string;
  metalness: number;
  roughness: number;
  opacity: number;
  animation: 'none' | 'pullout' | 'swing' | 'liftup' | 'spin';
}

export interface CustomComponent {
  id: string;
  name: string;
  category: string;
  tags: string[];
  description: string;
  dims: { w: number; h: number; d: number };
  shapes: CustomShape[];
  createdAt: string;
  thumbnail?: string;
}

export interface CabinetTierSpec {
  hMm: number;
  door: 'sliding' | 'swing' | 'open' | 'flap_down';
  doorCount: number;
  shelves: number;
  label?: string;
}

export interface FurnitureWindowZone {
  wall: string;
  xMm: number;
  widthMm: number;
  sillMm: number;
  heightMm: number;
}

export interface ItemConfig {
  wallGapBeforeMm?: number;
  concrete_existing?: ConcreteExistingConfig;
  countertopAppliance?: 'magiccom' | 'air_fryer';
  upperAppliance?: 'oven' | 'microwave';
  doorCount?: 0 | 1 | 2;
  hingeSide?: 'left' | 'right';
  hingeSideSource?: 'auto' | 'manual';
  drawerCount?: number;
  openShelf?: boolean;
  toeKickHeight?: number;
  leftAccessory?: Accessory;
  rightAccessory?: Accessory;
  gasType?: GasType;
  spiceWidth?: 150 | 200;
  glassDoor?: boolean;
  liftUp?: boolean;
  note?: string;           // catatan produksi per kabinet
  doorNote?: string;
  prodStatus?: ProdStatus; // status produksi kabinet
  method?: ProdMethod;     // override metode konstruksi per kabinet
  cornice?: boolean;
  corniceHeight?: number;
  corniceWidth?: number;   // overhang topi (mm)
  corniceLight?: boolean;  // lampu di bawah topi
  doorType?: 'swing' | 'liftup' | 'flap_down'; // swing = buka samping, liftup = pull-up, flap_down = rebah bawah
  /** Tutup plafon mati (bukan pintu) dari puncak kabinet s/d settings.ceilingHeightMm. */
  ceilingFiller?: boolean;
  /** Internal: slot filler dari generator yang layak dikonversi jadi tall pantry (model '09' ACP Doff). Dibersihkan setelah dipakai. */
  autoFillPantryCandidate?: boolean;
  /** Oven tanam di bawah meja (cooktop_base). */
  underCounterOven?: boolean;
  /** Override warna ACP Doff per item (mengacu AcpColorId pada acpCatalogPresets.ts). */
  acpColorId?: string;
  doubleStack?: boolean;
  upperTierHeight?: number;
  wallTier1HeightMm?: number;
  wallTier2HeightMm?: number;
  wallTier2DepthMm?: number;
  gasAccessStyle?: 'pull_out' | 'swing_door' | 'open_niche';
  cornerDoorStyle?: 'bifold' | 'two' | 'one' | 'diagonal' | 'open_corner';
  shelfCount?: number;
  lazySusan?: boolean;
  cornerOrientation?: 'auto' | 'left' | 'right';
  fridgeType?: FridgeType;
  fridgeW?: number;
  fridgeH?: number;
  fridgeD?: number;
  slot1?: Slot1;
  slot2?: Slot2;
  electronicPreset?: string;
  hoodHeight?: number;
  islandDoorsPerSide?: number;
  stools?: number;
  barOverhang?: number;
  footRest?: boolean;
  parentId?: string;
  customShapes?: CustomShape[];
  customName?: string;

  // Universal engine — detail kabinet & kitchen set (FroyekFurnitureV1/V2)
  cabinetTiers?: CabinetTierSpec[];
  bays?: number;
  boardMm?: number;
  plinthMm?: number;
  crownMolding?: boolean;
  handleless?: boolean;
  grainDirection?: 'vertical' | 'horizontal' | 'none';
  interiorColor?: string;
  shelfSupport?: 'standard' | 'l_bracket_white';
  accentBand?: { enabled: boolean; color: string; yBottomMm?: number; heightMm: number; wrapSides: boolean };
  slidingDoors?: boolean;
  doorsStyle?: 'swing' | 'sliding' | 'open' | 'flap_down';
  sinkFinish?: 'steel' | 'matte_black';
  faceStyle?: 'flat' | 'shaker' | 'beadboard' | 'wood_slat';
  glassStyle?: 'clear' | 'fluted' | 'smoked';
  frameColor?: string;
  drawerRatios?: number[];
  underModule?: 'none' | 'open_cubby' | 'slim_hood_black';
  underModuleHeight?: number;
  slot1Style?: 'standard' | 'framed_pocket';
  slot1BottomY?: number;
  slot1PocketW?: number;
  overheadCanopy?: 'none' | 'wood_slat_pergola' | 'hanging_iron_rack';
  utensilRail?: boolean;
  baseSupport?: 'plinth' | 'open_legs_wood' | 'open_legs_metal' | 'wall_hung';
  waterfall?: 'none' | 'left' | 'right' | 'both';
  endShape?: 'rect' | 'chamfer_left' | 'chamfer_right' | 'quarter_round_left' | 'quarter_round_right';
  floatingShelf?: boolean;
  plankThickness?: number;
  kneeSpace?: boolean;
  customElevation?: boolean;
  applianceGap?: boolean;
  hangingRack?: boolean;
  benchSeat?: boolean;
  tvBackdrop?: boolean;
  mirrorLed?: boolean;
  backdropStyle?: 'wood_slat' | 'marble' | 'panel';
  windowGlassBacking?: boolean;
  kindLabel?: string;
}

export type ConcretePostSide = 'left' | 'right';
export interface ConcreteExistingConfig {
  slabMm: number;
  postMm: number;
  postSides: ConcretePostSide[];
  /** Set hanya untuk pengecoran baru; proyek lama tetap dianggap beton eksisting. */
  cast?: { rebarDiameterMm: number; rebarSpacingMm: number; showRebar: boolean };
}

export interface Item {
  id: string;
  name: string;
  type: ItemType;
  wallId: string | null;
  orderIndex: number;
  position: V3;      // posisi dunia (origin lokal = tengah-bawah footprint)
  rotationY: number; // derajat
  dims: { w: number; h: number; d: number };
  materials: Materials;
  config: ItemConfig;
  led: LedConfig;
  visible: boolean;
  locked: boolean;
  colorLabel: string | null;
  createdAt: string;
}

export interface CountertopSettings {
  type: CountertopType;
  finishType?: FinishType;
  /** Warna permukaan. Kosong = warna bawaan jenis (granit, marmer, dll). */
  color?: string | null;
  textureDataUrl?: string;
  thickness: number;
  overhang: number;
  backsplash: boolean;
  backsplashAuto: boolean; // mengikuti dasar kabinet atas (wallGap)
  backsplashHeight: number; // dipakai saat backsplashAuto = false
  backsplashColor: string;
  backsplashTextureDataUrl?: string;
  backsplashType?: FinishType;
  matchBacksplashToCountertop?: boolean;
  /** Legacy synchronization flag retained for old project files. */
  countertopMatchesBacksplash?: boolean;
}

/** Cakupan properti global: kabinet atas (wall), kabinet bawah (base), atau semua. */
export type ItemScope = 'wall' | 'base' | 'all';
export interface ScopeDefault { config?: ItemConfig; materials?: Partial<Materials>; led?: Partial<LedConfig> }

export interface ProjectSettings {
  globalCabinetHeight: number;
  baseHeight: number;
  wallGap: number;
  wallDepth: number;
  toeKick: number;
  unit: 'mm';
  countertop: CountertopSettings;
  appearance: SceneAppearance;
  production: ProductionSettings;
  /** Default properti per cakupan — diterapkan juga ke komponen yang ditambahkan nanti. */
  scopeDefaults?: Partial<Record<ItemScope, ScopeDefault>>;
  /** Tinggi plafon ruangan (mm) — batas atas Tutup Plafon Mati. Default 2700. */
  ceilingHeightMm?: number;
  /** Aktifkan Tutup Plafon Mati global pada kabinet yang mendukungnya. */
  ceilingFiller?: boolean;
  /** Preset warna ACP Doff global untuk kabinet atas (two-tone). */
  upperColorId?: string;
  /** Preset warna ACP Doff global untuk kabinet bawah (two-tone). */
  lowerColorId?: string;
  /** Kabinet tall mengikuti palet zona 'lower' (bawah) atau 'upper' (atas). Default 'lower'. */
  tallFollowsZone?: 'lower' | 'upper';
}

export interface SceneAppearance {
  canvasColor: string;
  wallColor: string;
  floorColor: string;
}

export interface DimensionLine {
  id: string;
  a: V3;
  b: V3;
  label?: string;
}

export interface FroyekNotice {
  severity: 'info' | 'warning' | 'limitation';
  element?: string;
  requested?: string;
  appliedAlternative?: string;
  userMessage: string;
}

export interface ProjectData {
  formatVersion: string;
  appVersion: string;
  projectName: string;
  createdAt: string;
  modifiedAt: string;
  settings: ProjectSettings;
  walls: Wall[];
  cabinets: Item[];
  dimensions: DimensionLine[];
  customComponents: CustomComponent[];
  materialCatalog?: VisualMaterial[];
  hiddenPeople?: string[];
  notices?: FroyekNotice[];
  froyekSourceIdeal?: { notices?: FroyekNotice[] };
  windowZones?: FurnitureWindowZone[];
  /** Adegan kernel 3D V2 (FroyekSceneV2) yang disimpan bersama proyek. */
  kernelScene?: FroyekSceneV2 | null;
}

export interface VisualMaterial {
  id: string;
  name: string;
  color: string;
  imageDataUrl?: string;
}

export interface LibraryEntry {
  id: string;
  name: string;
  category: string;
  type: ItemType;
  dims: { w: number; h: number; d: number };
  config?: ItemConfig;
  desc?: string;
}

export type KitchenShape = 'I' | 'L' | 'U' | 'G';

export interface WizardAppliance {
  enabled: boolean;
  wallId: string;
  fromCorner: number; // cm dari sudut kiri
}

export type StructurePresetId = 'minimalis-hemat' | 'laci-modern' | 'full-plafon' | 'rak-terbuka' | 'aksen-kaca';

export interface StructurePreset {
  id: StructurePresetId;
  label: string;
  base: 'doors' | 'drawers' | 'mixed';
  upper: 'full' | 'glass-accent' | 'open-shelf' | 'none';
  tall: 'none' | 'fridge' | 'pantry+fridge';
  upperToCeiling: boolean;
}

export interface WizardInput {
  shape: KitchenShape;
  structurePreset?: StructurePresetId;
  lengths: { left: number; back: number; right: number; front: number }; // cm
  island: boolean;
  islandPos?: { x: number; z: number } | null; // cm, pusat island (bisa di-drag di diagram)
  islandDims: { w: number; d: number };
  sink: WizardAppliance;
  cooktop: WizardAppliance;
  fridge: WizardAppliance;
  electronic: WizardAppliance;
  options: {
    magiccom: boolean; dispenser: boolean; microwave: boolean;
    airFryer?: boolean; oven?: boolean;
    bar: boolean; dishRack: boolean; spiceRack: boolean; gasRack: boolean;
    /** false = estimasi tidak memuat kabinet atas, jadi baris atas tidak digambar. */
    wallCabinets?: boolean;
    /** false = kompor ada, cooker hood tidak. */
    hood?: boolean;
  };
  style: string | null;
  modelPreset?: import('./lib/designPreset').ModelPreset;
  concreteExisting?: ConcreteExistingConfig;
  manualAppliancePlacement?: boolean;
  material: {
    doorMaterial: DoorMaterial; doorColor: string; bodyFollowsDoor: boolean; bodyColor: string;
    countertop: CountertopType; handleType: HandleType; handleColor: string; led: boolean;
  };
  /** ID preset katalog ACP Doff terpilih (lihat acpCatalogPresets.ts), bila wizard dimulai dari katalog. */
  catalogPresetId?: string;
  /** Preset warna ACP Doff untuk kabinet atas (two-tone). */
  upperColorId?: string;
  /** Preset warna ACP Doff untuk kabinet bawah (two-tone). */
  lowerColorId?: string;
  /** Kabinet tall mengikuti palet zona 'lower' atau 'upper'. Default 'lower'. */
  tallFollowsZone?: 'lower' | 'upper';
  /** Konfigurasi vertikal meja bawah/atas/plafon untuk preset katalog ACP Doff. */
  verticalConfig?: {
    baseTopMm: number;
    backsplashMm: number;
    upperMode: 600 | 700 | 800 | 1000 | 'full';
    doubleStack: boolean;
    tier2HeightMode: 400 | 500 | 600 | 'full';
    tier2DepthMm: number;
    ceilingHeightMm: number;
    ceilingFiller: boolean;
  };
}

// ─── Mode Produksi / HPP / Dimensi / AR ───
export type ProdMethod = 'papan_hpl' | 'rangka_acp';
export type ProdStatus = 'belum' | 'potong' | 'rakit' | 'finishing' | 'siap' | 'terpasang';
export type ProdView = '3d' | 'flat' | 'cut';
export type AppMode = 'design' | 'production';
export type DimUnit = 'mm' | 'cm' | 'm' | 'in';
export interface DimLayers { overall: boolean; wall: boolean; cabinet: boolean; internal: boolean; vertical: boolean; doors: boolean }

export type PriceGroup = 'material' | 'acp' | 'hardware' | 'appliance' | 'led' | 'jasa' | 'overhead' | 'countertop';
export interface PriceItem { id: string; group: PriceGroup; name: string; unit: string; price: number; slot?: string }
export type CostCategory = 'material' | 'hardware' | 'appliance' | 'led' | 'jasa' | 'overhead' | 'lainnya';
export interface CustomCostItem { id: string; name: string; qty: number; unit: string; price: number; category: CostCategory }
export interface Scenario { id: string; name: string; method: ProdMethod; margin: number; ppnOn: boolean; slots: Record<string, string> }
export type FrameMaterialId = 'galvanis_08' | 'galvanis_07' | 'aluminium';
export type FrameViewMode = 'frame' | 'frame_acp' | 'solid' | 'exploded';
export type ProdTab = 'rangka' | 'cutting' | 'hpp';
/** Baris HPP: estimasi vs realisasi. Realisasi diisi user saat produksi berjalan. */
export interface HppRow {
  id: string; name: string; cat: string; spec: string; unit: string;
  estVol: number; estPrice: number; realVol: number | null; realPrice: number | null;
  progress: number; supplier: string; note: string; auto?: boolean;
}
export interface CatalogItem { id: string; cat: string; name: string; unit: string; price: number; supplier: string; spec?: string }
export interface ProductionSettings {
  sheet: '1220x2440' | '1830x2440';
  clientName: string; notes: string; terms: string; timeline: string; logo: string | null;
  customItems: CustomCostItem[];
  activeScenario: string;
  scenarios: Scenario[];
  frameMaterial: FrameMaterialId;
  frameView: FrameViewMode;
  frameLabels: boolean; frameWelds: boolean; frameExplode: number;
  frameColorBy?: 'material' | 'profile';
  /** Konstruksi rangka produksi. Kosong mempertahankan pemilihan otomatis dari material pintu. */
  frameConstruction?: 'auto' | 'hollow_acp' | 'multiplek18';
  /** Ukuran profil hollow ACP dalam mm. Default 20 mm. */
  hollowProfileMm?: 20 | 25;
  hppRows: Record<string, HppRow[]>;
}
