import { NextRequest, NextResponse } from "next/server";
import { checkMayarHealth } from "@/lib/services/mayarHealthService";
import { extractBearerToken, getSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const token = extractBearerToken(req);

  const result = {
    mayar: { connected: false, name: "Mayar", message: "Memeriksa..." },
    meta: { connected: false, name: "Meta Ads", message: "Memeriksa..." },
    wa: { connected: false, name: "WhatsApp", message: "Memeriksa..." },
    ai: { connected: false, name: "AI Engine", message: "Memeriksa..." },
    timestamp: new Date().toISOString(),
  };

  const supabase = getSupabaseServerClient(token);
  let dbConfig: Record<string, any> | null = null;
  if (supabase) {
    try {
      const { data } = await supabase
        .from("winning_engine_config")
        .select("*")
        .eq("id", "default")
        .maybeSingle();
      dbConfig = data;
    } catch (e) {
      console.warn("Could not load winning_engine_config:", e);
    }
  }

  // 1. Cek Mayar (delegasi tunggal ke checkMayarHealth)
  try {
    const mayarHealth = await checkMayarHealth({
      accessToken: token,
      triggerAlertOnFail: false,
    });
    result.mayar = {
      connected: mayarHealth.ok,
      name: "Mayar",
      message: mayarHealth.ok
        ? `Terhubung (Saldo Rp ${(mayarHealth.balance || 0).toLocaleString("id-ID")})`
        : mayarHealth.message,
    };
  } catch (err: any) {
    result.mayar = { connected: false, name: "Mayar", message: err?.message || "Koneksi Gagal" };
  }

  // 2. Cek Meta Ads
  try {
    const metaToken =
      process.env.META_ACCESS_TOKEN ||
      dbConfig?.meta_access_token ||
      "";
    if (metaToken && metaToken.length > 10) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      const metaRes = await fetch(
        `https://graph.facebook.com/v20.0/me?fields=id,name&access_token=${encodeURIComponent(metaToken)}`,
        { cache: "no-store", signal: controller.signal }
      );
      clearTimeout(timeoutId);

      if (metaRes.ok) {
        const metaJson = await metaRes.json();
        result.meta = {
          connected: true,
          name: "Meta Ads",
          message: `Terhubung (${metaJson.name || "Akun Meta"})`,
        };
      } else {
        result.meta = { connected: false, name: "Meta Ads", message: "Token Expired / Tidak Valid" };
      }
    } else {
      result.meta = { connected: false, name: "Meta Ads", message: "Access Token Kosong" };
    }
  } catch (err: any) {
    result.meta = {
      connected: false,
      name: "Meta Ads",
      message: err?.name === "AbortError" ? "Timeout Meta API (> 8 detik)" : err?.message || "Koneksi Gagal",
    };
  }

  // 3. Cek WhatsApp Bot
  try {
    const waToken =
      process.env.FONNTE_TOKEN ||
      process.env.WHATSAPP_API_KEY ||
      dbConfig?.whatsapp_api_key ||
      dbConfig?.batch_diagnostics_snapshot?.whatsapp_config?.token ||
      dbConfig?.telegram_bot_token ||
      "";
    const waPhoneRaw =
      dbConfig?.whatsapp_admin_phone ||
      process.env.WHATSAPP_ADMIN_PHONE ||
      process.env.NEXT_PUBLIC_ADMIN_PHONE ||
      process.env.ADMIN_WHATSAPP_PHONE ||
      process.env.NEXT_PUBLIC_WA_NUMBER ||
      "";
    const waDigits = String(waPhoneRaw).replace(/[^0-9]/g, "");

    if (waToken && String(waToken).trim().length > 5) {
      result.wa = { connected: true, name: "WhatsApp", message: "Gateway Aktif" };
    } else if (waDigits.length >= 8) {
      result.wa = { connected: true, name: "WhatsApp", message: "Direct WA Ready" };
    } else {
      result.wa = { connected: false, name: "WhatsApp", message: "Nomor / Gateway Kosong" };
    }
  } catch (err: any) {
    result.wa = { connected: false, name: "WhatsApp", message: err?.message || "Gagal" };
  }

  // 4. Cek AI Engine (OpenRouter / Gemini / OpenAI / Anthropic / Groq)
  try {
    const aiKey =
      process.env.OPENROUTER_API_KEY ||
      process.env.GEMINI_API_KEY ||
      process.env.OPENAI_API_KEY ||
      process.env.ANTHROPIC_API_KEY ||
      process.env.GROQ_API_KEY ||
      dbConfig?.openrouter_api_key ||
      dbConfig?.gemini_api_key ||
      "";
    if (aiKey && String(aiKey).trim().length > 8) {
      const cleanAiKey = String(aiKey).trim();
      const isOR =
        cleanAiKey.startsWith("sk-or") ||
        (dbConfig?.openrouter_api_key && cleanAiKey === String(dbConfig.openrouter_api_key).trim());
      result.ai = {
        connected: true,
        name: "AI Engine",
        message: isOR ? "OpenRouter Multi-LLM Ready" : "AI Engine Ready",
      };
    } else {
      result.ai = { connected: false, name: "AI Engine", message: "API Key AI Belum Diisi" };
    }
  } catch (err: any) {
    result.ai = { connected: false, name: "AI Engine", message: err?.message || "Gagal" };
  }

  const allConnected =
    result.mayar.connected &&
    result.meta.connected &&
    result.wa.connected &&
    result.ai.connected;

  return NextResponse.json({
    ok: true,
    allConnected,
    integrations: result,
  });
}
