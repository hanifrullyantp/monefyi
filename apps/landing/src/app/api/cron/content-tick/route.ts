import { NextRequest, NextResponse } from "next/server";
import { requireContentAdmin } from "@/lib/content-hub/contentAdminAuth";
import {
  fetchDriveAccessToken,
  parseServiceAccountCredentials,
  syncDriveInbox,
} from "@/lib/content-hub/googleDriveClient";
import { runDueQueueTick } from "@/lib/content-hub/socialPlatforms";
import { readVaultPlaintext } from "@/lib/content-hub/vaultCrypto";
import { runWithSupabaseFallback } from "@/lib/supabase/server";

async function handleTick(req: NextRequest) {
  const auth = await requireContentAdmin(req, { allowCronOrWorker: true });
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const origin = req.nextUrl.origin;

  const res = await runWithSupabaseFallback(auth.accessToken, async (sb) => {
    const { data: settings } = await sb
      .from("admin_content_settings")
      .select("*")
      .eq("id", "default")
      .maybeSingle();

    let driveSync: Record<string, unknown> | null = null;
    if (settings?.drive_root_folder_id) {
      const saJson = await readVaultPlaintext(sb, "gdrive_service_account_json").catch(() => null);
      if (saJson) {
        try {
          const driveToken = await fetchDriveAccessToken(parseServiceAccountCredentials(saJson));
          driveSync = (await syncDriveInbox({
            supabase: sb,
            driveToken,
            rootFolderId: settings.drive_root_folder_id,
          })) as unknown as Record<string, unknown>;
        } catch (err) {
          driveSync = {
            ok: false,
            error: err instanceof Error ? err.message : "Sync Drive gagal",
          };
        }
      }
    }

    const queueTick = await runDueQueueTick({ supabase: sb, origin });
    return { data: { driveSync, queueTick }, error: null };
  });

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

