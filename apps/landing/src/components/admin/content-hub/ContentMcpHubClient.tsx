"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Cpu,
  Film,
  Link2,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { AccountsVaultPanel } from "./AccountsVaultPanel";
import { AnalyticsResearchPanel } from "./AnalyticsResearchPanel";
import { ScheduleQueuePanel } from "./ScheduleQueuePanel";
import { StudioDrivePanel } from "./StudioDrivePanel";
import type { DriveFolderOption, HubTabId, PlatformKey } from "./types";
import { useContentHub } from "./useContentHub";

export function ContentMcpHubClient() {
  const [activeTab, setActiveTab] = useState<HubTabId>("jadwal");
  const [studioFocusId, setStudioFocusId] = useState<string | null>(null);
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
              {stats.workerOnline ? "MCP Worker Online" : "Server API Mode"}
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
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={() =>
              void callAction(
                "toggle_pause",
                "/api/admin/content/settings",
                { method: "POST", body: JSON.stringify({ settings: { queue_paused: false } }) },
                "Antrean auto-upload kembali aktif.",
              )
            }
            className="px-3 py-1 rounded-lg bg-slate-950 text-white text-[11px] font-bold cursor-pointer"
          >
            Lanjutkan Antrean
          </button>
        </div>
      )}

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
