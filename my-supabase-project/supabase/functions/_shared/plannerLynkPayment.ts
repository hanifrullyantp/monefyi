import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { generateSetupPasswordUrl } from "./auth-setup-link.ts";
import { sendEmailSafe } from "./email.ts";
import { purchaseEmailHtml, purchaseEmailSubject, purchaseEmailText } from "./purchase-email.ts";
import { grantProductEntitlement, PRODUCT_PLANNER } from "./productEntitlements.ts";
import { sanitizeText, slugify } from "./sanitize.ts";

export type PlannerLynkProduct = "estimator_standard" | "estimator_pro" | "planner_pro";

export type PlannerLynkResult = {
  status: number;
  body: Record<string, unknown>;
};

function pickEnv(name: string, fallback = "") {
  return (Deno.env.get(name) ?? fallback).trim();
}

export { verifyLynkWebhookPayload } from "./lynkSignature.ts";

function addDays(date: Date, days: number) {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

function toDateOnlyISO(dt: Date) {
  return dt.toISOString().slice(0, 10);
}

function parseQty(item: Record<string, unknown>): number {
  const q = Number(item?.qty ?? 1);
  if (!Number.isFinite(q) || q <= 0) return 1;
  return Math.floor(q);
}

function parseKeyValueBlob(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw) return out;

  if (typeof raw === "object" && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (v != null && String(v).trim()) out[k.toLowerCase()] = String(v).trim();
    }
    return out;
  }

  if (typeof raw === "string") {
    for (const part of raw.split(/[\n;&]/)) {
      const [k, ...rest] = part.split("=");
      if (!k || rest.length === 0) continue;
      out[k.trim().toLowerCase()] = rest.join("=").trim();
    }
  }
  return out;
}

export function extractLynkCustomFields(messageData: Record<string, unknown>): Record<string, string> {
  const merged: Record<string, string> = {};
  const sources = [
    messageData.custom_fields,
    messageData.customFields,
    messageData.metadata,
    messageData.meta,
    messageData.notes,
    messageData.note,
    messageData.additional_data,
    messageData.additionalData,
    messageData.ref_data,
    messageData.refData,
  ];
  for (const src of sources) Object.assign(merged, parseKeyValueBlob(src));
  return merged;
}

export function unwrapLynkMessageData(payload: Record<string, unknown>): Record<string, unknown> {
  const data = (payload.data && typeof payload.data === "object")
    ? payload.data as Record<string, unknown>
    : payload;
  const messageData = data.message_data ?? data.messageData ?? data;
  return (messageData && typeof messageData === "object")
    ? messageData as Record<string, unknown>
    : {};
}

export type LynkOrderSyncKind = "paid" | "refunded" | "failed" | "pending" | "unknown";

export function normalizePhoneForMatch(phone: string): string {
  const digits = String(phone || "").replace(/[^0-9]/g, "");
  if (!digits) return "";
  if (digits.startsWith("62")) return digits;
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  return `62${digits}`;
}

export function classifyLynkEventStatus(payload: Record<string, unknown>): {
  kind: LynkOrderSyncKind;
  rawStatus: string;
} {
  const data = (payload.data && typeof payload.data === "object")
    ? payload.data as Record<string, unknown>
    : payload;
  const event = String(payload.event ?? payload.type ?? data.event ?? "").toLowerCase();
  const action = String(data.message_action ?? payload.message_action ?? "").toUpperCase();
  const status = String(
    data.status ?? (unwrapLynkMessageData(payload).status as string) ?? "",
  ).toLowerCase();
  const rawStatus = action || status || event || "unknown";

  if (
    action === "REFUND" ||
    action === "REFUNDED" ||
    status === "refund" ||
    status === "refunded" ||
    event.includes("refund")
  ) {
    return { kind: "refunded", rawStatus };
  }
  if (
    action === "FAILED" ||
    action === "CANCELLED" ||
    action === "CANCELED" ||
    action === "EXPIRED" ||
    action === "VOID" ||
    status === "failed" ||
    status === "cancelled" ||
    status === "canceled" ||
    status === "expired" ||
    status === "void" ||
    event.includes("failed") ||
    event.includes("expired") ||
    event.includes("cancel")
  ) {
    return { kind: "failed", rawStatus };
  }
  if (
    action === "PENDING" ||
    action === "UNPAID" ||
    action === "WAITING" ||
    action === "CREATED" ||
    status === "pending" ||
    status === "unpaid" ||
    status === "waiting" ||
    event.includes("pending") ||
    event.includes("created")
  ) {
    return { kind: "pending", rawStatus };
  }
  if (
    action === "SUCCESS" ||
    action === "PAID" ||
    status === "success" ||
    status === "paid" ||
    status === "settlement" ||
    event.includes("payment.received") ||
    event.includes("payment_received")
  ) {
    return { kind: "paid", rawStatus };
  }
  return { kind: "unknown", rawStatus };
}

export function isLynkPaymentSuccess(payload: Record<string, unknown>): boolean {
  return classifyLynkEventStatus(payload).kind === "paid";
}

const ESTIMATOR_SKU = ["16w36xe7z3v1", "qynky6065k37"];

export function looksLikePlannerLynkPurchase(payload: Record<string, unknown>): boolean {
  const messageData = unwrapLynkMessageData(payload);
  const custom = extractLynkCustomFields(messageData);
  const item = ((messageData.items as unknown[])?.[0] || {}) as Record<string, unknown>;
  const explicit = `${custom.product || ""} ${custom.plan || ""}`.toLowerCase().replace(/-/g, "_");
  if (explicit.includes("estimator") || explicit.includes("planner_pro")) return true;

  const title = String(item.title ?? custom.item_title ?? "").toLowerCase();
  if (title.includes("estimator")) return true;
  if (title.includes("planner") && title.includes("pro")) return true;

  const blob = JSON.stringify(messageData).toLowerCase();
  if (blob.includes("estimator")) return true;
  return ESTIMATOR_SKU.some((sku) => blob.includes(sku));
}

export function mapProductFromPayload(
  item: Record<string, unknown>,
  custom: Record<string, string>,
  amount: number,
): {
  product: PlannerLynkProduct;
  tier: "estimator" | "pro";
  variant: "standard" | "pro" | null;
  label: string;
  isUpgrade?: boolean;
} {
  const upgradeDeltaList = Number(pickEnv("ESTIMATOR_UPGRADE_DELTA", "100000")) || 100000;
  const upgradeDeltaPromo = Number(pickEnv("ESTIMATOR_UPGRADE_DELTA_FROM_PROMO", "106000")) || 106000;
  const upgradeFrom = (custom.upgrade_from || custom.upgradeFrom || "").toLowerCase().replace(/-/g, "_");
  const explicit = (custom.product || custom.plan || "").toLowerCase().replace(/-/g, "_");

  if (explicit === "estimator_pro" && upgradeFrom === "estimator_standard") {
    return { product: "estimator_pro", tier: "estimator", variant: "pro", label: "Upgrade Estimator Pro", isUpgrade: true };
  }
  if (
    (amount === upgradeDeltaList || amount === upgradeDeltaPromo)
    && (explicit === "estimator_pro" || upgradeFrom === "estimator_standard")
  ) {
    return { product: "estimator_pro", tier: "estimator", variant: "pro", label: "Upgrade Estimator Pro", isUpgrade: true };
  }
  if (explicit === "estimator_standard") {
    return { product: "estimator_standard", tier: "estimator", variant: "standard", label: "Froyek Estimator Standard" };
  }
  if (explicit === "estimator_pro") {
    return { product: "estimator_pro", tier: "estimator", variant: "pro", label: "Froyek Estimator Pro" };
  }
  if (explicit === "planner_pro" || explicit === "pro") {
    return { product: "planner_pro", tier: "pro", variant: null, label: "Froyek Pro Bulanan" };
  }

  const title = String(item?.title ?? custom.item_title ?? "").toLowerCase();
  if (title.includes("planner") && title.includes("pro")) {
    return { product: "planner_pro", tier: "pro", variant: null, label: "Froyek Pro Bulanan" };
  }
  if (title.includes("estimator") && title.includes("pro")) {
    return { product: "estimator_pro", tier: "estimator", variant: "pro", label: "Froyek Estimator Pro" };
  }
  if (title.includes("estimator")) {
    return { product: "estimator_standard", tier: "estimator", variant: "standard", label: "Froyek Estimator Standard" };
  }

  const promoPrice = Number(pickEnv("ESTIMATOR_LAUNCH_PROMO_PRICE", "93000")) || 93000;
  const stdPrice = Number(pickEnv("ESTIMATOR_STANDARD_PRICE", "93000")) || 93000;
  const proPrice = Number(pickEnv("ESTIMATOR_PRO_PRICE", "199000")) || 199000;
  if (amount === promoPrice || amount === stdPrice) {
    return { product: "estimator_standard", tier: "estimator", variant: "standard", label: "Froyek Estimator Standard" };
  }
  if (amount === proPrice) {
    return { product: "estimator_pro", tier: "estimator", variant: "pro", label: "Froyek Estimator Pro" };
  }
  return { product: "estimator_standard", tier: "estimator", variant: "standard", label: "Froyek Estimator Standard" };
}

function customerEmailFrom(messageData: Record<string, unknown>, custom: Record<string, string>): string {
  const customer = (messageData.customer && typeof messageData.customer === "object")
    ? messageData.customer as Record<string, unknown>
    : {};
  return String(
    customer.email
      ?? messageData.customer_email
      ?? custom.customer_email
      ?? messageData.email
      ?? messageData.buyer_email
      ?? "",
  ).trim().toLowerCase();
}

async function findUserIdByEmail(supa: SupabaseClient, email: string): Promise<string | null> {
  const perPage = 200;
  for (let page = 1; page <= 50; page++) {
    const list = await supa.auth.admin.listUsers({ page, perPage });
    if (list.error) break;
    const users = list.data?.users || [];
    const u = users.find((x) => String(x.email || "").toLowerCase() === email);
    if (u?.id) return u.id;
    if (users.length < perPage) break;
  }
  return null;
}

async function ensureUser(
  supa: SupabaseClient,
  email: string,
  name: string,
  phone: string,
): Promise<{ userId: string; isNewUser: boolean }> {
  const existing = await findUserIdByEmail(supa, email);
  if (existing) return { userId: existing, isNewUser: false };

  const pw = crypto.randomUUID().replace(/-/g, "").slice(0, 16) + "A1!";
  const createRes = await supa.auth.admin.createUser({
    email,
    password: pw,
    email_confirm: true,
    user_metadata: { name, phone },
  });
  if (createRes.error || !createRes.data?.user?.id) {
    throw new Error(createRes.error?.message || "Failed to create user");
  }
  return { userId: createRes.data.user.id, isNewUser: true };
}

async function ensureOwnerOrg(supa: SupabaseClient, userId: string, orgName: string): Promise<string> {
  const { data: member } = await supa
    .from("planner_org_members")
    .select("org_id")
    .eq("user_id", userId)
    .eq("status", "active")
    .maybeSingle();
  if (member?.org_id) return member.org_id as string;

  const slug = `${slugify(orgName || "org")}-${Date.now().toString(36)}`;
  const { data: org, error: orgErr } = await supa
    .from("planner_organizations")
    .insert({
      name: orgName || "Organisasi Saya",
      slug,
      owner_id: userId,
      industry: "construction",
      team_size: "1-10",
      timezone: "Asia/Jakarta",
      brand_color: "#6366f1",
      onboarding_completed: false,
      settings: { business_type: "construction", currency: "IDR", timezone: "Asia/Jakarta" },
    })
    .select("id")
    .single();
  if (orgErr || !org?.id) throw new Error(orgErr?.message || "Failed to create org");

  await supa.from("profiles").upsert({
    id: userId,
    name: sanitizeText(orgName, 120),
    onboarding_completed: false,
  });

  const { error: memErr } = await supa.from("planner_org_members").insert({
    org_id: org.id,
    user_id: userId,
    role: "owner",
    status: "active",
    accepted_at: new Date().toISOString(),
  });
  if (memErr) throw new Error(memErr.message);

  try {
    await grantProductEntitlement(supa, userId, PRODUCT_PLANNER, "lynk_purchase");
  } catch (e) {
    console.warn("grantProductEntitlement (planner) non-fatal:", (e as Error).message);
  }
  return org.id as string;
}

async function sendPurchaseConfirmation(params: {
  email: string;
  isNewUser: boolean;
  customerName: string;
  mapped: { label: string; product: PlannerLynkProduct; tier: "estimator" | "pro" };
  amount: number;
  refId: string;
  expiresLabel: string | null;
  setupPasswordUrl: string | null;
}): Promise<{ ok: boolean; skipped?: boolean; reason?: string; resendId?: string }> {
  const isEstimator = params.mapped.tier === "estimator";
  const plannerSiteUrl = pickEnv("APP_URL", "https://froyek.com").replace(/\/$/, "");
  const estimatorSiteUrl = pickEnv("ESTIMATOR_SITE_URL", "https://estimator.froyek.com").replace(/\/$/, "");
  const plannerAppUrl = pickEnv("PLANNER_APP_URL", `${plannerSiteUrl}/app`).replace(/\/$/, "");
  const estimatorAppUrl = pickEnv("ESTIMATOR_APP_URL", `${estimatorSiteUrl}/app`).replace(/\/$/, "");
  const mailParams = {
    appUrl: isEstimator ? estimatorSiteUrl : plannerSiteUrl,
    appBaseUrl: isEstimator ? estimatorAppUrl : plannerAppUrl,
    name: params.customerName,
    planLabel: params.mapped.label,
    amount: params.amount,
    refId: params.refId,
    expiresLabel: params.expiresLabel,
    isNewUser: params.isNewUser,
    setupPasswordUrl: params.setupPasswordUrl,
    isEstimator,
  };
  const emailRes = await sendEmailSafe({
    to: params.email,
    product: "froyek",
    subject: purchaseEmailSubject(params.mapped.label),
    html: purchaseEmailHtml(mailParams),
    text: purchaseEmailText(mailParams),
  });
  if (!emailRes.ok) {
    console.error("purchase email failed:", emailRes.reason || emailRes.skipped);
  } else {
    console.log("purchase email sent:", emailRes.resendId || "ok");
  }
  return emailRes;
}

type OrderRowLite = {
  id: string;
  email?: string | null;
  full_name?: string | null;
  phone?: string | null;
  status?: string | null;
  grand_total?: number | null;
  product_title?: string | null;
  created_at?: string | null;
  raw_payload?: Record<string, unknown> | null;
};

function isOrderRowPaid(row: OrderRowLite): boolean {
  const raw = (row.raw_payload && typeof row.raw_payload === "object") ? row.raw_payload : {};
  return row.status === "paid" || raw.status === "won" || raw.verifiedViaMayar === true || raw.verifiedViaLynk === true;
}

function isOrderRowFree(row: OrderRowLite): boolean {
  const raw = (row.raw_payload && typeof row.raw_payload === "object") ? row.raw_payload : {};
  const tier = String(raw.planTier || "").toLowerCase();
  const amt = Number(row.grand_total ?? raw.amount ?? 0);
  return tier === "free" || row.status === "free_active" || amt === 0;
}

function pickBestMatchingOrder(rows: OrderRowLite[], kind: LynkOrderSyncKind): OrderRowLite | null {
  if (!rows || rows.length === 0) return null;
  if (kind === "refunded") {
    return rows.find((r) => isOrderRowPaid(r)) ?? rows[0] ?? null;
  }
  // For paid/failed/pending, never pick an already paid order unless we matched by refId earlier
  const unpaidPaidTier = rows.find((r) => !isOrderRowPaid(r) && !isOrderRowFree(r));
  if (unpaidPaidTier) return unpaidPaidTier;
  const anyUnpaid = rows.find((r) => !isOrderRowPaid(r));
  return anyUnpaid ?? null;
}

async function findOrderRowForLynk(
  supa: SupabaseClient,
  opts: {
    refId: string;
    messageId: string;
    email: string;
    phone: string;
    kind: LynkOrderSyncKind;
  },
): Promise<OrderRowLite | null> {
  const selectCols = "id, email, full_name, phone, status, grand_total, product_title, created_at, raw_payload";
  const refKey = opts.refId || opts.messageId;

  if (refKey) {
    const { data: byLynkRef } = await supa
      .from("orders")
      .select(selectCols)
      .contains("raw_payload", { lynkRef: refKey })
      .limit(1);
    if (byLynkRef && byLynkRef.length > 0) return byLynkRef[0] as OrderRowLite;

    const { data: byPayId } = await supa
      .from("orders")
      .select(selectCols)
      .contains("raw_payload", { paymentId: refKey })
      .limit(1);
    if (byPayId && byPayId.length > 0) return byPayId[0] as OrderRowLite;
  }

  if (opts.email && opts.email.includes("@")) {
    const { data: byEmail } = await supa
      .from("orders")
      .select(selectCols)
      .ilike("email", opts.email.trim())
      .order("created_at", { ascending: false })
      .limit(10);
    const picked = pickBestMatchingOrder((byEmail || []) as OrderRowLite[], opts.kind);
    if (picked) return picked;
  }

  const normalizedPhone = normalizePhoneForMatch(opts.phone);
  if (normalizedPhone.length >= 8) {
    const last9 = normalizedPhone.slice(-9);
    const { data: byPhone } = await supa
      .from("orders")
      .select(selectCols)
      .ilike("phone", `%${last9}`)
      .order("created_at", { ascending: false })
      .limit(10);
    const picked = pickBestMatchingOrder((byPhone || []) as OrderRowLite[], opts.kind);
    if (picked) return picked;
  }

  return null;
}

async function syncOrderRowFromLynk(
  supa: SupabaseClient,
  params: {
    kind: LynkOrderSyncKind;
    rawStatus: string;
    refId: string;
    messageId: string;
    customerEmail: string;
    customerName: string;
    customerPhone: string;
    userId?: string;
    amount: number;
    mapped: { product: PlannerLynkProduct; tier: "estimator" | "pro"; variant: "standard" | "pro" | null; label: string };
  },
): Promise<void> {
  try {
    if (params.kind === "unknown") return;
    const nowIso = new Date().toISOString();
    const normalizedPhone = normalizePhoneForMatch(params.customerPhone);
    const planTierForCrm: "pro" | "standard" =
      params.mapped.product === "estimator_pro" || params.mapped.product === "planner_pro"
        ? "pro"
        : "standard";
    const refKey = params.refId || params.messageId;

    const existing = await findOrderRowForLynk(supa, {
      refId: params.refId,
      messageId: params.messageId,
      email: params.customerEmail,
      phone: params.customerPhone,
      kind: params.kind,
    });

    if (params.kind === "paid") {
      if (existing) {
        const existingRaw = (existing.raw_payload && typeof existing.raw_payload === "object")
          ? existing.raw_payload
          : {};
        const finalAmount = params.amount > 0
          ? params.amount
          : Number(existing.grand_total ?? existingRaw.amount ?? 0);
        const updatedRaw: Record<string, unknown> = {
          ...existingRaw,
          ...(params.customerName ? { name: params.customerName } : {}),
          ...(params.customerEmail ? { email: params.customerEmail } : {}),
          ...(normalizedPhone ? { phone: normalizedPhone } : {}),
          planTier: existingRaw.planTier && existingRaw.planTier !== "free" ? existingRaw.planTier : planTierForCrm,
          amount: finalAmount,
          paymentMethod: "lynk",
          paymentProvider: "lynk",
          verifiedViaLynk: true,
          ...(refKey ? { lynkRef: refKey, paymentId: existingRaw.paymentId || refKey } : {}),
          lynkStatus: "paid",
          status: "won",
          paidAt: existingRaw.paidAt || nowIso,
          checkoutStep: 5,
          updatedAt: nowIso,
        };
        const baseUpdate: Record<string, unknown> = {
          status: "paid",
          grand_total: finalAmount,
          raw_payload: updatedRaw,
          ...(params.customerName && (!existing.full_name || existing.full_name === "Lead Checkout (Draft)")
            ? { full_name: params.customerName }
            : {}),
          ...(normalizedPhone && (!existing.phone || existing.phone === "-")
            ? { phone: normalizedPhone }
            : {}),
        };
        if (params.userId) {
          const { error: updErr } = await supa
            .from("orders")
            .update({ ...baseUpdate, user_id: params.userId })
            .eq("id", existing.id);
          if (updErr) {
            await supa.from("orders").update(baseUpdate).eq("id", existing.id);
          }
        } else {
          await supa.from("orders").update(baseUpdate).eq("id", existing.id);
        }
      } else {
        const newId = crypto.randomUUID();
        const sessionId = refKey || newId;
        const displayName = params.customerName || (params.customerEmail ? params.customerEmail.split("@")[0] : "Pelanggan Lynk");
        const newRaw: Record<string, unknown> = {
          id: newId,
          sessionId,
          name: displayName,
          email: params.customerEmail,
          phone: normalizedPhone,
          planTier: planTierForCrm,
          paymentMethod: "lynk",
          paymentProvider: "lynk",
          amount: params.amount,
          paymentId: refKey || newId,
          checkoutStep: 5,
          status: "won",
          verifiedViaLynk: true,
          lynkRef: refKey || newId,
          lynkStatus: "paid",
          paidAt: nowIso,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        const baseInsert: Record<string, unknown> = {
          id: newId,
          email: params.customerEmail,
          full_name: displayName,
          phone: normalizedPhone || "-",
          product_title: params.mapped.label,
          grand_total: params.amount,
          status: "paid",
          raw_payload: newRaw,
        };
        if (params.userId) {
          const { error: insErr } = await supa
            .from("orders")
            .insert([{ ...baseInsert, user_id: params.userId }]);
          if (insErr) {
            await supa.from("orders").insert([baseInsert]);
          }
        } else {
          await supa.from("orders").insert([baseInsert]);
        }
      }
      return;
    }

    if (!existing) {
      if (params.kind === "pending" && params.customerEmail) {
        const newId = crypto.randomUUID();
        const sessionId = refKey || newId;
        const displayName = params.customerName || params.customerEmail.split("@")[0];
        await supa.from("orders").insert([{
          id: newId,
          email: params.customerEmail,
          full_name: displayName,
          phone: normalizedPhone || "-",
          product_title: params.mapped.label,
          grand_total: params.amount,
          status: "pending",
          raw_payload: {
            id: newId,
            sessionId,
            name: displayName,
            email: params.customerEmail,
            phone: normalizedPhone,
            planTier: planTierForCrm,
            paymentMethod: "lynk",
            paymentProvider: "lynk",
            amount: params.amount,
            paymentId: refKey || newId,
            checkoutStep: 5,
            status: "pending_payment",
            lynkRef: refKey || newId,
            lynkStatus: "pending",
            createdAt: nowIso,
            updatedAt: nowIso,
          },
        }]);
      }
      return;
    }

    const existingRaw = (existing.raw_payload && typeof existing.raw_payload === "object")
      ? existing.raw_payload
      : {};

    if (params.kind === "refunded") {
      await supa
        .from("orders")
        .update({
          status: "refunded",
          raw_payload: {
            ...existingRaw,
            status: "lost",
            paymentProvider: "lynk",
            paymentMethod: "lynk",
            ...(refKey ? { lynkRef: refKey } : {}),
            lynkStatus: "refunded",
            refundedAt: nowIso,
            updatedAt: nowIso,
          },
        })
        .eq("id", existing.id);
      return;
    }

    // Never overwrite already-paid order for failed/pending events
    if (isOrderRowPaid(existing)) return;

    if (params.kind === "failed") {
      await supa
        .from("orders")
        .update({
          status: "abandoned",
          raw_payload: {
            ...existingRaw,
            status: "abandoned_checkout",
            paymentProvider: "lynk",
            ...(refKey ? { lynkRef: refKey } : {}),
            lynkStatus: params.rawStatus,
            updatedAt: nowIso,
          },
        })
        .eq("id", existing.id);
      return;
    }

    if (params.kind === "pending") {
      await supa
        .from("orders")
        .update({
          status: "pending",
          raw_payload: {
            ...existingRaw,
            status: "pending_payment",
            paymentMethod: "lynk",
            paymentProvider: "lynk",
            ...(refKey ? { lynkRef: refKey } : {}),
            lynkStatus: "pending",
            updatedAt: nowIso,
          },
        })
        .eq("id", existing.id);
    }
  } catch (err) {
    console.warn("syncOrderRowFromLynk non-fatal:", (err as Error)?.message || err);
  }
}

export type PlannerPaymentProvider = "midtrans" | "mayar" | "lynk";

export type PlannerPurchaseActivationInput = {
  paymentProvider: PlannerPaymentProvider;
  payload: Record<string, unknown>;
  messageId: string;
  refId: string;
  customerEmail: string;
  customerName: string;
  customerPhone: string;
  custom: Record<string, string>;
  item: Record<string, unknown>;
  qty: number;
  amount: number;
  idempotencyTable: "lynk_webhook_events" | "mayar_webhook_events" | "midtrans_webhook_events";
};

/** Aktivasi subscription + email setelah pembayaran sukses (Midtrans / Mayar / Lynk). */
export async function processPlannerPurchaseActivation(
  supa: SupabaseClient,
  input: PlannerPurchaseActivationInput,
): Promise<PlannerLynkResult> {
  const {
    paymentProvider,
    payload,
    messageId,
    refId,
    customerEmail,
    customerName,
    customerPhone,
    custom,
    item,
    qty,
    amount,
    idempotencyTable,
  } = input;

  const mapped = mapProductFromPayload(item, custom, amount);
  const isEstimatorPurchase = mapped.tier === "estimator";
  const plannerSiteUrl = pickEnv("APP_URL", "https://froyek.com").replace(/\/$/, "");
  const estimatorSiteUrl = pickEnv("ESTIMATOR_SITE_URL", "https://estimator.froyek.com").replace(/\/$/, "");
  const estimatorAppUrl = pickEnv("ESTIMATOR_APP_URL", `${estimatorSiteUrl}/app`).replace(/\/$/, "");
  const plannerAppUrl = pickEnv("PLANNER_APP_URL", `${plannerSiteUrl}/app`).replace(/\/$/, "");
  const appBaseUrl = isEstimatorPurchase ? estimatorAppUrl : plannerAppUrl;

  let alreadyProcessed = false;
  try {
    const idempRow = idempotencyTable === "midtrans_webhook_events"
      ? {
          order_id: refId || null,
          transaction_id: String(payload.transaction_id ?? refId ?? "") || null,
          transaction_status: String(payload.transaction_status ?? "settlement").toLowerCase(),
          email: customerEmail,
          payload,
          product_line: "planner",
        }
      : {
          message_id: messageId || null,
          ref_id: refId || null,
          email: customerEmail,
          payload,
          product_line: "planner",
        };
    const { error } = await supa.from(idempotencyTable).insert(idempRow);
    if (error) {
      const msg = String(error.message || "").toLowerCase();
      if (msg.includes("duplicate") || msg.includes("unique")) alreadyProcessed = true;
    }
  } catch {
    /* non-blocking */
  }

  let userId = custom.user_id || "";
  let isNewUser = false;
  if (userId) {
    const { data: u } = await supa.auth.admin.getUserById(userId);
    if (!u?.user?.id) userId = "";
  }
  if (!userId) {
    const ensured = await ensureUser(supa, customerEmail, customerName, customerPhone);
    userId = ensured.userId;
    isNewUser = ensured.isNewUser;
  }

  let orgId = custom.org_id || "";
  if (orgId) {
    const { data: orgRow } = await supa.from("planner_organizations").select("id").eq("id", orgId).maybeSingle();
    if (!orgRow?.id) orgId = "";
  }
  if (!orgId) {
    orgId = await ensureOwnerOrg(supa, userId, customerName || "Organisasi Saya");
  }

  let expiresAt: string | null = null;
  let expiresLabel: string | null = null;

  if (!alreadyProcessed) {
    if (mapped.isUpgrade) {
      const { data: currentSub } = await supa
        .from("planner_org_subscriptions")
        .select("tier, estimator_variant")
        .eq("org_id", orgId)
        .maybeSingle();
      const variant = String(currentSub?.estimator_variant || "");
      if (currentSub?.tier !== "estimator" || (variant && variant !== "standard")) {
        console.warn("Upgrade Estimator Pro ignored: org not on Estimator Standard", orgId);
      }
      mapped.variant = "pro";
    }

    const monthlyDays = Number(pickEnv("MONTHLY_DAYS", "30")) || 30;
    if (mapped.product === "planner_pro") {
      const { data: currentSub } = await supa
        .from("planner_org_subscriptions")
        .select("expires_at, tier")
        .eq("org_id", orgId)
        .maybeSingle();
      const now = new Date();
      let base = now;
      const currentExpires = currentSub?.expires_at ? new Date(String(currentSub.expires_at)) : null;
      if (currentSub?.tier === "pro" && currentExpires && currentExpires.getTime() > now.getTime()) {
        base = currentExpires;
      }
      const newExpires = addDays(base, monthlyDays * Math.max(1, qty));
      expiresAt = newExpires.toISOString();
      expiresLabel = toDateOnlyISO(newExpires);
    }

    const paymentRefKey = paymentProvider === "midtrans"
      ? "midtrans_order_id"
      : paymentProvider === "mayar"
        ? "mayar_ref"
        : "lynk_ref";
    const metadata = {
      [paymentRefKey]: refId,
      product: mapped.product,
      item_title: String(item?.title || ""),
      qty,
      ...(mapped.isUpgrade ? { upgrade_from: "estimator_standard" } : {}),
      ...(mapped.variant ? { estimator_variant: mapped.variant } : {}),
    };

    const { error: actErr } = await supa.rpc("activate_subscription", {
      p_org_id: orgId,
      p_tier: mapped.tier,
      p_payment_provider: paymentProvider,
      p_external_payment_id: refId || messageId,
      p_amount: amount,
      p_expires_at: expiresAt,
      p_estimator_variant: mapped.variant,
      p_metadata: metadata,
    });
    if (actErr) {
      console.error("activate_subscription failed:", actErr.message);
      return { status: 500, body: { error: actErr.message } };
    }

    try {
      await supa.from("lynk_orders").insert({
        ref_id: refId || null,
        email: customerEmail,
        name: customerName,
        phone: customerPhone,
        item_title: String(item?.title || mapped.label),
        qty,
        amount,
        raw_payload: payload,
        product_line: "planner",
        org_id: orgId,
        user_id: userId,
        product: mapped.product,
        plan_type: mapped.tier,
        payment_provider: paymentProvider,
      });
    } catch (e) {
      console.warn("lynk_orders insert:", (e as Error).message);
    }

    if ((paymentProvider === "mayar" || paymentProvider === "midtrans") && refId) {
      try {
        await supa.from("planner_checkout_sessions")
          .update({ status: "paid", updated_at: new Date().toISOString() })
          .eq("provider", paymentProvider)
          .eq("external_id", refId);
      } catch {
        /* non-blocking */
      }
    }
  }

  if (paymentProvider === "lynk") {
    await syncOrderRowFromLynk(supa, {
      kind: "paid",
      rawStatus: "paid",
      refId,
      messageId,
      customerEmail,
      customerName,
      customerPhone,
      userId,
      amount,
      mapped,
    });
  } else if (paymentProvider === "midtrans" && refId) {
    try {
      const { data: orderRow } = await supa
        .from("orders")
        .select("id, status, raw_payload")
        .contains("raw_payload", { midtransOrderId: refId })
        .limit(1)
        .maybeSingle();
      if (orderRow && orderRow.status !== "paid") {
        const prevRaw = (orderRow.raw_payload && typeof orderRow.raw_payload === "object")
          ? orderRow.raw_payload as Record<string, unknown>
          : {};
        await supa
          .from("orders")
          .update({
            status: "paid",
            raw_payload: {
              ...prevRaw,
              status: "won",
              paidAt: prevRaw.paidAt || new Date().toISOString(),
              verifiedViaMidtrans: true,
              paymentProvider: "midtrans",
              welcomeEmailSent: true,
            },
          })
          .eq("id", orderRow.id);
      }
    } catch {
      /* non-blocking */
    }
  }

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value.trim().toLowerCase());
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function sendWebhookPurchaseCapi(
  supa: SupabaseClient,
  params: {
    orderId: string;
    amount: number;
    email: string;
    phone?: string;
    productLabel: string;
    productKey: string;
  },
): Promise<void> {
  if (!params.amount || params.amount <= 0) return;
  try {
    const { data } = await supa
      .from("winning_engine_config")
      .select("meta_pixel_id, meta_capi_token, meta_access_token, advanced_params")
      .eq("id", "default")
      .maybeSingle();

    const targets = new Map<string, string>();
    let fallbackToken = (Deno.env.get("META_CAPI_TOKEN") ?? Deno.env.get("META_ACCESS_TOKEN") ?? "").trim();

    if (data) {
      const topToken = String(data.meta_capi_token || data.meta_access_token || "").trim();
      if (topToken) fallbackToken = topToken;
      const topPixel = String(data.meta_pixel_id || "").replace(/[^0-9]/g, "");
      if (topPixel && topToken) targets.set(topPixel, topToken);
      const adv = (data.advanced_params && typeof data.advanced_params === "object")
        ? data.advanced_params as Record<string, unknown>
        : {};
      if (Array.isArray(adv.metaAccounts)) {
        for (const acc of adv.metaAccounts as Record<string, unknown>[]) {
          const pId = String(acc?.pixelId || "").replace(/[^0-9]/g, "");
          const tok = String(acc?.capiAccessToken || acc?.metaAccessToken || topToken || fallbackToken).trim();
          if (pId && tok) targets.set(pId, tok);
        }
      }
    }

    if (fallbackToken) {
      if (!targets.has("1530674178146899")) targets.set("1530674178146899", fallbackToken);
      if (!targets.has("1037107426097758")) targets.set("1037107426097758", fallbackToken);
    }
    if (targets.size === 0) return;

    const em = params.email ? await sha256Hex(params.email) : undefined;
    let cleanPhone = (params.phone || "").replace(/[^0-9]/g, "");
    if (cleanPhone.startsWith("0")) cleanPhone = `62${cleanPhone.slice(1)}`;
    const ph = cleanPhone ? await sha256Hex(cleanPhone) : undefined;

    for (const [pixelId, token] of targets.entries()) {
      try {
        const res = await fetch(`https://graph.facebook.com/v20.0/${pixelId}/events`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            data: [
              {
                event_name: "Purchase",
                event_id: params.orderId,
                event_time: Math.floor(Date.now() / 1000),
                action_source: "website",
                event_source_url: "https://froyek.com/checkout",
                user_data: {
                  ...(em ? { em: [em] } : {}),
                  ...(ph ? { ph: [ph] } : {}),
                },
                custom_data: {
                  currency: "IDR",
                  value: params.amount,
                  content_name: params.productLabel,
                  content_ids: [params.productKey],
                  order_id: params.orderId,
                },
              },
            ],
            access_token: token,
          }),
        });
        if (!res.ok) {
          const errText = await res.text().catch(() => "");
          console.error(`sendWebhookPurchaseCapi HTTP ${res.status} (${pixelId}):`, errText.slice(0, 300));
        }
      } catch (capiErr) {
        console.error(`sendWebhookPurchaseCapi fetch error (${pixelId}):`, capiErr);
      }
    }
  } catch (err) {
    // Non-blocking: jangan menggagalkan aktivasi pembelian jika CAPI error
    console.error("sendWebhookPurchaseCapi error:", err);
  }
}

  let setupPasswordUrl: string | null = null;
  if (isNewUser) {
    setupPasswordUrl = await generateSetupPasswordUrl(
      supa,
      customerEmail,
      isEstimatorPurchase
        ? `${appBaseUrl}/estimator?payment=success`
        : `${appBaseUrl}?payment=success`,
    );
  }

  if (!alreadyProcessed && amount > 0) {
    await sendWebhookPurchaseCapi(supa, {
      orderId: refId || messageId,
      amount,
      email: customerEmail,
      phone: customerPhone,
      productLabel: mapped.label,
      productKey: mapped.tier,
    });
  }

  const emailRes = await sendPurchaseConfirmation({
    email: customerEmail,
    isNewUser,
    customerName,
    mapped,
    amount,
    refId: refId || messageId,
    expiresLabel,
    setupPasswordUrl,
  });

  const requireEmail = pickEnv("REQUIRE_PURCHASE_EMAIL", "true").toLowerCase() === "true";
  if (!emailRes.ok && requireEmail && !emailRes.skipped) {
    console.error("purchase email failed (webhook will retry):", emailRes.reason);
    return {
      status: 502,
      body: {
        error: "Confirmation email failed",
        reason: emailRes.reason || null,
        retry: true,
        userId,
        orgId,
        alreadyProcessed,
      },
    };
  }

  return {
    status: 200,
    body: {
      ok: true,
      alreadyProcessed,
      userId,
      orgId,
      isNewUser,
      product: mapped.product,
      tier: mapped.tier,
      expiresAt,
      email: {
        sent: emailRes.ok,
        skipped: emailRes.skipped || false,
        reason: emailRes.reason || null,
        resendId: emailRes.resendId || null,
      },
    },
  };
}

/** Aktifkan paket Estimator/Planner + kirim email konfirmasi (termasuk replay duplicate). */
export async function processPlannerLynkPurchase(
  supa: SupabaseClient,
  payload: Record<string, unknown>,
): Promise<PlannerLynkResult> {
  try {
    return await processPlannerLynkPurchaseInner(supa, payload);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Unknown error";
    console.error("processPlannerLynkPurchase:", msg);
    return { status: 500, body: { error: msg } };
  }
}

async function processPlannerLynkPurchaseInner(
  supa: SupabaseClient,
  payload: Record<string, unknown>,
): Promise<PlannerLynkResult> {
  const eventClass = classifyLynkEventStatus(payload);
  const data = (payload.data && typeof payload.data === "object")
    ? payload.data as Record<string, unknown>
    : payload;
  const messageId = String(data.message_id || payload.message_id || "");
  const messageData = unwrapLynkMessageData(payload);
  const custom = extractLynkCustomFields(messageData);
  const customerEmail = customerEmailFrom(messageData, custom);
  const customerName = sanitizeText(
    (messageData.customer as Record<string, unknown> | undefined)?.name
      ?? messageData.customer_name
      ?? custom.customer_name
      ?? "",
    120,
  );
  const customerPhone = sanitizeText(
    String((messageData.customer as Record<string, unknown> | undefined)?.phone
      ?? messageData.customer_phone
      ?? ""),
    40,
  );

  const item = ((messageData.items as unknown[])?.[0] || {}) as Record<string, unknown>;
  const qty = parseQty(item);
  const totals = (messageData.totals || {}) as Record<string, unknown>;
  const amount = Number(totals.customerPay ?? totals.grandTotal ?? totals.totalPrice ?? 0) || 0;
  const refId = String(messageData.refId || messageData.ref_id || "");

  if (eventClass.kind !== "paid") {
    if (eventClass.kind === "refunded" || eventClass.kind === "failed" || eventClass.kind === "pending") {
      const mapped = mapProductFromPayload(item, custom, amount);
      await syncOrderRowFromLynk(supa, {
        kind: eventClass.kind,
        rawStatus: eventClass.rawStatus,
        refId,
        messageId,
        customerEmail,
        customerName,
        customerPhone,
        amount,
        mapped,
      });
      return {
        status: 200,
        body: { ok: true, syncedOrderStatus: eventClass.kind, rawStatus: eventClass.rawStatus },
      };
    }
    return { status: 200, body: { ok: true, ignored: true, reason: "not a supported payment status" } };
  }

  if (!customerEmail.includes("@")) {
    return { status: 400, body: { error: "Missing customer email" } };
  }

  return processPlannerPurchaseActivation(supa, {
    paymentProvider: "lynk",
    payload,
    messageId,
    refId,
    customerEmail,
    customerName,
    customerPhone,
    custom,
    item,
    qty,
    amount,
    idempotencyTable: "lynk_webhook_events",
  });
}
