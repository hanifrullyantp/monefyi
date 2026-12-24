"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileCode,
  FolderOpen,
  HardDrive,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  UploadCloud,
  Wand2,
  X,
} from "lucide-react";
import {
  buildAiSidecarPrompt,
  FROYEK_7_ANGLES,
  OVERCLAIM_CLIENT_RULES,
  type ContentItem,
  type ContentSettings,
  type DriveFolderOption,
  type PlatformKey,
  type VaultHintItem,
} from "./types";

interface Props {
  settings: ContentSettings;
  streamToken: string;
  vaultHints: Record<string, VaultHintItem>;
  items: ContentItem[];
  busyKey: string | null;
  initialItemId?: string | null;
  onSaveDriveConfig: (patch: {
    drive_root_folder_name: string;
    drive_root_folder_id: string;
    drive_poll_interval_min: number;
  }) => Promise<unknown>;
  onSyncDrive: () => Promise<unknown>;
  onSearchDriveFolders: (query: string) => Promise<{ folders: DriveFolderOption[] } | null>;
  onImportSidecar: (sidecarJsonText: string) => Promise<ContentItem | null>;
  onBatchIngest: (filenames: string[], angle: string) => Promise<unknown>;
  onUpdateItem: (patch: {
    id: string;
    title?: string;
    captions?: Partial<Record<PlatformKey, string>>;
    autoFixOverclaim?: boolean;
    status?: string;
  }) => Promise<unknown>;
  onDeleteItem: (id: string) => Promise<unknown>;
  onGoSchedule: () => void;
  onNotify: (msg: string, tone?: "emerald" | "amber" | "rose") => void;
}

const SAMPLE_SIDECAR_TEMPLATE = JSON.stringify(
  {
    schema_version: "froyek.content.v1",
    filename: "selisih_besi_beton_009_0.mp4",
    wave: 2,
    angle: "1. RAB & HPP Anti-Boncos",
    title: "Cek Jumlah Besi Beton Sebelum Cor Dimulai",
    duration_sec: 34,
    cover_second: 6,
    cover_headline: "CEK VOLUME BESI SEBELUM COR",
    ui_card_metric: "Besi D13 Cocok RAP",
    ui_card_sub: "Selisih Pagu vs Belanja: Rp 0",
    preferred_slot_wib: "11:30",
    beats: [
      { sec: 0, text: "Besi Datang Langsung Cor?" },
      { sec: 6, text: "Cek Jumlah Batang & Diameter" },
      { sec: 14, text: "Cocokkan Surat Jalan ke RAP" },
      { sec: 24, text: "Margin Proyek Tetap Aman" },
    ],
    captions: {
      tiktok:
        "Sebelum pengecoran dimulai, biasakan cocokkan surat jalan besi dengan pos RAP proyek. #froyek #kontraktorindonesia #rabrumah",
      youtube: "Cara Cek Volume Besi Beton dengan Pos RAP Sebelum Cor #Shorts",
      instagram:
        "Selisih beberapa batang besi bisa menggerus margin proyek.\n\n#froyek #manajemenproyek #kontraktor",
      facebook:
        "Langkah praktis mencocokkan pengiriman material besi beton dengan anggaran RAP harian di Froyek.",
    },
  },
  null,
  2,
);

export function StudioDrivePanel({
  settings,
  streamToken,
  vaultHints,
  items,
  busyKey,
  initialItemId,
  onSaveDriveConfig,
  onSyncDrive,
  onSearchDriveFolders,
  onImportSidecar,
  onBatchIngest,
  onUpdateItem,
  onDeleteItem,
  onGoSchedule,
  onNotify,
}: Props) {
  const [driveOpen, setDriveOpen] = useState(false);
  const [folderName, setFolderName] = useState(settings.drive_root_folder_name);
  const [folderId, setFolderId] = useState(settings.drive_root_folder_id);
  const [pollMin, setPollMin] = useState(settings.drive_poll_interval_min);
  const [folderQuery, setFolderQuery] = useState("");
  const [folderOptions, setFolderOptions] = useState<DriveFolderOption[] | null>(null);
  const [folderSearching, setFolderSearching] = useState(false);

  useEffect(() => {
    setFolderName(settings.drive_root_folder_name);
    setFolderId(settings.drive_root_folder_id);
    setPollMin(settings.drive_poll_interval_min);
  }, [settings]);

  const handleSearchFolders = async () => {
    setFolderSearching(true);
    try {
      const res = await onSearchDriveFolders(folderQuery);
      setFolderOptions(res?.folders || []);
    } finally {
      setFolderSearching(false);
    }
  };

  const handlePickFolder = async (opt: DriveFolderOption) => {
    setFolderName(opt.name);
    setFolderId(opt.id);
    await onSaveDriveConfig({
      drive_root_folder_name: opt.name,
      drive_root_folder_id: opt.id,
      drive_poll_interval_min: pollMin,
    });
    await onSyncDrive();
  };

  const [selectedId, setSelectedId] = useState<string | null>(initialItemId || items[0]?.id || null);
  useEffect(() => {
    if (initialItemId) setSelectedId(initialItemId);
    else if (!selectedId && items[0]?.id) setSelectedId(items[0].id);
  }, [initialItemId, items, selectedId]);

  const selected = useMemo(
    () => items.find((i) => i.id === selectedId) || items[0] || null,
    [items, selectedId],
  );

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [editorPlatform, setEditorPlatform] = useState<PlatformKey>("tiktok");
  const [draftCaptions, setDraftCaptions] = useState<Record<PlatformKey, string>>({
    tiktok: "",
    youtube: "",
    instagram: "",
    facebook: "",
  });
  const [draftTitle, setDraftTitle] = useState("");
  const [scrubSecond, setScrubSecond] = useState(0);
  const [overlaySafe45, setOverlaySafe45] = useState(true);
  const [overlayMargin80, setOverlayMargin80] = useState(false);
  const [videoMetaInfo, setVideoMetaInfo] = useState<{ w: number; h: number; dur: number } | null>(
    null,
  );

  useEffect(() => {
    if (!selected) return;
    setDraftTitle(selected.title || "");
    const c = selected.platform_variants_json?.captions || {};
    setDraftCaptions({
      tiktok: c.tiktok || "",
      youtube: c.youtube || "",
      instagram: c.instagram || "",
      facebook: c.facebook || "",
    });
    setScrubSecond(selected.cover_second || 0);
    setVideoMetaInfo(null);
  }, [selected]);

  // Modal Sidecar / Prompt AI & Quick Batch
  const [sidecarModal, setSidecarModal] = useState(false);
  const [sidecarTab, setSidecarTab] = useState<"import" | "prompt">("import");
  const [sidecarText, setSidecarText] = useState(SAMPLE_SIDECAR_TEMPLATE);
  const [promptSpec, setPromptSpec] = useState({
    topicSlug: "selisih_besi_beton",
    seqNum: 9,
    wave: 2,
    angle: FROYEK_7_ANGLES[0] as string,
    rawIdea: "Mandor langsung cor padahal jumlah batang besi beton D13 di surat jalan belum dicocokkan dengan pagu RAP proyek.",
  });
  const [batchText, setBatchText] = useState("");
  const [batchAngle, setBatchAngle] = useState<string>(FROYEK_7_ANGLES[0]);

  const filteredItems = useMemo(
    () =>
      items.filter((it) => {
        if (statusFilter !== "all" && it.status !== statusFilter) return false;
        if (
          searchTerm &&
          !`${it.code_slug} ${it.title} ${it.angle_label}`
            .toLowerCase()
            .includes(searchTerm.toLowerCase())
        ) {
          return false;
        }
        return true;
      }),
    [items, searchTerm, statusFilter],
  );

  const overclaimHits = useMemo(() => {
    const joined = `${draftTitle} ${Object.values(draftCaptions).join(" ")}`;
    return OVERCLAIM_CLIENT_RULES.filter((r) => new RegExp(r.pattern, "i").test(joined));
  }, [draftTitle, draftCaptions]);

  const activeBeatText = useMemo(() => {
    if (!selected?.beats_json?.length) return draftTitle;
    let txt = selected.beats_json[0]?.text || draftTitle;
    for (const b of selected.beats_json) {
      if (scrubSecond >= b.sec) txt = b.text;
    }
    return txt;
  }, [selected, scrubSecond, draftTitle]);

  const driveConfigured = Boolean(
    vaultHints.gdrive_service_account_json?.configured && settings.drive_root_folder_id,
  );

  const cardCls =
    "bg-white dark:bg-slate-900 border border-[#E5EAE8] dark:border-slate-800 text-[#0F172A] dark:text-slate-100";
  const subCls =
    "bg-[#F4F7F5] dark:bg-slate-800/70 border border-[#E5EAE8] dark:border-slate-700 text-[#0F172A] dark:text-slate-200";
  const mutedCls = "text-[#5B6B7A] dark:text-slate-400";

  return (
    <div className="space-y-4">
      {/* Bar Atas Google Drive */}
      <div className={`rounded-2xl p-4 shadow-xs space-y-3 ${cardCls}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-[#059669] flex items-center justify-center">
              <HardDrive className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-bold flex items-center gap-2">
                <span>Google Drive Hub: {settings.drive_root_folder_name}</span>
                <a
                  href={
                    folderId.trim()
                      ? `https://drive.google.com/drive/folders/${encodeURIComponent(folderId.trim())}`
                      : "https://drive.google.com/drive/my-drive"
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Buka Google Drive untuk salin Folder ID dari URL"
                  aria-label="Buka Google Drive"
                  className="inline-flex items-center justify-center p-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-[#059669]"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                    driveConfigured
                      ? "bg-emerald-500/15 text-[#059669]"
                      : "bg-amber-500/15 text-amber-600"
                  }`}
                >
                  {driveConfigured ? "Siap Sync" : "Belum Dikonfigurasi"}
                </span>
              </div>
              <p className={`text-[11px] ${mutedCls}`}>
                {settings.drive_last_synced_at
                  ? `Sync terakhir: ${new Date(settings.drive_last_synced_at).toLocaleString("id-ID")} · Imported: ${settings.drive_last_sync_summary?.imported ?? 0}, Karantina: ${settings.drive_last_sync_summary?.quarantined ?? 0}${settings.drive_last_sync_summary?.mode === "direct" ? ` · Folder video langsung (${settings.drive_last_sync_summary?.videosFound ?? 0} video, siap upload)` : ""}`
                  : "Folder video .mp4 langsung (siap upload) atau folder hub 01_INBOX_RAW -> 02_READY_VALIDATED -> 04_PUBLISHED_ARCHIVE"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setDriveOpen((o) => !o)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${subCls}`}
            >
              {driveOpen ? "Tutup Pengaturan" : "Atur Folder ID"}
            </button>
            <button
              type="button"
              onClick={() => setSidecarModal(true)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${subCls}`}
            >
              <FileCode className="w-3.5 h-3.5 text-[#059669]" />
              Impor .froyek.json
            </button>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => void onSyncDrive()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-[#059669] text-white disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busyKey === "drive_sync" ? "animate-spin" : ""}`} />
              {busyKey === "drive_sync" ? "Memindai Drive..." : "Sync Drive"}
            </button>
          </div>
        </div>

        {driveOpen && (
          <div className={`p-3.5 rounded-xl grid grid-cols-1 md:grid-cols-12 gap-3 items-end ${subCls}`}>
            <div className="md:col-span-4">
              <label className={`block text-[11px] font-semibold mb-1 ${mutedCls}`}>Nama Folder Root</label>
              <input
                value={folderName}
                onChange={(e) => setFolderName(e.target.value)}
                className={`w-full px-3 py-2 rounded-xl text-xs ${cardCls}`}
              />
            </div>
            <div className="md:col-span-5">
              <div className="flex items-center justify-between mb-1">
                <label className={`block text-[11px] font-semibold ${mutedCls}`}>
                  Google Drive Root Folder ID
                </label>
                <a
                  href={
                    folderId.trim()
                      ? `https://drive.google.com/drive/folders/${encodeURIComponent(folderId.trim())}`
                      : "https://drive.google.com/drive/my-drive"
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#059669] hover:underline"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Buka Drive</span>
                </a>
              </div>
              <input
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
                placeholder="Tempel ID folder atau URL folder Google Drive..."
                className={`w-full px-3 py-2 rounded-xl text-xs font-mono ${cardCls}`}
              />
            </div>
            <div className="md:col-span-1">
              <label className={`block text-[11px] font-semibold mb-1 ${mutedCls}`}>Poll (m)</label>
              <input
                type="number"
                min={1}
                max={1440}
                value={pollMin}
                onChange={(e) => setPollMin(Number(e.target.value) || 5)}
                className={`w-full px-2.5 py-2 rounded-xl text-xs font-mono ${cardCls}`}
              />
            </div>
            <div className="md:col-span-2">
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() =>
                  void onSaveDriveConfig({
                    drive_root_folder_name: folderName,
                    drive_root_folder_id: folderId,
                    drive_poll_interval_min: pollMin,
                  })
                }
                className="w-full py-2 rounded-xl bg-[#059669] text-white text-xs font-semibold cursor-pointer"
              >
                Simpan Folder
              </button>
            </div>
            <div className="md:col-span-12 pt-1 border-t border-dashed border-black/10">
              <label className={`block text-[11px] font-semibold mb-1 ${mutedCls}`}>
                Cari folder di Google Drive (folder yang sudah dibagikan ke Service Account)
              </label>
              <div className="flex items-center gap-2">
                <input
                  value={folderQuery}
                  onChange={(e) => setFolderQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleSearchFolders();
                  }}
                  placeholder="mis. froyek - 150 Video Final"
                  className={`flex-1 px-3 py-2 rounded-xl text-xs ${cardCls}`}
                />
                <button
                  type="button"
                  disabled={folderSearching}
                  onClick={() => void handleSearchFolders()}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold disabled:opacity-50 cursor-pointer ${subCls}`}
                >
                  {folderSearching ? "Mencari..." : "Cari Folder"}
                </button>
              </div>
              {folderOptions && (
                <div className="mt-2 space-y-1">
                  {folderOptions.length === 0 ? (
                    <p className={`text-[11px] ${mutedCls}`}>
                      Tidak ada folder yang cocok. Pastikan folder sudah dibagikan ke Service Account di bawah.
                    </p>
                  ) : (
                    folderOptions.map((opt) => (
                      <div
                        key={opt.id}
                        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl ${cardCls}`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate">{opt.name}</p>
                          <p className={`text-[10.5px] font-mono truncate ${mutedCls}`}>{opt.id}</p>
                        </div>
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() => void handlePickFolder(opt)}
                          className="shrink-0 px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#059669] text-white disabled:opacity-50 cursor-pointer"
                        >
                          Pakai & Sync
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
            {settings.drive_service_account_email && (
              <div className="md:col-span-12 text-[11px] flex items-center gap-2">
                <FolderOpen className="w-3.5 h-3.5 text-[#059669]" />
                <span>
                  Bagikan folder Drive ke Editor:{" "}
                  <strong className="font-mono">{settings.drive_service_account_email}</strong>
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Workspace 3 Kolom */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* KIRI: PUSTAKA VIDEO */}
        <div className={`xl:col-span-3 rounded-2xl p-4 shadow-xs space-y-3 ${cardCls}`}>
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold">Pustaka Video ({items.length})</h3>
          </div>

          <div className="flex gap-1.5">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari slug/judul..."
                className={`w-full pl-8 pr-2 py-1.5 rounded-xl text-xs ${subCls}`}
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className={`px-2 py-1.5 rounded-xl text-xs font-semibold ${subCls}`}
            >
              <option value="all">Semua</option>
              <option value="ready">Ready</option>
              <option value="draft">Draft</option>
              <option value="scheduled">Scheduled</option>
              <option value="published">Published</option>
            </select>
          </div>

          <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-0.5">
            {filteredItems.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setSelectedId(v.id)}
                className={`w-full text-left p-2.5 rounded-xl border transition cursor-pointer ${
                  v.id === selected?.id ? "border-[#059669] bg-emerald-500/10" : subCls
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-mono">
                  <span className="font-bold text-[#059669]">Wave {v.wave_number}</span>
                  <span className="uppercase font-bold">{v.status}</span>
                </div>
                <div className="text-xs font-bold mt-0.5 line-clamp-1">{v.title}</div>
                <div className={`text-[10px] font-mono truncate ${mutedCls}`}>{v.code_slug}</div>
                {v.validation_errors?.length > 0 && (
                  <div className="text-[10px] text-rose-500 mt-0.5">
                    {v.validation_errors.length} catatan perbaikan
                  </div>
                )}
              </button>
            ))}
            {filteredItems.length === 0 && (
              <div className={`p-4 rounded-xl text-center text-xs ${subCls}`}>
                Belum ada video. Sync Google Drive atau impor file `.froyek.json`.
              </div>
            )}
          </div>

          <div className={`p-2.5 rounded-xl space-y-2 ${subCls}`}>
            <div className="text-[11px] font-bold">Tambah Cepat Nama File</div>
            <textarea
              rows={2}
              value={batchText}
              onChange={(e) => setBatchText(e.target.value)}
              placeholder="opname_atap_baja_007_0.mp4"
              className={`w-full p-2 rounded-lg text-[11px] font-mono ${cardCls}`}
            />
            <select
              value={batchAngle}
              onChange={(e) => setBatchAngle(e.target.value)}
              className={`w-full px-2 py-1.5 rounded-lg text-[11px] font-semibold ${cardCls}`}
            >
              {FROYEK_7_ANGLES.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!batchText.trim() || busyKey !== null}
              onClick={async () => {
                const lines = batchText
                  .split("\n")
                  .map((s) => s.trim())
                  .filter(Boolean);
                await onBatchIngest(lines, batchAngle);
                setBatchText("");
              }}
              className="w-full py-1.5 rounded-lg bg-[#059669] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              <UploadCloud className="w-3.5 h-3.5 inline mr-1" />
              Simpan Draf ke DB
            </button>
          </div>
        </div>

        {/* TENGAH: PLAYER 9:16 & SAFE ZONE */}
        <div className={`xl:col-span-4 rounded-2xl p-4 shadow-xs flex flex-col items-center ${cardCls}`}>
          <div className="w-full flex items-center justify-between mb-3">
            <span className="text-xs font-bold">Preview 9:16 &amp; Safe Zone</span>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => setOverlaySafe45((s) => !s)}
                className={`px-2 py-1 rounded text-[10px] font-semibold cursor-pointer ${
                  overlaySafe45 ? "bg-emerald-500/15 text-[#059669]" : subCls
                }`}
              >
                4:5
              </button>
              <button
                type="button"
                onClick={() => setOverlayMargin80((s) => !s)}
                className={`px-2 py-1 rounded text-[10px] font-semibold cursor-pointer ${
                  overlayMargin80 ? "bg-amber-500/15 text-amber-600" : subCls
                }`}
              >
                80px
              </button>
            </div>
          </div>

          <div className="relative w-[264px] h-[468px] rounded-[28px] bg-slate-950 border-[5px] border-slate-800 shadow-xl overflow-hidden flex items-center justify-center">
            {selected?.drive_file_id && streamToken ? (
              <video
                key={selected.drive_file_id}
                src={`/api/admin/content/drive/stream/${encodeURIComponent(selected.drive_file_id)}?token=${encodeURIComponent(streamToken)}`}
                controls
                playsInline
                preload="metadata"
                onLoadedMetadata={(e) => {
                  const vid = e.currentTarget;
                  setVideoMetaInfo({
                    w: vid.videoWidth,
                    h: vid.videoHeight,
                    dur: Math.round(vid.duration),
                  });
                }}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-[#F4F7F5] text-[#0F172A] relative">
                <div className="absolute top-5 inset-x-0 text-center font-extrabold text-sm">
                  froyek<span className="text-[#059669]">.</span>
                </div>
                <div className="absolute inset-x-5 top-14 bg-white rounded-xl p-3 border border-[#E5EAE8] shadow-sm">
                  <div className="text-[10px] font-bold text-[#059669]">
                    {selected?.cover_headline || "PREVIEW SIDECAR"}
                  </div>
                  <div className="mt-1 text-[11px] font-semibold">
                    {selected?.ui_card_metric || selected?.title || "Pilih video"}
                  </div>
                  <div className="text-[9.5px] text-[#5B6B7A] mt-0.5">
                    {selected?.ui_card_sub || "Belum ada file .mp4 tertaut di Google Drive"}
                  </div>
                </div>
                <div className="absolute inset-x-4 bottom-24 flex justify-center">
                  <div className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold text-center">
                    {activeBeatText || "Siap Render"}
                  </div>
                </div>
              </div>
            )}

            {overlayMargin80 && (
              <div className="absolute inset-4 border border-amber-500/80 rounded-xl pointer-events-none" />
            )}
            {overlaySafe45 && (
              <div className="absolute inset-x-5 top-12 bottom-20 border-2 border-dashed border-[#059669] rounded-lg pointer-events-none" />
            )}
          </div>

          {videoMetaInfo ? (
            <div className="mt-2.5 text-[11px] font-mono font-semibold text-[#059669]">
              Stream Nyata: {videoMetaInfo.w}×{videoMetaInfo.h} · {videoMetaInfo.dur}s
              {videoMetaInfo.h <= videoMetaInfo.w && (
                <span className="ml-2 text-rose-500">(Bukan rasio 9:16!)</span>
              )}
            </div>
          ) : selected ? (
            <div className="w-full mt-3 space-y-1">
              <div className="flex justify-between text-xs font-semibold">
                <span>Scrubber Beat Sidecar</span>
                <span className="font-mono text-[#059669]">00:{String(scrubSecond).padStart(2, "0")}</span>
              </div>
              <input
                type="range"
                min={0}
                max={selected.duration_sec || 35}
                value={scrubSecond}
                onChange={(e) => setScrubSecond(Number(e.target.value))}
                className="w-full accent-[#059669]"
              />
            </div>
          ) : null}
        </div>

        {/* KANAN: CAPTION & GUARDRAIL */}
        <div className={`xl:col-span-5 rounded-2xl p-4 shadow-xs space-y-3.5 ${cardCls}`}>
          {!selected ? (
            <p className={`text-xs py-12 text-center ${mutedCls}`}>
              Pilih video di sebelah kiri untuk mengedit caption &amp; audit guardrail.
            </p>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold truncate">{selected.code_slug}</h3>
                <button
                  type="button"
                  onClick={() => {
                    if (confirm(`Hapus item ${selected.code_slug}?`)) {
                      void onDeleteItem(selected.id);
                    }
                  }}
                  className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                  title="Hapus item"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              <div>
                <label className={`block text-[11px] font-semibold mb-1 ${mutedCls}`}>Judul Video</label>
                <input
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  className={`w-full px-3 py-2 rounded-xl text-xs font-semibold ${subCls}`}
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex gap-1">
                  {(["tiktok", "youtube", "instagram", "facebook"] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setEditorPlatform(p)}
                      className={`px-2.5 py-1 rounded-xl text-xs font-semibold cursor-pointer ${
                        editorPlatform === p ? "bg-[#059669] text-white" : subCls
                      }`}
                    >
                      {p.toUpperCase()}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const base = draftCaptions.tiktok.replace(/#\S+/g, "").trim() || draftTitle;
                    setDraftCaptions({
                      tiktok: `${base} #froyek #kontraktorindonesia #rabrumah`,
                      youtube: `${draftTitle.slice(0, 88)} #Shorts`,
                      instagram: `${base}\n\n#froyek #interiorindonesia`,
                      facebook: `${base} — froyek.com`,
                    });
                    onNotify("Draft caption diadaptasi ke 4 platform. Klik Simpan untuk merekam ke DB.");
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold bg-emerald-500/10 text-[#059669] cursor-pointer"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  Adaptasi 4 Platform
                </button>
              </div>

              <div>
                <textarea
                  rows={4}
                  value={draftCaptions[editorPlatform]}
                  onChange={(e) =>
                    setDraftCaptions((prev) => ({ ...prev, [editorPlatform]: e.target.value }))
                  }
                  className={`w-full p-3 rounded-xl text-xs leading-relaxed ${subCls}`}
                />
                <div className={`flex justify-between text-[10.5px] mt-1 ${mutedCls}`}>
                  <span>
                    {editorPlatform === "youtube"
                      ? `Judul Shorts maks 100 karakter (saat ini: ${draftCaptions.youtube.length})`
                      : `Panjang caption: ${draftCaptions[editorPlatform].length} karakter`}
                  </span>
                  {editorPlatform === "youtube" && draftCaptions.youtube.length > 100 && (
                    <span className="text-rose-500 font-bold">Melebihi batas 100 karakter!</span>
                  )}
                </div>
              </div>

              {overclaimHits.length > 0 ? (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/40 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-rose-600 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    Overclaim: {overclaimHits.map((m) => m.bad).join(", ")}
                  </span>
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() =>
                      void onUpdateItem({
                        id: selected.id,
                        title: draftTitle,
                        captions: draftCaptions,
                        autoFixOverclaim: true,
                      })
                    }
                    className="px-3 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    Perbaiki &amp; Simpan
                  </button>
                </div>
              ) : (
                <div className="p-2.5 rounded-xl bg-emerald-500/10 text-[#059669] text-xs font-semibold flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  Lulus Audit Anti-Overclaim &amp; Pre-Flight Check
                </div>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() =>
                    void onUpdateItem({
                      id: selected.id,
                      title: draftTitle,
                      captions: draftCaptions,
                      status: overclaimHits.length === 0 ? "ready" : "draft",
                    })
                  }
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#059669] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  Simpan ke DB
                </button>
                <button
                  type="button"
                  onClick={onGoSchedule}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${subCls}`}
                >
                  Buka Jadwal &rarr;
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Modal Impor Sidecar .froyek.json & Generator Prompt AI */}
      {sidecarModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className={`w-full max-w-2xl rounded-2xl p-5 shadow-2xl space-y-3 ${cardCls}`}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <FileCode className="w-4 h-4 text-[#059669]" />
                Sidecar .froyek.json &amp; Prompt AI (0 Token)
              </h3>
              <button
                type="button"
                onClick={() => setSidecarModal(false)}
                className={`p-1.5 rounded-lg cursor-pointer ${subCls}`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setSidecarTab("import")}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                  sidecarTab === "import" ? "bg-[#059669] text-white" : subCls
                }`}
              >
                Impor .froyek.json
              </button>
              <button
                type="button"
                onClick={() => setSidecarTab("prompt")}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                  sidecarTab === "prompt" ? "bg-[#059669] text-white" : subCls
                }`}
              >
                Generator Prompt AI
              </button>
            </div>

            {sidecarTab === "import" ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#059669] cursor-pointer">
                    <UploadCloud className="w-3.5 h-3.5" />
                    <span>Pilih File .froyek.json dari Komputer</span>
                    <input
                      type="file"
                      accept=".json,application/json"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        setSidecarText(await file.text());
                      }}
                    />
                  </label>
                </div>
                <details className={`rounded-xl p-3 ${subCls}`}>
                  <summary className="cursor-pointer text-xs font-semibold">Field JSON sidecar</summary>
                  <textarea
                    rows={11}
                    value={sidecarText}
                    onChange={(e) => setSidecarText(e.target.value)}
                    aria-label="JSON sidecar konten"
                    className={`w-full mt-2 p-3 rounded-xl font-mono text-[11px] ${cardCls}`}
                  />
                </details>
                <div className="flex flex-wrap justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(SAMPLE_SIDECAR_TEMPLATE);
                      onNotify("Contoh template froyek.content.v1 disalin.");
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer ${subCls}`}
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Salin Template
                  </button>
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={async () => {
                      const created = await onImportSidecar(sidecarText);
                      if (created) {
                        setSelectedId(created.id);
                        setSidecarModal(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#059669] text-white text-xs font-semibold cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Validasi &amp; Simpan ke Database
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={promptSpec.topicSlug}
                    onChange={(e) => setPromptSpec((p) => ({ ...p, topicSlug: e.target.value }))}
                    placeholder="slug_topik"
                    className={`px-3 py-2 rounded-xl text-xs font-mono ${subCls}`}
                  />
                  <input
                    type="number"
                    min={1}
                    value={promptSpec.seqNum}
                    onChange={(e) =>
                      setPromptSpec((p) => ({ ...p, seqNum: Number(e.target.value) || 1 }))
                    }
                    className={`px-3 py-2 rounded-xl text-xs font-mono ${subCls}`}
                  />
                  <select
                    value={promptSpec.angle}
                    onChange={(e) => setPromptSpec((p) => ({ ...p, angle: e.target.value }))}
                    className={`px-3 py-2 rounded-xl text-xs font-semibold ${subCls}`}
                  >
                    {FROYEK_7_ANGLES.map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  type="text"
                  value={promptSpec.rawIdea}
                  onChange={(e) => setPromptSpec((p) => ({ ...p, rawIdea: e.target.value }))}
                  placeholder="Deskripsikan kasus lapangan..."
                  className={`w-full px-3 py-2 rounded-xl text-xs ${subCls}`}
                />
                <pre className="p-3 rounded-xl bg-slate-950 text-emerald-300 font-mono text-[11px] max-h-56 overflow-y-auto whitespace-pre-wrap border border-slate-800">
                  {buildAiSidecarPrompt(promptSpec)}
                </pre>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(buildAiSidecarPrompt(promptSpec));
                      onNotify("Prompt standar froyek.content.v1 berhasil disalin!");
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#059669] text-white text-xs font-semibold cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Salin Prompt AI
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
