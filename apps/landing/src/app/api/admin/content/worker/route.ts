import { NextRequest, NextResponse } from "next/server";
import { requireContentAdmin } from "@/lib/content-hub/contentAdminAuth";
import {
  claimStudioJobs,
  completeStudioJob,
  WorkerActionError,
} from "@/lib/content-hub/workerQueue";
import { runWithSupabaseFallback } from "@/lib/supabase/server";

type WorkerAction =
  | "heartbeat"
  | "report_qr"
  | "claim_studio_jobs"
  | "complete_job";

interface WorkerRouteResult {
  status: number;
  body: Record<string, unknown>;
}

export async function POST(req: NextRequest) {
  const auth = await requireContentAdmin(req, { allowCronOrWorker: true });
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const body = (await req.json().catch(() => ({}))) as {
    action?: WorkerAction;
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

  const action = body.action;
  if (
    action !== "heartbeat" &&
    action !== "report_qr" &&
    action !== "claim_studio_jobs" &&
    action !== "complete_job"
  ) {
    return NextResponse.json(
      { ok: false, error: "Aksi worker tidak dikenali." },
      { status: 400 },
    );
  }

  if (action === "report_qr" && !body.accountId) {
    return NextResponse.json({ ok: false, error: "accountId wajib diisi." }, { status: 400 });
  }
  if (action === "complete_job" && !body.publishId) {
    return NextResponse.json({ ok: false, error: "publishId wajib diisi." }, { status: 400 });
  }

  const res = await runWithSupabaseFallback<WorkerRouteResult>(
    auth.accessToken,
    async (sb) => {
      try {
        if (action === "heartbeat") {
          const workerName = body.workerName?.trim() || "froyek-mcp-local";
          const nowIso = new Date().toISOString();
          const { data, error } = await sb
            .from("admin_content_mcp_workers")
            .upsert(
              {
                worker_name: workerName,
                host_label: body.hostLabel?.trim() || "Local / VPS Contabo",
                status: "online",
                capabilities_json: body.capabilities || ["google_drive", "playwright_studio"],
                drive_root_folder_id: body.driveRootFolderId || null,
                last_heartbeat_at: nowIso,
                version: body.version || "1.1.0",
              },
              { onConflict: "worker_name" },
            )
            .select("*")
            .single();
          if (error) throw new Error(error.message);
          return {
            data: { status: 200, body: { ok: true, worker: data } },
            error: null,
          };
        }

        if (action === "report_qr") {
          const accountId = body.accountId!;
          const nowIso = new Date().toISOString();
          const { data: acc, error: accError } = await sb
            .from("admin_content_accounts")
            .select("meta_json")
            .eq("id", accountId)
            .maybeSingle();
          if (accError) throw new Error(accError.message);

          const { error } = await sb
            .from("admin_content_accounts")
            .update({
              connection_status: body.studioConnected ? "connected" : "needs_reauth",
              last_checked_at: nowIso,
              meta_json: {
                ...(acc?.meta_json || {}),
                qr_data_url: body.qrDataUrl || null,
                qr_status: body.studioConnected ? "authenticated" : "awaiting_scan",
                qr_updated_at: nowIso,
              },
              updated_at: nowIso,
            })
            .eq("id", accountId);
          if (error) throw new Error(error.message);
          return {
            data: { status: 200, body: { ok: true } },
            error: null,
          };
        }

        if (action === "claim_studio_jobs") {
          const claimed = await claimStudioJobs(sb);
          return {
            data: {
              status: 200,
              body: { ok: true, paused: claimed.paused, jobs: claimed.jobs },
            },
            error: null,
          };
        }

        const completed = await completeStudioJob(sb, {
          publishId: body.publishId!,
          success: body.success,
          externalPostId: body.externalPostId,
          externalPostUrl: body.externalPostUrl,
          errorMessage: body.errorMessage,
        });
        return {
          data: { status: 200, body: { ...completed } },
          error: null,
        };
      } catch (err) {
        if (err instanceof WorkerActionError) {
          return {
            data: {
              status: err.status,
              body: { ok: false, error: err.message },
            },
            error: null,
          };
        }
        return {
          data: null,
          error: err instanceof Error ? err : new Error("Operasi worker gagal."),
        };
      }
    },
  );

  if (res.error || !res.data) {
    return NextResponse.json(
      { ok: false, error: res.error?.message || "Operasi worker gagal." },
      { status: 500 },
    );
  }

  return NextResponse.json(res.data.body, { status: res.data.status });
}
