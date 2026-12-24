import { NextRequest, NextResponse } from "next/server";
import { PLATFORM_KEYS, type PlatformKey } from "@/lib/content-hub/schema";
import { handleOAuthCallback } from "@/lib/content-hub/socialPlatforms";
import { handleGoogleDriveOAuthCallback } from "@/lib/content-hub/googleDriveClient";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ platform: string }> },
) {
  const { platform } = await context.params;
  const origin = req.nextUrl.origin;

  if (platform !== "drive" && !PLATFORM_KEYS.includes(platform as PlatformKey)) {
    return NextResponse.redirect(
      `${origin}/admin/konten-sosmed?tab=akun&oauth_error=${encodeURIComponent("Platform tidak valid")}`,
    );
  }

  const errParam =
    req.nextUrl.searchParams.get("error_description") ||
    req.nextUrl.searchParams.get("error");
  if (errParam) {
    return NextResponse.redirect(
      `${origin}/admin/konten-sosmed?tab=akun&oauth_error=${encodeURIComponent(errParam)}`,
    );
  }

  const code = req.nextUrl.searchParams.get("code")?.trim() || "";
  const state = req.nextUrl.searchParams.get("state")?.trim() || "";
  if (!code || !state) {
    return NextResponse.redirect(
      `${origin}/admin/konten-sosmed?tab=akun&oauth_error=${encodeURIComponent("Parameter code atau state OAuth tidak lengkap")}`,
    );
  }

  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.redirect(
      `${origin}/admin/konten-sosmed?tab=akun&oauth_error=${encodeURIComponent("Supabase server client belum terkonfigurasi")}`,
    );
  }

  try {
    const connectedHandles = platform === "drive"
      ? (await handleGoogleDriveOAuthCallback({ supabase, code, stateToken: state, origin }), ["YouTube + Google Drive"])
      : (await handleOAuthCallback({
          supabase,
          platform: platform as PlatformKey,
          code,
          stateToken: state,
          origin,
        })).connectedHandles;
    return NextResponse.redirect(
      `${origin}/admin/konten-sosmed?tab=akun&connected=${encodeURIComponent(connectedHandles.join(","))}`,
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "OAuth callback gagal";
    return NextResponse.redirect(
      `${origin}/admin/konten-sosmed?tab=akun&oauth_error=${encodeURIComponent(msg)}`,
    );
  }
}
