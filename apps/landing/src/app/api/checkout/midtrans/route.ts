import { NextRequest, NextResponse } from "next/server";
import { randomBytes, randomUUID } from "crypto";
import { getSupabaseClient } from "@/lib/supabase/client";
import { runWithSupabaseFallback } from "@/lib/supabase/server";
import {
  buildMidtransAuthHeader,
  classifyMidtransTransactionStatus,
  getMidtransCoreApiBaseUrl,
  getMidtransSnapApiUrl,
  mapMethodToMidtransEnabledPayments,
  resolveMidtransCredentials,
  sendMidtransAlert,
} from "@/lib/services/midtransHealthService";
import {
  getActiveMayarApiKey,
  getActiveMayarApiUrl,
  sendMayarAlert,
} from "@/lib/services/mayarHealthService";
import { activateMidtransOrder, getSupabaseAdminClient } from "@/lib/checkout/activateMidtransOrder";
import { defaultContent } from "@/data/defaultContent";
import { loadFroyekPromos } from "@/lib/froyek/loadContent";
import { resolveFroyekCharge } from "@/lib/froyek/pricing";
import { sendPurchaseCapiToAllConfiguredPixels } from "@/lib/services/metaCapiService";

interface MidtransCheckoutPayload {
  product: "free" | "standard" | "pro";
  customerName: string;
  email: string;
  mobile: string;
  bumpTaken: boolean;
  amount: number;
  paymentMethod?: string;
  returnUrl?: string;
  brand?: "froyek" | "estimator";
  froyekPlan?: string;
  promoCode?: string;
}

const froyekHits = new Map<string, number[]>();

function froyekCheckoutLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (froyekHits.get(ip) || []).filter((stamp) => now - stamp < 10 * 60 * 1000);
  if (recent.length >= 8) return true;
  recent.push(now);
  froyekHits.set(ip, recent);
  return false;
}

function froyekLynkUrl(mayarProduct: string): string {
  if (mayarProduct === "estimator_standard") {
    return process.env.NEXT_PUBLIC_LYNK_ESTIMATOR_STANDARD || "http://lynk.id/asfin-ai/16w36xe7z3v1/checkout";
  }
  if (mayarProduct === "estimator_pro") {
    return process.env.NEXT_PUBLIC_LYNK_ESTIMATOR_PRO || "http://lynk.id/asfin-ai/qynky6065k37/checkout";
  }
  return process.env.NEXT_PUBLIC_LYNK_PLANNER_PRO || "";
}

function buildMidtransOrderId(): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rnd = randomBytes(4).toString("hex").toUpperCase();
  return `FYK-${ts}-${rnd}`;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as MidtransCheckoutPayload;
    let froyekMeta: { planId: string; mayarProduct: string; lynkUrl: string } | null = null;

    if (body.brand === "froyek") {
      const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
      if (froyekCheckoutLimited(ip)) {
        return NextResponse.json(
          { ok: false, error: "Terlalu banyak percobaan. Coba lagi beberapa menit lagi." },
          { status: 429 },
        );
      }
      const charge = resolveFroyekCharge(
        String(body.froyekPlan || ""),
        body.promoCode,
        await loadFroyekPromos(),
      );
      if (!charge.ok || charge.contact) {
        return NextResponse.json(
          {
            ok: false,
            error: charge.ok
              ? "Paket ini diurus lewat percakapan, bukan pembayaran otomatis."
              : charge.error,
          },
          { status: 400 },
        );
      }
      body.product = charge.product;
      body.amount = charge.amount;
      body.bumpTaken = false;
      froyekMeta = {
        planId: charge.planId,
        mayarProduct: charge.mayarProduct,
        lynkUrl: froyekLynkUrl(charge.mayarProduct),
      };
    }

    const { product, customerName, email, mobile, bumpTaken, amount } = body;

    if (!customerName || customerName.trim().length < 2) {
      return NextResponse.json(
        { ok: false, error: "Nama lengkap wajib diisi (minimal 2 karakter)" },
        { status: 400 },
      );
    }

    if (!email || !email.includes("@")) {
      return NextResponse.json(
        { ok: false, error: "Alamat email aktif wajib diisi" },
        { status: 400 },
      );
    }

    const cleanMobile = (mobile || "").replace(/[^0-9]/g, "");
    if (!cleanMobile || cleanMobile.length < 8) {
      return NextResponse.json(
        { ok: false, error: "Nomor WhatsApp / HP wajib diisi (minimal 9 digit)" },
        { status: 400 },
      );
    }

    const formattedMobile = cleanMobile.startsWith("62")
      ? cleanMobile
      : cleanMobile.startsWith("0")
        ? `62${cleanMobile.slice(1)}`
        : `62${cleanMobile}`;

    const cleanEmail = email.trim().toLowerCase();
    const cleanName = customerName.trim();

    if (product === "free" && !bumpTaken) {
      try {
        const supabase = getSupabaseClient();
        if (supabase) {
          await supabase.from("leads").insert([
            {
              name: cleanName,
              email: cleanEmail,
              phone: formattedMobile,
              plan: "free",
              source: "conversational_checkout",
              created_at: new Date().toISOString(),
            },
          ]);
        }
      } catch (dbErr) {
        console.warn("Non-fatal: could not log free lead to Supabase", dbErr);
      }

      return NextResponse.json({
        ok: true,
        isFree: true,
        amount: 0,
        paymentId: `free_${Date.now()}`,
        redirectUrl: `https://estimator.froyek.com/app/estimator?status=activated&plan=free&email=${encodeURIComponent(cleanEmail)}`,
      });
    }

    const numericAmount = Math.round(Number(amount) || 0);
    const minRequiredAmount =
      product === "pro"
        ? 199000 + (bumpTaken ? 49000 : 0)
        : product === "standard"
          ? 93000 + (bumpTaken ? 49000 : 0)
          : 49000;

    if (numericAmount < minRequiredAmount) {
      return NextResponse.json(
        {
          ok: false,
          error: `Nominal pembayaran tidak valid untuk paket ${product.toUpperCase()}. Minimal Rp ${minRequiredAmount.toLocaleString("id-ID")}.`,
        },
        { status: 400 },
      );
    }

    const host = req.headers.get("host") || "estimator.froyek.com";
    const protocol = host.includes("localhost") ? "http" : "https";
    const appBaseUrl = process.env.NEXT_PUBLIC_PLANNER_APP_URL || `${protocol}://${host}`;
    const returnUrl =
      body.returnUrl ||
      (froyekMeta
        ? `${appBaseUrl}/pilih/sukses?plan=${froyekMeta.planId}`
        : `${appBaseUrl}/app/estimator?checkout_status=success&product=${product}`);

    const lynkProductKey = froyekMeta
      ? froyekMeta.mayarProduct
      : product === "pro"
        ? "estimator_pro"
        : "estimator_standard";

    const lynkUrls = defaultContent.pricing.lynkCheckoutUrls || {};
    const rawFallbackLynkUrl = froyekMeta
      ? froyekMeta.lynkUrl
      : product === "pro" || (product === "standard" && bumpTaken)
        ? lynkUrls.estimator_pro || "http://lynk.id/asfin-ai/qynky6065k37/checkout"
        : lynkUrls.estimator_standard || "http://lynk.id/asfin-ai/16w36xe7z3v1/checkout";

    let fallbackLynkUrl = rawFallbackLynkUrl;
    if (rawFallbackLynkUrl) {
      try {
        const u = new URL(rawFallbackLynkUrl);
        if (cleanEmail) u.searchParams.set("customer_email", cleanEmail);
        if (lynkProductKey) u.searchParams.set("product", lynkProductKey);
        if (numericAmount > 0) u.searchParams.set("amount", String(numericAmount));
        fallbackLynkUrl = u.toString();
      } catch {
        fallbackLynkUrl = rawFallbackLynkUrl;
      }
    }

    const waFallbackUrl = `https://wa.me/6282112345163?text=${encodeURIComponent(
      `Halo Tim Froyek, saya ingin konfirmasi pesanan Estimator ${product.toUpperCase()} seharga Rp ${numericAmount.toLocaleString("id-ID")} atas nama ${cleanName} (${formattedMobile}). Mohon instruksi pembayaran & aktivasi.`,
    )}`;

    const saveFallbackLeadToDatabase = async () => {
      try {
        const fallbackId = randomUUID();
        const orderRow = {
          id: fallbackId,
          email: cleanEmail,
          full_name: cleanName,
          phone: formattedMobile,
          product_title: froyekMeta
            ? `froyek ${froyekMeta.planId}`
            : `Froyek Estimator ${product.toUpperCase()} (Fallback Lynk)`,
          grand_total: numericAmount,
          status: "pending_payment",
          raw_payload: {
            id: fallbackId,
            sessionId: fallbackId,
            name: cleanName,
            email: cleanEmail,
            phone: formattedMobile,
            amount: numericAmount,
            planTier: product,
            bumpTaken,
            paymentMethod: "fallback_lynk",
            paymentProvider: "lynk",
            checkoutStep: 5,
            redirectUrl: fallbackLynkUrl,
            status: "pending_payment",
            isFallback: true,
            brand: froyekMeta ? "froyek" : "estimator",
            froyekPlan: froyekMeta?.planId,
            createdAt: new Date().toISOString(),
          },
        };
        await runWithSupabaseFallback(null, (sb) => sb.from("orders").insert([orderRow]));
      } catch (err) {
        console.warn("Could not save fallback order to Supabase:", err);
      }
    };

    // 1. Utama: Coba Midtrans Snap API
    const midtransCreds = await resolveMidtransCredentials();
    if (midtransCreds.serverKey) {
      const orderId = buildMidtransOrderId();
      const snapUrl = getMidtransSnapApiUrl(midtransCreds.isProduction);
      const authHeader = buildMidtransAuthHeader(midtransCreds.serverKey);
      const enabledPayments = mapMethodToMidtransEnabledPayments(body.paymentMethod);

      const itemName = froyekMeta
        ? `Froyek ${froyekMeta.planId.toUpperCase()}`
        : `Froyek Estimator ${product.toUpperCase()}${bumpTaken ? " + Upgrade" : ""}`;

      const customField1 = JSON.stringify({
        b: froyekMeta ? "froyek" : "estimator",
        p: lynkProductKey,
        t: product,
        ...(froyekMeta ? { fp: froyekMeta.planId } : {}),
      }).slice(0, 255);

      const buildSnapBody = (withEnabledPayments: boolean): Record<string, unknown> => ({
        transaction_details: {
          order_id: orderId,
          gross_amount: numericAmount,
        },
        customer_details: {
          first_name: cleanName.slice(0, 80),
          email: cleanEmail,
          phone: formattedMobile,
        },
        item_details: [
          {
            id: lynkProductKey,
            name: itemName.slice(0, 50),
            price: numericAmount,
            quantity: 1,
          },
        ],
        callbacks: {
          finish: returnUrl,
          error: returnUrl,
          pending: returnUrl,
        },
        custom_field1: customField1,
        ...(withEnabledPayments && enabledPayments ? { enabled_payments: enabledPayments } : {}),
      });

      try {
        const callSnap = async (withEnabledPayments: boolean) => {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 9000);
          try {
            const res = await fetch(snapUrl, {
              method: "POST",
              headers: {
                Authorization: authHeader,
                Accept: "application/json",
                "Content-Type": "application/json",
              },
              body: JSON.stringify(buildSnapBody(withEnabledPayments)),
              signal: controller.signal,
            });
            const json = await res.json().catch(() => ({})) as Record<string, unknown>;
            return { res, json };
          } finally {
            clearTimeout(timeoutId);
          }
        };

        let { res, json } = await callSnap(Boolean(enabledPayments));
        // Jika kanal tertentu belum aktif di akun merchant Midtrans (HTTP 400), retry otomatis dengan semua kanal aktif merchant
        if (!res.ok && res.status === 400 && enabledPayments) {
          ({ res, json } = await callSnap(false));
        }

        if (res.ok && (json.token || json.snap_token || json.redirect_url)) {
          const snapToken = String(json.token ?? json.snap_token ?? "").trim();
          const redirectUrl = String(json.redirect_url ?? "").trim();

          try {
            const rowId = froyekMeta ? `fy_${orderId}` : randomUUID();
            const orderRow = {
              id: rowId,
              email: cleanEmail,
              full_name: cleanName,
              phone: formattedMobile,
              product_title: froyekMeta
                ? `froyek ${froyekMeta.planId}`
                : `Froyek Estimator ${product.toUpperCase()}`,
              grand_total: numericAmount,
              status: "pending_payment",
              raw_payload: {
                id: rowId,
                sessionId: rowId,
                midtransOrderId: orderId,
                paymentId: orderId,
                snapToken,
                redirectUrl,
                name: cleanName,
                email: cleanEmail,
                phone: formattedMobile,
                amount: numericAmount,
                planTier: product,
                bumpTaken,
                paymentMethod: body.paymentMethod || "qris",
                paymentProvider: "midtrans",
                checkoutStep: 5,
                status: "pending_payment",
                brand: froyekMeta ? "froyek" : "estimator",
                ...(froyekMeta ? { froyekPlan: froyekMeta.planId } : {}),
                createdAt: new Date().toISOString(),
              },
            };
            await runWithSupabaseFallback(null, (sb) => sb.from("orders").insert([orderRow]));
          } catch (orderErr) {
            console.warn("Could not store Midtrans order in Supabase:", orderErr);
          }

          return NextResponse.json({
            ok: true,
            provider: "midtrans",
            orderId,
            paymentId: orderId,
            snapToken,
            redirectUrl,
            clientKey: midtransCreds.clientKey,
            isProduction: midtransCreds.isProduction,
            amount: numericAmount,
          });
        }

        await sendMidtransAlert({
          status: res.status,
          reason: Array.isArray(json.error_messages)
            ? json.error_messages.join(", ")
            : String(json.status_message || `Gagal membuat transaksi Midtrans (HTTP ${res.status})`),
          context: `Customer: ${cleanName} (${formattedMobile}), Total: Rp ${numericAmount.toLocaleString("id-ID")}`,
        });
      } catch (midtransErr: any) {
        await sendMidtransAlert({
          status: 504,
          reason: `Koneksi Midtrans Snap gagal/timeout: ${midtransErr?.message || "Timeout"}`,
          context: `Customer: ${cleanName} (${formattedMobile})`,
        });
      }
    }

    // 2. Fallback seamless pertama: Mayar API
    const mayarApiKey = await getActiveMayarApiKey();
    const mayarApiUrl = await getActiveMayarApiUrl();
    if (mayarApiKey) {
      const descriptionMeta = {
        app: froyekMeta ? "froyek" : "estimator",
        product: lynkProductKey,
        bump_taken: bumpTaken ? "true" : "false",
        customer_name: cleanName,
        customer_email: cleanEmail,
        customer_mobile: formattedMobile,
        ...(froyekMeta ? { froyek_plan: froyekMeta.planId } : {}),
      };
      const chosenMethod = body.paymentMethod === "qris" ? "qris" : undefined;
      const mayarPayload: Record<string, unknown> = {
        name: cleanName,
        email: cleanEmail,
        mobile: formattedMobile || "081234567890",
        amount: numericAmount,
        description: `froyek:${JSON.stringify(descriptionMeta)}`,
        redirectUrl: returnUrl,
        expiredAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        ...(chosenMethod ? { paymentMethod: chosenMethod } : {}),
      };

      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 9000);
        const mayarRes = await fetch(`${mayarApiUrl}/hl/v2/payments/create`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${mayarApiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(mayarPayload),
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        const mayarJson = await mayarRes.json().catch(() => ({}));
        if (mayarRes.ok) {
          const paymentData = mayarJson?.data || {};
          const redirectUrl = paymentData.link || paymentData.url || mayarJson?.link || mayarJson?.url;
          const paymentId = paymentData.id || mayarJson?.id;

          if (froyekMeta && paymentId) {
            try {
              const adminClient = getSupabaseAdminClient() || getSupabaseClient();
              if (adminClient) {
                await adminClient.from("orders").insert([
                  {
                    id: `fy_${paymentId}`,
                    email: cleanEmail,
                    full_name: cleanName,
                    phone: formattedMobile,
                    product_title: `froyek ${froyekMeta.planId}`,
                    grand_total: numericAmount,
                    status: "pending_payment",
                    raw_payload: {
                      brand: "froyek",
                      froyekPlan: froyekMeta.planId,
                      paymentId,
                      paymentProvider: "mayar",
                      email: cleanEmail,
                      name: cleanName,
                      phone: formattedMobile,
                      amount: numericAmount,
                      status: "pending_payment",
                    },
                  },
                ]);
              }
            } catch {
              // ignore non-fatal insert error
            }
          }

          const qrCodeProps = paymentData?.paymentDetail?.qr_code?.channel_properties;
          const qrString = qrCodeProps?.qr_string || null;
          const qrExpiresAt = qrCodeProps?.expires_at || null;
          const qrImageUrl = qrString
            ? `https://api.qrserver.com/v1/create-qr-code/?size=360x360&margin=8&data=${encodeURIComponent(qrString)}`
            : null;

          return NextResponse.json({
            ok: true,
            provider: "mayar",
            fallbackFrom: "midtrans",
            paymentId,
            redirectUrl,
            qrString,
            qrImageUrl,
            qrExpiresAt,
            amount: numericAmount,
          });
        }

        await sendMayarAlert({
          status: mayarRes.status,
          reason: mayarJson?.messages || mayarJson?.error || "Fallback Mayar gagal",
          context: `Customer: ${cleanName} (${formattedMobile})`,
        });
      } catch (mayarErr: any) {
        console.warn("[Midtrans->Mayar Fallback Exception]:", mayarErr);
      }
    }

    // 3. Fallback terakhir: Lynk.id + WhatsApp
    await saveFallbackLeadToDatabase();
    if (froyekMeta && !fallbackLynkUrl) {
      return NextResponse.json(
        { ok: false, error: "Gateway pembayaran belum siap dan paket ini belum punya tautan cadangan." },
        { status: 503 },
      );
    }

    return NextResponse.json({
      ok: true,
      fallback: true,
      provider: "lynk",
      fallbackFrom: "midtrans",
      paymentId: `fallback_${Date.now()}`,
      redirectUrl: fallbackLynkUrl,
      waOrderUrl: waFallbackUrl,
      amount: numericAmount,
      message: "Sistem otomatis mengarahkan ke link pembayaran cadangan resmi.",
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || "Internal server error" },
      { status: 500 },
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const paymentId = searchParams.get("id");
    const providerHint = searchParams.get("provider");

    if (!paymentId) {
      return NextResponse.json({ ok: false, error: "Payment ID required" }, { status: 400 });
    }

    if (paymentId.startsWith("fallback_") || paymentId.startsWith("free_")) {
      return NextResponse.json({
        ok: true,
        status: "pending",
        isPaid: false,
        isFallback: true,
        paymentId,
      });
    }

    // Jika order merupakan fallback Mayar, delegasikan cek status ke Mayar API
    if (providerHint === "mayar" || !paymentId.startsWith("FYK-")) {
      const mayarApiKey = await getActiveMayarApiKey();
      const mayarApiUrl = await getActiveMayarApiUrl();
      if (!mayarApiKey) {
        return NextResponse.json({ ok: true, status: "pending", isPaid: false, paymentId });
      }
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(`${mayarApiUrl}/hl/v2/payments/${encodeURIComponent(paymentId)}`, {
        headers: { Authorization: `Bearer ${mayarApiKey}` },
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        return NextResponse.json(
          { ok: false, error: json?.messages || "Gagal memeriksa status Mayar" },
          { status: res.status },
        );
      }
      const status = String(json?.data?.status ?? "unpaid").toLowerCase();
      const isPaid = status === "paid" || status === "settled" || status === "success";
      if (isPaid) {
        const supabase = getSupabaseAdminClient() || getSupabaseClient();
        if (supabase) {
          const { data: matched } = await supabase
            .from("orders")
            .select("id, status, raw_payload")
            .contains("raw_payload", { paymentId })
            .limit(1);
          if (matched && matched.length > 0) {
            const row = matched[0];
            const raw = row.raw_payload || {};
            if (row.status !== "paid" || raw.status !== "won") {
              let capiSent = Boolean(raw.capiPurchaseSent);
              if (!capiSent) {
                const paidAmount = Number(raw.amount || json?.data?.amount || 0);
                if (paidAmount > 0) {
                  const capiRes = await sendPurchaseCapiToAllConfiguredPixels(supabase, {
                    orderId: paymentId,
                    amount: paidAmount,
                    email: raw.email,
                    phone: raw.phone,
                    contentName: `Estimator ${String(raw.planTier || "standard").toUpperCase()}`,
                    contentIds: [String(raw.planTier || "estimator")],
                    eventSourceUrl: "https://froyek.com/checkout",
                  });
                  if (capiRes.sent > 0) capiSent = true;
                }
              }
              await supabase
                .from("orders")
                .update({
                  status: "paid",
                  raw_payload: {
                    ...raw,
                    status: "won",
                    paidAt: raw.paidAt || new Date().toISOString(),
                    verifiedViaMayar: true,
                    capiPurchaseSent: capiSent,
                  },
                })
                .eq("id", row.id);
            }
          }
        }
      }
      return NextResponse.json({ ok: true, status, isPaid, paymentId });
    }

    // Status Check Server-to-Server ke Midtrans Core API v2
    const creds = await resolveMidtransCredentials();
    if (!creds.serverKey) {
      return NextResponse.json({
        ok: true,
        status: "pending",
        isPaid: false,
        paymentId,
        warning: "Midtrans server key not configured",
      });
    }

    const coreBase = getMidtransCoreApiBaseUrl(creds.isProduction);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(`${coreBase}/v2/${encodeURIComponent(paymentId)}/status`, {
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
    const midtransStatusCode = String(json?.status_code ?? res.status);

    // Midtrans mengembalikan 404 saat pembeli belum memilih metode di popup Snap
    if (res.status === 404 || midtransStatusCode === "404") {
      return NextResponse.json({
        ok: true,
        status: "pending",
        isPaid: false,
        waitingMethodSelection: true,
        paymentId,
      });
    }

    if (!res.ok && res.status !== 200) {
      if (res.status === 401 || midtransStatusCode === "401") {
        await sendMidtransAlert({
          status: 401,
          reason: "Unauthorized saat mengecek status transaksi di Midtrans.",
        });
      }
      return NextResponse.json(
        { ok: false, error: String(json?.status_message || "Gagal memeriksa status Midtrans") },
        { status: res.status },
      );
    }

    const classified = classifyMidtransTransactionStatus(json.transaction_status, json.fraud_status);
    const isPaid = classified === "paid";

    if (isPaid) {
      await activateMidtransOrder({
        orderId: paymentId,
        transactionId: String(json.transaction_id || paymentId),
        grossAmount: Math.round(Number(json.gross_amount || 0)) || undefined,
        paymentType: String(json.payment_type || ""),
      });
    }

    return NextResponse.json({
      ok: true,
      status: classified,
      transactionStatus: json.transaction_status,
      isPaid,
      paymentId,
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || "Internal server error" },
      { status: 500 },
    );
  }
}

