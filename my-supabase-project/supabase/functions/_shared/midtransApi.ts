import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

function pickEnv(name: string, fallback = "") {
  return (Deno.env.get(name) ?? fallback).trim();
}

export type EdgeMidtransCredentials = {
  serverKey: string;
  clientKey: string;
  merchantId: string;
  isProduction: boolean;
  source: "env" | "database" | "none";
};

function parseBoolFlag(val: unknown): boolean | null {
  if (typeof val === "boolean") return val;
  if (typeof val === "string") {
    const clean = val.trim().toLowerCase();
    if (clean === "true" || clean === "1" || clean === "production") return true;
    if (clean === "false" || clean === "0" || clean === "sandbox") return false;
  }
  return null;
}

export function inferMidtransProduction(serverKey: string, clientKey: string, explicit?: unknown): boolean {
  const parsed = parseBoolFlag(explicit);
  if (parsed !== null) return parsed;
  if (serverKey.startsWith("SB-Mid-") || clientKey.startsWith("SB-Mid-")) return false;
  if (serverKey.startsWith("Mid-") || clientKey.startsWith("Mid-")) return true;
  return false;
}

export async function resolveEdgeMidtransCredentials(
  supa?: SupabaseClient | null,
): Promise<EdgeMidtransCredentials> {
  const envServerKey = pickEnv("MIDTRANS_SERVER_KEY");
  const envClientKey = pickEnv("MIDTRANS_CLIENT_KEY") || pickEnv("NEXT_PUBLIC_MIDTRANS_CLIENT_KEY");
  const envMerchantId = pickEnv("MIDTRANS_MERCHANT_ID");
  const envIsProd = Deno.env.get("MIDTRANS_IS_PRODUCTION");

  let dbServerKey = "";
  let dbClientKey = "";
  let dbMerchantId = "";
  let dbIsProd: unknown = undefined;

  if (supa && (!envServerKey || !envClientKey)) {
    try {
      const { data } = await supa
        .from("winning_engine_config")
        .select("batch_diagnostics_snapshot")
        .eq("id", "default")
        .maybeSingle();
      const snapshot = (data?.batch_diagnostics_snapshot && typeof data.batch_diagnostics_snapshot === "object")
        ? data.batch_diagnostics_snapshot as Record<string, unknown>
        : null;
      const cfg = (snapshot?.midtrans_config && typeof snapshot.midtrans_config === "object")
        ? snapshot.midtrans_config as Record<string, unknown>
        : null;
      if (cfg) {
        dbServerKey = String(cfg.serverKey ?? "").trim();
        dbClientKey = String(cfg.clientKey ?? "").trim();
        dbMerchantId = String(cfg.merchantId ?? "").trim();
        dbIsProd = cfg.isProduction;
      }
    } catch {
      // ignore fallback DB read failure
    }
  }

  const serverKey = dbServerKey || envServerKey;
  const clientKey = dbClientKey || envClientKey;
  const merchantId = dbMerchantId || envMerchantId;
  const isProduction = inferMidtransProduction(
    serverKey,
    clientKey,
    dbServerKey ? (dbIsProd ?? envIsProd) : (envIsProd ?? dbIsProd),
  );
  const source: "env" | "database" | "none" = dbServerKey
    ? "database"
    : envServerKey
      ? "env"
      : "none";

  return { serverKey, clientKey, merchantId, isProduction, source };
}

export function buildMidtransBasicAuth(serverKey: string): string {
  return `Basic ${btoa(`${serverKey.trim()}:`)}`;
}

export function getMidtransSnapTransactionUrl(isProduction: boolean): string {
  return isProduction
    ? "https://app.midtrans.com/snap/v1/transactions"
    : "https://app.sandbox.midtrans.com/snap/v1/transactions";
}

export function getMidtransCoreStatusUrl(orderId: string, isProduction: boolean): string {
  const base = isProduction ? "https://api.midtrans.com" : "https://api.sandbox.midtrans.com";
  return `${base}/v2/${encodeURIComponent(orderId)}/status`;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyMidtransWebhookSignature(params: {
  orderId: string;
  statusCode: string;
  grossAmount: string;
  signatureKey: string;
  serverKey: string;
}): Promise<boolean> {
  const { orderId, statusCode, grossAmount, signatureKey, serverKey } = params;
  if (!orderId || !statusCode || !grossAmount || !signatureKey || !serverKey) return false;
  const raw = `${orderId}${statusCode}${grossAmount}${serverKey.trim()}`;
  const digest = await crypto.subtle.digest("SHA-512", new TextEncoder().encode(raw));
  const expected = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toLowerCase();
  return constantTimeEqual(expected, signatureKey.trim().toLowerCase());
}

export type MidtransStatusKind = "paid" | "pending" | "failed" | "refunded" | "unknown";

export function classifyMidtransStatus(
  transactionStatus: unknown,
  fraudStatus?: unknown,
): MidtransStatusKind {
  const tx = String(transactionStatus ?? "").trim().toLowerCase();
  const fraud = String(fraudStatus ?? "").trim().toLowerCase();

  if (tx === "refund" || tx === "partial_refund" || tx === "chargeback" || tx === "partial_chargeback") {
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

