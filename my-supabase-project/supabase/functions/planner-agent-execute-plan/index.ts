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
        assigned_agent: step.ownerAgent,
        status: "pending",
        priority: step.risk === "kritis" ? 1 : 2,
        idempotency_key: idemKey,
        payload: step.params,
        evidence_refs: [],
      })
      .select("id")
      .single();

    if (tErr || !taskRow) {
      return { ok: false, errorMessage: tErr?.message || "Gagal membuat tugas agen" };
    }

    return {
      ok: true,
      beforeState: { task_id: taskRow.id, existed: false },
      afterState: { task_id: taskRow.id, status: "pending" },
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
      agent_id: step.ownerAgent,
      title: `Draf siap finalisasi: ${step.title}`,
      reason: `Langkah rencana (${step.fixClass}) telah disetujui pemilik (${userId}) dan disiapkan untuk eksekusi transaksi/draf terkontrol.`,
      priority_score: step.risk === "kritis" ? 95 : 80,
      impact_rupiah: step.rupiahImpact,
      evidence_refs: [{ table: "planner_agent_plan_steps", id: step.id }],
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

      const beforeState = (rev.before_state ?? {}) as Record<string, unknown>;
      if (rev.entity_type === "planner_projects" && beforeState.id) {
        await userClient
          .from("planner_projects")
          .update({
            total_spent: beforeState.total_spent,
            total_received: beforeState.total_received,
            updated_at: new Date().toISOString(),
          })
          .eq("id", String(beforeState.id))
          .eq("org_id", orgId);
      } else if (rev.entity_type === "planner_agent_tasks" && rev.entity_id) {
        await userClient
          .from("planner_agent_tasks")
          .update({ status: "cancelled", updated_at: new Date().toISOString() })
          .eq("id", String(rev.entity_id))
          .eq("org_id", orgId);
      } else if (rev.entity_type === "planner_client_portal_tokens" && Array.isArray(beforeState.tokens)) {
        for (const tok of beforeState.tokens as Array<{ id: string; revoked_at: string | null }>) {
          await userClient
            .from("planner_client_portal_tokens")
            .update({ revoked_at: tok.revoked_at ?? null })
            .eq("id", String(tok.id))
            .eq("org_id", orgId);
        }
      }

      const nowIso = new Date().toISOString();
      await Promise.all([
        userClient
          .from("planner_reversible_actions")
          .update({ status: "undone", undone_at: nowIso, undone_by: userId })
          .eq("id", rev.id),
        userClient
          .from("planner_agent_plan_steps")
          .update({ status: "diurungkan", kanban_column: "gagal_dibatalkan", updated_at: nowIso })
          .eq("id", stepId),
        userClient.from("planner_agent_plan_events").insert({
          org_id: orgId,
          plan_id: step.plan_id,
          step_id: stepId,
          stage: "undo",
          level: "peringatan",
          message: `Langkah #${step.seq} (${step.title}) diurungkan oleh ${userId}.`,
        }),
      ]);

      return json({ ok: true, undone_step_id: stepId, reversible_action_id: rev.id });
    }

    if (!planId) return json({ error: "plan_id wajib" }, 400);

    if (action === "pause" || action === "resume" || action === "cancel") {
      const nextStatus = action === "pause" ? "dijeda" : action === "resume" ? "berjalan" : "dibatalkan";
      const { data: updated } = await userClient
        .from("planner_agent_plans")
        .update({ status: nextStatus, updated_at: new Date().toISOString() })
        .eq("id", planId)
        .eq("org_id", orgId)
        .select("*")
        .single();
      await userClient.from("planner_agent_plan_events").insert({
        org_id: orgId,
        plan_id: planId,
        stage: "eksekusi",
        level: action === "cancel" ? "peringatan" : "info",
        message: `Rencana diubah status menjadi "${nextStatus}" oleh ${userId}.`,
      });
      return json({ ok: true, plan: updated });
    }

    // execute_batch
    const [{ data: plan }, { data: rawSteps }, { data: settings }] = await Promise.all([
      userClient.from("planner_agent_plans").select("*").eq("id", planId).eq("org_id", orgId).single(),
      userClient.from("planner_agent_plan_steps").select("*").eq("plan_id", planId).order("seq", { ascending: true }),
      userClient.from("planner_agent_settings").select("kill_switch, autonomy, paused_agents").eq("org_id", orgId).maybeSingle(),
    ]);
    if (!plan) return json({ error: "Rencana tidak ditemukan" }, 404);
    if (plan.status === "dibatalkan") return json({ error: "Rencana sudah dibatalkan" }, 409);

    const stepsList = Array.isArray(rawSteps) ? rawSteps : [];
    const execSteps: ExecutableStepInput[] = stepsList.map((s) => ({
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
      approvedBy: isOwner ? (s.approved_by ? String(s.approved_by) : null) : (s.risk === "kritis" ? null : s.approved_by ? String(s.approved_by) : null),
      idempotencyKey: (s.idempotency_key as string | null) ?? null,
    }));

    const pausedAgents = Array.isArray(settings?.paused_agents)
      ? settings.paused_agents.map((a: unknown) => String(a))
      : [];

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
      dailyUsedRupiah: 0,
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
