import { NextRequest, NextResponse } from "next/server";
import { requireContentAdmin } from "@/lib/content-hub/contentAdminAuth";
import {
  computePublishIdempotencyKey,
  DAILY_WIB_SLOTS,
  PLATFORM_KEYS,
  type PlatformKey,
} from "@/lib/content-hub/schema";
import {
  autoFillWibSchedule,
  autoPlanWibSchedule,
  executePublishJob,
} from "@/lib/content-hub/socialPlatforms";
import { runWithSupabaseFallback } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  const auth = await requireContentAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const body = (await req.json().catch(() => ({}))) as {
    action?: "assign_slot" | "auto_fill" | "auto_plan" | "publish_now" | "retry_failed";
    contentId?: string;
    date?: string;
    dates?: string[];
    slotWib?: string;
    platforms?: PlatformKey[];
    publishId?: string;
  };

  const origin = req.nextUrl.origin;

  const res = await runWithSupabaseFallback(auth.accessToken, async (sb) => {
    try {
      if (body.action === "assign_slot") {
        if (!body.contentId || !body.date || !body.slotWib) {
          throw new Error("contentId, date, dan slotWib wajib diisi.");
        }
        const platforms = (body.platforms?.length ? body.platforms : PLATFORM_KEYS).filter((p) =>
          PLATFORM_KEYS.includes(p),
        );

        const [{ data: item }, { data: accounts }] = await Promise.all([
          sb.from("admin_content_items").select("*").eq("id", body.contentId).single(),
          sb.from("admin_content_accounts").select("id, platform, auth_mode, connection_status"),
        ]);
        if (!item) throw new Error("Video konten tidak ditemukan.");
        if (!item.audit_no_overclaim_ok) {
          throw new Error("Video masih tertahan guardrail Anti-Overclaim. Perbaiki caption dahulu.");
        }

        const accByPlat = new Map<string, any>();
        for (const a of accounts || []) {
          if (!accByPlat.has(a.platform) || a.connection_status === "connected") {
            accByPlat.set(a.platform, a);
          }
        }

        const rows = platforms.map((platform) => {
          const acc = accByPlat.get(platform);
          return {
            content_id: item.id,
            account_id: acc?.id || null,
            platform,
            publish_mode: acc?.auth_mode === "studio_session" ? "studio_session" : "official_api",
            scheduled_date: body.date!,
            slot_wib: body.slotWib!,
            status: "queued",
            idempotency_key: computePublishIdempotencyKey(
              body.date!,
              body.slotWib!,
              item.code_slug,
              platform,
            ),
          };
        });

        const { data: inserted, error } = await sb
          .from("admin_content_publishes")
          .upsert(rows, { onConflict: "idempotency_key" })
          .select("*");
        if (error) throw new Error(error.message);

        if (item.status === "ready") {
          await sb
            .from("admin_content_items")
            .update({ status: "scheduled", updated_at: new Date().toISOString() })
            .eq("id", item.id);
        }

        return { data: { jobs: inserted || [] }, error: null };
      }

      if (body.action === "auto_fill") {
        const dates =
          Array.isArray(body.dates) && body.dates.length > 0
            ? body.dates
            : body.date
            ? [body.date]
            : [];
        const platforms = (body.platforms?.length ? body.platforms : PLATFORM_KEYS).filter((p) =>
          PLATFORM_KEYS.includes(p),
        );
        const { data: settings } = await sb
          .from("admin_content_settings")
          .select("wib_slots")
          .eq("id", "default")
          .maybeSingle();

        const out = await autoFillWibSchedule({
          supabase: sb,
          dates,
          platforms: [...platforms],
          slots:
            Array.isArray(settings?.wib_slots) && settings.wib_slots.length > 0
              ? settings.wib_slots
              : DAILY_WIB_SLOTS,
        });
        return { data: out, error: null };
      }

      if (body.action === "auto_plan") {
        const { data: settings } = await sb
          .from("admin_content_settings")
          .select("wib_slots")
          .eq("id", "default")
          .maybeSingle();
        const out = await autoPlanWibSchedule({
          supabase: sb,
          platforms: body.platforms?.length ? body.platforms : undefined,
          slots:
            Array.isArray(settings?.wib_slots) && settings.wib_slots.length > 0
              ? settings.wib_slots
              : DAILY_WIB_SLOTS,
        });
        return { data: out, error: null };
      }

      if (body.action === "publish_now") {
        if (!body.publishId) throw new Error("publishId wajib diisi.");
        const out = await executePublishJob({
          supabase: sb,
          publishId: body.publishId,
          origin,
        });
        return { data: out, error: null };
      }

      if (body.action === "retry_failed") {
        const { data: failedJobs } = await sb
          .from("admin_content_publishes")
          .select("id")
          .eq("status", "failed")
          .lt("retry_count", 5)
          .limit(10);

        const results = [];
        for (const fj of failedJobs || []) {
          const r = await executePublishJob({
            supabase: sb,
            publishId: fj.id,
            origin,
          });
          results.push({ publishId: fj.id, ...r });
        }
        return { data: { retried: results.length, results }, error: null };
      }

      throw new Error("Aksi jadwal tidak dikenali.");
    } catch (err) {
      return { data: null, error: err instanceof Error ? err : new Error("Gagal proses jadwal.") };
    }
  });

  if (res.error || !res.data) {
    return NextResponse.json(
      { ok: false, error: res.error?.message || "Gagal memperbarui jadwal." },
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
    sb.from("admin_content_publishes").delete().eq("id", id),
  );
  if (res.error) {
    return NextResponse.json({ ok: false, error: res.error.message }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
