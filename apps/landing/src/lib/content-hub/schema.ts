import { z } from "zod";

function createSha256Hex(input: string): string {
  const proc = typeof process !== "undefined" ? process : undefined;
  let nodeCrypto = proc?.getBuiltinModule?.("node:crypto") as
    | typeof import("node:crypto")
    | undefined;

  // Node 20.0-20.5 does not expose process.getBuiltinModule. Keep the
  // fallback runtime-only so client bundles never try to resolve node:crypto.
  if (!nodeCrypto?.createHash) {
    try {
      const nodeRequire = eval("require") as
        | ((moduleName: string) => typeof import("node:crypto"))
        | undefined;
      nodeCrypto = nodeRequire?.("node:crypto");
    } catch {
      nodeCrypto = undefined;
    }
  }

  if (!nodeCrypto?.createHash) {
    throw new Error("Modul kriptografi Node tidak tersedia.");
  }
  return nodeCrypto.createHash("sha256").update(input).digest("hex");
}

export type PlatformKey = "tiktok" | "youtube" | "instagram" | "facebook";
export type AuthMode = "official_api" | "studio_session";
export type ContentItemStatus =
  | "idea"
  | "draft"
  | "ready"
  | "scheduled"
  | "published"
  | "partial_failed";
export type PublishJobStatus =
  | "queued"
  | "uploading"
  | "scheduled_remote"
  | "published"
  | "failed"
  | "cancelled";

export const PLATFORM_KEYS: readonly PlatformKey[] = [
  "tiktok",
  "youtube",
  "instagram",
  "facebook",
] as const;

export const DAILY_WIB_SLOTS = [
  "07:30",
  "11:30",
  "15:30",
  "18:30",
  "20:30",
] as const;

export type WibSlot = (typeof DAILY_WIB_SLOTS)[number];

export const FROYEK_7_ANGLES = [
  "1. RAB & HPP Anti-Boncos",
  "2. Denah & 3D Rumah AI",
  "3. Catat Realisasi via WA",
  "4. Talangan & Hutang Mandor",
  "5. Opname & Kurva Progres",
  "6. Audit Kas & Piutang",
  "7. Koordinasi Tukang Lapangan",
] as const;

export const DRIVE_SUBFOLDER_NAMES = {
  inbox: "01_INBOX_RAW",
  ready: "02_READY_VALIDATED",
  scheduled: "03_SCHEDULED_QUEUE",
  archive: "04_PUBLISHED_ARCHIVE",
  needsFix: "05_NEEDS_FIX",
} as const;

export const DRIVE_DIRECT_FOLDER_STAGE = "FOLDER_LANGSUNG";

export function normalizeDriveFolderId(input: string): string {
  const raw = String(input || "").trim();
  if (!raw) return "";
  const folderMatch = raw.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch) return folderMatch[1];
  const idParam = raw.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idParam) return idParam[1];
  return raw.replace(/[?#].*$/, "").replace(/^\/+|\/+$/g, "");
}

export interface DriveSubfolderIds {
  inboxId: string;
  readyId: string;
  scheduledId: string;
  archiveId: string;
  needsFixId: string;
}

export const STRICT_FILENAME_RE = /^([a-z0-9_]+)_(\d{3})_(\d)\.mp4$/;

export interface OverclaimRule {
  pattern: string;
  bad: string;
  fix: string;
}

export const OVERCLAIM_RULES: readonly OverclaimRule[] = [
  {
    pattern: "\\bauto\\s*kaya\\b",
    bad: "auto kaya",
    fix: "margin proyek lebih terukur",
  },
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

export function detectOverclaims(text: string): OverclaimRule[] {
  const source = String(text || "");
  return OVERCLAIM_RULES.filter((r) => new RegExp(r.pattern, "i").test(source));
}

export function autoFixOverclaims(text: string): string {
  let next = String(text || "");
  for (const r of OVERCLAIM_RULES) {
    next = next.replace(new RegExp(r.pattern, "gi"), r.fix);
  }
  return next;
}

export function parseStrictFilename(raw: string): {
  validPattern: boolean;
  slug: string;
  filename: string;
  judul: string;
  urutanVideo: number;
  urutanKlip: number;
  wave: number;
} {
  const trimmed = String(raw || "")
    .trim()
    .replace(/\.froyek\.json$/i, "")
    .replace(/\.mp4$/i, "");

  const strictInput = `${trimmed}.mp4`;
  const strictMatch = strictInput.match(STRICT_FILENAME_RE);
  if (strictMatch) {
    const slug = strictMatch[1];
    const seq = Number(strictMatch[2]);
    const clip = Number(strictMatch[3]);
    const wave = seq <= 50 ? 1 : seq <= 100 ? 2 : 3;
    return {
      validPattern: true,
      slug,
      filename: `${slug}_${String(seq).padStart(3, "0")}_${clip}.mp4`,
      judul: slug.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
      urutanVideo: seq,
      urutanKlip: clip,
      wave,
    };
  }

  const looseMatch = trimmed.match(/^([a-zA-Z0-9_-]+)_(\d+)_(\d+)$/);
  const baseSlug = (looseMatch ? looseMatch[1] : trimmed)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "") || "konten_froyek";
  const seq = looseMatch ? Math.max(1, Number(looseMatch[2])) : 1;
  const clip = looseMatch ? Math.max(0, Math.min(9, Number(looseMatch[3]))) : 0;
  const wave = seq <= 50 ? 1 : seq <= 100 ? 2 : 3;

  return {
    validPattern: false,
    slug: baseSlug,
    filename: `${baseSlug}_${String(seq).padStart(3, "0")}_${clip}.mp4`,
    judul: baseSlug.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
    urutanVideo: seq,
    urutanKlip: clip,
    wave,
  };
}

export const SidecarBeatSchema = z.object({
  sec: z.number().min(0),
  text: z.string().min(1).max(120),
});

export const SidecarV1Schema = z.object({
  schema_version: z.literal("froyek.content.v1"),
  filename: z
    .string()
    .regex(STRICT_FILENAME_RE, "Wajib format {slug}_{urutan3digit}_{klip}.mp4 (huruf kecil, underscore, 3 digit)"),
  wave: z.number().int().min(1).max(10).default(1),
  angle: z.string().min(3),
  title: z.string().min(5).max(160),
  duration_sec: z.number().min(5).max(180).default(34),
  cover_second: z.number().min(0).default(6),
  cover_headline: z.string().min(2).max(48),
  ui_card_metric: z.string().max(120).optional(),
  ui_card_sub: z.string().max(120).optional(),
  preferred_slot_wib: z.enum(DAILY_WIB_SLOTS).default("11:30"),
  beats: z.array(SidecarBeatSchema).min(2, "Minimal 2 beat teks kinetik"),
  captions: z.object({
    tiktok: z.string().min(1).max(2200),
    youtube: z.string().min(1).max(100, "Caption/judul YouTube Shorts maksimal 100 karakter"),
    instagram: z.string().min(1).max(2200),
    facebook: z.string().min(1).max(2200),
  }),
});

export type SidecarV1 = z.infer<typeof SidecarV1Schema>;

export function stripJsonCodeFences(rawText: string): string {
  const trimmed = String(rawText || "").trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenceMatch ? fenceMatch[1].trim() : trimmed;
}

export type SidecarValidationResult =
  | {
      ok: true;
      data: SidecarV1;
      warnings: string[];
      idempotencyHash: string;
    }
  | {
      ok: false;
      errors: string[];
    };

export function validateSidecarJsonText(rawText: string): SidecarValidationResult {
  const cleaned = stripJsonCodeFences(rawText);
  if (!cleaned) {
    return { ok: false, errors: ["File JSON kosong."] };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(cleaned);
  } catch (err) {
    return {
      ok: false,
      errors: [`JSON tidak valid: ${err instanceof Error ? err.message : "kesalahan sintaks"}`],
    };
  }

  const zodRes = SidecarV1Schema.safeParse(parsedJson);
  if (!zodRes.success) {
    return {
      ok: false,
      errors: zodRes.error.issues.map((i) => `${i.path.join(".") || "root"}: ${i.message}`),
    };
  }

  const data = zodRes.data;
  const checkText = [
    data.title,
    data.cover_headline,
    ...data.beats.map((b) => b.text),
    ...Object.values(data.captions),
  ].join(" ");

  const hits = detectOverclaims(checkText);
  if (hits.length > 0) {
    return {
      ok: false,
      errors: hits.map((h) => `Tertahan Guardrail Anti-Overclaim: frasa "${h.bad}" terdeteksi (saran: "${h.fix}").`),
    };
  }

  const warnings: string[] = [];
  if (!data.captions.youtube.includes("#Shorts")) {
    warnings.push("Disarankan menambahkan #Shorts pada caption YouTube.");
  }

  const idempotencyHash = createSha256Hex(cleaned).slice(0, 16);

  return { ok: true, data, warnings, idempotencyHash };
}

export function computePublishIdempotencyKey(
  scheduledDate: string,
  slotWib: string,
  codeSlug: string,
  platform: PlatformKey,
): string {
  return createSha256Hex(
    `${scheduledDate.trim()}|${slotWib.trim()}|${codeSlug.trim()}|${platform}`,
  ).slice(0, 32);
}

export function getJakartaNowParts(date: Date = new Date()): {
  dateStr: string;
  timeStr: string;
} {
  const fmt = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const formatted = fmt.format(date); // YYYY-MM-DD HH:mm
  const [dateStr, timeStr] = formatted.split(" ");
  return { dateStr, timeStr };
}

export function getJakartaTodayStr(date: Date = new Date()): string {
  return getJakartaNowParts(date).dateStr;
}

export function buildStandardAiPrompt(params: {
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
