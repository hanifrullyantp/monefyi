import { NextRequest, NextResponse } from "next/server";
import { requireContentAdmin } from "@/lib/content-hub/contentAdminAuth";
import {
  fetchDriveAccessToken,
  fetchDriveMediaResponse,
  parseServiceAccountCredentials,
} from "@/lib/content-hub/googleDriveClient";
import { checkAdminPreviewFileAccess } from "@/lib/content-hub/previewAccess";
import { readVaultPlaintext, verifySignedToken } from "@/lib/content-hub/vaultCrypto";
import { runWithSupabaseFallback } from "@/lib/supabase/server";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ fileId: string }> },
) {
  const { fileId } = await context.params;
  if (!fileId) {
    return NextResponse.json({ ok: false, error: "File ID wajib diisi." }, { status: 400 });
  }

  const queryToken = req.nextUrl.searchParams.get("token")?.trim() || "";
  const verifiedPreview = queryToken
    ? verifySignedToken<{ kind?: string }>(queryToken)
    : null;
  const usingPreviewToken = Boolean(
    verifiedPreview && verifiedPreview.kind === "admin_video_preview",
  );

  let accessToken: string | null = null;
  if (!usingPreviewToken) {
    const auth = await requireContentAdmin(req);
    if (!auth.ok) {
      return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
    }
    accessToken = auth.accessToken;
  }

  if (usingPreviewToken) {
    const accessRes = await runWithSupabaseFallback(accessToken, (sb) =>
      checkAdminPreviewFileAccess(sb, fileId),
    );
    if (accessRes.error) {
      return NextResponse.json(
        {
          ok: false,
          error: accessRes.error?.message || "Gagal memverifikasi akses file video.",
        },
        { status: 500 },
      );
    }
    if (!accessRes.data) {
      return NextResponse.json(
        { ok: false, error: "Gagal memverifikasi akses file video." },
        { status: 500 },
      );
    }
    if (!accessRes.data.ok) {
      return NextResponse.json(
        { ok: false, error: accessRes.data.error },
        { status: accessRes.data.status },
      );
    }
  }

  const res = await runWithSupabaseFallback(accessToken, async (sb) => {
    try {
      const saJson = await readVaultPlaintext(sb, "gdrive_service_account_json");
      if (!saJson) {
        return {
          data: null,
          error: new Error("Service Account JSON Google Drive belum tersedia."),
        };
      }
      const creds = parseServiceAccountCredentials(saJson);
      const driveToken = await fetchDriveAccessToken(creds);
      const rangeHeader = req.headers.get("range");
      const mediaRes = await fetchDriveMediaResponse(driveToken, fileId, rangeHeader);
      return { data: mediaRes, error: null };
    } catch (err) {
      return {
        data: null,
        error: err instanceof Error ? err : new Error("Gagal stream video."),
      };
    }
  });

  if (res.error || !res.data) {
    return NextResponse.json(
      { ok: false, error: res.error?.message || "Gagal stream video." },
      { status: 500 },
    );
  }

  const upstream = res.data;
  if (!upstream.ok && upstream.status !== 206) {
    return NextResponse.json(
      { ok: false, error: `Google Drive stream error (${upstream.status})` },
      { status: upstream.status },
    );
  }

  const headers = new Headers();
  headers.set("Content-Type", upstream.headers.get("content-type") || "video/mp4");
  const contentLength = upstream.headers.get("content-length");
  const contentRange = upstream.headers.get("content-range");
  if (contentLength) headers.set("Content-Length", contentLength);
  if (contentRange) headers.set("Content-Range", contentRange);
  headers.set("Accept-Ranges", "bytes");
  headers.set("Cache-Control", "private, max-age=300");

  return new NextResponse(upstream.body, {
    status: upstream.status,
    headers,
  });
}

