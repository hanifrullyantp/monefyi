import { NextRequest, NextResponse } from "next/server";
import { extractBearerToken, runWithSupabaseFallback } from "@/lib/supabase/server";
import {
  parseMayarBalances,
  resolveMayarCredentials,
} from "@/lib/services/mayarHealthService";
import { sendPurchaseCapiToAllConfiguredPixels } from "@/lib/services/metaCapiService";
import { isTestAdminLead } from "@/lib/config/admin";

export const dynamic = "force-dynamic";

const MAYAR_STATS_CACHE_TTL_MS = 45_000;
let cachedMayarStats: {
  expiresAtMs: number;
  body: Record<string, unknown>;
} | null = null;

async function fetchWithTimeout(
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

/**
 * Endpoint untuk Ringkasan Finansial Mayar:
 * Saldo Akun (Active & Pending Balance), Lifetime Revenue, dan Omset Hari Ini
 * Endpoint: GET /api/crm/mayar-stats
 */
export async function GET(req: NextRequest) {
  try {
    const token = extractBearerToken(req);
    const { searchParams } = new URL(req.url);
    const shouldVerifyPending = searchParams.get("verifyPending") === "true";

    if (!shouldVerifyPending && cachedMayarStats && cachedMayarStats.expiresAtMs > Date.now()) {
      return NextResponse.json(cachedMayarStats.body);
    }

    const { apiKey: mayarApiKey, apiUrl: mayarApiUrl } = await resolveMayarCredentials(token);

    let activeBalance = 0;
    let pendingBalance = 0;
    let totalBalance = 0;
    let isMayarConnected = false;

    // 1. Ambil saldo live dari Mayar Headless API V2 (/hl/v2/balances)
    if (mayarApiKey) {
      try {
        const balRes = await fetchWithTimeout(`${mayarApiUrl}/hl/v2/balances`, {
          headers: {
            Authorization: `Bearer ${mayarApiKey}`,
          },
          cache: "no-store",
        });

        if (balRes.ok) {
          const balJson = await balRes.json();
          const parsed = parseMayarBalances(balJson);
          activeBalance = parsed.activeBalance;
          pendingBalance = parsed.pendingBalance;
          totalBalance = parsed.totalBalance;
          isMayarConnected = true;
        }
      } catch (balErr) {
        console.warn("Mayar balance fetch warning:", balErr);
      }
    }

    // 2. Hitung Lifetime Revenue & Order Stats dari Supabase orders
    let lifetimeRevenue = 0;
    let totalPaidOrders = 0;
    let todayRevenue = 0;
    let pendingRevenue = 0;
    let updatedPaidCount = 0;

    try {
      // Ambil semua orders untuk kalkulasi finansial (gunakan kolom tabel yang valid: email, full_name)
      const {
        data: rows,
        error: rowsErr,
        client: activeSupabase,
      } = await runWithSupabaseFallback(token, (sb) =>
        sb
          .from("orders")
          .select("id, status, grand_total, created_at, email, full_name, raw_payload")
          .order("created_at", { ascending: false })
          .limit(2000),
      );

      if (rowsErr) {
        console.warn("Orders query warning in mayar-stats:", rowsErr.message);
      }

      if (rows) {
        const startOfToday = new Date();
        startOfToday.setHours(0, 0, 0, 0);

        const pendingRowsToCheck: any[] = [];

        for (const r of rows) {
          const raw = r.raw_payload || {};

          // Exclude super admin / test leads
          const email = r.email || raw.customerEmail || raw.email || raw.customer?.email;
          const name = r.full_name || raw.customerName || raw.name || raw.customer?.name;
          if (isTestAdminLead({ email, name, tags: raw.tags })) {
            continue;
          }

          const amt = Number(r.grand_total || raw.amount || 0);
          const isFree = amt === 0 || raw.planTier === "free" || r.status === "free_active";
          const isPaid = !isFree && (r.status === "paid" || raw.status === "won");

          if (isPaid) {
            lifetimeRevenue += amt;
            totalPaidOrders += 1;

            const createdAt = new Date(r.created_at || raw.createdAt || 0);
            if (createdAt >= startOfToday) {
              todayRevenue += amt;
            }
          } else if (!isFree) {
            pendingRevenue += amt;
            if (raw.paymentId && (r.status === "pending" || r.status === "pending_payment")) {
              const rowCreatedMs = new Date(r.created_at || raw.createdAt || 0).getTime();
              const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
              if (shouldVerifyPending || rowCreatedMs >= sevenDaysAgoMs) {
                pendingRowsToCheck.push(r);
              }
            }
          }
        }

        // 3. Verifikasi Otomatis Status Pembayaran Mayar untuk Order yang Pending (hanya saat diminta eksplisit verifyPending=true)
        if (shouldVerifyPending && pendingRowsToCheck.length > 0 && mayarApiKey && activeSupabase) {
          const batchToCheck = pendingRowsToCheck.slice(0, 10);
          for (const orderRow of batchToCheck) {
            const payId = orderRow.raw_payload?.paymentId;
            if (!payId) continue;

            try {
              const checkRes = await fetchWithTimeout(`${mayarApiUrl}/hl/v2/payments/${payId}`, {
                headers: { Authorization: `Bearer ${mayarApiKey}` },
                cache: "no-store",
              });

              if (checkRes.ok) {
                const checkJson = await checkRes.json();
                const mayarStatus = String(checkJson?.data?.status ?? "unpaid").toLowerCase();
                if (mayarStatus === "paid" || mayarStatus === "settled" || mayarStatus === "success") {
                  const amt = Number(orderRow.grand_total || orderRow.raw_payload?.amount || 0);
                  const { _rawPayload: _droppedNested, ...cleanPrevRaw } = orderRow.raw_payload || {};
                  let capiSent = Boolean(cleanPrevRaw.capiPurchaseSent);
                  if (!capiSent && amt > 0) {
                    const capiRes = await sendPurchaseCapiToAllConfiguredPixels(activeSupabase, {
                      orderId: String(payId || orderRow.id),
                      amount: amt,
                      email: orderRow.email || cleanPrevRaw.email,
                      phone: cleanPrevRaw.phone,
                      contentName: `Estimator ${String(cleanPrevRaw.planTier || "standard").toUpperCase()}`,
                      contentIds: [String(cleanPrevRaw.planTier || "estimator")],
                      eventSourceUrl: "https://froyek.com/checkout",
                    });
                    if (capiRes.sent > 0) capiSent = true;
                  }
                  await activeSupabase
                    .from("orders")
                    .update({
                      status: "paid",
                      raw_payload: {
                        ...cleanPrevRaw,
                        status: "won",
                        paidAt: cleanPrevRaw.paidAt || new Date().toISOString(),
                        verifiedViaMayarSync: true,
                        capiPurchaseSent: capiSent,
                      },
                    })
                    .eq("id", orderRow.id);

                  lifetimeRevenue += amt;
                  totalPaidOrders += 1;
                  pendingRevenue = Math.max(0, pendingRevenue - amt);
                  updatedPaidCount += 1;
                }
              }
            } catch (checkErr) {
              console.warn(`Could not verify paymentId ${payId}:`, checkErr);
            }
          }
        }
      }
    } catch (dbErr) {
      console.warn("Could not query orders for financial stats:", dbErr);
    }

    const responseBody = {
      ok: true,
      activeBalance,
      pendingBalance,
      totalBalance,
      lifetimeRevenue,
      totalPaidOrders,
      todayRevenue,
      pendingRevenue,
      updatedPaidCount,
      isMayarConnected,
      lastUpdated: new Date().toISOString(),
    };
    cachedMayarStats = {
      expiresAtMs: Date.now() + MAYAR_STATS_CACHE_TTL_MS,
      body: responseBody,
    };

    return NextResponse.json(responseBody);
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}
