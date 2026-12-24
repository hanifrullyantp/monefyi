import { NextRequest, NextResponse } from "next/server";
import { requireContentAdmin } from "@/lib/content-hub/contentAdminAuth";
import { PLATFORM_KEYS, type PlatformKey } from "@/lib/content-hub/schema";
import { buildOAuthAuthorizeUrl } from "@/lib/content-hub/socialPlatforms";
import { buildGoogleDriveOAuthAuthorizeUrl } from "@/lib/content-hub/googleDriveClient";
import { runWithSupabaseFallback } from "@/lib/supabase/server";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ platform: string }> },
) {
  const auth = await requireContentAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const { platform } = await context.params;
  if (platform !== "drive" && !PLATFORM_KEYS.includes(platform as PlatformKey)) {
    return NextResponse.json({ ok: false, error: "Platform tidak dikenali." }, { status: 400 });
  }

  const origin = req.nextUrl.origin;
  const res = await runWithSupabaseFallback(auth.accessToken, async (sb) => {
    try {
      const authorizeUrl = platform === "drive"
        ? await buildGoogleDriveOAuthAuthorizeUrl({ supabase: sb, origin })
        : (await buildOAuthAuthorizeUrl({ supabase: sb, platform: platform as PlatformKey, origin })).authorizeUrl;
      return { data: { authorizeUrl }, error: null };
    } catch (err) {
      return { data: null, error: err instanceof Error ? err : new Error("Gagal memulai OAuth.") };
    }
  });

  if (res.error || !res.data) {
    return NextResponse.json(
      { ok: false, error: res.error?.message || "Gagal memulai OAuth." },
      { status: 400 },
    );
  }

  return NextResponse.json({ ok: true, authorizeUrl: res.data.authorizeUrl });
}
