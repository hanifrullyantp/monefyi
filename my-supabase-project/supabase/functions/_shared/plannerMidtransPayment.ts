import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import {
  buildMidtransBasicAuth,
  classifyMidtransStatus,
  getMidtransSnapTransactionUrl,
  resolveEdgeMidtransCredentials,
  verifyMidtransWebhookSignature,
} from "./midtransApi.ts";
import {
  processPlannerPurchaseActivation,
  type PlannerLynkProduct,
  type PlannerLynkResult,
} from "./plannerLynkPayment.ts";
import { sanitizeText } from "./sanitize.ts";

function pickEnv(name: string, fallback = "") {
  return (Deno.env.get(name) ?? fallback).trim();
}

function appendPaymentReturnUrl(returnUrl: string, status: "success" | "failed" | "cancelled"): string {
  try {
    const url = new URL(returnUrl);
    url.searchParams.set("payment", status);
    return url.toString();
  } catch {
    return returnUrl;
  }
}

export function buildMidtransOrderId(prefix = "FYK"): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rnd = crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
  return `${prefix}-${ts}-${rnd}`.slice(0, 48);
}

export type CreateMidtransCheckoutInput = {
  product: PlannerLynkProduct;
  orgId?: string;
  userId?: string;
  email?: string;
  customerName?: string;
  customerPhone?: string;
  amount: number;
  returnUrl: string;
  upgradeFrom?: "estimator_standard";
  creditAmount?: number;
};

function encodeCompactCustomField(meta: {
  product: PlannerLynkProduct;
  orgId?: string;
  userId?: string;
  email: string;
  upgradeFrom?: "estimator_standard";
  creditAmount?: number;
}): string {
  const compact: Record<string, string | number> = {
    p: meta.product,
    e: meta.email.slice(0, 90),
  };
  if (meta.orgId) compact.o = meta.orgId;
  if (meta.userId) compact.u = meta.userId;
  if (meta.upgradeFrom) compact.uf = meta.upgradeFrom;
  if (meta.creditAmount && meta.creditAmount > 0) compact.c = meta.creditAmount;
  const serialized = JSON.stringify(compact);
  if (serialized.length <= 255) return serialized;
  delete compact.e;
  return JSON.stringify(compact).slice(0, 255);
}

export function parseMidtransCustomField(raw: unknown): Record<string, string> {
  const text = String(raw ?? "").trim();
  if (!text) return {};
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    const out: Record<string, string> = {};
    if (parsed.p || parsed.product) out.product = String(parsed.p ?? parsed.product);
    if (parsed.o || parsed.org_id) out.org_id = String(parsed.o ?? parsed.org_id);
    if (parsed.u || parsed.user_id) out.user_id = String(parsed.u ?? parsed.user_id);
    if (parsed.e || parsed.customer_email) out.customer_email = String(parsed.e ?? parsed.customer_email);
    if (parsed.uf || parsed.upgrade_from) out.upgrade_from = String(parsed.uf ?? parsed.upgrade_from);
    if (parsed.c || parsed.credit) out.credit = String(parsed.c ?? parsed.credit);
    return out;
  } catch {
    return {};
  }
}

export function resolveMidtransCheckoutAmount(
  product: PlannerLynkProduct,
  amountOverride?: number,
): number {
  if (amountOverride != null && amountOverride > 0) return Math.round(amountOverride);
  const std = Number(pickEnv("ESTIMATOR_STANDARD_PRICE", "93000")) || 93000;
  const pro = Number(pickEnv("ESTIMATOR_PRO_PRICE", "199000")) || 199000;
  const planner = Number(pickEnv("PLANNER_PRO_MONTHLY_PRICE", "199000")) || 199000;
  if (product === "estimator_standard") return std;
  if (product === "estimator_pro") return pro;
  return planner;
}

function productDisplayName(product: PlannerLynkProduct): string {
  if (product === "estimator_pro") return "Froyek Estimator PRO";
  if (product === "planner_pro") return "Froyek Planner PRO";
  return "Froyek Estimator Standard";
}

export async function createPlannerMidtransCheckout(
  supa: SupabaseClient,
  input: CreateMidtransCheckoutInput,
): Promise<
  | {
      ok: true;
      orderId: string;
      snapToken: string;
      redirectUrl: string;
      clientKey: string;
      isProduction: boolean;
    }
  | { ok: false; error: string; unconfigured?: boolean }
> {
  const email = String(input.email ?? "").trim().toLowerCase();
  if (!email.includes("@")) {
    return { ok: false, error: "Email wajib untuk checkout Midtrans" };
  }
  const grossAmount = Math.round(Number(input.amount) || 0);
  if (grossAmount <= 0) {
    return { ok: false, error: "Jumlah checkout tidak valid" };
  }

  const creds = await resolveEdgeMidtransCredentials(supa);
  if (!creds.serverKey) {
    return { ok: false, error: "MIDTRANS_SERVER_KEY belum dikonfigurasi", unconfigured: true };
  }

  const orderId = buildMidtransOrderId("FYK");
  const finishUrl = appendPaymentReturnUrl(input.returnUrl, "success");
  const failedUrl = appendPaymentReturnUrl(input.returnUrl, "failed");
  const customField1 = encodeCompactCustomField({
    product: input.product,
    orgId: input.orgId,
    userId: input.userId,
    email,
    upgradeFrom: input.upgradeFrom,
    creditAmount: input.creditAmount,
  });

  const snapPayload: Record<string, unknown> = {
    transaction_details: {
      order_id: orderId,
      gross_amount: grossAmount,
    },
    customer_details: {
      first_name: sanitizeText(input.customerName || email.split("@")[0] || "Pelanggan", 80),
      email,
      ...(input.customerPhone ? { phone: sanitizeText(input.customerPhone, 24) } : {}),
    },
    item_details: [
      {
        id: input.product,
        name: productDisplayName(input.product),
        price: grossAmount,
        quantity: 1,
      },
    ],
    callbacks: {
      finish: finishUrl,
      error: failedUrl,
      pending: input.returnUrl,
    },
    custom_field1: customField1,
  };

  const snapUrl = getMidtransSnapTransactionUrl(creds.isProduction);
  const res = await fetch(snapUrl, {
    method: "POST",
    headers: {
      Authorization: buildMidtransBasicAuth(creds.serverKey),
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(snapPayload),
  });

  const parsed = await res.json().catch(() => ({})) as Record<string, unknown>;
  if (!res.ok) {
    const errList = Array.isArray(parsed.error_messages) ? parsed.error_messages.join(", ") : "";
    return {
      ok: false,
      error: errList || String(parsed.status_message ?? parsed.error ?? `Midtrans Snap HTTP ${res.status}`),
    };
  }

  const snapToken = String(parsed.token ?? parsed.snap_token ?? "").trim();
  const redirectUrl = String(parsed.redirect_url ?? "").trim();
  if (!snapToken && !redirectUrl) {
    return { ok: false, error: "Midtrans tidak mengembalikan Snap token" };
  }

  const meta: Record<string, string> = {
    product: input.product,
    org_id: input.orgId ?? "",
    user_id: input.userId ?? "",
    customer_email: email,
  };
  if (input.upgradeFrom) meta.upgrade_from = input.upgradeFrom;
  if (input.creditAmount && input.creditAmount > 0) meta.credit = String(input.creditAmount);

  try {
    await supa.from("planner_checkout_sessions").insert({
      provider: "midtrans",
      external_id: orderId,
      org_id: input.orgId || null,
      user_id: input.userId || null,
      product: input.product,
      amount: grossAmount,
      status: "pending",
      metadata: meta,
    });
  } catch (sessionErr) {
    console.warn("planner_checkout_sessions insert (midtrans):", (sessionErr as Error)?.message);
  }

  return {
    ok: true,
    orderId,
    snapToken,
    redirectUrl,
    clientKey: creds.clientKey,
    isProduction: creds.isProduction,
  };
}

export async function processPlannerMidtransPurchase(
  supa: SupabaseClient,
  payload: Record<string, unknown>,
): Promise<PlannerLynkResult> {
  try {
    const orderId = String(payload.order_id ?? "").trim();
    const statusCode = String(payload.status_code ?? "").trim();
    const grossAmountRaw = String(payload.gross_amount ?? "").trim();
    const signatureKey = String(payload.signature_key ?? "").trim();
    const transactionStatus = String(payload.transaction_status ?? "").trim();
    const fraudStatus = String(payload.fraud_status ?? "").trim();
    const transactionId = String(payload.transaction_id ?? orderId).trim();

    if (!orderId || !statusCode || !grossAmountRaw || !signatureKey || !transactionStatus) {
      return { status: 400, body: { error: "Missing required Midtrans notification fields" } };
    }

    const creds = await resolveEdgeMidtransCredentials(supa);
    if (!creds.serverKey) {
      return { status: 500, body: { error: "MIDTRANS_SERVER_KEY not configured" } };
    }

    const validSig = await verifyMidtransWebhookSignature({
      orderId,
      statusCode,
      grossAmount: grossAmountRaw,
      signatureKey,
      serverKey: creds.serverKey,
    });
    if (!validSig) {
      return { status: 401, body: { error: "Invalid Midtrans signature_key" } };
    }

    const statusKind = classifyMidtransStatus(transactionStatus, fraudStatus);
    if (statusKind !== "paid") {
      if (statusKind === "failed" || statusKind === "pending") {
        try {
          await supa
            .from("planner_checkout_sessions")
            .update({
              status: statusKind === "failed"
                ? (transactionStatus.toLowerCase() === "expire" ? "expired" : "failed")
                : "pending",
              updated_at: new Date().toISOString(),
            })
            .eq("provider", "midtrans")
            .eq("external_id", orderId)
            .neq("status", "paid");
        } catch {
          // non-blocking
        }
      }
      return {
        status: 200,
        body: { ok: true, ignored: true, statusKind, transactionStatus },
      };
    }

    const custom = parseMidtransCustomField(payload.custom_field1);
    const { data: session } = await supa
      .from("planner_checkout_sessions")
      .select("org_id, user_id, product, amount, metadata")
      .eq("provider", "midtrans")
      .eq("external_id", orderId)
      .maybeSingle();

    if (session) {
      const md = (session.metadata && typeof session.metadata === "object")
        ? session.metadata as Record<string, unknown>
        : {};
      for (const [k, v] of Object.entries(md)) {
        if (v != null && String(v).trim()) custom[k.toLowerCase()] = String(v).trim();
      }
      if (session.org_id) custom.org_id = String(session.org_id);
      if (session.user_id) custom.user_id = String(session.user_id);
      if (session.product) custom.product = String(session.product);
    }

    let customerEmail = String(
      payload.customer_email ?? payload.email ?? custom.customer_email ?? "",
    ).trim().toLowerCase();
    let customerName = sanitizeText(String(payload.customer_name ?? ""), 120);
    let customerPhone = sanitizeText(String(payload.customer_phone ?? ""), 40);

    if (!customerEmail.includes("@")) {
      const { data: orderRow } = await supa
        .from("orders")
        .select("email, full_name, phone, raw_payload")
        .contains("raw_payload", { midtransOrderId: orderId })
        .limit(1)
        .maybeSingle();
      if (orderRow?.email) {
        customerEmail = String(orderRow.email).trim().toLowerCase();
        if (!customerName && orderRow.full_name) customerName = sanitizeText(String(orderRow.full_name), 120);
        if (!customerPhone && orderRow.phone) customerPhone = sanitizeText(String(orderRow.phone), 40);
      }
    }

    if (!customerEmail.includes("@")) {
      return { status: 400, body: { error: "Missing customer email for Midtrans order" } };
    }

    const amount = Math.round(Number(grossAmountRaw) || Number(session?.amount ?? 0) || 0);
    const item = {
      title: productDisplayName((custom.product as PlannerLynkProduct) || "estimator_standard"),
    } as Record<string, unknown>;

    return processPlannerPurchaseActivation(supa, {
      paymentProvider: "midtrans",
      payload,
      messageId: `${orderId}:${transactionStatus.toLowerCase()}`,
      refId: orderId,
      customerEmail,
      customerName: customerName || customerEmail.split("@")[0] || "Pelanggan",
      customerPhone,
      custom,
      item,
      qty: 1,
      amount,
      idempotencyTable: "midtrans_webhook_events",
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Unknown error";
    console.error("processPlannerMidtransPurchase:", msg);
    return { status: 500, body: { error: msg } };
  }
}

