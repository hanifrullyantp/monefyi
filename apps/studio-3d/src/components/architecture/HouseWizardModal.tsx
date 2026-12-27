import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileCode2,
  History,
  Lock,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Unlock,
  X,
} from 'lucide-react';
import { useStore } from '../../store';
import type { ArchFacade, ArchRoofType, ArchRoom } from '../../architecture/contract';
import {
  COMPASS_DIRECTIONS,
  HOUSE_MODELS,
  LOT_SHAPES,
  ROAD_POSITIONS,
  type CompassDirection,
  type ConceptArchetype,
  type HouseModel,
  type LotShape,
  type RoadPosition,
} from '../../architecture/floorPlanConcept';
import {
  generateThreePlanRecommendations,
  type PlanRecommendationCard,
  type PlanVersionEntry,
  type WizardBriefV1,
} from '../../architecture/floorPlanSolver';
import { renderConceptCardPlanSvg } from '../../architecture/sectionAndExport';
import { scopedStudioStorageKey } from '../../lib/froyekBrand';
import { promptDimensions } from '../../lib/startupPrompt';
import { toast, useEscapeToClose } from '../ui';

const LOT_PRESETS: { label: string; w: number; d: number; shape: LotShape }[] = [
  { label: '6 × 12 m', w: 6, d: 12, shape: 'persegi_panjang' },
  { label: '7 × 15 m', w: 7, d: 15, shape: 'persegi_panjang' },
  { label: '8 × 15 m', w: 8, d: 15, shape: 'persegi_panjang' },
  { label: '10 × 20 m', w: 10, d: 20, shape: 'persegi_panjang' },
  { label: '12 × 15 m Hook', w: 12, d: 15, shape: 'hook' },
];

const PALETTE_OPTIONS: { id: string; label: string; swatch: string }[] = [
  { id: 'putih-kayu', label: 'Putih Hangat & Kayu Jati', swatch: '#A9754F' },
  { id: 'krem-terakota', label: 'Krem Tropis & Terakota', swatch: '#B4533C' },
  { id: 'hijau-tropis', label: 'Hijau Sage & Batu Alam', swatch: '#3F6B52' },
  { id: 'abu-beton', label: 'Abu Beton Modern', swatch: '#5B6360' },
  { id: 'putih-klasik', label: 'Putih Klasik Gading', swatch: '#C9A227' },
  { id: 'gelap-modern', label: 'Charcoal & Tembaga', swatch: '#3B4145' },
];

const LOT_SHAPE_LABELS: Record<LotShape, string> = {
  persegi_panjang: 'Persegi Panjang Standar',
  melebar: 'Melebar ke Samping',
  memanjang: 'Memanjang ke Belakang',
  hook: 'Kavling Hook / Sudut',
  trapesium: 'Trapesium / Ngantong',
};

const ROAD_LABELS: Record<RoadPosition, string> = {
  depan: '1 Muka Jalan (Depan)',
  hook_kanan: '2 Muka Jalan (Depan + Samping Kanan)',
  hook_kiri: '2 Muka Jalan (Depan + Samping Kiri)',
};

const MODEL_LABELS: Record<HouseModel, string> = {
  kompak: 'Rumah Kompak Hemat',
  tumbuh: 'Rumah Tumbuh Bertahap',
  keluarga: 'Rumah Keluarga Nyaman',
  vila: 'Rumah Tropis / Vila Lega',
};

const SCORE_DIM_LABELS: Record<string, string> = {
  kdbSempadan: 'KDB & Sempadan',
  sirkulasiPrivasi: 'Sirkulasi & Privasi',
  cahayaVentilasi: 'Cahaya & Ventilasi',
  proporsiRuang: 'Proporsi Ruang',
  posisiKamarMandi: 'Posisi Kamar Mandi',
  efisiensiRuang: 'Efisiensi Ruang',
};

const HISTORY_STORAGE_KEY = scopedStudioStorageKey('froyek_plan_wizard_history_v1');

function loadSavedHistory(): PlanVersionEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 8) : [];
  } catch {
    return [];
  }
}

function saveHistoryList(entries: PlanVersionEntry[]) {
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(entries.slice(0, 8)));
  } catch {
    /* abaikan kuota localStorage penuh */
  }
}

export function HouseWizardModal({ prompt = '' }: { prompt?: string } = {}) {
  const s = useStore();

  // Stage: 'brief' (langkah input 1..3) -> 'plans' (3 rekomendasi denah 2D berdimensi, belum 3D)
  const [stage, setStage] = useState<'brief' | 'plans'>('brief');
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Input Wizard Lengkap (Fase 2)
  const [projectName, setProjectName] = useState(() => {
    const namedProject = prompt.match(/\bnama(?:nya)?\s+([^,.\n]{2,40})/iu)?.[1]?.trim();
    return namedProject || s.houseScene?.meta.projectName?.split(' — ')[0] || 'Rumah Keluarga Tropis';
  });
  const [widthMm, depthMm] = promptDimensions(prompt, 'm');
  const [landWidthM, setLandWidthM] = useState(widthMm / 1000 || s.houseScene?.site.landWidthM || 8);
  const [landDepthM, setLandDepthM] = useState(depthMm / 1000 || s.houseScene?.site.landDepthM || 15);
  const [lotShape, setLotShape] = useState<LotShape>('persegi_panjang');
  const [compassDirection, setCompassDirection] = useState<CompassDirection>('U');
  const [roadPosition, setRoadPosition] = useState<RoadPosition>('depan');
  const [floors, setFloors] = useState<number>(Number(prompt.match(/\b([1-3])\s*(?:lantai|lt)\b/i)?.[1]) || s.houseScene?.levels.length || 2);
  const [kdbPct, setKdbPct] = useState<number>(Math.round((s.houseScene?.site.kdbLimit ?? 0.6) * 100));
  const [gsbFrontM, setGsbFrontM] = useState<number>(s.houseScene?.site.setbackFrontM ?? 3.0);
  const [gsbSideM, setGsbSideM] = useState<number>(0);
  const [gsbBackM, setGsbBackM] = useState<number>(1.5);

  const [occupants, setOccupants] = useState<number>(4);
  const [bedrooms, setBedrooms] = useState<number>(Number(prompt.match(/\b([1-7])\s*kamar\s+tidur\b/i)?.[1]) || 3);
  const [bathrooms, setBathrooms] = useState<number>(Number(prompt.match(/\b([1-5])\s*kamar\s+mandi\b/i)?.[1]) || 2);
  const [hasLiving, setHasLiving] = useState<boolean>(true);
  const [hasFamily, setHasFamily] = useState<boolean>(true);
  const [hasDining, setHasDining] = useState<boolean>(true);
  const [hasKitchen, setHasKitchen] = useState<boolean>(true);
  const [hasWorkspace, setHasWorkspace] = useState<boolean>(false);
  const [hasLaundry, setHasLaundry] = useState<boolean>(true);
  const [hasStorage, setHasStorage] = useState<boolean>(false);
  const [hasTerrace, setHasTerrace] = useState<boolean>(true);
  const [hasCarport, setHasCarport] = useState<boolean>(true);
  const [budgetJuta, setBudgetJuta] = useState<string>(
    s.houseScene?.meta.budgetTargetRp ? String(Math.round(s.houseScene.meta.budgetTargetRp / 1_000_000)) : '450',
  );

  const [houseModel, setHouseModel] = useState<HouseModel>('keluarga');
  const [style, setStyle] = useState<ArchFacade['style']>(s.houseScene?.facade.style || 'tropis');
  const [palette, setPalette] = useState<string>(s.houseScene?.facade.palette || 'putih-kayu');
  const [roofType, setRoofType] = useState<ArchRoofType>(s.houseScene?.roof.type || 'limasan');
  const [finishing, setFinishing] = useState<'standar' | 'menengah' | 'premium'>(s.houseScene?.spec.finishing || 'menengah');
  const [notes, setNotes] = useState(prompt);

  // State Hasil 3 Rekomendasi Denah 2D & Riwayat Versi
  const [cards, setCards] = useState<PlanRecommendationCard[]>([]);
  const [activeCardLevel, setActiveCardLevel] = useState<Record<string, number>>({});
  const [regenPrompt, setRegenPrompt] = useState<string>('');
  const [seedCounter, setSeedCounter] = useState<number>(20261214);
  const [history, setHistory] = useState<PlanVersionEntry[]>(() => loadSavedHistory());
  const [showHistory, setShowHistory] = useState<boolean>(false);
  const [activeVersionId, setActiveVersionId] = useState<string | null>(null);

  useEffect(() => {
    if (s.showHouseWizard) {
      setShowHistory(false);
    }
  }, [s.showHouseWizard]);

  const currentBrief = useMemo((): WizardBriefV1 => {
    const budgetVal = Number(budgetJuta);
    return {
      projectId: s.houseScene?.meta.projectId,
      projectName: projectName.trim() || 'Rumah Keluarga Tropis',
      location: s.houseScene?.meta.location || 'Yogyakarta',
      landWidthM: Math.max(4, Math.min(60, Number(landWidthM) || 8)),
      landDepthM: Math.max(6, Math.min(80, Number(landDepthM) || 15)),
      lotShape,
      compassDirection,
      roadPosition,
      floors: Math.max(1, Math.min(3, floors)),
      occupants: Math.max(1, Math.min(12, occupants)),
      bedrooms: Math.max(1, Math.min(7, bedrooms)),
      bathrooms: Math.max(1, Math.min(5, bathrooms)),
      hasLiving,
      hasFamily,
      hasDining,
      hasKitchen,
      hasWorkspace,
      hasLaundry,
      hasStorage,
      hasTerrace,
      hasCarport,
      ...(budgetVal > 0 ? { budgetTargetRp: Math.round(budgetVal * 1_000_000) } : {}),
      houseModel,
      style,
      palette,
      roofType,
      finishing,
      regulations: {
        kdbLimit: Math.max(0.25, Math.min(0.9, (Number(kdbPct) || 60) / 100)),
        gsbFrontM: Math.max(0, Math.min(12, Number(gsbFrontM) || 0)),
        gsbSideM: Math.max(0, Math.min(5, Number(gsbSideM) || 0)),
        gsbBackM: Math.max(0, Math.min(8, Number(gsbBackM) || 1)),
      },
      notes,
    };
  }, [
    s.houseScene?.meta.projectId,
    s.houseScene?.meta.location,
    projectName,
    landWidthM,
    landDepthM,
    lotShape,
    compassDirection,
    roadPosition,
    floors,
    occupants,
    bedrooms,
    bathrooms,
    hasLiving,
    hasFamily,
    hasDining,
    hasKitchen,
    hasWorkspace,
    hasLaundry,
    hasStorage,
    hasTerrace,
    hasCarport,
    budgetJuta,
    houseModel,
    style,
    palette,
    roofType,
    finishing,
    kdbPct,
    gsbFrontM,
    gsbSideM,
    gsbBackM,
    notes,
  ]);

  const close = () => s.ui({ showHouseWizard: false, startupPrompt: '' });
  useEscapeToClose(s.showHouseWizard, close);

  if (!s.showHouseWizard) return null;

  const buildableDepth = currentBrief.landDepthM - currentBrief.regulations.gsbFrontM - currentBrief.regulations.gsbBackM;
  const buildableWidth = currentBrief.landWidthM - currentBrief.regulations.gsbSideM * 2;
  const lotValidationError =
    buildableWidth < 3.6
      ? `Lebar efektif kavling (${buildableWidth.toFixed(1)} m) terlalu sempit setelah sempadan samping.`
      : buildableDepth < 4.5
        ? `Kedalaman efektif kavling (${buildableDepth.toFixed(1)} m) terlalu pendek setelah GSB depan & belakang.`
        : null;

  const pushVersionSnapshot = (
    nextBrief: WizardBriefV1,
    nextCards: PlanRecommendationCard[],
    labelNote: string,
  ) => {
    const nextNum = (history[0]?.versionNumber ?? 0) + 1;
    const entry: PlanVersionEntry = {
      versionId: `ver-${Date.now()}-${nextNum}`,
      versionNumber: nextNum,
      createdAt: new Date().toISOString(),
      noteSummary: labelNote || 'Rekomendasi awal 3 konsep',
      brief: nextBrief,
      cards: nextCards,
    };
    const updated = [entry, ...history].slice(0, 8);
    setHistory(updated);
    setActiveVersionId(entry.versionId);
    saveHistoryList(updated);
  };

  const handleGenerateInitialPlans = () => {
    if (lotValidationError) {
      toast(lotValidationError, 'warning');
      return;
    }
    const nextSeed = seedCounter + 313;
    setSeedCounter(nextSeed);
    const res = generateThreePlanRecommendations(currentBrief, { baseSeed: nextSeed });
    if (!res.cards.length) {
      toast('Ukuran lahan & sempadan tidak mencukupi program ruang. Kurangi ruang atau perbesar KDB/lahan.', 'warning');
      return;
    }
    setCards(res.cards);
    setStage('plans');
    pushVersionSnapshot(res.brief, res.cards, notes.trim() || `${res.brief.landWidthM}×${res.brief.landDepthM}m · ${res.brief.floors} Lt`);
    toast(`3 rekomendasi denah 2D tervalidasi siap dibandingkan`, 'success');
  };

  const toggleLockRoom = (archetype: ConceptArchetype, roomId: string) => {
    setCards((prev) =>
      prev.map((c) => {
        if (c.archetype !== archetype) return c;
        const updatedRooms: ArchRoom[] = c.scene.rooms.map((rm) =>
          rm.id === roomId ? { ...rm, locked: !rm.locked } : rm,
        );
        return {
          ...c,
          scene: {
            ...c.scene,
            rooms: updatedRooms,
          },
        };
      }),
    );
  };

  const handleRegenerate = (targetArchetype?: ConceptArchetype) => {
    const nextSeed = seedCounter + 733;
    setSeedCounter(nextSeed);
    const lockedMap: Partial<Record<ConceptArchetype, ArchRoom[]>> = {};
    for (const c of cards) {
      lockedMap[c.archetype] = c.scene.rooms.filter((r) => r.locked);
    }
    const res = generateThreePlanRecommendations(currentBrief, {
      baseSeed: nextSeed,
      lockedRoomsByArchetype: lockedMap,
      previousCards: cards,
      targetArchetype,
      extraNotes: regenPrompt,
    });
    if (!res.cards.length) {
      toast('Gagal menemukan denah valid baru dengan ruang terkunci saat ini.', 'warning');
      return;
    }
    setCards(res.cards);
    const lockedCount = Object.values(lockedMap).reduce((sum, arr) => sum + (arr?.length ?? 0), 0);
    const summary = [
      targetArchetype ? `Ulang ${targetArchetype}` : 'Ulang 3 konsep',
      lockedCount > 0 ? `${lockedCount} ruang dikunci` : '',
      regenPrompt.trim(),
    ]
      .filter(Boolean)
      .join(' · ');
    pushVersionSnapshot(res.brief, res.cards, summary);
    toast(
      targetArchetype
        ? 'Denah berhasil dibuat ulang (ruang terkunci dipertahankan)'
        : 'Ketiga konsep denah diperbarui dengan target perbaikan skor',
      'success',
    );
  };

  const handleRestoreVersion = (entry: PlanVersionEntry) => {
    setCards(entry.cards);
    setActiveVersionId(entry.versionId);
    setStyle(entry.brief.style);
    setPalette(entry.brief.palette);
    setRoofType(entry.brief.roofType);
    setHouseModel(entry.brief.houseModel);
    toast(`Versi V${entry.versionNumber} dikembalikan`, 'info');
  };

  const handleCommitCardTo3D = (card: PlanRecommendationCard) => {
    const chosen = structuredClone(card.scene);
    if (s.houseScene?.meta.rabProjectId) chosen.meta.rabProjectId = s.houseScene.meta.rabProjectId;
    if (s.houseScene?.meta.plannerProjectId) chosen.meta.plannerProjectId = s.houseScene.meta.plannerProjectId;
    if (s.houseScene?.meta.estimationId) chosen.meta.estimationId = s.houseScene.meta.estimationId;
    s.loadHouseScene(chosen, { pushHistory: true, resetCamera: true });
    s.ui({ showHouseWizard: false, startupPrompt: '', activeLevel: 0 });
    toast(`Model 3D "${card.concept.conceptName}" dibangun presisi dari denah terpilih`, 'success');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/65 backdrop-blur-sm">
      <div
        className={`w-full ${stage === 'plans' ? 'max-w-6xl' : 'max-w-2xl'} max-h-[94dvh] flex flex-col rounded-2xl shadow-2xl overflow-hidden`}
        style={{ background: 'var(--bg-panel)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-4 sm:px-5 py-3 shrink-0"
          style={{ borderBottom: '1px solid var(--border)' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles size={17} className="text-emerald-500 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-[13.5px] sm:text-[14.5px] font-bold truncate">
                {stage === 'brief'
                  ? 'Wizard Arsitek Rumah — Input Lahan & Program Ruang'
                  : '3 Rekomendasi Denah 2D Tervalidasi (Pilih Sebelum Bangun 3D)'}
              </h2>
              <div className="text-[11px] truncate" style={{ color: 'var(--text-tertiary)' }}>
                {stage === 'brief'
                  ? `Langkah ${step} dari 3 · Hasil pertama berupa 3 konsep denah 2D berdimensi`
                  : `${currentBrief.landWidthM}×${currentBrief.landDepthM} m (${LOT_SHAPE_LABELS[lotShape]}) · ${floors} Lantai · KDB maks ${kdbPct}%`}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {stage === 'brief' && (
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                onClick={() => {
                  s.ui({ showHouseWizard: false, startupPrompt: '', showImportJson: true });
                }}
              >
                <FileCode2 size={13} /> Impor JSON AI
              </button>
            )}
            {stage === 'plans' && (
              <>
                <button
                  type="button"
                  className="btn btn-sm btn-secondary"
                  onClick={() => setShowHistory((v) => !v)}
                >
                  <History size={13} /> Riwayat ({history.length})
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => setStage('brief')}
                >
                  <ArrowLeft size={13} /> Ubah Input
                </button>
              </>
            )}
            <button
              type="button"
              className="btn btn-icon-sm btn-ghost"
              aria-label="Tutup Wizard Rumah"
              onClick={close}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* STAGE 1: STEPPED BRIEF WIZARD */}
        {stage === 'brief' && (
          <div className="p-4 sm:p-5 overflow-y-auto space-y-4 text-[12px]">
            {/* Progress Stepper */}
            <div className="grid grid-cols-3 gap-2">
              {[
                { n: 1 as const, label: '1. Lahan & Sempadan' },
                { n: 2 as const, label: '2. Ruang & Budget' },
                { n: 3 as const, label: '3. Gaya, Atap & Catatan' },
              ].map((stItem) => (
                <button
                  key={stItem.n}
                  type="button"
                  onClick={() => setStep(stItem.n)}
                  className={`px-2.5 py-2 rounded-xl text-left text-[11.5px] font-semibold transition-all ${step === stItem.n ? 'ring-2 ring-emerald-500' : 'opacity-75'
                    }`}
                  style={{
                    background: step === stItem.n ? 'rgba(16,185,129,0.12)' : 'var(--bg-secondary)',
                    border: '1px solid var(--border)',
                  }}
                >
                  {stItem.label}
                </button>
              ))}
            </div>

            {step === 1 && (
              <div className="space-y-3.5">
                <div>
                  <label htmlFor="wiz-proj-name" className="block font-semibold mb-1">Nama Proyek Rumah</label>
                  <input
                    id="wiz-proj-name"
                    className="input w-full"
                    value={projectName}
                    onChange={(e) => setProjectName(e.target.value)}
                    placeholder="Mis. Rumah Keluarga Bapak Budi"
                  />
                </div>

                <div>
                  <span className="block font-semibold mb-1.5">Preset Cepat Ukuran Kavling Indonesia</span>
                  <div className="flex flex-wrap gap-1.5">
                    {LOT_PRESETS.map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        className={`btn btn-sm ${landWidthM === p.w && landDepthM === p.d && lotShape === p.shape ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => {
                          setLandWidthM(p.w);
                          setLandDepthM(p.d);
                          setLotShape(p.shape);
                          if (p.shape === 'hook') setRoadPosition('hook_kanan');
                        }}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label htmlFor="wiz-land-w" className="block font-semibold mb-1">Lebar Lahan (m)</label>
                    <input
                      id="wiz-land-w"
                      type="number"
                      step={0.5}
                      min={4}
                      max={60}
                      className="input w-full"
                      value={landWidthM}
                      onChange={(e) => setLandWidthM(Number(e.target.value))}
                    />
                  </div>
                  <div>
                    <label htmlFor="wiz-land-d" className="block font-semibold mb-1">Panjang Lahan (m)</label>
                    <input
                      id="wiz-land-d"
                      type="number"
                      step={0.5}
                      min={6}
                      max={80}
                      className="input w-full"
                      value={landDepthM}
                      onChange={(e) => setLandDepthM(Number(e.target.value))}
                    />
                  </div>
                  <div>
                    <label htmlFor="wiz-floors" className="block font-semibold mb-1">Jumlah Lantai</label>
                    <select id="wiz-floors" className="input w-full" value={floors} onChange={(e) => setFloors(Number(e.target.value))}>
                      <option value={1}>1 Lantai</option>
                      <option value={2}>2 Lantai</option>
                      <option value={3}>3 Lantai</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="wiz-compass" className="block font-semibold mb-1">Arah Hadap Rumah</label>
                    <select
                      id="wiz-compass"
                      className="input w-full"
                      value={compassDirection}
                      onChange={(e) => setCompassDirection(e.target.value as CompassDirection)}
                    >
                      {COMPASS_DIRECTIONS.map((dir) => (
                        <option key={dir} value={dir}>Hadap {dir}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="wiz-lot-shape" className="block font-semibold mb-1">Bentuk Lahan</label>
                    <select
                      id="wiz-lot-shape"
                      className="input w-full"
                      value={lotShape}
                      onChange={(e) => setLotShape(e.target.value as LotShape)}
                    >
                      {LOT_SHAPES.map((sh) => (
                        <option key={sh} value={sh}>{LOT_SHAPE_LABELS[sh]}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="wiz-road-pos" className="block font-semibold mb-1">Posisi Jalan Akses</label>
                    <select
                      id="wiz-road-pos"
                      className="input w-full"
                      value={roadPosition}
                      onChange={(e) => setRoadPosition(e.target.value as RoadPosition)}
                    >
                      {ROAD_POSITIONS.map((rp) => (
                        <option key={rp} value={rp}>{ROAD_LABELS[rp]}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Regulasi KDB & Sempadan (Default Bisa Diedit) */}
                <div className="p-3 rounded-xl space-y-2" style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[11.5px]">Aturan KDB & Garis Sempadan (Default Dapat Diedit)</span>
                    <span className="text-[11px] font-semibold text-emerald-500">
                      Lahan {(landWidthM * landDepthM).toFixed(0)} m² · Maks lantai dasar {((landWidthM * landDepthM * kdbPct) / 100).toFixed(1)} m²
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <label htmlFor="wiz-kdb" className="block text-[11px] mb-0.5">Batas KDB (%)</label>
                      <input id="wiz-kdb" type="number" min={30} max={90} className="input w-full" value={kdbPct} onChange={(e) => setKdbPct(Number(e.target.value))} />
                    </div>
                    <div>
                      <label htmlFor="wiz-gsb-front" className="block text-[11px] mb-0.5">GSB Depan (m)</label>
                      <input id="wiz-gsb-front" type="number" step={0.5} min={0} max={12} className="input w-full" value={gsbFrontM} onChange={(e) => setGsbFrontM(Number(e.target.value))} />
                    </div>
                    <div>
                      <label htmlFor="wiz-gsb-side" className="block text-[11px] mb-0.5">Sempadan Samping (m)</label>
                      <input id="wiz-gsb-side" type="number" step={0.5} min={0} max={5} className="input w-full" value={gsbSideM} onChange={(e) => setGsbSideM(Number(e.target.value))} />
                    </div>
                    <div>
                      <label htmlFor="wiz-gsb-back" className="block text-[11px] mb-0.5">Sempadan Belakang (m)</label>
                      <input id="wiz-gsb-back" type="number" step={0.5} min={0} max={8} className="input w-full" value={gsbBackM} onChange={(e) => setGsbBackM(Number(e.target.value))} />
                    </div>
                  </div>
                  {lotValidationError && (
                    <div className="text-[11px] text-amber-500 font-semibold">{lotValidationError}</div>
                  )}
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-3.5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label htmlFor="wiz-occupants" className="block font-semibold mb-1">Jumlah Penghuni</label>
                    <select id="wiz-occupants" className="input w-full" value={occupants} onChange={(e) => setOccupants(Number(e.target.value))}>
                      {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                        <option key={n} value={n}>{n} Orang</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="wiz-beds" className="block font-semibold mb-1">Kamar Tidur</label>
                    <select id="wiz-beds" className="input w-full" value={bedrooms} onChange={(e) => setBedrooms(Number(e.target.value))}>
                      {[1, 2, 3, 4, 5, 6].map((n) => (
                        <option key={n} value={n}>{n} Kamar</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="wiz-baths" className="block font-semibold mb-1">Kamar Mandi</label>
                    <select id="wiz-baths" className="input w-full" value={bathrooms} onChange={(e) => setBathrooms(Number(e.target.value))}>
                      {[1, 2, 3, 4].map((n) => (
                        <option key={n} value={n}>{n} KM</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="wiz-budget" className="block font-semibold mb-1">Budget (Juta Rp)</label>
                    <input
                      id="wiz-budget"
                      type="number"
                      min={0}
                      className="input w-full"
                      value={budgetJuta}
                      onChange={(e) => setBudgetJuta(e.target.value)}
                      placeholder="Mis. 450"
                    />
                  </div>
                </div>

                <div>
                  <span className="block font-semibold mb-1.5">Kebutuhan Ruang Tambahan</span>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {[
                      { label: 'Ruang Tamu', val: hasLiving, set: setHasLiving },
                      { label: 'Ruang Keluarga', val: hasFamily, set: setHasFamily },
                      { label: 'Ruang Makan', val: hasDining, set: setHasDining },
                      { label: 'Dapur', val: hasKitchen, set: setHasKitchen },
                      { label: 'Teras Depan', val: hasTerrace, set: setHasTerrace },
                      { label: 'Carport Mobil', val: hasCarport, set: setHasCarport },
                      { label: 'Ruang Kerja / WFH', val: hasWorkspace, set: setHasWorkspace },
                      { label: 'Area Cuci / Jemur', val: hasLaundry, set: setHasLaundry },
                      { label: 'Gudang', val: hasStorage, set: setHasStorage },
                    ].map((item) => (
                      <label
                        key={item.label}
                        className="flex items-center gap-2 px-2.5 py-2 rounded-xl cursor-pointer"
                        style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}
                      >
                        <input
                          type="checkbox"
                          checked={item.val}
                          onChange={(e) => item.set(e.target.checked)}
                          className="accent-emerald-500"
                        />
                        <span>{item.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-3.5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label htmlFor="wiz-model" className="block font-semibold mb-1">Model Rumah</label>
                    <select id="wiz-model" className="input w-full" value={houseModel} onChange={(e) => setHouseModel(e.target.value as HouseModel)}>
                      {HOUSE_MODELS.map((m) => (
                        <option key={m} value={m}>{MODEL_LABELS[m]}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="wiz-style" className="block font-semibold mb-1">Gaya Arsitektur</label>
                    <select id="wiz-style" className="input w-full" value={style} onChange={(e) => setStyle(e.target.value as ArchFacade['style'])}>
                      <option value="tropis">Tropis Nusantara</option>
                      <option value="minimalis">Minimalis Modern</option>
                      <option value="skandinavia">Skandinavia</option>
                      <option value="industrial">Industrial</option>
                      <option value="klasik_modern">Klasik Modern</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="wiz-roof" className="block font-semibold mb-1">Jenis Atap</label>
                    <select id="wiz-roof" className="input w-full" value={roofType} onChange={(e) => setRoofType(e.target.value as ArchRoofType)}>
                      <option value="limasan">Limasan</option>
                      <option value="pelana">Pelana</option>
                      <option value="sandar">Sandar (Miring 1 Arah)</option>
                      <option value="datar">Dak Beton Datar</option>
                      <option value="perisai">Perisai</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="wiz-finish" className="block font-semibold mb-1">Kelas Finishing</label>
                    <select id="wiz-finish" className="input w-full" value={finishing} onChange={(e) => setFinishing(e.target.value as 'standar' | 'menengah' | 'premium')}>
                      <option value="standar">Standar Hemat</option>
                      <option value="menengah">Menengah</option>
                      <option value="premium">Premium</option>
                    </select>
                  </div>
                </div>

                <div>
                  <span className="block font-semibold mb-1.5">Palet Warna Material</span>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {PALETTE_OPTIONS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setPalette(p.id)}
                        className={`flex items-center gap-2 px-2.5 py-2 rounded-xl text-left transition-all ${palette === p.id ? 'ring-2 ring-emerald-500 font-bold' : ''
                          }`}
                        style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}
                      >
                        <span className="w-4 h-4 rounded-full shrink-0 border border-black/15" style={{ background: p.swatch }} />
                        <span className="truncate text-[11.5px]">{p.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="wiz-notes" className="block font-semibold mb-1">
                    Catatan Bebas / Permintaan Khusus Arsitek
                  </label>
                  <textarea
                    id="wiz-notes"
                    rows={2}
                    className="input w-full"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder='Contoh: "dapur lebih lega, kamar utama tenang di belakang, sirkulasi silang adem"'
                  />
                </div>
              </div>
            )}

            {/* Footer Navigasi Langkah */}
            <div className="flex items-center justify-between pt-3" style={{ borderTop: '1px solid var(--border)' }}>
              <div>
                {step > 1 ? (
                  <button type="button" className="btn btn-secondary" onClick={() => setStep((step - 1) as 1 | 2)}>
                    <ArrowLeft size={14} /> Sebelumnya
                  </button>
                ) : (
                  <button type="button" className="btn btn-ghost" onClick={close}>
                    Batal
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                {step < 3 ? (
                  <button type="button" className="btn btn-primary" onClick={() => setStep((step + 1) as 2 | 3)}>
                    Lanjut <ArrowRight size={14} />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={Boolean(lotValidationError)}
                    onClick={handleGenerateInitialPlans}
                  >
                    <Sparkles size={14} /> Buat 3 Rekomendasi Denah 2D
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* STAGE 2: 3 REKOMENDASI DENAH 2D BERBEDA KONSEP */}
        {stage === 'plans' && (
          <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3 text-[12px]">
            {/* Kontrol Buat Ulang + Instruksi Teks + Ubah Gaya/Warna/Atap */}
            <div
              className="p-3 rounded-xl flex flex-col lg:flex-row lg:items-center gap-2.5"
              style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}
            >
              <div className="flex-1 flex flex-col sm:flex-row gap-2">
                <input
                  aria-label="Instruksi buat ulang denah"
                  className="input flex-1"
                  value={regenPrompt}
                  onChange={(e) => setRegenPrompt(e.target.value)}
                  placeholder='Instruksi perbaikan, misal: "dapur lebih lega" atau "ruang keluarga luas" (kunci ruang yang sudah disukai di bawah)'
                />
                <div className="flex gap-1.5">
                  <select
                    aria-label="Ubah gaya cepat"
                    className="input"
                    value={style}
                    onChange={(e) => setStyle(e.target.value as ArchFacade['style'])}
                  >
                    <option value="tropis">Gaya Tropis</option>
                    <option value="minimalis">Minimalis</option>
                    <option value="skandinavia">Skandinavia</option>
                    <option value="industrial">Industrial</option>
                    <option value="klasik_modern">Klasik Modern</option>
                  </select>
                  <select
                    aria-label="Ubah palet cepat"
                    className="input"
                    value={palette}
                    onChange={(e) => setPalette(e.target.value)}
                  >
                    {PALETTE_OPTIONS.map((p) => (
                      <option key={p.id} value={p.id}>{p.label.split(' ')[0]} ({p.id})</option>
                    ))}
                  </select>
                  <select
                    aria-label="Ubah atap cepat"
                    className="input"
                    value={roofType}
                    onChange={(e) => setRoofType(e.target.value as ArchRoofType)}
                  >
                    <option value="limasan">Atap Limasan</option>
                    <option value="pelana">Atap Pelana</option>
                    <option value="sandar">Atap Sandar</option>
                    <option value="datar">Atap Datar</option>
                  </select>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-secondary shrink-0"
                onClick={() => handleRegenerate(undefined)}
              >
                <RefreshCw size={13} /> Buat Ulang Semua (3 Konsep)
              </button>
            </div>

            {/* Riwayat Versi (Compare & Restore) */}
            {showHistory && history.length > 0 && (
              <div
                className="p-3 rounded-xl space-y-2"
                style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}
              >
                <div className="font-bold text-[11.5px] flex items-center justify-between">
                  <span>Riwayat Versi Denah (Bandingkan & Kembalikan)</span>
                  <span className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                    Klik versi untuk memulihkan ke-3 kartu konsep
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {history.map((ver) => {
                    const avgScore = Math.round(
                      ver.cards.reduce((sSum, c) => sSum + c.validation.scores.total, 0) / Math.max(1, ver.cards.length),
                    );
                    const isCurrent = ver.versionId === activeVersionId;
                    return (
                      <button
                        key={ver.versionId}
                        type="button"
                        onClick={() => handleRestoreVersion(ver)}
                        className={`px-3 py-1.5 rounded-xl text-left text-[11px] flex items-center gap-2 ${isCurrent ? 'ring-2 ring-emerald-500 font-bold' : ''
                          }`}
                        style={{ background: 'var(--bg-panel)', border: '1px solid var(--border)' }}
                      >
                        <RotateCcw size={12} className="text-emerald-500" />
                        <div>
                          <div>V{ver.versionNumber} · Skor rata-rata {avgScore}/100</div>
                          <div className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                            {ver.noteSummary}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Grid 3 Kartu Konsep Denah 2D */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
              {cards.map((card, idx) => {
                const lvIdx = activeCardLevel[card.archetype] ?? 0;
                const svgMarkup = renderConceptCardPlanSvg(card.scene, lvIdx, {
                  courtyardBox: card.courtyardBox,
                  compassLabel: compassDirection,
                  roadPosition,
                });
                const svgDataUri = `data:image/svg+xml;utf8,${encodeURIComponent(svgMarkup)}`;
                const sc = card.validation.scores;
                const mt = card.validation.metrics;
                const lockedCount = card.scene.rooms.filter((r) => r.locked).length;

                return (
                  <div
                    key={card.id}
                    className="rounded-2xl flex flex-col overflow-hidden shadow-md"
                    style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}
                  >
                    {/* Card Header */}
                    <div className="p-3 space-y-1" style={{ borderBottom: '1px solid var(--border)' }}>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600">
                            Konsep {idx + 1}
                          </span>
                          <h3 className="text-[13.5px] font-extrabold mt-1">{card.concept.conceptName}</h3>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-[17px] font-black text-emerald-500">{sc.total}</div>
                          <div className="text-[11px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>
                            SKOR / 100
                          </div>
                        </div>
                      </div>
                      <p className="text-[11px] leading-snug" style={{ color: 'var(--text-secondary)' }}>
                        {card.concept.designRationale}
                      </p>
                    </div>

                    {/* Floor Tabs & 2D Dimensioned Plan */}
                    <div className="p-2.5 space-y-2 bg-white/50">
                      <div className="flex items-center justify-between">
                        <div className="flex gap-1">
                          {card.scene.levels.map((lv) => (
                            <button
                              key={lv.index}
                              type="button"
                              onClick={() => setActiveCardLevel((p) => ({ ...p, [card.archetype]: lv.index }))}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${lvIdx === lv.index ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'
                                }`}
                            >
                              Lt {lv.index + 1}
                            </button>
                          ))}
                        </div>
                        <span className="text-[11px] font-bold text-slate-700">
                          Luas Bangunan {mt.buildingAreaM2.toFixed(1)} m² · KDB {Math.round(mt.kdbRatio * 100)}%
                        </span>
                      </div>
                      <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-50 flex items-center justify-center">
                        <img
                          src={svgDataUri}
                          alt={`Denah 2D ${card.concept.conceptName} Lantai ${lvIdx + 1}`}
                          className="w-full h-auto max-h-64 object-contain"
                        />
                      </div>
                    </div>

                    {/* Rincian Skor, Daftar Ruang (dengan Kunci Ruang), Kelebihan & Kekurangan */}
                    <div className="p-3 space-y-2.5 flex-1 flex flex-col justify-between">
                      <div className="space-y-2.5">
                        {/* Breakdown Skor */}
                        <div className="grid grid-cols-3 gap-1 text-[10px]">
                          {[
                            ['KDB/GSB', sc.kdbSempadan],
                            ['Sirkulasi', sc.sirkulasiPrivasi],
                            ['Cahaya', sc.cahayaVentilasi],
                            ['Proporsi', sc.proporsiRuang],
                            ['Posisi KM', sc.posisiKamarMandi],
                            ['Efisiensi', sc.efisiensiRuang],
                          ].map(([lbl, val]) => (
                            <div
                              key={String(lbl)}
                              className="px-1.5 py-1 rounded-lg flex items-center justify-between"
                              style={{ background: 'var(--bg-panel)' }}
                            >
                              <span style={{ color: 'var(--text-tertiary)' }}>{lbl}</span>
                              <span className="font-bold">{val}</span>
                            </div>
                          ))}
                        </div>

                        {/* Daftar Luas Ruang + Tombol Kunci Ruang */}
                        <div>
                          <div className="flex items-center justify-between text-[11px] font-bold mb-1">
                            <span>Rincian Ruang (Klik gembok untuk kunci)</span>
                            {lockedCount > 0 && (
                              <span className="text-amber-600">{lockedCount} dikunci</span>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                            {card.scene.rooms.map((rm) => {
                              const rArea = mt.roomAreas.find((ra) => ra.id === rm.id)?.areaM2 ?? 0;
                              return (
                                <button
                                  key={rm.id}
                                  type="button"
                                  title={rm.locked ? 'Buka kunci ruang ini' : 'Kunci posisi & ukuran ruang ini saat Buat Ulang'}
                                  onClick={() => toggleLockRoom(card.archetype, rm.id)}
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] transition-all ${rm.locked
                                      ? 'bg-amber-500/20 text-amber-700 font-bold ring-1 ring-amber-500'
                                      : ''
                                    }`}
                                  style={!rm.locked ? { background: 'var(--bg-panel)', border: '1px solid var(--border)' } : undefined}
                                >
                                  {rm.locked ? <Lock size={10} /> : <Unlock size={10} className="opacity-45" />}
                                  <span>L{rm.level + 1} {rm.name}: {rArea.toFixed(1)}m²</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Kelebihan & Kekurangan */}
                        <div className="grid grid-cols-1 gap-1.5 text-[11px]">
                          <div className="p-2 rounded-lg" style={{ background: 'rgba(16,185,129,0.08)' }}>
                            <div className="font-bold text-emerald-600 mb-0.5">+ Kelebihan</div>
                            <ul className="list-disc pl-3.5 space-y-0.5">
                              {card.concept.pros.slice(0, 2).map((pr) => (
                                <li key={pr}>{pr}</li>
                              ))}
                            </ul>
                          </div>
                          <div className="p-2 rounded-lg" style={{ background: 'rgba(245,158,11,0.08)' }}>
                            <div className="font-bold text-amber-600 mb-0.5">− Kekurangan / Trade-off</div>
                            <ul className="list-disc pl-3.5 space-y-0.5">
                              {card.concept.cons.slice(0, 2).map((cn) => (
                                <li key={cn}>{cn}</li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      </div>

                      {/* Card Footer Actions */}
                      <div className="pt-2 flex items-center gap-1.5" style={{ borderTop: '1px solid var(--border)' }}>
                        <button
                          type="button"
                          className="btn btn-sm btn-secondary"
                          title={`Buat ulang konsep ini (fokus perbaiki ${SCORE_DIM_LABELS[sc.lowestDimension] || sc.lowestDimension})`}
                          onClick={() => handleRegenerate(card.archetype)}
                        >
                          <RefreshCw size={12} /> Ulang 1
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-primary flex-1"
                          onClick={() => handleCommitCardTo3D(card)}
                        >
                          <CheckCircle2 size={13} /> Pilih & Bangun 3D
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
