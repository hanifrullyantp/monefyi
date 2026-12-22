import { fromProjectInsert, fromProjectUpdate, toProject, type DbProject } from '../lib/adapters';
import { supabase } from '../lib/supabase';
import type { Project } from '../store/appStore';
import { assertCanCreateProjectByEntitlement } from './entitlementService';
import { assertCanCreateProject } from './pricingPlanService';
import { computeFinanceReportMonth } from '../lib/financeReportMonth';
import { logAudit, rememberProjectOrg } from './auditService';
import { invalidateProjectAliasCache } from './projectAliasCache';

export async function loadProjects(orgId: string, currency = 'IDR'): Promise<Project[]> {
  const { data, error } = await supabase
    .from('planner_projects')
    .select('*')
    .eq('org_id', orgId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);
  const rows = (data || []) as DbProject[];
  for (const row of rows) rememberProjectOrg(row.id, row.org_id);
  return rows.map(row => toProject(row, currency));
}

export interface ArchivedProjectRow {
  id: string;
  name: string;
  org_id: string;
  deleted_at: string;
  archive_purge_at: string | null;
  deleted_by: string | null;
  org_name?: string;
}

/** Arsipkan proyek (soft delete, 30 hari sebelum purge) */
export async function archiveProject(projectId: string, userId: string): Promise<void> {
  const { data: row, error: fetchErr } = await supabase
    .from('planner_projects')
    .select('org_id, name, settings, status, finance_status')
    .eq('id', projectId)
    .is('deleted_at', null)
    .maybeSingle();
  if (fetchErr) throw new Error(fetchErr.message);
  if (!row) throw new Error('Proyek tidak ditemukan');

  if (row.finance_status !== 'finance_closed') {
    const ok = typeof window !== 'undefined'
      && window.confirm(
        'Keuangan proyek belum ditutup. Arsipkan tetap? Laba belum masuk ke neraca bisnis.',
      );
    if (!ok) return;
  }

  const purgeAt = new Date();
  purgeAt.setDate(purgeAt.getDate() + 30);

  const settings = {
    ...((row.settings as Record<string, unknown>) || {}),
    archive_previous_status: row.status,
  };

  const { error } = await supabase
    .from('planner_projects')
    .update({
      deleted_at: new Date().toISOString(),
      deleted_by: userId,
      archive_purge_at: purgeAt.toISOString(),
      status: 'cancelled',
      settings,
      updated_at: new Date().toISOString(),
    })
    .eq('id', projectId)
    .is('deleted_at', null);

  if (error) throw new Error(error.message);

  invalidateProjectAliasCache(row.org_id ? String(row.org_id) : undefined);

  if (row.org_id) {
    rememberProjectOrg(projectId, row.org_id as string);
    void logAudit({
      orgId: row.org_id as string,
      actorId: userId,
      action: 'project.archived',
      targetType: 'project',
      targetId: projectId,
      metadata: { name: row.name, previous_status: row.status },
    });
  }

  // Jika proyek ini di-convert dari estimasi, lepaskan kaitan estimasi atau reset statusnya
  // agar estimasi tidak terkunci mati di status converted saat proyeknya diarsipkan/dihapus
  try {
    const { data: estRows } = await supabase
      .from('planner_estimations')
      .select('id, status')
      .or(`converted_project_id.eq.${projectId},project_id.eq.${projectId}`);

    if (estRows && estRows.length > 0) {
      for (const est of estRows) {
        // Cek apakah ada proyek aktif lain yang masih terhubung dengan estimasi ini
        const { data: otherActiveProjects } = await supabase
          .from('planner_projects')
          .select('id')
          .eq('source_estimation_id', est.id)
          .neq('id', projectId)
          .is('deleted_at', null)
          .limit(1);

        if (!otherActiveProjects || otherActiveProjects.length === 0) {
          // Tidak ada proyek aktif lain yang terhubung: kembalikan status estimasi ke 'selesai' / workflow
          // dan kosongkan link converted_project_id / project_id
          await supabase
            .from('planner_estimations')
            .update({
              status: est.status === 'converted' ? 'selesai' : est.status,
              converted_project_id: null,
              project_id: null,
              updated_at: new Date().toISOString(),
            })
            .eq('id', est.id);
        }
      }
    }
  } catch (unlinkErr) {
    console.warn('Gagal melepaskan kaitan estimasi saat proyek diarsipkan:', unlinkErr);
  }
}

/** Daftar proyek terarsip (platform admin atau owner/manager organisasi) */
export async function loadArchivedProjects(orgId?: string): Promise<ArchivedProjectRow[]> {
  let q = supabase
    .from('planner_projects')
    .select('id, name, org_id, deleted_at, archive_purge_at, deleted_by, planner_organizations(name)')
    .not('deleted_at', 'is', null)
    .order('deleted_at', { ascending: false });

  if (orgId) {
    q = q.eq('org_id', orgId);
  }

  const { data, error } = await q;

  if (error) throw new Error(error.message);
  return (data || []).map((r: Record<string, unknown>) => ({
    id: r.id as string,
    name: r.name as string,
    org_id: r.org_id as string,
    deleted_at: r.deleted_at as string,
    archive_purge_at: (r.archive_purge_at as string) || null,
    deleted_by: (r.deleted_by as string) || null,
    org_name: (r.planner_organizations as { name?: string } | null)?.name,
  }));
}

/** Pulihkan proyek dari arsip */
export async function restoreArchivedProject(projectId: string): Promise<void> {
  const { data: row, error: fetchErr } = await supabase
    .from('planner_projects')
    .select('org_id, name, settings')
    .eq('id', projectId)
    .not('deleted_at', 'is', null)
    .maybeSingle();
  if (fetchErr) throw new Error(fetchErr.message);
  if (!row) throw new Error('Proyek arsip tidak ditemukan');

  const settings = (row.settings as Record<string, unknown>) || {};
  const prevStatus = (settings.archive_previous_status as string) || 'planning';
  const { archive_previous_status: _, ...restSettings } = settings;

  const { error } = await supabase
    .from('planner_projects')
    .update({
      deleted_at: null,
      deleted_by: null,
      archive_purge_at: null,
      status: prevStatus,
      settings: restSettings,
      updated_at: new Date().toISOString(),
    })
    .eq('id', projectId)
    .not('deleted_at', 'is', null);

  if (error) throw new Error(error.message);

  invalidateProjectAliasCache(row.org_id ? String(row.org_id) : undefined);

  if (row.org_id) {
    rememberProjectOrg(projectId, row.org_id as string);
    void logAudit({
      orgId: row.org_id as string,
      action: 'project.restored',
      targetType: 'project',
      targetId: projectId,
      metadata: { name: row.name, restored_status: prevStatus },
    });
  }

  // Jika proyek ini memiliki kaitan dengan estimasi, sambungkan kembali
  try {
    const { data: proj } = await supabase
      .from('planner_projects')
      .select('source_estimation_id')
      .eq('id', projectId)
      .maybeSingle();

    if (proj?.source_estimation_id) {
      await supabase
        .from('planner_estimations')
        .update({
          status: 'converted',
          converted_project_id: projectId,
          project_id: projectId,
          updated_at: new Date().toISOString(),
        })
        .eq('id', proj.source_estimation_id);
    }
  } catch (relinkErr) {
    console.warn('Gagal menautkan ulang estimasi saat proyek dipulihkan:', relinkErr);
  }
}

export async function getProject(projectId: string, currency = 'IDR'): Promise<Project | null> {
  const { data, error } = await supabase
    .from('planner_projects')
    .select('*')
    .eq('id', projectId)
    .is('deleted_at', null)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (data) rememberProjectOrg((data as DbProject).id, (data as DbProject).org_id);
  return data ? toProject(data as DbProject, currency) : null;
}

export async function createProject(
  input: Parameters<typeof fromProjectInsert>[0],
  currency = 'IDR',
  planType?: string,
): Promise<Project> {
  await assertCanCreateProjectByEntitlement(input.org_id, planType);
  await assertCanCreateProject(input.org_id, planType);
  const payload = fromProjectInsert(input);
  const { data, error } = await supabase
    .from('planner_projects')
    .insert(payload)
    .select()
    .single();

  if (error) throw new Error(error.message);
  const created = data as DbProject;
  invalidateProjectAliasCache(created.org_id || input.org_id);
  rememberProjectOrg(created.id, created.org_id);
  void logAudit({
    orgId: created.org_id || input.org_id,
    actorId: created.created_by ?? input.created_by ?? null,
    action: 'project.created',
    targetType: 'project',
    targetId: created.id,
    metadata: { name: created.name, status: created.status },
  });
  return toProject(created, currency);
}

export async function updateProject(projectId: string, data: Partial<Project>, currency = 'IDR') {
  const payload = fromProjectUpdate(data);

  const { data: existingRow } = await supabase
    .from('planner_projects')
    .select('settings, created_at, planned_end, finance_report_month_manual')
    .eq('id', projectId)
    .maybeSingle();

  if (data.type !== undefined || data.contract_value !== undefined) {
    payload.settings = {
      ...((existingRow?.settings as Record<string, unknown>) || {}),
      ...(data.type !== undefined ? { type: data.type } : {}),
      ...(data.contract_value !== undefined ? { contract_value: data.contract_value } : {}),
    };
  }

  const manual = data.finance_report_month_manual ?? existingRow?.finance_report_month_manual;
  if (!manual && (data.end_date !== undefined || data.status !== undefined) && existingRow?.created_at) {
    const endDate = data.end_date ?? existingRow.planned_end;
    payload.finance_report_month = computeFinanceReportMonth(
      existingRow.created_at,
      endDate,
    );
  }

  const { data: row, error } = await supabase
    .from('planner_projects')
    .update(payload)
    .eq('id', projectId)
    .select()
    .single();

  if (error) throw new Error(error.message);
  const updated = row as DbProject;
  invalidateProjectAliasCache(updated.org_id);
  rememberProjectOrg(updated.id, updated.org_id);
  void logAudit({
    orgId: updated.org_id,
    action: 'project.updated',
    targetType: 'project',
    targetId: projectId,
    metadata: {
      name: updated.name,
      fields: Object.keys(data),
      ...(data.status !== undefined ? { status: data.status } : {}),
    },
  });
  return toProject(updated, currency);
}

/** @deprecated Gunakan archiveProject */
export async function deleteProject(projectId: string, userId?: string) {
  if (userId) {
    await archiveProject(projectId, userId);
    return;
  }
  let existing: { org_id?: string | null; name?: string | null } | null = null;
  try {
    const res = await supabase
      .from('planner_projects')
      .select('org_id, name')
      .eq('id', projectId)
      .maybeSingle();
    existing = (res.data as { org_id?: string | null; name?: string | null } | null) ?? null;
  } catch {
    existing = null;
  }
  const { error } = await supabase.from('planner_projects').delete().eq('id', projectId);
  if (error) throw new Error(error.message);
  invalidateProjectAliasCache(existing?.org_id ? String(existing.org_id) : undefined);
  if (existing?.org_id) {
    void logAudit({
      orgId: existing.org_id,
      action: 'project.deleted',
      targetType: 'project',
      targetId: projectId,
      metadata: { name: existing.name },
    });
  }
}

export async function getProjectStats(orgId: string) {
  const projects = await loadProjects(orgId);
  const active = projects.filter(p => p.status === 'active');
  const totalBudget = projects.reduce((s, p) => s + p.total_budget_planned, 0);
  const totalSpent = projects.reduce((s, p) => s + p.spent_amount, 0);
  const avgProgress = active.length
    ? active.reduce((s, p) => s + p.progress_percentage, 0) / active.length
    : 0;
  const atRisk = projects.filter(p => p.health_status === 'at_risk' || p.health_status === 'behind').length;

  return {
    totalProjects: projects.length,
    activeProjects: active.length,
    totalBudget,
    totalSpent,
    avgProgress,
    atRisk,
  };
}
