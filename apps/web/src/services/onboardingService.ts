import { supabase } from '../lib/supabase';
import { config } from '../lib/config';
import { assertNoDbError, extractInvokeErrorMessage, sanitizeEdgeInvokeError } from '../lib/supabaseErrors';

async function invokeFn<T>(name: string, body?: Record<string, unknown>): Promise<T> {
  const fallback = 'Permintaan ke server gagal diproses. Coba muat ulang atau periksa sesi akun Anda.';
  const { data, error } = await supabase.functions.invoke(name, { body: body || {} });
  if (error) throw new Error(await extractInvokeErrorMessage(error, fallback));
  if (data?.error) throw new Error(sanitizeEdgeInvokeError(String(data.error), fallback));
  return data as T;
}

export async function createOwnerOrg(params: {
  org_name: string;
  industry?: string;
  team_size?: string;
  timezone?: string;
  currency?: string;
  business_type?: string;
  name?: string;
}) {
  return invokeFn<{ org: Record<string, unknown> }>(config.fnCreateOwnerOrg, params);
}

export async function validateInvitation(params: { token?: string; code?: string }) {
  return invokeFn<Record<string, unknown>>(config.fnValidateInvitation, params);
}

export async function acceptInvitation(params: { token?: string; code?: string; name?: string }) {
  return invokeFn<{ org_id: string; role: string; org_name?: string }>(
    config.fnAcceptInvitation,
    params,
  );
}

export async function completeOwnerOnboarding(orgId: string, updates: {
  logo_url?: string;
  brand_color?: string;
  timezone?: string;
}) {
  const { error } = await supabase
    .from('planner_organizations')
    .update({ ...updates, onboarding_completed: true })
    .eq('id', orgId);
  if (error) throw new Error(error.message);
}

export async function completeMemberOnboarding(userId: string, updates: {
  position?: string;
  department?: string;
  phone?: string;
  bio?: string;
}) {
  const { error: memberErr } = await supabase
    .from('planner_org_members')
    .update(updates)
    .eq('user_id', userId)
    .eq('status', 'active');
  assertNoDbError(memberErr);

  const { error: profileErr } = await supabase
    .from('profiles')
    .update({ onboarding_completed: true })
    .eq('id', userId);
  assertNoDbError(profileErr);
}

export async function tryDomainJoin() {
  return invokeFn<{ joined: boolean; org_id?: string }>(config.fnTryDomainJoin, {});
}

export async function updateLastActive(userId: string, orgId: string) {
  const { error } = await supabase
    .from('planner_org_members')
    .update({ last_active_at: new Date().toISOString() })
    .eq('user_id', userId)
    .eq('org_id', orgId);
  assertNoDbError(error);
}
