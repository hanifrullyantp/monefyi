import type { SupabaseClient } from "@supabase/supabase-js";
import { getJakartaNowParts } from "./schema";

export class WorkerActionError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "WorkerActionError";
    this.status = status;
  }
}

export interface WorkerJobRow {
  id: string;
  content_id?: string;
  status?: string;
  retry_count?: number | null;
  scheduled_date?: string;
  slot_wib?: string;
  [key: string]: unknown;
}

export function incrementRetryCount(currentRetryCount: number | null | undefined): number {
  return (Number(currentRetryCount) || 0) + 1;
}

export function resolveContentItemStatus(
  publishStatuses: Array<string | null | undefined>,
): "published" | "partial_failed" | null {
  const statuses = publishStatuses
    .map((status) => String(status || "").trim())
    .filter(Boolean);
  if (statuses.length === 0) return null;
  if (statuses.every((status) => status === "published")) return "published";
  if (statuses.some((status) => status === "failed")) return "partial_failed";
  return null;
}

export async function recoverStaleStudioJobs(
  supabase: SupabaseClient,
  now: Date = new Date(),
  staleMinutes = 30,
): Promise<void> {
  const nowIso = now.toISOString();
  const cutoffIso = new Date(now.getTime() - staleMinutes * 60_000).toISOString();
  const { error } = await supabase
    .from("admin_content_publishes")
    .update({ status: "queued", updated_at: nowIso })
    .eq("status", "uploading")
    .lt("updated_at", cutoffIso);
  if (error) {
    throw new Error(`Gagal memulihkan job studio stale: ${error.message}`);
  }
}

export async function claimStudioJobs(
  supabase: SupabaseClient,
  opts: { now?: Date; limit?: number } = {},
): Promise<{ paused: boolean; jobs: WorkerJobRow[] }> {
  const now = opts.now ?? new Date();
  const limit = opts.limit ?? 5;
  const nowIso = now.toISOString();

  await recoverStaleStudioJobs(supabase, now);

  const { data: settings, error: settingsError } = await supabase
    .from("admin_content_settings")
    .select("queue_paused")
    .eq("id", "default")
    .maybeSingle();
  if (settingsError) {
    throw new Error(`Gagal membaca pengaturan antrean: ${settingsError.message}`);
  }
  if (settings?.queue_paused) {
    return { paused: true, jobs: [] };
  }

  const { dateStr, timeStr } = getJakartaNowParts(now);
  const { data: jobs, error } = await supabase
    .from("admin_content_publishes")
    .select("*, admin_content_items(*)")
    .eq("publish_mode", "studio_session")
    .eq("status", "queued")
    .lte("scheduled_date", dateStr)
    .order("scheduled_date", { ascending: true })
    .order("slot_wib", { ascending: true })
    .limit(limit);
  if (error) {
    throw new Error(`Gagal membaca antrean job studio: ${error.message}`);
  }

  const due = ((Array.isArray(jobs) ? jobs : []) as WorkerJobRow[]).filter(
    (job) =>
      String(job.scheduled_date || "") < dateStr ||
      String(job.slot_wib || "") <= timeStr,
  );

  const claimed: WorkerJobRow[] = [];
  for (const job of due) {
    const { data: claimedRows, error: claimError } = await supabase
      .from("admin_content_publishes")
      .update({ status: "uploading", updated_at: nowIso })
      .eq("id", job.id)
      .eq("status", "queued")
      .select("*, admin_content_items(*)");
    if (claimError) {
      throw new Error(`Gagal mengklaim job studio ${job.id}: ${claimError.message}`);
    }
    const rows = Array.isArray(claimedRows)
      ? claimedRows
      : claimedRows
        ? [claimedRows]
        : [];
    for (const row of rows) {
      const claimedRow = row as WorkerJobRow;
      if (!claimedRow.admin_content_items && job.admin_content_items) {
        claimed.push({ ...job, ...claimedRow, admin_content_items: job.admin_content_items });
      } else {
        claimed.push({ ...job, ...claimedRow });
      }
    }
  }

  return { paused: false, jobs: claimed };
}

export async function completeStudioJob(
  supabase: SupabaseClient,
  params: {
    publishId: string;
    success?: boolean;
    externalPostId?: string;
    externalPostUrl?: string;
    errorMessage?: string;
    now?: Date;
  },
): Promise<{
  ok: true;
  status: "published" | "failed";
  retry_count: number;
  itemStatus: "published" | "partial_failed" | null;
}> {
  const publishId = String(params.publishId || "").trim();
  if (!publishId) {
    throw new WorkerActionError("publishId wajib diisi.", 400);
  }

  const now = params.now ?? new Date();
  const nowIso = now.toISOString();

  const { data: current, error: currentError } = await supabase
    .from("admin_content_publishes")
    .select("id, content_id, retry_count, status")
    .eq("id", publishId)
    .maybeSingle();
  if (currentError) {
    throw new Error(`Gagal membaca job publish: ${currentError.message}`);
  }
  if (!current) {
    throw new WorkerActionError("Job publish tidak ditemukan.", 404);
  }

  const isSuccess = params.success === true;
  const retryCount = isSuccess
    ? Number(current.retry_count || 0)
    : incrementRetryCount(current.retry_count);
  const patch = isSuccess
    ? {
        status: "published" as const,
        published_at: nowIso,
        external_post_id: params.externalPostId || null,
        external_post_url: params.externalPostUrl || null,
        last_error: null,
      }
    : {
        status: "failed" as const,
        retry_count: retryCount,
        last_error: params.errorMessage || "Upload Playwright Studio gagal.",
      };

  const { error: updateError } = await supabase
    .from("admin_content_publishes")
    .update(patch)
    .eq("id", publishId);
  if (updateError) {
    throw new Error(`Gagal memperbarui job publish: ${updateError.message}`);
  }

  let itemStatus: "published" | "partial_failed" | null = null;
  if (current.content_id) {
    const { data: siblings, error: siblingsError } = await supabase
      .from("admin_content_publishes")
      .select("status")
      .eq("content_id", current.content_id);
    if (siblingsError) {
      throw new Error(`Gagal membaca status publish item: ${siblingsError.message}`);
    }
    const statuses = (Array.isArray(siblings) ? siblings : []).map((row: any) =>
      String(row?.status || ""),
    );
    itemStatus = resolveContentItemStatus(statuses);
    if (itemStatus) {
      const { error: itemError } = await supabase
        .from("admin_content_items")
        .update({ status: itemStatus, updated_at: nowIso })
        .eq("id", current.content_id);
      if (itemError) {
        throw new Error(`Gagal menyinkronkan status item konten: ${itemError.message}`);
      }
    }
  }

  return {
    ok: true,
    status: patch.status,
    retry_count: retryCount,
    itemStatus,
  };
}
