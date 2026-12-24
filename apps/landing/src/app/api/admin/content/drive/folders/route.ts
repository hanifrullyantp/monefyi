import { NextRequest, NextResponse } from "next/server";
import { requireContentAdmin } from "@/lib/content-hub/contentAdminAuth";
import {
  searchDriveFolders,
  withDriveCredentialFallback,
} from "@/lib/content-hub/googleDriveClient";
import { runWithSupabaseFallback } from "@/lib/supabase/server";

export async function GET(req: NextRequest) {
  const auth = await requireContentAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const q = req.nextUrl.searchParams.get("q") || "";

  const res = await runWithSupabaseFallback(auth.accessToken, async (sb) => {
    const folders = await withDriveCredentialFallback({
      supabase: sb,
      run: (driveToken) => searchDriveFolders(driveToken, q),
    });
    return { data: { ok: true, folders }, error: null };
  });

  if (res.error || !res.data) {
    const msg = res.error?.message || "Gagal mencari folder Google Drive.";
    const status = /terkunci|belum dibagikan/i.test(msg) ? 403 : msg.includes("belum") ? 400 : 500;
    return NextResponse.json({ ok: false, error: msg }, { status });
  }

  return NextResponse.json(res.data);
}
