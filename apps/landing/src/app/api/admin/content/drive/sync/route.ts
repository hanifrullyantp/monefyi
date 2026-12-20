import { NextRequest, NextResponse } from "next/server";
import { requireContentAdmin } from "@/lib/content-hub/contentAdminAuth";
import {
  fetchDriveAccessToken,
  parseServiceAccountCredentials,
  syncDriveInbox,
} from "@/lib/content-hub/googleDriveClient";
import { normalizeDriveFolderId } from "@/lib/content-hub/schema";
import { readVaultPlaintext } from "@/lib/content-hub/vaultCrypto";
import { runWithSupabaseFallback } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  const auth = await requireContentAdmin(req, { allowCronOrWorker: true });
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const body = (await req.json().catch(() => ({}))) as {
    rootFolderId?: string;
  };

  const res = await runWithSupabaseFallback(auth.accessToken, async (sb) => {
    const { data: settings } = await sb
      .from("admin_content_settings")
      .select("*")
      .eq("id", "default")
      .maybeSingle();

    const rootFolderId = normalizeDriveFolderId(
      body.rootFolderId || settings?.drive_root_folder_id || process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID || "",
    );

    if (!rootFolderId) {
      return {
        data: null,
        error: new Error(
          "Root Folder ID Google Drive belum diisi. Isi Folder ID di pengaturan Drive terlebih dahulu.",
        ),
      };
    }

    const saJson = await readVaultPlaintext(sb, "gdrive_service_account_json");
    if (!saJson) {
      return {
        data: null,
        error: new Error(
          "Service Account JSON Google Drive belum tersimpan di Server Vault (Tab Akun & Otomasi).",
        ),
      };
    }

    const creds = parseServiceAccountCredentials(saJson);
    const driveToken = await fetchDriveAccessToken(creds);
    const summary = await syncDriveInbox({
      supabase: sb,
      driveToken,
      rootFolderId,
    });

    return { data: summary, error: null };
  });

  if (res.error || !res.data) {
    const msg = res.error?.message || "Gagal sinkronisasi Google Drive.";
    const status = msg.includes("belum") ? 400 : 500;
    return NextResponse.json({ ok: false, error: msg }, { status });
  }

  return NextResponse.json(res.data);
}

