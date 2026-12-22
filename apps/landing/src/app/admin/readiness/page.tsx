"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  Compass,
  FileText,
  GitBranch,
  History,
  Image as ImageIcon,
  Layers,
  Maximize2,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  X,
} from "lucide-react";
import readinessRaw from "@/data/froyek-readiness.generated.json";
import docsBundleRaw from "@/data/froyek-docs-bundle.generated.json";
import workspaceRaw from "@/data/froyek-workspace.generated.json";
import { ReadinessDocViewerModal, type BundledDocItem } from "@/components/admin/ReadinessDocViewerModal";
import { computeWorkspaceIntegration, type FroyekWorkspace } from "@/lib/readiness/workspaceSummary";
import { getModuleHistory } from "@/lib/readiness/readinessHistory";
import { cn } from "@/lib/utils/cn";

type ModuleStatus = "SIAP_PAKAI" | "SIAP_TERBATAS" | "INDIKATIF_BETA" | "BELUM_LAYAK";
type Severity = "KRITIS" | "TINGGI" | "SEDANG" | "RENDAH";
type RelationKind = "flow" | "sync_2way" | "feedback" | "foundation";
type AdminTab = "overview" | "integration" | "modules" | "changelog" | "blockers" | "architecture" | "docs";

interface ReadinessChangelogEntry {
  date: string;
  moduleCode: string;
  agent: string;
  summary: string;
  scoreAfter: number;
}

interface ReadinessStageGroup {
  id: string;
  title: string;
  layout: "grid" | "banner";
}

interface ReadinessRelation {
  id: string;
  from: string;
  to: string;
  kind: RelationKind;
  label: string;
  protocol?: string;
  description?: string;
}

interface ReadinessDocRef {
  path: string;
  title: string;
  category: string;
}

interface ReadinessModule {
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

interface ReadinessLedger {
  schemaVersion: number;
  updatedAt: string;
  updatedBy: string;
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
const WORKSPACE = workspaceRaw as unknown as FroyekWorkspace;
const WS = computeWorkspaceIntegration(WORKSPACE);

const AUDIT_COMMERCIAL_DOC_PATH = "docs/audit/AUDIT-KESIAPAN-RAB-KOMERSIAL-2026-12-06.md";

const STATUS_STYLE: Record<ModuleStatus, { label: string; badge: string; bar: string; cardBorder: string }> = {
  SIAP_PAKAI: {
    label: "SIAP PAKAI",
    badge: "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800",
    bar: "bg-emerald-600",
    cardBorder: "border-emerald-200 dark:border-emerald-800 hover:border-emerald-400",
  },
  SIAP_TERBATAS: {
    label: "SIAP TERBATAS",
    badge: "bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-800",
    bar: "bg-sky-600",
    cardBorder: "border-sky-200 dark:border-sky-800 hover:border-sky-400",
  },
  INDIKATIF_BETA: {
    label: "INDIKATIF / BETA",
    badge: "bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border-amber-300 dark:border-amber-800",
    bar: "bg-amber-500",
    cardBorder: "border-amber-200 dark:border-amber-800 hover:border-amber-400",
  },
  BELUM_LAYAK: {
    label: "BELUM LAYAK",
    badge: "bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-800",
    bar: "bg-rose-600",
    cardBorder: "border-rose-300 dark:border-rose-800 hover:border-rose-500",
  },
};

const SEVERITY_STYLE: Record<Severity, string> = {
  KRITIS: "bg-rose-600 text-white",
  TINGGI: "bg-amber-500 text-white",
  SEDANG: "bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100",
  RENDAH: "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300",
};

const SEVERITY_RANK: Record<Severity, number> = {
  KRITIS: 0,
  TINGGI: 1,
  SEDANG: 2,
  RENDAH: 3,
};

const REL_STYLE: Record<RelationKind, string> = {
  flow: "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800",
  sync_2way: "bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-800",
  feedback: "bg-violet-50 dark:bg-violet-950/50 text-violet-800 dark:text-violet-300 border-violet-200 dark:border-violet-800",
  foundation: "bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-700",
};

const RUBRIC_LABELS: Array<{ key: keyof ReadinessModule["subScores"]; label: string; weightPct: number }> = [
  { key: "stabilitas", label: "Stabilitas Runtime", weightPct: 25 },
  { key: "akurasiData", label: "Akurasi Data & Logika", weightPct: 25 },
  { key: "kelengkapanFitur", label: "Kelengkapan Alur", weightPct: 20 },
  { key: "keamananDeploy", label: "Keamanan & Deploy", weightPct: 15 },
  { key: "pengujianOtomatis", label: "Pengujian Otomatis", weightPct: 15 },
];

const AGENT_SOP_PROMPT = `WAJIB READ-FIRST & UPDATE-AFTER (AGENTS.md):
1. Sebelum coding: baca data/readiness/froyek-readiness.json + docs/readiness/modules/*.md relevan.
2. Jika membuat fitur baru / relasi baru / dokumen .md baru: tambahkan modul ke modules[] (stageGroup: "extensions" atau relevan), tambahkan edge ke relations[], dan daftarkan di contextualDocs[].
3. Setelah selesai & terverifikasi: update subScores/doneItems/remainingItems secara jujur, lalu jalankan:
   node scripts/sync-readiness.mjs && node scripts/sync-readiness.mjs --check`;

function scoreColor(score: number): string {
  if (score >= 80) return "text-emerald-600 dark:text-emerald-400";
  if (score >= 65) return "text-sky-600 dark:text-sky-400";
  if (score >= 50) return "text-amber-600 dark:text-amber-400";
  return "text-rose-600 dark:text-rose-400";
}

export default function AdminHelicopterReadinessPage() {
  const [activeTab, setActiveTab] = useState<AdminTab>("overview");
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({
    "03-engine-rab-ahsp": true,
    "04-estimator-penawaran": true,
  });
  const [filterMode, setFilterMode] = useState<"all" | "critical" | "needs_work" | "ready">("all");
  const [blockerSeverity, setBlockerSeverity] = useState<"ALL" | Severity>("ALL");
  const [search, setSearch] = useState("");
  const [docSearch, setDocSearch] = useState("");
  const [changelogModule, setChangelogModule] = useState<string>("ALL");
  const [changelogSearch, setChangelogSearch] = useState("");
  const [drawerModuleId, setDrawerModuleId] = useState<string | null>(null);
  const [showPoster, setShowPoster] = useState(false);
  const [posterZoomOpen, setPosterZoomOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [activeDoc, setActiveDoc] = useState<BundledDocItem | null>(null);

  const docsByPath = useMemo(() => {
    const map = new Map<string, BundledDocItem>();
    for (const d of DOCS_BUNDLE.docs || []) map.set(d.path, d);
    return map;
  }, []);

  const moduleLookup = useMemo(() => {
    const map: Record<string, ReadinessModule> = {};
    for (const m of DATA.modules) map[m.id] = m;
    return map;
  }, []);

  const moduleNameLookup = useMemo(() => {
    const map: Record<string, string> = {};
    for (const m of DATA.modules) map[m.id] = `${m.code} · ${m.shortName}`;
    return map;
  }, []);

  const allBlockers = useMemo(() => {
    const rows: Array<{
      mod: ReadinessModule;
      item: ReadinessModule["remainingItems"][number];
    }> = [];
    for (const mod of DATA.modules) {
      for (const item of mod.remainingItems || []) {
        rows.push({ mod, item });
      }
    }
    rows.sort((a, b) => SEVERITY_RANK[a.item.severity] - SEVERITY_RANK[b.item.severity] || a.mod.code.localeCompare(b.mod.code));
    return rows;
  }, []);

  const allDocs = useMemo(() => {
    const seen = new Map<string, { path: string; title: string; category: string; moduleCodes: string[] }>();
    for (const gd of DATA.globalDocs || []) {
      seen.set(gd.path, { ...gd, moduleCodes: [] });
    }
    for (const mod of DATA.modules) {
      const list = mod.contextualDocs?.length
        ? mod.contextualDocs
        : [{ path: mod.docPath, title: `Dokumen Modul ${mod.code}`, category: "modul" }];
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
  }, []);

  const filteredDocs = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    if (!q) return allDocs;
    return allDocs.filter((d) => `${d.title} ${d.path} ${d.category} ${d.moduleCodes.join(" ")}`.toLowerCase().includes(q));
  }, [allDocs, docSearch]);

  const openDocument = (docPath: string, fallbackTitle?: string, fallbackCat = "dokumen") => {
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
      content: `Dokumen \`${docPath}\` belum dibundel atau belum tersedia di branch aktif.`,
    });
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const focusModule = (id: string) => {
    setActiveTab("modules");
    setFilterMode("all");
    setSearch("");
    setExpandedIds((prev) => ({ ...prev, [id]: true }));
    setTimeout(() => {
      document.getElementById(`landing-readiness-mod-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
  };

  const filteredModules = useMemo(() => {
    const q = search.trim().toLowerCase();
    return DATA.modules.filter((m) => {
      if (filterMode === "critical" && !m.remainingItems.some((r) => r.severity === "KRITIS")) return false;
      if (filterMode === "needs_work" && m.score >= 80) return false;
      if (filterMode === "ready" && m.score < 80) return false;
      if (!q) return true;
      const haystack = `${m.code} ${m.name} ${m.domainRoute} ${m.honestSummary} ${m.remainingItems.map((r) => r.title).join(" ")} ${m.doneItems.map((d) => d.title).join(" ")}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [filterMode, search]);

  const dynamicStageSections = useMemo(() => {
    const baseGroups = [...(DATA.stageGroups || [])];
    const knownIds = new Set(baseGroups.map((g) => g.id));
    for (const m of DATA.modules) {
      if (!knownIds.has(m.stageGroup)) {
        knownIds.add(m.stageGroup);
        baseGroups.push({ id: m.stageGroup, title: `Modul Dinamis (${m.stageGroup})`, layout: "grid" });
      }
    }
    return baseGroups
      .map((g) => ({
        ...g,
        modules: DATA.modules.filter((m) => m.stageGroup === g.id),
      }))
      .filter((g) => g.modules.length > 0);
  }, []);

  const copyAgentSop = async () => {
    try {
      await navigator.clipboard.writeText(AGENT_SOP_PROMPT);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* ignore */
    }
  };

  const rabMod = moduleLookup["03-engine-rab-ahsp"];
  const estMod = moduleLookup["04-estimator-penawaran"];
  const readyModulesCount = DATA.modules.filter((m) => m.score >= 80).length;
  const totalItemsCount = DATA.overall.totalDone + DATA.overall.totalRemaining;
  const completionPct = totalItemsCount > 0 ? Math.round((DATA.overall.totalDone / totalItemsCount) * 100) : 0;

  const changelog = DATA.changelog || [];
  const latestChangelog = changelog.slice(-5).reverse();
  const filteredChangelog = changelog
    .filter((c) => changelogModule === "ALL" || c.moduleCode === changelogModule)
    .filter((c) => {
      const q = changelogSearch.trim().toLowerCase();
      return !q || `${c.date} ${c.moduleCode} ${c.agent} ${c.summary}`.toLowerCase().includes(q);
    })
    .slice()
    .reverse();
  const drawerModule = drawerModuleId ? moduleLookup[drawerModuleId] : undefined;
  const drawerModuleHistory = drawerModule ? getModuleHistory(changelog, drawerModule) : [];

  const tabs: Array<{ id: AdminTab; label: string; count?: number }> = [
    { id: "overview", label: "Ringkasan & Kesiapan Jual" },
    { id: "integration", label: "Kesiapan End-to-End", count: WS.total },
    { id: "modules", label: `Audit ${DATA.modules.length} Modul`, count: DATA.modules.length },
    { id: "changelog", label: "Log Perubahan", count: changelog.length },
    { id: "blockers", label: "Blocker & Roadmap >90", count: allBlockers.length },
    { id: "architecture", label: "Arsitektur & Relasi", count: (DATA.relations || []).length },
    { id: "docs", label: "Pusat Dokumen", count: allDocs.length },
  ];

  return (
    <div className="space-y-5 max-w-6xl mx-auto pb-16">
      {/* 1. Compact Executive Header & KPI Strip */}
      <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950 text-white p-5 sm:p-6 shadow-xl border border-slate-800 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/15 px-3 py-1 text-[11px] font-bold tracking-wide text-emerald-300">
              <Compass className="w-3.5 h-3.5" /> DEVELOPER ADMIN · PANEL KESIAPAN KOMERSIAL &amp; AUDIT JUJUR
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight">{DATA.overall.verdictLabel}</h1>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{DATA.overall.honestSummary}</p>
          </div>

          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openDocument(AUDIT_COMMERCIAL_DOC_PATH, "Audit Kesiapan Komersial RAB & Roadmap >90", "audit")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold transition shadow-sm"
            >
              <FileText className="w-3.5 h-3.5" /> Laporan Audit RAB Komersial
            </button>
            <button
              type="button"
              onClick={copyAgentSop}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-semibold transition"
            >
              <ClipboardCopy className="w-3.5 h-3.5" /> {copied ? "SOP Tersalin ✓" : "Salin SOP Agent"}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="rounded-2xl bg-white/5 border border-white/10 p-3.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Skor Ekosistem Jujur</div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-3xl font-black text-amber-300 tabular-nums">{DATA.overall.score}</span>
              <span className="text-xs font-bold text-slate-400">/100</span>
            </div>
            <div className="text-[11px] text-slate-300 mt-0.5">
              Sebelum cap {DATA.overall.rawWeightedScore}/100 · Target ≥{DATA.overall.targetScore}
            </div>
            {DATA.overall.capReason && (
              <div className="text-[10.5px] text-amber-200/90 mt-1 leading-snug">{DATA.overall.capReason}</div>
            )}
          </div>

          <div className="rounded-2xl bg-white/5 border border-white/10 p-3.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Blocker Kritis Terbuka</div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-3xl font-black text-rose-400 tabular-nums">{DATA.overall.criticalBlockers}</span>
              <span className="text-xs font-bold text-slate-400">item</span>
            </div>
            <div className="text-[11px] text-slate-300 mt-0.5">Cap global: ≥3 KRITIS maks 74 · ≥1 KRITIS maks 79</div>
          </div>

          <div className="rounded-2xl bg-white/5 border border-white/10 p-3.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Modul Siap Pakai (≥80)</div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-3xl font-black text-emerald-300 tabular-nums">{readyModulesCount}</span>
              <span className="text-xs font-bold text-slate-400">/ {DATA.modules.length} modul</span>
            </div>
            <div className="text-[11px] text-slate-300 mt-0.5">{(DATA.relations || []).length} koneksi antar-modul aktif</div>
          </div>

          <div className="rounded-2xl bg-white/5 border border-white/10 p-3.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Progress Item Kerja</div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-3xl font-black text-sky-300 tabular-nums">{completionPct}%</span>
              <span className="text-xs font-bold text-slate-400">selesai</span>
            </div>
            <div className="text-[11px] text-slate-300 mt-0.5">
              {DATA.overall.totalDone} terbukti · {DATA.overall.totalRemaining} tersisa
            </div>
          </div>

          <div className="rounded-2xl bg-white/5 border border-white/10 p-3.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Kesiapan Sambungan End-to-End</div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-3xl font-black text-fuchsia-300 tabular-nums">{WS.siap}/{WS.total}</span>
              <span className="text-xs font-bold text-slate-400">panah SIAP</span>
            </div>
            <div className="text-[11px] text-slate-300 mt-0.5">
              {WS.persentaseSiap}% · Alur terlemah {WS.bottleneckFlow} ({WS.bottleneckScore}%)
            </div>
            <div className="text-[10.5px] text-fuchsia-200/80 mt-1 leading-snug">
              Bukan skor modul · {WS.driftTotal} drift deploy · {WS.gapTotal} gap
            </div>
          </div>
        </div>

        <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <span>
            Update Terakhir: <strong className="text-slate-200">{new Date(DATA.updatedAt).toLocaleString("id-ID")}</strong> oleh{" "}
            <strong className="text-slate-200">{DATA.updatedBy}</strong>
          </span>
          <span className="text-emerald-300/90 font-semibold">Auto-sync AGENTS.md aktif · Anti-penggelembungan skor</span>
        </div>
      </section>

      {/* 2. Segmented Navigation */}
      <nav aria-label="Navigasi Developer Admin" className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-1.5 shadow-xs flex flex-wrap gap-1.5">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "min-h-10 px-4 py-2 rounded-xl text-xs font-extrabold transition flex items-center gap-2",
                active
                  ? "bg-slate-900 dark:bg-emerald-600 text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800",
              )}
            >
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span className={cn("px-2 py-0.5 rounded-full text-[10px] font-black", active ? "bg-white/20 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300")}>
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* TAB 1: OVERVIEW */}
      {activeTab === "overview" && (
        <div className="space-y-5">
          <section className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                  <Target className="w-3.5 h-3.5" /> Evaluasi Kesiapan Jual Fitur RAB &amp; Jalur Menuju &gt;90/100
                </div>
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white mt-0.5">
                  Bisa Dijual Sekarang Sebagai Studio 3D + RAB Indikatif Berbasis Harga Pengguna
                </h2>
              </div>
              <button
                type="button"
                onClick={() => openDocument(AUDIT_COMMERCIAL_DOC_PATH, "Audit Kesiapan Komersial RAB 2026-12-06", "audit")}
                className="px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900 border border-emerald-200 dark:border-emerald-800 text-xs font-extrabold text-emerald-900 dark:text-emerald-300"
              >
                Baca Laporan Lengkap →
              </button>
            </div>

            <div className="grid md:grid-cols-3 gap-3">
              <div className="rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/30 p-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold text-amber-900 dark:text-amber-300">
                  <span>03 · Engine RAB &amp; AHSP</span>
                  <span className="px-2 py-0.5 rounded-full bg-amber-200/80 dark:bg-amber-900 text-[10px]">
                    {rabMod?.capReason ? "CAP BLOCKER" : (rabMod?.status?.replace(/_/g, " ") ?? "BELUM ADA")}
                  </span>
                </div>
                <div className="text-2xl font-black text-amber-900 dark:text-amber-300 tabular-nums">
                  {rabMod?.score ?? "–"}/100 <span className="text-xs font-bold text-amber-700 dark:text-amber-400">(Raw {rabMod?.rawScore ?? "–"})</span>
                </div>
                <p className="text-[11px] text-amber-950/80 dark:text-amber-200/80 leading-relaxed">
                  {rabMod
                    ? `${rabMod.capReason ?? `Status ${rabMod.status}.`} Blocker KRITIS terbuka: ${rabMod.remainingItems.filter((r) => r.severity === "KRITIS").map((r) => r.id).join(", ") || "tidak ada"}.`
                    : "Modul 03 belum ada di ledger kesiapan."}
                </p>
              </div>

              <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30 p-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold text-emerald-900 dark:text-emerald-300">
                  <span>04 · Estimator &amp; Sales</span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-200/80 dark:bg-emerald-900 text-[10px]">
                    {estMod?.status?.replace(/_/g, " ") ?? "BELUM ADA"}
                  </span>
                </div>
                <div className="text-2xl font-black text-emerald-900 dark:text-emerald-300 tabular-nums">
                  {estMod?.score ?? "–"}/100
                </div>
                <p className="text-[11px] text-emerald-950/80 dark:text-emerald-200/80 leading-relaxed">
                  Alur penawaran, PDF, TTD digital, &amp; jembatan RAB → Penawaran lengkap; `04-R2` ditutup (peringatan indikatif &amp; profil komersial tersinkron otomatis).
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
                  <span className="flex items-center gap-1"><TrendingUp className="w-3.5 h-3.5 text-emerald-600" /> Backtest Terukur</span>
                  <span className="px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-[10px]">BELUM T1</span>
                </div>
                <div className="text-2xl font-black text-slate-900 dark:text-white tabular-nums">
                  27,54/100 <span className="text-xs font-bold text-slate-500">(uji n=6)</span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  Median uji 19,14% (subset `rab_ahsp` 10,6%), cakupan P10–P90 50%. Target kontrak: T1 (80, ≤12%), T2 (90, ≤8%), T3 (95, ≤5%).
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-2.5">
              <div className="text-xs font-extrabold text-slate-900 dark:text-white">Langkah Wajib Berdasarkan Blocker KRITIS Terbuka (dihitung dari ledger):</div>
              <div className="grid md:grid-cols-3 gap-2.5 text-xs">
                {allBlockers
                  .filter(({ item }) => item.severity === "KRITIS")
                  .slice(0, 3)
                  .map(({ mod, item }, idx) => (
                    <div key={item.id} className="rounded-xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900 p-3 space-y-1">
                      <div className="font-extrabold text-rose-700 dark:text-rose-400">
                        {idx + 1}. Tuntaskan {item.id} — {mod.code} · {mod.shortName} ({mod.score}/100)
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">{item.nextAction}</p>
                    </div>
                  ))}
              </div>
              <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                Cap otomatis: ≥3 blocker KRITIS maks. 74 · ≥1 blocker KRITIS maks. 79. Daftar ini tidak diketik manual — bersumber dari `remainingItems` severity KRITIS di `data/readiness/froyek-readiness.json`.
              </p>
            </div>
          </section>

          <div className="grid md:grid-cols-2 gap-4 text-xs">
            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900 p-5 space-y-3 shadow-xs">
              <div className="font-extrabold text-sm text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4" /> SUDAH SIAP DIJUAL &amp; DIPAKAI SEKARANG
              </div>
              <ul className="space-y-2 text-slate-700 dark:text-slate-300 leading-relaxed">
                {DATA.overall.readyToUseNow.map((item) => (
                  <li key={item} className="flex gap-2">
                    <span className="text-emerald-600 font-black">✓</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900 p-5 space-y-3 shadow-xs">
              <div className="font-extrabold text-sm text-rose-700 dark:text-rose-400 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4" /> BELUM SIAP / WAJIB REVIEW ESTIMATOR
              </div>
              <ul className="space-y-2 text-slate-700 dark:text-slate-300 leading-relaxed">
                {DATA.overall.notReadyYet.map((item) => (
                  <li key={item} className="flex gap-2">
                    <span className="text-rose-600 font-black">!</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <section className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-extrabold text-base text-slate-900 dark:text-white">Rapor Ringkas {DATA.modules.length} Modul Ekosistem</h2>
              <button
                type="button"
                onClick={() => setActiveTab("modules")}
                className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400 hover:underline"
              >
                Buka Audit Lengkap →
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-left text-xs">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-[10.5px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="py-2.5 pr-3">Modul</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Skor Jujur</th>
                    <th className="py-2.5 px-3">Skor Mentah</th>
                    <th className="py-2.5 px-3">Kritis</th>
                    <th className="py-2.5 px-3">Sisa Blocker</th>
                    <th className="py-2.5 px-3">Progress</th>
                    <th className="py-2.5 pl-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {DATA.modules.map((mod) => {
                    const st = STATUS_STYLE[mod.status];
                    const crit = mod.remainingItems.filter((r) => r.severity === "KRITIS").length;
                    const total = mod.doneItems.length + mod.remainingItems.length;
                    const pct = total > 0 ? Math.round((mod.doneItems.length / total) * 100) : 0;
                    return (
                      <tr
                        key={mod.id}
                        onClick={() => setDrawerModuleId(mod.id)}
                        className="hover:bg-slate-50 dark:hover:bg-slate-950/60 cursor-pointer"
                      >
                        <td className="py-3 pr-3">
                          <div className="font-extrabold text-slate-900 dark:text-white">
                            <span className="font-mono text-slate-400 mr-1.5">{mod.code}</span>
                            {mod.name}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">{mod.domainRoute}</div>
                        </td>
                        <td className="py-3 px-3">
                          <span className={cn("inline-block px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border", st.badge)}>
                            {st.label}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-2 w-36">
                            <span className={cn("font-black text-sm tabular-nums", scoreColor(mod.score))}>{mod.score}</span>
                            <div className="flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div className={cn("h-full rounded-full", st.bar)} style={{ width: `${mod.score}%` }} />
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono font-bold text-slate-700 dark:text-slate-200 tabular-nums">{mod.rawScore}</td>
                        <td className="py-3 px-3">
                          {crit > 0 ? (
                            <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black">{crit} KRITIS</span>
                          ) : (
                            <span className="text-emerald-600 dark:text-emerald-400 font-bold">0</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-slate-700 dark:text-slate-200 font-bold tabular-nums">{mod.remainingItems.length}</td>
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-2 w-28">
                            <div className="flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
                            </div>
                            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 tabular-nums w-9 text-right">{pct}%</span>
                          </div>
                          <div className="text-[10.5px] text-slate-600 dark:text-slate-400 mt-0.5">{mod.doneItems.length} selesai</div>
                        </td>
                        <td className="py-3 pl-3 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDrawerModuleId(mod.id);
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-emerald-400 bg-white dark:bg-slate-900 text-[11px] font-bold text-slate-900 dark:text-white"
                          >
                            Detail →
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-extrabold text-base text-slate-900 dark:text-white">5 Perubahan Terakhir</h2>
              <button
                type="button"
                onClick={() => setActiveTab("changelog")}
                className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400 hover:underline"
              >
                Buka Log Perubahan →
              </button>
            </div>
            {latestChangelog.length === 0 ? (
              <p className="text-xs text-slate-600 dark:text-slate-300">Belum ada catatan perubahan.</p>
            ) : (
              <ul className="space-y-2 text-xs">
                {latestChangelog.map((entry, i) => (
                  <li key={`${entry.date}-${i}`} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-900 dark:text-emerald-200 font-mono">{entry.moduleCode}</span>
                      <span>{entry.date}</span>
                      <span className="text-slate-500">· {entry.agent}</span>
                      <span className="ml-auto font-mono">Skor {entry.scoreAfter}</span>
                    </div>
                    <p className="mt-1 text-slate-800 dark:text-slate-100 leading-relaxed">{entry.summary}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* TAB KESIAPAN END-TO-END (dataset kanonik froyek-workspace.json) */}
      {activeTab === "integration" && (
        <div className="space-y-4">
          <section className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-4">
            <div>
              <div className="text-[11px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                <ArrowLeftRight className="w-3.5 h-3.5" /> Kesiapan Sambungan End-to-End · {WS.total} Panah Antar-Modul
              </div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white mt-0.5">
                {WS.siap}/{WS.total} Panah SIAP ({WS.persentaseSiap}%) — Jangan Disamakan dengan Skor Modul {DATA.overall.score}/100
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mt-1">
                Sumber kanonik: <code className="font-mono">data/readiness/froyek-workspace.json</code> (disinkronkan otomatis oleh{" "}
                <code className="font-mono">scripts/sync-readiness.mjs</code>). Skor {DATA.overall.score}/100 (raw {DATA.overall.rawWeightedScore}) mengukur kesiapan internal tiap modul;
                kesiapan end-to-end mengukur sambungan antar-modul yang terbukti berjalan dengan bukti. Panah dicek terakhir: {WS.latestArrowCheck}.
              </p>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30 p-3.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">SIAP</div>
                <div className="text-2xl font-black text-emerald-900 dark:text-emerald-300 tabular-nums">{WS.siap}</div>
              </div>
              <div className="rounded-2xl border border-sky-200 dark:border-sky-800 bg-sky-50/60 dark:bg-sky-950/30 p-3.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-400">SEBAGIAN</div>
                <div className="text-2xl font-black text-sky-900 dark:text-sky-300 tabular-nums">{WS.sebagian}</div>
              </div>
              <div className="rounded-2xl border border-rose-200 dark:border-rose-800 bg-rose-50/60 dark:bg-rose-950/30 p-3.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400">BELUM / RUSAK</div>
                <div className="text-2xl font-black text-rose-900 dark:text-rose-300 tabular-nums">{WS.belumRusak}</div>
              </div>
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">BELUM DICEK</div>
                <div className="text-2xl font-black text-slate-900 dark:text-white tabular-nums">{WS.belumDicek}</div>
              </div>
            </div>

            <div className="rounded-2xl border border-rose-200 dark:border-rose-900 bg-rose-50/60 dark:bg-rose-950/30 p-3.5 text-xs">
              <div className="font-extrabold text-rose-800 dark:text-rose-300">
                Alur Terlemah: {WS.bottleneckFlow} · {WS.bottleneckTitle} — {WS.bottleneckScore}% SIAP
              </div>
              <div className="text-[11px] text-rose-900/80 dark:text-rose-200/80 mt-1">
                {WS.driftTotal} drift deploy ({WS.driftCritical} KRITIS) · {WS.gapTotal} gap ({WS.gapCritical} KRITIS) · {WS.backlogTotal} backlog pengembangan
              </div>
            </div>
          </section>

          <section className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-3">
            <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">Kesiapan per Alur (A–E)</h3>
            <div className="grid md:grid-cols-2 gap-3">
              {WS.byFlow.map((flow) => (
                <div key={flow.flow} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5 space-y-2">
                  <div className="flex items-baseline justify-between gap-2 text-xs font-extrabold text-slate-900 dark:text-white">
                    <span>{flow.title}</span>
                    <span className="tabular-nums shrink-0">{flow.persentaseSiap}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full rounded-full bg-emerald-500" style={{ width: `${flow.persentaseSiap}%` }} />
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300">
                    {flow.siap}/{flow.total} SIAP · {flow.sebagian} sebagian · {flow.belumRusak} belum/rusak · {flow.belumDicek} belum dicek
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-3">
            <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">Matriks Siap Dipakai Sekarang ({WS.readyNowTotal} skenario)</h3>
            <div className="space-y-2 text-xs">
              {WS.readyNow.map((row) => (
                <div key={row.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3">
                  <div className="flex flex-wrap items-center gap-2 font-bold text-slate-900 dark:text-white">
                    <span>{row.skenario}</span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-[10px] font-mono">{row.verdictLabel}</span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">{row.alasan}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-2 text-[11px] text-slate-600 dark:text-slate-300">
            <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">Catatan Jujur</h3>
            <p>
              Angka di tab ini dihitung langsung dari dataset kanonik saat build/sync — tidak ada angka yang diketik manual di halaman. Panah yang belum terbukti SIAP tetap
              dihitung apa adanya (termasuk BELUM_DICEK).
            </p>
          </section>
        </div>
      )}

      {/* TAB LOG PERUBAHAN */}
      {activeTab === "changelog" && (
        <div className="space-y-4">
          <section className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-extrabold text-base text-slate-900 dark:text-white">Log Perubahan ({changelog.length})</h2>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={changelogModule}
                  onChange={(e) => setChangelogModule(e.target.value)}
                  className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-slate-900 dark:text-white"
                  aria-label="Filter modul log perubahan"
                >
                  <option value="ALL">Semua Modul</option>
                  {DATA.modules.map((m) => (
                    <option key={m.id} value={m.code}>{m.code} · {m.shortName}</option>
                  ))}
                </select>
                <input
                  value={changelogSearch}
                  onChange={(e) => setChangelogSearch(e.target.value)}
                  placeholder="Cari perubahan..."
                  className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs w-56 outline-none focus:border-emerald-500"
                  aria-label="Cari log perubahan"
                />
              </div>
            </div>
            {filteredChangelog.length === 0 ? (
              <p className="text-xs text-slate-600 dark:text-slate-300">Tidak ada perubahan yang cocok.</p>
            ) : (
              <ul className="space-y-2 text-xs">
                {filteredChangelog.map((entry, i) => (
                  <li key={`${entry.date}-${entry.moduleCode}-${i}`} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-900 dark:text-emerald-200 font-mono">{entry.moduleCode}</span>
                      <span>{entry.date}</span>
                      <span className="text-slate-500">· {entry.agent}</span>
                      <span className="ml-auto font-mono">Skor {entry.scoreAfter}</span>
                    </div>
                    <p className="mt-1 text-slate-800 dark:text-slate-100 leading-relaxed">{entry.summary}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: DEEP-DIVE 7 MODULES */}
      {activeTab === "modules" && (
        <div className="space-y-4">
          <section className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: "all" as const, label: `Semua Bagian (${DATA.modules.length})` },
                { id: "critical" as const, label: "Ada Blocker Kritis" },
                { id: "needs_work" as const, label: "Skor < 80" },
                { id: "ready" as const, label: "Siap Pakai (≥ 80)" },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilterMode(f.id)}
                  className={cn(
                    "min-h-10 px-3.5 rounded-full text-xs font-bold border transition",
                    filterMode === f.id
                      ? "bg-slate-900 dark:bg-emerald-600 text-white border-slate-900 dark:border-emerald-600"
                      : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50",
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari temuan, modul, file, doc..."
                  className="h-10 pl-8 pr-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs w-60 outline-none focus:border-emerald-500"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  const next: Record<string, boolean> = {};
                  for (const m of DATA.modules) next[m.id] = true;
                  setExpandedIds(next);
                }}
                className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white"
              >
                Expand Semua
              </button>
              <button
                type="button"
                onClick={() => setExpandedIds({})}
                className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold text-slate-500"
              >
                Tutup Semua
              </button>
            </div>
          </section>

          <section className="space-y-3">
            {filteredModules.map((mod) => {
              const open = Boolean(expandedIds[mod.id]);
              const st = STATUS_STYLE[mod.status];
              const criticalCount = mod.remainingItems.filter((r) => r.severity === "KRITIS").length;
              const incomingRels = (DATA.relations || []).filter((r) => r.to === mod.id);
              const outgoingRels = (DATA.relations || []).filter((r) => r.from === mod.id);
              const contextDocs = mod.contextualDocs?.length
                ? mod.contextualDocs
                : [{ path: mod.docPath, title: `Dokumen Modul ${mod.code}`, category: "modul" }];

              return (
                <div
                  key={mod.id}
                  id={`landing-readiness-mod-${mod.id}`}
                  className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => toggleExpand(mod.id)}
                    className="w-full text-left p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-[11px] font-black">
                          {mod.code}
                        </span>
                        <h3 className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-white">{mod.name}</h3>
                        <span className={cn("px-2.5 py-0.5 rounded-full text-[10.5px] font-extrabold border", st.badge)}>
                          {st.label}
                        </span>
                        {criticalCount > 0 && (
                          <span className="px-2 py-0.5 rounded-full text-[10.5px] font-extrabold bg-rose-600 text-white">
                            {criticalCount} BLOCKER KRITIS
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="font-mono">{mod.domainRoute}</span>
                        <span>• Bobot {Math.round(mod.weight * 100)}%</span>
                        <span>• ✅ {mod.doneItems.length} selesai</span>
                        <span>• ⚠️ {mod.remainingItems.length} belum selesai</span>
                        <span>• 📄 {contextDocs.length} dokumen</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 shrink-0">
                      <div className="text-right w-32">
                        <div className="flex items-baseline justify-end gap-1">
                          <span className={cn("text-2xl font-black tabular-nums", scoreColor(mod.score))}>{mod.score}</span>
                          <span className="text-xs text-slate-400 font-bold">/100</span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden mt-1">
                          <div className={cn("h-full rounded-full", st.bar)} style={{ width: `${mod.score}%` }} />
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5">Target {mod.targetScore}/100</div>
                      </div>
                      <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300">
                        {open ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                      </div>
                    </div>
                  </button>

                  {open && (
                    <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 p-4 sm:p-6 space-y-5">
                      {mod.capReason && (
                        <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-rose-900 dark:text-rose-200">
                          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                          <div>
                            <strong>Pembatasan Skor Jujur Aktif:</strong> {mod.capReason} (Skor rubrik mentah: {mod.rawScore}/100).
                          </div>
                        </div>
                      )}

                      <div className="grid lg:grid-cols-5 gap-4">
                        <div className="lg:col-span-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                          <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5 text-emerald-500" /> Analisa Jujur Kelayakan Bagian Ini
                          </div>
                          <p className="text-xs sm:text-[13px] text-slate-800 dark:text-slate-200 leading-relaxed">{mod.honestSummary}</p>

                          {(incomingRels.length > 0 || outgoingRels.length > 0) && (
                            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-[11px]">
                              <div className="font-bold text-slate-500 flex items-center gap-1.5">
                                <GitBranch className="w-3.5 h-3.5 text-emerald-500" /> Hubungan dengan Modul Lain:
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {outgoingRels.map((r) => (
                                  <button
                                    key={r.id}
                                    type="button"
                                    onClick={() => focusModule(r.to)}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-300 font-semibold"
                                  >
                                    {r.kind === "sync_2way" ? "⇄" : "→"} Ke {moduleLookup[r.to]?.code} {moduleLookup[r.to]?.shortName} ({r.label})
                                  </button>
                                ))}
                                {incomingRels.map((r) => (
                                  <button
                                    key={r.id}
                                    type="button"
                                    onClick={() => focusModule(r.from)}
                                    className="px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 border border-sky-200 dark:border-sky-800 text-sky-900 dark:text-sky-300 font-semibold"
                                  >
                                    {r.kind === "feedback" ? "↻" : "←"} Dari {moduleLookup[r.from]?.code} {moduleLookup[r.from]?.shortName} ({r.label})
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          <div className="pt-1 text-[11px] text-slate-500 flex flex-wrap gap-1.5">
                            <span className="font-bold text-slate-700 dark:text-slate-300">Lokasi kode:</span>
                            {mod.repoPaths.map((p) => (
                              <code key={p} className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono">
                                {p}
                              </code>
                            ))}
                          </div>
                        </div>

                        <div className="lg:col-span-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                          <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                            5 Dimensi Rubrik (Raw {mod.rawScore}/100)
                          </div>
                          {RUBRIC_LABELS.map((r) => {
                            const val = mod.subScores[r.key];
                            return (
                              <div key={r.key} className="space-y-1 text-xs">
                                <div className="flex justify-between">
                                  <span className="text-slate-600 dark:text-slate-400 font-medium">
                                    {r.label} ({r.weightPct}%)
                                  </span>
                                  <span className={cn("font-extrabold tabular-nums", scoreColor(val))}>{val}/100</span>
                                </div>
                                <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                  <div
                                    className={cn("h-full rounded-full", val >= 80 ? "bg-emerald-500" : val >= 60 ? "bg-sky-500" : "bg-amber-500")}
                                    style={{ width: `${val}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div className="grid lg:grid-cols-2 gap-4">
                        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900 p-4 space-y-3">
                          <div className="text-xs font-extrabold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                            <CheckCircle2 className="w-4 h-4" /> SUDAH SELESAI &amp; TERBUKTI ({mod.doneItems.length})
                          </div>
                          <div className="space-y-2.5">
                            {mod.doneItems.map((d) => (
                              <div key={d.id} className="rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900 p-3 text-xs space-y-1">
                                <div className="font-bold text-slate-900 dark:text-white">
                                  <span className="font-mono text-emerald-700 dark:text-emerald-400 mr-1.5">[{d.id}]</span>
                                  {d.title}
                                </div>
                                <div className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">Bukti: {d.evidence}</div>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900 p-4 space-y-3">
                          <div className="text-xs font-extrabold text-rose-700 dark:text-rose-400 flex items-center gap-1.5">
                            <AlertTriangle className="w-4 h-4" /> BELUM SELESAI / BLOCKER ({mod.remainingItems.length})
                          </div>
                          {mod.remainingItems.length === 0 ? (
                            <p className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">Tidak ada blocker terbuka pada modul ini.</p>
                          ) : (
                            <div className="space-y-2.5">
                              {mod.remainingItems.map((r) => (
                                <div key={r.id} className="rounded-xl bg-rose-50/40 dark:bg-rose-950/30 border border-rose-100 dark:border-rose-900 p-3 text-xs space-y-1.5">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className={cn("px-2 py-0.5 rounded-full text-[10px] font-black", SEVERITY_STYLE[r.severity])}>
                                      {r.severity}
                                    </span>
                                    <span className="font-mono text-[11px] text-slate-500">{r.id}</span>
                                    <span className="font-bold text-slate-900 dark:text-white">{r.title}</span>
                                  </div>
                                  <div className="text-[11px] text-rose-900/80 dark:text-rose-200/90">
                                    <strong>Dampak:</strong> {r.impact}
                                  </div>
                                  <div className="text-[11px] text-slate-700 dark:text-slate-300">
                                    <strong>Langkah Penutup:</strong> {r.nextAction}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 grid lg:grid-cols-2 gap-4 text-xs">
                        <div className="space-y-2.5">
                          <div className="font-extrabold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                            <FileText className="w-3.5 h-3.5 text-emerald-500" /> Dokumen Kontekstual Bagian Ini
                          </div>
                          <div className="grid sm:grid-cols-2 gap-2">
                            {contextDocs.map((cd) => {
                              const bundled = docsByPath.get(cd.path);
                              return (
                                <button
                                  key={cd.path}
                                  type="button"
                                  onClick={() => openDocument(cd.path, cd.title, cd.category)}
                                  className="text-left rounded-xl border border-slate-200 dark:border-slate-700 hover:border-emerald-500 bg-slate-50 dark:bg-slate-950/60 p-3 transition group"
                                >
                                  <div className="flex items-center justify-between gap-1.5">
                                    <span className="px-2 py-0.5 rounded-full text-[9.5px] font-black uppercase bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300">
                                      {cd.category}
                                    </span>
                                    <span className="text-[10px] text-slate-400 group-hover:text-emerald-500 font-semibold">
                                      {bundled?.exists ? `${bundled.lineCount} baris → Baca` : "Info →"}
                                    </span>
                                  </div>
                                  <div className="mt-1.5 font-bold text-slate-900 dark:text-white line-clamp-2">{cd.title}</div>
                                  <div className="mt-0.5 text-[10.5px] font-mono text-slate-500 truncate">{cd.path}</div>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="space-y-2">
                          <div className="font-extrabold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                            <History className="w-3.5 h-3.5 text-emerald-500" /> Riwayat Update Agent
                          </div>
                          <div className="space-y-1.5">
                            {getModuleHistory(changelog, mod).map((h, i) => (
                              <div key={i} className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3 py-2">
                                <div className="flex items-center justify-between font-bold text-slate-900 dark:text-white">
                                  <span>{h.agent}</span>
                                  <span className="text-[11px] text-emerald-600 dark:text-emerald-400">
                                    {h.date} · Skor: {h.scoreAfter}/100
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">{h.summary}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        </div>
      )}

      {/* TAB 3: PRIORITIZED BLOCKERS */}
      {activeTab === "blockers" && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(["ALL", "KRITIS", "TINGGI", "SEDANG", "RENDAH"] as const).map((sev) => (
                <button
                  key={sev}
                  type="button"
                  onClick={() => setBlockerSeverity(sev)}
                  className={cn(
                    "min-h-9 px-3.5 rounded-full text-xs font-extrabold border transition",
                    blockerSeverity === sev
                      ? "bg-slate-900 dark:bg-emerald-600 text-white border-slate-900 dark:border-emerald-600"
                      : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800",
                  )}
                >
                  {sev === "ALL"
                    ? `Semua (${allBlockers.length})`
                    : `${sev} (${allBlockers.filter((b) => b.item.severity === sev).length})`}
                </button>
              ))}
            </div>
            <div className="text-xs text-slate-500 font-semibold">
              Menutup item <strong className="text-rose-600 dark:text-rose-400">KRITIS</strong> melepas pembatasan cap 52 &amp; 74 secara otomatis di `sync-readiness`.
            </div>
          </div>

          <div className="space-y-2.5">
            {allBlockers
              .filter((b) => blockerSeverity === "ALL" || b.item.severity === blockerSeverity)
              .map(({ mod, item }) => (
                <div
                  key={`${mod.id}-${item.id}`}
                  className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-xs flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                >
                  <div className="space-y-1.5 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={cn("px-2 py-0.5 rounded-full text-[10px] font-black", SEVERITY_STYLE[item.severity])}>
                        {item.severity}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-[10.5px] font-black">
                        {mod.code} · {mod.shortName}
                      </span>
                      <span className="font-mono text-slate-500">{item.id}</span>
                      <span className="font-extrabold text-slate-900 dark:text-white text-sm">{item.title}</span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300">
                      <strong className="text-rose-700 dark:text-rose-400">Dampak:</strong> {item.impact}
                    </p>
                    <p className="text-slate-700 dark:text-slate-300">
                      <strong className="text-emerald-700 dark:text-emerald-400">Langkah Penutup:</strong> {item.nextAction}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => focusModule(mod.id)}
                    className="shrink-0 self-start px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:border-emerald-400 text-xs font-bold text-slate-900 dark:text-white"
                  >
                    Buka Modul {mod.code} →
                  </button>
                </div>
              ))}
          </div>
        </section>
      )}

      {/* TAB 4: ARCHITECTURE & RELATIONS */}
      {activeTab === "architecture" && (
        <section className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-extrabold text-base text-slate-900 dark:text-white">Peta Alur Kerja Dinamis (Klik Bagian atau Relasi)</h2>
              <p className="text-xs text-slate-500">
                Terdiri dari {DATA.modules.length} modul aktif dan {(DATA.relations || []).length} koneksi tersinkronisasi dari `froyek-readiness.json`.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowPoster((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100"
              >
                <ImageIcon className="w-3.5 h-3.5 text-emerald-500" /> {showPoster ? "Sembunyikan Poster SVG" : "Lihat Poster SVG Auto-Sync"}
              </button>
              <button
                type="button"
                onClick={() => setPosterZoomOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-bold text-white"
              >
                <Maximize2 className="w-3.5 h-3.5" /> Perbesar Poster
              </button>
            </div>
          </div>

          <div className="space-y-4 rounded-2xl bg-slate-50 dark:bg-slate-950/70 p-4 border border-slate-200 dark:border-slate-800">
            {dynamicStageSections.map((group) => (
              <div key={group.id} className="space-y-2">
                <div className="text-[11px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-emerald-500" /> {group.title}
                </div>

                {group.layout === "banner" ? (
                  <div className="space-y-2">
                    {group.modules.map((mod) => (
                      <button
                        key={mod.id}
                        type="button"
                        onClick={() => focusModule(mod.id)}
                        className={cn(
                          "w-full text-left rounded-2xl bg-slate-900 text-white p-4 border-2 transition-all",
                          mod.score >= 80 ? "border-emerald-500" : "border-amber-500/70 hover:border-amber-400",
                        )}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                              {mod.code} · {mod.domainRoute}
                            </span>
                            <div className="font-extrabold text-sm text-white">{mod.name}</div>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className={cn("px-2.5 py-0.5 rounded-full text-[10.5px] font-extrabold border", STATUS_STYLE[mod.status].badge)}>
                              {STATUS_STYLE[mod.status].label}
                            </span>
                            <span className="text-xl font-black text-amber-300 tabular-nums">{mod.score}/100</span>
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div
                    className={cn(
                      "grid grid-cols-1 gap-3",
                      group.modules.length === 1
                        ? "md:grid-cols-1"
                        : group.modules.length === 2
                          ? "md:grid-cols-2"
                          : group.modules.length >= 4
                            ? "md:grid-cols-2 xl:grid-cols-4"
                            : "md:grid-cols-3",
                    )}
                  >
                    {group.modules.map((mod) => {
                      const st = STATUS_STYLE[mod.status];
                      const crit = mod.remainingItems.filter((r) => r.severity === "KRITIS").length;
                      const modRels = (DATA.relations || []).filter((r) => r.from === mod.id || r.to === mod.id);
                      return (
                        <button
                          key={mod.id}
                          type="button"
                          onClick={() => focusModule(mod.id)}
                          className={cn("w-full text-left rounded-2xl bg-white dark:bg-slate-900 p-3.5 border-2 transition-all shadow-xs", st.cardBorder)}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-black text-slate-400">BAGIAN {mod.code}</span>
                            <span className={cn("px-2 py-0.5 rounded-full text-[10px] font-extrabold border", st.badge)}>
                              {st.label}
                            </span>
                          </div>
                          <div className="mt-1 font-extrabold text-sm text-slate-900 dark:text-white">{mod.shortName}</div>
                          <div className="text-[11px] text-slate-500 truncate">{mod.domainRoute}</div>
                          <div className="mt-2.5 flex items-baseline justify-between">
                            <span className={cn("text-2xl font-black tabular-nums", scoreColor(mod.score))}>
                              {mod.score}
                              <span className="text-xs text-slate-400 font-bold">/100</span>
                            </span>
                            <span className="text-[11px] font-semibold text-slate-500">
                              {crit > 0 ? <span className="text-rose-500 font-extrabold">{crit} KRITIS</span> : "0 Kritis"} · {modRels.length} relasi
                            </span>
                          </div>
                          <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div className={cn("h-full rounded-full", st.bar)} style={{ width: `${mod.score}%` }} />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}

            {(DATA.relations || []).length > 0 && (
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="text-[11px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <GitBranch className="w-3.5 h-3.5 text-emerald-500" /> Jaringan Hubungan Aktif ({(DATA.relations || []).length} Koneksi)
                </div>
                <div className="flex flex-wrap gap-2">
                  {(DATA.relations || []).map((rel) => {
                    const fromMod = moduleLookup[rel.from];
                    const toMod = moduleLookup[rel.to];
                    return (
                      <div
                        key={rel.id}
                        className={cn("inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px]", REL_STYLE[rel.kind] || REL_STYLE.flow)}
                        title={rel.description || rel.protocol}
                      >
                        <button type="button" onClick={() => focusModule(rel.from)} className="font-extrabold hover:underline">
                          {fromMod?.code || rel.from}
                        </button>
                        {rel.kind === "sync_2way" ? (
                          <ArrowLeftRight className="w-3 h-3 shrink-0" />
                        ) : rel.kind === "feedback" ? (
                          <RotateCcw className="w-3 h-3 shrink-0" />
                        ) : (
                          <ArrowRight className="w-3 h-3 shrink-0" />
                        )}
                        <button type="button" onClick={() => focusModule(rel.to)} className="font-extrabold hover:underline">
                          {toMod?.code || rel.to}
                        </button>
                        <span className="opacity-75">· {rel.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {showPoster && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#F8FAF9] overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/alur-kerja-froyek.svg"
                alt="Diagram Alur Kerja Menyeluruh Froyek.com"
                className="w-full h-auto block cursor-zoom-in"
                onClick={() => setPosterZoomOpen(true)}
              />
            </div>
          )}
        </section>
      )}

      {/* TAB 5: ALL CONTEXTUAL & AUDIT DOCUMENTS */}
      {activeTab === "docs" && (
        <section className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-extrabold text-base text-slate-900 dark:text-white flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-emerald-500" /> Pusat Dokumen, Audit &amp; Arsitektur ({allDocs.length})
              </h2>
              <p className="text-xs text-slate-500">
                Seluruh dokumen audit, spesifikasi modul, &amp; panduan agent terbaca langsung di UI admin.
              </p>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
              <input
                value={docSearch}
                onChange={(e) => setDocSearch(e.target.value)}
                placeholder="Cari dokumen / kategori..."
                className="h-10 pl-8 pr-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs w-64 outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredDocs.map((d) => {
              const bundled = docsByPath.get(d.path);
              return (
                <button
                  key={d.path}
                  type="button"
                  onClick={() => openDocument(d.path, d.title, d.category)}
                  className="text-left rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-emerald-400 bg-slate-50 dark:bg-slate-950/60 p-4 transition group flex flex-col justify-between gap-2"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded-full text-[9.5px] font-black uppercase bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300">
                        {d.category}
                      </span>
                      <span className="text-[10.5px] text-slate-400 group-hover:text-emerald-500 font-semibold">
                        {bundled?.exists ? `${bundled.lineCount} baris → Baca` : "Info →"}
                      </span>
                    </div>
                    <div className="font-extrabold text-xs text-slate-900 dark:text-white line-clamp-2">{d.title}</div>
                  </div>
                  <div className="space-y-1">
                    <div className="text-[10.5px] font-mono text-slate-500 truncate">{d.path}</div>
                    {d.moduleCodes.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {d.moduleCodes.map((c) => (
                          <span key={c} className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[9.5px] font-bold">
                            Modul {c}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {drawerModule && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={() => setDrawerModuleId(null)}>
          <aside
            role="dialog"
            aria-label={`Detail modul ${drawerModule.name}`}
            onClick={(e) => e.stopPropagation()}
            className="h-full w-full max-w-md bg-white dark:bg-slate-900 shadow-2xl overflow-y-auto"
          >
            <div className="sticky top-0 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-5 py-4 flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-mono text-slate-500">{drawerModule.code} · {drawerModule.domainRoute}</div>
                <h3 className="font-extrabold text-base text-slate-900 dark:text-white leading-snug">{drawerModule.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setDrawerModuleId(null)}
                className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                aria-label="Tutup detail modul"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className={cn("inline-block px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border", STATUS_STYLE[drawerModule.status].badge)}>
                  {STATUS_STYLE[drawerModule.status].label}
                </span>
                <span className={cn("font-black text-sm tabular-nums", scoreColor(drawerModule.score))}>{drawerModule.score}/100</span>
                <span className="text-slate-600 dark:text-slate-300">Mentah {drawerModule.rawScore} · Target {drawerModule.targetScore}</span>
              </div>
              {drawerModule.capReason && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900 leading-relaxed">
                  {drawerModule.capReason}
                </div>
              )}
              <p className="text-slate-700 dark:text-slate-200 leading-relaxed">{drawerModule.honestSummary}</p>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-2.5 text-center">
                  <div className="font-black text-base text-slate-900 dark:text-white">{drawerModule.doneItems.length}</div>
                  <div className="text-[10.5px] text-slate-600 dark:text-slate-400">Selesai</div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-2.5 text-center">
                  <div className="font-black text-base text-slate-900 dark:text-white">{drawerModule.remainingItems.length}</div>
                  <div className="text-[10.5px] text-slate-600 dark:text-slate-400">Sisa</div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-2.5 text-center">
                  <div className="font-black text-base text-rose-600 dark:text-rose-400">
                    {drawerModule.remainingItems.filter((r) => r.severity === "KRITIS").length}
                  </div>
                  <div className="text-[10.5px] text-slate-600 dark:text-slate-400">Kritis</div>
                </div>
              </div>

              <div>
                <h4 className="font-extrabold text-slate-800 dark:text-slate-100 mb-1.5">Sub-skor</h4>
                <div className="space-y-1.5">
                  {Object.entries(drawerModule.subScores).map(([k, v]) => (
                    <div key={k} className="flex items-center gap-2">
                      <span className="w-36 truncate text-slate-600 dark:text-slate-300">{k}</span>
                      <div className="flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(100, Math.max(0, v))}%` }} />
                      </div>
                      <span className="w-8 text-right font-bold tabular-nums text-slate-700 dark:text-slate-200">{v}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h4 className="font-extrabold text-slate-800 dark:text-slate-100 mb-1.5">Sisa pekerjaan ({drawerModule.remainingItems.length})</h4>
                <ul className="space-y-1.5">
                  {drawerModule.remainingItems.map((r, i) => (
                    <li key={`${r.id}-${i}`} className="rounded-lg border border-slate-200 dark:border-slate-800 p-2 text-slate-700 dark:text-slate-200 leading-relaxed">
                      <span className={cn(
                        "mr-1.5 px-1.5 py-0.5 rounded text-[9.5px] font-black",
                        r.severity === "KRITIS" ? "bg-rose-600 text-white" : "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200",
                      )}>{r.severity}</span>
                      {r.title}
                      {r.impact && <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">Dampak: {r.impact}</div>}
                    </li>
                  ))}
                </ul>
              </div>

              {drawerModuleHistory.length > 0 && (
                <div>
                  <h4 className="font-extrabold text-slate-800 dark:text-slate-100 mb-1.5">
                    Riwayat Agent ({drawerModuleHistory.length})
                  </h4>
                  <ul className="space-y-1.5">
                    {drawerModuleHistory.slice(0, 10).map((h, i) => (
                      <li key={`${h.date}-${i}`} className="rounded-lg border border-slate-200 dark:border-slate-800 p-2 text-slate-700 dark:text-slate-200 leading-relaxed">
                        <div className="text-[10.5px] font-bold text-slate-500">{h.date} · {h.agent} · Skor {h.scoreAfter}</div>
                        <div className="mt-0.5">{h.summary}</div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setDrawerModuleId(null);
                  focusModule(drawerModule.id);
                }}
                className="w-full min-h-10 rounded-xl bg-slate-900 dark:bg-white dark:text-slate-900 text-white text-xs font-extrabold"
              >
                Buka di Audit Lengkap →
              </button>
            </div>
          </aside>
        </div>
      )}

      <ReadinessDocViewerModal
        doc={activeDoc}
        moduleNameLookup={moduleNameLookup}
        onSelectModule={focusModule}
        onClose={() => setActiveDoc(null)}
      />

      {posterZoomOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs p-4 flex flex-col">
          <div className="flex items-center justify-between text-white pb-3">
            <span className="font-extrabold text-sm">Poster Arsitektur &amp; Alur Kerja Dinamis Froyek.com</span>
            <button
              type="button"
              onClick={() => setPosterZoomOpen(false)}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="flex-1 overflow-auto rounded-2xl bg-[#F4F7F5] p-3 flex items-start justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/alur-kerja-froyek.svg" alt="Poster Alur Kerja Froyek" className="max-w-none w-[1800px] h-auto" />
          </div>
        </div>
      )}
    </div>
  );
}
