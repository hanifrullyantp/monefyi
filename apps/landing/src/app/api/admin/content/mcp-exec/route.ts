import { NextRequest, NextResponse } from "next/server";
import { requireContentAdmin } from "@/lib/content-hub/contentAdminAuth";
import {
  fetchDriveAccessToken,
  parseServiceAccountCredentials,
  syncDriveInbox,
} from "@/lib/content-hub/googleDriveClient";
import {
  DAILY_WIB_SLOTS,
  detectOverclaims,
  FROYEK_7_ANGLES,
  getJakartaTodayStr,
  PLATFORM_KEYS,
  type PlatformKey,
} from "@/lib/content-hub/schema";
import {
  autoFillWibSchedule,
  executePublishJob,
  fetchApifyTrends,
  syncPublishedAnalytics,
} from "@/lib/content-hub/socialPlatforms";
import { readVaultPlaintext } from "@/lib/content-hub/vaultCrypto";
import { runWithSupabaseFallback } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  const auth = await requireContentAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const body = (await req.json().catch(() => ({}))) as {
    tool?: string;
    args?: Record<string, unknown>;
  };
  const toolName = String(body.tool || "").trim();
  const args = body.args && typeof body.args === "object" ? body.args : {};
  const origin = req.nextUrl.origin;

  const startedAt = Date.now();
  const res = await runWithSupabaseFallback(auth.accessToken, async (sb) => {
    try {
      if (toolName === "content_sync_google_drive") {
        const { data: settings } = await sb
          .from("admin_content_settings")
          .select("drive_root_folder_id")
          .eq("id", "default")
          .maybeSingle();
        const rootFolderId = String(
          args.driveFolderId || settings?.drive_root_folder_id || "",
        ).trim();
        if (!rootFolderId) throw new Error("driveFolderId belum dikonfigurasi.");
        const saJson = await readVaultPlaintext(sb, "gdrive_service_account_json");
        if (!saJson) throw new Error("Service Account JSON belum tersimpan di Vault.");
        const driveToken = await fetchDriveAccessToken(parseServiceAccountCredentials(saJson));
        const out = await syncDriveInbox({ supabase: sb, driveToken, rootFolderId });
        return { data: out, error: null };
      }

      if (toolName === "content_research_trends") {
        const query = String(args.query || "#rabrumah");
        const platforms = Array.isArray(args.platforms)
          ? (args.platforms as PlatformKey[]).filter((p) => PLATFORM_KEYS.includes(p))
          : ["tiktok" as PlatformKey];
        const out = await fetchApifyTrends({
          supabase: sb,
          query,
          platform: platforms[0] || "tiktok",
          angleCategory: FROYEK_7_ANGLES[0],
        });
        return { data: { ok: true, ...out, ai_tokens_used: 0 }, error: null };
      }

      if (toolName === "content_modify_and_validate") {
        const code = String(args.code || "").trim();
        if (!code) throw new Error("args.code (nama file video) wajib diisi.");
        const { data: item, error } = await sb
          .from("admin_content_items")
          .select("*")
          .eq("code_slug", code)
          .maybeSingle();
        if (error || !item) throw new Error(`Item "${code}" tidak ditemukan di database.`);
        const caps = Object.values(item.platform_variants_json?.captions || {}).join(" ");
        const hits = detectOverclaims(`${item.title} ${caps}`);
        return {
          data: {
            ok: hits.length === 0,
            code_slug: item.code_slug,
            safe_zone_4_5: item.audit_safe_zone_ok,
            overclaim_hits: hits.map((h) => h.bad),
            status: hits.length === 0 ? "READY" : "NEEDS_FIX",
          },
          error: null,
        };
      }

      if (toolName === "content_schedule_batch") {
        const date = String(args.date || getJakartaTodayStr());
        const slots = Array.isArray(args.slots) ? args.slots.map(String) : [...DAILY_WIB_SLOTS];
        const out = await autoFillWibSchedule({
          supabase: sb,
          dates: [date],
          platforms: [...PLATFORM_KEYS],
          slots,
        });
        return { data: { ok: true, ...out, timezone: "Asia/Jakarta" }, error: null };
      }

      if (toolName === "content_publish_now") {
        const publishId = String(args.publishId || "").trim();
        if (!publishId) throw new Error("args.publishId wajib diisi.");
        const out = await executePublishJob({ supabase: sb, publishId, origin });
        return { data: out, error: null };
      }

      if (toolName === "content_sync_analytics") {
        const out = await syncPublishedAnalytics({ supabase: sb });
        return { data: { ok: true, ...out }, error: null };
      }

      throw new Error(`Tool MCP "${toolName}" tidak dikenal.`);
    } catch (err) {
      return { data: null, error: err instanceof Error ? err : new Error("Gagal menjalankan tool.") };
    }
  });

  const latencyMs = Date.now() - startedAt;
  if (res.error || !res.data) {
    return NextResponse.json(
      { ok: false, latencyMs, error: res.error?.message || "Eksekusi MCP gagal." },
      { status: 400 },
    );
  }
  return NextResponse.json({ ok: true, tool: toolName, latencyMs, result: res.data });
}

