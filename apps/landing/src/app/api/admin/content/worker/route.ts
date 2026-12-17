import { NextRequest, NextResponse } from "next/server";
import { requireContentAdmin } from "@/lib/content-hub/contentAdminAuth";
import { getJakartaNowParts } from "@/lib/content-hub/schema";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  const auth = await requireContentAdmin(req, { allowCronOrWorker: true });
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const supabase = getSupabaseServerClient(auth.accessToken);
  if (!supabase) {
    return NextResponse.json({ ok: false, error: "Supabase belum terkonfigurasi." }, { status: 500 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    action?: "heartbeat" | "report_qr" | "claim_studio_jobs" | "complete_job";
    workerName?: string;
    hostLabel?: string;
    version?: string;
    capabilities?: string[];
    driveRootFolderId?: string;
    accountId?: string;
    qrDataUrl?: string;
    studioConnected?: boolean;
    publishId?: string;
    success?: boolean;
    externalPostId?: string;
    externalPostUrl?: string;
    errorMessage?: string;
  };

  if (body.action === "heartbeat") {
    const workerName = body.workerName?.trim() || "froyek-mcp-local";
    const { data, error } = await supabase
      .from("admin_content_mcp_workers")
      .upsert(
        {
          worker_name: workerName,
          host_label: body.hostLabel?.trim() || "Local / VPS Contabo",
          status: "online",
          capabilities_json: body.capabilities || ["google_drive", "playwright_studio"],
          drive_root_folder_id: body.driveRootFolderId || null,
          last_heartbeat_at: new Date().toISOString(),
          version: body.version || "1.1.0",
        },
        { onConflict: "worker_name" },
      )
      .select("*")
      .single();
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true, worker: data });
  }

  if (body.action === "report_qr") {
    if (!body.accountId) {
      return NextResponse.json({ ok: false, error: "accountId wajib diisi." }, { status: 400 });
    }
    const { data: acc } = await supabase
      .from("admin_content_accounts")
      .select("meta_json")
      .eq("id", body.accountId)
      .single();

    const { error } = await supabase
      .from("admin_content_accounts")
      .update({
        connection_status: body.studioConnected ? "connected" : "needs_reauth",
        last_checked_at: new Date().toISOString(),
        meta_json: {
          ...(acc?.meta_json || {}),
          qr_data_url: body.qrDataUrl || null,
          qr_status: body.studioConnected ? "authenticated" : "awaiting_scan",
          qr_updated_at: new Date().toISOString(),
        },
        updated_at: new Date().toISOString(),
      })
      .eq("id", body.accountId);
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "claim_studio_jobs") {
    const { data: settings } = await supabase
      .from("admin_content_settings")
      .select("queue_paused")
      .eq("id", "default")
      .maybeSingle();
    if (settings?.queue_paused) {
      return NextResponse.json({ ok: true, paused: true, jobs: [] });
    }
    const { dateStr, timeStr } = getJakartaNowParts();
    const { data: jobs, error } = await supabase
      .from("admin_content_publishes")
      .select("*, admin_content_items(*)")
      .eq("publish_mode", "studio_session")
      .eq("status", "queued")
      .lte("scheduled_date", dateStr)
      .order("scheduled_date", { ascending: true })
      .order("slot_wib", { ascending: true })
      .limit(5);
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
    const due = (jobs || []).filter((j: any) => j.scheduled_date < dateStr || j.slot_wib <= timeStr);
    return NextResponse.json({ ok: true, paused: false, jobs: due });
  }

  if (body.action === "complete_job") {
    if (!body.publishId) {
      return NextResponse.json({ ok: false, error: "publishId wajib diisi." }, { status: 400 });
    }
    const patch = body.success
      ? {
          status: "published",
          published_at: new Date().toISOString(),
          external_post_id: body.externalPostId || null,
          external_post_url: body.externalPostUrl || null,
          last_error: null,
        }
      : {
          status: "failed",
          last_error: body.errorMessage || "Upload Playwright Studio gagal.",
        };

    const { error } = await supabase
      .from("admin_content_publishes")
      .update(patch)
      .eq("id", body.publishId);
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ ok: false, error: "Aksi worker tidak dikenali." }, { status: 400 });
}

