import { NextRequest, NextResponse } from "next/server";
import { requireContentAdmin } from "@/lib/content-hub/contentAdminAuth";
import {
  FROYEK_7_ANGLES,
  parseStrictFilename,
  PLATFORM_KEYS,
  type PlatformKey,
} from "@/lib/content-hub/schema";
import { fetchApifyTrends } from "@/lib/content-hub/socialPlatforms";
import { runWithSupabaseFallback } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  const auth = await requireContentAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const body = (await req.json().catch(() => ({}))) as {
    action?: "create_manual" | "scrape_apify" | "convert_to_draft";
    platform?: PlatformKey;
    query?: string;
    angle_category?: string;
    hook_text?: string;
    format_pattern?: string;
    reference_url?: string;
    hashtags?: string[];
    researchId?: string;
  };

  const res = await runWithSupabaseFallback(auth.accessToken, async (sb) => {
    try {
      if (body.action === "create_manual") {
        const platform = body.platform && PLATFORM_KEYS.includes(body.platform) ? body.platform : "tiktok";
        if (!body.hook_text?.trim()) throw new Error("Hook teks wajib diisi.");
        const { data, error } = await sb
          .from("admin_content_research")
          .insert({
            platform,
            query_or_source: body.query?.trim() || "Manual Admin",
            angle_category: body.angle_category || FROYEK_7_ANGLES[0],
            hook_text: body.hook_text.trim(),
            format_pattern: body.format_pattern?.trim() || "Hook -> Demo UI Froyek",
            reference_url: body.reference_url?.trim() || null,
            hashtags: Array.isArray(body.hashtags) ? body.hashtags : ["#froyek", "#rabrumah"],
            status: "saved",
          })
          .select("*")
          .single();
        if (error) throw new Error(error.message);
        return { data: { item: data }, error: null };
      }

      if (body.action === "scrape_apify") {
        const platform = body.platform && PLATFORM_KEYS.includes(body.platform) ? body.platform : "tiktok";
        const out = await fetchApifyTrends({
          supabase: sb,
          query: body.query?.trim() || "#rabrumah",
          platform,
          angleCategory: body.angle_category || FROYEK_7_ANGLES[0],
        });
        return { data: out, error: null };
      }

      if (body.action === "convert_to_draft") {
        if (!body.researchId) throw new Error("researchId wajib diisi.");
        const { data: tr, error: tErr } = await sb
          .from("admin_content_research")
          .select("*")
          .eq("id", body.researchId)
          .single();
        if (tErr || !tr) throw new Error("Entri riset tidak ditemukan.");

        const { count } = await sb
          .from("admin_content_items")
          .select("*", { count: "exact", head: true });
        const nextSeq = (count || 0) + 1;
        const parsedFn = parseStrictFilename(`riset_hook_${String(nextSeq).padStart(3, "0")}_0.mp4`);

        const { data: item, error: iErr } = await sb
          .from("admin_content_items")
          .upsert(
            {
              code_slug: parsedFn.filename,
              wave_number: parsedFn.wave,
              sequence_number: nextSeq,
              clip_number: 0,
              angle_label: tr.angle_category,
              title: tr.hook_text.slice(0, 120),
              cover_headline: tr.hook_text.toUpperCase().slice(0, 40),
              cover_second: 6,
              duration_sec: 34,
              beats_json: [
                { sec: 0, text: tr.hook_text.slice(0, 48) },
                { sec: 10, text: "Solusi Terukur di Froyek" },
              ],
              platform_variants_json: {
                captions: {
                  tiktok: `${tr.hook_text} ${(tr.hashtags || []).join(" ")}`.trim(),
                  youtube: `${tr.hook_text.slice(0, 88)} #Shorts`,
                  instagram: `${tr.hook_text}\n\n${(tr.hashtags || []).join(" ")}`.trim(),
                  facebook: `${tr.hook_text} — froyek.com`,
                },
                allowDuetStitch: true,
                igShareToFeed: true,
                ytNotForKids: true,
              },
              status: "draft",
              updated_at: new Date().toISOString(),
            },
            { onConflict: "code_slug" },
          )
          .select("*")
          .single();
        if (iErr) throw new Error(iErr.message);

        await sb
          .from("admin_content_research")
          .update({ status: "converted_to_draft" })
          .eq("id", tr.id);

        return { data: { item }, error: null };
      }

      throw new Error("Aksi riset tidak dikenali.");
    } catch (err) {
      return { data: null, error: err instanceof Error ? err : new Error("Gagal proses riset.") };
    }
  });

  if (res.error || !res.data) {
    return NextResponse.json(
      { ok: false, error: res.error?.message || "Gagal memperbarui riset." },
      { status: 400 },
    );
  }
  return NextResponse.json({ ok: true, ...res.data });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireContentAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  const id = req.nextUrl.searchParams.get("id")?.trim();
  if (!id) {
    return NextResponse.json({ ok: false, error: "id wajib diisi." }, { status: 400 });
  }
  const res = await runWithSupabaseFallback(auth.accessToken, async (sb) =>
    sb.from("admin_content_research").delete().eq("id", id),
  );
  if (res.error) {
    return NextResponse.json({ ok: false, error: res.error.message }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}

