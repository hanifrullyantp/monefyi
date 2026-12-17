import { NextRequest, NextResponse } from "next/server";
import {
  fetchDriveAccessToken,
  fetchDriveMediaResponse,
  parseServiceAccountCredentials,
} from "@/lib/content-hub/googleDriveClient";
import { readVaultPlaintext, verifySignedToken } from "@/lib/content-hub/vaultCrypto";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token")?.trim() || "";
  const verified = verifySignedToken<{ fileId?: string; kind?: string }>(token);
  if (!verified || verified.kind !== "ig_stream" || !verified.fileId) {
    return NextResponse.json({ ok: false, error: "Token stream tidak valid atau kedaluwarsa." }, { status: 401 });
  }

  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: "Supabase belum terkonfigurasi." }, { status: 500 });
  }

  const saJson = await readVaultPlaintext(supabase, "gdrive_service_account_json");
  if (!saJson) {
    return NextResponse.json({ ok: false, error: "Service Account Google Drive belum tersedia." }, { status: 500 });
  }

  const creds = parseServiceAccountCredentials(saJson);
  const driveToken = await fetchDriveAccessToken(creds);
  const upstream = await fetchDriveMediaResponse(
    driveToken,
    verified.fileId,
    req.headers.get("range"),
  );

  const headers = new Headers();
  headers.set("Content-Type", upstream.headers.get("content-type") || "video/mp4");
  const contentLength = upstream.headers.get("content-length");
  const contentRange = upstream.headers.get("content-range");
  if (contentLength) headers.set("Content-Length", contentLength);
  if (contentRange) headers.set("Content-Range", contentRange);
  headers.set("Accept-Ranges", "bytes");

  return new NextResponse(upstream.body, {
    status: upstream.status,
    headers,
  });
}

