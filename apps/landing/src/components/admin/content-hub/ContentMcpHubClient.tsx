"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Cpu,
  Eye,
  Film,
  FolderOpen,
  Link2,
  Loader2,
  Rocket,
  RefreshCw,
  ShieldCheck,
  SkipForward,
  Trash2,
} from "lucide-react";
import { AccountsVaultPanel } from "./AccountsVaultPanel";
import { AnalyticsResearchPanel } from "./AnalyticsResearchPanel";
import { ScheduleQueuePanel } from "./ScheduleQueuePanel";
import { StudioDrivePanel } from "./StudioDrivePanel";
import { PLATFORM_META, type DriveFolderOption, type HubTabId, type PlatformKey } from "./types";
import { useContentHub } from "./useContentHub";

export function ContentMcpHubClient() {
  const [activeTab, setActiveTab] = useState<HubTabId>("jadwal");
  const [studioFocusId, setStudioFocusId] = useState<string | null>(null);
  const [setupFolderLink, setSetupFolderLink] = useState("");
  const [setupStep, setSetupStep] = useState<"idle" | "syncing" | "review">("idle");
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [reviewPlatform, setReviewPlatform] = useState<PlatformKey>("tiktok");
  const [reviewCaptionDraft, setReviewCaptionDraft] = useState<{ key: string; value: string } | null>(null);
  const [skippedIds, setSkippedIds] = useState<string[]>([]);
  const [selectedPlatformKeys, setSelectedPlatformKeys] = useState<PlatformKey[] | null>(null);
  const { data, loading, busyKey, error, toast, notify, refreshState, callAction } =
    useContentHub();

  // Baca feedback query string setelah callback OAuth
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get("tab") as HubTabId | null;
    if (tabParam && ["jadwal", "studio", "akun", "analitik"].includes(tabParam)) {
      setActiveTab(tabParam);
    }
    const connected = params.get("connected");
    const oauthError = params.get("oauth_error");
    if (connected) {
      notify(`Akun ${connected} berhasil terhubung via OAuth!`, "emerald");
    } else if (oauthError) {
      notify(`OAuth gagal: ${oauthError}`, "rose");
    }
    if (connected || oauthError) {
      window.history.replaceState({}, "", "/admin/konten-sosmed");
    }
  }, [notify]);

  const stats = useMemo(() => {
    if (!data) {
      return { connectedAccounts: 0, readyCount: 0, publishedCount: 0, workerOnline: false };
    }
    const connectedAccounts = data.accounts.filter(
      (a) => a.connection_status === "connected",
    ).length;
    const readyCount = data.items.filter(
      (i) => i.status === "ready" || i.status === "scheduled",
    ).length;
    const publishedCount = data.publishes.filter((p) => p.status === "published").length;
    const nowMs = Date.now();
    const workerOnline = data.workers.some(
      (w) => nowMs - new Date(w.last_heartbeat_at).getTime() < 5 * 60_000,
    );
    return { connectedAccounts, readyCount, publishedCount, workerOnline };
  }, [data]);

  const cardCls =
    "bg-white dark:bg-slate-900 border border-[#E5EAE8] dark:border-slate-800 text-[#0F172A] dark:text-slate-100";
  const subCls =
    "bg-[#F4F7F5] dark:bg-slate-800/70 border border-[#E5EAE8] dark:border-slate-700 text-[#0F172A] dark:text-slate-200";
  const mutedCls = "text-[#5B6B7A] dark:text-slate-400";

  if (loading && !data) {
    return (
      <div className="p-6 flex items-center justify-center min-h-[60vh]">
        <div className="flex flex-col items-center gap-3 text-xs font-semibold text-slate-500">
          <Loader2 className="w-7 h-7 animate-spin text-[#059669]" />
          <span>Memuat Pusat Konten Admin dari Supabase...</span>
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="p-6 max-w-xl mx-auto">
        <div className={`rounded-2xl p-6 space-y-3 ${cardCls}`}>
          <div className="flex items-center gap-2 text-rose-600 font-bold text-sm">
            <AlertTriangle className="w-5 h-5" />
            <span>Gagal Memuat Data Content Hub</span>
          </div>
          <p className={`text-xs ${mutedCls}`}>{error}</p>
          <button
            type="button"
            onClick={() => void refreshState()}
            className="px-4 py-2 rounded-xl bg-[#059669] text-white text-xs font-semibold cursor-pointer"
          >
            Coba Lagi
          </button>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const reviewItems = data.items.filter(
    (item) => item.status !== "published" && !skippedIds.includes(item.id),
  );
  const reviewItem = reviewItems.find((item) => item.id === reviewId) || reviewItems[0] || null;
  const reviewCaptionKey = `${reviewItem?.id || ""}:${reviewPlatform}`;
  const reviewCaption = reviewCaptionDraft?.key === reviewCaptionKey
    ? reviewCaptionDraft.value
    : reviewItem?.platform_variants_json?.captions?.[reviewPlatform] || "";
  const connectedPlatforms = data.accounts.filter((account) => account.connection_status === "connected");
  const connectedPlatformKeys = connectedPlatforms.map((account) => account.platform);
  const activePlatformKeys = (selectedPlatformKeys || connectedPlatformKeys).filter((platform) =>
    connectedPlatformKeys.includes(platform),
  );
  const reviewQueue = reviewItems.filter((item) => item.status === "ready" || item.status === "scheduled");

  const handlePlatformOAuth = async (platform: PlatformKey) => {
    const res = await callAction<{ authorizeUrl?: string }>(
      "oauth_start",
      `/api/admin/content/oauth/${platform}/start`,
      { method: "POST", body: "{}" },
    );
    if (res?.authorizeUrl && typeof window !== "undefined") {
      window.location.href = res.authorizeUrl;
    }
  };

  const handlePlatformBadge = (platform: PlatformKey) => {
    if (!connectedPlatformKeys.includes(platform)) {
      void handlePlatformOAuth(platform);
      return;
    }
    setSelectedPlatformKeys((current) => {
      const active = current || connectedPlatformKeys;
      return active.includes(platform)
        ? active.filter((key) => key !== platform)
        : [...active, platform];
    });
  };

  const handleSetup = async () => {
    if (!setupFolderLink.trim()) {
      notify("Tempel link folder Google Drive terlebih dahulu.", "amber");
      return;
    }
    setSetupStep("syncing");
    const saved = await callAction(
      "setup_save",
      "/api/admin/content/settings",
      {
        method: "POST",
        body: JSON.stringify({
          settings: {
            drive_root_folder_name: "Folder Konten Froyek",
            drive_root_folder_id: setupFolderLink.trim(),
            queue_paused: true,
          },
        }),
      },
      "Folder tersimpan. Antrean tetap dijeda untuk review.",
    );
    if (!saved) {
      setSetupStep("idle");
      return;
    }
    const synced = await callAction(
      "setup_sync",
      "/api/admin/content/drive/sync",
      { method: "POST", body: JSON.stringify({ rootFolderId: setupFolderLink.trim() }) },
      "Drive selesai dipindai.",
    );
    if (!synced) {
      setSetupStep("idle");
      return;
    }

    // Drive sync and content review are useful before any social account is connected.
    if (activePlatformKeys.length === 0) {
      setSetupStep("review");
      setActiveTab("studio");
      notify("Drive selesai dipindai. Konten siap direview; hubungkan platform nanti untuk menjadwalkan.", "emerald");
      setReviewId(null);
      return;
    }

    const scheduled = await callAction(
      "setup_schedule",
      "/api/admin/content/schedule",
      {
        method: "POST",
        body: JSON.stringify({
          action: "auto_plan",
          platforms: activePlatformKeys,
        }),
      },
      "Draft sudah dimasukkan ke review dan rencana jadwal dibuat.",
    );
    if (scheduled) {
      setSetupStep("review");
      setActiveTab("studio");
      setReviewId(null);
    } else {
      setSetupStep("idle");
    }
  };

  const handleDriveOAuth = async () => {
    const res = await callAction<{ authorizeUrl?: string }>(
      "drive_oauth_start",
      "/api/admin/content/oauth/drive/start",
      { method: "POST", body: "{}" },
    );
    if (res?.authorizeUrl && typeof window !== "undefined") {
      window.location.href = res.authorizeUrl;
    } else if (res) {
      notify("Server tidak mengembalikan URL otorisasi Google Drive.", "rose");
    }
  };

  const handleReviewSelection = (id: string) => {
    setReviewId(id);
  };

  const handleReviewPlatform = (platform: PlatformKey) => {
    setReviewPlatform(platform);
  };

  const handleApproveReview = async () => {
    if (!reviewItem) return;
    const result = await callAction(
      "review_approve",
      "/api/admin/content/items",
      {
        method: "PATCH",
        body: JSON.stringify({
          id: reviewItem.id,
          captions: { [reviewPlatform]: reviewCaption },
          status: reviewItem.status === "scheduled" ? "scheduled" : "ready",
        }),
      },
      "Konten disetujui dan siap diluncurkan.",
    );
    if (result) {
      setReviewCaptionDraft(null);
    }
  };

  const handleSkipReview = async () => {
    if (!reviewItem) return;
    const queuedJobs = data.publishes.filter(
      (publish) => publish.content_id === reviewItem.id && publish.status !== "published",
    );
    for (const publish of queuedJobs) {
      const removed = await callAction(
        "review_skip_job",
        `/api/admin/content/schedule?id=${encodeURIComponent(publish.id)}`,
        { method: "DELETE" },
      );
      if (!removed) return;
    }
    const demoted = await callAction(
      "review_skip_item",
      "/api/admin/content/items",
      { method: "PATCH", body: JSON.stringify({ id: reviewItem.id, status: "draft" }) },
      "Item dilewati dan job non-published dikeluarkan dari antrean.",
    );
    if (demoted) {
      setSkippedIds((current) => [...new Set([...current, reviewItem.id])]);
    }
  };

  const handleLaunch = async () => {
    if (activePlatformKeys.length === 0) {
      notify("Hubungkan dan pilih minimal satu platform sebelum Launch.", "amber");
      setActiveTab("akun");
      return;
    }
    if (reviewQueue.length === 0) {
      notify("Antrean review kosong. Jalankan setup atau siapkan konten terlebih dahulu.", "amber");
      return;
    }
    if (!confirm(`Setujui batch ${reviewQueue.length} konten yang terlihat di antrean review untuk ${activePlatformKeys.map((platform) => PLATFORM_META[platform].name).join(", ")}? Konten yang sudah direview individual tetap memakai edit/skip.`)) return;
    const scheduled = await callAction(
      "launch_schedule",
      "/api/admin/content/schedule",
      {
        method: "POST",
        body: JSON.stringify({
          action: "auto_plan",
          platforms: activePlatformKeys,
        }),
      },
      "Batch antrean review disetujui dan jadwal direncanakan.",
    );
    if (!scheduled) return;
    const launched = await callAction(
      "launch_unpause",
      "/api/admin/content/settings",
      { method: "POST", body: JSON.stringify({ settings: { queue_paused: false } }) },
      "Auto-Pilot aktif. Konten berjalan sesuai antrean WIB.",
    );
    if (launched) setActiveTab("jadwal");
  };

  return (
    <div className="p-4 sm:p-6 space-y-5 pb-16 max-w-[1440px] mx-auto">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-md">
          <div
            className={`flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-xl border text-xs font-semibold ${
              toast.tone === "amber"
                ? "bg-amber-500 text-slate-950 border-amber-400"
                : toast.tone === "rose"
                ? "bg-rose-600 text-white border-rose-500"
                : "bg-slate-900 text-white border-emerald-500/50"
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{toast.msg}</span>
          </div>
        </div>
      )}

      {/* HEADER RINGKAS */}
      <div className={`rounded-2xl p-4 sm:p-5 shadow-xs space-y-3.5 ${cardCls}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className={`text-[11px] font-semibold ${mutedCls}`}>
              Admin Froyek · <span className="text-[#059669]">/admin/konten-sosmed</span>
            </div>
            <h1 className="text-lg sm:text-xl font-bold tracking-tight mt-0.5">
              Pusat Konten Multi-Platform &amp; Google Drive
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${
                stats.workerOnline
                  ? "bg-emerald-500/10 text-[#059669] border-emerald-500/30"
                  : `${subCls}`
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  stats.workerOnline ? "bg-[#059669] animate-pulse" : "bg-slate-400"
                }`}
              />
              {stats.workerOnline
                ? `MCP Worker Online · ${data.workers.find((worker) => Date.now() - new Date(worker.last_heartbeat_at).getTime() < 5 * 60_000)?.host_label || "host tidak diketahui"}`
                : `Server API · ${Object.values(data.vaultHints).some((hint) => hint.source === "env") ? "env tersedia, worker offline" : "env belum terdeteksi"}`}
            </span>

            <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${subCls}`}>
              <Cpu className="w-3.5 h-3.5 text-[#059669]" />
              Akun: {stats.connectedAccounts}/4 · Ready: {stats.readyCount} · Tayang: {stats.publishedCount}
            </span>

            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() =>
                void callAction(
                  "drive_sync",
                  "/api/admin/content/drive/sync",
                  { method: "POST", body: "{}" },
                  "Sinkronisasi Google Drive selesai!",
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#059669] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busyKey === "drive_sync" ? "animate-spin" : ""}`} />
              Sync Drive
            </button>
          </div>
        </div>

        {/* 4 TAB BERSIH */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {(
            [
              { id: "jadwal", label: "1. Jadwal & Antrean", icon: Calendar },
              { id: "studio", label: "2. Studio & Drive", icon: Film },
              { id: "akun", label: "3. Akun & Otomasi", icon: Link2 },
              { id: "analitik", label: "4. Riset & Analitik", icon: Activity },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                  active ? "bg-[#059669] text-white shadow-xs" : `${subCls} hover:border-[#059669]`
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* BANNER KILL SWITCH SERVER */}
      {data.settings.queue_paused && (
        <div className="rounded-xl bg-amber-500 text-slate-950 px-4 py-3 text-xs font-bold flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>KILL SWITCH AKTIF: Seluruh auto-upload terjadwal di server &amp; worker sedang dijeda.</span>
          </div>
        </div>
      )}

      <div className={`rounded-2xl p-4 sm:p-5 shadow-xs space-y-4 ${cardCls}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className={`text-[11px] font-bold uppercase tracking-[0.12em] ${mutedCls}`}>Content cockpit</div>
            <h2 className="text-base sm:text-lg font-bold mt-1">Setup 1 Menit <span className={mutedCls}>→</span> Review <span className={mutedCls}>→</span> Launch</h2>
            <p className={`text-xs mt-1 max-w-2xl ${mutedCls}`}>Tempel satu link folder Drive. Server menyiapkan video, caption, dan jadwal, lalu menahan antrean sampai Anda menyetujui konten.</p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 text-[#059669] border border-emerald-500/20 text-[10px] font-bold">
            <ShieldCheck className="w-3.5 h-3.5" /> Server-prepared
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {[
            { label: "Drive", ready: Boolean(data.settings.drive_root_folder_id), detail: data.settings.drive_root_folder_name || "Folder belum dipilih", icon: FolderOpen },
            { label: "Platform", ready: activePlatformKeys.length > 0, detail: activePlatformKeys.length > 0 ? `${activePlatformKeys.length}/${connectedPlatforms.length || 4} platform dipilih` : "Opsional untuk sync & review Drive", icon: Link2 },
            { label: "Engine", ready: !data.settings.queue_paused && stats.workerOnline, detail: data.settings.queue_paused ? "PAUSED (Mode Review Aman)" : "AKTIF OTONOM (5 Slot WIB/Hari)", icon: Cpu },
          ].map((indicator) => {
            const Icon = indicator.icon;
            return (
              <div key={indicator.label} className={`p-3 rounded-xl flex items-center gap-2.5 ${subCls}`}>
                <Icon className={`w-4 h-4 ${indicator.ready ? "text-[#059669]" : "text-amber-500"}`} />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-bold"><span>{indicator.label}</span><span className={`w-1.5 h-1.5 rounded-full ${indicator.ready ? "bg-[#059669]" : "bg-amber-500"}`} /></div>
                  <div className={`text-[10.5px] truncate ${mutedCls}`}>{indicator.detail}</div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className={`text-[10px] font-bold uppercase tracking-[0.12em] ${mutedCls}`}>Platform Launch</span>
          {(["youtube", "tiktok", "instagram", "facebook"] as const).map((platform) => {
            const meta = PLATFORM_META[platform];
            const connected = connectedPlatformKeys.includes(platform);
            const selected = activePlatformKeys.includes(platform);
            return (
              <button
                key={platform}
                type="button"
                disabled={busyKey !== null}
                onClick={() => handlePlatformBadge(platform)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[10px] font-bold cursor-pointer disabled:opacity-50 ${
                  connected && selected
                    ? `${meta.badgeCls} border-transparent`
                    : connected
                    ? "bg-emerald-500/10 text-[#059669] border-emerald-500/40"
                    : "bg-slate-500/10 text-slate-500 border-slate-400/40"
                }`}
                title={connected ? "Klik untuk memilih atau melepas platform" : `Hubungkan ${meta.name} via OAuth`}
              >
                <span>{meta.short}</span>
                <span>{connected ? (selected ? "Connected" : "Connected · Pilih") : "Needs connect"}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            value={setupFolderLink}
            onChange={(event) => setSetupFolderLink(event.target.value)}
            placeholder="Tempel link folder Google Drive..."
            aria-label="Link folder Google Drive untuk setup"
            className={`flex-1 px-3.5 py-3 rounded-xl text-xs font-mono ${subCls}`}
          />
          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => void handleSetup()}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#059669] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {setupStep === "syncing" ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
              {setupStep === "syncing" ? "Menyiapkan..." : "Sync + Siapkan Review"}
            </button>
            <button
              type="button"
              disabled={busyKey !== null}
              aria-busy={busyKey === "drive_oauth_start"}
              onClick={() => void handleDriveOAuth()}
              className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-[#059669]/30 text-[#059669] dark:text-emerald-400 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {busyKey === "drive_oauth_start" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Link2 className="w-4 h-4" />}
              {busyKey === "drive_oauth_start" ? "Menghubungkan..." : "Hubungkan Akun Google"}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          <div className={`xl:col-span-4 rounded-xl p-3 space-y-2 ${subCls}`}>
            <div className="flex items-center justify-between"><h3 className="text-xs font-bold">Review Konten ({reviewItems.length})</h3><span className={`text-[10px] ${mutedCls}`}>{setupStep === "review" ? "Setup selesai" : "Antrean aman"}</span></div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">{reviewQueue.length} item siap ditinjau dari {reviewItems.length} item terbuka</div>
            <div className="space-y-1.5 max-h-80 overflow-y-auto">
              {reviewItems.map((item) => (
                <button key={item.id} type="button" onClick={() => handleReviewSelection(item.id)} className={`w-full text-left p-2 rounded-lg border cursor-pointer ${item.id === reviewItem?.id ? "border-[#059669] bg-emerald-500/10" : cardCls}`}>
                  <div className="flex items-center justify-between gap-2"><span className="text-[10px] font-mono text-[#059669]">{item.code_slug}</span><span className="text-[9px] font-bold uppercase">{item.status}</span></div>
                  <div className="text-xs font-semibold truncate mt-0.5">{item.title || "Tanpa judul"}</div>
                </button>
              ))}
              {reviewItems.length === 0 && <div className={`text-[11px] text-center py-5 ${mutedCls}`}>Belum ada konten untuk direview. Jalankan setup atau buka Studio &amp; Drive.</div>}
            </div>
          </div>

          <div className={`xl:col-span-8 rounded-xl p-3 space-y-3 ${subCls}`}>
            {reviewItem ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2"><div><div className="text-sm font-bold">{reviewItem.title}</div><div className={`text-[10.5px] ${mutedCls}`}>{reviewItem.angle_label} · {reviewItem.duration_sec}s · {reviewItem.width}×{reviewItem.height}</div></div><button type="button" onClick={() => { setStudioFocusId(reviewItem.id); setActiveTab("studio"); }} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer bg-emerald-500/10 text-[#059669]"><Eye className="w-3.5 h-3.5" />Buka editor lengkap</button></div>
                <div className="grid grid-cols-1 md:grid-cols-[150px_1fr] gap-3">
                  <div className="relative aspect-[9/16] max-h-52 rounded-xl overflow-hidden bg-slate-950">
                    {reviewItem.drive_file_id && data.streamToken ? <video src={`/api/admin/content/drive/stream/${encodeURIComponent(reviewItem.drive_file_id)}?token=${encodeURIComponent(data.streamToken)}`} controls playsInline preload="metadata" className="w-full h-full object-cover" /> : <div className="h-full flex items-center justify-center p-3 text-center text-[10px] text-emerald-300">Preview video muncul setelah Drive selesai sync.</div>}
                  </div>
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-1">{(["tiktok", "youtube", "instagram", "facebook"] as const).map((platform) => <button key={platform} type="button" onClick={() => handleReviewPlatform(platform)} className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${reviewPlatform === platform ? "bg-[#059669] text-white" : cardCls}`}>{platform.toUpperCase()}</button>)}</div>
                    <textarea value={reviewCaption} onChange={(event) => setReviewCaptionDraft({ key: reviewCaptionKey, value: event.target.value })} rows={4} aria-label="Editor caption review" className={`w-full p-2.5 rounded-xl text-xs leading-relaxed ${cardCls}`} />
                    <div className="flex flex-wrap gap-2">
                       <button type="button" onClick={() => void handleApproveReview()} disabled={busyKey !== null || !reviewItem.audit_no_overclaim_ok} title={!reviewItem.audit_no_overclaim_ok ? "Perbaiki guardrail anti-overclaim di editor sebelum approve." : undefined} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#059669] text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"><CheckCircle2 className="w-3.5 h-3.5" />Setujui item</button>
                      <button type="button" disabled={busyKey !== null} onClick={() => void handleSkipReview()} className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-50 ${cardCls}`}><SkipForward className="w-3.5 h-3.5" />Lewati</button>
                      <button type="button" onClick={() => { if (confirm(`Hapus item ${reviewItem.code_slug}?`)) void callAction("review_delete", `/api/admin/content/items?id=${encodeURIComponent(reviewItem.id)}`, { method: "DELETE" }, "Item konten dihapus."); }} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[11px] font-semibold text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" />Hapus</button>
                    </div>
                  </div>
                </div>
              </>
            ) : <div className={`py-8 text-center text-xs ${mutedCls}`}>Review akan terisi setelah folder berhasil disinkronkan.</div>}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-4 rounded-xl border-2 border-emerald-400 bg-slate-950 text-white shadow-lg shadow-emerald-950/20">
          <div><div className="text-sm font-extrabold">Setujui antrean review sebagai satu batch</div><div className="text-[11px] text-slate-200 mt-1">{reviewQueue.length} item · Kanal: {activePlatformKeys.map((platform) => PLATFORM_META[platform].name).join(", ") || "belum dipilih"}. Persetujuan ini merencanakan seluruh batch yang tampil, lalu membuka antrean.</div></div>
           <button type="button" disabled={busyKey !== null || reviewQueue.length === 0 || activePlatformKeys.length === 0} onClick={() => void handleLaunch()} className="inline-flex shrink-0 items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-400 text-slate-950 text-sm font-extrabold ring-2 ring-white/70 hover:bg-emerald-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300 cursor-pointer disabled:opacity-40"><Rocket className="w-4 h-4" />Setujui Batch &amp; Launch</button>
        </div>

        <details className={`rounded-xl p-3 ${subCls}`}>
          <summary className="cursor-pointer text-xs font-bold flex items-center gap-2">Advanced JSON / Vault <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-[#059669] text-[9px]">server-prepared</span></summary>
          <p className={`mt-2 text-[11px] ${mutedCls}`}>Impor metadata JSON dan konfigurasi folder tetap menggunakan Studio &amp; Drive. Kredensial hanya ditulis melalui Server Vault terenkripsi. Antrean yang dijeda hanya dapat dibuka melalui persetujuan batch di cockpit.</p>
          <div className="flex flex-wrap gap-2 mt-2">
            <button type="button" onClick={() => setActiveTab("studio")} className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${cardCls}`}>Advanced Studio / JSON</button>
            <button type="button" onClick={() => setActiveTab("akun")} className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${cardCls}`}>Accounts / Vault</button>
          </div>
        </details>
      </div>

      {/* TAB CONTENT (LAZY CONDITIONAL RENDER) */}
      {activeTab === "jadwal" && (
        <ScheduleQueuePanel
          settings={data.settings}
          items={data.items}
          publishes={data.publishes}
          busyKey={busyKey}
          onAssignSlot={(payload) =>
            callAction(
              "assign_slot",
              "/api/admin/content/schedule",
              { method: "POST", body: JSON.stringify({ action: "assign_slot", ...payload }) },
              `Jadwal ${payload.date} jam ${payload.slotWib} WIB disimpan.`,
            )
          }
          onAutoFill={(dates, platforms) =>
            callAction(
              "auto_fill",
              "/api/admin/content/schedule",
              { method: "POST", body: JSON.stringify({ action: "auto_fill", dates, platforms }) },
              "Auto-Isi jadwal WIB selesai.",
            )
          }
          onPublishNow={(publishId) =>
            callAction(
              "publish_now",
              "/api/admin/content/schedule",
              { method: "POST", body: JSON.stringify({ action: "publish_now", publishId }) },
              "Eksekusi upload selesai.",
            )
          }
          onRetryFailed={() =>
            callAction(
              "retry_failed",
              "/api/admin/content/schedule",
              { method: "POST", body: JSON.stringify({ action: "retry_failed" }) },
              "Retry job gagal selesai.",
            )
          }
          onRunDueTick={() =>
            callAction(
              "tick",
              "/api/cron/content-tick",
              { method: "POST", body: "{}" },
              "Pemeriksaan slot jatuh tempo selesai.",
            )
          }
          onDeleteJob={(id) =>
            callAction(
              "delete_job",
              `/api/admin/content/schedule?id=${encodeURIComponent(id)}`,
              { method: "DELETE" },
              "Job dihapus dari antrean.",
            )
          }
          onToggleQueuePause={(paused) =>
            callAction(
              "toggle_pause",
              "/api/admin/content/settings",
              { method: "POST", body: JSON.stringify({ settings: { queue_paused: paused } }) },
              paused ? "Kill Switch diaktifkan di server." : "Kill Switch dimatikan.",
            )
          }
        />
      )}

      {activeTab === "studio" && (
        <StudioDrivePanel
          settings={data.settings}
          streamToken={data.streamToken}
          vaultHints={data.vaultHints}
          items={data.items}
          busyKey={busyKey}
          initialItemId={studioFocusId}
          onSaveDriveConfig={(patch) =>
            callAction(
              "save_settings",
              "/api/admin/content/settings",
              { method: "POST", body: JSON.stringify({ settings: patch }) },
              "Pengaturan folder Google Drive disimpan.",
            )
          }
          onSyncDrive={() =>
            callAction(
              "drive_sync",
              "/api/admin/content/drive/sync",
              { method: "POST", body: "{}" },
              "Sinkronisasi Google Drive selesai!",
            )
          }
          onSearchDriveFolders={(query) =>
            callAction<{ folders: DriveFolderOption[] }>(
              "drive_folders_search",
              `/api/admin/content/drive/folders?q=${encodeURIComponent(query)}`,
              { method: "GET" },
            )
          }
          onImportSidecar={async (sidecarJsonText) => {
            const res = await callAction<{ item?: any }>(
              "import_sidecar",
              "/api/admin/content/items",
              {
                method: "POST",
                body: JSON.stringify({ action: "import_sidecar", sidecarJsonText }),
              },
              "Sidecar .froyek.json tervalidasi & tersimpan di database.",
            );
            return res?.item || null;
          }}
          onBatchIngest={(filenames, angle) =>
            callAction(
              "batch_ingest",
              "/api/admin/content/items",
              { method: "POST", body: JSON.stringify({ action: "batch_ingest", filenames, angle }) },
              "Draf nama file disimpan ke database.",
            )
          }
          onUpdateItem={(patch) =>
            callAction(
              "update_item",
              "/api/admin/content/items",
              { method: "PATCH", body: JSON.stringify(patch) },
              "Perubahan konten & caption disimpan.",
            )
          }
          onDeleteItem={(id) =>
            callAction(
              "delete_item",
              `/api/admin/content/items?id=${encodeURIComponent(id)}`,
              { method: "DELETE" },
              "Item konten dihapus.",
            )
          }
          onGoSchedule={() => setActiveTab("jadwal")}
          onNotify={notify}
        />
      )}

      {activeTab === "akun" && (
        <AccountsVaultPanel
          accounts={data.accounts}
          workers={data.workers}
          vaultHints={data.vaultHints}
          busyKey={busyKey}
          onStartOAuth={async (platform: PlatformKey) => {
            const res = await callAction<{ authorizeUrl?: string }>(
              "oauth_start",
              `/api/admin/content/oauth/${platform}/start`,
              { method: "POST", body: "{}" },
            );
            if (res?.authorizeUrl && typeof window !== "undefined") {
              window.location.href = res.authorizeUrl;
            }
          }}
          onConnectManual={(payload) =>
            callAction(
              "connect_manual",
              "/api/admin/content/accounts",
              { method: "POST", body: JSON.stringify({ action: "connect_manual", ...payload }) },
              `Akun ${payload.platform} terverifikasi & disimpan.`,
            )
          }
          onRefreshAccount={(accountId) =>
            callAction(
              "refresh_acc",
              "/api/admin/content/accounts",
              { method: "POST", body: JSON.stringify({ action: "refresh_token", accountId }) },
              "Status token diperbarui.",
            )
          }
          onChangeAuthMode={(accountId, authMode) =>
            callAction(
              "auth_mode",
              "/api/admin/content/accounts",
              { method: "PATCH", body: JSON.stringify({ accountId, authMode }) },
              "Mode upload akun diperbarui.",
            )
          }
          onRequestStudioQr={(platform, accountId) =>
            callAction(
              "req_qr",
              "/api/admin/content/accounts",
              {
                method: "POST",
                body: JSON.stringify({ action: "request_studio_qr", platform, accountId }),
              },
              "Permintaan sesi QR Playwright dicatat untuk Worker.",
            )
          }
          onDeleteAccount={(id) =>
            callAction(
              "del_acc",
              `/api/admin/content/accounts?id=${encodeURIComponent(id)}`,
              { method: "DELETE" },
              "Akun diputuskan.",
            )
          }
          onSaveVaultSecrets={(vaultSecrets) =>
            callAction(
              "save_settings",
              "/api/admin/content/settings",
              { method: "POST", body: JSON.stringify({ vaultSecrets }) },
              "Kredensial terenkripsi disimpan ke Server Vault.",
            )
          }
          onExecMcpTool={(tool, args) =>
            callAction(
              "mcp_exec",
              "/api/admin/content/mcp-exec",
              { method: "POST", body: JSON.stringify({ tool, args }) },
              `Tool ${tool} selesai dijalankan.`,
            )
          }
          onNotify={notify}
        />
      )}

      {activeTab === "analitik" && (
        <AnalyticsResearchPanel
          summary={data.analyticsSummary}
          research={data.research}
          busyKey={busyKey}
          apifyConfigured={Boolean(data.vaultHints.apify_token?.configured)}
          onSyncAnalytics={() =>
            callAction(
              "analytics_sync",
              "/api/admin/content/analytics/sync",
              { method: "POST", body: "{}" },
              "Sinkronisasi metrik analitik selesai.",
            )
          }
          onCreateResearch={(payload) =>
            callAction(
              "create_research",
              "/api/admin/content/research",
              { method: "POST", body: JSON.stringify({ action: "create_manual", ...payload }) },
              "Hook riset disimpan ke database.",
            )
          }
          onScrapeApify={(payload) =>
            callAction(
              "scrape_apify",
              "/api/admin/content/research",
              { method: "POST", body: JSON.stringify({ action: "scrape_apify", ...payload }) },
              "Riset Apify berhasil ditarik.",
            )
          }
          onConvertResearchToDraft={async (researchId) => {
            const res = await callAction<{ item?: { id: string } }>(
              "convert_research",
              "/api/admin/content/research",
              {
                method: "POST",
                body: JSON.stringify({ action: "convert_to_draft", researchId }),
              },
              "Draf video dibuat dari hook riset.",
            );
            if (res?.item?.id) {
              setStudioFocusId(res.item.id);
              setActiveTab("studio");
            }
          }}
          onDeleteResearch={(id) =>
            callAction(
              "del_research",
              `/api/admin/content/research?id=${encodeURIComponent(id)}`,
              { method: "DELETE" },
              "Entri riset dihapus.",
            )
          }
        />
      )}
    </div>
  );
}
