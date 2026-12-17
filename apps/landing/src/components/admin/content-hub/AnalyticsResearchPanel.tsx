"use client";

import React, { useMemo, useState } from "react";
import { Download, Plus, RefreshCw, Search, Trash2, X } from "lucide-react";
import {
  FROYEK_7_ANGLES,
  PLATFORM_META,
  type AnalyticsSummary,
  type PlatformKey,
  type ResearchItem,
} from "./types";

interface Props {
  summary: AnalyticsSummary;
  research: ResearchItem[];
  busyKey: string | null;
  apifyConfigured: boolean;
  onSyncAnalytics: () => Promise<unknown>;
  onCreateResearch: (payload: {
    platform: PlatformKey;
    angle_category: string;
    hook_text: string;
    format_pattern?: string;
    query?: string;
  }) => Promise<unknown>;
  onScrapeApify: (payload: {
    platform: PlatformKey;
    query: string;
    angle_category: string;
  }) => Promise<unknown>;
  onConvertResearchToDraft: (researchId: string) => Promise<unknown>;
  onDeleteResearch: (id: string) => Promise<unknown>;
}

export function AnalyticsResearchPanel({
  summary,
  research,
  busyKey,
  apifyConfigured,
  onSyncAnalytics,
  onCreateResearch,
  onScrapeApify,
  onConvertResearchToDraft,
  onDeleteResearch,
}: Props) {
  const [platFilter, setPlatFilter] = useState<"all" | PlatformKey>("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const [newModal, setNewModal] = useState(false);
  const [newPlatform, setNewPlatform] = useState<PlatformKey>("tiktok");
  const [newAngle, setNewAngle] = useState<string>(FROYEK_7_ANGLES[0]);
  const [newHook, setNewHook] = useState("");
  const [newPattern, setNewPattern] = useState("");
  const [apifyQuery, setApifyQuery] = useState("#rabrumah");

  const maxDaily = useMemo(
    () =>
      Math.max(
        1,
        ...summary.dailySeries.map((d) =>
          platFilter === "all" ? d.tiktok + d.youtube + d.instagram + d.facebook : d[platFilter],
        ),
      ),
    [summary.dailySeries, platFilter],
  );

  const filteredResearch = useMemo(
    () =>
      research.filter((r) => {
        if (platFilter !== "all" && r.platform !== platFilter) return false;
        if (
          searchTerm &&
          !`${r.hook_text} ${r.angle_category} ${r.query_or_source}`
            .toLowerCase()
            .includes(searchTerm.toLowerCase())
        ) {
          return false;
        }
        return true;
      }),
    [research, platFilter, searchTerm],
  );

  const exportCsv = () => {
    const header = "Angle,Posts,Views,AvgRetentionPct,EngagementRatePct,Clicks";
    const rows = summary.angleStats.map(
      (r) => `"${r.angle}",${r.posts},${r.views},${r.avgRetentionPct},${r.engagementRatePct},${r.clicks}`,
    );
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "froyek_content_analytics.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const cardCls =
    "bg-white dark:bg-slate-900 border border-[#E5EAE8] dark:border-slate-800 text-[#0F172A] dark:text-slate-100";
  const subCls =
    "bg-[#F4F7F5] dark:bg-slate-800/70 border border-[#E5EAE8] dark:border-slate-700 text-[#0F172A] dark:text-slate-200";
  const mutedCls = "text-[#5B6B7A] dark:text-slate-400";

  return (
    <div className="space-y-5">
      {/* KPI Nyata */}
      <div className={`rounded-2xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-2 ${cardCls}`}>
        <div className="flex flex-wrap gap-1.5">
          {(["all", "tiktok", "youtube", "instagram", "facebook"] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPlatFilter(p)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                platFilter === p ? "bg-[#059669] text-white" : subCls
              }`}
            >
              {p === "all" ? "Semua Platform" : PLATFORM_META[p].name}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={() => void onSyncAnalytics()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#059669] text-white cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busyKey === "analytics_sync" ? "animate-spin" : ""}`} />
            Sync Analitik Platform
          </button>
          <button
            type="button"
            onClick={exportCsv}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${subCls}`}
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {[
          { label: "Total Post Tayang", val: summary.publishedTotal.toLocaleString("id-ID") },
          { label: "Total Views", val: summary.totalViews.toLocaleString("id-ID") },
          { label: "Rata-rata Retensi", val: `${summary.avgRetentionPct}%` },
          { label: "Engagement Rate", val: `${summary.engagementRatePct}%` },
        ].map((k) => (
          <div key={k.label} className={`rounded-2xl p-4 shadow-xs ${cardCls}`}>
            <div className={`text-xs ${mutedCls}`}>{k.label}</div>
            <div className="text-2xl font-bold mt-1 tabular-nums">{k.val}</div>
          </div>
        ))}
      </div>

      {/* Grafik Harian & Tabel 7 Angle */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className={`lg:col-span-5 rounded-2xl p-4 shadow-xs space-y-2 ${cardCls}`}>
          <h3 className="text-sm font-bold">Tren Views Harian (Data Nyata)</h3>
          {summary.dailySeries.length === 0 ? (
            <p className={`text-xs py-12 text-center ${mutedCls}`}>
              Belum ada video berstatus Tayang dengan snapshot analitik.
            </p>
          ) : (
            <svg viewBox="0 0 560 190" className="w-full h-44">
              {summary.dailySeries.map((row, idx) => {
                const step = 500 / Math.max(1, summary.dailySeries.length);
                const cx = 36 + idx * step;
                const val =
                  platFilter === "all"
                    ? row.tiktok + row.youtube + row.instagram + row.facebook
                    : row[platFilter];
                const h = Math.max(6, (val / maxDaily) * 125);
                return (
                  <g key={row.date} onMouseEnter={() => setHoveredIdx(idx)} className="cursor-pointer">
                    <rect
                      x={cx - 12}
                      y={155 - h}
                      width="24"
                      height={h}
                      rx="5"
                      fill={hoveredIdx === idx ? "#059669" : "#94A3B8"}
                    />
                    <text x={cx} y="176" textAnchor="middle" fontSize="9.5" fill="#64748B">
                      {row.date.slice(5)}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>

        <div className={`lg:col-span-7 rounded-2xl p-4 shadow-xs overflow-x-auto ${cardCls}`}>
          <h3 className="text-sm font-bold mb-2.5">Performa 7 Angle Edukasi Froyek</h3>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className={subCls}>
                <th className="py-2 px-2.5">Angle</th>
                <th className="py-2 px-2.5">Post</th>
                <th className="py-2 px-2.5">Views</th>
                <th className="py-2 px-2.5">ER</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EAE8] dark:divide-slate-800">
              {summary.angleStats.map((a) => (
                <tr key={a.angle}>
                  <td className="py-2 px-2.5 font-semibold">{a.angle}</td>
                  <td className="py-2 px-2.5 font-mono">{a.posts}</td>
                  <td className="py-2 px-2.5 font-mono">{a.views.toLocaleString("id-ID")}</td>
                  <td className="py-2 px-2.5 font-mono text-[#059669]">{a.engagementRatePct}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bank Riset & Hook */}
      <div className={`rounded-2xl p-4 shadow-xs space-y-3 ${cardCls}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold">Bank Riset Tren &amp; Hook ({research.length})</h3>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Filter hook..."
                className={`pl-8 pr-3 py-1.5 rounded-xl text-xs ${subCls}`}
              />
            </div>
            {apifyConfigured && (
              <div className="flex items-center gap-1">
                <input
                  value={apifyQuery}
                  onChange={(e) => setApifyQuery(e.target.value)}
                  className={`w-28 px-2.5 py-1.5 rounded-xl text-xs font-mono ${subCls}`}
                />
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() =>
                    void onScrapeApify({
                      platform: platFilter === "all" ? "tiktok" : platFilter,
                      query: apifyQuery,
                      angle_category: newAngle,
                    })
                  }
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${subCls}`}
                >
                  Tarik Apify
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => setNewModal(true)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#059669] text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Simpan Hook
            </button>
          </div>
        </div>

        {filteredResearch.length === 0 ? (
          <p className={`text-xs py-8 text-center ${mutedCls}`}>
            Belum ada riset hook tersimpan. Tambahkan hook manual atau tarik via Apify.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {filteredResearch.map((r) => (
              <div key={r.id} className={`p-3.5 rounded-xl flex flex-col justify-between gap-3 ${subCls}`}>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[10.5px]">
                    <span className={`px-1.5 py-0.5 rounded font-bold ${PLATFORM_META[r.platform].badgeCls}`}>
                      {PLATFORM_META[r.platform].name}
                    </span>
                    <span className="font-semibold text-[#059669]">{r.angle_category}</span>
                  </div>
                  <p className="text-xs font-bold leading-snug">&ldquo;{r.hook_text}&rdquo;</p>
                  {r.format_pattern && <p className={`text-[11px] ${mutedCls}`}>{r.format_pattern}</p>}
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-[#E5EAE8] dark:border-slate-700">
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => void onConvertResearchToDraft(r.id)}
                    className="px-2.5 py-1 rounded-lg bg-[#059669] text-white text-[11px] font-semibold cursor-pointer"
                  >
                    Jadikan Draf Studio
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteResearch(r.id)}
                    className="p-1 text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal Tambah Hook Manual */}
      {newModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className={`w-full max-w-md rounded-2xl p-5 shadow-2xl space-y-3 ${cardCls}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Simpan Hook Riset ke Database</h3>
              <button
                type="button"
                onClick={() => setNewModal(false)}
                className={`p-1.5 rounded-lg cursor-pointer ${subCls}`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={newPlatform}
                onChange={(e) => setNewPlatform(e.target.value as PlatformKey)}
                className={`px-3 py-2 rounded-xl text-xs font-semibold ${subCls}`}
              >
                <option value="tiktok">TikTok</option>
                <option value="youtube">YouTube Shorts</option>
                <option value="instagram">Instagram</option>
                <option value="facebook">Facebook</option>
              </select>
              <select
                value={newAngle}
                onChange={(e) => setNewAngle(e.target.value)}
                className={`px-3 py-2 rounded-xl text-xs font-semibold ${subCls}`}
              >
                {FROYEK_7_ANGLES.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              rows={3}
              value={newHook}
              onChange={(e) => setNewHook(e.target.value)}
              placeholder="Contoh: Baru sadar proyek boncos pas bangunan 80%?"
              className={`w-full p-3 rounded-xl text-xs ${subCls}`}
            />
            <input
              value={newPattern}
              onChange={(e) => setNewPattern(e.target.value)}
              placeholder="Pola visual (opsional)"
              className={`w-full px-3 py-2 rounded-xl text-xs ${subCls}`}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewModal(false)}
                className={`px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer ${subCls}`}
              >
                Batal
              </button>
              <button
                type="button"
                disabled={!newHook.trim() || busyKey !== null}
                onClick={async () => {
                  await onCreateResearch({
                    platform: newPlatform,
                    angle_category: newAngle,
                    hook_text: newHook,
                    format_pattern: newPattern || undefined,
                  });
                  setNewHook("");
                  setNewPattern("");
                  setNewModal(false);
                }}
                className="px-4 py-2 rounded-xl bg-[#059669] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                Simpan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

