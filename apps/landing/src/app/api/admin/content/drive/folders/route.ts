import { NextRequest, NextResponse } from "next/server";
import { requireContentAdmin } from "@/lib/content-hub/contentAdminAuth";
import {
  fetchDriveAccessToken,
  parseServiceAccountCredentials,
  searchDriveFolders,
} from "@/lib/content-hub/googleDriveClient";
import { readVaultPlaintext } from "@/lib/content-hub/vaultCrypto";
import { runWithSupabaseFallback } from "@/lib/supabase/server";

export async function GET(req: NextRequest) {
  const auth = await requireContentAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const q = req.nextUrl.searchParams.get("q") || "";

  const res = await runWithSupabaseFallback(auth.accessToken, async (sb) => {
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
    const folders = await searchDriveFolders(driveToken, q);
    return { data: { ok: true, folders }, error: null };
  });

  if (res.error || !res.data) {
    const msg = res.error?.message || "Gagal mencari folder Google Drive.";
    const status = msg.includes("belum") ? 400 : 500;
    return NextResponse.json({ ok: false, error: msg }, { status });
  }

  return NextResponse.json(res.data);
}
