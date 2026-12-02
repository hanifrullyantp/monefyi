import { dispatchEngineNotification } from "./telegramBotService";
import { runWithSupabaseFallback } from "@/lib/supabase/server";

export interface MayarHealthStatus {
  ok: boolean;
  status: "healthy" | "unauthorized" | "error" | "unconfigured";
  httpStatusCode?: number;
  message: string;
  balance?: number;
  lastChecked: string;
  lastAlertSent?: string | null;
  apiUrl: string;
  isFallbackActive: boolean;
  source?: "database" | "env" | "none";
  keyHint?: string;
  checkedAtMs?: number;
}

// In-memory cache for fast access & rate-limiting alerts
let cachedHealthStatus: MayarHealthStatus = {
  ok: false,
  status: "unconfigured",
  message: "Belum diperiksa",
  lastChecked: new Date().toISOString(),
  lastAlertSent: null,
  apiUrl: "https://api.mayar.id",
  isFallbackActive: false,
  source: "none",
  keyHint: "",
  checkedAtMs: 0,
};

let lastAlertTimestamp = 0;
const ALERT_COOLDOWN_MS = 30 * 60 * 1000; // 30 minutes cooldown to avoid spamming admin
const CREDENTIALS_CACHE_TTL_MS = 60_000;

let cachedCredentials: {
  apiKey: string;
  apiUrl: string;
  source: "database" | "env" | "none";
  keyHint: string;
  cachedAtMs: number;
} | null = null;

export function invalidateMayarCredentialsCache(): void {
  cachedCredentials = null;
}

export function maskMayarKeyHint(apiKey?: string | null): string {
  const clean = String(apiKey || "").trim();
  if (!clean) return "";
  if (clean.length <= 10) return "••••";
  return `${clean.slice(0, 6)}••••${clean.slice(-4)}`;
}

export function normalizeMayarApiUrl(rawUrl?: string | null): string {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return "https://api.mayar.id";
  const withoutTrailingSlash = trimmed.replace(/\/+$/, "");
  const withoutPath = withoutTrailingSlash.replace(/\/hl\/v[12]$/i, "");
  return withoutPath || "https://api.mayar.id";
}

export function parseMayarBalances(json: any): {
  activeBalance: number;
  pendingBalance: number;
  totalBalance: number;
} {
  const d = (json && typeof json === "object" ? json.data ?? json : {}) as Record<string, unknown>;
  const activeBalance = Number(d.balanceActive ?? d.activeBalance ?? d.wallet ?? d.balance ?? 0) || 0;
  const pendingBalance = Number(d.balancePending ?? d.pendingBalance ?? 0) || 0;
  const totalBalance = Number(d.wallet ?? d.balance ?? activeBalance + pendingBalance) || 0;
  return { activeBalance, pendingBalance, totalBalance };
}

export function isMayarHealthCacheFresh(ttlMs = 60_000): boolean {
  if (!cachedHealthStatus.checkedAtMs) return false;
  return Date.now() - cachedHealthStatus.checkedAtMs < ttlMs;
}

/**
 * Mengambil kredensial Mayar aktif beserta sumbernya (Prioritas: Supabase -> ENV)
 */
export async function resolveMayarCredentials(accessToken?: string | null): Promise<{
  apiKey: string;
  apiUrl: string;
  source: "database" | "env" | "none";
  keyHint: string;
}> {
  if (cachedCredentials && Date.now() - cachedCredentials.cachedAtMs < CREDENTIALS_CACHE_TTL_MS) {
    return {
      apiKey: cachedCredentials.apiKey,
      apiUrl: cachedCredentials.apiUrl,
      source: cachedCredentials.source,
      keyHint: cachedCredentials.keyHint,
    };
  }

  let dbUrl = "";
  try {
    const { data } = await runWithSupabaseFallback(accessToken, (sb) =>
      sb
        .from("winning_engine_config")
        .select("batch_diagnostics_snapshot")
        .eq("id", "default")
        .maybeSingle(),
    );

    const snapshot = data?.batch_diagnostics_snapshot as Record<string, any> | null;
    const dbKey = snapshot?.mayar_config?.apiKey;
    const rawDbUrl = snapshot?.mayar_config?.apiUrl;
    if (rawDbUrl && typeof rawDbUrl === "string" && rawDbUrl.trim().length > 5) {
      dbUrl = normalizeMayarApiUrl(rawDbUrl);
    }
    if (dbKey && typeof dbKey === "string" && dbKey.trim().length > 5) {
      const cleanKey = dbKey.trim();
      const resolved = {
        apiKey: cleanKey,
        apiUrl: dbUrl || normalizeMayarApiUrl(process.env.MAYAR_API_URL),
        source: "database" as const,
        keyHint: maskMayarKeyHint(cleanKey),
      };
      cachedCredentials = { ...resolved, cachedAtMs: Date.now() };
      return resolved;
    }
  } catch (err) {
    console.warn("[MayarHealth] Supabase fetch error, fallback to env:", err);
  }

  const envKey = (
    process.env.MAYAR_API_KEY ||
    process.env.MAYAR_API_KEY_SANDBOX ||
    ""
  ).trim();
  const envUrl = normalizeMayarApiUrl(process.env.MAYAR_API_URL);

  if (envKey) {
    const resolved = {
      apiKey: envKey,
      apiUrl: dbUrl || envUrl,
      source: "env" as const,
      keyHint: maskMayarKeyHint(envKey),
    };
    cachedCredentials = { ...resolved, cachedAtMs: Date.now() };
    return resolved;
  }

  const emptyResolved = {
    apiKey: "",
    apiUrl: dbUrl || envUrl,
    source: "none" as const,
    keyHint: "",
  };
  cachedCredentials = { ...emptyResolved, cachedAtMs: Date.now() };
  return emptyResolved;
}

/**
 * Mengambil Mayar API Key aktif (Prioritas: Supabase -> ENV)
 */
export async function getActiveMayarApiKey(accessToken?: string | null): Promise<string> {
  const creds = await resolveMayarCredentials(accessToken);
  return creds.apiKey;
}

/**
 * Mengambil Mayar API URL aktif (Prioritas: Supabase -> ENV -> Default Production)
 */
export async function getActiveMayarApiUrl(accessToken?: string | null): Promise<string> {
  const creds = await resolveMayarCredentials(accessToken);
  return creds.apiUrl;
}

/**
 * Menyimpan Mayar API Key dan URL ke Supabase
 */
export async function saveMayarConfig(
  apiKey: string,
  apiUrl: string = "https://api.mayar.id",
  accessToken?: string | null,
  verifiedHealth?: MayarHealthStatus
): Promise<{ ok: boolean; message: string }> {
  try {
    const {
      data: existing,
      error: selectErr,
      client: supabase,
    } = await runWithSupabaseFallback(accessToken, (sb) =>
      sb
        .from("winning_engine_config")
        .select("batch_diagnostics_snapshot")
        .eq("id", "default")
        .maybeSingle(),
    );

    if (!supabase) {
      return { ok: false, message: "Supabase client belum terkonfigurasi" };
    }

    if (selectErr) {
      return {
        ok: false,
        message:
          "Tidak punya izin akses konfigurasi di Supabase (pastikan login sebagai admin atau perbarui SUPABASE_SERVICE_ROLE_KEY).",
      };
    }

    const prevSnapshot =
      (existing?.batch_diagnostics_snapshot as Record<string, any>) || {};
    const cleanKey = apiKey.trim();
    const cleanUrl = normalizeMayarApiUrl(apiUrl);

    const updatedSnapshot = {
      ...prevSnapshot,
      mayar_config: {
        apiKey: cleanKey,
        apiUrl: cleanUrl,
        updatedAt: new Date().toISOString(),
      },
    };

    const { error } = await supabase
      .from("winning_engine_config")
      .upsert(
        {
          id: "default",
          batch_diagnostics_snapshot: updatedSnapshot,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );

    if (error) {
      return { ok: false, message: `Gagal menyimpan ke database: ${error.message}` };
    }

    invalidateMayarCredentialsCache();

    if (verifiedHealth) {
      cachedHealthStatus = {
        ...verifiedHealth,
        apiUrl: cleanUrl,
        source: "database",
        keyHint: maskMayarKeyHint(cleanKey),
        checkedAtMs: Date.now(),
      };
    } else {
      cachedHealthStatus = {
        ...cachedHealthStatus,
        checkedAtMs: 0,
        apiUrl: cleanUrl,
        source: "database",
        keyHint: maskMayarKeyHint(cleanKey),
      };
    }

    return { ok: true, message: "Kredensial Mayar berhasil disimpan." };
  } catch (err: any) {
    return { ok: false, message: err?.message || "Gagal menyimpan konfigurasi Mayar" };
  }
}

/**
 * Mengambil nomor telepon admin & bot token untuk pengiriman alert
 */
async function getAdminAlertConfig(accessToken?: string | null) {
  try {
    const { data } = await runWithSupabaseFallback(accessToken, (sb) =>
      sb
        .from("winning_engine_config")
        .select("whatsapp_admin_phone, telegram_chat_id, telegram_bot_token, whatsapp_api_key")
        .eq("id", "default")
        .maybeSingle(),
    );

    if (data) {
      return {
        whatsappAdminPhone:
          data?.whatsapp_admin_phone || process.env.WHATSAPP_ADMIN_PHONE || "",
        whatsappApiKey:
          data?.whatsapp_api_key || process.env.WHATSAPP_API_KEY || process.env.FONNTE_TOKEN || "",
        telegramBotToken:
          data?.telegram_bot_token || process.env.TELEGRAM_BOT_TOKEN || "",
        telegramChatId:
          data?.telegram_chat_id || process.env.TELEGRAM_CHAT_ID || "",
      };
    }
  } catch {
    // fallback
  }

  return {
    whatsappAdminPhone: process.env.WHATSAPP_ADMIN_PHONE || "",
    whatsappApiKey: process.env.WHATSAPP_API_KEY || process.env.FONNTE_TOKEN || "",
    telegramBotToken: process.env.TELEGRAM_BOT_TOKEN || "",
    telegramChatId: process.env.TELEGRAM_CHAT_ID || "",
  };
}

/**
 * Mengirim notifikasi alert darurat via WhatsApp & Telegram jika Mayar Unauthorized / Error
 * Dilengkapi proteksi anti-spam (Rate Limiting: max 1 alert per 30 menit).
 */
export async function sendMayarAlert(params: {
  status: number;
  reason: string;
  context?: string;
  forceSend?: boolean;
  accessToken?: string | null;
}): Promise<{ sent: boolean; reason: string }> {
  const now = Date.now();
  if (!params.forceSend && now - lastAlertTimestamp < ALERT_COOLDOWN_MS) {
    const remainingMins = Math.ceil((ALERT_COOLDOWN_MS - (now - lastAlertTimestamp)) / 60000);
    return {
      sent: false,
      reason: `Alert disaring (Rate-limit active, tunggu ${remainingMins} menit lagi untuk mencegah spam)`,
    };
  }

  const config = await getAdminAlertConfig(params.accessToken);
  const timeStr = new Date().toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
    dateStyle: "full",
    timeStyle: "medium",
  });

  const alertText = [
    `🚨 *ALERT MAYAR PAYMENT GATEWAY (FROYEK)* 🚨`,
    ``,
    `⚠️ *STATUS: UNAUTHORIZED (HTTP ${params.status})*`,
    `🕒 *Waktu:* ${timeStr} WIB`,
    `❌ *Penyebab:* ${params.reason}`,
    params.context ? `📋 *Konteks Transaksi:* ${params.context}` : ``,
    ``,
    `🛡️ *Tindakan Otomatis Sistem:*`,
    `Sistem checkout otomatis mengaktifkan *MODE FALLBACK (Lynk.id / WhatsApp)*. Pembeli tidak terblokir dan tetap bisa menyelesaikan transaksi.`,
    ``,
    `👉 *Langkah Penyelesaian Segera:*`,
    `1. Login ke dashboard Mayar (https://dashboard.mayar.id).`,
    `2. Salin API Key aktif yang baru.`,
    `3. Masuk ke Admin Froyek -> Page Setup -> Pembayaran Mayar.`,
    `4. Tempel API Key baru & klik "Simpan Kunci".`,
  ]
    .filter(Boolean)
    .join("\n");

  try {
    await dispatchEngineNotification(alertText, {
      whatsappEnabled: true,
      whatsappAdminPhone: config.whatsappAdminPhone,
      whatsappApiKey: config.whatsappApiKey,
      telegramEnabled: true,
      telegramBotToken: config.telegramBotToken,
      telegramChatId: config.telegramChatId,
    });

    lastAlertTimestamp = now;
    cachedHealthStatus.lastAlertSent = new Date().toISOString();

    return { sent: true, reason: "Alert berhasil dikirim ke Admin WhatsApp & Telegram" };
  } catch (err: any) {
    return { sent: false, reason: err?.message || "Gagal mengirim alert" };
  }
}

/**
 * Pengecekan berkala kesehatan koneksi Mayar API
 */
export async function checkMayarHealth(options?: {
  customKey?: string;
  customUrl?: string;
  triggerAlertOnFail?: boolean;
  accessToken?: string | null;
}): Promise<MayarHealthStatus> {
  const isCustomTest = Boolean(options?.customKey);
  const creds = isCustomTest
    ? {
        apiKey: String(options?.customKey || "").trim(),
        apiUrl: normalizeMayarApiUrl(options?.customUrl),
        source: "none" as const,
        keyHint: maskMayarKeyHint(options?.customKey),
      }
    : await resolveMayarCredentials(options?.accessToken);

  const apiKey = creds.apiKey;
  const apiUrl = options?.customUrl
    ? normalizeMayarApiUrl(options.customUrl)
    : creds.apiUrl;

  if (!apiKey) {
    const statusResult: MayarHealthStatus = {
      ok: false,
      status: "unconfigured",
      message: "API Key Mayar belum dikonfigurasi.",
      lastChecked: new Date().toISOString(),
      apiUrl,
      isFallbackActive: true,
      source: creds.source,
      keyHint: "",
      checkedAtMs: Date.now(),
    };
    if (!isCustomTest) {
      cachedHealthStatus = statusResult;
    }
    return statusResult;
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);

    const res = await fetch(`${apiUrl}/hl/v2/balances`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      cache: "no-store",
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    const json = await res.json().catch(() => ({}));

    if (res.ok) {
      const balances = parseMayarBalances(json);
      const statusResult: MayarHealthStatus = {
        ok: true,
        status: "healthy",
        httpStatusCode: 200,
        message: "Koneksi Mayar aktif dan terverifikasi.",
        balance: balances.activeBalance,
        lastChecked: new Date().toISOString(),
        apiUrl,
        isFallbackActive: false,
        source: creds.source,
        keyHint: creds.keyHint,
        checkedAtMs: Date.now(),
      };
      if (!isCustomTest) {
        cachedHealthStatus = statusResult;
      }
      return statusResult;
    }

    if (res.status === 401) {
      const statusResult: MayarHealthStatus = {
        ok: false,
        status: "unauthorized",
        httpStatusCode: 401,
        message: "Unauthorized (HTTP 401): API Key Mayar kedaluwarsa atau tidak valid.",
        lastChecked: new Date().toISOString(),
        apiUrl,
        isFallbackActive: true,
        source: creds.source,
        keyHint: creds.keyHint,
        checkedAtMs: Date.now(),
      };

      if (!isCustomTest) {
        cachedHealthStatus = statusResult;
        if (options?.triggerAlertOnFail !== false) {
          await sendMayarAlert({
            status: 401,
            reason: "Kredensial API Key Mayar ditolak (Unauthorized 401). Mohon perbarui di dashboard Froyek.",
            accessToken: options?.accessToken,
          });
          statusResult.lastAlertSent = cachedHealthStatus.lastAlertSent;
        }
      }

      return statusResult;
    }

    const statusResult: MayarHealthStatus = {
      ok: false,
      status: "error",
      httpStatusCode: res.status,
      message: json?.messages || json?.error || `Mayar API error (HTTP ${res.status})`,
      lastChecked: new Date().toISOString(),
      apiUrl,
      isFallbackActive: true,
      source: creds.source,
      keyHint: creds.keyHint,
      checkedAtMs: Date.now(),
    };
    if (!isCustomTest) {
      cachedHealthStatus = statusResult;
    }
    return statusResult;
  } catch (err: any) {
    const statusResult: MayarHealthStatus = {
      ok: false,
      status: "error",
      message: err?.name === "AbortError" ? "Koneksi Mayar timeout (> 8 detik)" : err?.message || "Gagal menghubungi Mayar API",
      lastChecked: new Date().toISOString(),
      apiUrl,
      isFallbackActive: true,
      source: creds.source,
      keyHint: creds.keyHint,
      checkedAtMs: Date.now(),
    };
    if (!isCustomTest) {
      cachedHealthStatus = statusResult;
    }
    return statusResult;
  }
}

/**
 * Mengambil status kesehatan terakhir dari memory cache
 */
export function getCachedMayarHealth(): MayarHealthStatus {
  return cachedHealthStatus;
}
