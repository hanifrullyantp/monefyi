import { NextRequest, NextResponse } from "next/server";
import { extractBearerToken, runWithSupabaseFallback } from "@/lib/supabase/server";
import {
  getActiveMayarApiKey,
  getActiveMayarApiUrl,
} from "@/lib/services/mayarHealthService";
import { randomUUID } from "crypto";
import { mapMayarTransactionStatus } from "@/lib/crm/mayarTransactionStatus";
import { sendPurchaseCapiToAllConfiguredPixels } from "@/lib/services/metaCapiService";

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

// GET: Ambil daftar leads dari Supabase orders & memory cache
export async function GET(req: NextRequest) {
  try {
    const token = extractBearerToken(req);
    const shouldVerifyMayar = req?.nextUrl?.searchParams?.get("verifyMayar") === "true";
    const requestedLimit = Number(req?.nextUrl?.searchParams?.get("limit"));
    const orderLimit = Number.isFinite(requestedLimit)
      ? Math.min(500, Math.max(1, Math.floor(requestedLimit)))
      : 500;
    let supabase: Awaited<ReturnType<typeof runWithSupabaseFallback>>["client"] = null;
    const leadsMap: Map<string, any> = new Map();

    const mayarApiKey = await getActiveMayarApiKey(token);
    const mayarApiUrl = await getActiveMayarApiUrl(token);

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

    // 2. Query dari Supabase orders (fallback otomatis ke anon client bila service_role invalid)
    try {
      const { data: rows, error: rowsErr, client: activeClient } = await runWithSupabaseFallback(token, (sb) =>
        sb
          .from("orders")
          .select("id, email, full_name, phone, status, grand_total, product_title, created_at, raw_payload")
          .order("created_at", { ascending: false })
          .limit(orderLimit),
      );
      supabase = activeClient;
      if (rowsErr) {
        console.warn("Supabase orders query warning:", rowsErr.message);
      }

      if (activeClient && rows) {
          for (const r of rows) {
            const raw = r.raw_payload || {};
            const sid = raw.sessionId || r.id;

            // Hapus memory lead jika sessionId ini sudah ada di Supabase orders
            if (sid) {
              for (const [mk, mv] of leadsMap.entries()) {
                if (mv.sessionId === sid || mk === `mem_${sid}`) {
                  leadsMap.delete(mk);
                }
              }
            }

            const planTier = raw.planTier || (r.product_title?.includes("Free") ? "free" : r.product_title?.includes("PRO") ? "pro" : "standard");
            const isOrderFree = planTier === "free" || Number(r.grand_total || raw.amount || 0) === 0;

            let currentStatus = "new";
            if (isOrderFree) {
              // Paket Free: Dilarang keras berstatus 'won' (Deal/Paid) atau 'abandoned_checkout'
              if (
                r.status === "free_active" ||
                r.status === "paid" ||
                raw.status === "won" ||
                raw.status === "free_active" ||
                raw.checkoutStep >= 3 ||
                (r.full_name && r.full_name !== "Lead Checkout (Draft)")
              ) {
                currentStatus = "free_active";
                // Pastikan Supabase status tersimpan konsisten sebagai free_active
                if (r.status !== "free_active" && supabase) {
                  supabase.from("orders").update({ status: "free_active" }).eq("id", r.id).then();
                }
              } else {
                currentStatus = "free_draft";
              }
            } else {
              // Paket Berbayar (Standard / Pro)
              const isWon = r.status === "paid" || raw.status === "won" || raw.verifiedViaMayar === true;
              if (isWon) {
                currentStatus = "won";
                if (r.status !== "paid" && supabase) {
                  supabase.from("orders").update({ status: "paid" }).eq("id", r.id).then();
                }
              } else if (r.status === "pending" || raw.status === "pending_payment") {
                currentStatus = "pending_payment";
              } else {
                currentStatus = raw.status || (raw.checkoutStep && raw.checkoutStep >= 3 ? "abandoned_checkout" : "new");
              }
            }

            // Verifikasi real-time ke Mayar jika status masih pending_payment dan memiliki paymentId
            if (shouldVerifyMayar && mayarApiKey && raw.paymentId && currentStatus === "pending_payment") {
              try {
                const checkRes = await fetchMayarWithTimeout(`${mayarApiUrl}/hl/v2/payments/${raw.paymentId}`, {
                  headers: { Authorization: `Bearer ${mayarApiKey}` },
                });
                if (checkRes.ok) {
                  const checkJson = await checkRes.json();
                  const mayarStatus = String(checkJson?.data?.status ?? "unpaid").toLowerCase();
                  if (mayarStatus === "paid" || mayarStatus === "settled" || mayarStatus === "success") {
                    currentStatus = "won";
                    let capiSent = Boolean(raw.capiPurchaseSent);
                    const paidAmount = Number(r.grand_total || raw.amount || checkJson?.data?.amount || 0);
                    if (!capiSent && paidAmount > 0) {
                      const capiRes = await sendPurchaseCapiToAllConfiguredPixels(activeClient, {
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
                    // Update ke database Supabase
                    await activeClient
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
                      .eq("id", r.id);
                  }
                }
              } catch (chkErr) {
                console.warn(`Could not verify Mayar status for paymentId ${raw.paymentId}:`, chkErr);
              }
            }

            // Estimator in-app usage activity
            const usedEst = typeof raw.usedEstimations === "number" ? raw.usedEstimations : (isOrderFree ? 0 : 999);
            const maxEst = isOrderFree ? 3 : 999;
            const actLevel = isOrderFree
              ? (usedEst >= maxEst ? "quota_exhausted" : usedEst > 0 ? "trying" : "not_started")
              : "trying";

            // Gunakan r.id asli sebagai ID unik setiap pesanan di tabel
            leadsMap.set(r.id, {
              id: r.id,
              sessionId: sid,
              name: r.full_name || raw.name || "Anonim",
              email: r.email?.includes("@monefyi.temp") ? "" : r.email || raw.email || "",
              phone: r.phone !== "-" ? r.phone || raw.phone || "" : raw.phone || "",
              planTier,
              bumpTaken: Boolean(raw.bumpTaken),
              paymentMethod: isOrderFree ? "free" : (raw.paymentMethod || "qris"),
              amount: isOrderFree ? 0 : (r.grand_total || raw.amount || 0),
              estimatedValue: isOrderFree ? 0 : (r.grand_total || raw.amount || 0),
              paymentId: raw.paymentId || null,
              productId: raw.productId || (raw.paymentId ? "b8cd23" : null),
              paymentName: raw.paymentName || (raw.paymentId ? "Penagihan" : null),
              verifiedViaMayar: Boolean(raw.verifiedViaMayar || (r.status === "paid" && raw.paymentId)),
              capiPurchaseSent: Boolean(raw.capiPurchaseSent),
              checkoutStep: raw.checkoutStep || (currentStatus === "won" || currentStatus === "free_active" ? 5 : 3),
              status: currentStatus,
              emails: Array.isArray(raw.emails) ? raw.emails : [],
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
            });
          }
        }
      } catch (sbErr) {
        console.warn("Could not load from Supabase:", sbErr);
      }

    // 3. Sinkronisasi Mayar: lunas dan belum lunas sama-sama masuk.
    // Filter "Semua" di dashboard/CRM menampilkan semuanya. Filter bayar tetap hanya yang lunas.
    if (mayarApiKey) {
      try {
        const txList: any[] = [];
        const seenTxIds = new Set<string>();
        for (let page = 1; page <= 5; page += 1) {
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

              if (supabase && existing.id && (mapped.isPaid || existing.status !== "won")) {
                try {
                  let capiSent = Boolean(existing.raw_payload?.capiPurchaseSent || existing.capiPurchaseSent);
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
                  await supabase
                    .from("orders")
                    .update({
                      status: mapped.orderStatus,
                      grand_total: updatedLead.amount,
                      raw_payload: {
                        ...(existing.raw_payload || {}),
                        ...updatedLead,
                        status: nextStatus,
                        verifiedViaMayar: mapped.isPaid,
                        ...(mapped.isPaid ? { paidAt: existing.raw_payload?.paidAt || txCreatedAt, capiPurchaseSent: capiSent } : {}),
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

              if (supabase && txId && (mapped.isPaid || txAmount > 0)) {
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

    const leads = Array.from(leadsMap.values()).sort(
      (a, b) => new Date(b.createdAt || b.updatedAt).getTime() - new Date(a.createdAt || a.updatedAt).getTime()
    );

    return NextResponse.json({
      ok: true,
      total: leads.length,
      leads,
    });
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
    const { id, sessionId, status, notes, usedEstimations, estimatorActivity } = body;

    if (!id && !sessionId) {
      return NextResponse.json(
        { ok: false, error: "Parameter 'id' atau 'sessionId' wajib diisi" },
        { status: 400 }
      );
    }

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
                : status || "pending";

      const { data: matched, client: supabase } = await runWithSupabaseFallback(token, (sb) => {
        let query = sb.from("orders").select("id, raw_payload");
        if (id) {
          query = query.eq("id", id);
        } else if (sessionId) {
          query = query.contains("raw_payload", { sessionId });
        }
        return query.limit(1);
      });

      if (supabase && matched && matched.length > 0) {
        const row = matched[0];
        const raw = row.raw_payload || {};
        const { accountPassword: _removedRawPwd, ...safeRaw } = raw;
        await supabase
          .from("orders")
          .update({
            status: orderStatus,
            raw_payload: {
              ...safeRaw,
              ...(status ? { status } : {}),
              ...(notes !== undefined ? { notes } : {}),
              ...(usedEstimations !== undefined ? { usedEstimations } : {}),
              ...(estimatorActivity !== undefined ? { estimatorActivity } : {}),
              updatedAt: new Date().toISOString(),
            },
          })
          .eq("id", row.id);
      }
    } catch (dbErr) {
      console.warn("Could not patch Supabase orders:", dbErr);
    }

    return NextResponse.json({ ok: true, status, usedEstimations });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}


