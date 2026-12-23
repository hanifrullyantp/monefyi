import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CONFIG, DEFAULT_SETTINGS, createBuildingModel, footprintFor, footprintFromPoints, rectFootprint, regionIndexFor } from "../data/config";
import { polygonArea, round2 } from "../geometry/polygon";
import { defaultFacade, defaultSpec } from "../data/spec";
import { SEED_CORRECTIONS, SEED_PROJECTS } from "../data/seed";
import { cloneCatalog } from "../data/catalog";
import { isSourcedJenis, normalizeKomponen } from "../data/komponenSource";
import { SCHEMA_VERSION } from "../data/schema";
import { DEFAULT_MATERIAL_INDICES, DEFAULT_PUBLISHED_REFERENCES, DEFAULT_REGION_IKK } from "../data/priceDefaults";
import type {
  ActualRecord, AhspDataset, Analisis, AppSettings, BoqItem, BuildingModel, CalibrationFactors, CalibrationVersion, Correction,
  EstimatorModuleProps, FacadeSpec, Finishing, FurnitureItem, Komponen, LayoutTypology, LearnedPattern, Level,
  MaterialPriceIndexPoint, Opening, PriceBookEntry, PriceReference, PricingScenario, PricingTargets, Project,
  QuotationRequest, RabResult, RegionIndexEntry, RoofType, Room, ScenarioVersion, SpecGroupKey, SpecLevel, SpecState,
  ToastMessage, WorkItem,
} from "../data/types";
import { unitsMatch } from "../engine/priceResolver";
import { resolveSpec, specOptionBlocked } from "../data/spec";
import { buildAutoRooms, repairLegacyRoomCopies, swapRooms } from "../geometry/layout";
import type { IntentResult } from "../ai/router";
import { interpretAnswer, type InterviewQuestion } from "../ai/interviewer";
import { applyApprovedDefaults, correctionFromEdit, derivePatterns, matchingPatterns } from "../ai/learner";
import { projectRepository, type PersistedState } from "../integration/repository";
import { createEngineClient, type EngineClient } from "../integration/engineClient";
import { applyHouseSceneToProject, exportHouseScene, houseSceneV1Schema, type HouseSceneV1 } from "../integration/houseScene";
import { buildComparisonProject } from "../upload/analyzer";
import { revokeConsent } from "../upload/consent";
import { parseCsvGrid } from "../upload/csvParser";
import { sha256BytesHex } from "../upload/sha256";
import { extractRabFromGrid } from "../upload/tableExtractor";
import type {
  CorpusAuditLogEntry,
  CorpusCandidateRecord,
  ParsedRabDocument,
  UploadedRabSession,
} from "../upload/types";
import { moderateCorpusCandidate, revokeCorpusCandidate } from "../upload/validator";

export type ScreenName = "home" | "project" | "rab" | "upload" | "moderation" | "prices" | "pricebook" | "transfer" | "settings" | "lessons" | "backtest" | "archive" | "actuals" | "layout" | "planner";
export interface Route { name: ScreenName; projectId?: string; uploadId?: string }
type Source = "pengguna" | "usulan_ai" | "aturan_parametrik" | "default_config";

interface Store {
  state: PersistedState;
  route: Route;
  hydrated: boolean;
  error: string | null;
  toasts: ToastMessage[];
  projects: Project[];
  activeProject: Project | null;
  patterns: LearnedPattern[];
  engine: EngineClient;
  activeCalibration: CalibrationVersion | null;
  navigate: (route: Route) => void;
  goHome: () => void;
  toast: (title: string, detail?: string, tone?: ToastMessage["tone"]) => void;
  dismissToast: (id: string) => void;
  createProject: (intent: IntentResult) => Project | null;
  createBlankProject: () => void;
  duplicateProject: (id: string) => void;
  archiveProject: (id: string, archive?: boolean) => void;
  updateModel: (projectId: string, patch: Partial<BuildingModel>) => void;
  editAssumption: (projectId: string, key: string, value: string | number) => void;
  answerQuestion: (projectId: string, question: InterviewQuestion, raw: string, useDefault?: boolean) => { ok: boolean; summary: string[] };
  startAccuracyPhase: (projectId: string) => void;
  saveProject: (id: string) => void;
  swapProjectRooms: (projectId: string, a: string, b: string) => void;
  setThumbnail: (projectId: string, key: string, dataUrl: string) => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
  addCorrection: (correction: Correction) => void;
  setPatternStatus: (patternId: string, status: "approved" | "pending" | "rejected") => void;
  deletePatternCorrections: (patternId: string) => void;
  saveVersion: (project: Project, rab: RabResult, label: string) => void;
  toggleLockRates: (projectId: string) => void;
  setBoqOverride: (projectId: string, itemId: string, patch: { volume?: number; unitPrice?: number; removed?: boolean; formula?: string }) => void;
  addExtraItem: (projectId: string, item: BoqItem) => void;
  removeExtraItem: (projectId: string, itemId: string) => void;
  resetBoq: (projectId: string) => void;
  upsertKomponen: (k: Komponen, originalKode?: string) => void;
  deleteKomponen: (kode: string) => void;
  bulkUpdateKomponen: (percent: number) => void;
  upsertAnalisis: (a: Analisis) => void;
  applyImport: (payload: { projects?: Project[]; komponen?: Komponen[] }, mode: "gabung" | "ganti") => void;
  rollbackImport: (id: string) => void;
  resetSamples: () => void;
  recordActuals: (record: ActualRecord) => void;
  importActuals: (records: ActualRecord[]) => void;
  deleteActual: (id: string) => void;
  applyCalibration: (factors: CalibrationFactors, basis: string) => void;
  revertCalibration: (id: string) => void;
  /** Terapkan denah hasil editor/generator (draf -> proyek). */
  applyLayout: (projectId: string, rooms: Room[], levels: Level[], meta?: { seed?: number; typology?: LayoutTypology; openings?: Opening[]; furniture?: FurnitureItem[]; outdoorFeatures?: BuildingModel["outdoorFeatures"]; gardens?: BuildingModel["gardens"]; bioclimatic?: BuildingModel["bioclimatic"]; mep?: BuildingModel["mep"]; mepTakeoff?: BuildingModel["mepTakeoff"] }) => void;
  /** Ubah tingkat spesifikasi satu kelompok (realtime). */
  setSpecLevel: (projectId: string, group: SpecGroupKey, level: SpecLevel) => { ok: boolean; reason?: string };
  setSpec: (projectId: string, spec: SpecState) => void;
  setFacade: (projectId: string, facade: FacadeSpec) => void;
  setScope: (projectId: string, scope: NonNullable<Project["scope"]>) => void;
  setPpnEnabled: (projectId: string, enabled: boolean) => void;
  setTargets: (projectId: string, targets: PricingTargets | undefined) => void;
  /** Bridge host "Buat Penawaran" (host.onCreateQuotation); dipakai layar RAB detail. */
  createQuotation: (payload: QuotationRequest) => Promise<boolean>;
  /** Apakah host menyediakan hook onOpen3dStudio. */
  has3dStudio: boolean;
  /** Terapkan HouseSceneV1 hasil edit 3D kembali ke proyek RAB. */
  applyHouseScene: (projectId: string, rawScene: unknown) => boolean;
  /** Luncurkan Froyek 3D Studio milik host dengan callback applyBack 2 arah. */
  open3dStudio: (project: Project, rab?: RabResult | null) => void;
  /** Planner harga: skenario tersimpan. */
  scenarios: PricingScenario[];
  saveScenario: (scenario: PricingScenario) => void;
  deleteScenario: (id: string) => void;
  /** Terapkan skenario ke proyek + versi (bisa dibatalkan). */
  applyScenario: (projectId: string, scenario: PricingScenario) => void;
  undoLastVersion: (projectId: string) => void;
  /** Dataset AHSP aktif. */
  dataset: AhspDataset | null;
  setDataset: (d: AhspDataset | null) => void;
  importAhsp: (payload: { komponen?: Komponen[]; analisis?: Analisis[]; workItems?: WorkItem[]; minRoom?: Record<string, { area: number; side: number }> }, mode: "gabung" | "ganti", dataset: AhspDataset) => void;
  /** Buku harga pengguna ("Harga Saya") & referensi harga resmi (Fase B). */
  priceBook: PriceBookEntry[];
  priceReferences: PriceReference[];
  regionIkk: RegionIndexEntry[];
  materialIndices: MaterialPriceIndexPoint[];
  upsertPriceBook: (input: { kode: string; lokasi: string; harga: number; satuan: string; catatan?: string; alasan?: string }) => { ok: boolean; error?: string };
  importPriceBookCsv: (csvText: string) => { imported: number; errors: string[] };
  resetPriceBookEntry: (kode: string, lokasi: string) => void;
  setProjectPriceOverride: (projectId: string, kode: string, override: { harga: number; satuan: string; alasan?: string } | null) => { ok: boolean; error?: string };
  publishPriceReferences: (periode: string, refs: PriceReference[]) => number;
  hasRemotePublish: boolean;
  publishReferencesToRemote: (periode: string, refs: PriceReference[]) => Promise<{ count: number; error?: string }>;
  /** F-U1: Sesi unggahan RAB & pembandingan benchmark (bekerja penuh tanpa opt-in korpus). */
  uploadSessions: UploadedRabSession[];
  parseUploadedFile: (file: File) => Promise<ParsedRabDocument>;
  saveUploadSession: (session: UploadedRabSession) => Promise<void>;
  linkUploadToProject: (uploadId: string, projectId: string) => void;
  createProjectFromUpload: (session: UploadedRabSession) => Project;
  deleteUploadRawFile: (uploadId: string) => Promise<string | null>;
  currentUserId: string;
  /** F-U2 Fase U5: Moderasi korpus & audit log (Admin-only fail-closed). */
  isSuperAdmin: boolean;
  corpusCandidates: CorpusCandidateRecord[];
  corpusAuditLog: CorpusAuditLogEntry[];
  submitCandidateFromSession: (
    session: UploadedRabSession,
    candidateRecord: CorpusCandidateRecord,
    auditEntries: CorpusAuditLogEntry[],
  ) => Promise<void>;
  moderateCandidateAction: (
    candidateId: string,
    decision: { approve: boolean; note: string },
  ) => CorpusCandidateRecord | null;
  revokeCandidateAction: (sessionId: string, reason?: string) => Promise<UploadedRabSession | null>;
}

const StoreContext = createContext<Store | null>(null);

const freshState = (): PersistedState => ({
  schemaVersion: SCHEMA_VERSION,
  projects: JSON.parse(JSON.stringify(SEED_PROJECTS)) as Project[],
  catalog: cloneCatalog(),
  corrections: SEED_CORRECTIONS.map((c) => ({ ...c })),
  lessonStatuses: {},
  versions: [],
  settings: { ...DEFAULT_SETTINGS },
  importHistory: [],
  actuals: [],
  calibrations: [],
  scenarios: [],
  dataset: null,
  priceBook: [],
  priceReferences: DEFAULT_PUBLISHED_REFERENCES,
  uploadSessions: [],
  corpusCandidates: [],
  corpusAuditLog: [],
});

const assumption = (source: Source, confirmed: boolean, note?: string, answered?: boolean) => ({ source, confirmed, confidence: confirmed ? 0.92 : 0.4, note, answered });

/* ---------- Kontrak AHSP host <-> modul via localStorage (BLK-01) ----------
 * Kunci & bentuk JSON yang ditulis apps/web/src/pages/rab/AhspImport.tsx dan
 * wizard impor modul ini; dibaca kembali saat mount agar dataset SE 47/2026
 * yang sudah diverifikasi benar-benar masuk ke katalog engine.
 * rab_ahsp_catalog_v1:
 *   { schema: "rab_ahsp_catalog_v1", savedAt, dataset: AhspDataset,
 *     payload: { komponen?: Komponen[]; analisis?: Analisis[]; workItems?: WorkItem[];
 *                minRoom?: Record<string, { area: number; side: number }> } }
 * rab_ahsp_verified_v1: Record<analisisId, "draft" | "terverifikasi">
 */
export const AHSP_CATALOG_KEY = "rab_ahsp_catalog_v1";
export const AHSP_VERIFIED_KEY = "rab_ahsp_verified_v1";
export const AHSP_CATALOG_SCHEMA = "rab_ahsp_catalog_v1";

export interface AhspCatalogContract {
  schema: string;
  savedAt: string;
  dataset: AhspDataset;
  payload: {
    komponen?: Komponen[];
    analisis?: Analisis[];
    workItems?: WorkItem[];
    minRoom?: Record<string, { area: number; side: number }>;
  };
}

/** Baca kontrak katalog AHSP dari host; null bila tidak ada / rusak / bukan milik kontrak ini. */
export function readAhspCatalogContract(): AhspCatalogContract | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(AHSP_CATALOG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    const contract = parsed as AhspCatalogContract;
    if (contract.schema !== AHSP_CATALOG_SCHEMA || !contract.dataset || !Array.isArray(contract.payload?.analisis)) return null;
    return contract;
  } catch {
    return null;
  }
}

/** Peta verifikasi host (rab_ahsp_verified_v1). Membuang __v & non-string; status lama tanpa __v dipetakan ke massal. */
export function readAhspVerifiedMap(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(AHSP_VERIFIED_KEY);
    const parsed = raw ? JSON.parse(raw) as unknown : {};
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const rec = parsed as Record<string, unknown>;
    const isV2 = rec.__v === 2;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(rec)) {
      if (k === "__v" || typeof v !== "string") continue;
      if (!isV2 && v === "terverifikasi") {
        out[k] = "terverifikasi_massal";
      } else {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function reshape(model: BuildingModel, area: number, floors: number): BuildingModel {
  const safeFloors = Math.max(1, Math.min(CONFIG.reviewFloors, Math.round(floors)));
  const fp = footprintFor(Math.max(18, Math.min(CONFIG.maxArea, area)), safeFloors);
  // Pertahankan bentuk footprint (L/U/split) bila ada; skalakan ke luas baru
  const shape = model.levels[0]?.footprint;
  const scale = shape?.points?.length ? Math.sqrt(fp.total / Math.max(1, safeFloors) / Math.max(1, polygonArea(shape.points))) : 1;
  return {
    ...model,
    area: fp.total,
    type: String(Math.round(fp.total)),
    floors: safeFloors,
    levels: Array.from({ length: safeFloors }, (_, index) => {
      if (shape?.points?.length) {
        const pts = shape.points.map((pt) => ({ x: round2(pt.x * scale), y: round2(pt.y * scale) }));
        return { index, height: 3.2, footprint: footprintFromPoints(pts, shape.shape) };
      }
      return { index, height: 3.2, footprint: rectFootprint(fp.width, fp.depth) };
    }),
  };
}

/** Terapkan patch ke model; susun ulang denah bila dimensi/ruangan berubah. */
function applyPatch(model: BuildingModel, patch: Partial<BuildingModel>): BuildingModel {
  let next: BuildingModel = { ...model, ...patch, roof: patch.roof ?? model.roof, assumptions: { ...model.assumptions, ...(patch.assumptions ?? {}) }, updated: new Date().toISOString() };
  if (patch.location) next.regionIndex = regionIndexFor(patch.location).bahan;
  if (patch.area !== undefined || patch.floors !== undefined) next = reshape(next, patch.area ?? next.area, patch.floors ?? next.floors);
  const relayout = ["area", "floors", "bedrooms", "bathrooms", "carport"].some((k) => k in patch);
  if (relayout) next.rooms = buildAutoRooms({ ...next, rooms: [] });
  return next;
}

function sanitize(saved: PersistedState): PersistedState {
  const base = freshState();
  const catalogOk = saved.catalog && Array.isArray(saved.catalog.komponen) && Array.isArray(saved.catalog.analisis);
  return {
    ...base,
    ...saved,
    schemaVersion: SCHEMA_VERSION,
    catalog: catalogOk ? { ...saved.catalog, komponen: saved.catalog.komponen.map(normalizeKomponen), workItems: saved.catalog.workItems.map(w =>
      w.id === 'struktur.plat' && w.analisisId === 'A.STR.PLAT' && w.rumus === 'luas_dasar * (lantai - 1)'
        ? { ...w, rumus: 'luas_lantai_atas' } : w) } : base.catalog,
    settings: { ...DEFAULT_SETTINGS, ...(saved.settings ?? {}) },
    projects: Array.isArray(saved.projects) ? saved.projects.map((p) => { const { rates: _r, ...rest } = p as Project & { rates?: unknown }; void _r; return { ...rest, model: repairLegacyRoomCopies(rest.model) }; }) : base.projects,
    actuals: Array.isArray(saved.actuals) ? saved.actuals : [],
    calibrations: Array.isArray(saved.calibrations) ? saved.calibrations : [],
    importHistory: Array.isArray(saved.importHistory) ? saved.importHistory : [],
    priceBook: Array.isArray(saved.priceBook) ? saved.priceBook : [],
    priceReferences:
      Array.isArray(saved.priceReferences) && saved.priceReferences.length > 0
        ? saved.priceReferences
        : DEFAULT_PUBLISHED_REFERENCES,
    uploadSessions: Array.isArray(saved.uploadSessions) ? saved.uploadSessions : [],
    corpusCandidates: Array.isArray(saved.corpusCandidates) ? saved.corpusCandidates : [],
    corpusAuditLog: Array.isArray(saved.corpusAuditLog) ? saved.corpusAuditLog : [],
  };
}

export function EstimatorProvider({ children, host }: { children: ReactNode; host: EstimatorModuleProps }) {
  const [state, setState] = useState<PersistedState>(() => {
    const s = freshState();
    if (host.engineMode) s.settings.engineMode = host.engineMode;
    if (host.remoteUrl) s.settings.remoteUrl = host.remoteUrl;
    return s;
  });
  const [route, setRoute] = useState<Route>({ name: host.initialProjectId ? "project" : "home", projectId: host.initialProjectId });
  const [hydrated, setHydrated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [regionIkk, setRegionIkk] = useState<RegionIndexEntry[]>(DEFAULT_REGION_IKK);
  const [materialIndices, setMaterialIndices] = useState<MaterialPriceIndexPoint[]>(DEFAULT_MATERIAL_INDICES);
  const regionIkkRef = useRef(regionIkk);
  regionIkkRef.current = regionIkk;
  const materialIndicesRef = useRef(materialIndices);
  materialIndicesRef.current = materialIndices;
  const stateRef = useRef(state);
  stateRef.current = state;
  /** Host props bisa berganti identitas tiap render (objek inline di host); simpan via ref agar efek mount/debounce stabil. */
  const hostRef = useRef(host);
  hostRef.current = host;
  const emit = useCallback((type: string, payload?: unknown) => host.onEvent?.({ type, payload }), [host]);

  useEffect(() => {
    let alive = true;
    // Preferensi: penyimpanan host (Supabase) bila tersedia; jika null/gagal, jatuh ke IndexedDB lokal.
    const hostLoad = hostRef.current.loadPersistedState;
    const load = hostLoad
      ? hostLoad()
          .catch(() => null)
          .then((saved) =>
            saved
              ? sanitize(saved as PersistedState)
              : projectRepository.load().then((local) => (local ? sanitize(local) : null))
          )
      : projectRepository.load().then((saved) => (saved ? sanitize(saved) : null));
    load
      .then((saved) => { if (alive && saved) setState(saved); })
      .catch(() => alive && setError("Penyimpanan lokal tidak tersedia. Perubahan hanya bertahan selama sesi ini."))
      .finally(() => alive && setHydrated(true));
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const loader = hostRef.current.loadPublishedPrices;
    if (!loader) return;
    let alive = true;
    loader()
      .then((res) => {
        if (!alive || !res) return;
        if (Array.isArray(res.regionIkk) && res.regionIkk.length > 0) {
          setRegionIkk(res.regionIkk);
        }
        if (Array.isArray(res.materialIndices) && res.materialIndices.length > 0) {
          setMaterialIndices(res.materialIndices);
        }
        if (Array.isArray(res.references) && res.references.length > 0) {
          setState((prev) => {
            const draftAndCustom = (prev.priceReferences ?? []).filter((r) => r.status !== "terbit");
            const map = new Map<string, PriceReference>();
            for (const r of res.references!) map.set(`${r.komponenKode}::${r.lokasi}::${r.periode}`, r);
            for (const r of draftAndCustom) {
              const k = `${r.komponenKode}::${r.lokasi}::${r.periode}`;
              if (!map.has(k)) map.set(k, r);
            }
            return { ...prev, priceReferences: [...map.values()] };
          });
        }
      })
      .catch(() => {
        // Fallback aman ke DEFAULT_*
      });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const t = setTimeout(() => {
      projectRepository.save(state).catch(() => setError("Gagal menyimpan ke IndexedDB. Ekspor cadangan JSON."));
      const persist = hostRef.current.persistState;
      if (persist) {
        Promise.resolve(persist(state)).catch((err) => {
          console.warn("[RAB] gagal menyimpan ke penyimpanan host, data tetap aman di IndexedDB:", err);
        });
      }
    }, 400);
    return () => clearTimeout(t);
  }, [state, hydrated]);

  const activeCalibration = useMemo(() => state.calibrations.find((c) => c.status === "aktif") ?? null, [state.calibrations]);

  const engine = useMemo(() => createEngineClient(state.settings, {
    getCatalog: () => stateRef.current.catalog,
    getSettings: () => stateRef.current.settings,
    getActiveCalibration: () => stateRef.current.calibrations.find((c) => c.status === "aktif") ?? null,
    getActuals: () => stateRef.current.actuals,
    getPriceBook: () => stateRef.current.priceBook ?? [],
    getPriceReferences: () => stateRef.current.priceReferences ?? [],
    getRegionIkk: () => regionIkkRef.current,
    getMaterialIndices: () => materialIndicesRef.current,
    onCorrection: (c) => setState((prev) => ({ ...prev, corrections: [c, ...prev.corrections] })),
    onActuals: (a) => setState((prev) => ({ ...prev, actuals: [...prev.actuals.filter((x) => x.id !== a.id), a] })),
    onUpsertPrice: (k) => setState((prev) => ({ ...prev, catalog: { ...prev.catalog, komponen: prev.catalog.komponen.some((x) => x.kode === k.kode) ? prev.catalog.komponen.map((x) => (x.kode === k.kode ? k : x)) : [k, ...prev.catalog.komponen] } })),
    onUpsertAnalysis: (a) => setState((prev) => ({ ...prev, catalog: { ...prev.catalog, analisis: prev.catalog.analisis.map((x) => (x.id === a.id ? a : x)) } })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [state.settings.engineMode, state.settings.remoteUrl]);

  const toast = useCallback((title: string, detail?: string, tone: ToastMessage["tone"] = "success") => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    setToasts((prev) => [...prev.slice(-2), { id, title, detail, tone }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4200);
  }, []);
  const dismissToast = useCallback((id: string) => setToasts((prev) => prev.filter((t) => t.id !== id)), []);
  const navigate = useCallback((next: Route) => {
    setRoute(next);
    window.scrollTo({ top: 0, behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, []);
  const goHome = useCallback(() => navigate({ name: "home" }), [navigate]);

  const projects = state.projects;
  const activeProject = route.projectId ? projects.find((p) => p.id === route.projectId) ?? null : null;
  const patterns = useMemo(() => derivePatterns(state.corrections, state.lessonStatuses), [state.corrections, state.lessonStatuses]);

  const updateProject = useCallback((id: string, fn: (p: Project) => Project, touch = true) => {
    setState((prev) => ({ ...prev, projects: prev.projects.map((p) => (p.id === id ? { ...fn(p), ...(touch ? { updatedAt: new Date().toISOString(), lastSavedAt: new Date().toISOString() } : {}) } : p)) }));
  }, []);

  const createProject = useCallback((intent: IntentResult): Project | null => {
    const s = intent.slots;
    if ((s.lantai ?? 1) >= 4 || (s.luas ?? 0) > CONFIG.maxArea) {
      toast("Di luar batas modul", `Modul ini untuk rumah ≤${CONFIG.maxArea} m² dan ≤3 lantai. Sarankan estimator manusia.`, "danger");
      return null;
    }
    const specified = new Set<string>();
    const map: [keyof typeof s, string][] = [["luas", "area"], ["lantai", "floors"], ["kamar_tidur", "bedrooms"], ["kamar_mandi", "bathrooms"], ["atap", "roof"], ["finishing", "finishing"], ["lokasi", "location"], ["luas_tanah", "landArea"]];
    for (const [slot, key] of map) if (s[slot] !== undefined) specified.add(key);
    let model = createBuildingModel({
      area: s.luas ?? 45, floors: s.lantai ?? 1, bedrooms: s.kamar_tidur, bathrooms: s.kamar_mandi,
      finishing: s.finishing ?? "menengah", location: s.lokasi ?? "Yogyakarta", landArea: s.luas_tanah, carport: s.carport,
      roof: { type: (s.atap ?? "pelana") as RoofType, pitch: s.atap === "datar" ? 2 : 30, overhang: 0.6 },
    });
    const learned = applyApprovedDefaults(model, matchingPatterns(model, patterns));
    model = learned.model;
    if (s.atap) model.roof = { ...model.roof, type: s.atap };
    if (s.finishing) model.finishing = s.finishing;
    if (s.kamar_mandi !== undefined) model.bathrooms = s.kamar_mandi;
    const fields = ["area", "floors", "bedrooms", "bathrooms", "roof", "finishing", "location", "landArea", "foundation", "openings", "electrical", "water"];
    const assumptions: BuildingModel["assumptions"] = { ...model.assumptions };
    for (const f of fields) {
      if (specified.has(f)) assumptions[f] = assumption("pengguna", true, "dari kalimat pertama");
      else if (!assumptions[f]) assumptions[f] = assumption(f === "roof" ? "usulan_ai" : f === "foundation" ? "aturan_parametrik" : "default_config", false);
    }
    model.assumptions = assumptions;
    model.rooms = buildAutoRooms(model);
    const now = new Date().toISOString();
    const project: Project = {
      id: `proj-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: s.nama ? `Rumah ${s.nama}` : `Rumah ${model.area} m² · ${model.location}`,
      createdAt: now, updatedAt: now, status: "indikatif", archived: false, location: model.location, model,
      lastSavedAt: now, stage: 1, answers: [],
      spec: defaultSpec({ floors: model.floors, soil: model.soil }),
      facade: defaultFacade("minimalis", model.floors),
      scope: { carport: model.carport, canopy: true, balcony: model.floors > 1, secondarySkin: false },
      ppnEnabled: true,
      qualityFlag: learned.applied.length ? `Default dari pola koreksi yang kamu setujui: ${learned.applied.join(", ")}` : undefined,
    };
    setState((prev) => ({ ...prev, projects: [project, ...prev.projects] }));
    navigate({ name: "project", projectId: project.id });
    host.onProjectCreated?.(project);
    emit("project_created", { id: project.id });
    return project;
  }, [emit, host, navigate, patterns, toast]);

  const createBlankProject = useCallback(() => {
    createProject({ intent: "buat_baru", slots: {}, basis: "aturan_bahasa" });
  }, [createProject]);

  const duplicateProject = useCallback((id: string) => {
    const src = stateRef.current.projects.find((p) => p.id === id);
    if (!src) return;
    const copy: Project = { ...JSON.parse(JSON.stringify(src)), id: `proj-${Date.now()}`, name: `${src.name} (salinan)`, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), thumbnail: undefined, thumbnailKey: undefined };
    setState((prev) => ({ ...prev, projects: [copy, ...prev.projects] }));
    toast("Proyek diduplikasi");
  }, [toast]);

  const archiveProject = useCallback((id: string, archive = true) => {
    updateProject(id, (p) => ({ ...p, archived: archive }));
    toast(archive ? "Proyek diarsipkan" : "Proyek dipulihkan", "Arsip tidak menghapus data.");
    emit(archive ? "project_archived" : "project_restored", { id });
    if (archive) goHome();
  }, [emit, goHome, toast, updateProject]);

  const updateModel = useCallback((projectId: string, patch: Partial<BuildingModel>) => {
    updateProject(projectId, (p) => { const model = applyPatch(p.model, patch); return { ...p, model, location: model.location }; });
  }, [updateProject]);

  const editAssumption = useCallback((projectId: string, key: string, value: string | number) => {
    const project = stateRef.current.projects.find((p) => p.id === projectId);
    if (!project) return;
    const m = project.model;
    const patch: Partial<BuildingModel> = {};
    let facadePatch: Partial<FacadeSpec> | null = null;
    let proposed: string | number = "";
    const num = Number(value);
    switch (key) {
      case "area": if (!(num >= 18 && num <= CONFIG.maxArea)) { toast("Luas tidak valid", `Gunakan 18–${CONFIG.maxArea} m².`, "danger"); return; } proposed = m.area; patch.area = num; break;
      case "floors": proposed = m.floors; patch.floors = Math.max(1, Math.min(CONFIG.reviewFloors, num)); break;
      case "bedrooms": proposed = m.bedrooms; patch.bedrooms = Math.max(1, Math.min(8, num)); break;
      case "bathrooms": proposed = m.bathrooms; patch.bathrooms = Math.max(1, Math.min(6, num)); break;
      case "roof": {
        proposed = m.roof.type;
        patch.roof = { ...m.roof, type: value as RoofType, pitch: value === "datar" ? 2 : 30 };
        // GAP-02: asumsi atap juga menulis facade agar panel tampak-depan tetap sinkron.
        facadePatch = { roofType: patch.roof.type, roofPitch: patch.roof.pitch };
        break;
      }
      case "finishing": proposed = m.finishing; patch.finishing = value as Finishing; break;
      case "foundation": proposed = m.foundation; patch.foundation = value as BuildingModel["foundation"]; patch.soil = value === "cerucuk" ? "buruk" : m.soil; break;
      case "landArea": proposed = m.landArea; patch.landArea = Math.max(18, num); break;
      case "location": proposed = m.location; patch.location = String(value); break;
      case "electrical": proposed = m.electricalPoints; patch.electricalPoints = Math.max(1, num); break;
      case "water": proposed = m.waterPoints; patch.waterPoints = Math.max(1, num); break;
      case "openings": { proposed = `${m.doors}/${m.windows}`; const [d, w] = String(value).split("/").map(Number); if (d > 0) patch.doors = d; if (w > 0) patch.windows = w; break; }
      default: return;
    }
    patch.assumptions = { [key]: assumption("pengguna", true, "diubah dari chip asumsi") };
    const current = m.assumptions[key];
    if (current && current.source !== "pengguna" && String(proposed) !== String(value)) {
      const c = correctionFromEdit({ projectId, context: { type: m.type, area: m.area, floors: m.floors, location: m.location, finishing: m.finishing }, field: key, proposed, corrected: value });
      void engine.recordCorrection(c);
    }
    updateModel(projectId, patch);
    const facadeSync = facadePatch;
    if (facadeSync && project.facade) {
      updateProject(projectId, (p) => (p.facade ? { ...p, facade: { ...p.facade, ...facadeSync } } : p), false);
    }
  }, [engine, toast, updateModel, updateProject]);

  const answerQuestion = useCallback((projectId: string, question: InterviewQuestion, raw: string, useDefault = false) => {
    const project = stateRef.current.projects.find((p) => p.id === projectId);
    if (!project) return { ok: false, summary: [] };
    if (useDefault) {
      const marks = Object.fromEntries(question.slots.map((s) => [s, { ...(project.model.assumptions[s] ?? assumption("default_config", false)), confirmed: false, answered: true, note: "belum tahu — memakai default" }]));
      updateProject(projectId, (p) => ({ ...p, model: { ...p.model, assumptions: { ...p.model.assumptions, ...marks } }, answers: [...p.answers, { question: question.question, answer: "Belum tahu", at: new Date().toISOString(), slot: question.slots.join(",") }] }));
      return { ok: true, summary: ["belum tahu — default dipakai dan ditandai"] };
    }
    const result = interpretAnswer(question, raw);
    if (!result.understood) {
      toast("Jawaban belum terbaca", "Pilih chip atau tulis angka dengan satuan, mis. “3 kamar tidur”.", "warning");
      return { ok: false, summary: result.summary };
    }
    const confirms = Object.fromEntries(result.confirmedSlots.map((s) => [s, assumption("pengguna", true, "dari jawaban percakapan")]));
    updateProject(projectId, (p) => {
      const model = applyPatch(p.model, { ...result.patch, assumptions: confirms });
      return { ...p, model, location: model.location, answers: [...p.answers, { question: question.question, answer: raw, at: new Date().toISOString(), slot: question.slots.join(",") }] };
    });
    return { ok: true, summary: result.summary };
  }, [toast, updateProject]);

  const startAccuracyPhase = useCallback((id: string) => updateProject(id, (p) => ({ ...p, stage: 2 })), [updateProject]);
  const saveProject = useCallback((id: string) => { updateProject(id, (p) => p); toast("Tersimpan", "Draf disimpan otomatis di perangkat ini."); }, [toast, updateProject]);
  const swapProjectRooms = useCallback((projectId: string, a: string, b: string) => {
    updateProject(projectId, (p) => {
      const rooms = p.model.rooms.length ? p.model.rooms : buildAutoRooms(p.model);
      return { ...p, model: { ...p.model, rooms: swapRooms(rooms, a, b) } };
    });
    toast("Posisi ruangan ditukar", "Dinding dalam & area basah dihitung ulang dari denah.");
  }, [toast, updateProject]);
  const setThumbnail = useCallback((projectId: string, key: string, dataUrl: string) => updateProject(projectId, (p) => (p.thumbnailKey === key ? p : { ...p, thumbnail: dataUrl, thumbnailKey: key }), false), [updateProject]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => setState((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } })), []);
  const addCorrection = useCallback((c: Correction) => { void engine.recordCorrection(c); toast("Koreksi tercatat", "Hanya dipakai setelah pola disetujui."); }, [engine, toast]);
  const setPatternStatus = useCallback((id: string, status: "approved" | "pending" | "rejected") => {
    setState((prev) => ({ ...prev, lessonStatuses: { ...prev.lessonStatuses, [id]: status } }));
    toast(status === "approved" ? "Pola disetujui" : status === "rejected" ? "Pola ditolak" : "Pola dikembalikan");
  }, [toast]);
  const deletePatternCorrections = useCallback((id: string) => {
    setState((prev) => ({ ...prev, corrections: prev.corrections.filter((c) => `${c.field}-${String(c.corrected)}` !== id), lessonStatuses: Object.fromEntries(Object.entries(prev.lessonStatuses).filter(([k]) => k !== id)) }));
    toast("Pola dihapus");
  }, [toast]);

  const saveVersion = useCallback((project: Project, rab: RabResult, label: string) => {
    const v: ScenarioVersion = { id: `ver-${Date.now()}`, projectId: project.id, label: label || "Versi", createdAt: new Date().toISOString(), total: rab.total, p10: rab.p10, p90: rab.p90, completeness: rab.completeness, pricesLocked: Boolean(project.ratesLocked), pricingSnapshot: { ...rab.rap }, modelSnapshot: JSON.parse(JSON.stringify(project.model)) as BuildingModel };
    setState((prev) => ({ ...prev, versions: [v, ...prev.versions] }));
    toast("Versi tersimpan", v.label);
  }, [toast]);
  const toggleLockRates = useCallback((id: string) => {
    updateProject(id, (p) => (p.ratesLocked ? { ...p, ratesLocked: false, priceSnapshot: undefined } : { ...p, ratesLocked: true, priceSnapshot: JSON.parse(JSON.stringify(stateRef.current.catalog.komponen)) as Komponen[] }));
    toast("Kunci harga diperbarui", "Saat terkunci, proyek memakai snapshot harga komponen.");
  }, [toast, updateProject]);
  const setBoqOverride = useCallback((projectId: string, itemId: string, patch: { volume?: number; unitPrice?: number; removed?: boolean; formula?: string }) => {
    updateProject(projectId, (p) => ({ ...p, boqOverrides: { ...(p.boqOverrides ?? {}), [itemId]: { ...(p.boqOverrides?.[itemId] ?? {}), ...patch } } }));
    toast("Override disimpan", "Ditandai di jejak audit.");
  }, [toast, updateProject]);
  const addExtraItem = useCallback((projectId: string, item: BoqItem) => updateProject(projectId, (p) => ({ ...p, extraItems: [...(p.extraItems ?? []), item] })), [updateProject]);
  const removeExtraItem = useCallback((projectId: string, itemId: string) => updateProject(projectId, (p) => ({ ...p, extraItems: (p.extraItems ?? []).filter((i) => i.id !== itemId) })), [updateProject]);
  const resetBoq = useCallback((projectId: string) => updateProject(projectId, (p) => ({ ...p, boqOverrides: {}, extraItems: [] })), [updateProject]);

  const upsertKomponen = useCallback((k: Komponen, originalKode?: string) => {
    const normalized = normalizeKomponen(k);
    if (originalKode && originalKode !== normalized.kode) setState((prev) => ({ ...prev, catalog: { ...prev.catalog, komponen: prev.catalog.komponen.filter((x) => x.kode !== originalKode) } }));
    void engine.catalog.upsertPrice(normalized);
    toast("Harga komponen disimpan", "RAB semua proyek yang tidak terkunci dihitung ulang.");
  }, [engine, toast]);
  const deleteKomponen = useCallback((kode: string) => {
    setState((prev) => ({ ...prev, catalog: { ...prev.catalog, komponen: prev.catalog.komponen.filter((k) => k.kode !== kode) } }));
    toast("Komponen dihapus", "Analisis yang memakainya akan menampilkan peringatan komponen hilang.", "warning");
  }, [toast]);
  const bulkUpdateKomponen = useCallback((percent: number) => {
    const today = new Date().toISOString().slice(0, 10);
    setState((prev) => ({ ...prev, catalog: { ...prev.catalog, komponen: prev.catalog.komponen.map((k) => ({ ...k, harga: Math.round(k.harga * (1 + percent / 100)), tanggalBerlaku: today })) } }));
    toast("Perubahan massal diterapkan", `${percent > 0 ? "+" : ""}${percent}%`);
  }, [toast]);
  const upsertAnalisis = useCallback((a: Analisis) => { void engine.catalog.upsertAnalysis(a); toast("Analisis disimpan", "Koefisien baru langsung dipakai engine."); }, [engine, toast]);

  const applyImport = useCallback((payload: { projects?: Project[]; komponen?: Komponen[] }, mode: "gabung" | "ganti") => {
    setState((prev) => {
      const { importHistory: _h, ...previous } = prev; void _h;
      const ip = payload.projects ?? []; const ik = (payload.komponen ?? []).map(normalizeKomponen);
      const projects = mode === "gabung" ? [...ip, ...prev.projects.filter((p) => !ip.some((x) => x.id === p.id))] : ip.length ? ip : prev.projects;
      const komponen = mode === "gabung" ? [...ik, ...prev.catalog.komponen.filter((k) => !ik.some((x) => x.kode === k.kode))] : ik.length ? ik : prev.catalog.komponen;
      return { ...prev, projects, catalog: { ...prev.catalog, komponen }, importHistory: [{ id: `imp-${Date.now()}`, at: new Date().toISOString(), mode, projects: ip.length, prices: ik.length, previous: JSON.parse(JSON.stringify(previous)) }, ...prev.importHistory].slice(0, 10) };
    });
    toast("Impor selesai", "Riwayat tersimpan untuk rollback.");
  }, [toast]);
  const rollbackImport = useCallback((id: string) => {
    setState((prev) => { const item = prev.importHistory.find((h) => h.id === id); return item ? { ...prev, ...item.previous, importHistory: prev.importHistory.filter((h) => h.id !== id) } : prev; });
    toast("Impor di-rollback");
  }, [toast]);
  const resetSamples = useCallback(() => { setState(freshState()); goHome(); toast("Data contoh diatur ulang"); }, [goHome, toast]);

  const recordActuals = useCallback((record: ActualRecord) => { void engine.recordActuals(record); toast("Realisasi tersimpan", "Dipakai untuk usulan kalibrasi setelah sampel cukup."); emit("actuals_recorded", { projectId: record.projectId }); }, [emit, engine, toast]);
  const importActuals = useCallback((records: ActualRecord[]) => {
    const valid = records.filter((r) => r.synthetic !== true);
    if (!valid.length) return;
    setState((prev) => {
      const byId = new Map(prev.actuals.map((x) => [x.id, x]));
      for (const r of valid) byId.set(r.id, r);
      return { ...prev, actuals: [...byId.values()] };
    });
    toast("Impor realisasi selesai", `${valid.length} proyek realisasi ditambahkan untuk kalibrasi.`);
    emit("actuals_imported", { count: valid.length });
  }, [emit, toast]);
  const deleteActual = useCallback((id: string) => setState((prev) => ({ ...prev, actuals: prev.actuals.filter((a) => a.id !== id) })), []);
  const applyCalibration = useCallback((factors: CalibrationFactors, basis: string) => {
    const v: CalibrationVersion = { id: `kal-${Date.now()}`, createdAt: new Date().toISOString(), label: `Kalibrasi ${new Date().toLocaleDateString("id-ID")}`, factors, status: "aktif", basis };
    setState((prev) => ({ ...prev, calibrations: [v, ...prev.calibrations.map((c) => ({ ...c, status: "dibatalkan" as const }))] }));
    toast("Kalibrasi diterapkan", "Tersimpan sebagai versi dan bisa dibatalkan.");
    emit("calibration_applied", { id: v.id });
  }, [emit, toast]);
  const revertCalibration = useCallback((id: string) => {
    setState((prev) => ({ ...prev, calibrations: prev.calibrations.map((c) => (c.id === id ? { ...c, status: "dibatalkan" as const } : c)) }));
    toast("Kalibrasi dibatalkan", "Engine kembali memakai faktor 1.", "info");
  }, [toast]);


  const applyLayout = useCallback((projectId: string, rooms: Room[], levels: Level[], meta?: { seed?: number; typology?: LayoutTypology; openings?: Opening[]; furniture?: FurnitureItem[]; outdoorFeatures?: BuildingModel["outdoorFeatures"]; gardens?: BuildingModel["gardens"]; bioclimatic?: BuildingModel["bioclimatic"]; mep?: BuildingModel["mep"]; mepTakeoff?: BuildingModel["mepTakeoff"] }) => {
    updateProject(projectId, (p) => {
      const nextLevels = levels.length ? levels : p.model.levels;
      // BLK-04: luas bangunan diturunkan dari footprint level, bukan angka lama.
      const footprintArea = nextLevels.reduce((sum, lv) => sum + polygonArea(lv.footprint.points), 0);
      const newArea = nextLevels.length && footprintArea > 0 ? round2(footprintArea) : p.model.area;
      const nextOpenings = meta?.openings !== undefined ? meta.openings : p.model.openings;
      const nextFurniture = meta?.furniture !== undefined ? meta.furniture : p.model.furniture;
      let nextDoors = p.model.doors;
      let nextWindows = p.model.windows;
      if (Array.isArray(nextOpenings) && nextOpenings.length > 0) {
        nextDoors = Math.max(1, nextOpenings.filter((o) => {
          const t = o.type ?? (o.kind === "jendela" || o.kind === "window" || o.kind === "kaca_mati" ? "jendela" : "pintu");
          return t === "pintu" || t === "pintu_geser";
        }).length);
        nextWindows = Math.max(1, nextOpenings.filter((o) => {
          const t = o.type ?? (o.kind === "jendela" || o.kind === "window" || o.kind === "kaca_mati" ? "jendela" : "pintu");
          return t === "jendela" || t === "bouvenlight";
        }).length);
      }
      return {
        ...p,
        model: {
          ...p.model,
          rooms,
          levels: nextLevels,
          floors: nextLevels.length ? nextLevels.length : p.model.floors,
          area: newArea,
          type: String(Math.round(newArea)),
          doors: nextDoors,
          windows: nextWindows,
          openings: nextOpenings,
           furniture: nextFurniture,
           outdoorFeatures: meta?.outdoorFeatures ?? p.model.outdoorFeatures,
           gardens: meta?.gardens ?? p.model.gardens,
           bioclimatic: meta?.bioclimatic ?? p.model.bioclimatic,
           mep: meta?.mep ?? p.model.mep,
           mepTakeoff: meta?.mepTakeoff ?? p.model.mepTakeoff,
          layoutSeed: meta?.seed ?? p.model.layoutSeed,
          layoutTypology: meta?.typology ?? p.model.layoutTypology,
          updated: new Date().toISOString(),
        },
      };
    });
    emit("layout_applied", { projectId, rooms: rooms.length });
  }, [emit, updateProject]);

  const setSpecLevel = useCallback((projectId: string, group: SpecGroupKey, level: SpecLevel) => {
    const project = stateRef.current.projects.find((p) => p.id === projectId);
    if (!project) return { ok: false, reason: "Proyek tidak ditemukan." };
    const current = project.spec ?? defaultSpec({ floors: project.model.floors, soil: project.model.soil });
    const blocked = specOptionBlocked({ floors: project.model.floors, soil: project.model.soil }, current, group, level);
    if (blocked) return { ok: false, reason: blocked };
    const resolved = resolveSpec({ floors: project.model.floors, soil: project.model.soil }, { ...current, [group]: level });
    updateProject(projectId, (p) => ({ ...p, spec: resolved.spec }));
    if (resolved.adjustments.length) {
      return { ok: true, reason: `Ikut menyesuaikan: ${resolved.adjustments.map((a) => `${a.group} → ${a.to}`).join(", ")}. ${resolved.adjustments[0].reason}` };
    }
    return { ok: true };
  }, [updateProject]);

  const setSpec = useCallback((projectId: string, spec: SpecState) => {
    updateProject(projectId, (p) => ({ ...p, spec: resolveSpec({ floors: p.model.floors, soil: p.model.soil }, spec).spec }));
  }, [updateProject]);

  /** GAP-02: facade jadi sumber kebenaran tampak-depan — sinkron ke model.roof, scope, dan model.carport. */
  const setFacade = useCallback((projectId: string, facade: FacadeSpec) => {
    updateProject(projectId, (p) => ({
      ...p,
      facade,
      scope: {
        ...(p.scope ?? { carport: p.model.carport, canopy: true, balcony: p.model.floors > 1, secondarySkin: false }),
        carport: facade.carport !== "tidak",
        canopy: facade.canopy,
        balcony: facade.balcony,
        secondarySkin: facade.secondarySkin,
      },
      model: {
        ...p.model,
        carport: facade.carport !== "tidak",
        roof: { type: facade.roofType, pitch: facade.roofPitch, overhang: facade.overhang },
      },
    }));
  }, [updateProject]);

  /** GAP-02: scope menulis balik ke facade agar kedua pandangan tetap sama. */
  const setScope = useCallback((projectId: string, scope: NonNullable<Project["scope"]>) => {
    updateProject(projectId, (p) => ({
      ...p,
      scope,
      facade: p.facade
        ? {
          ...p.facade,
          carport: scope.carport ? (p.facade.carport === "tidak" ? "terbuka" : p.facade.carport) : "tidak",
          canopy: scope.canopy,
          balcony: scope.balcony,
          secondarySkin: scope.secondarySkin,
        }
        : p.facade,
      model: { ...p.model, carport: scope.carport },
    }));
  }, [updateProject]);

  const setPpnEnabled = useCallback((projectId: string, enabled: boolean) => {
    updateProject(projectId, (p) => ({ ...p, ppnEnabled: enabled }));
  }, [updateProject]);

  const setTargets = useCallback((projectId: string, targets: PricingTargets | undefined) => {
    updateProject(projectId, (p) => ({ ...p, targets }));
  }, [updateProject]);

  const saveScenario = useCallback((scenario: PricingScenario) => {
    setState((prev) => ({ ...prev, scenarios: [scenario, ...prev.scenarios.filter((sc) => sc.id !== scenario.id)].slice(0, 24) }));
    toast("Skenario disimpan", scenario.name);
  }, [toast]);

  const deleteScenario = useCallback((id: string) => {
    setState((prev) => ({ ...prev, scenarios: prev.scenarios.filter((sc) => sc.id !== id) }));
  }, []);

  const applyScenario = useCallback((projectId: string, scenario: PricingScenario) => {
    const project = stateRef.current.projects.find((p) => p.id === projectId);
    if (!project) return;
    void engine.computeRab(project).then((rab) => {
      const version: ScenarioVersion = {
        id: `ver-${Date.now()}`,
        projectId,
        label: `Sebelum "${scenario.name}"`,
        createdAt: new Date().toISOString(),
        total: rab.total,
        p10: rab.p10,
        p90: rab.p90,
        completeness: rab.completeness,
        pricesLocked: Boolean(project.ratesLocked),
        modelSnapshot: JSON.parse(JSON.stringify(project.model)) as BuildingModel,
        pricingSnapshot: { ...rab.rap },
        specSnapshot: project.spec,
        facadeSnapshot: project.facade,
        scopeSnapshot: project.scope,
        rap: rab.rap.rap,
        margin: rab.rap.margin,
      };
      setState((prev) => ({ ...prev, versions: [version, ...prev.versions] }));
      // GAP-03: skenario membawa spec + scope + target; target lama dipertahankan bila skenario tanpa target.
      updateProject(projectId, (p) => ({
        ...p,
        spec: scenario.spec,
        scope: scenario.scope,
        targets: scenario.targets ?? p.targets,
        model: { ...p.model, carport: scenario.scope.carport },
      }));
      toast("Skenario diterapkan", `${scenario.name} · versi sebelumnya disimpan untuk undo.`);
      emit("scenario_applied", { projectId, scenario: scenario.id });
    });
  }, [emit, engine, toast, updateProject]);

  const undoLastVersion = useCallback((projectId: string) => {
    const version = stateRef.current.versions.find((v) => v.projectId === projectId);
    if (!version) { toast("Tidak ada versi untuk dikembalikan", undefined, "warning"); return; }
    updateProject(projectId, (p) => ({
      ...p,
      model: JSON.parse(JSON.stringify(version.modelSnapshot)) as BuildingModel,
      spec: version.specSnapshot ?? p.spec,
      facade: version.facadeSnapshot ?? p.facade,
      scope: version.scopeSnapshot ?? p.scope,
    }));
    setState((prev) => ({ ...prev, versions: prev.versions.filter((v) => v.id !== version.id) }));
    toast("Versi sebelumnya dikembalikan", version.label);
  }, [toast, updateProject]);

  const setDataset = useCallback((d: AhspDataset | null) => setState((prev) => ({ ...prev, dataset: d })), []);

  const upsertPriceBook = useCallback(
    (input: { kode: string; lokasi: string; harga: number; satuan: string; catatan?: string; alasan?: string }): { ok: boolean; error?: string } => {
      const k = stateRef.current.catalog.komponen.find((c) => c.kode === input.kode);
      if (!k) return { ok: false, error: `Komponen ${input.kode} tidak ditemukan.` };
      if (!unitsMatch(input.satuan, k.satuan)) {
        return { ok: false, error: `Satuan "${input.satuan}" tidak cocok dengan satuan katalog "${k.satuan}".` };
      }
      if (!Number.isFinite(input.harga) || input.harga < 0) {
        return { ok: false, error: "Harga harus bilangan bulat >= 0." };
      }
      const nowIso = new Date().toISOString();
      const cleanHarga = Math.round(input.harga);
      const lokasiClean = input.lokasi.trim() || "Yogyakarta";
      setState((prev) => {
        const list = prev.priceBook ?? [];
        const idx = list.findIndex((e) => e.kode === input.kode && e.lokasi.toLowerCase() === lokasiClean.toLowerCase());
        let nextList: PriceBookEntry[];
        if (idx >= 0) {
          const cur = list[idx];
          const updated: PriceBookEntry = {
            ...cur,
            harga: cleanHarga,
            satuan: k.satuan,
            catatan: input.catatan ?? cur.catatan,
            alasan: input.alasan ?? cur.alasan,
            versi: cur.versi + 1,
            updatedAt: nowIso,
            history: [{ harga: cur.harga, at: cur.updatedAt, alasan: cur.alasan }, ...(cur.history ?? [])].slice(0, 20),
          };
          nextList = list.map((e, i) => (i === idx ? updated : e));
        } else {
          const created: PriceBookEntry = {
            kode: input.kode,
            lokasi: lokasiClean,
            harga: cleanHarga,
            satuan: k.satuan,
            catatan: input.catatan,
            alasan: input.alasan,
            versi: 1,
            updatedAt: nowIso,
            history: [],
          };
          nextList = [created, ...list];
        }
        return { ...prev, priceBook: nextList };
      });
      toast("Harga buku diperbarui", `${input.kode} (${lokasiClean})`);
      return { ok: true };
    },
    [toast],
  );

  const importPriceBookCsv = useCallback(
    (csvText: string): { imported: number; errors: string[] } => {
      const lines = csvText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (lines.length === 0) return { imported: 0, errors: ["CSV kosong."] };
      const start = /^kode\s*[,;]/i.test(lines[0]) ? 1 : 0;
      const errors: string[] = [];
      let imported = 0;
      for (let i = start; i < lines.length; i++) {
        const sep = lines[i].includes(";") ? ";" : ",";
        const cols = lines[i].split(sep).map((c) => c.replace(/^"|"$/g, "").trim());
        const [kode, lokasi, rawHarga, satuan, catatan] = cols;
        const harga = Number(String(rawHarga ?? "").replace(/[^\d.-]/g, ""));
        if (!kode || !lokasi || !Number.isFinite(harga) || harga < 0 || !satuan) {
          errors.push(`Baris ${i + 1}: format kolom tidak valid (${lines[i]}).`);
          continue;
        }
        const res = upsertPriceBook({ kode, lokasi, harga, satuan, catatan });
        if (!res.ok) errors.push(`Baris ${i + 1} (${kode}): ${res.error}`);
        else imported++;
      }
      if (imported > 0) toast("Impor Harga Saya selesai", `${imported} entri diperbarui.`);
      return { imported, errors };
    },
    [toast, upsertPriceBook],
  );

  const resetPriceBookEntry = useCallback((kode: string, lokasi: string) => {
    setState((prev) => ({
      ...prev,
      priceBook: (prev.priceBook ?? []).filter(
        (e) => !(e.kode === kode && e.lokasi.toLowerCase() === lokasi.toLowerCase()),
      ),
    }));
    toast("Dikembalikan ke referensi", `${kode} (${lokasi})`);
  }, [toast]);

  const setProjectPriceOverride = useCallback(
    (
      projectId: string,
      kode: string,
      override: { harga: number; satuan: string; alasan?: string } | null,
    ): { ok: boolean; error?: string } => {
      if (override === null) {
        updateProject(projectId, (p) => {
          const next = { ...(p.priceOverrides ?? {}) };
          delete next[kode];
          return { ...p, priceOverrides: next };
        });
        toast("Harga khusus proyek dihapus", kode);
        return { ok: true };
      }
      const k = stateRef.current.catalog.komponen.find((c) => c.kode === kode);
      if (!k) return { ok: false, error: `Komponen ${kode} tidak ditemukan.` };
      if (!unitsMatch(override.satuan, k.satuan)) {
        return { ok: false, error: `Satuan "${override.satuan}" tidak cocok dengan satuan katalog "${k.satuan}".` };
      }
      updateProject(projectId, (p) => ({
        ...p,
        priceOverrides: {
          ...(p.priceOverrides ?? {}),
          [kode]: { harga: Math.round(override.harga), satuan: k.satuan, alasan: override.alasan, updatedAt: new Date().toISOString() },
        },
      }));
      toast("Harga khusus proyek disimpan", kode);
      return { ok: true };
    },
    [toast, updateProject],
  );

  const publishPriceReferences = useCallback(
    (periode: string, refs: PriceReference[]): number => {
      const clean = refs.map((r) => ({ ...r, periode, status: "terbit" as const }));
      setState((prev) => {
        const existing = (prev.priceReferences ?? []).map((r) =>
          r.periode === periode ? { ...r, status: "arsip" as const } : r,
        );
        const keyOf = (r: PriceReference) => `${r.periode}::${r.lokasi}::${r.komponenKode}`;
        const map = new Map(existing.map((r) => [keyOf(r), r]));
        for (const r of clean) map.set(keyOf(r), r);
        return { ...prev, priceReferences: [...map.values()] };
      });
      emit("price_published", { periode, count: clean.length });
      toast("Referensi harga diterbitkan", `Periode ${periode} · ${clean.length} entri berstatus terbit.`);
      return clean.length;
    },
    [emit, toast],
  );

  const importAhsp = useCallback((payload: { komponen?: Komponen[]; analisis?: Analisis[]; workItems?: WorkItem[]; minRoom?: Record<string, { area: number; side: number }> }, mode: "gabung" | "ganti", dataset: AhspDataset) => {
    setState((prev) => {
      const { importHistory: _h, ...previous } = prev; void _h;
      const cat = prev.catalog;
      const merge = <T,>(oldArr: T[], newArr: T[] | undefined, keyOf: (x: T) => string): T[] => {
        if (!newArr?.length) return oldArr;
        if (mode === "ganti") return newArr;
        const map = new Map(oldArr.map((x) => [keyOf(x), x]));
        for (const item of newArr) map.set(keyOf(item), item);
        return [...map.values()];
      };
      const normalizedKomponen = payload.komponen?.map(normalizeKomponen);
      const mergedKomponen = merge(cat.komponen, normalizedKomponen, (x) => x.kode);
      const allSourced = mergedKomponen.length > 0 && mergedKomponen.every((k) => isSourcedJenis(normalizeKomponen(k).sumberJenis));
      return {
        ...prev,
        catalog: {
          komponen: mergedKomponen,
          analisis: merge(cat.analisis, payload.analisis, (x) => x.id),
          workItems: merge(cat.workItems, payload.workItems, (x) => x.id),
        },
        minRoom: payload.minRoom ? { ...(prev.minRoom ?? {}), ...payload.minRoom } : prev.minRoom,
        dataset,
        settings: !dataset.sample && dataset.verifiedPercent >= 100 && allSourced ? { ...prev.settings, sampleMode: false } : prev.settings,
        importHistory: [{ id: `imp-${Date.now()}`, at: new Date().toISOString(), mode, projects: 0, prices: payload.komponen?.length ?? 0, previous: JSON.parse(JSON.stringify(previous)) }, ...prev.importHistory].slice(0, 10),
      };
    });
    toast("Dataset diterapkan", `${dataset.name} · ${dataset.analysisCount} analisis.`);
    emit("ahsp_imported", { dataset: dataset.name });
  }, [emit, toast]);

  /* BLK-01: setelah hidrasi, terapkan katalog AHSP host yang sudah diverifikasi
   * (SE 47/2026) ke katalog engine. Hanya analisis berstatus "terverifikasi"
   * dan workItems yang merujuk analisis terverifikasi yang masuk; komponen
   * bersifat aditif agar tidak menimpa harga yang sudah diisi pengguna;
   * idempoten — item identik tidak diimpor ulang. */
  useEffect(() => {
    if (!hydrated) return;
    const syncAhspFromHost = () => {
      const contract = readAhspCatalogContract();
      if (!contract) return;
      const verifiedMap = readAhspVerifiedMap();
      const verified = new Map<string, "per_analisis" | "massal">();
      for (const [id, st] of Object.entries(verifiedMap)) {
        if (st === "terverifikasi") verified.set(id, "per_analisis");
        else if (st === "terverifikasi_massal") verified.set(id, "massal");
      }
      const allAnalisis = contract.payload.analisis ?? [];
      const verifiedAnalisis = allAnalisis
        .filter((a) => a && typeof a.id === "string" && verified.has(a.id))
        .map((a) => ({
          ...a,
          keyakinan: "terverifikasi" as const,
          verifikasiMetode: verified.get(a.id),
        }));
      if (!verifiedAnalisis.length) return;

      const existing = new Map(stateRef.current.catalog.analisis.map((a) => [a.id, a]));
      const fresh = verifiedAnalisis.filter((a) => {
        const cur = existing.get(a.id);
        return !cur || cur.keyakinan !== "terverifikasi" || JSON.stringify(cur) !== JSON.stringify(a);
      });

      const verifiedWorkItems = (contract.payload.workItems ?? []).filter((w) => w && verified.has(w.analisisId));
      const existingWorkItems = new Map(stateRef.current.catalog.workItems.map((w) => [w.id, w]));
      const freshWorkItems = verifiedWorkItems.filter((w) => {
        const cur = existingWorkItems.get(w.id);
        return !cur || JSON.stringify(cur) !== JSON.stringify(w);
      });

      const existingKodes = new Set(stateRef.current.catalog.komponen.map((k) => k.kode));
      const freshKomponen = (contract.payload.komponen ?? []).filter((k) => k && !existingKodes.has(k.kode));

      if (!fresh.length && !freshWorkItems.length && !freshKomponen.length) return;
      const verifiedPercent = Math.round((verifiedAnalisis.length / Math.max(1, allAnalisis.length)) * 100);
      importAhsp({
        komponen: freshKomponen,
        analisis: fresh,
        workItems: freshWorkItems,
        minRoom: contract.payload.minRoom,
      }, "gabung", { ...contract.dataset, verifiedPercent, sample: verifiedAnalisis.length === 0 });
    };

    syncAhspFromHost();
    window.addEventListener("storage", syncAhspFromHost);
    window.addEventListener("focus", syncAhspFromHost);
    return () => {
      window.removeEventListener("storage", syncAhspFromHost);
      window.removeEventListener("focus", syncAhspFromHost);
    };
  }, [hydrated, importAhsp]);

  /** Bridge host "Buat Penawaran" (GAP-01); dipakai layar RAB detail via useEstimator(). */
  const createQuotation = useCallback(async (payload: QuotationRequest): Promise<boolean> => {
    const cb = hostRef.current.onCreateQuotation;
    if (!cb) {
      toast("Bridge penawaran tidak tersedia", "Host belum menyediakan onCreateQuotation.", "warning");
      return false;
    }
    try {
      await Promise.resolve(cb(payload));
      toast("Draft penawaran dibuat", `${payload.project.name} tersimpan di menu Estimator Froyek.`, "info");
      emit("quotation_created", { projectId: payload.project.id, itemCount: payload.items.length });
      return true;
    } catch (e: unknown) {
      toast("Gagal membuat penawaran", e instanceof Error ? e.message : "Coba lagi nanti.", "danger");
      return false;
    }
  }, [emit, toast]);

  const has3dStudio = Boolean(host.onOpen3dStudio || host.onOpen3DStudio);

  const applyHouseScene = useCallback((projectId: string, rawScene: unknown): boolean => {
    const parsed = houseSceneV1Schema.safeParse(rawScene);
    if (!parsed.success) {
      toast("Desain 3D tidak valid", "Struktur HouseSceneV1 gagal divalidasi.", "warning");
      return false;
    }
    const incomingScene = parsed.data;
    updateProject(projectId, (p) => applyHouseSceneToProject(p, incomingScene));
    toast("Desain 3D diterapkan", "Geometri proyek & hitungan RAB diperbarui dari Froyek 3D Studio.");
    emit("house_scene_applied", {
      projectId,
      revision: incomingScene.meta.revision,
      geometryHash: incomingScene.meta.geometryHash,
    });
    return true;
  }, [emit, toast, updateProject]);

  const open3dStudio = useCallback((project: Project, rab?: RabResult | null) => {
    const cb = hostRef.current.onOpen3dStudio;
    if (cb) {
      const scene = exportHouseScene(project, rab ?? undefined);
      cb({
        project,
        scene,
        applyBack: (incomingScene: HouseSceneV1) => {
          applyHouseScene(project.id, incomingScene);
        },
      });
      emit("studio_3d_opened", { projectId: project.id });
      return;
    }
    const legacyCb = hostRef.current.onOpen3DStudio;
    if (legacyCb) {
      legacyCb(project, (rawScene) => {
        applyHouseScene(project.id, rawScene);
      });
      emit("studio_3d_opened", { projectId: project.id });
    }
  }, [applyHouseScene, emit]);

  const hasRemotePublish = Boolean(host.publishReferencesToRemote);

  const publishReferencesToRemote = useCallback(
    async (periode: string, refs: PriceReference[]): Promise<{ count: number; error?: string }> => {
      const cb = hostRef.current.publishReferencesToRemote;
      if (!cb) {
        return { count: 0, error: "Koneksi publish Supabase tidak tersedia di mode standalone." };
      }
      const clean = refs.map((r) => ({ ...r, periode, status: "terbit" as const }));
      const res = await cb(clean);
      if (!res.error) {
        publishPriceReferences(periode, clean);
      }
      return res;
    },
    [publishPriceReferences],
  );

  const parseUploadedFile = useCallback(async (file: File): Promise<ParsedRabDocument> => {
    const hostParser = hostRef.current.parseUploadedFile;
    if (hostParser) {
      return hostParser(file);
    }
    const lowerName = file.name.trim().toLowerCase();
    const mime = (file.type ?? "").toLowerCase();
    const isCsv =
      lowerName.endsWith(".csv") ||
      lowerName.endsWith(".txt") ||
      lowerName.endsWith(".tsv") ||
      mime === "text/csv" ||
      mime === "application/csv" ||
      mime === "text/plain" ||
      mime === "text/tab-separated-values";
    if (!isCsv) {
      throw new Error(
        `Adapter browser untuk "${file.name}" belum tersedia di mode standalone. Gunakan berkas CSV/TXT atau buka melalui aplikasi web Froyek.`,
      );
    }
    const bytes =
      typeof file.arrayBuffer === "function"
        ? new Uint8Array(await file.arrayBuffer())
        : new Uint8Array(await new Response(file).arrayBuffer());
    const text =
      typeof file.text === "function"
        ? await file.text()
        : new TextDecoder("utf-8").decode(bytes);
    const grid = parseCsvGrid(text);
    return extractRabFromGrid(grid, {
      fileName: file.name,
      format: "csv",
      fileFormat: "csv",
      parseMethod: "csv_grid_standalone",
      fileSizeBytes: file.size || bytes.byteLength,
      fileSha256: sha256BytesHex(bytes),
    });
  }, []);

  const saveUploadSession = useCallback(
    async (session: UploadedRabSession): Promise<void> => {
      const normalized: UploadedRabSession = {
        ...session,
        updatedAt: new Date().toISOString(),
      };
      setState((prev) => {
        const list = prev.uploadSessions ?? [];
        const rest = list.filter((s) => s.id !== normalized.id);
        return { ...prev, uploadSessions: [normalized, ...rest].slice(0, 30) };
      });
      const hostSave = hostRef.current.saveUploadedSession;
      if (hostSave) {
        try {
          await hostSave(normalized);
        } catch (err) {
          console.warn("[RAB] gagal sinkronisasi sesi unggahan ke host:", err);
        }
      }
      emit("upload_session_saved", { id: normalized.id, status: normalized.status });
    },
    [emit],
  );

  const linkUploadToProject = useCallback(
    (uploadId: string, projectId: string) => {
      let linkedSession: UploadedRabSession | null = null;
      setState((prev) => {
        const nextSessions = (prev.uploadSessions ?? []).map((s) => {
          if (s.id !== uploadId) return s;
          linkedSession = {
            ...s,
            linkedProjectId: projectId,
            updatedAt: new Date().toISOString(),
          };
          return linkedSession;
        });
        return { ...prev, uploadSessions: nextSessions };
      });
      if (linkedSession && hostRef.current.saveUploadedSession) {
        void Promise.resolve(hostRef.current.saveUploadedSession(linkedSession)).catch(() => undefined);
      }
      emit("upload_linked_to_project", { uploadId, projectId });
    },
    [emit],
  );

  const createProjectFromUpload = useCallback(
    (session: UploadedRabSession): Project => {
      const now = new Date().toISOString();
      const params = session.params ?? {
        projectName: session.fileName.replace(/\.[^.]+$/, ""),
        location: "Yogyakarta",
        area: 70,
        floors: 1,
        finishing: "menengah" as const,
        docType: session.parsed.docType ?? ("rab_perencanaan" as const),
      };
      const uniqueId = `proj-up-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      const baseProject = buildComparisonProject(params, {
        id: uniqueId,
        projectName:
          params.projectName?.trim() ||
          `Pembanding ${session.fileName.replace(/\.[^.]+$/, "")}`,
        timestamp: now,
      });
      const project: Project = {
        ...baseProject,
        facade: baseProject.facade ?? defaultFacade("minimalis", baseProject.model.floors),
      };
      const updatedSession: UploadedRabSession = {
        ...session,
        linkedProjectId: project.id,
        updatedAt: now,
      };
      setState((prev) => {
        const list = prev.uploadSessions ?? [];
        const rest = list.filter((s) => s.id !== updatedSession.id);
        return {
          ...prev,
          projects: [project, ...prev.projects],
          uploadSessions: [updatedSession, ...rest].slice(0, 30),
        };
      });
      if (hostRef.current.saveUploadedSession) {
        void Promise.resolve(hostRef.current.saveUploadedSession(updatedSession)).catch(() => undefined);
      }
      hostRef.current.onProjectCreated?.(project);
      emit("upload_project_created", { uploadId: updatedSession.id, projectId: project.id });
      toast("Proyek pembanding dibuat", `${project.name} ditautkan dengan hasil analisa upload.`);
      return project;
    },
    [emit, toast],
  );

  const deleteUploadRawFile = useCallback(
    async (uploadId: string): Promise<string | null> => {
      const target = (stateRef.current.uploadSessions ?? []).find((s) => s.id === uploadId);
      if (!target) return null;
      const deletedAt = new Date().toISOString();
      const cb = hostRef.current.deleteUploadedRawFile;
      if (cb) {
        try {
          await cb(uploadId, target.fileName);
        } catch (err) {
          console.warn("[RAB] gagal hapus berkas asli dari storage host:", err);
        }
      }
      const updatedSession: UploadedRabSession = {
        ...target,
        rawDeletedAt: deletedAt,
        updatedAt: deletedAt,
      };
      setState((prev) => ({
        ...prev,
        uploadSessions: (prev.uploadSessions ?? []).map((s) =>
          s.id === uploadId ? updatedSession : s,
        ),
      }));
      if (hostRef.current.saveUploadedSession) {
        void Promise.resolve(hostRef.current.saveUploadedSession(updatedSession)).catch(() => undefined);
      }
      emit("upload_raw_deleted", { uploadId, deletedAt });
      toast("Berkas asli dihapus", `Berkas mentah "${target.fileName}" ditandai terhapus.`);
      return deletedAt;
    },
    [emit, toast],
  );

  const currentUserId = host.currentUser?.email || host.currentUser?.name || "pemilik-lokal";
  const isSuperAdmin = host.isSuperAdmin === true;

  const submitCandidateFromSession = useCallback(
    async (
      session: UploadedRabSession,
      candidateRecord: CorpusCandidateRecord,
      auditEntries: CorpusAuditLogEntry[],
    ) => {
      const now = new Date().toISOString();
      const updatedSession: UploadedRabSession = {
        ...session,
        candidate: candidateRecord,
        updatedAt: now,
      };
      setState((prev) => {
        const restSessions = (prev.uploadSessions ?? []).filter((s) => s.id !== updatedSession.id);
        const restCandidates = (prev.corpusCandidates ?? []).filter(
          (c) => c.id !== candidateRecord.id && c.sessionId !== updatedSession.id,
        );
        return {
          ...prev,
          uploadSessions: [updatedSession, ...restSessions].slice(0, 30),
          corpusCandidates: [candidateRecord, ...restCandidates],
          corpusAuditLog: [...(prev.corpusAuditLog ?? []), ...auditEntries],
        };
      });
      if (hostRef.current.saveUploadedSession) {
        try {
          await hostRef.current.saveUploadedSession(updatedSession);
        } catch (err) {
          console.warn("[RAB] gagal simpan kandidat korpus ke host:", err);
        }
      }
      emit("corpus_candidate_submitted", {
        candidateId: candidateRecord.id,
        sessionId: updatedSession.id,
        status: candidateRecord.status,
        assignedSplit: candidateRecord.assignedSplit,
      });
    },
    [emit],
  );

  const moderateCandidateAction = useCallback(
    (candidateId: string, decision: { approve: boolean; note: string }): CorpusCandidateRecord | null => {
      if (hostRef.current.isSuperAdmin !== true) {
        toast("Akses ditolak", "Hanya Super Admin yang dapat memoderasi korpus.");
        return null;
      }
      const target = (stateRef.current.corpusCandidates ?? []).find((c) => c.id === candidateId);
      if (!target) return null;
      const adminId = hostRef.current.currentUser?.email || hostRef.current.currentUser?.name || "super-admin";
      const result = moderateCorpusCandidate(target, {
        approve: decision.approve,
        adminId,
        note: decision.note,
      });
      const updatedRecord = result.record;
      const now = updatedRecord.updatedAt;
      let updatedSessionForHost: UploadedRabSession | null = null;
      setState((prev) => {
        const nextSessions = (prev.uploadSessions ?? []).map((s) => {
          if (s.id !== updatedRecord.sessionId) return s;
          const nextS: UploadedRabSession = {
            ...s,
            status: updatedRecord.status,
            candidate: updatedRecord,
            updatedAt: now,
          };
          updatedSessionForHost = nextS;
          return nextS;
        });
        return {
          ...prev,
          uploadSessions: nextSessions,
          corpusCandidates: (prev.corpusCandidates ?? []).map((c) =>
            c.id === candidateId ? updatedRecord : c,
          ),
          corpusAuditLog: [...(prev.corpusAuditLog ?? []), result.auditEntry],
        };
      });
      if (updatedSessionForHost && hostRef.current.saveUploadedSession) {
        void Promise.resolve(hostRef.current.saveUploadedSession(updatedSessionForHost)).catch(() => undefined);
      }
      emit("corpus_candidate_moderated", {
        candidateId: updatedRecord.id,
        status: updatedRecord.status,
        approve: decision.approve,
      });
      toast(
        decision.approve ? "Disetujui ke Korpus Aktif" : "Kandidat Ditolak",
        `${updatedRecord.anonymized.caseId} kini berstatus ${updatedRecord.status}.`,
      );
      return updatedRecord;
    },
    [emit, toast],
  );

  const revokeCandidateAction = useCallback(
    async (sessionId: string, reason = "Dicabut oleh pemilik akun"): Promise<UploadedRabSession | null> => {
      const targetSession = (stateRef.current.uploadSessions ?? []).find((s) => s.id === sessionId);
      const targetCandidate =
        (stateRef.current.corpusCandidates ?? []).find((c) => c.sessionId === sessionId) ??
        targetSession?.candidate;
      if (!targetSession && !targetCandidate) return null;

      const now = new Date().toISOString();
      const nextConsent = targetSession?.consent
        ? revokeConsent(targetSession.consent, reason, now)
        : targetCandidate
          ? revokeConsent(targetCandidate.consent, reason, now)
          : undefined;

      let revokedCandidate: CorpusCandidateRecord | undefined;
      const newAuditEntries: CorpusAuditLogEntry[] = [];
      if (targetCandidate) {
        const res = revokeCorpusCandidate(
          nextConsent ? { ...targetCandidate, consent: nextConsent } : targetCandidate,
          reason,
          now,
        );
        revokedCandidate = res.record;
        newAuditEntries.push(res.auditEntry);
      }

      const updatedSession: UploadedRabSession | null = targetSession
        ? {
            ...targetSession,
            status: "dicabut",
            consent: nextConsent ?? targetSession.consent,
            candidate: revokedCandidate ?? targetSession.candidate,
            updatedAt: now,
          }
        : null;

      setState((prev) => ({
        ...prev,
        uploadSessions: updatedSession
          ? (prev.uploadSessions ?? []).map((s) => (s.id === sessionId ? updatedSession : s))
          : (prev.uploadSessions ?? []),
        corpusCandidates: revokedCandidate
          ? (prev.corpusCandidates ?? []).map((c) =>
              c.id === revokedCandidate!.id || c.sessionId === sessionId ? revokedCandidate! : c,
            )
          : (prev.corpusCandidates ?? []),
        corpusAuditLog: [...(prev.corpusAuditLog ?? []), ...newAuditEntries],
      }));

      if (updatedSession && hostRef.current.saveUploadedSession) {
        try {
          await hostRef.current.saveUploadedSession(updatedSession);
        } catch (err) {
          console.warn("[RAB] gagal sinkronisasi pencabutan ke host:", err);
        }
      }
      emit("corpus_consent_revoked", { sessionId, candidateId: revokedCandidate?.id ?? null });
      toast("Persetujuan dicabut", "Kandidat langsung dikeluarkan dari korpus aktif.");
      return updatedSession;
    },
    [emit, toast],
  );

  const value = useMemo<Store>(() => ({
    state, route, hydrated, error, toasts, projects, activeProject, patterns, engine, activeCalibration,
    navigate, goHome, toast, dismissToast, createProject, createBlankProject, duplicateProject, archiveProject, updateModel, editAssumption,
    answerQuestion, startAccuracyPhase, saveProject, swapProjectRooms, setThumbnail, updateSettings, addCorrection, setPatternStatus,
    deletePatternCorrections, saveVersion, toggleLockRates, setBoqOverride, addExtraItem, removeExtraItem, resetBoq, upsertKomponen,
    deleteKomponen, bulkUpdateKomponen, upsertAnalisis, applyImport, rollbackImport, resetSamples, recordActuals, importActuals, deleteActual,
    applyCalibration, revertCalibration, applyLayout, setSpecLevel, setSpec, setFacade, setScope, setPpnEnabled, setTargets, createQuotation,
    has3dStudio, applyHouseScene, open3dStudio,
    scenarios: state.scenarios, saveScenario, deleteScenario, applyScenario, undoLastVersion,
    dataset: state.dataset, setDataset, importAhsp,
    priceBook: state.priceBook ?? [],
    priceReferences: state.priceReferences ?? [],
    regionIkk,
    materialIndices,
    upsertPriceBook, importPriceBookCsv, resetPriceBookEntry, setProjectPriceOverride, publishPriceReferences,
    hasRemotePublish, publishReferencesToRemote,
    uploadSessions: state.uploadSessions ?? [],
    parseUploadedFile, saveUploadSession, linkUploadToProject, createProjectFromUpload, deleteUploadRawFile, currentUserId,
    isSuperAdmin,
    corpusCandidates: state.corpusCandidates ?? [],
    corpusAuditLog: state.corpusAuditLog ?? [],
    submitCandidateFromSession, moderateCandidateAction, revokeCandidateAction,
  }), [state, route, hydrated, error, toasts, projects, activeProject, patterns, engine, activeCalibration, navigate, goHome, toast, dismissToast, createProject, createBlankProject, duplicateProject, archiveProject, updateModel, editAssumption, answerQuestion, startAccuracyPhase, saveProject, swapProjectRooms, setThumbnail, updateSettings, addCorrection, setPatternStatus, deletePatternCorrections, saveVersion, toggleLockRates, setBoqOverride, addExtraItem, removeExtraItem, resetBoq, upsertKomponen, deleteKomponen, bulkUpdateKomponen, upsertAnalisis, applyImport, rollbackImport, resetSamples, recordActuals, importActuals, deleteActual, applyCalibration, revertCalibration, applyLayout, setSpecLevel, setSpec, setFacade, setScope, setPpnEnabled, setTargets, createQuotation, has3dStudio, applyHouseScene, open3dStudio, saveScenario, deleteScenario, applyScenario, undoLastVersion, setDataset, importAhsp, regionIkk, materialIndices, upsertPriceBook, importPriceBookCsv, resetPriceBookEntry, setProjectPriceOverride, publishPriceReferences, hasRemotePublish, publishReferencesToRemote, parseUploadedFile, saveUploadSession, linkUploadToProject, createProjectFromUpload, deleteUploadRawFile, currentUserId, isSuperAdmin, submitCandidateFromSession, moderateCandidateAction, revokeCandidateAction]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useEstimator(): Store {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useEstimator harus di dalam EstimatorProvider");
  return ctx;
}

/** Hasil RAB dari EngineClient (bukan engine langsung). Hasil lama dipertahankan selama hitung ulang. */
export function useRab(project: Project | null | undefined) {
  const { engine, state, regionIkk, materialIndices } = useEstimator();
  const [result, setResult] = useState<{ rab: RabResult | null; error: string | null }>({ rab: null, error: null });
  useEffect(() => {
    if (!project) return;
    let alive = true;
    engine.computeRab(project)
      .then((rab) => alive && setResult({ rab, error: null }))
      .catch((e: unknown) => alive && setResult({ rab: null, error: e instanceof Error ? e.message : "Engine gagal menghitung." }));
    return () => { alive = false; };
  }, [engine, project, state.catalog, state.settings, state.calibrations, state.actuals, state.priceBook, state.priceReferences, regionIkk, materialIndices]);
  return result;
}

export function useNextQuestion(project: Project | null | undefined) {
  const { engine, state } = useEstimator();
  const [q, setQ] = useState<{ question: InterviewQuestion | null; loading: boolean }>({ question: null, loading: true });
  useEffect(() => {
    if (!project) return;
    let alive = true;
    setQ((prev) => ({ ...prev, loading: true }));
    engine.nextQuestion(project).then((question) => alive && setQ({ question, loading: false })).catch(() => alive && setQ({ question: null, loading: false }));
    return () => { alive = false; };
  }, [engine, project, state.catalog, state.settings]);
  return q;
}
