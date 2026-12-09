import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { runBusinessAudit } from "../_shared/agent/businessAuditor.ts";
import { loadOrgBusinessSnapshot } from "../_shared/agent/businessSnapshotLoader.ts";
import {
  executePlanBatchPure,
  type ExecutableStepInput,
  type StepExecutionOutcome,
} from "../_shared/agent/planOrchestrator.ts";
import { getCorsHeaders, handleCorsPreflightRequest } from "../_shared/cors.ts";
import { monitorError } from "../_shared/monitoring.ts";
import { logAuditEventServer } from "../_shared/agent/backup/auditLogger.ts";

function mapOwnerAgentToCoreAgent(
  agent: string,
): "manager" | "project" | "finance" | "hr" | "purchasing" | "cs" {
  const norm = String(agent || "").trim().toLowerCase();
  if (norm === "proyek" || norm === "project") return "project";
  if (norm === "keuangan" || norm === "finance") return "finance";
  if (norm === "sdm" || norm === "hr") return "hr";
  if (norm === "purchasing") return "purchasing";
  if (norm === "cs") return "cs";
  return "manager";
}

function expandPausedAgentsAliases(rawList: unknown): string[] {
  if (!Array.isArray(rawList)) return [];
  const out = new Set<string>();
  const aliases: Record<string, string[]> = {
    project: ["project", "proyek"],
    proyek: ["project", "proyek"],
    finance: ["finance", "keuangan"],
    keuangan: ["finance", "keuangan"],
    hr: ["hr", "sdm"],
    sdm: ["hr", "sdm"],
  };
  for (const item of rawList) {
    const key = String(item || "").trim().toLowerCase();
    if (!key) continue;
    out.add(key);
    for (const alt of aliases[key] ?? []) out.add(alt);
  }
  return Array.from(out);
}

async function runStepRealAllowlistAction(
  client: SupabaseClient,
  orgId: string,
  userId: string,
  step: ExecutableStepInput,
  idemKey: string,
): Promise<StepExecutionOutcome> {
  const tool = step.toolName || "";

  // 1. Tugas papan agen (L2 reversible)
  if (tool === "create_field_followup_task" || tool === "propose_notification") {
    const { data: existing } = await client
      .from("planner_agent_tasks")
      .select("id")
      .eq("org_id", orgId)
      .eq("idempotency_key", idemKey)
      .maybeSingle();
    if (existing?.id) {
      return {
        ok: true,
        beforeState: { task_existed: true },
        afterState: { task_id: existing.id },
        resultPayload: { idempotent_hit: true, task_id: existing.id },
        evidenceRefs: [`planner_agent_tasks:${existing.id}`],
        reversibleEntityType: "planner_agent_tasks",
        reversibleEntityId: String(existing.id),
      };
    }

    const { data: taskRow, error: tErr } = await client
      .from("planner_agent_tasks")
      .insert({
        org_id: orgId,
        sop_id: step.intent || "tindak_lanjut_orkestrator",
        assigned_agent: mapOwnerAgentToCoreAgent(step.ownerAgent),
        status: "queued",
        priority: step.risk === "kritis" ? 1 : 2,
        idempotency_key: idemKey,
        payload: step.params,
        evidence_refs: [`planner_agent_plan_steps:${step.id}`],
      })
      .select("id")
      .single();

    if (tErr || !taskRow) {
      return { ok: false, errorMessage: tErr?.message || "Gagal membuat tugas agen" };
    }

    return {
      ok: true,
      beforeState: { task_id: taskRow.id, existed: false },
      afterState: { task_id: taskRow.id, status: "queued" },
      resultPayload: { created_task_id: taskRow.id },
      evidenceRefs: [`planner_agent_tasks:${taskRow.id}`],
      reversibleEntityType: "planner_agent_tasks",
      reversibleEntityId: String(taskRow.id),
    };
  }

  // 2. Hitung ulang kolom turunan proyek (formula eksak: SUM realisasi & pemasukan)
  if (tool === "recalc_project_derived_totals") {
    const projectId = String(step.params?.project_id || "").trim();
    if (!projectId) return { ok: false, errorMessage: "project_id kosong pada recalc_project_derived_totals" };

    const [{ data: proj }, { data: reals }, { data: incomes }] = await Promise.all([
      client.from("planner_projects").select("id, total_spent, total_received").eq("org_id", orgId).eq("id", projectId).maybeSingle(),
      client.from("planner_cost_realizations").select("total_amount").eq("project_id", projectId).is("deleted_at", null),
      client.from("planner_project_incomes").select("amount").eq("project_id", projectId).is("deleted_at", null),
    ]);
    if (!proj) return { ok: false, errorMessage: "Proyek tidak ditemukan" };

    const beforeState = {
      id: projectId,
      total_spent: Number(proj.total_spent ?? 0),
      total_received: Number(proj.total_received ?? 0),
    };
    const nextSpent = (reals ?? []).reduce((s, r) => s + Math.max(0, Number(r.total_amount ?? 0)), 0);
    const nextReceived = (incomes ?? []).reduce((s, r) => s + Math.max(0, Number(r.amount ?? 0)), 0);

    const { error: updErr } = await client
      .from("planner_projects")
      .update({ total_spent: nextSpent, total_received: nextReceived, updated_at: new Date().toISOString() })
      .eq("id", projectId)
      .eq("org_id", orgId);
    if (updErr) return { ok: false, errorMessage: updErr.message };

    return {
      ok: true,
      beforeState,
      afterState: { id: projectId, total_spent: nextSpent, total_received: nextReceived },
      resultPayload: { project_id: projectId, before: beforeState, after: { total_spent: nextSpent, total_received: nextReceived } },
      evidenceRefs: [`planner_projects:${projectId}`],
      reversibleEntityType: "planner_projects",
      reversibleEntityId: projectId,
    };
  }

  // 3. Tutup token portal klien yang sudah kadaluarsa
  if (tool === "mark_portal_token_expired") {
    const ids = Array.isArray(step.params?.token_ids) ? step.params.token_ids.map(String) : [];
    if (ids.length === 0) return { ok: true, beforeState: { token_ids: [] }, afterState: { revoked: 0 }, resultPayload: { revoked: 0 } };
    const nowIso = new Date().toISOString();
    const { data: beforeRows } = await client
      .from("planner_client_portal_tokens")
      .select("id, revoked_at")
      .eq("org_id", orgId)
      .in("id", ids);

    const { error: revErr } = await client
      .from("planner_client_portal_tokens")
      .update({ revoked_at: nowIso })
      .eq("org_id", orgId)
      .in("id", ids)
      .is("revoked_at", null);
    if (revErr) return { ok: false, errorMessage: revErr.message };

    return {
      ok: true,
      beforeState: { tokens: beforeRows ?? [] },
      afterState: { revoked_count: (beforeRows ?? []).length, revoked_at: nowIso },
      resultPayload: { revoked_count: (beforeRows ?? []).length },
      evidenceRefs: ids.map((id) => `planner_client_portal_tokens:${id}`),
      reversibleEntityType: "planner_client_portal_tokens",
      reversibleEntityId: ids[0],
    };
  }

  // 4. Langkah Kelas B yang SUDAH disetujui pemilik: masukkan sebagai DRAF di antrean persetujuan / inbox (tanpa kirim pesan keluar)
  const { data: inboxRow, error: inbErr } = await client
    .from("planner_agent_inbox")
    .insert({
      org_id: orgId,
      agent_id: mapOwnerAgentToCoreAgent(step.ownerAgent),
      title: `Draf siap finalisasi: ${step.title}`,
      reason: `Langkah rencana (${step.fixClass}) telah disetujui pemilik (${userId}) dan disiapkan untuk eksekusi transaksi/draf terkontrol.`,
      priority_score: step.risk === "kritis" ? 95 : 80,
      impact_rupiah: step.rupiahImpact,
      evidence_refs: [`planner_agent_plan_steps:${step.id}`],
      status: "approved",
      decided_by: userId,
      decided_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (inbErr) return { ok: false, errorMessage: inbErr.message };

  return {
    ok: true,
    beforeState: { inbox_id: null },
    afterState: { inbox_id: inboxRow?.id, draft_only: true },
    resultPayload: { created_inbox_id: inboxRow?.id, note: "Disiapkan di antrean terverifikasi (nol pesan keluar otomatis)." },
    evidenceRefs: inboxRow?.id ? [`planner_agent_inbox:${inboxRow.id}`] : [],
    reversibleEntityType: "planner_agent_inbox",
    reversibleEntityId: String(inboxRow?.id ?? step.id),
  };
}

serve(async (req) => {
  const corsResponse = handleCorsPreflightRequest(req);
  if (corsResponse) return corsResponse;
  const CORS = getCorsHeaders(req);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...CORS, "Content-Type": "application/json" },
    });

  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Unauthorized" }, 401);

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = typeof body.action === "string" ? body.action.trim() : "execute_batch";
    const planId = typeof body.plan_id === "string" ? body.plan_id.trim() : "";

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: authData, error: authErr } = await userClient.auth.getUser();
    if (authErr || !authData?.user) return json({ error: "Invalid session" }, 401);
    const userId = String(authData.user.id);

    const { data: members } = await userClient
      .from("planner_org_members")
      .select("org_id, role")
      .eq("user_id", userId)
      .eq("status", "active");
    if (!members || members.length === 0) return json({ error: "Bukan anggota organisasi" }, 403);

    const requestedOrgId = typeof body.org_id === "string" ? body.org_id.trim() : "";
    const member = requestedOrgId
      ? members.find((m) => String(m.org_id) === requestedOrgId)
      : members[0];
    if (!member || (member.role !== "owner" && member.role !== "manager")) {
      return json({ error: "Hanya owner/manager yang dapat mengeksekusi rencana" }, 403);
    }
    const orgId = String(member.org_id);
    const isOwner = member.role === "owner";

    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const auditAdmin = serviceRoleKey ? createClient(supabaseUrl, serviceRoleKey) : null;
    const auditPlan = async (p: {
      aksi: string;
      entitas: string;
      entitasId?: string | null;
      nilaiSesudah?: Record<string, unknown> | null;
      hasil?: "berhasil" | "gagal" | "ditolak" | "dibatalkan";
      catatan: string;
    }) => {
      if (!auditAdmin) return;
      await logAuditEventServer(auditAdmin, {
        orgId,
        aktor: "ai",
        aktorId: userId,
        aksi: p.aksi,
        entitas: p.entitas,
        entitasId: (p.entitasId ?? planId) || null,
        nilaiSesudah: p.nilaiSesudah ?? null,
        sumber: "plan",
        rencanaId: planId || null,
        hasil: p.hasil ?? "berhasil",
        catatan: p.catatan,
      });
    };

    if (action === "review_limitation") {
      const limitationId = typeof body.limitation_id === "string" ? body.limitation_id.trim() : "";
      const nextStatus = typeof body.status === "string" ? body.status.trim() : "";
      const reviewerNote = typeof body.reviewer_note === "string" ? body.reviewer_note.trim() : null;
      if (!limitationId) return json({ error: "limitation_id wajib" }, 400);
      if (!["ditinjau", "diterima", "ditolak", "selesai"].includes(nextStatus)) {
        return json({ error: "Status keluhan tidak valid" }, 400);
      }

      const nowIso = new Date().toISOString();
      const { data: updatedLim, error: limErr } = await userClient
        .from("planner_agent_limitations")
        .update({
          status: nextStatus,
          reviewer_note: reviewerNote,
          reviewed_by: userId,
          reviewed_at: nowIso,
          updated_at: nowIso,
        })
        .eq("id", limitationId)
        .eq("org_id", orgId)
        .select("*")
        .single();
      if (limErr || !updatedLim) {
        return json({ error: limErr?.message || "Keluhan sistem tidak ditemukan" }, limErr ? 400 : 404);
      }
      await auditPlan({
        aksi: `ai.limitation_${nextStatus}`,
        entitas: "planner_agent_limitations",
        entitasId: limitationId,
        nilaiSesudah: { status: nextStatus },
        catatan: `Tinjauan keluhan sistem AI: ${nextStatus}`,
      });
      return json({ ok: true, limitation: updatedLim });
    }

    if (action === "reject_step") {
      const stepId = typeof body.step_id === "string" ? body.step_id.trim() : "";
      const reason = typeof body.reason === "string" ? body.reason.trim() : "";
      if (!stepId) return json({ error: "step_id wajib" }, 400);

      const { data: stepRow, error: sErr } = await userClient
        .from("planner_agent_plan_steps")
        .select("*")
        .eq("id", stepId)
        .eq("org_id", orgId)
        .single();
      if (sErr || !stepRow) return json({ error: "Langkah rencana tidak ditemukan" }, 404);

      const nowIso = new Date().toISOString();
      const { data: updatedStep, error: updErr } = await userClient
        .from("planner_agent_plan_steps")
        .update({
          status: "ditolak",
          kanban_column: "gagal_dibatalkan",
          ...(reason ? { directive: reason } : {}),
          updated_at: nowIso,
        })
        .eq("id", stepId)
        .eq("org_id", orgId)
        .select("*")
        .single();
      if (updErr) return json({ error: updErr.message }, 500);

      await userClient.from("planner_agent_plan_events").insert({
        org_id: orgId,
        plan_id: stepRow.plan_id,
        step_id: stepId,
        stage: "persetujuan",
        level: "peringatan",
        message: `Langkah #${stepRow.seq} (${stepRow.title}) ditolak oleh ${userId}${reason ? `: ${reason}` : "."}`,
      });
      await auditPlan({
        aksi: "ai.plan_step_rejected",
        entitas: "planner_agent_plan_steps",
        entitasId: stepId,
        nilaiSesudah: { status: "ditolak" },
        hasil: "ditolak",
        catatan: `Langkah rencana AI ditolak: ${stepRow.title}`,
      });
      return json({ ok: true, step: updatedStep });
    }

    if (action === "undo_step") {
      const stepId = typeof body.step_id === "string" ? body.step_id.trim() : "";
      if (!stepId) return json({ error: "step_id wajib" }, 400);

      const { data: step } = await userClient
        .from("planner_agent_plan_steps")
        .select("*")
        .eq("id", stepId)
        .eq("org_id", orgId)
        .single();
      if (!step || !step.reversible_action_id) {
        return json({ error: "Langkah tidak memiliki catatan reversible action untuk di-undo" }, 400);
      }

      const { data: rev } = await userClient
        .from("planner_reversible_actions")
        .select("*")
        .eq("id", step.reversible_action_id)
        .eq("org_id", orgId)
        .single();
      if (!rev || rev.status !== "active") {
        return json({ error: "Reversible action sudah dibatalkan atau kedaluwarsa" }, 409);
      }
      if (rev.expires_at && new Date(String(rev.expires_at)).getTime() < Date.now()) {
        return json({ error: "Masa berlaku undo 7 hari telah berakhir" }, 409);
      }

      const nowIso = new Date().toISOString();
      const beforeState = (rev.before_state ?? {}) as Record<string, unknown>;
      let restoreError: string | null = null;
      if (rev.entity_type === "planner_projects" && beforeState.id) {
        const { error: rErr } = await userClient
          .from("planner_projects")
          .update({
            total_spent: beforeState.total_spent,
            total_received: beforeState.total_received,
            updated_at: nowIso,
          })
          .eq("id", String(beforeState.id))
          .eq("org_id", orgId);
        if (rErr) restoreError = rErr.message;
      } else if (rev.entity_type === "planner_agent_tasks" && rev.entity_id) {
        const { error: rErr } = await userClient
          .from("planner_agent_tasks")
          .update({ status: "cancelled", updated_at: nowIso })
          .eq("id", String(rev.entity_id))
          .eq("org_id", orgId);
        if (rErr) restoreError = rErr.message;
      } else if (rev.entity_type === "planner_client_portal_tokens" && Array.isArray(beforeState.tokens)) {
        for (const tok of beforeState.tokens as Array<{ id: string; revoked_at: string | null }>) {
          const { error: rErr } = await userClient
            .from("planner_client_portal_tokens")
            .update({ revoked_at: tok.revoked_at ?? null })
            .eq("id", String(tok.id))
            .eq("org_id", orgId);
          if (rErr) {
            restoreError = rErr.message;
            break;
          }
        }
      } else if (rev.entity_type === "planner_agent_inbox" && rev.entity_id) {
        const { error: rErr } = await userClient
          .from("planner_agent_inbox")
          .update({
            status: "cancelled",
            decided_by: userId,
            decided_at: nowIso,
          })
          .eq("id", String(rev.entity_id))
          .eq("org_id", orgId);
        if (rErr) restoreError = rErr.message;
      } else {
        return json({ error: `Tipe entitas undo belum didukung: ${String(rev.entity_type)}` }, 400);
      }

      if (restoreError) {
        return json({ error: `Gagal memulihkan data sebelum undo: ${restoreError}` }, 500);
      }

      const [revRes, stepRes, evRes] = await Promise.all([
        userClient
          .from("planner_reversible_actions")
          .update({ status: "undone", undone_at: nowIso, undone_by: userId })
          .eq("id", rev.id)
          .eq("org_id", orgId),
        userClient
          .from("planner_agent_plan_steps")
          .update({ status: "diurungkan", kanban_column: "gagal_dibatalkan", updated_at: nowIso })
          .eq("id", stepId)
          .eq("org_id", orgId),
        userClient.from("planner_agent_plan_events").insert({
          org_id: orgId,
          plan_id: step.plan_id,
          step_id: stepId,
          stage: "undo",
          level: "peringatan",
          message: `Langkah #${step.seq} (${step.title}) diurungkan oleh ${userId}.`,
        }),
      ]);
      if (revRes.error || stepRes.error || evRes.error) {
        return json(
          { error: revRes.error?.message || stepRes.error?.message || evRes.error?.message || "Gagal memperbarui status undo" },
          500,
        );
      }
      await auditPlan({
        aksi: "ai.plan_step_undone",
        entitas: String(rev.entity_type || "planner_agent_plan_steps"),
        entitasId: stepId,
        nilaiSesudah: { reversible_action_id: rev.id },
        hasil: "dibatalkan",
        catatan: `Pembatalan langkah rencana AI #${step.seq}`,
      });

      return json({ ok: true, undone_step_id: stepId, reversible_action_id: rev.id });
    }

    if (!planId) return json({ error: "plan_id wajib" }, 400);

    if (action === "approve_batch") {
      const stepIds = Array.isArray(body.step_ids) ? body.step_ids.map(String).filter(Boolean) : [];
      const classFilter = typeof body.class_filter === "string" ? body.class_filter.trim() : "";
      const { data: planSteps, error: psErr } = await userClient
        .from("planner_agent_plan_steps")
        .select("*")
        .eq("plan_id", planId)
        .eq("org_id", orgId);
      if (psErr) return json({ error: psErr.message }, 500);

      const candidates = (planSteps ?? []).filter((s) => {
        if (s.fix_class === "D_keterbatasan_sistem") return false;
        if (!["diusulkan", "antre", "disetujui"].includes(String(s.status))) return false;
        if (stepIds.length > 0 && !stepIds.includes(String(s.id))) return false;
        if (classFilter && String(s.fix_class) !== classFilter) return false;
        return true;
      });

      const forbiddenCritical = candidates.filter((s) => !isOwner && s.risk === "kritis");
      if (forbiddenCritical.length > 0) {
        return json(
          { error: "Langkah berisiko kritis / 29 intent terlarang wajib disetujui langsung oleh Owner." },
          403,
        );
      }

      const approvableIds = candidates.map((s) => String(s.id));
      const nowIso = new Date().toISOString();
      if (approvableIds.length > 0) {
        const { error: appErr } = await userClient
          .from("planner_agent_plan_steps")
          .update({
            status: "disetujui",
            kanban_column: "direncanakan",
            approved_by: userId,
            approved_at: nowIso,
            updated_at: nowIso,
          })
          .in("id", approvableIds)
          .eq("org_id", orgId);
        if (appErr) return json({ error: appErr.message }, 500);

        await userClient.from("planner_agent_plan_events").insert({
          org_id: orgId,
          plan_id: planId,
          stage: "persetujuan",
          level: "sukses",
          message: `${approvableIds.length} langkah disetujui oleh ${userId}.`,
        });
        await auditPlan({
          aksi: "ai.plan_batch_approved",
          entitas: "planner_agent_plans",
          entitasId: planId,
          nilaiSesudah: { approved_count: approvableIds.length },
          catatan: `${approvableIds.length} langkah rencana AI disetujui`,
        });
      }

      return json({ ok: true, approved_count: approvableIds.length, approved_step_ids: approvableIds });
    }

    const effectiveMode =
      action === "execute_batch" && typeof body.mode === "string" && body.mode.trim()
        ? body.mode.trim()
        : action;

    if (effectiveMode === "pause" || effectiveMode === "resume" || effectiveMode === "cancel") {
      const nextStatus = effectiveMode === "pause" ? "dijeda" : effectiveMode === "resume" ? "berjalan" : "dibatalkan";
      const { data: updated, error: updErr } = await userClient
        .from("planner_agent_plans")
        .update({ status: nextStatus, updated_at: new Date().toISOString() })
        .eq("id", planId)
        .eq("org_id", orgId)
        .select("*")
        .single();
      if (updErr) return json({ error: updErr.message }, 500);
      await userClient.from("planner_agent_plan_events").insert({
        org_id: orgId,
        plan_id: planId,
        stage: "eksekusi",
        level: effectiveMode === "cancel" ? "peringatan" : "info",
        message: `Rencana diubah status menjadi "${nextStatus}" oleh ${userId}.`,
      });
      await auditPlan({
        aksi: `ai.plan_${effectiveMode}`,
        entitas: "planner_agent_plans",
        entitasId: planId,
        nilaiSesudah: { status: nextStatus },
        hasil: effectiveMode === "cancel" ? "dibatalkan" : "berhasil",
        catatan: `Status rencana AI diubah menjadi ${nextStatus}`,
      });
      return json({ ok: true, plan: updated });
    }

    // execute_batch
    const startOfDayIso = `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`;
    const [{ data: plan }, { data: rawSteps }, { data: settings }, { data: ownerRows }, { data: todaySteps }] = await Promise.all([
      userClient.from("planner_agent_plans").select("*").eq("id", planId).eq("org_id", orgId).single(),
      userClient.from("planner_agent_plan_steps").select("*").eq("plan_id", planId).order("seq", { ascending: true }),
      userClient.from("planner_agent_settings").select("kill_switch, autonomy, paused_agents").eq("org_id", orgId).maybeSingle(),
      userClient.from("planner_org_members").select("user_id").eq("org_id", orgId).eq("role", "owner").eq("status", "active"),
      userClient
        .from("planner_agent_plan_steps")
        .select("rupiah_impact, idempotency_key")
        .eq("org_id", orgId)
        .eq("status", "selesai")
        .gte("executed_at", startOfDayIso),
    ]);
    if (!plan) return json({ error: "Rencana tidak ditemukan" }, 404);
    if (plan.status === "dibatalkan") return json({ error: "Rencana sudah dibatalkan" }, 409);

    const ownerUserIds = new Set((ownerRows ?? []).map((r) => String(r.user_id)));
    const dailyUsedRupiah = (todaySteps ?? []).reduce((sum, r) => sum + Math.max(0, Number(r.rupiah_impact ?? 0)), 0);
    const alreadyExecutedKeys = new Set(
      [
        ...(todaySteps ?? []).map((r) => (r.idempotency_key ? String(r.idempotency_key) : "")),
        ...(Array.isArray(rawSteps) ? rawSteps.filter((s) => s.status === "selesai").map((s) => (s.idempotency_key ? String(s.idempotency_key) : "")) : []),
      ].filter(Boolean),
    );

    const stepsList = Array.isArray(rawSteps) ? rawSteps : [];
    const execSteps: ExecutableStepInput[] = stepsList.map((s) => {
      const approver = s.approved_by ? String(s.approved_by) : null;
      const isValidCriticalApproval = s.risk !== "kritis" || (isOwner && Boolean(approver && ownerUserIds.has(approver)));
      return {
        id: String(s.id),
        seq: Number(s.seq),
        ownerAgent: s.owner_agent,
        title: String(s.title),
        fixClass: s.fix_class,
        risk: s.risk,
        rupiahImpact: Number(s.rupiah_impact || 0),
        toolName: (s.tool_name as string | null) ?? null,
        intent: (s.intent as string | null) ?? null,
        params: (s.params ?? {}) as Record<string, unknown>,
        dependsOnStepIds: Array.isArray(s.depends_on) ? s.depends_on.map(String) : [],
        status: s.status,
        approvedBy: isValidCriticalApproval ? approver : null,
        idempotencyKey: (s.idempotency_key as string | null) ?? null,
      };
    });

    const pausedAgents = expandPausedAgentsAliases(settings?.paused_agents);

    const nowIso = new Date().toISOString();
    if (!plan.started_at) {
      await userClient.from("planner_agent_plans").update({ status: "berjalan", started_at: nowIso }).eq("id", planId);
    }

    const batchRes = await executePlanBatchPure({
      planId,
      steps: execSteps,
      killSwitch: Boolean(settings?.kill_switch),
      pausedAgents,
      dailyCapRupiah: 25_000_000,
      dailyUsedRupiah,
      alreadyExecutedKeys,
      maxSteps: Math.min(10, Math.max(1, Number(body.max_steps ?? 5) || 5)),
      runner: (step, idemKey) => runStepRealAllowlistAction(userClient, orgId, userId, step, idemKey),
    });

    // Persist reversible actions, step status updates, and events
    const expiresIso = new Date(Date.now() + 7 * 86_400_000).toISOString();
    for (const upd of batchRes.stepUpdates) {
      let revId: string | null = null;
      if (upd.nextStatus === "selesai" && upd.outcome?.beforeState && upd.outcome.reversibleEntityType) {
        const { data: revRow } = await userClient
          .from("planner_reversible_actions")
          .insert({
            org_id: orgId,
            actor_id: userId,
            action_type: "plan_step_execution",
            entity_type: upd.outcome.reversibleEntityType,
            entity_id: upd.outcome.reversibleEntityId ?? upd.stepId,
            before_state: upd.outcome.beforeState,
            after_state: upd.outcome.afterState ?? {},
            status: "active",
            expires_at: expiresIso,
          })
          .select("id")
          .maybeSingle();
        revId = revRow?.id ? String(revRow.id) : null;
      }

      await userClient
        .from("planner_agent_plan_steps")
        .update({
          status: upd.nextStatus,
          kanban_column: upd.kanbanColumn,
          result: upd.outcome?.resultPayload ?? (upd.reason ? { reason: upd.reason } : null),
          reversible_action_id: revId,
          executed_at: upd.nextStatus === "selesai" ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", upd.stepId);
    }

    if (batchRes.events.length > 0) {
      await userClient.from("planner_agent_plan_events").insert(
        batchRes.events.map((ev) => ({
          org_id: orgId,
          plan_id: planId,
          step_id: ev.stepId,
          stage: ev.stage,
          level: ev.level,
          message: ev.message,
        })),
      );
    }

    let healthAfter: number | null = null;
    if (batchRes.planStatus === "selesai" || batchRes.planStatus === "sebagian") {
      const snapAfter = await loadOrgBusinessSnapshot(userClient, orgId);
      const rescan = runBusinessAudit(snapAfter, { killSwitch: Boolean(settings?.kill_switch) });
      healthAfter = rescan.health.totalScore;
      await userClient
        .from("planner_agent_notices")
        .update({
          status: rescan.notice.shouldNotify ? "baru" : "ditutup",
          health_score: rescan.health.totalScore,
          finding_count: rescan.health.openFindingCount,
          rupiah_impact: rescan.health.totalRupiahImpact,
          updated_at: new Date().toISOString(),
        })
        .eq("org_id", orgId)
        .eq("kind", "data_tidak_rapi");
    }

    const { data: updatedPlan } = await userClient
      .from("planner_agent_plans")
      .update({
        status: batchRes.planStatus,
        ...(healthAfter !== null ? { health_after: healthAfter, finished_at: new Date().toISOString() } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("id", planId)
      .select("*")
      .single();

    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (serviceRoleKey) {
      const auditAdmin = createClient(supabaseUrl, serviceRoleKey);
      await logAuditEventServer(auditAdmin, {
        orgId,
        aktor: "ai",
        aktorId: userId,
        aksi: "ai.plan_batch_executed",
        entitas: "planner_agent_plans",
        entitasId: planId,
        nilaiSesudah: {
          plan_status: batchRes.planStatus,
          executed_count: batchRes.executedCount,
          skipped_count: batchRes.skippedCount,
          failed_count: batchRes.failedCount,
          health_after: healthAfter,
        },
        sumber: "plan",
        rencanaId: planId,
        hasil: batchRes.failedCount > 0 && batchRes.executedCount === 0 ? "gagal" : "berhasil",
        catatan: `Eksekusi rencana AI (${batchRes.executedCount} langkah dijalankan)`,
      });
    }

    return json({
      ok: true,
      plan: updatedPlan,
      batch: {
        planStatus: batchRes.planStatus,
        haltReason: batchRes.haltReason,
        executedCount: batchRes.executedCount,
        skippedCount: batchRes.skippedCount,
        failedCount: batchRes.failedCount,
        pausedAgentSkippedCount: batchRes.pausedAgentSkippedCount,
        healthAfter,
      },
    });
  } catch (err) {
    monitorError(err, { message: "planner-agent-execute-plan error" });
    return json({ error: err instanceof Error ? err.message : "Internal server error" }, 500);
  }
});
