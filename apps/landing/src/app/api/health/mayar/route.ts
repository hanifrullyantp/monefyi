import { NextRequest, NextResponse } from "next/server";
import {
  checkMayarHealth,
  getCachedMayarHealth,
  isMayarHealthCacheFresh,
  maskMayarKeyHint,
  normalizeMayarApiUrl,
  saveMayarConfig,
  sendMayarAlert,
} from "@/lib/services/mayarHealthService";
import { requireEngineAuth } from "@/lib/auth/adminGuard";
import { extractBearerToken } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const forceCheck = searchParams.get("check") === "1";
    const testKey = searchParams.get("test_key");
    const testUrl = searchParams.get("test_url");
    const token = extractBearerToken(req);

    if (testKey) {
      const auth = await requireEngineAuth(req);
      if (!auth.ok) {
        return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
      }
      // Uji coba kunci tanpa menyimpan dan tanpa menimpa cache global
      const result = await checkMayarHealth({
        customKey: testKey,
        customUrl: testUrl || undefined,
        triggerAlertOnFail: false,
      });
      return NextResponse.json(result);
    }

    if (forceCheck) {
      const auth = await requireEngineAuth(req, { allowCron: true });
      const result = await checkMayarHealth({
        accessToken: token,
        triggerAlertOnFail: auth.ok,
      });
      return NextResponse.json(result);
    }

    // Jika cache masih fresh (< 60s), sehat, dan tidak ada bearer token baru, kembalikan cache.
    const cached = getCachedMayarHealth();
    if (!token && isMayarHealthCacheFresh(60_000) && cached.status === "healthy") {
      return NextResponse.json(cached);
    }

    const current = await checkMayarHealth({
      accessToken: token,
      triggerAlertOnFail: false,
    });
    return NextResponse.json(current);
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireEngineAuth(req);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, message: auth.error, error: auth.error }, { status: auth.status });
  }

  try {
    const token = extractBearerToken(req);
    const body = await req.json().catch(() => ({}));
    const { apiKey, apiUrl, sendTestAlert, testOnly } = body;

    // Aksi 1: Kirim Test Alert ke WhatsApp & Telegram Admin
    if (sendTestAlert) {
      const res = await sendMayarAlert({
        status: 401,
        reason: "Ini adalah pengujian manual dari tombol 'Test Kirim Alert' di Admin Dashboard.",
        context: "Pengujian integrasi jalur alert darurat Froyek",
        forceSend: true,
        accessToken: token,
      });
      return NextResponse.json({
        ok: res.sent,
        message: res.reason,
      });
    }

    if (!apiKey || typeof apiKey !== "string" || !apiKey.trim()) {
      return NextResponse.json(
        { ok: false, message: "API Key Mayar wajib diisi." },
        { status: 400 }
      );
    }

    const cleanKey = apiKey.trim();
    const cleanUrl = normalizeMayarApiUrl(apiUrl);

    // Aksi 2: Uji Kunci via POST (tanpa membocorkan API Key di query URL)
    if (testOnly) {
      const testResult = await checkMayarHealth({
        customKey: cleanKey,
        customUrl: cleanUrl,
        triggerAlertOnFail: false,
      });
      return NextResponse.json(testResult);
    }

    // Aksi 3: Verifikasi & Simpan Kunci Mayar Baru
    const testResult = await checkMayarHealth({
      customKey: cleanKey,
      customUrl: cleanUrl,
      triggerAlertOnFail: false,
    });

    if (!testResult.ok) {
      const status = testResult.status === "unauthorized" ? 400 : 502;
      return NextResponse.json(
        {
          ok: false,
          status: testResult.status,
          message:
            testResult.status === "unauthorized"
              ? "Kunci ditolak oleh Mayar API (401 Unauthorized). Pastikan API Key valid dan sesuai environment (Production / Sandbox)."
              : testResult.message || "Gagal memverifikasi API Key ke server Mayar.",
        },
        { status }
      );
    }

    // Simpan permanen ke Supabase
    const saveRes = await saveMayarConfig(cleanKey, cleanUrl, token, {
      ...testResult,
      source: "database",
      keyHint: maskMayarKeyHint(cleanKey),
    });
    if (!saveRes.ok) {
      return NextResponse.json(
        { ok: false, message: saveRes.message },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      message: "API Key Mayar berhasil disimpan dan terverifikasi aktif!",
      health: {
        ...testResult,
        source: "database",
        keyHint: maskMayarKeyHint(cleanKey),
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || "Gagal memproses konfigurasi Mayar" },
      { status: 500 }
    );
  }
}
