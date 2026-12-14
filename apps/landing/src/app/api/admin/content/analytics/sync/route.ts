import { NextRequest, NextResponse } from "next/server";
import { requireContentAdmin } from "@/lib/content-hub/contentAdminAuth";
import { syncPublishedAnalytics } from "@/lib/content-hub/socialPlatforms";
import { runWithSupabaseFallback } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  const auth = await requireContentAdmin(req, { allowCronOrWorker: true });
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const res = await runWithSupabaseFallback(auth.accessToken, async (sb) => {
    try {
      const out = await syncPublishedAnalytics({ supabase: sb });
      return { data: out, error: null };
    } catch (err) {
      return { data: null, error: err instanceof Error ? err : new Error("Gagal sync analitik.") };
    }
  });

  if (res.error || !res.data) {
    return NextResponse.json(
      { ok: false, error: res.error?.message || "Gagal sinkronisasi analitik." },
      { status: 500 },
    );
  }
  return NextResponse.json({ ok: true, ...res.data });
}

