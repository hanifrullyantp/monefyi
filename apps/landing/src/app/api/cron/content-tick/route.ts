import { NextRequest, NextResponse } from "next/server";
import { requireContentAdmin } from "@/lib/content-hub/contentAdminAuth";
import { syncDriveInbox, withDriveCredentialFallback } from "@/lib/content-hub/googleDriveClient";
import { autoPlanWibSchedule, runDueQueueTick } from "@/lib/content-hub/socialPlatforms";
import { DAILY_WIB_SLOTS } from "@/lib/content-hub/schema";
import { runWithSupabaseFallback } from "@/lib/supabase/server";

async function handleTick(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const isConfiguredCron = Boolean(cronSecret && req.headers.get("authorization") === `Bearer ${cronSecret}`);
  const legacyInternalAuth = isConfiguredCron ? null : await requireContentAdmin(req, { allowCronOrWorker: true });
  if (!isConfiguredCron && !legacyInternalAuth?.ok) {
    return NextResponse.json({ ok: false, error: "Bearer CRON_SECRET tidak valid." }, { status: 401 });
  }

  const origin = req.nextUrl.origin;

  const res = await runWithSupabaseFallback(
    legacyInternalAuth?.ok ? legacyInternalAuth.accessToken : null,
    async (sb) => {
      const { data: settings } = await sb
      .from("admin_content_settings")
      .select("*")
      .eq("id", "default")
      .maybeSingle();

    let driveSync: Record<string, unknown> | null = null;
    let autoSchedule: Record<string, unknown> | null = null;
    const pollMinutes = Math.max(1, Number(settings?.drive_poll_interval_min) || 5);
    const lastSync = settings?.drive_last_synced_at ? new Date(settings.drive_last_synced_at).getTime() : 0;
    const pollDue = Date.now() - lastSync >= pollMinutes * 60_000;
      if (settings?.drive_root_folder_id && pollDue) {
        try {
          driveSync = (await withDriveCredentialFallback({
            supabase: sb,
            run: (driveToken) => syncDriveInbox({
              supabase: sb,
              driveToken,
              rootFolderId: settings.drive_root_folder_id,
            }),
          })) as unknown as Record<string, unknown>;
      } catch (err) {
        driveSync = {
          ok: false,
            error: err instanceof Error ? err.message : "Sync Drive gagal",
          };
      }
    } else if (settings?.drive_root_folder_id) {
      driveSync = { ok: true, skipped: true, reason: "poll_interval_not_elapsed", pollIntervalMin: pollMinutes };
    }

    const importedVideos = Number(driveSync?.imported) || 0;
    if (settings?.queue_paused === false) {
      try {
        const schedule = await autoPlanWibSchedule({
          supabase: sb,
          slots: DAILY_WIB_SLOTS,
        });
        autoSchedule = {
          ok: true,
          importedVideos,
          ...schedule,
        };
      } catch (err) {
        autoSchedule = {
          ok: false,
          importedVideos,
          error: err instanceof Error ? err.message : "Auto-schedule konten gagal",
        };
      }
    }

    const queueTick = await runDueQueueTick({ supabase: sb, origin });
    return { data: { driveSync, autoSchedule, queueTick }, error: null };
    },
  );

  if (res.error || !res.data) {
    return NextResponse.json(
      { ok: false, error: res.error?.message || "Tick scheduler gagal." },
      { status: 500 },
    );
  }
  return NextResponse.json({ ok: true, ...res.data });
}

export async function GET(req: NextRequest) {
  return handleTick(req);
}

export async function POST(req: NextRequest) {
  return handleTick(req);
}
