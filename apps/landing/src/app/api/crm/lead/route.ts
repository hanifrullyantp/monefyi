import { NextRequest, NextResponse } from "next/server";
import { extractBearerToken, runWithSupabaseFallback } from "@/lib/supabase/server";
import { resolveSupabaseEnv } from "@/lib/supabase/env";
import {
  resolveMayarCredentials,
} from "@/lib/services/mayarHealthService";
import { randomUUID } from "crypto";
import { mapMayarTransactionStatus } from "@/lib/crm/mayarTransactionStatus";
import { sendPurchaseCapiToAllConfiguredPixels } from "@/lib/services/metaCapiService";
import {
  buildLeadUserTelemetry,
  normalizePhoneDigits,
  summarizeStrugglingLeads,
  type RawUserTelemetryRow,
} from "@/lib/crm/leadTelemetry";

async function fetchMayarWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 8000,
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
}

export interface CrmLeadPayload {
  sessionId: string;
  name?: string;
  email?: string;
  phone?: string;
  planTier?: "free" | "standard" | "pro";
  bumpTaken?: boolean;
  paymentMethod?: string;
  amount?: number;
  paymentId?: string;
  checkoutStep?: number;
  status?: "new" | "abandoned_checkout" | "pending_payment" | "won" | "free_active" | "free_draft";
}

// In-memory fallback if Supabase table is unreachable
const memoryLeads: Map<string, any> = new Map();

// Disk-IO protection caches & sync guards
const LIGHT_LEADS_CACHE_TTL_MS = 45_000;
const TELEMETRY_CACHE_TTL_MS = 60_000;
const MAYAR_TX_SYNC_COOLDOWN_MS = 3 * 60 * 1000;

let cachedLightLeads: {
  expiresAtMs: number;
  body: Record<string, unknown>;
} | null = null;

let cachedAdminTelemetry: {
  expiresAtMs: number;
  payload: AdminTelemetryPayload;
} | null = null;

let lastMayarTxSyncAtMs = 0;
const syncedOrderStatusIds = new Set<string>();

function sanitizeOrderRawPayload(raw: Record<string, any> | null | undefined): Record<string, any> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const { _rawPayload: _droppedNested, _dbStatus: _droppedDbStatus, ...clean } = raw;
  return clean;
}

function invalidateLeadCaches(): void {
  cachedLightLeads = null;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as CrmLeadPayload;
    const {
      sessionId,
      name = "",
      email = "",
      phone = "",
      planTier = "standard",
      bumpTaken = false,
      paymentMethod = "qris",
      amount = 0,
      paymentId,
      checkoutStep = 1,
      status: requestedStatus = "new",
    } = body;

    if (!sessionId) {
      return NextResponse.json(
        { ok: false, error: "sessionId is required" },
        { status: 400 }
      );
    }

    const cleanPhone = (phone || "").replace(/[^0-9]/g, "");
    const formattedPhone = cleanPhone.startsWith("62")
      ? cleanPhone
      : cleanPhone.startsWith("0")
        ? `62${cleanPhone.slice(1)}`
        : cleanPhone
          ? `62${cleanPhone}`
          : "";

    const isFree = (planTier === "free" && !bumpTaken && amount <= 0) || (amount <= 0 && !bumpTaken);

    // Tentukan status presisi: Jangan pernah menaruh free ke abandoned_checkout atau won
    let finalStatus: string = requestedStatus;
    if (isFree) {
      if (checkoutStep >= 5 || requestedStatus === "won" || requestedStatus === "free_active") {
        finalStatus = "free_active";
      } else {
        finalStatus = "free_draft";
      }
    } else {
      if (requestedStatus === "free_active" || requestedStatus === "free_draft") {
        finalStatus = "new";
      }
    }

    const leadRecord = {
      sessionId,
      name: name.trim(),
      email: email.trim().toLowerCase(),
      phone: formattedPhone,
      planTier: isFree ? "free" : planTier,
      bumpTaken,
      paymentMethod: isFree ? "free" : paymentMethod,
      amount: isFree ? 0 : Math.round(amount),
      paymentId: paymentId || null,
      checkoutStep,
      status: finalStatus,
      updatedAt: new Date().toISOString(),
    };

    // 1. Simpan ke in-memory cache
    memoryLeads.set(sessionId, {
      ...memoryLeads.get(sessionId),
      ...leadRecord,
      createdAt: memoryLeads.get(sessionId)?.createdAt || new Date().toISOString(),
    });

    // 2. Simpan ke Supabase orders table
    try {
      const token = extractBearerToken(req);
      const { data: existing, client: supabase } = await runWithSupabaseFallback(token, (sb) =>
        sb
          .from("orders")
          .select("id, raw_payload")
          .contains("raw_payload", { sessionId })
          .limit(1),
      );

      if (supabase) {
        const productTitle = isFree
          ? "Froyek Estimator Free"
          : planTier === "pro"
            ? "Froyek Estimator PRO"
            : "Froyek Estimator Standard";

        const orderStatus = isFree
          ? "free_active"
          : finalStatus === "won"
            ? "paid"
            : finalStatus === "pending_payment"
              ? "pending"
              : "abandoned";

        if (existing && existing.length > 0) {
          const rowId = existing[0].id;
          await supabase
            .from("orders")
            .update({
              full_name: name.trim() || undefined,
              email: email.trim().toLowerCase() || undefined,
              phone: formattedPhone || undefined,
              grand_total: isFree ? 0 : Math.round(amount),
              status: orderStatus,
              product_title: productTitle,
              raw_payload: {
                ...(existing[0].raw_payload || {}),
                ...leadRecord,
              },
            })
            .eq("id", rowId);
        } else if (name.trim() || email.trim() || formattedPhone) {
          const newId = randomUUID();
          await supabase.from("orders").insert([
            {
              id: newId,
              email: email.trim().toLowerCase() || `session_${sessionId.slice(0, 8)}@monefyi.temp`,
              full_name: name.trim() || "Lead Checkout (Draft)",
              phone: formattedPhone || "-",
              product_title: productTitle,
              grand_total: isFree ? 0 : Math.round(amount),
              status: orderStatus,
              raw_payload: {
                ...leadRecord,
                id: newId,
              },
            },
          ]);
        }
      }
    } catch (dbErr) {
      console.warn("Could not sync to Supabase orders table:", dbErr);
    }

    invalidateLeadCaches();
    return NextResponse.json({
      ok: true,
      lead: leadRecord,
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}

type AdminTelemetryPayload = {
  ok?: boolean;
  telemetryByEmail?: Record<string, RawUserTelemetryRow>;
  paidSubscriptionsByEmail?: Record<
    string,
    {
      orgId?: string | null;
      userId?: string | null;
      tier?: string | null;
      estimatorVariant?: string | null;
      paymentProvider?: string | null;
      externalPaymentId?: string | null;
      amount?: number | null;
      updatedAt?: string | null;
    }
  >;
  lynkOrders?: Array<Record<string, any>>;
  orders?: Array<Record<string, any>>;
};

async function fetchAdminCrmTelemetry(
  accessToken: string | null,
  forceRefresh = false,
): Promise<AdminTelemetryPayload | null> {
  if (!accessToken) return null;
  if (!forceRefresh && cachedAdminTelemetry && cachedAdminTelemetry.expiresAtMs > Date.now()) {
    return cachedAdminTelemetry.payload;
  }
  const { url: supabaseUrl, anonKey } = resolveSupabaseEnv();
  if (!supabaseUrl || !anonKey) return null;
  try {
    const res = await fetchMayarWithTimeout(
      `${supabaseUrl.replace(/\/$/, "")}/functions/v1/planner-admin-crm-telemetry`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          apikey: anonKey,
          "Content-Type": "application/json",
        },
        cache: "no-store",
      },
      7500,
    );
    if (!res.ok) return null;
    const json = (await res.json().catch(() => null)) as AdminTelemetryPayload | null;
    if (!json || !json.ok) return null;
    cachedAdminTelemetry = {
      expiresAtMs: Date.now() + TELEMETRY_CACHE_TTL_MS,
      payload: json,
    };
    return json;
  } catch {
    return null;
  }
}

// GET: Ambil daftar leads dari Supabase orders, Lynk.id, Mayar, & telemetry user
export async function GET(req: NextRequest) {
  try {
    const token = extractBearerToken(req);
    const isLightMode = req?.nextUrl?.searchParams?.get("light") === "1";
    const shouldVerifyMayar = !isLightMode && req?.nextUrl?.searchParams?.get("verifyMayar") === "true";
    const requestedLimit = Number(req?.nextUrl?.searchParams?.get("limit"));
    const orderLimit =
      Number.isFinite(requestedLimit) && requestedLimit > 0
        ? Math.min(5000, Math.floor(requestedLimit))
        : isLightMode
          ? 60
          : 2000;

    if (isLightMode && cachedLightLeads && cachedLightLeads.expiresAtMs > Date.now()) {
      return NextResponse.json(cachedLightLeads.body);
    }

    let supabase: Awaited<ReturnType<typeof runWithSupabaseFallback>>["client"] = null;
    const leadsMap: Map<string, any> = new Map();

    const [mayarCreds, telemetry] = isLightMode
      ? [{ apiKey: "", apiUrl: "https://api.mayar.id" }, null]
      : await Promise.all([
          resolveMayarCredentials(token),
          fetchAdminCrmTelemetry(token, shouldVerifyMayar),
        ]);
    const mayarApiKey = mayarCreds.apiKey;
    const mayarApiUrl = mayarCreds.apiUrl;

    // 1. Masukkan memory leads dulu
    for (const [sid, item] of memoryLeads.entries()) {
      const memId = item.id || `mem_${sid}`;
      leadsMap.set(memId, {
        ...item,
        id: memId,
        sessionId: sid,
        estimatedValue: item.amount || item.estimatedValue || 0,
      });
    }

    // 2. Query dari Supabase orders (hindari baca ganda 2.000 baris bila telemetry sudah memuatnya)
    try {
      let rows: any[] | null = null;
      if (!isLightMode && !shouldVerifyMayar && telemetry?.orders && telemetry.orders.length > 0 && orderLimit <= 2000) {
        rows = telemetry.orders;
      } else {
        const {
          data: queriedRows,
          error: rowsErr,
          client: activeClient,
        } = await runWithSupabaseFallback(token, (sb) =>
          sb
            .from("orders")
            .select("id, email, full_name, phone, status, grand_total, product_title, created_at, raw_payload")
            .order("created_at", { ascending: false })
            .limit(orderLimit),
        );
        rows = queriedRows;
        supabase = activeClient;
        if (rowsErr) {
          console.warn("Supabase orders query warning:", rowsErr.message);
        }
      }

      const mergedOrdersById = new Map<string, any>();
      for (const r of rows || []) {
        if (r?.id) mergedOrdersById.set(r.id, r);
      }
      for (const tr of telemetry?.orders || []) {
        if (tr?.id && !mergedOrdersById.has(tr.id)) {
          mergedOrdersById.set(tr.id, tr);
        }
      }

      for (const r of mergedOrdersById.values()) {
        const raw = sanitizeOrderRawPayload(r.raw_payload);
        const sid = raw.sessionId || r.id;

        // Hapus memory lead jika sessionId ini sudah ada di Supabase orders
        if (sid) {
          for (const [mk, mv] of leadsMap.entries()) {
            if (mv.sessionId === sid || mk === `mem_${sid}`) {
              leadsMap.delete(mk);
            }
          }
        }

        const planTier =
          raw.planTier ||
          (r.product_title?.toLowerCase().includes("free")
            ? "free"
            : r.product_title?.toUpperCase().includes("PRO")
              ? "pro"
              : "standard");
        const isOrderFree =
          planTier === "free" || Number(r.grand_total || raw.amount || 0) === 0;

        let currentStatus = "new";
        if (isOrderFree) {
          // Paket Free: Dilarang keras berstatus 'won' (Deal/Paid) atau 'abandoned_checkout'
          // Jangan lakukan UPDATE DB pada jalur GET agar tidak memicu write loop Disk IO
          if (
            r.status === "free_active" ||
            r.status === "paid" ||
            raw.status === "won" ||
            raw.status === "free_active" ||
            raw.checkoutStep >= 3 ||
            (r.full_name && r.full_name !== "Lead Checkout (Draft)")
          ) {
            currentStatus = "free_active";
          } else {
            currentStatus = "free_draft";
          }
        } else {
          // Paket Berbayar (Standard / Pro)
          const isWon =
            r.status === "paid" ||
            raw.status === "won" ||
            raw.verifiedViaMidtrans === true ||
            raw.verifiedViaMayar === true ||
            raw.verifiedViaLynk === true;
          if (isWon) {
            currentStatus = "won";
            if (!isLightMode && r.status !== "paid" && supabase && r.id && !syncedOrderStatusIds.has(String(r.id))) {
              syncedOrderStatusIds.add(String(r.id));
              supabase.from("orders").update({ status: "paid" }).eq("id", r.id).then();
            }
          } else if (r.status === "refunded" || raw.lynkStatus === "refunded") {
            currentStatus = "lost";
          } else if (r.status === "pending" || r.status === "pending_payment" || raw.status === "pending_payment") {
            currentStatus = "pending_payment";
          } else {
            currentStatus =
              raw.status ||
              (raw.checkoutStep && raw.checkoutStep >= 3 ? "abandoned_checkout" : "new");
          }
        }

        // Verifikasi real-time ke Mayar hanya jika order milik Mayar (bukan fallback Lynk atau Midtrans)
        const isFallbackOrder =
          Boolean(raw.isFallback) ||
          String(raw.paymentMethod || "").includes("lynk") ||
          raw.paymentProvider === "lynk" ||
          raw.paymentProvider === "midtrans" ||
          Boolean(raw.midtransOrderId);
        if (
          shouldVerifyMayar &&
          mayarApiKey &&
          raw.paymentId &&
          !isFallbackOrder &&
          currentStatus === "pending_payment"
        ) {
          try {
            const checkRes = await fetchMayarWithTimeout(
              `${mayarApiUrl}/hl/v2/payments/${raw.paymentId}`,
              {
                headers: { Authorization: `Bearer ${mayarApiKey}` },
              },
            );
            if (checkRes.ok) {
              const checkJson = await checkRes.json();
              const mayarStatus = String(checkJson?.data?.status ?? "unpaid").toLowerCase();
              if (mayarStatus === "paid" || mayarStatus === "settled" || mayarStatus === "success") {
                currentStatus = "won";
                let capiSent = Boolean(raw.capiPurchaseSent);
                const paidAmount = Number(
                  r.grand_total || raw.amount || checkJson?.data?.amount || 0,
                );
                if (!capiSent && paidAmount > 0 && supabase) {
                  const capiRes = await sendPurchaseCapiToAllConfiguredPixels(supabase, {
                    orderId: String(raw.paymentId || r.id),
                    amount: paidAmount,
                    email: r.email || raw.email,
                    phone: r.phone || raw.phone,
                    contentName: `Estimator ${String(planTier || "standard").toUpperCase()}`,
                    contentIds: [String(planTier || "estimator")],
                    eventSourceUrl: "https://froyek.com/checkout",
                  });
                  if (capiRes.sent > 0) capiSent = true;
                }
                if (supabase) {
                  await supabase
                    .from("orders")
                    .update({
                      status: "paid",
                      raw_payload: {
                        ...raw,
                        status: "won",
                        paidAt: raw.paidAt || new Date().toISOString(),
                        verifiedViaMayar: true,
                        paymentProvider: "mayar",
                        capiPurchaseSent: capiSent,
                      },
                    })
                    .eq("id", r.id);
                }
              }
            }
          } catch (chkErr) {
            console.warn(`Could not verify Mayar status for paymentId ${raw.paymentId}:`, chkErr);
          }
        }

        const inferredProvider = isOrderFree
          ? "free"
          : raw.paymentProvider ||
            (raw.verifiedViaLynk || String(raw.paymentMethod || "").includes("lynk")
              ? "lynk"
              : raw.verifiedViaMidtrans || Boolean(raw.midtransOrderId)
                ? "midtrans"
                : raw.verifiedViaMayar
                  ? "mayar"
                  : undefined);

        const usedEst =
          typeof raw.usedEstimations === "number" ? raw.usedEstimations : 0;
        const maxEst = isOrderFree ? 3 : 999;
        const actLevel = isOrderFree
          ? usedEst >= maxEst
            ? "quota_exhausted"
            : usedEst > 0
              ? "trying"
              : "not_started"
          : usedEst > 0
            ? "trying"
            : "not_started";

        leadsMap.set(r.id, {
          id: r.id,
          sessionId: sid,
          name: r.full_name || raw.name || "Anonim",
          email: r.email?.includes("@monefyi.temp") ? "" : r.email || raw.email || "",
          phone: r.phone !== "-" ? r.phone || raw.phone || "" : raw.phone || "",
          planTier,
          bumpTaken: Boolean(raw.bumpTaken),
          paymentMethod: isOrderFree ? "free" : raw.paymentMethod || "qris",
          paymentProvider: inferredProvider,
          amount: isOrderFree ? 0 : r.grand_total || raw.amount || 0,
          estimatedValue: isOrderFree ? 0 : r.grand_total || raw.amount || 0,
          paymentId: raw.paymentId || null,
          productId: raw.productId || (raw.paymentId ? "b8cd23" : null),
          paymentName: raw.paymentName || (raw.paymentId ? "Penagihan" : null),
          verifiedViaMidtrans: Boolean(raw.verifiedViaMidtrans),
          verifiedViaMayar: Boolean(
            raw.verifiedViaMayar ||
              (r.status === "paid" && raw.paymentId && inferredProvider !== "lynk" && inferredProvider !== "midtrans"),
          ),
          verifiedViaLynk: Boolean(raw.verifiedViaLynk),
          lynkRef: raw.lynkRef || null,
          lynkStatus: raw.lynkStatus || null,
          notes: raw.notes || undefined,
          capiPurchaseSent: Boolean(raw.capiPurchaseSent),
          checkoutStep:
            raw.checkoutStep ||
            (currentStatus === "won" || currentStatus === "free_active" ? 5 : 3),
          status: currentStatus,
          emails: Array.isArray(raw.emails) ? raw.emails : [],
          paidAt: raw.paidAt || null,
          productTitle: raw.product_title || raw.item_title || r.product_title || null,
          productLine: raw.product_line || null,
          productKey: raw.product || null,
          createdAt: r.created_at,
          updatedAt: raw.updatedAt || r.created_at,
          estimatorActivity: raw.estimatorActivity || {
            usedEstimations: usedEst,
            maxEstimations: maxEst,
            hasCreatedProject: Boolean(raw.hasCreatedProject),
            hasExportedPdf: Boolean(raw.hasExportedPdf),
            lastActiveAt: raw.lastActiveAt || r.created_at,
            activityLevel: actLevel,
          },
          _rawPayload: raw,
          _dbStatus: r.status || null,
        });
      }
    } catch (sbErr) {
      console.warn("Could not load from Supabase:", sbErr);
    }

    // 3. Rekonsiliasi Lynk.id (dari lynk_orders & planner_org_subscriptions bila tersedia)
    if (telemetry?.lynkOrders && telemetry.lynkOrders.length > 0) {
      for (const lo of telemetry.lynkOrders) {
        const loLine = String(lo?.product_line || "").toLowerCase();
        const loTitle = String(lo?.item_title || lo?.product || "").toLowerCase();
        const isPlannerOrder =
          loLine === "planner" ||
          loTitle.includes("estimator") ||
          loTitle.includes("planner") ||
          loTitle.includes("froyek");
        if (!isPlannerOrder) continue;

        const loAmount = Number(lo?.amount || 0);
        if (loAmount <= 0) continue;

        const loRef = String(lo?.ref_id || lo?.id || "");
        const loEmail = String(lo?.email || "").trim().toLowerCase();
        const loPhone = normalizePhoneDigits(lo?.phone);
        const loName = String(lo?.name || "").trim() || (loEmail ? loEmail.split("@")[0] : "Pelanggan Lynk");
        const loCreatedAt = lo?.created_at || new Date().toISOString();
        const loTier: "pro" | "standard" =
          String(lo?.product || "").toLowerCase().includes("pro") || loAmount >= 185000
            ? "pro"
            : "standard";

        let matchedKey: string | null = null;
        if (loRef) {
          for (const [key, existing] of leadsMap.entries()) {
            if (existing.lynkRef === loRef || existing.paymentId === loRef || existing.sessionId === loRef) {
              matchedKey = key;
              break;
            }
          }
        }

        if (!matchedKey && loEmail) {
          for (const [key, existing] of leadsMap.entries()) {
            const exEmail = String(existing.email || "").trim().toLowerCase();
            const isUnpaidPaidTier =
              existing.status !== "won" &&
              existing.planTier !== "free" &&
              Number(existing.amount || 0) > 0;
            if (exEmail === loEmail && isUnpaidPaidTier) {
              matchedKey = key;
              break;
            }
          }
        }

        if (!matchedKey && loPhone.length >= 8) {
          const last9 = loPhone.slice(-9);
          for (const [key, existing] of leadsMap.entries()) {
            const exPhone = normalizePhoneDigits(existing.phone);
            const isUnpaidPaidTier =
              existing.status !== "won" &&
              existing.planTier !== "free" &&
              Number(existing.amount || 0) > 0;
            if (exPhone.length >= 8 && exPhone.slice(-9) === last9 && isUnpaidPaidTier) {
              matchedKey = key;
              break;
            }
          }
        }

        // Cek apakah transaksi Lynk yg sama sudah tercatat sebagai 'won' di tanggal berdekatan (hindari duplikat baris baru)
        let alreadyHasPaidTwin = false;
        if (!matchedKey) {
          const loMs = new Date(loCreatedAt).getTime();
          for (const [, existing] of leadsMap.entries()) {
            if (existing.status !== "won") continue;
            const exEmail = String(existing.email || "").trim().toLowerCase();
            const exMs = new Date(existing.createdAt || 0).getTime();
            if (
              loEmail &&
              exEmail === loEmail &&
              Math.abs(loMs - exMs) < 36 * 60 * 60 * 1000 &&
              Math.abs(Number(existing.amount || 0) - loAmount) <= 5000
            ) {
              alreadyHasPaidTwin = true;
              break;
            }
          }
        }

        if (matchedKey) {
          const existing = leadsMap.get(matchedKey);
          const prevRaw = existing._rawPayload || {};
          let capiSent = Boolean(prevRaw.capiPurchaseSent || existing.capiPurchaseSent);
          const finalAmount = loAmount || existing.amount || 0;
          if (!capiSent && finalAmount > 0 && supabase) {
            try {
              const capiRes = await sendPurchaseCapiToAllConfiguredPixels(supabase, {
                orderId: String(loRef || existing.id),
                amount: Number(finalAmount),
                email: loEmail || existing.email,
                phone: loPhone || existing.phone,
                contentName: `Estimator ${String(loTier || existing.planTier || "standard").toUpperCase()}`,
                contentIds: [String(loTier || existing.planTier || "estimator")],
                eventSourceUrl: "https://froyek.com/checkout",
              });
              if (capiRes.sent > 0) capiSent = true;
            } catch {
              // Non-blocking
            }
          }
          const needsDbSync =
            existing.status !== "won" ||
            !existing.verifiedViaLynk ||
            !existing.lynkRef ||
            capiSent !== Boolean(prevRaw.capiPurchaseSent);
          const updatedLead = {
            ...existing,
            status: "won",
            paymentMethod: "lynk",
            paymentProvider: "lynk",
            verifiedViaLynk: true,
            lynkRef: loRef || existing.lynkRef,
            lynkStatus: "paid",
            capiPurchaseSent: capiSent,
            paidAt: prevRaw.paidAt || loCreatedAt,
            productTitle: lo?.item_title || lo?.product || existing.productTitle || null,
            productLine: lo?.product_line || existing.productLine || null,
            productKey: lo?.product || existing.productKey || null,
            amount: finalAmount,
            estimatedValue: finalAmount,
            checkoutStep: 5,
            updatedAt: loCreatedAt,
          };
          leadsMap.set(matchedKey, updatedLead);

          if (needsDbSync && supabase && existing.id && !String(existing.id).startsWith("mem_")) {
            await supabase
              .from("orders")
              .update({
                status: "paid",
                grand_total: updatedLead.amount,
                raw_payload: {
                  ...prevRaw,
                  status: "won",
                  paymentMethod: "lynk",
                  paymentProvider: "lynk",
                  verifiedViaLynk: true,
                  lynkRef: updatedLead.lynkRef,
                  lynkStatus: "paid",
                  capiPurchaseSent: capiSent,
                  product_title: lo?.item_title || lo?.product || prevRaw.product_title || null,
                  product_line: lo?.product_line || prevRaw.product_line || null,
                  paidAt: prevRaw.paidAt || loCreatedAt,
                  updatedAt: prevRaw.updatedAt || loCreatedAt,
                },
              })
              .eq("id", existing.id)
              .then();
          }
        } else if (!alreadyHasPaidTwin) {
          const synthId = `lynk_${lo.id || loRef || loEmail}`;
          let capiSent = syncedOrderStatusIds.has(synthId);
          if (!isLightMode && supabase && loAmount > 0 && !syncedOrderStatusIds.has(synthId)) {
            syncedOrderStatusIds.add(synthId);
            try {
              const capiRes = await sendPurchaseCapiToAllConfiguredPixels(supabase, {
                orderId: String(loRef || synthId),
                amount: Number(loAmount),
                email: loEmail,
                phone: loPhone || undefined,
                contentName: `Estimator ${String(loTier || "standard").toUpperCase()}`,
                contentIds: [String(loTier || "estimator")],
                eventSourceUrl: "https://froyek.com/checkout",
              });
              if (capiRes.sent > 0) capiSent = true;
              await supabase.from("orders").upsert(
                {
                  id: synthId,
                  email: loEmail || `${synthId.slice(0, 16)}@monefyi.temp`,
                  full_name: loName,
                  phone: loPhone || "-",
                  product_title: lo?.item_title || `Froyek Estimator ${loTier.toUpperCase()}`,
                  grand_total: loAmount,
                  status: "paid",
                  raw_payload: {
                    id: synthId,
                    sessionId: loRef || synthId,
                    name: loName,
                    email: loEmail,
                    phone: loPhone || "-",
                    planTier: loTier,
                    paymentMethod: "lynk",
                    paymentProvider: "lynk",
                    verifiedViaLynk: true,
                    lynkRef: loRef || null,
                    lynkStatus: "paid",
                    capiPurchaseSent: capiSent,
                    product_title: lo?.item_title || lo?.product || null,
                    product_line: lo?.product_line || null,
                    paidAt: loCreatedAt,
                    status: "won",
                    createdAt: loCreatedAt,
                    updatedAt: loCreatedAt,
                  },
                },
                { onConflict: "id" }
              );
            } catch {
              // Non-blocking
            }
          }
          leadsMap.set(synthId, {
            id: synthId,
            sessionId: loRef || synthId,
            name: loName,
            email: loEmail,
            phone: loPhone || "-",
            planTier: loTier,
            bumpTaken: false,
            paymentMethod: "lynk",
            paymentProvider: "lynk",
            amount: loAmount,
            estimatedValue: loAmount,
            paymentId: loRef || null,
            verifiedViaMayar: false,
            verifiedViaLynk: true,
            lynkRef: loRef || null,
            lynkStatus: "paid",
            capiPurchaseSent: capiSent,
            paidAt: loCreatedAt,
            productTitle: lo?.item_title || lo?.product || null,
            productLine: lo?.product_line || null,
            productKey: lo?.product || null,
            checkoutStep: 5,
            status: "won",
            emails: [],
            createdAt: loCreatedAt,
            updatedAt: loCreatedAt,
            estimatorActivity: {
              usedEstimations: 0,
              maxEstimations: 999,
              activityLevel: "not_started",
            },
          });
        }
      }
    }

    if (telemetry?.paidSubscriptionsByEmail) {
      const wonEmails = new Set<string>();
      for (const item of leadsMap.values()) {
        if (item.status === "won" && item.email) {
          wonEmails.add(String(item.email).trim().toLowerCase());
        }
      }
      for (const [key, item] of leadsMap.entries()) {
        const emailLower = String(item.email || "").trim().toLowerCase();
        if (!emailLower) continue;
        const isUnpaidPaidTier =
          (item.status === "pending_payment" || item.status === "abandoned_checkout") &&
          item.planTier !== "free" &&
          Number(item.amount || 0) > 0;
        if (!isUnpaidPaidTier) continue;
        const sub = telemetry.paidSubscriptionsByEmail[emailLower];
        if (!sub) continue;
        const subTime = sub.updatedAt ? new Date(sub.updatedAt).getTime() : 0;
        const leadTime = item.createdAt ? new Date(item.createdAt).getTime() : 0;
        if (!wonEmails.has(emailLower) || (subTime > 0 && subTime >= leadTime - 600000)) {
          const provider = String(sub.paymentProvider || item.paymentProvider || "lynk").toLowerCase();
          leadsMap.set(key, {
            ...item,
            status: "won",
            paymentProvider: provider,
            paymentMethod: provider === "lynk" ? "lynk" : item.paymentMethod,
            verifiedViaLynk: provider === "lynk" ? true : item.verifiedViaLynk,
            verifiedViaMayar: provider === "mayar" ? true : item.verifiedViaMayar,
            lynkRef: provider === "lynk" ? sub.externalPaymentId || item.lynkRef : item.lynkRef,
            lynkStatus: provider === "lynk" ? "paid" : item.lynkStatus,
            checkoutStep: 5,
          });
          wonEmails.add(emailLower);
        }
      }
    }

    // 4. Sinkronisasi Mayar: lunas dan belum lunas sama-sama masuk.
    // Hanya dijalankan saat diminta eksplisit (verifyMayar=true) atau setiap >=3 menit agar tidak menghabiskan Disk IO Supabase.
    const shouldRunMayarBgSync =
      !isLightMode &&
      Boolean(mayarApiKey) &&
      (shouldVerifyMayar || Date.now() - lastMayarTxSyncAtMs >= MAYAR_TX_SYNC_COOLDOWN_MS);

    if (shouldRunMayarBgSync) {
      lastMayarTxSyncAtMs = Date.now();
      try {
        if (!supabase) {
          const { client: lazyClient } = await runWithSupabaseFallback(token, async () => ({
            data: true,
            error: null,
          }));
          supabase = lazyClient;
        }
        const txList: any[] = [];
        const seenTxIds = new Set<string>();
        const maxPages = shouldVerifyMayar ? 5 : 2;
        for (let page = 1; page <= maxPages; page += 1) {
          const mayarTxRes = await fetchMayarWithTimeout(`${mayarApiUrl}/hl/v2/transactions?page=${page}&pageSize=100`, {
            headers: {
              Authorization: `Bearer ${mayarApiKey}`,
              "Content-Type": "application/json",
            },
          });
          if (!mayarTxRes.ok) break;
          const txJson = await mayarTxRes.json();
          const pageRows = Array.isArray(txJson?.data) ? txJson.data : [];
          for (const row of pageRows) {
            const rowId = String(row?.id || "");
            if (rowId && seenTxIds.has(rowId)) continue;
            if (rowId) seenTxIds.add(rowId);
            txList.push(row);
          }
          const totalPage = Number(txJson?.totalPage || txJson?.pagination?.totalPage || 0);
          if (pageRows.length < 100 || (totalPage > 0 && page >= totalPage)) break;
        }

        if (txList.length > 0) {
          for (const tx of txList) {
            const mapped = mapMayarTransactionStatus(tx?.status);

            const txCustomer = tx.customer || {};
            const txEmail = (txCustomer.email || "").trim().toLowerCase();
            const txName = (txCustomer.name || "Pelanggan Mayar").trim();
            const txPhoneRaw = (txCustomer.mobile || "").replace(/[^0-9]/g, "");
            const txPhone = txPhoneRaw.startsWith("62")
              ? txPhoneRaw
              : txPhoneRaw.startsWith("0")
                ? `62${txPhoneRaw.slice(1)}`
                : txPhoneRaw ? `62${txPhoneRaw}` : "";

            const txAmount = Number(tx.amount || tx.credit || 0);
            const txMethod = String(tx.paymentMethod || "qris").toLowerCase();
            const txId = String(tx.id || "");
            const txCreatedAt = tx.createdAt
              ? typeof tx.createdAt === "number"
                ? new Date(tx.createdAt).toISOString()
                : new Date(String(tx.createdAt)).toISOString()
              : new Date().toISOString();

            // Cari apakah lead ini sudah ada di leadsMap (prioritas ID transaksi / paymentId)
            let matchedKey: string | null = null;
            for (const [key, existing] of leadsMap.entries()) {
              const exPayId = existing.paymentId || "";
              if (
                txId && (exPayId === txId || existing.id === txId || existing.sessionId === txId)
              ) {
                matchedKey = key;
                break;
              }
            }

            // Cocokkan email/WA hanya untuk pelunasan, supaya invoice belum bayar tidak menimpa pesanan lain.
            if (mapped.isPaid && !matchedKey && (txEmail || txPhone)) {
              for (const [key, existing] of leadsMap.entries()) {
                const exEmail = (existing.email || "").trim().toLowerCase();
                const exPhone = (existing.phone || "").replace(/[^0-9]/g, "");
                const emailMatch = Boolean(txEmail && exEmail && exEmail === txEmail);
                const phoneMatch = Boolean(
                  txPhone && exPhone && (exPhone.endsWith(txPhone.slice(-8)) || txPhone.endsWith(exPhone.slice(-8)))
                );
                const isUnpaidPaidTier = existing.status === "pending_payment" || existing.status === "abandoned_checkout";
                if ((emailMatch || phoneMatch) && isUnpaidPaidTier) {
                  matchedKey = key;
                  break;
                }
              }
            }

            if (matchedKey) {
              const existing = leadsMap.get(matchedKey);
              if (!mapped.isPaid && existing.status === "won") {
                continue;
              }
              const prevRaw = sanitizeOrderRawPayload(existing._rawPayload);
              const nextStatus = mapped.isPaid ? "won" : mapped.leadStatus;
              const updatedLead = {
                ...existing,
                status: nextStatus,
                paymentId: txId || existing.paymentId,
                amount: txAmount || existing.amount,
                paymentMethod: txMethod || existing.paymentMethod,
                name: existing.name && existing.name !== "Lead Checkout (Draft)" && existing.name !== "Anonim" ? existing.name : txName,
                email: existing.email || txEmail,
                phone: existing.phone && existing.phone !== "-" ? existing.phone : txPhone,
                checkoutStep: mapped.isPaid ? 5 : existing.checkoutStep || 4,
                verifiedViaMayar: mapped.isPaid ? true : existing.verifiedViaMayar,
                updatedAt: txCreatedAt,
              };
              leadsMap.set(matchedKey, updatedLead);

              // KRITIS: Hanya tulis ke DB apabila status order atau flag verifikasi benar-benar berubah,
              // dan jangan pernah menyalin _rawPayload/_dbStatus ke dalam JSONB raw_payload!
              const dbStatusChanged = existing._dbStatus !== mapped.orderStatus;
              const paidFlagChanged = mapped.isPaid && !Boolean(prevRaw.verifiedViaMayar);
              const needsOrderWrite =
                Boolean(supabase && existing.id && !String(existing.id).startsWith("mem_")) &&
                (dbStatusChanged || paidFlagChanged) &&
                !syncedOrderStatusIds.has(`${existing.id}:${mapped.orderStatus}`);

              if (needsOrderWrite && supabase) {
                syncedOrderStatusIds.add(`${existing.id}:${mapped.orderStatus}`);
                try {
                  let capiSent = Boolean(prevRaw.capiPurchaseSent || existing.capiPurchaseSent);
                  if (mapped.isPaid && !capiSent && Number(updatedLead.amount || 0) > 0) {
                    const capiRes = await sendPurchaseCapiToAllConfiguredPixels(supabase, {
                      orderId: String(updatedLead.paymentId || existing.id),
                      amount: Number(updatedLead.amount),
                      email: updatedLead.email,
                      phone: updatedLead.phone,
                      contentName: `Estimator ${String(updatedLead.planTier || "standard").toUpperCase()}`,
                      contentIds: [String(updatedLead.planTier || "estimator")],
                      eventSourceUrl: "https://froyek.com/checkout",
                    });
                    if (capiRes.sent > 0) capiSent = true;
                  }
                  const cleanLeadForRaw = sanitizeOrderRawPayload(updatedLead);
                  await supabase
                    .from("orders")
                    .update({
                      status: mapped.orderStatus,
                      grand_total: updatedLead.amount,
                      raw_payload: {
                        ...prevRaw,
                        ...cleanLeadForRaw,
                        status: nextStatus,
                        verifiedViaMayar: mapped.isPaid,
                        ...(mapped.isPaid ? { paidAt: prevRaw.paidAt || txCreatedAt, capiPurchaseSent: capiSent } : {}),
                      },
                    })
                    .eq("id", existing.id);
                } catch (updErr) {
                  console.warn("Could not sync order update to Supabase:", updErr);
                }
              }
            } else {
              const newTier: "pro" | "standard" = txAmount >= 185000 ? "pro" : "standard";
              const inferredBump =
                (newTier === "pro" && txAmount >= 280000) ||
                (newTier === "standard" && txAmount >= 135000 && txAmount < 185000);
              const newLead = {
                id: txId,
                sessionId: txId,
                name: txName,
                email: txEmail,
                phone: txPhone,
                planTier: newTier,
                bumpTaken: inferredBump,
                paymentMethod: txMethod,
                amount: txAmount,
                paymentId: txId,
                checkoutStep: mapped.isPaid ? 5 : 4,
                status: mapped.leadStatus,
                verifiedViaMayar: mapped.isPaid,
                emails: [],
                createdAt: txCreatedAt,
                updatedAt: txCreatedAt,
              };

              leadsMap.set(txId || `mayar_${txEmail || txPhone || txName}_${txCreatedAt}_${txAmount}`, newLead);

              const syncKey = `upsert:${txId}:${mapped.orderStatus}`;
              if (supabase && txId && (mapped.isPaid || txAmount > 0) && !syncedOrderStatusIds.has(syncKey)) {
                syncedOrderStatusIds.add(syncKey);
                try {
                  let capiSent = false;
                  if (mapped.isPaid && txAmount > 0) {
                    const capiRes = await sendPurchaseCapiToAllConfiguredPixels(supabase, {
                      orderId: txId,
                      amount: txAmount,
                      email: txEmail,
                      phone: txPhone,
                      contentName: `Estimator ${newTier.toUpperCase()}`,
                      contentIds: [newTier],
                      eventSourceUrl: "https://froyek.com/checkout",
                    });
                    if (capiRes.sent > 0) capiSent = true;
                  }
                  await supabase.from("orders").upsert(
                    [
                      {
                        id: txId,
                        email: txEmail || `mayar_${txId.slice(0, 8)}@monefyi.temp`,
                        full_name: txName,
                        phone: txPhone || "-",
                        product_title: `Froyek Estimator ${newTier.toUpperCase()}`,
                        grand_total: txAmount,
                        status: mapped.orderStatus,
                        raw_payload: { ...newLead, ...(mapped.isPaid ? { capiPurchaseSent: capiSent } : {}) },
                      },
                    ],
                    { onConflict: "id" }
                  );
                } catch (insErr) {
                  console.warn("Could not upsert Mayar tx to Supabase orders:", insErr);
                }
              }
            }
          }
        }
      } catch (mayarErr) {
        console.warn("Could not fetch Mayar transactions:", mayarErr);
      }
    }

    const telemetryAvailable = Boolean(telemetry?.telemetryByEmail);
    const leads = Array.from(leadsMap.values())
      .map((lead) => {
        const { _rawPayload: _unusedRaw, _dbStatus: _unusedDbStatus, ...cleanLead } = lead;
      const emailLower = String(cleanLead.email || "").trim().toLowerCase();
      const isFree =
        cleanLead.planTier === "free" ||
        cleanLead.status === "free_active" ||
        Number(cleanLead.amount || 0) === 0;

      if (!telemetryAvailable) {
        return cleanLead;
      }

      const rawTel = emailLower ? telemetry?.telemetryByEmail?.[emailLower] : undefined;
      const userTelemetry = buildLeadUserTelemetry(rawTel, cleanLead.status, isFree);
      const maxEst = isFree ? 3 : 999;
      const usedEst = userTelemetry.estimationsCount;

      return {
        ...cleanLead,
        userTelemetry,
        estimatorActivity: {
          usedEstimations: usedEst,
          maxEstimations: maxEst,
          hasCreatedProject: userTelemetry.projectsCount > 0,
          hasExportedPdf: cleanLead.estimatorActivity?.hasExportedPdf ?? false,
          lastActiveAt:
            userTelemetry.lastActiveAt ||
            cleanLead.estimatorActivity?.lastActiveAt ||
            cleanLead.createdAt,
          activityLevel: isFree
            ? usedEst >= 3
              ? "quota_exhausted"
              : usedEst > 0
                ? "trying"
                : "not_started"
            : usedEst > 0 || userTelemetry.projectsCount > 0
              ? "trying"
              : "not_started",
        },
      };
    })
    .sort((a, b) => {
      const toMs = (iso?: string | null) => {
        if (!iso) return 0;
        const ms = Date.parse(iso);
        return Number.isFinite(ms) ? ms : 0;
      };
      const aTime = Math.max(toMs(a.paidAt), toMs(a.createdAt)) || toMs(a.updatedAt);
      const bTime = Math.max(toMs(b.paidAt), toMs(b.createdAt)) || toMs(b.updatedAt);
      return bTime - aTime;
    });

  const strugglingSummary = telemetryAvailable ? summarizeStrugglingLeads(leads) : null;

  const responseBody = {
    ok: true,
    total: leads.length,
    leads,
    telemetryAvailable,
    strugglingSummary,
  };
  if (isLightMode) {
    cachedLightLeads = {
      expiresAtMs: Date.now() + LIGHT_LEADS_CACHE_TTL_MS,
      body: responseBody,
    };
  }

  return NextResponse.json(responseBody);
} catch (err: any) {
  return NextResponse.json(
    { ok: false, error: err?.message || "Internal server error" },
    { status: 500 }
  );
}
}

// DELETE: Hapus lead tunggal atau masal dari memory & Supabase orders
export async function DELETE(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const rawIds: string[] = Array.isArray(body?.ids)
      ? body.ids
      : body?.id
        ? [String(body.id)]
        : [];

    const rawSessionIds: string[] = Array.isArray(body?.sessionIds)
      ? body.sessionIds
      : body?.sessionId
        ? [String(body.sessionId)]
        : [];

    const ids = rawIds.filter(Boolean);
    const sessionIds = rawSessionIds.filter(Boolean);

    if (ids.length === 0 && sessionIds.length === 0) {
      return NextResponse.json(
        { ok: false, error: "Parameter 'id', 'ids', atau 'sessionId' wajib diisi" },
        { status: 400 }
      );
    }

    // 1. Hapus dari in-memory cache
    for (const [key, val] of memoryLeads.entries()) {
      if (
        ids.includes(key) ||
        ids.includes(val.id) ||
        ids.includes(val.sessionId) ||
        sessionIds.includes(key) ||
        sessionIds.includes(val.sessionId)
      ) {
        memoryLeads.delete(key);
      }
    }

    // 2. Hapus dari Supabase orders table
    const token = extractBearerToken(req);
    let deletedCount = 0;
    try {
      let supabase: Awaited<ReturnType<typeof runWithSupabaseFallback>>["client"] = null;
      if (ids.length > 0) {
        const { data: count, error, client: activeClient } = await runWithSupabaseFallback(token, async (sb) => {
          const r = await sb
            .from("orders")
            .delete({ count: "exact" })
            .in("id", ids);
          return { data: r.count ?? 0, error: r.error };
        });
        supabase = activeClient;

        if (!error && count) {
          deletedCount += count;
        }

        if (supabase) {
          // Cek juga jika ada id yang tersimpan sebagai sessionId di raw_payload
          for (const idItem of ids) {
            const { count: c } = await supabase
              .from("orders")
              .delete({ count: "exact" })
              .contains("raw_payload", { sessionId: idItem });
            if (c) deletedCount += c;
          }
        }
      }

      if (sessionIds.length > 0) {
        for (let idx = 0; idx < sessionIds.length; idx += 1) {
          const sid = sessionIds[idx];
          if (!supabase && idx === 0) {
            const { data: c, client: activeClient } = await runWithSupabaseFallback(token, async (sb) => {
              const r = await sb
                .from("orders")
                .delete({ count: "exact" })
                .contains("raw_payload", { sessionId: sid });
              return { data: r.count ?? 0, error: r.error };
            });
            supabase = activeClient;
            if (c) deletedCount += c;
          } else if (supabase) {
            const { count: c } = await supabase
              .from("orders")
              .delete({ count: "exact" })
              .contains("raw_payload", { sessionId: sid });
            if (c) deletedCount += c;
          }
        }
      }
    } catch (dbErr) {
      console.warn("Supabase orders delete warning:", dbErr);
    }

    invalidateLeadCaches();
    return NextResponse.json({
      ok: true,
      deletedCount: Math.max(deletedCount, ids.length + sessionIds.length),
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}

// PATCH: Perbarui status, catatan, atau metrik keaktifan estimasi lead (tanpa menyimpan password)
export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const {
      id,
      sessionId,
      status,
      notes,
      usedEstimations,
      estimatorActivity,
      paymentMethod,
      paymentProvider,
      verifiedViaLynk,
      lynkRef,
      lynkStatus,
      paidAt,
      amount,
    } = body;

    if (!id && !sessionId) {
      return NextResponse.json(
        { ok: false, error: "Parameter 'id' atau 'sessionId' wajib diisi" },
        { status: 400 }
      );
    }

    const normalizedAmount =
      amount !== undefined && Number.isFinite(Number(amount)) ? Number(amount) : undefined;
    const resolvedPaidAt =
      paidAt !== undefined
        ? paidAt
        : status === "won"
          ? new Date().toISOString()
          : undefined;
    const resolvedLynkStatus =
      lynkStatus !== undefined
        ? lynkStatus
        : verifiedViaLynk && status === "won"
          ? "paid"
          : undefined;

    // 1. Update memory leads
    for (const [key, val] of memoryLeads.entries()) {
      if (
        key === id ||
        key === sessionId ||
        val.id === id ||
        val.sessionId === sessionId
      ) {
        const { accountPassword: _removedMemPwd, ...safeVal } = val || {};
        memoryLeads.set(key, {
          ...safeVal,
          ...(status ? { status } : {}),
          ...(notes !== undefined ? { notes } : {}),
          ...(usedEstimations !== undefined ? { usedEstimations } : {}),
          ...(estimatorActivity !== undefined ? { estimatorActivity } : {}),
          ...(paymentMethod !== undefined ? { paymentMethod } : {}),
          ...(paymentProvider !== undefined ? { paymentProvider } : {}),
          ...(verifiedViaLynk !== undefined ? { verifiedViaLynk: Boolean(verifiedViaLynk) } : {}),
          ...(lynkRef !== undefined ? { lynkRef } : {}),
          ...(resolvedLynkStatus !== undefined ? { lynkStatus: resolvedLynkStatus } : {}),
          ...(resolvedPaidAt ? { paidAt: resolvedPaidAt } : {}),
          ...(normalizedAmount !== undefined ? { amount: normalizedAmount } : {}),
          updatedAt: new Date().toISOString(),
        });
      }
    }

    // 2. Update Supabase orders table
    const token = extractBearerToken(req);
    try {
      const orderStatus =
        status === "won"
          ? "paid"
          : status === "pending_payment"
            ? "pending"
            : status === "free_active"
              ? "free_active"
              : status === "abandoned_checkout"
                ? "abandoned"
                : status === "lost"
                  ? "refunded"
                  : status || "pending";

      const { data: matched, client: supabase } = await runWithSupabaseFallback(token, (sb) => {
        let query = sb.from("orders").select("id, grand_total, raw_payload");
        if (id) {
          query = query.eq("id", id);
        } else if (sessionId) {
          query = query.contains("raw_payload", { sessionId });
        }
        return query.limit(1);
      });

      if (supabase && matched && matched.length > 0) {
        const row = matched[0];
        const raw = sanitizeOrderRawPayload(row.raw_payload);
        const { accountPassword: _removedRawPwd, ...safeRaw } = raw;
        await supabase
          .from("orders")
          .update({
            status: orderStatus,
            ...(normalizedAmount !== undefined ? { grand_total: normalizedAmount } : {}),
            raw_payload: {
              ...safeRaw,
              ...(status ? { status } : {}),
              ...(notes !== undefined ? { notes } : {}),
              ...(usedEstimations !== undefined ? { usedEstimations } : {}),
              ...(estimatorActivity !== undefined ? { estimatorActivity } : {}),
              ...(paymentMethod !== undefined ? { paymentMethod } : {}),
              ...(paymentProvider !== undefined ? { paymentProvider } : {}),
              ...(verifiedViaLynk !== undefined ? { verifiedViaLynk: Boolean(verifiedViaLynk) } : {}),
              ...(lynkRef !== undefined ? { lynkRef } : {}),
              ...(resolvedLynkStatus !== undefined ? { lynkStatus: resolvedLynkStatus } : {}),
              ...(resolvedPaidAt ? { paidAt: safeRaw.paidAt || resolvedPaidAt } : {}),
              ...(normalizedAmount !== undefined ? { amount: normalizedAmount } : {}),
              updatedAt: new Date().toISOString(),
            },
          })
          .eq("id", row.id);
      }
    } catch (dbErr) {
      console.warn("Could not patch Supabase orders:", dbErr);
    }

    invalidateLeadCaches();
    return NextResponse.json({
      ok: true,
      status,
      usedEstimations,
      paymentMethod,
      paymentProvider,
      verifiedViaLynk,
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}


