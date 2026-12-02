import { NextRequest, NextResponse } from "next/server";
import {
  classifyMidtransTransactionStatus,
  resolveMidtransCredentials,
  verifyMidtransSignature,
} from "@/lib/services/midtransHealthService";
import { activateMidtransOrder, getSupabaseAdminClient } from "@/lib/checkout/activateMidtransOrder";
import { getSupabaseClient } from "@/lib/supabase/client";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json({ ok: false, error: "Invalid JSON payload" }, { status: 400 });
    }

    const orderId = String(body.order_id ?? "").trim();
    const statusCode = String(body.status_code ?? "").trim();
    const grossAmountRaw = String(body.gross_amount ?? "").trim();
    const signatureKey = String(body.signature_key ?? "").trim();
    const transactionStatus = String(body.transaction_status ?? "").trim();
    const fraudStatus = String(body.fraud_status ?? "").trim();
    const transactionId = String(body.transaction_id ?? orderId).trim();
    const paymentType = String(body.payment_type ?? "").trim();

    if (!orderId || !statusCode || !grossAmountRaw || !signatureKey || !transactionStatus) {
      return NextResponse.json(
        { ok: false, error: "Missing required Midtrans notification fields" },
        { status: 400 },
      );
    }

    const creds = await resolveMidtransCredentials();
    if (!creds.serverKey) {
      return NextResponse.json(
        { ok: false, error: "Midtrans server key not configured" },
        { status: 500 },
      );
    }

    const valid = verifyMidtransSignature({
      orderId,
      statusCode,
      grossAmount: grossAmountRaw,
      signatureKey,
      serverKey: creds.serverKey,
    });

    if (!valid) {
      return NextResponse.json(
        { ok: false, error: "Invalid Midtrans signature_key" },
        { status: 401 },
      );
    }

    const supabaseAdmin = getSupabaseAdminClient();
    const supabase = supabaseAdmin || getSupabaseClient();

    if (supabaseAdmin) {
      try {
        await supabaseAdmin.from("midtrans_webhook_events").insert({
          order_id: orderId,
          transaction_id: transactionId || null,
          transaction_status: transactionStatus.toLowerCase(),
          email: String(body.email ?? body.customer_email ?? "").trim().toLowerCase() || null,
          payload: body,
          product_line: "planner",
        });
      } catch {
        // Non-blocking (duplicate event or table not yet migrated)
      }
    }

    const classified = classifyMidtransTransactionStatus(transactionStatus, fraudStatus);

    if (classified === "paid") {
      const activation = await activateMidtransOrder({
        orderId,
        transactionId,
        grossAmount: Math.round(Number(grossAmountRaw) || 0) || undefined,
        paymentType,
        customerEmail: String(body.email ?? body.customer_email ?? "").trim().toLowerCase() || undefined,
        customerName: String(body.customer_name ?? "").trim() || undefined,
        customerMobile: String(body.customer_phone ?? "").trim() || undefined,
      });

      return NextResponse.json({
        ok: true,
        status: "paid",
        orderId,
        matchedOrderId: activation.matchedOrderId,
        alreadyActivated: activation.alreadyActivated,
      });
    }

    if (supabase && (classified === "failed" || classified === "refunded" || classified === "pending")) {
      try {
        const { data: existing } = await supabase
          .from("orders")
          .select("id, status, raw_payload")
          .contains("raw_payload", { midtransOrderId: orderId })
          .limit(1)
          .maybeSingle();

        if (existing) {
          const prevRaw = (existing.raw_payload && typeof existing.raw_payload === "object")
            ? existing.raw_payload as Record<string, unknown>
            : {};
          const alreadyPaid = existing.status === "paid" || prevRaw.status === "won";

          if (classified === "refunded") {
            await supabase
              .from("orders")
              .update({
                status: "refunded",
                raw_payload: {
                  ...prevRaw,
                  status: "lost",
                  midtransStatus: transactionStatus,
                  refundedAt: new Date().toISOString(),
                },
              })
              .eq("id", existing.id);
          } else if (!alreadyPaid && classified === "failed") {
            await supabase
              .from("orders")
              .update({
                status: "abandoned",
                raw_payload: {
                  ...prevRaw,
                  status: "abandoned_checkout",
                  midtransStatus: transactionStatus,
                },
              })
              .eq("id", existing.id);
          }
        }
      } catch {
        // non-blocking
      }
    }

    return NextResponse.json({
      ok: true,
      ignored: true,
      status: classified,
      transactionStatus,
      orderId,
    });
  } catch (err: any) {
    console.error("Midtrans webhook error:", err);
    return NextResponse.json(
      { ok: false, error: err?.message || "Internal server error" },
      { status: 500 },
    );
  }
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "Midtrans Webhook Listener",
    url: "/api/webhook/midtrans",
    status: "active",
    supportedStatuses: ["settlement", "capture", "pending", "deny", "cancel", "expire", "refund"],
  });
}

