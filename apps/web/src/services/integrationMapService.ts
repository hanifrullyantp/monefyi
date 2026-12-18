import { supabase } from '../lib/supabase';

export interface HealthCheckMetric {
  count: number;
  totalAmount?: number;
}

export interface IntegrationHealthSnapshot {
  checkedAt: string;
  costWithoutJournal: HealthCheckMetric;
  incomeWithoutJournal: HealthCheckMetric;
  opexWithoutJournal: HealthCheckMetric;
  transferWithoutJournal: HealthCheckMetric;
  payrollPaidWithoutJournal: HealthCheckMetric;
  unbalancedJournals: HealthCheckMetric;
  danglingJournals: HealthCheckMetric;
  completedProjectsUnclosed: HealthCheckMetric;
}

export interface SuperAdminVerifyResult {
  allowed: boolean;
  error?: string;
}

function parseMetric(raw: unknown): HealthCheckMetric {
  if (!raw || typeof raw !== 'object') return { count: 0, totalAmount: 0 };
  const obj = raw as Record<string, unknown>;
  const count = Number(obj.count) || 0;
  const hasAmount = obj.total_amount !== undefined && obj.total_amount !== null;
  return hasAmount
    ? { count, totalAmount: Number(obj.total_amount) || 0 }
    : { count };
}

/**
 * Memverifikasi hak akses super admin langsung di server PostgreSQL via RPC `is_super_admin()`.
 * Mengembalikan `allowed: true` hanya jika server secara eksplisit mengembalikan `true`.
 */
export async function verifySuperAdminServer(): Promise<SuperAdminVerifyResult> {
  const { data, error } = await supabase.rpc('is_super_admin');
  if (error) {
    return { allowed: false, error: error.message || 'Gagal memverifikasi otoritas super admin di server.' };
  }
  if (data !== true) {
    return { allowed: false, error: 'Akses ditolak di server: hanya super admin terverifikasi yang dapat membuka Peta Integrasi.' };
  }
  return { allowed: true };
}

export class HealthCheckRpcUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HealthCheckRpcUnavailableError';
  }
}

/**
 * Menjalankan health check integrasi keuangan langsung (read-only) di server via `admin_integration_health_check()`.
 */
export async function fetchIntegrationHealthCheck(): Promise<IntegrationHealthSnapshot> {
  const { data, error } = await supabase.rpc('admin_integration_health_check');

  if (error) {
    const code = (error as { code?: string }).code || '';
    const msg = error.message || 'Gagal menjalankan health check integrasi.';
    if (
      code === 'PGRST202'
      || code === '42883'
      || /could not find the function|does not exist/i.test(msg)
    ) {
      throw new HealthCheckRpcUnavailableError(
        'RPC server `admin_integration_health_check()` belum di-deploy ke database produksi.',
      );
    }
    throw new Error(msg);
  }

  if (!data || typeof data !== 'object') {
    throw new Error('Respons health check server tidak valid.');
  }

  const payload = data as Record<string, unknown>;
  return {
    checkedAt: String(payload.checked_at || new Date().toISOString()),
    costWithoutJournal: parseMetric(payload.cost_without_journal),
    incomeWithoutJournal: parseMetric(payload.income_without_journal),
    opexWithoutJournal: parseMetric(payload.opex_without_journal),
    transferWithoutJournal: parseMetric(payload.transfer_without_journal),
    payrollPaidWithoutJournal: parseMetric(payload.payroll_paid_without_journal),
    unbalancedJournals: parseMetric(payload.unbalanced_journals),
    danglingJournals: parseMetric(payload.dangling_journals),
    completedProjectsUnclosed: parseMetric(payload.completed_projects_unclosed),
  };
}
