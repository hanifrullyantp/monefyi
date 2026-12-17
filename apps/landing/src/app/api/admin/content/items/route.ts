import { NextRequest, NextResponse } from "next/server";
import { requireContentAdmin } from "@/lib/content-hub/contentAdminAuth";
import {
  autoFixOverclaims,
  detectOverclaims,
  FROYEK_7_ANGLES,
  parseStrictFilename,
  validateSidecarJsonText,
  type PlatformKey,
} from "@/lib/content-hub/schema";
import { runWithSupabaseFallback } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  const auth = await requireContentAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const body = (await req.json().catch(() => ({}))) as {
    action?: "import_sidecar" | "batch_ingest";
    sidecarJsonText?: string;
    filenames?: string[];
    angle?: string;
  };

  const res = await runWithSupabaseFallback(auth.accessToken, async (sb) => {
    if (body.action === "import_sidecar") {
      const check = validateSidecarJsonText(body.sidecarJsonText || "");
      if (!check.ok) {
        return { data: null, error: new Error(check.errors.join(" | ")) };
      }
      const d = check.data;
      const fnInfo = parseStrictFilename(d.filename);

      const { data, error } = await sb
        .from("admin_content_items")
        .upsert(
          {
            code_slug: d.filename,
            sidecar_schema_version: d.schema_version,
            wave_number: d.wave,
            sequence_number: fnInfo.urutanVideo,
            clip_number: fnInfo.urutanKlip,
            angle_label: d.angle,
            title: d.title,
            cover_headline: d.cover_headline,
            cover_second: Math.round(d.cover_second),
            duration_sec: Math.round(d.duration_sec),
            ui_card_metric: d.ui_card_metric || null,
            ui_card_sub: d.ui_card_sub || null,
            preferred_slot_wib: d.preferred_slot_wib,
            beats_json: d.beats,
            audit_safe_zone_ok: true,
            audit_no_overclaim_ok: true,
            platform_variants_json: {
              captions: d.captions,
              allowDuetStitch: true,
              igShareToFeed: true,
              ytNotForKids: true,
            },
            validation_errors: [],
            status: "ready",
            updated_at: new Date().toISOString(),
          },
          { onConflict: "code_slug" },
        )
        .select("*")
        .single();
      return { data: { item: data, warnings: check.warnings }, error };
    }

    if (body.action === "batch_ingest") {
      const list = Array.isArray(body.filenames)
        ? body.filenames.map((s) => String(s).trim()).filter(Boolean)
        : [];
      if (list.length === 0) {
        return { data: null, error: new Error("Daftar nama file masih kosong.") };
      }

      const angle = body.angle || FROYEK_7_ANGLES[0];
      const rows = list.map((raw) => {
        const fn = parseStrictFilename(raw);
        return {
          code_slug: fn.filename,
          wave_number: fn.wave,
          sequence_number: fn.urutanVideo,
          clip_number: fn.urutanKlip,
          angle_label: angle,
          title: fn.judul,
          cover_headline: fn.judul.toUpperCase().slice(0, 40),
          cover_second: 6,
          duration_sec: 34,
          preferred_slot_wib: "11:30",
          beats_json: [
            { sec: 0, text: fn.judul.slice(0, 36) },
            { sec: 12, text: "Kelola Rapi di Froyek" },
          ],
          platform_variants_json: {
            captions: {
              tiktok: `${fn.judul} #froyek #kontraktorindonesia #rabrumah`,
              youtube: `${fn.judul.slice(0, 90)} #Shorts`,
              instagram: `${fn.judul}\n\n#froyek #proyekbangunan`,
              facebook: `${fn.judul} — froyek.com`,
            },
            allowDuetStitch: true,
            igShareToFeed: true,
            ytNotForKids: true,
          },
          audit_safe_zone_ok: true,
          audit_no_overclaim_ok: true,
          validation_errors: fn.validPattern
            ? []
            : ["Format nama dinormalisasi otomatis; lengkapi file .mp4 di Drive."],
          status: "draft",
          updated_at: new Date().toISOString(),
        };
      });

      const { data, error } = await sb
        .from("admin_content_items")
        .upsert(rows, { onConflict: "code_slug" })
        .select("*");
      return { data: { items: data || [] }, error };
    }

    return { data: null, error: new Error("Aksi item tidak dikenali.") };
  });

  if (res.error || !res.data) {
    return NextResponse.json(
      { ok: false, error: res.error?.message || "Gagal menyimpan konten." },
      { status: 400 },
    );
  }
  return NextResponse.json({ ok: true, ...res.data });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireContentAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const body = (await req.json().catch(() => ({}))) as {
    id?: string;
    title?: string;
    angle_label?: string;
    cover_headline?: string;
    cover_second?: number;
    preferred_slot_wib?: string;
    captions?: Partial<Record<PlatformKey, string>>;
    autoFixOverclaim?: boolean;
    status?: string;
  };

  if (!body.id) {
    return NextResponse.json({ ok: false, error: "id item wajib diisi." }, { status: 400 });
  }

  const res = await runWithSupabaseFallback(auth.accessToken, async (sb) => {
    const { data: current, error: curErr } = await sb
      .from("admin_content_items")
      .select("*")
      .eq("id", body.id)
      .single();
    if (curErr || !current) return { data: null, error: curErr || new Error("Item tidak ditemukan.") };

    const nextVariants = { ...(current.platform_variants_json || {}) };
    const nextCaptions: Record<string, string> = {
      ...((nextVariants.captions || {}) as Record<string, string>),
      ...((body.captions || {}) as Record<string, string>),
    };

    if (body.autoFixOverclaim) {
      for (const k of Object.keys(nextCaptions)) {
        nextCaptions[k] = autoFixOverclaims(nextCaptions[k] || "");
      }
    }
    nextVariants.captions = nextCaptions;

    const nextTitle = body.title !== undefined ? body.title.trim() : current.title;
    const checkAll = `${nextTitle} ${body.cover_headline ?? current.cover_headline ?? ""} ${Object.values(nextCaptions).join(" ")}`;
    const hits = detectOverclaims(checkAll);
    const noOverclaim = hits.length === 0;

    const patch: Record<string, unknown> = {
      title: nextTitle,
      angle_label: body.angle_label ?? current.angle_label,
      cover_headline: body.cover_headline ?? current.cover_headline,
      cover_second:
        typeof body.cover_second === "number" ? Math.max(0, Math.round(body.cover_second)) : current.cover_second,
      preferred_slot_wib: body.preferred_slot_wib ?? current.preferred_slot_wib,
      platform_variants_json: nextVariants,
      audit_no_overclaim_ok: noOverclaim,
      validation_errors: noOverclaim
        ? []
        : hits.map((h) => `Anti-Overclaim: "${h.bad}" -> saran "${h.fix}"`),
      updated_at: new Date().toISOString(),
    };

    if (body.status && noOverclaim) {
      patch.status = body.status;
    } else if (!noOverclaim) {
      patch.status = "draft";
    } else if (body.autoFixOverclaim && current.status === "draft") {
      patch.status = "ready";
    }

    return sb
      .from("admin_content_items")
      .update(patch)
      .eq("id", body.id)
      .select("*")
      .single();
  });

  if (res.error || !res.data) {
    return NextResponse.json(
      { ok: false, error: res.error?.message || "Gagal memperbarui item." },
      { status: 400 },
    );
  }
  return NextResponse.json({ ok: true, item: res.data });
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
    sb.from("admin_content_items").delete().eq("id", id),
  );
  if (res.error) {
    return NextResponse.json({ ok: false, error: res.error.message }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
