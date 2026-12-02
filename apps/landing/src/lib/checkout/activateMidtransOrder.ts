import { randomUUID } from "crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseClient } from "@/lib/supabase/client";
import { sendResendEmail } from "@/lib/services/resendService";
import { activateFroyekPurchase } from "@/lib/froyek/activatePurchase";
import { sendPurchaseCapiToAllConfiguredPixels } from "@/lib/services/metaCapiService";
import type { LeadEmailLog } from "@/lib/types/leads";

export function getSupabaseAdminClient(): SupabaseClient | null {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) return null;
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export interface ActivateMidtransOrderInput {
  orderId: string;
  transactionId?: string;
  grossAmount?: number;
  paymentType?: string;
  customerEmail?: string;
  customerName?: string;
  customerMobile?: string;
}

export interface ActivateMidtransOrderResult {
  ok: boolean;
  matchedOrderId: string | null;
  alreadyActivated: boolean;
}

export async function activateMidtransOrder(
  input: ActivateMidtransOrderInput,
): Promise<ActivateMidtransOrderResult> {
  const supabase = getSupabaseAdminClient() || getSupabaseClient();
  if (!supabase) {
    return { ok: false, matchedOrderId: null, alreadyActivated: false };
  }

  const orderId = input.orderId.trim();
  const transactionId = (input.transactionId || orderId).trim();
  let matchedOrder: any = null;

  const { data: byMidtransId } = await supabase
    .from("orders")
    .select("id, email, full_name, phone, product_title, grand_total, plan_tier, status, raw_payload")
    .contains("raw_payload", { midtransOrderId: orderId })
    .limit(1);

  if (byMidtransId && byMidtransId.length > 0) {
    matchedOrder = byMidtransId[0];
  }

  if (!matchedOrder) {
    const { data: byPaymentId } = await supabase
      .from("orders")
      .select("id, email, full_name, phone, product_title, grand_total, plan_tier, status, raw_payload")
      .contains("raw_payload", { paymentId: orderId })
      .limit(1);
    if (byPaymentId && byPaymentId.length > 0) {
      matchedOrder = byPaymentId[0];
    }
  }

  const cleanEmail = (input.customerEmail || "").trim().toLowerCase();
  if (!matchedOrder && cleanEmail) {
    const { data: byEmail } = await supabase
      .from("orders")
      .select("id, email, full_name, phone, product_title, grand_total, plan_tier, status, raw_payload")
      .eq("email", cleanEmail)
      .neq("status", "paid")
      .order("created_at", { ascending: false })
      .limit(1);
    if (byEmail && byEmail.length > 0) {
      matchedOrder = byEmail[0];
    }
  }

  const supabaseAdmin = getSupabaseAdminClient();

  if (!matchedOrder) {
    if (cleanEmail && input.grossAmount && input.grossAmount > 0) {
      await sendPurchaseCapiToAllConfiguredPixels(supabase, {
        orderId,
        amount: Number(input.grossAmount),
        email: cleanEmail,
        phone: input.customerMobile,
        contentName: "Froyek Estimator",
        contentIds: ["estimator"],
        eventSourceUrl: "https://froyek.com/checkout",
      });
    }
    return { ok: true, matchedOrderId: null, alreadyActivated: false };
  }

  const currentRaw = (matchedOrder.raw_payload && typeof matchedOrder.raw_payload === "object")
    ? { ...matchedOrder.raw_payload }
    : {};
  const isFroyekOrder = currentRaw.brand === "froyek";
  const existingEmails: LeadEmailLog[] = Array.isArray(currentRaw.emails) ? currentRaw.emails : [];
  const hasSentPaymentEmail = existingEmails.some((e) => e.type === "payment_confirmation");
  const hasSentWelcomeEmail =
    Boolean(currentRaw.welcomeEmailSent) ||
    existingEmails.some((e) => e.type === "account_access");

  const recipientEmail = String(matchedOrder.email || cleanEmail || "").trim().toLowerCase();
  const buyerName = String(matchedOrder.full_name || input.customerName || "Pelanggan").trim();
  const finalAmount = Number(matchedOrder.grand_total || input.grossAmount || currentRaw.amount || 93000);
  const resolvedPlanTier: "free" | "standard" | "pro" =
    matchedOrder.plan_tier ||
    currentRaw.planTier ||
    (String(matchedOrder.product_title || "").toLowerCase().includes("pro") ? "pro" : "standard");

  const alreadyPaidAndActivated =
    matchedOrder.status === "paid" &&
    Boolean(currentRaw.verifiedViaMidtrans) &&
    Boolean(currentRaw.capiPurchaseSent) &&
    (isFroyekOrder ? Boolean(currentRaw.froyekActivated) : hasSentPaymentEmail && hasSentWelcomeEmail);

  if (alreadyPaidAndActivated) {
    return { ok: true, matchedOrderId: matchedOrder.id, alreadyActivated: true };
  }

  let estimatorSetupUrl: string | undefined;
  const newEmailLogs: LeadEmailLog[] = [];

  if (isFroyekOrder && recipientEmail && !currentRaw.froyekActivated && supabaseAdmin) {
    try {
      const activated = await activateFroyekPurchase(supabaseAdmin, {
        email: recipientEmail,
        name: buyerName,
        phone: String(matchedOrder.phone || input.customerMobile || ""),
        planId: String(currentRaw.froyekPlan || "pro"),
        amount: Number(finalAmount) || 0,
        paymentId: orderId,
        paymentProvider: "midtrans",
      });
      currentRaw.froyekActivated = true;
      currentRaw.setupUrl = activated.setupUrl;
      if (activated.setupUrl) {
        const accessMail = await sendResendEmail({
          to: recipientEmail,
          name: buyerName,
          type: "froyek_access",
          resetLink: activated.setupUrl,
          amount: finalAmount,
        });
        newEmailLogs.push({
          id: `email_${Date.now()}_froyek`,
          resendId: accessMail.emailId,
          type: "account_access",
          subject: "Akses froyek",
          to: recipientEmail,
          status: accessMail.status,
          sentAt: accessMail.sentAt,
          error: accessMail.error,
        });
      }
    } catch (activateErr) {
      console.error("froyek midtrans activation:", activateErr);
    }
  }

  if (!isFroyekOrder && recipientEmail && recipientEmail.includes("@")) {
    if (!currentRaw.subscriptionActivated && supabaseAdmin) {
      try {
        const planIdForRpc = resolvedPlanTier === "pro" ? "estimator_pro" : "estimator_standard";
        const activated = await activateFroyekPurchase(supabaseAdmin, {
          email: recipientEmail,
          name: buyerName,
          phone: String(matchedOrder.phone || input.customerMobile || ""),
          planId: planIdForRpc,
          amount: Number(finalAmount) || 0,
          paymentId: orderId,
          paymentProvider: "midtrans",
        });
        currentRaw.subscriptionActivated = true;
        if (activated.setupUrl) estimatorSetupUrl = activated.setupUrl;
      } catch (subErr) {
        console.warn("Non-fatal: estimator midtrans activateFroyekPurchase", subErr);
      }
    }

    if (!estimatorSetupUrl && supabaseAdmin) {
      const internalRandomPassword = `${randomUUID().replace(/-/g, "").slice(0, 16)}Aa1!`;
      try {
        await supabaseAdmin.auth.admin.createUser({
          email: recipientEmail,
          password: internalRandomPassword,
          email_confirm: true,
          user_metadata: {
            full_name: buyerName,
            plan_tier: resolvedPlanTier,
          },
        });
      } catch {
        // user may already exist
      }
      try {
        const { data: linkData } = await supabaseAdmin.auth.admin.generateLink({
          type: "recovery",
          email: recipientEmail,
          options: { redirectTo: "https://estimator.froyek.com/app/estimator?status=activated" },
        });
        estimatorSetupUrl = linkData?.properties?.action_link || undefined;
      } catch (linkErr) {
        console.warn("Non-fatal: could not generate Supabase activation link", linkErr);
      }
    }

    if (!hasSentPaymentEmail) {
      const methodLabel = input.paymentType
        ? `Midtrans (${input.paymentType.toUpperCase()})`
        : currentRaw.paymentMethod || "Midtrans Snap";
      const res1 = await sendResendEmail({
        to: recipientEmail,
        name: buyerName,
        type: "payment_confirmation",
        planTier: resolvedPlanTier,
        amount: finalAmount,
        paymentMethod: methodLabel,
      });
      newEmailLogs.push({
        id: `email_${Date.now()}_1`,
        resendId: res1.emailId,
        type: "payment_confirmation",
        subject: "Pembayaran Berhasil - Akun Estimator Anda Telah Aktif!",
        to: recipientEmail,
        status: res1.status,
        sentAt: res1.sentAt,
        error: res1.error,
      });
    }

    if (!hasSentWelcomeEmail) {
      const res2 = await sendResendEmail({
        to: recipientEmail,
        name: buyerName,
        type: "account_access",
        planTier: resolvedPlanTier,
        resetLink: estimatorSetupUrl,
        appUrl: "https://estimator.froyek.com/app/estimator?status=activated",
      });
      newEmailLogs.push({
        id: `email_${Date.now()}_2`,
        resendId: res2.emailId,
        type: "account_access",
        subject: "Aktivasi Akun Froyek Estimator Anda",
        to: recipientEmail,
        status: res2.status,
        sentAt: res2.sentAt,
        error: res2.error,
      });
    }
  }

  let capiSent = Boolean(currentRaw.capiPurchaseSent);
  if (!capiSent && Number(finalAmount) > 0) {
    const capiRes = await sendPurchaseCapiToAllConfiguredPixels(supabase, {
      orderId,
      amount: Number(finalAmount),
      email: recipientEmail,
      phone: String(matchedOrder.phone || input.customerMobile || ""),
      contentName: isFroyekOrder
        ? `Froyek ${String(currentRaw.froyekPlan || "pro")}`
        : `Estimator ${resolvedPlanTier.toUpperCase()}`,
      contentIds: [isFroyekOrder ? String(currentRaw.froyekPlan || "froyek") : resolvedPlanTier],
      eventSourceUrl: isFroyekOrder ? "https://froyek.com/pilih" : "https://froyek.com/checkout",
    });
    if (capiRes.sent > 0) capiSent = true;
  }

  const { accountPassword: _removedPassword, ...safeCurrentRaw } = currentRaw;
  await supabase
    .from("orders")
    .update({
      status: "paid",
      raw_payload: {
        ...safeCurrentRaw,
        status: "won",
        paidAt: currentRaw.paidAt || new Date().toISOString(),
        midtransOrderId: orderId,
        transactionId,
        paymentProvider: "midtrans",
        verifiedViaMidtrans: true,
        welcomeEmailSent: true,
        capiPurchaseSent: capiSent,
        emails: [...newEmailLogs, ...existingEmails],
      },
    })
    .eq("id", matchedOrder.id);

  if (supabaseAdmin) {
    try {
      await supabaseAdmin
        .from("planner_checkout_sessions")
        .update({ status: "paid", updated_at: new Date().toISOString() })
        .eq("provider", "midtrans")
        .eq("external_id", orderId);
    } catch {
      // non-blocking if migration not yet applied
    }
  }

  return { ok: true, matchedOrderId: matchedOrder.id, alreadyActivated: false };
}

