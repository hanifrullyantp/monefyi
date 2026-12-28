import { useCallback, useMemo, useState } from 'react';
import { Activity, AlertTriangle, GitBranch, Layers, ShieldCheck } from 'lucide-react';
import readinessRaw from '@froyek-readiness';
import docsBundleRaw from '@froyek-docs-bundle';
import ReadinessDocViewerModal, { type BundledDocItem } from './ReadinessDocViewerModal';
import { getModuleHistory } from './readinessHistory';
import WorkspaceCockpitTab from './developer-workspace/WorkspaceCockpitTab';
import InteractiveWorkflowMapTab from './developer-workspace/InteractiveWorkflowMapTab';
import DeveloperBacklogTab from './developer-workspace/DeveloperBacklogTab';
import GapTruthMatrixTab from './developer-workspace/GapTruthMatrixTab';
import AgentOpsTab from './developer-workspace/AgentOpsTab';
import ModuleRubricExplorerTab from './developer-workspace/ModuleRubricExplorerTab';
import TrackBCommandCenter from './developer-workspace/TrackBCommandCenter';
import { WORKSPACE_TABS, type WorkspaceTab } from './developer-workspace/workspaceUi';
import {
  BACKLOG_ITEMS,
  GAP_ITEMS,
  WORKSPACE,
  WORKFLOW_EDGES,
  WORKFLOW_NODES,
  WORKFLOW_STAGES,
  computeWorkspaceSnapshot,
} from '../../data/developerWorkspaceData';

export type ModuleStatus = 'SIAP_PAKAI' | 'SIAP_TERBATAS' | 'INDIKATIF_BETA' | 'BELUM_LAYAK';
export type Severity = 'KRITIS' | 'TINGGI' | 'SEDANG' | 'RENDAH';
export type RelationKind = 'flow' | 'sync_2way' | 'feedback' | 'foundation';

export interface ReadinessChangelogEntry {
  date: string;
  moduleCode: string;
  agent: string;
  summary: string;
  scoreAfter: number;
}

export interface ReadinessStageGroup {
  id: string;
  title: string;
  layout: 'grid' | 'banner';
}

export interface ReadinessRelation {
  id: string;
  from: string;
  to: string;
  kind: RelationKind;
  label: string;
  protocol?: string;
  description?: string;
}

export interface ReadinessDocRef {
  path: string;
  title: string;
  category: string;
}

export interface ReadinessModule {
  id: string;
  code: string;
  stageGroup: string;
  name: string;
  shortName: string;
  domainRoute: string;
  repoPaths: string[];
  docPath: string;
  relatedDocs: string[];
  contextualDocs?: ReadinessDocRef[];
  weight: number;
  subScores: {
    stabilitas: number;
    akurasiData: number;
    kelengkapanFitur: number;
    keamananDeploy: number;
    pengujianOtomatis: number;
  };
  rawScore: number;
  score: number;
  targetScore: number;
  status: ModuleStatus;
  capReason: string | null;
  honestSummary: string;
  doneItems: Array<{ id: string; title: string; evidence: string }>;
  remainingItems: Array<{ id: string; severity: Severity; title: string; impact: string; nextAction: string }>;
  agentHistory?: Array<{ date: string; agent: string; summary: string; scoreAfter: number }>;
}

export interface ReadinessLedger {
  schemaVersion: number;
  updatedAt: string;
  updatedBy: string;
  rubricWeights: Record<string, number>;
  stageGroups?: ReadinessStageGroup[];
  relations?: ReadinessRelation[];
  globalDocs?: ReadinessDocRef[];
  changelog?: ReadinessChangelogEntry[];
  overall: {
    score: number;
    rawWeightedScore: number;
    capReason?: string | null;
    targetScore: number;
    verdictCode: string;
    verdictLabel: string;
    honestSummary: string;
    readyToUseNow: string[];
    notReadyYet: string[];
    totalDone: number;
    totalRemaining: number;
    criticalBlockers: number;
  };
  modules: ReadinessModule[];
}

const DATA = readinessRaw as ReadinessLedger;
const DOCS_BUNDLE = docsBundleRaw as { docs: BundledDocItem[] };

export interface AdminHelicopterReadinessTabProps {
  onOpenBackupSettings?: () => void;
  onOpenAiIncidents?: () => void;
  onOpenAiUsage?: () => void;
  initialTab?: WorkspaceTab;
}

const TAB_COUNTS: Record<WorkspaceTab, string | null> = {
  cockpit: null,
  workflow: `${WORKFLOW_STAGES.length} tahap · ${WORKFLOW_NODES.length} node · ${WORKFLOW_EDGES.length} edge`,
  backlog: `${BACKLOG_ITEMS.length} PR`,
  gaps: `${GAP_ITEMS.length} gap`,
  agent_ops: 'Live',
  modules: `${DATA.modules.length} modul`,
  track_b: '4 tampilan',
};

export default function AdminHelicopterReadinessTab({
  onOpenBackupSettings,
  onOpenAiIncidents,
  onOpenAiUsage,
  initialTab = 'track_b',
}: AdminHelicopterReadinessTabProps = {}) {
  const ledger = useMemo<ReadinessLedger>(
    () => ({
      ...DATA,
      changelog: DATA.changelog ?? [],
      modules: DATA.modules.map((m) => ({
        ...m,
        contextualDocs: m.contextualDocs ?? [],
      })),
    }),
    [],
  );

  const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialTab);
  const [selectedModuleCode, setSelectedModuleCode] = useState<string | null>(null);
  const [activeDoc, setActiveDoc] = useState<BundledDocItem | null>(null);

  const snapshot = useMemo(() => computeWorkspaceSnapshot(ledger), [ledger]);
  const module08 = useMemo(() => ledger.modules.find((m) => m.code === '08'), [ledger]);
  const selectedModuleHistory = useMemo(() => {
    const selected = ledger.modules.find((m) => m.code === selectedModuleCode);
    return selected ? getModuleHistory(ledger.changelog ?? [], selected) : [];
  }, [ledger, selectedModuleCode]);

  const docsByPath = useMemo(() => {
    const map = new Map<string, BundledDocItem>();
    for (const d of DOCS_BUNDLE.docs || []) map.set(d.path, d);
    return map;
  }, []);

  const moduleNameLookup = useMemo(() => {
    const map: Record<string, string> = {};
    for (const m of ledger.modules) map[m.id] = `${m.code} · ${m.shortName}`;
    return map;
  }, [ledger]);

  const allDocsRefs = useMemo(() => {
    const seen = new Map<string, { path: string; title: string; category: string; moduleCodes: string[] }>();
    for (const gd of ledger.globalDocs || []) {
      seen.set(gd.path, { ...gd, moduleCodes: [] });
    }
    for (const mod of ledger.modules) {
      const list = mod.contextualDocs?.length
        ? mod.contextualDocs
        : [{ path: mod.docPath, title: `Dokumen Modul ${mod.code}`, category: 'modul' }];
      for (const cd of list) {
        const existing = seen.get(cd.path);
        if (existing) {
          if (!existing.moduleCodes.includes(mod.code)) existing.moduleCodes.push(mod.code);
        } else {
          seen.set(cd.path, { ...cd, moduleCodes: [mod.code] });
        }
      }
    }
    return [...seen.values()];
  }, [ledger]);

  const docsForExplorer = useMemo<BundledDocItem[]>(() => {
    const byPath = new Map<string, BundledDocItem>();
    for (const d of DOCS_BUNDLE.docs || []) byPath.set(d.path, d);
    for (const ref of allDocsRefs) {
      const bundled = byPath.get(ref.path) ?? docsByPath.get(ref.path);
      if (bundled) {
        if (!byPath.has(ref.path)) {
          byPath.set(ref.path, {
            ...bundled,
            title: bundled.title || ref.title,
            category: bundled.category || ref.category,
            moduleIds: bundled.moduleIds?.length ? bundled.moduleIds : ref.moduleCodes,
          });
        }
      } else {
        byPath.set(ref.path, {
          path: ref.path,
          title: ref.title,
          category: ref.category,
          moduleIds: ref.moduleCodes,
          exists: false,
          lineCount: 0,
          sizeBytes: 0,
          content: '',
        });
      }
    }
    return [...byPath.values()];
  }, [allDocsRefs, docsByPath]);

  const openDocument = useCallback(
    (docPath: string, fallbackTitle?: string, fallbackCat = 'dokumen') => {
      const found = docsByPath.get(docPath);
      if (found) {
        setActiveDoc(found);
        return;
      }
      setActiveDoc({
        path: docPath,
        title: fallbackTitle || docPath,
        category: fallbackCat,
        moduleIds: [],
        exists: false,
        lineCount: 0,
        sizeBytes: 0,
        content: `Dokumen \`${docPath}\` belum dibundel atau belum tersedia di branch aktif. Jalankan \`node scripts/sync-readiness.mjs\` setelah menambahkannya.`,
      });
    },
    [docsByPath],
  );

  const openModuleById = useCallback(
    (moduleId: string) => {
      const found = ledger.modules.find((m) => m.id === moduleId);
      if (found) {
        setSelectedModuleCode(found.code);
        setActiveTab('modules');
        setActiveDoc(null);
      }
    },
    [ledger],
  );

  const focusModuleByCode = useCallback(
    (code: string) => {
      const found = ledger.modules.find((m) => m.code === code);
      if (found) {
        setSelectedModuleCode(found.code);
        setActiveTab('modules');
      }
    },
    [ledger],
  );

  return (
    <div className="space-y-4">
      <header hidden={activeTab === 'track_b'} className="rounded-2xl border border-slate-300 bg-gradient-to-br from-slate-950 to-slate-800 p-4 text-white shadow-sm sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-emerald-200">
              <GitBranch className="h-3.5 w-3.5" aria-hidden="true" /> Engineering Workspace · Honest Readiness Command Center
            </p>
            <h1 className="mt-2 text-xl font-black tracking-tight sm:text-2xl">Ruang Kerja Developer Froyek</h1>
            <p className="mt-1 max-w-3xl text-sm leading-relaxed text-slate-200">
              Enam zona kerja dari satu sumber data kanonik: cockpit kesiapan, peta alur interaktif, backlog PR, matriks gap,
              monitor agen AI, dan audit modul + dokumen. Tidak ada angka hiasan — skor modul dan kesiapan sambungan
              ditampilkan terpisah.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <div className="rounded-xl border border-white/15 bg-white/10 px-3 py-2">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-300">Skor {ledger.modules.length} modul</p>
              <p className="text-lg font-black">
                {snapshot.moduleScore}
                <span className="text-xs font-semibold text-slate-300">/100</span>
              </p>
            </div>
            <div className="rounded-xl border border-white/15 bg-white/10 px-3 py-2">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-300">Panah SIAP</p>
              <p className="text-lg font-black">
                {snapshot.integration.siap}
                <span className="text-xs font-semibold text-slate-300">/{snapshot.integration.total}</span>
              </p>
            </div>
            <div className="rounded-xl border border-white/15 bg-white/10 px-3 py-2">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-300">Bottleneck</p>
              <p className="text-lg font-black">{snapshot.bottleneckScore}%</p>
            </div>
            <div className="rounded-xl border border-white/15 bg-white/10 px-3 py-2">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-300">Drift</p>
              <p className="text-lg font-black">{snapshot.driftTotal}</p>
            </div>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-300">
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> Sumber: data/readiness/froyek-readiness.json + data/readiness/froyek-workspace.json
          </span>
          <span className="inline-flex items-center gap-1">
            <Layers className="h-3.5 w-3.5" aria-hidden="true" /> Dataset diperbarui {WORKSPACE.updatedAt} · cek panah terakhir {snapshot.latestArrowCheck}
          </span>
          <span className="inline-flex items-center gap-1">
            <Activity className="h-3.5 w-3.5" aria-hidden="true" /> {snapshot.backlogTotal} PR · {snapshot.gapTotal} gap · {snapshot.driftTotal} drift
          </span>
        </div>
      </header>

      <nav aria-label="Zona Developer Workspace" className="rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
        <div className="flex flex-wrap gap-1.5">
          {WORKSPACE_TABS.map((tab, index) => {
            const active = activeTab === tab.id;
            const count = TAB_COUNTS[tab.id];
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setActiveTab(tab.id)}
                className={`flex min-h-10 items-center gap-1.5 rounded-xl border px-3 py-2 text-left text-xs font-bold transition ${
                  active
                    ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                    : 'border-slate-200 bg-white text-slate-800 hover:border-slate-400 hover:bg-slate-50'
                }`}
              >
                <span className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-black ${active ? 'bg-white/15 text-white' : 'bg-slate-100 text-slate-700'}`}>
                  {index + 1}
                </span>
                <span>
                  {tab.label}
                  {count ? (
                    <span className={`ml-1.5 font-semibold ${active ? 'text-slate-300' : 'text-slate-500'}`}>{count}</span>
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      <div className={activeTab === 'track_b' ? 'min-w-0' : 'rounded-2xl border border-slate-200 bg-[#F8FAF9] p-3 sm:p-4'}>
        {activeTab === 'cockpit' ? (
          <WorkspaceCockpitTab ledger={ledger} onNavigate={setActiveTab} onOpenModule={focusModuleByCode} />
        ) : null}
        {activeTab === 'workflow' ? <InteractiveWorkflowMapTab /> : null}
        {activeTab === 'backlog' ? <DeveloperBacklogTab ledger={ledger} /> : null}
        {activeTab === 'gaps' ? <GapTruthMatrixTab onOpenModule={focusModuleByCode} /> : null}
        {activeTab === 'agent_ops' ? (
          <AgentOpsTab
            module08={module08}
            onOpenDoc={openDocument}
            onOpenBackupSettings={onOpenBackupSettings}
            onOpenAiIncidents={onOpenAiIncidents}
            onOpenAiUsage={onOpenAiUsage}
          />
        ) : null}
        {activeTab === 'modules' ? (
          <ModuleRubricExplorerTab
            ledger={ledger}
            docs={docsForExplorer}
            onOpenDoc={openDocument}
            selectedModuleCode={selectedModuleCode}
            selectedModuleHistory={selectedModuleHistory}
            onSelectModule={setSelectedModuleCode}
          />
        ) : null}
        {activeTab === 'track_b' ? (
          <TrackBCommandCenter ledger={ledger} docs={docsForExplorer} onOpenDoc={openDocument} />
        ) : null}
      </div>

      <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-500">
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Skor kesiapan internal modul dan kesehatan sambungan end-to-end adalah dua ukuran berbeda. Perubahan kode wajib
        tercatat di changelog[] (Zero-Drift Readiness Gate) dan disinkronkan lewat `node scripts/sync-readiness.mjs`.
      </p>

      {activeDoc ? (
        <ReadinessDocViewerModal
          doc={activeDoc}
          moduleNameLookup={moduleNameLookup}
          onSelectModule={openModuleById}
          onClose={() => setActiveDoc(null)}
        />
      ) : null}
    </div>
  );
}
