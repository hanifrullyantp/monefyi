import { NextRequest, NextResponse } from "next/server";
import {
  checkMidtransHealth,
  getCachedMidtransHealth,
  inferMidtransIsProduction,
  isMidtransHealthCacheFresh,
  maskMidtransKeyHint,
  saveMidtransConfig,
  sendMidtransAlert,
} from "@/lib/services/midtransHealthService";
import { requireEngineAuth } from "@/lib/auth/adminGuard";
import { extractBearerToken } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireEngineAuth(req, { allowCron: true });
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { searchParams } = new URL(req.url);
    const forceCheck = searchParams.get("check") === "1";
    const token = extractBearerToken(req);

    if (forceCheck) {
      const result = await checkMidtransHealth({
        accessToken: token,
        triggerAlertOnFail: false,
      });
      return NextResponse.json(result);
    }

    const cached = getCachedMidtransHealth();
    if (!token && isMidtransHealthCacheFresh(60_000) && cached.status === "healthy") {
      return NextResponse.json(cached);
    }

    const current = await checkMidtransHealth({
      accessToken: token,
      triggerAlertOnFail: false,
    });
    return NextResponse.json(current);
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || "Internal server error" },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireEngineAuth(req);
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, message: auth.error, error: auth.error },
      { status: auth.status },
    );
  }

  try {
    const token = extractBearerToken(req);
    const body = await req.json().catch(() => ({}));
    const { serverKey, clientKey, merchantId, isProduction, sendTestAlert, testOnly } = body;

    if (sendTestAlert) {
      const res = await sendMidtransAlert({
        status: 401,
        reason: "Ini adalah pengujian manual dari tombol 'Test Kirim Alert Midtrans' di Admin Dashboard.",
        context: "Pengujian jalur alert darurat Midtrans Froyek",
        forceSend: true,
        accessToken: token,
      });
      return NextResponse.json({
        ok: res.sent,
        message: res.reason,
      });
    }

    if (!serverKey || typeof serverKey !== "string" || !serverKey.trim()) {
      return NextResponse.json(
        { ok: false, message: "Server Key Midtrans wajib diisi." },
        { status: 400 },
      );
    }

    const cleanServerKey = serverKey.trim();
    const cleanClientKey = String(clientKey || "").trim();
    const cleanMerchantId = String(merchantId || "").trim();
    const resolvedIsProd = inferMidtransIsProduction(cleanServerKey, cleanClientKey, isProduction);

    if (testOnly) {
      const testResult = await checkMidtransHealth({
        customServerKey: cleanServerKey,
        customClientKey: cleanClientKey,
        customMerchantId: cleanMerchantId,
        customIsProduction: resolvedIsProd,
        triggerAlertOnFail: false,
      });
      return NextResponse.json(testResult);
    }

    if (!cleanClientKey) {
      return NextResponse.json(
        { ok: false, message: "Client Key Midtrans wajib diisi agar popup Snap.js dapat tampil di halaman checkout." },
        { status: 400 },
      );
    }

    const testResult = await checkMidtransHealth({
      customServerKey: cleanServerKey,
      customClientKey: cleanClientKey,
      customMerchantId: cleanMerchantId,
      customIsProduction: resolvedIsProd,
      triggerAlertOnFail: false,
    });

    if (!testResult.ok) {
      const status = testResult.status === "unauthorized" ? 400 : 502;
      return NextResponse.json(
        {
          ok: false,
          status: testResult.status,
          message: testResult.message || "Gagal memverifikasi Server Key Midtrans.",
        },
        { status },
      );
    }

    const saveRes = await saveMidtransConfig(
      {
        serverKey: cleanServerKey,
        clientKey: cleanClientKey,
        merchantId: cleanMerchantId,
        isProduction: resolvedIsProd,
      },
      token,
      {
        ...testResult,
        source: "database",
        serverKeyHint: maskMidtransKeyHint(cleanServerKey),
        clientKey: cleanClientKey,
        merchantId: cleanMerchantId,
      },
    );

    if (!saveRes.ok) {
      return NextResponse.json(
        { ok: false, message: saveRes.message },
        { status: 500 },
      );
    }

    return NextResponse.json({
      ok: true,
      message: `Kredensial Midtrans (${resolvedIsProd ? "Production" : "Sandbox"}) berhasil disimpan dan aktif!`,
      health: {
        ...testResult,
        source: "database",
        serverKeyHint: maskMidtransKeyHint(cleanServerKey),
        clientKey: cleanClientKey,
        merchantId: cleanMerchantId,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || "Gagal memproses konfigurasi Midtrans" },
      { status: 500 },
    );
  }
}

