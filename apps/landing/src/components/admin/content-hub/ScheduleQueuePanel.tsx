"use client";

import React, { useMemo, useState } from "react";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Columns,
  ExternalLink,
  Grid,
  ListFilter,
  Play,
  Plus,
  Power,
  RotateCcw,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import {
  DAILY_WIB_SLOTS,
  PLATFORM_META,
  type ContentItem,
  type ContentSettings,
  type PlatformKey,
  type PublishJob,
  type ScheduleViewMode,
} from "./types";
import { getJakartaTodayStr } from "@/lib/content-hub/jakartaTime";

interface Props {
  settings: ContentSettings;
  items: ContentItem[];
  publishes: PublishJob[];
  busyKey: string | null;
  onAssignSlot: (payload: {
    contentId: string;
    date: string;
    slotWib: string;
    platforms: PlatformKey[];
  }) => Promise<unknown>;
  onAutoFill: (dates: string[], platforms: PlatformKey[]) => Promise<unknown>;
  onPublishNow: (publishId: string) => Promise<unknown>;
  onRetryFailed: () => Promise<unknown>;
  onRunDueTick: () => Promise<unknown>;
  onDeleteJob: (publishId: string) => Promise<unknown>;
  onToggleQueuePause: (paused: boolean) => Promise<unknown>;
}

const MONTH_NAMES_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

function StatusPill({ status }: { status: PublishJob["status"] }) {
  const cfg: Record<PublishJob["status"], { label: string; cls: string }> = {
    published: {
      label: "Tayang",
      cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
    },
    uploading: {
      label: "Uploading",
      cls: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30",
    },
    scheduled_remote: {
      label: "Scheduled",
      cls: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30",
    },
    queued: {
      label: "Queued WIB",
      cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
    },
    failed: {
      label: "Gagal",
      cls: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30",
    },
    cancelled: {
      label: "Dibatalkan",
      cls: "bg-slate-500/15 text-slate-600 dark:text-slate-400 border-slate-400/30",
    },
  };
  const item = cfg[status] || cfg.queued;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-semibold border ${item.cls}`}>
      {item.label}
    </span>
  );
}

export function ScheduleQueuePanel({
  settings,
  items,
  publishes,
  busyKey,
  onAssignSlot,
  onAutoFill,
  onPublishNow,
  onRetryFailed,
  onRunDueTick,
  onDeleteJob,
  onToggleQueuePause,
}: Props) {
  const todayWib = useMemo(() => getJakartaTodayStr(), []);
  const [viewMode, setViewMode] = useState<ScheduleViewMode>("calendar");
  const [selectedDate, setSelectedDate] = useState(todayWib);
  const [cursorYearMonth, setCursorYearMonth] = useState(() => {
    const [y, m] = todayWib.split("-").map(Number);
    return { year: y, month: m };
  });
  const [weekAnchorDate, setWeekAnchorDate] = useState(todayWib);
  const [logPlatform, setLogPlatform] = useState<"all" | PlatformKey>("all");
  const [logStatus, setLogStatus] = useState("all");

  const [assignModal, setAssignModal] = useState<{ date: string; slot: string } | null>(null);
  const [pickedItemId, setPickedItemId] = useState<string>("");
  const [pickedPlatforms, setPickedPlatforms] = useState<PlatformKey[]>([
    "tiktok",
    "youtube",
    "instagram",
    "facebook",
  ]);

  const slots = settings.wib_slots?.length ? settings.wib_slots : [...DAILY_WIB_SLOTS];
  const readyItems = useMemo(
    () => items.filter((i) => i.status === "ready" || i.status === "scheduled"),
    [items],
  );
  const failedCount = useMemo(
    () => publishes.filter((p) => p.status === "failed").length,
    [publishes],
  );

  const calendarCells = useMemo(() => {
    const { year, month } = cursorYearMonth;
    const firstDay = new Date(Date.UTC(year, month - 1, 1));
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    // Monday = 0 ... Sunday = 6
    const startOffset = (firstDay.getUTCDay() + 6) % 7;

    const cells: Array<
      | { empty: true; key: string }
      | {
          empty: false;
          key: string;
          day: number;
          dateStr: string;
          jobs: PublishJob[];
          hasFailed: boolean;
        }
    > = [];

    for (let i = 0; i < startOffset; i++) {
      cells.push({ empty: true, key: `pad-${i}` });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const dayJobs = publishes
        .filter((j) => j.scheduled_date === dateStr)
        .sort((a, b) => a.slot_wib.localeCompare(b.slot_wib));
      cells.push({
        empty: false,
        key: dateStr,
        day: d,
        dateStr,
        jobs: dayJobs,
        hasFailed: dayJobs.some((j) => j.status === "failed"),
      });
    }
    return cells;
  }, [cursorYearMonth, publishes]);

  const weekDates = useMemo(() => {
    const base = new Date(`${weekAnchorDate}T00:00:00Z`);
    return Array.from({ length: 7 }).map((_, idx) =>
      new Date(base.getTime() + idx * 86_400_000).toISOString().slice(0, 10),
    );
  }, [weekAnchorDate]);

  const inspectorBySlot = useMemo(
    () =>
      slots.map((slot) => ({
        slot,
        jobs: publishes.filter((j) => j.scheduled_date === selectedDate && j.slot_wib === slot),
      })),
    [publishes, selectedDate, slots],
  );

  const shiftMonth = (delta: number) => {
    setCursorYearMonth((prev) => {
      const d = new Date(Date.UTC(prev.year, prev.month - 1 + delta, 1));
      return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
    });
  };

  const shiftWeek = (deltaDays: number) => {
    const d = new Date(`${weekAnchorDate}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + deltaDays);
    setWeekAnchorDate(d.toISOString().slice(0, 10));
  };

  const handleAutoFill3Days = async () => {
    const base = new Date(`${selectedDate}T00:00:00Z`);
    const dates = [0, 1, 2].map((offset) =>
      new Date(base.getTime() + offset * 86_400_000).toISOString().slice(0, 10),
    );
    await onAutoFill(dates, pickedPlatforms);
  };

  const cardCls =
    "bg-white dark:bg-slate-900 border border-[#E5EAE8] dark:border-slate-800 text-[#0F172A] dark:text-slate-100";
  const subCls =
    "bg-[#F4F7F5] dark:bg-slate-800/70 border border-[#E5EAE8] dark:border-slate-700 text-[#0F172A] dark:text-slate-200";
  const mutedCls = "text-[#5B6B7A] dark:text-slate-400";

  return (
    <div className="space-y-4">
      {/* Toolbar View & Aksi */}
      <div className={`rounded-2xl p-3.5 shadow-xs flex flex-wrap items-center justify-between gap-2.5 ${cardCls}`}>
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "calendar", label: "Kalender", icon: Calendar },
              { id: "weekly_grid", label: "Grid 5-Slot", icon: Grid },
              { id: "kanban", label: "Kanban", icon: Columns },
              { id: "queue_log", label: "Log SHA-256", icon: ListFilter },
            ] as const
          ).map((v) => {
            const Icon = v.icon;
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => setViewMode(v.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                  viewMode === v.id ? "bg-[#059669] text-white" : `${subCls} hover:border-[#059669]`
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {v.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busyKey !== null || readyItems.length === 0}
            onClick={() => void handleAutoFill3Days()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#059669] text-white disabled:opacity-50 cursor-pointer"
            title={readyItems.length === 0 ? "Tambahkan / Sync video Ready dulu di Tab Studio & Drive" : undefined}
          >
            <Sparkles className="w-3.5 h-3.5" />
            {busyKey === "auto_fill" ? "Menjadwalkan..." : "Auto-Isi 3 Hari"}
          </button>

          <button
            type="button"
            disabled={busyKey !== null || settings.queue_paused}
            onClick={() => void onRunDueTick()}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50 ${subCls}`}
          >
            <Play className="w-3.5 h-3.5 text-[#059669]" />
            {busyKey === "tick" ? "Memproses..." : "Jalankan Slot Jatuh Tempo"}
          </button>

          {failedCount > 0 && (
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => void onRetryFailed()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-rose-600 text-white cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Retry Gagal ({failedCount})
            </button>
          )}

          <button
            type="button"
            disabled={busyKey !== null || settings.queue_paused}
            onClick={() => void onToggleQueuePause(true)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
              settings.queue_paused ? "bg-amber-500 text-slate-950" : subCls
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            {settings.queue_paused ? "Lanjutkan lewat Cockpit Launch" : "Kill Switch"}
          </button>
        </div>
      </div>

      {/* VIEW 1: KALENDER + INSPECTOR */}
      {viewMode === "calendar" && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          <div className={`xl:col-span-8 rounded-2xl p-4 shadow-xs space-y-3 ${cardCls}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  className={`p-1.5 rounded-lg cursor-pointer ${subCls}`}
                  aria-label="Bulan sebelumnya"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <h3 className="text-sm sm:text-base font-bold min-w-[140px] text-center">
                  {MONTH_NAMES_ID[cursorYearMonth.month - 1]} {cursorYearMonth.year}
                </h3>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  className={`p-1.5 rounded-lg cursor-pointer ${subCls}`}
                  aria-label="Bulan berikutnya"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  const [y, m] = todayWib.split("-").map(Number);
                  setCursorYearMonth({ year: y, month: m });
                  setSelectedDate(todayWib);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${subCls}`}
              >
                Hari Ini ({todayWib})
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-bold text-[#5B6B7A]">
              {["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {calendarCells.map((cell) => {
                if (cell.empty) return <div key={cell.key} className="h-20 rounded-xl" />;
                const isSel = cell.dateStr === selectedDate;
                const isToday = cell.dateStr === todayWib;
                const uniqueSlotsFilled = new Set(cell.jobs.map((j) => j.slot_wib)).size;
                return (
                  <button
                    key={cell.key}
                    type="button"
                    onClick={() => setSelectedDate(cell.dateStr)}
                    className={`h-20 p-1.5 rounded-xl border text-left flex flex-col justify-between transition overflow-hidden cursor-pointer ${
                      isSel
                        ? "border-2 border-[#059669] bg-emerald-500/10"
                        : isToday
                        ? "border-[#059669]/50 bg-emerald-500/5"
                        : subCls
                    }`}
                  >
                    <div className="flex items-center justify-between w-full text-xs font-bold">
                      <span>{cell.day}</span>
                      {cell.hasFailed && (
                        <span className="w-2 h-2 rounded-full bg-rose-500" title="Ada job gagal" />
                      )}
                    </div>
                    <div className="space-y-0.5 w-full overflow-hidden">
                      {cell.jobs.slice(0, 2).map((j) => (
                        <div
                          key={j.id}
                          className="text-[9px] font-mono truncate px-1 rounded bg-emerald-500/15 text-[#059669]"
                        >
                          {j.slot_wib} {j.platform.toUpperCase()}
                        </div>
                      ))}
                    </div>
                    <span className="text-[9px] font-bold text-[#059669]">
                      {uniqueSlotsFilled}/{slots.length} slot
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Day Inspector */}
          <div className={`xl:col-span-4 rounded-2xl p-4 shadow-xs space-y-3 ${cardCls}`}>
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[11px] font-bold text-[#059669]">Slot Harian WIB</div>
                <h3 className="text-sm font-bold">{selectedDate}</h3>
              </div>
              <button
                type="button"
                disabled={busyKey !== null || readyItems.length === 0}
                onClick={() => void onAutoFill([selectedDate], pickedPlatforms)}
                className="px-2.5 py-1 rounded-xl bg-[#059669] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                + Isi Tanggal Ini
              </button>
            </div>

            {inspectorBySlot.map(({ slot, jobs }) => (
              <div key={slot} className={`p-3 rounded-xl space-y-2 ${subCls}`}>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold">{slot} WIB</span>
                  <button
                    type="button"
                    onClick={() => {
                      setPickedItemId(readyItems[0]?.id || items[0]?.id || "");
                      setAssignModal({ date: selectedDate, slot });
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#059669] cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    Tambah
                  </button>
                </div>

                {jobs.length === 0 ? (
                  <p className={`text-[11px] ${mutedCls}`}>Belum ada jadwal di slot ini.</p>
                ) : (
                  <div className="space-y-1.5">
                    {jobs.map((job) => (
                      <div
                        key={job.id}
                        className={`p-2 rounded-lg flex items-center justify-between gap-2 text-xs ${cardCls}`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold ${PLATFORM_META[job.platform].badgeCls}`}
                            >
                              {PLATFORM_META[job.platform].short}
                            </span>
                            <span className="font-semibold truncate">{job.videoTitle || job.videoCode}</span>
                          </div>
                          {job.last_error && (
                            <p className="text-[10px] text-rose-500 mt-0.5 line-clamp-2">
                              {job.last_error}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <StatusPill status={job.status} />
                          {job.status !== "published" ? (
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => void onPublishNow(job.id)}
                              className="p-1.5 rounded-lg bg-[#059669] text-white cursor-pointer disabled:opacity-50"
                              title="Upload Sekarang"
                            >
                              <UploadCloud className="w-3 h-3" />
                            </button>
                          ) : job.external_post_url ? (
                            <a
                              href={job.external_post_url}
                              target="_blank"
                              rel="noreferrer"
                              className="p-1.5 rounded-lg text-[#059669]"
                              title="Lihat Postingan"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => void onDeleteJob(job.id)}
                            className="p-1 text-rose-500 hover:bg-rose-500/10 rounded cursor-pointer"
                            title="Hapus dari antrean"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* VIEW 2: WEEKLY GRID */}
      {viewMode === "weekly_grid" && (
        <div className={`rounded-2xl p-4 shadow-xs space-y-3 overflow-x-auto ${cardCls}`}>
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold">Matriks 7 Hari × {slots.length} Slot WIB</h3>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => shiftWeek(-7)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${subCls}`}
              >
                &larr; 7 Hari
              </button>
              <button
                type="button"
                onClick={() => shiftWeek(7)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${subCls}`}
              >
                7 Hari &rarr;
              </button>
            </div>
          </div>

          <table className="w-full border-collapse text-xs min-w-[820px]">
            <thead>
              <tr>
                <th className={`p-2 border text-left ${subCls}`}>Slot WIB</th>
                {weekDates.map((d) => (
                  <th key={d} className={`p-2 border text-left font-mono ${subCls}`}>
                    {d}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {slots.map((slot) => (
                <tr key={slot}>
                  <td className={`p-2 border font-mono font-bold ${subCls}`}>{slot}</td>
                  {weekDates.map((dStr) => {
                    const cellJobs = publishes.filter(
                      (j) => j.scheduled_date === dStr && j.slot_wib === slot,
                    );
                    return (
                      <td key={`${dStr}-${slot}`} className="p-1.5 border border-[#E5EAE8] dark:border-slate-800 align-top">
                        {cellJobs.length > 0 ? (
                          <div className="space-y-1">
                            {cellJobs.map((j) => (
                              <div key={j.id} className="flex items-center justify-between gap-1 text-[10px]">
                                <span className={`px-1 rounded font-bold ${PLATFORM_META[j.platform].badgeCls}`}>
                                  {PLATFORM_META[j.platform].short}
                                </span>
                                <span className="truncate flex-1 font-mono">{j.videoCode}</span>
                                <StatusPill status={j.status} />
                              </div>
                            ))}
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setPickedItemId(readyItems[0]?.id || items[0]?.id || "");
                              setAssignModal({ date: dStr, slot });
                            }}
                            className="w-full py-2 rounded border border-dashed border-[#059669]/60 text-[#059669] text-[11px] font-semibold cursor-pointer"
                          >
                            + Isi
                          </button>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* VIEW 3: KANBAN */}
      {viewMode === "kanban" && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5">
          {(
            [
              { key: "queued", title: "Queued WIB" },
              { key: "uploading", title: "Sedang Upload" },
              { key: "published", title: "Tayang" },
              { key: "failed", title: "Gagal / Retry" },
            ] as const
          ).map((col) => {
            const list = publishes.filter((j) => j.status === col.key).slice(0, 12);
            return (
              <div key={col.key} className={`rounded-2xl p-3.5 shadow-xs space-y-2 ${cardCls}`}>
                <div className="flex items-center justify-between text-xs font-bold">
                  <span>{col.title}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] ${subCls}`}>{list.length}</span>
                </div>
                {list.length === 0 ? (
                  <p className={`text-[11px] py-4 text-center ${mutedCls}`}>Kosong</p>
                ) : (
                  list.map((item) => (
                    <div key={item.id} className={`p-2.5 rounded-xl space-y-1 ${subCls}`}>
                      <div className="flex items-center justify-between font-mono text-[10px] text-[#059669]">
                        <span>
                          {item.scheduled_date} · {item.slot_wib}
                        </span>
                        <span className={`px-1 rounded text-[9px] font-bold ${PLATFORM_META[item.platform].badgeCls}`}>
                          {PLATFORM_META[item.platform].short}
                        </span>
                      </div>
                      <div className="text-xs font-bold line-clamp-1">{item.videoTitle || item.videoCode}</div>
                      {item.last_error && (
                        <div className="text-[10px] text-rose-500 line-clamp-2">{item.last_error}</div>
                      )}
                    </div>
                  ))
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* VIEW 4: QUEUE LOG */}
      {viewMode === "queue_log" && (
        <div className={`rounded-2xl p-4 shadow-xs space-y-3 overflow-x-auto ${cardCls}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold">Log Antrean & Kunci Idempotensi SHA-256</h3>
            <div className="flex gap-2">
              <select
                value={logPlatform}
                onChange={(e) => setLogPlatform(e.target.value as "all" | PlatformKey)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${subCls}`}
              >
                <option value="all">Semua Platform</option>
                <option value="tiktok">TikTok</option>
                <option value="youtube">YouTube Shorts</option>
                <option value="instagram">Instagram</option>
                <option value="facebook">Facebook</option>
              </select>
              <select
                value={logStatus}
                onChange={(e) => setLogStatus(e.target.value)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${subCls}`}
              >
                <option value="all">Semua Status</option>
                <option value="queued">Queued</option>
                <option value="uploading">Uploading</option>
                <option value="published">Published</option>
                <option value="failed">Failed</option>
              </select>
            </div>
          </div>

          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className={subCls}>
                <th className="py-2 px-3">Waktu WIB</th>
                <th className="py-2 px-3">Video</th>
                <th className="py-2 px-3">Platform</th>
                <th className="py-2 px-3">SHA-256</th>
                <th className="py-2 px-3">Status</th>
                <th className="py-2 px-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EAE8] dark:divide-slate-800">
              {publishes
                .filter((j) => {
                  if (logPlatform !== "all" && j.platform !== logPlatform) return false;
                  if (logStatus !== "all" && j.status !== logStatus) return false;
                  return true;
                })
                .slice(0, 40)
                .map((j) => (
                  <tr key={j.id}>
                    <td className="py-2 px-3 font-mono whitespace-nowrap">
                      {j.scheduled_date} · {j.slot_wib}
                    </td>
                    <td className="py-2 px-3">
                      <div className="font-semibold">{j.videoCode || j.videoTitle}</div>
                      {j.last_error && (
                        <div className="text-[10px] text-rose-500 max-w-md truncate">{j.last_error}</div>
                      )}
                    </td>
                    <td className="py-2 px-3">
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${PLATFORM_META[j.platform].badgeCls}`}>
                        {PLATFORM_META[j.platform].name}
                      </span>
                    </td>
                    <td className="py-2 px-3 font-mono text-[11px]">{j.idempotency_key.slice(0, 12)}</td>
                    <td className="py-2 px-3">
                      <StatusPill status={j.status} />
                    </td>
                    <td className="py-2 px-3 text-right whitespace-nowrap">
                      {j.status !== "published" ? (
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() => void onPublishNow(j.id)}
                          className="px-2.5 py-1 rounded-lg bg-[#059669] text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          Upload
                        </button>
                      ) : j.external_post_url ? (
                        <a
                          href={j.external_post_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-[#059669] font-semibold"
                        >
                          Live <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <span className="text-[11px] text-[#059669] font-semibold">Tayang</span>
                      )}
                    </td>
                  </tr>
                ))}
              {publishes.length === 0 && (
                <tr>
                  <td colSpan={6} className={`py-8 text-center ${mutedCls}`}>
                    Belum ada jadwal upload. Isi dari Kalender atau klik Auto-Isi 3 Hari.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal Assign Slot */}
      {assignModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className={`w-full max-w-md rounded-2xl p-5 shadow-2xl space-y-4 ${cardCls}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">
                Jadwalkan Konten · {assignModal.date} ({assignModal.slot} WIB)
              </h3>
              <button
                type="button"
                onClick={() => setAssignModal(null)}
                className={`p-1.5 rounded-lg cursor-pointer ${subCls}`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <label className={`block text-xs font-semibold ${mutedCls}`}>Pilih Video</label>
              {items.length === 0 ? (
                <p className="text-xs text-amber-600">
                  Belum ada video di database. Impor .froyek.json atau Sync Drive di tab Studio &amp; Drive.
                </p>
              ) : (
                <select
                  value={pickedItemId}
                  onChange={(e) => setPickedItemId(e.target.value)}
                  className={`w-full px-3 py-2 rounded-xl text-xs font-semibold ${subCls}`}
                >
                  {items.map((it) => (
                    <option key={it.id} value={it.id}>
                      [{it.status.toUpperCase()}] {it.code_slug} — {it.title}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="space-y-2">
              <label className={`block text-xs font-semibold ${mutedCls}`}>Target Platform</label>
              <div className="grid grid-cols-2 gap-2">
                {(["tiktok", "youtube", "instagram", "facebook"] as const).map((p) => {
                  const checked = pickedPlatforms.includes(p);
                  return (
                    <label
                      key={p}
                      className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer ${subCls}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setPickedPlatforms((prev) =>
                            e.target.checked ? [...prev, p] : prev.filter((x) => x !== p),
                          )
                        }
                      />
                      <span>{PLATFORM_META[p].name}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAssignModal(null)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${subCls}`}
              >
                Batal
              </button>
              <button
                type="button"
                disabled={!pickedItemId || pickedPlatforms.length === 0 || busyKey !== null}
                onClick={async () => {
                  await onAssignSlot({
                    contentId: pickedItemId,
                    date: assignModal.date,
                    slotWib: assignModal.slot,
                    platforms: pickedPlatforms,
                  });
                  setAssignModal(null);
                }}
                className="px-4 py-2 rounded-xl bg-[#059669] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                Simpan Jadwal
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
