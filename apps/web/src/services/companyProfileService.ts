import { supabase } from '../lib/supabase';
import type { CompanyProfile } from '@agent-core/profile';
import {
  inferProfileFromOrgData,
  nextProfileQuestion,
  type ProfileQuestion,
} from '@agent-core/profileBootstrap';

export type CompanyProfileVersionRow = {
  version: number;
  document: CompanyProfile;
  created_at: string;
};

export type LoadedCompanyProfile = {
  profile: CompanyProfile | null;
  version: number;
  updatedAt: string | null;
  versions: CompanyProfileVersionRow[];
};

export async function loadCompanyProfile(orgId: string): Promise<LoadedCompanyProfile> {
  const [{ data: activeRow, error: activeErr }, { data: historyRows, error: historyErr }] = await Promise.all([
    supabase
      .from('planner_company_profiles')
      .select('version, document, updated_at')
      .eq('org_id', orgId)
      .maybeSingle(),
    supabase
      .from('planner_company_profile_versions')
      .select('version, document, created_at')
      .eq('org_id', orgId)
      .order('version', { ascending: false })
      .limit(20),
  ]);

  if (activeErr) throw activeErr;
  if (historyErr) throw historyErr;

  return {
    profile: (activeRow?.document as CompanyProfile | undefined) ?? null,
    version: activeRow?.version != null ? Number(activeRow.version) : 0,
    updatedAt: activeRow?.updated_at ?? null,
    versions: (historyRows ?? []).map((row) => ({
      version: Number(row.version),
      document: row.document as CompanyProfile,
      created_at: String(row.created_at),
    })),
  };
}

export async function bootstrapCompanyProfileDraft(orgId: string): Promise<{
  draft: CompanyProfile;
  inferredFields: string[];
  missingQuestionIds: string[];
  nextQuestion: ProfileQuestion | null;
  currentVersion: number;
}> {
  const [{ data: org }, { data: projects }, { data: currentProfile }] = await Promise.all([
    supabase.from('planner_organizations').select('name, timezone').eq('id', orgId).maybeSingle(),
    supabase.from('planner_projects').select('id, name').eq('org_id', orgId).limit(50),
    supabase.from('planner_company_profiles').select('version, document').eq('org_id', orgId).maybeSingle(),
  ]);

  const projectRows = projects ?? [];
  const projectIds = projectRows.map((p) => String(p.id)).filter(Boolean);
  let costAmounts: number[] = [];

  if (projectIds.length > 0) {
    const { data: costs } = await supabase
      .from('planner_cost_realizations')
      .select('total_amount')
      .in('project_id', projectIds)
      .is('deleted_at', null)
      .limit(200);

    costAmounts = (costs ?? [])
      .map((row) => Number(row.total_amount))
      .filter((amount) => Number.isFinite(amount) && amount > 0);
  }

  const existingProfile = (currentProfile?.document as CompanyProfile | undefined) ?? null;
  const inferred = inferProfileFromOrgData({
    timezone: org?.timezone ?? null,
    projectNames: projectRows.map((p) => String(p.name ?? '')).filter(Boolean),
    costAmounts,
    existingProfile,
  });

  return {
    draft: inferred.profile,
    inferredFields: inferred.inferredFields,
    missingQuestionIds: inferred.missingQuestionIds,
    nextQuestion: nextProfileQuestion(inferred.profile),
    currentVersion: currentProfile?.version != null ? Number(currentProfile.version) : 0,
  };
}

export async function saveCompanyProfileVersion(
  orgId: string,
  document: CompanyProfile,
  expectedVersion: number | null = null,
): Promise<{ ok: boolean; org_id: string; version: number; document: CompanyProfile }> {
  const { data, error } = await supabase.rpc('planner_company_profile_upsert', {
    p_org_id: orgId,
    p_document: document,
    p_expected_version: expectedVersion,
  });
  if (error) throw error;
  return data as { ok: boolean; org_id: string; version: number; document: CompanyProfile };
}
