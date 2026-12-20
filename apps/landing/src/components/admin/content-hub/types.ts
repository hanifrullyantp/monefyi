export type PlatformKey = "tiktok" | "youtube" | "instagram" | "facebook";
export type HubTabId = "jadwal" | "studio" | "akun" | "analitik";
export type ScheduleViewMode = "calendar" | "weekly_grid" | "kanban" | "queue_log";
export type AuthMode = "official_api" | "studio_session";

export interface VaultHintItem {
  configured: boolean;
  hint: string;
  source: "vault" | "env" | "none";
  updatedAt: string | null;
}

export interface ContentSettings {
  id: string;
  drive_root_folder_name: string;
  drive_root_folder_id: string;
  drive_subfolders_json: Record<string, string>;
  drive_service_account_email: string;
  drive_poll_interval_min: number;
  drive_last_synced_at: string | null;
  drive_last_sync_summary: {
    mode?: "hub" | "direct";
    scannedSidecars?: number;
    imported?: number;
    quarantined?: number;
    orphanMp4Count?: number;
    videosFound?: number;
    skippedExisting?: number;
    warnings?: string[];
  };
  queue_paused: boolean;
  wib_slots: string[];
}

export interface DriveFolderOption {
  id: string;
  name: string;
  modifiedTime: string | null;
}

export interface ContentAccount {
  id: string;
  platform: PlatformKey;
  account_label: string;
  external_account_id: string | null;
  handle: string;
  avatar_url: string | null;
  auth_mode: AuthMode;
  connection_status: "connected" | "expiring_soon" | "needs_reauth" | "disconnected";
  scopes: string[];
  token_expires_at: string | null;
  last_checked_at: string | null;
  meta_json: {
    qr_data_url?: string | null;
    qr_status?: string;
    qr_updated_at?: string;
    pageId?: string;
    igUserId?: string;
  };
}

export interface McpWorker {
  id: string;
  worker_name: string;
  host_label: string;
  status: string;
  capabilities_json: string[];
  drive_root_folder_id: string | null;
  last_heartbeat_at: string;
  version: string;
}

export interface ContentBeat {
  sec: number;
  text: string;
}

export interface ContentItem {
  id: string;
  code_slug: string;
  drive_file_id: string | null;
  drive_sidecar_file_id: string | null;
  drive_cover_file_id: string | null;
  drive_folder_stage: string;
  sidecar_schema_version: string;
  wave_number: number;
  sequence_number: number;
  clip_number: number;
  angle_label: string;
  title: string;
  cover_headline: string | null;
  cover_second: number;
  duration_sec: number;
  width: number;
  height: number;
  beats_json: ContentBeat[];
  audit_safe_zone_ok: boolean;
  audit_no_overclaim_ok: boolean;
  ui_card_metric: string | null;
  ui_card_sub: string | null;
  preferred_slot_wib: string;
  validation_errors: string[];
  platform_variants_json: {
    captions?: Partial<Record<PlatformKey, string>>;
    allowDuetStitch?: boolean;
    igShareToFeed?: boolean;
    ytNotForKids?: boolean;
  };
  status: "idea" | "draft" | "ready" | "scheduled" | "published" | "partial_failed";
  updated_at: string;
}

export interface PublishJob {
  id: string;
  content_id: string;
  account_id: string | null;
  platform: PlatformKey;
  publish_mode: AuthMode;
  scheduled_date: string;
  slot_wib: string;
  published_at: string | null;
  status: "queued" | "uploading" | "scheduled_remote" | "published" | "failed" | "cancelled";
  idempotency_key: string;
  external_post_id: string | null;
  external_post_url: string | null;
  retry_count: number;
  last_error: string | null;
  videoCode: string;
  videoTitle: string;
  wave: number;
  driveFileId: string | null;
}

export interface ResearchItem {
  id: string;
  platform: PlatformKey;
  query_or_source: string;
  angle_category: string;
  hook_text: string;
  format_pattern: string | null;
  reference_url: string | null;
  metrics_json: Record<string, number>;
  hashtags: string[];
  status: "saved" | "converted_to_draft" | "archived";
  created_at: string;
}

export interface AnalyticsSummary {
  publishedTotal: number;
  totalViews: number;
  totalInteractions: number;
  totalClicks: number;
  avgRetentionPct: number;
  engagementRatePct: number;
  dailySeries: Array<{
    date: string;
    tiktok: number;
    youtube: number;
    instagram: number;
    facebook: number;
  }>;
  angleStats: Array<{
    angle: string;
    posts: number;
    views: number;
    avgRetentionPct: number;
    engagementRatePct: number;
    clicks: number;
  }>;
  syncedSnapshots: number;
}

export interface ContentHubStatePayload {
  streamToken: string;
  settings: ContentSettings;
  vaultHints: Record<string, VaultHintItem>;
  workers: McpWorker[];
  accounts: ContentAccount[];
  items: ContentItem[];
  publishes: PublishJob[];
  research: ResearchItem[];
  analyticsSummary: AnalyticsSummary;
}

export const DAILY_WIB_SLOTS = ["07:30", "11:30", "15:30", "18:30", "20:30"] as const;

export const FROYEK_7_ANGLES = [
  "1. RAB & HPP Anti-Boncos",
  "2. Denah & 3D Rumah AI",
  "3. Catat Realisasi via WA",
  "4. Talangan & Hutang Mandor",
  "5. Opname & Kurva Progres",
  "6. Audit Kas & Piutang",
  "7. Koordinasi Tukang Lapangan",
] as const;

export const PLATFORM_META: Record<
  PlatformKey,
  { name: string; short: string; badgeCls: string }
> = {
  tiktok: {
    name: "TikTok",
    short: "TT",
    badgeCls: "bg-slate-900 text-white dark:bg-slate-700",
  },
  youtube: {
    name: "YouTube Shorts",
    short: "YT",
    badgeCls: "bg-rose-600 text-white",
  },
  instagram: {
    name: "Instagram Reels",
    short: "IG",
    badgeCls: "bg-pink-600 text-white",
  },
  facebook: {
    name: "Facebook Reels",
    short: "FB",
    badgeCls: "bg-blue-600 text-white",
  },
};

export const OVERCLAIM_CLIENT_RULES = [
  { pattern: "\\bauto\\s*kaya\\b", bad: "auto kaya", fix: "margin proyek lebih terukur" },
  {
    pattern: "\\b100%\\s*otomatis\\s*tanpa\\s*cek\\b",
    bad: "100% otomatis tanpa cek",
    fix: "dirapikan AI otomatis dengan persetujuan Anda",
  },
  {
    pattern: "\\bjaminan\\s*pasti\\s*untung\\b",
    bad: "jaminan pasti untung",
    fix: "membantu mencegah kebocoran biaya sejak awal",
  },
  {
    pattern: "\\banti\\s*rugi(\\s*selamanya)?\\b",
    bad: "anti rugi selamanya",
    fix: "lebih aman dari selisih RAB lapangan",
  },
] as const;

export function getJakartaTodayStr(): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function buildAiSidecarPrompt(params: {
  topicSlug: string;
  seqNum: number;
  wave: number;
  angle: string;
  rawIdea: string;
}): string {
  const paddedSeq = String(Math.max(1, params.seqNum || 1)).padStart(3, "0");
  const cleanSlug =
    String(params.topicSlug || "kontrol_rab_proyek")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "") || "kontrol_rab_proyek";
  const targetMp4 = `${cleanSlug}_${paddedSeq}_0.mp4`;
  const targetJson = `${cleanSlug}_${paddedSeq}_0.froyek.json`;

  return `Kamu adalah Content Architect Froyek (platform manajemen proyek, RAB/RAP, & keuangan kontraktor Indonesia).
Buatkan 1 file metadata sidecar JSON yang 100% patuh skema "froyek.content.v1" untuk disimpan di Google Drive bersama video "${targetMp4}".
Berikan output HANYA berupa JSON valid untuk file "${targetJson}" tanpa teks tambahan di luar JSON.

KONTEKS KONTEN:
- Kasus Lapangan: ${params.rawIdea}
- Angle Resmi: "${params.angle}"
- Gelombang (Wave): ${params.wave}
- Durasi Target: 30-38 detik (1080x1920, teks aman di Safe Zone 4:5 margin 80px)

ATURAN BAKU WAJIB:
1. "filename" WAJIB persis "${targetMp4}".
2. "beats" berisi 4-6 teks kinetik (maksimal 3-5 kata per beat).
3. DILARANG memakai kata overclaim: "auto kaya", "100% otomatis tanpa cek", "jaminan pasti untung", "anti rugi selamanya".
4. "captions.youtube" WAJIB <= 100 karakter dan diakhiri "#Shorts".
5. "preferred_slot_wib" pilih satu dari: "07:30", "11:30", "15:30", "18:30", "20:30".`;
}

