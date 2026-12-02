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
  X,
} from "lucide-react";
import readinessRaw from "@/data/froyek-readiness.generated.json";
import docsBundleRaw from "@/data/froyek-docs-bundle.generated.json";
import { ReadinessDocViewerModal, type BundledDocItem } from "@/components/admin/ReadinessDocViewerModal";
import { cn } from "@/lib/utils/cn";

type ModuleStatus = "SIAP_PAKAI" | "SIAP_TERBATAS" | "INDIKATIF_BETA" | "BELUM_LAYAK";
type Severity = "KRITIS" | "TINGGI" | "SEDANG" | "RENDAH";
type RelationKind = "flow" | "sync_2way" | "feedback" | "foundation";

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
  agentHistory: Array<{ date: string; agent: string; summary: string; scoreAfter: number }>;
}

interface ReadinessLedger {
  schemaVersion: number;
  updatedAt: string;
  updatedBy: string;
  stageGroups?: ReadinessStageGroup[];
  relations?: ReadinessRelation[];
  globalDocs?: ReadinessDocRef[];
  overall: {
    score: number;
    rawWeightedScore: number;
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
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({
    "03-engine-rab-ahsp": true,
  });
  const [filterMode, setFilterMode] = useState<"all" | "critical" | "needs_work" | "ready">("all");
  const [search, setSearch] = useState("");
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
    setFilterMode("all");
    setSearch("");
    setExpandedIds((prev) => ({ ...prev, [id]: true }));
    setTimeout(() => {
      document.getElementById(`landing-readiness-mod-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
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

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-16">
      {/* 1. Honest Executive Verdict */}
      <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950 text-white p-5 sm:p-7 shadow-xl border border-slate-800">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/15 px-3 py-1 text-[11px] font-bold tracking-wide text-emerald-300">
              <Compass className="w-3.5 h-3.5" /> HELICOPTER VIEW DINAMIS &amp; PENILAIAN KESIAPAN JUJUR
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight">{DATA.overall.verdictLabel}</h1>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{DATA.overall.honestSummary}</p>
          </div>

          <div className="flex items-center gap-4 bg-white/5 border border-white/10 rounded-2xl px-5 py-4 shrink-0">
            <div className="text-center">
              <div className="text-[11px] uppercase tracking-wider font-bold text-slate-400">Skor Jujur</div>
              <div className="text-4xl font-black text-amber-300 tabular-nums">
                {DATA.overall.score}
                <span className="text-base font-bold text-slate-400">/100</span>
              </div>
              {DATA.overall.score < DATA.overall.rawWeightedScore && (
                <div className="text-[10.5px] text-amber-200/90 mt-0.5">
                  Raw {DATA.overall.rawWeightedScore} · cap blocker
                </div>
              )}
            </div>
            <div className="h-14 w-px bg-white/10" />
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
              <div className="text-slate-400">Modul / Relasi:</div>
              <div className="font-extrabold text-sky-300">{DATA.modules.length} / {(DATA.relations || []).length}</div>
              <div className="text-slate-400">Blocker Kritis:</div>
              <div className="font-extrabold text-rose-400">{DATA.overall.criticalBlockers}</div>
              <div className="text-slate-400">Item Selesai:</div>
              <div className="font-extrabold text-emerald-300">{DATA.overall.totalDone}</div>
              <div className="text-slate-400">Belum Selesai:</div>
              <div className="font-extrabold text-amber-300">{DATA.overall.totalRemaining}</div>
            </div>
          </div>
        </div>

        <div className="mt-5 grid md:grid-cols-2 gap-3 text-xs">
          <div className="rounded-2xl bg-emerald-500/10 border border-emerald-400/25 p-4 space-y-2">
            <div className="font-extrabold text-emerald-300 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" /> SUDAH BISA DIGUNAKAN SEKARANG
            </div>
            <ul className="space-y-1.5 text-slate-200 leading-relaxed">
              {DATA.overall.readyToUseNow.map((item) => (
                <li key={item} className="flex gap-2">
                  <span className="text-emerald-400 font-bold">•</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl bg-rose-500/10 border border-rose-400/25 p-4 space-y-2">
            <div className="font-extrabold text-rose-300 flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4" /> BELUM SIAP / WAJIB PENGAWASAN KETAT
            </div>
            <ul className="space-y-1.5 text-slate-200 leading-relaxed">
              {DATA.overall.notReadyYet.map((item) => (
                <li key={item} className="flex gap-2">
                  <span className="text-rose-400 font-bold">•</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {(DATA.globalDocs || []).length > 0 && (
          <div className="mt-4 pt-4 border-t border-white/10 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-emerald-300" /> Pusat Dokumen Utama Aplikasi (Klik untuk Baca Langsung)
            </div>
            <div className="flex flex-wrap gap-2">
              {(DATA.globalDocs || []).map((gd) => (
                <button
                  key={gd.path}
                  type="button"
                  onClick={() => openDocument(gd.path, gd.title, gd.category)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border bg-white/10 hover:bg-white/20 border-white/15 text-white transition"
                >
                  <FileText className="w-3.5 h-3.5 text-emerald-300" />
                  <span>{gd.title}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mt-4 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <span>
            Update Terakhir: <strong className="text-slate-200">{new Date(DATA.updatedAt).toLocaleString("id-ID")}</strong> oleh{" "}
            <strong className="text-slate-200">{DATA.updatedBy}</strong>
          </span>
          <button
            type="button"
            onClick={copyAgentSop}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-semibold transition"
          >
            <ClipboardCopy className="w-3.5 h-3.5" /> {copied ? "SOP Tersalin!" : "Salin Aturan Read-First Agent"}
          </button>
        </div>
      </section>

      {/* 2. Dynamic Helicopter Graph */}
      <section className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-extrabold text-base text-slate-900 dark:text-white">
              Peta Alur Kerja Dinamis (Klik Bagian atau Relasi)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Menyesuaikan otomatis setiap ada modul, hubungan antar-fitur, atau dokumen baru dari agent mana pun.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPoster((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-900 dark:text-white"
            >
              <ImageIcon className="w-3.5 h-3.5 text-emerald-500" /> {showPoster ? "Sembunyikan Poster SVG" : "Lihat Poster SVG Auto-Sync"}
            </button>
            <button
              type="button"
              onClick={() => setPosterZoomOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white"
            >
              <Maximize2 className="w-3.5 h-3.5" /> Perbesar Poster
            </button>
          </div>
        </div>

        <div className="space-y-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 p-4 border border-slate-200 dark:border-slate-800">
          {dynamicStageSections.map((group) => (
            <div key={group.id} className="space-y-2">
              <div className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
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
                        mod.score >= 80 ? "border-emerald-500" : "border-amber-500/70 hover:border-amber-400"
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
                      : "md:grid-cols-3"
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
                        className={cn(
                          "w-full text-left rounded-2xl bg-white dark:bg-slate-900 p-3.5 border-2 transition-all",
                          st.cardBorder
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-black text-slate-400">BAGIAN {mod.code}</span>
                          <span className={cn("px-2 py-0.5 rounded-full text-[10px] font-extrabold border", st.badge)}>
                            {st.label}
                          </span>
                        </div>
                        <div className="mt-1 font-extrabold text-sm text-slate-900 dark:text-white">{mod.shortName}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{mod.domainRoute}</div>
                        <div className="mt-2.5 flex items-baseline justify-between">
                          <span className={cn("text-2xl font-black tabular-nums", scoreColor(mod.score))}>
                            {mod.score}
                            <span className="text-xs text-slate-400 font-bold">/100</span>
                          </span>
                          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            {crit > 0 ? <span className="text-rose-600 dark:text-rose-400 font-extrabold">{crit} KRITIS</span> : "0 Kritis"} · {modRels.length} relasi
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
              <div className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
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
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 overflow-hidden">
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

      {/* 3. Filter & Search */}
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
                  : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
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
              className="h-10 pl-8 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs w-60 outline-none focus:border-emerald-500"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              const next: Record<string, boolean> = {};
              for (const m of DATA.modules) next[m.id] = true;
              setExpandedIds(next);
            }}
            className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
          >
            Expand Semua
          </button>
          <button
            type="button"
            onClick={() => setExpandedIds({})}
            className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-500"
          >
            Tutup Semua
          </button>
        </div>
      </section>

      {/* 4. Deep-Dive Accordion Cards */}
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
                className="w-full text-left p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded-lg bg-slate-900 dark:bg-slate-700 text-white text-[11px] font-black">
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
                  <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-1">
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
                    <div className="text-[10px] text-slate-400 mt-0.5">Target {mod.targetScore}/100</div>
                  </div>
                  <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300">
                    {open ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                  </div>
                </div>
              </button>

              {open && (
                <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 sm:p-6 space-y-5">
                  {mod.capReason && (
                    <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-rose-900 dark:text-rose-200">
                      <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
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
                      <p className="text-xs sm:text-[13px] text-slate-900 dark:text-slate-100 leading-relaxed">{mod.honestSummary}</p>

                      {(incomingRels.length > 0 || outgoingRels.length > 0) && (
                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-[11px]">
                          <div className="font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                            <GitBranch className="w-3.5 h-3.5 text-emerald-500" /> Hubungan dengan Modul Lain (Klik untuk Lompat):
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {outgoingRels.map((r) => (
                              <button
                                key={r.id}
                                type="button"
                                onClick={() => focusModule(r.to)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 font-semibold"
                              >
                                {r.kind === "sync_2way" ? "⇄" : "→"} Ke {moduleLookup[r.to]?.code} {moduleLookup[r.to]?.shortName} ({r.label})
                              </button>
                            ))}
                            {incomingRels.map((r) => (
                              <button
                                key={r.id}
                                type="button"
                                onClick={() => focusModule(r.from)}
                                className="px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 text-sky-900 dark:text-sky-200 font-semibold"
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
                              <span className="text-slate-600 dark:text-slate-300 font-medium">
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
                      <div className="text-xs font-extrabold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-500" /> SUDAH SELESAI &amp; TERBUKTI ({mod.doneItems.length})
                      </div>
                      <div className="space-y-2.5">
                        {mod.doneItems.map((d) => (
                          <div key={d.id} className="rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/50 p-3 text-xs space-y-1">
                            <div className="font-bold text-slate-900 dark:text-white">
                              <span className="font-mono text-emerald-700 dark:text-emerald-400 mr-1.5">[{d.id}]</span>
                              {d.title}
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">Bukti: {d.evidence}</div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900 p-4 space-y-3">
                      <div className="text-xs font-extrabold text-rose-800 dark:text-rose-300 flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 text-rose-500" /> BELUM SELESAI / BLOCKER ({mod.remainingItems.length})
                      </div>
                      <div className="space-y-2.5">
                        {mod.remainingItems.map((r) => (
                          <div key={r.id} className="rounded-xl bg-rose-50/40 dark:bg-rose-950/30 border border-rose-100 dark:border-rose-900/50 p-3 text-xs space-y-1.5">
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
                    </div>
                  </div>

                  {/* Contextual Documents Viewer + Agent History */}
                  <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 grid lg:grid-cols-2 gap-4 text-xs">
                    <div className="space-y-2.5">
                      <div className="font-extrabold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-emerald-500" /> Dokumen Kontekstual Bagian Ini (Klik untuk Buka)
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
                        {mod.agentHistory.map((h, i) => (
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
