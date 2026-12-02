import { createHash, timingSafeEqual } from "crypto";
import { dispatchEngineNotification } from "./telegramBotService";
import { runWithSupabaseFallback } from "@/lib/supabase/server";

export interface MidtransHealthStatus {
  ok: boolean;
  status: "healthy" | "unauthorized" | "error" | "unconfigured";
  httpStatusCode?: number;
  message: string;
  lastChecked: string;
  lastAlertSent?: string | null;
  isProduction: boolean;
  isFallbackActive: boolean;
  source?: "database" | "env" | "none";
  serverKeyHint?: string;
  clientKey?: string;
  merchantId?: string;
  checkedAtMs?: number;
}

export interface MidtransCredentials {
  serverKey: string;
  clientKey: string;
  merchantId: string;
  isProduction: boolean;
  source: "database" | "env" | "none";
  serverKeyHint: string;
}

export type MidtransTransactionClassification = "paid" | "pending" | "failed" | "refunded" | "unknown";

let cachedHealthStatus: MidtransHealthStatus = {
  ok: false,
  status: "unconfigured",
  message: "Belum diperiksa",
  lastChecked: new Date().toISOString(),
  lastAlertSent: null,
  isProduction: false,
  isFallbackActive: false,
  source: "none",
  serverKeyHint: "",
  clientKey: "",
  merchantId: "",
  checkedAtMs: 0,
};

let lastAlertTimestamp = 0;
const ALERT_COOLDOWN_MS = 30 * 60 * 1000;
const CREDENTIALS_CACHE_TTL_MS = 60_000;

let cachedCredentials: (MidtransCredentials & { cachedAtMs: number }) | null = null;

export function invalidateMidtransCredentialsCache(): void {
  cachedCredentials = null;
}

export function maskMidtransKeyHint(key?: string | null): string {
  const clean = String(key || "").trim();
  if (!clean) return "";
  if (clean.length <= 12) return "••••";
  return `${clean.slice(0, 8)}••••${clean.slice(-4)}`;
}

function parseBooleanFlag(val: unknown): boolean | null {
  if (typeof val === "boolean") return val;
  if (typeof val === "string") {
    const clean = val.trim().toLowerCase();
    if (clean === "true" || clean === "1" || clean === "production" || clean === "prod") return true;
    if (clean === "false" || clean === "0" || clean === "sandbox") return false;
  }
  return null;
}

export function inferMidtransIsProduction(
  serverKey?: string | null,
  clientKey?: string | null,
  explicit?: unknown,
): boolean {
  const explicitParsed = parseBooleanFlag(explicit);
  if (explicitParsed !== null) return explicitParsed;
  const sk = String(serverKey || "").trim();
  const ck = String(clientKey || "").trim();
  if (sk.startsWith("SB-Mid-") || ck.startsWith("SB-Mid-")) return false;
  if (sk.startsWith("Mid-") || ck.startsWith("Mid-")) return true;
  return false;
}

export function getMidtransSnapApiUrl(isProduction: boolean): string {
  return isProduction
    ? "https://app.midtrans.com/snap/v1/transactions"
    : "https://app.sandbox.midtrans.com/snap/v1/transactions";
}

export function getMidtransCoreApiBaseUrl(isProduction: boolean): string {
  return isProduction
    ? "https://api.midtrans.com"
    : "https://api.sandbox.midtrans.com";
}

export function getMidtransSnapJsUrl(isProduction: boolean): string {
  return isProduction
    ? "https://app.midtrans.com/snap/snap.js"
    : "https://app.sandbox.midtrans.com/snap/snap.js";
}

export function buildMidtransAuthHeader(serverKey: string): string {
  return `Basic ${Buffer.from(`${serverKey.trim()}:`).toString("base64")}`;
}

export function mapMethodToMidtransEnabledPayments(method?: string | null): string[] | undefined {
  switch (String(method || "").trim().toLowerCase()) {
    case "qris":
      return ["other_qris", "gopay", "shopeepay"];
    case "bca_va":
      return ["bca_va"];
    case "mandiri_va":
      return ["echannel"];
    case "bri_va":
      return ["bri_va"];
    case "bni_va":
      return ["bni_va"];
    case "cimb_va":
      return ["cimb_va"];
    case "ewallet":
      return ["gopay", "shopeepay", "dana", "other_qris"];
    case "credit_card":
      return ["credit_card"];
    default:
      return undefined;
  }
}

export function verifyMidtransSignature(params: {
  orderId: string;
  statusCode: string;
  grossAmount: string;
  signatureKey: string;
  serverKey: string;
}): boolean {
  const { orderId, statusCode, grossAmount, signatureKey, serverKey } = params;
  if (!orderId || !statusCode || !grossAmount || !signatureKey || !serverKey) {
    return false;
  }
  const raw = `${orderId}${statusCode}${grossAmount}${serverKey.trim()}`;
  const expected = createHash("sha512").update(raw).digest("hex").toLowerCase();
  const actual = signatureKey.trim().toLowerCase();
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(actual, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function classifyMidtransTransactionStatus(
  transactionStatus: unknown,
  fraudStatus?: unknown,
): MidtransTransactionClassification {
  const tx = String(transactionStatus ?? "").trim().toLowerCase();
  const fraud = String(fraudStatus ?? "").trim().toLowerCase();

  if (
    tx === "refund" ||
    tx === "partial_refund" ||
    tx === "chargeback" ||
    tx === "partial_chargeback"
  ) {
    return "refunded";
  }
  if (tx === "deny" || tx === "cancel" || tx === "expire" || tx === "failure") {
    return "failed";
  }
  if (tx === "settlement") {
    return "paid";
  }
  if (tx === "capture") {
    if (!fraud || fraud === "accept") return "paid";
    if (fraud === "challenge") return "pending";
    return "failed";
  }
  if (tx === "pending" || tx === "authorize") {
    return "pending";
  }
  return "unknown";
}

export function isMidtransHealthCacheFresh(ttlMs = 60_000): boolean {
  if (!cachedHealthStatus.checkedAtMs) return false;
  return Date.now() - cachedHealthStatus.checkedAtMs < ttlMs;
}

export async function resolveMidtransCredentials(
  accessToken?: string | null,
): Promise<MidtransCredentials> {
  if (cachedCredentials && Date.now() - cachedCredentials.cachedAtMs < CREDENTIALS_CACHE_TTL_MS) {
    return {
      serverKey: cachedCredentials.serverKey,
      clientKey: cachedCredentials.clientKey,
      merchantId: cachedCredentials.merchantId,
      isProduction: cachedCredentials.isProduction,
      source: cachedCredentials.source,
      serverKeyHint: cachedCredentials.serverKeyHint,
    };
  }

  let dbServerKey = "";
  let dbClientKey = "";
  let dbMerchantId = "";
  let dbIsProd: unknown = undefined;

  try {
    const { data } = await runWithSupabaseFallback(accessToken, (sb) =>
      sb
        .from("winning_engine_config")
        .select("batch_diagnostics_snapshot")
        .eq("id", "default")
        .maybeSingle(),
    );
    const snapshot = data?.batch_diagnostics_snapshot as Record<string, any> | null;
    const cfg = snapshot?.midtrans_config as Record<string, any> | undefined;
    if (cfg && typeof cfg === "object") {
      dbServerKey = String(cfg.serverKey || "").trim();
      dbClientKey = String(cfg.clientKey || "").trim();
      dbMerchantId = String(cfg.merchantId || "").trim();
      dbIsProd = cfg.isProduction;
    }
  } catch (err) {
    console.warn("[MidtransHealth] Supabase fetch error, fallback to env:", err);
  }

  const envServerKey = (
    process.env.MIDTRANS_SERVER_KEY ||
    process.env.MIDTRANS_SERVER_KEY_SANDBOX ||
    ""
  ).trim();
  const envClientKey = (
    process.env.MIDTRANS_CLIENT_KEY ||
    process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY ||
    ""
  ).trim();
  const envMerchantId = (process.env.MIDTRANS_MERCHANT_ID || "").trim();
  const envIsProd = process.env.MIDTRANS_IS_PRODUCTION;

  const serverKey = dbServerKey || envServerKey;
  const clientKey = dbClientKey || envClientKey;
  const merchantId = dbMerchantId || envMerchantId;
  const isProduction = inferMidtransIsProduction(
    serverKey,
    clientKey,
    dbServerKey ? (dbIsProd ?? envIsProd) : (envIsProd ?? dbIsProd),
  );
  const source: "database" | "env" | "none" = dbServerKey
    ? "database"
    : envServerKey
      ? "env"
      : "none";

  const resolved: MidtransCredentials = {
    serverKey,
    clientKey,
    merchantId,
    isProduction,
    source,
    serverKeyHint: maskMidtransKeyHint(serverKey),
  };
  cachedCredentials = { ...resolved, cachedAtMs: Date.now() };
  return resolved;
}

export async function saveMidtransConfig(
  params: {
    serverKey: string;
    clientKey: string;
    merchantId?: string;
    isProduction: boolean;
  },
  accessToken?: string | null,
  verifiedHealth?: MidtransHealthStatus,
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

    const prevSnapshot = (existing?.batch_diagnostics_snapshot as Record<string, any>) || {};
    const cleanServerKey = params.serverKey.trim();
    const cleanClientKey = params.clientKey.trim();
    const cleanMerchantId = (params.merchantId || "").trim();

    const updatedSnapshot = {
      ...prevSnapshot,
      midtrans_config: {
        serverKey: cleanServerKey,
        clientKey: cleanClientKey,
        merchantId: cleanMerchantId,
        isProduction: Boolean(params.isProduction),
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
        { onConflict: "id" },
      );

    if (error) {
      return { ok: false, message: `Gagal menyimpan ke database: ${error.message}` };
    }

    invalidateMidtransCredentialsCache();

    if (verifiedHealth) {
      cachedHealthStatus = {
        ...verifiedHealth,
        isProduction: Boolean(params.isProduction),
        source: "database",
        serverKeyHint: maskMidtransKeyHint(cleanServerKey),
        clientKey: cleanClientKey,
        merchantId: cleanMerchantId,
        checkedAtMs: Date.now(),
      };
    } else {
      cachedHealthStatus = {
        ...cachedHealthStatus,
        checkedAtMs: 0,
        isProduction: Boolean(params.isProduction),
        source: "database",
        serverKeyHint: maskMidtransKeyHint(cleanServerKey),
        clientKey: cleanClientKey,
        merchantId: cleanMerchantId,
      };
    }

    return { ok: true, message: "Kredensial Midtrans berhasil disimpan ke Supabase Cloud." };
  } catch (err: any) {
    return { ok: false, message: err?.message || "Gagal menyimpan konfigurasi Midtrans" };
  }
}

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
        whatsappAdminPhone: data?.whatsapp_admin_phone || process.env.WHATSAPP_ADMIN_PHONE || "",
        whatsappApiKey: data?.whatsapp_api_key || process.env.WHATSAPP_API_KEY || process.env.FONNTE_TOKEN || "",
        telegramBotToken: data?.telegram_bot_token || process.env.TELEGRAM_BOT_TOKEN || "",
        telegramChatId: data?.telegram_chat_id || process.env.TELEGRAM_CHAT_ID || "",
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

export async function sendMidtransAlert(params: {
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
      reason: `Alert disaring (cooldown aktif, tunggu ${remainingMins} menit lagi).`,
    };
  }

  const config = await getAdminAlertConfig(params.accessToken);
  const timeStr = new Date().toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
    dateStyle: "full",
    timeStyle: "medium",
  });

  const alertText = [
    `🚨 *ALERT MIDTRANS PAYMENT GATEWAY (FROYEK)* 🚨`,
    ``,
    `⚠️ *STATUS: HTTP ${params.status}*`,
    `🕒 *Waktu:* ${timeStr} WIB`,
    `❌ *Penyebab:* ${params.reason}`,
    params.context ? `📋 *Konteks:* ${params.context}` : ``,
    ``,
    `🛡️ *Tindakan Otomatis Sistem:*`,
    `Checkout otomatis fallback ke *Mayar / Lynk.id* agar pembeli tetap dapat menyelesaikan transaksi tanpa hambatan.`,
    ``,
    `👉 *Langkah Perbaikan:*`,
    `1. Buka Midtrans Dashboard (Settings -> Access Keys).`,
    `2. Pastikan Server Key, Client Key, dan mode Sandbox/Production cocok.`,
    `3. Perbarui kunci di Admin Froyek -> Page Setup -> Pembayaran.`,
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
    return { sent: true, reason: "Alert Midtrans berhasil dikirim ke WhatsApp & Telegram Admin." };
  } catch (err: any) {
    return { sent: false, reason: err?.message || "Gagal mengirim alert Midtrans" };
  }
}

export async function checkMidtransHealth(options?: {
  customServerKey?: string;
  customClientKey?: string;
  customMerchantId?: string;
  customIsProduction?: boolean;
  triggerAlertOnFail?: boolean;
  accessToken?: string | null;
}): Promise<MidtransHealthStatus> {
  const isCustomTest = Boolean(options?.customServerKey);
  const creds = isCustomTest
    ? {
        serverKey: String(options?.customServerKey || "").trim(),
        clientKey: String(options?.customClientKey || "").trim(),
        merchantId: String(options?.customMerchantId || "").trim(),
        isProduction: inferMidtransIsProduction(
          options?.customServerKey,
          options?.customClientKey,
          options?.customIsProduction,
        ),
        source: "none" as const,
        serverKeyHint: maskMidtransKeyHint(options?.customServerKey),
      }
    : await resolveMidtransCredentials(options?.accessToken);

  if (!creds.serverKey) {
    const statusResult: MidtransHealthStatus = {
      ok: false,
      status: "unconfigured",
      message: "Midtrans Server Key belum dikonfigurasi (checkout memakai auto-fallback Mayar/Lynk).",
      lastChecked: new Date().toISOString(),
      isProduction: creds.isProduction,
      isFallbackActive: true,
      source: creds.source,
      serverKeyHint: "",
      clientKey: creds.clientKey,
      merchantId: creds.merchantId,
      checkedAtMs: Date.now(),
    };
    if (!isCustomTest) cachedHealthStatus = statusResult;
    return statusResult;
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    const coreBase = getMidtransCoreApiBaseUrl(creds.isProduction);
    const res = await fetch(`${coreBase}/v2/FROYEK-HEALTHCHECK-000/status`, {
      method: "GET",
      headers: {
        Authorization: buildMidtransAuthHeader(creds.serverKey),
        Accept: "application/json",
      },
      cache: "no-store",
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    const json = await res.json().catch(() => ({})) as Record<string, unknown>;
    const midtransCode = String(json?.status_code ?? res.status);

    // Midtrans mengembalikan HTTP 404 / status_code 404 jika kredensial VALID tetapi order dummy tidak ada
    if (res.ok || res.status === 404 || midtransCode === "404") {
      const envLabel = creds.isProduction ? "Production" : "Sandbox";
      const statusResult: MidtransHealthStatus = {
        ok: true,
        status: "healthy",
        httpStatusCode: res.status,
        message: `Koneksi Midtrans (${envLabel}) aktif dan terverifikasi.`,
        lastChecked: new Date().toISOString(),
        isProduction: creds.isProduction,
        isFallbackActive: false,
        source: creds.source,
        serverKeyHint: creds.serverKeyHint,
        clientKey: creds.clientKey,
        merchantId: creds.merchantId,
        checkedAtMs: Date.now(),
      };
      if (!isCustomTest) cachedHealthStatus = statusResult;
      return statusResult;
    }

    if (res.status === 401 || midtransCode === "401") {
      const statusResult: MidtransHealthStatus = {
        ok: false,
        status: "unauthorized",
        httpStatusCode: 401,
        message: "Unauthorized (401): Server Key Midtrans salah atau tidak sesuai mode Sandbox/Production.",
        lastChecked: new Date().toISOString(),
        isProduction: creds.isProduction,
        isFallbackActive: true,
        source: creds.source,
        serverKeyHint: creds.serverKeyHint,
        clientKey: creds.clientKey,
        merchantId: creds.merchantId,
        checkedAtMs: Date.now(),
      };
      if (!isCustomTest) {
        cachedHealthStatus = statusResult;
        if (options?.triggerAlertOnFail) {
          await sendMidtransAlert({
            status: 401,
            reason: statusResult.message,
            accessToken: options?.accessToken,
          });
          statusResult.lastAlertSent = cachedHealthStatus.lastAlertSent;
        }
      }
      return statusResult;
    }

    const statusResult: MidtransHealthStatus = {
      ok: false,
      status: "error",
      httpStatusCode: res.status,
      message: String(json?.status_message || `Midtrans API error (HTTP ${res.status})`),
      lastChecked: new Date().toISOString(),
      isProduction: creds.isProduction,
      isFallbackActive: true,
      source: creds.source,
      serverKeyHint: creds.serverKeyHint,
      clientKey: creds.clientKey,
      merchantId: creds.merchantId,
      checkedAtMs: Date.now(),
    };
    if (!isCustomTest) cachedHealthStatus = statusResult;
    return statusResult;
  } catch (err: any) {
    const statusResult: MidtransHealthStatus = {
      ok: false,
      status: "error",
      message: err?.name === "AbortError"
        ? "Koneksi Midtrans timeout (> 8 detik)"
        : err?.message || "Gagal menghubungi Midtrans API",
      lastChecked: new Date().toISOString(),
      isProduction: creds.isProduction,
      isFallbackActive: true,
      source: creds.source,
      serverKeyHint: creds.serverKeyHint,
      clientKey: creds.clientKey,
      merchantId: creds.merchantId,
      checkedAtMs: Date.now(),
    };
    if (!isCustomTest) cachedHealthStatus = statusResult;
    return statusResult;
  }
}

export function getCachedMidtransHealth(): MidtransHealthStatus {
  return cachedHealthStatus;
}

