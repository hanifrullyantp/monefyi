import { beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const rpcMock = vi.fn();

vi.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: (...args: unknown[]) => rpcMock(...args),
  },
}));

import {
  computeIntegrationSummary,
  INTEGRATION_ARROWS,
  INTEGRATION_FLOW_META,
} from '../../data/integrationMapData';
import {
  fetchIntegrationHealthCheck,
  HealthCheckRpcUnavailableError,
  verifySuperAdminServer,
} from '../integrationMapService';

describe('Tahap 2 — Peta Integrasi Developer Admin', () => {
  beforeEach(() => {
    rpcMock.mockReset();
  });

  it('1. Data integrasi tunggal memiliki tepat 28 panah (A-E), seluruh field terisi, dan bebas secret/API key', () => {
    expect(INTEGRATION_ARROWS).toHaveLength(28);
    expect(INTEGRATION_FLOW_META).toHaveLength(5);

    const ids = new Set<string>();
    const secretPattern = /(eyJ[A-Za-z0-9_-]{10,}|sk-[A-Za-z0-9]{10,}|AIza[0-9A-Za-z_-]{10,}|sb_secret_[A-Za-z0-9_-]+|SUPABASE_SERVICE_ROLE_KEY\s*=)/;

    for (const arrow of INTEGRATION_ARROWS) {
      expect(arrow.id).toBeTruthy();
      expect(ids.has(arrow.id)).toBe(false);
      ids.add(arrow.id);
      expect(arrow.dari.trim().length).toBeGreaterThan(0);
      expect(arrow.ke.trim().length).toBeGreaterThan(0);
      expect(arrow.bukti.trim().length).toBeGreaterThan(0);
      expect(arrow.kekurangan.trim().length).toBeGreaterThan(0);
      expect(arrow.langkahPerbaikan.trim().length).toBeGreaterThan(0);
      expect(arrow.tanggalCek).toMatch(/^\d{4}-\d{2}-\d{2}$/);

      const combined = `${arrow.bukti} ${arrow.kekurangan} ${arrow.langkahPerbaikan}`;
      expect(combined).not.toMatch(secretPattern);
    }
  });

  it('2. computeIntegrationSummary menghitung jumlah status & persentase siap secara otomatis tanpa hardcode', () => {
    const sum = computeIntegrationSummary(INTEGRATION_ARROWS);
    expect(sum.total).toBe(INTEGRATION_ARROWS.length);
    expect(sum.siap + sum.sebagian + sum.belumRusak + sum.belumDicek).toBe(sum.total);
    expect(sum.persentaseSiap).toBe(Math.round((sum.siap / sum.total) * 1000) / 10);

    const customSum = computeIntegrationSummary(INTEGRATION_ARROWS.slice(0, 4));
    expect(customSum.total).toBe(4);
    expect(customSum.siap + customSum.sebagian + customSum.belumRusak + customSum.belumDicek).toBe(4);
  });

  it('3. verifySuperAdminServer mengizinkan hanya bila server is_super_admin() === true', async () => {
    rpcMock.mockResolvedValueOnce({ data: true, error: null });
    await expect(verifySuperAdminServer()).resolves.toEqual({ allowed: true });
    expect(rpcMock).toHaveBeenCalledWith('is_super_admin');

    rpcMock.mockResolvedValueOnce({ data: false, error: null });
    const denied = await verifySuperAdminServer();
    expect(denied.allowed).toBe(false);
    expect(denied.error).toMatch(/ditolak/i);

    rpcMock.mockResolvedValueOnce({ data: null, error: { message: 'jwt expired' } });
    const errored = await verifySuperAdminServer();
    expect(errored.allowed).toBe(false);
    expect(errored.error).toContain('jwt expired');
  });

  it('4. fetchIntegrationHealthCheck memetakan metrik server & menangani RPC belum ter-deploy atau ditolak', async () => {
    rpcMock.mockResolvedValueOnce({
      data: {
        checked_at: '2026-12-09T15:00:00+07:00',
        cost_without_journal: { count: 2, total_amount: 15000000 },
        income_without_journal: { count: 7, total_amount: 198200000 },
        opex_without_journal: { count: 3, total_amount: 1014000 },
        transfer_without_journal: { count: 29, total_amount: 20467120 },
        payroll_paid_without_journal: { count: 0, total_amount: 0 },
        unbalanced_journals: { count: 0 },
        dangling_journals: { count: 51, total_amount: 89678994 },
        completed_projects_unclosed: { count: 14 },
      },
      error: null,
    });

    const snap = await fetchIntegrationHealthCheck();
    expect(snap.checkedAt).toBe('2026-12-09T15:00:00+07:00');
    expect(snap.costWithoutJournal).toEqual({ count: 2, totalAmount: 15000000 });
    expect(snap.transferWithoutJournal).toEqual({ count: 29, totalAmount: 20467120 });
    expect(snap.payrollPaidWithoutJournal).toEqual({ count: 0, totalAmount: 0 });
    expect(snap.unbalancedJournals).toEqual({ count: 0 });
    expect(snap.danglingJournals).toEqual({ count: 51, totalAmount: 89678994 });
    expect(snap.completedProjectsUnclosed).toEqual({ count: 14 });

    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { code: 'PGRST202', message: 'Could not find the function public.admin_integration_health_check' },
    });
    await expect(fetchIntegrationHealthCheck()).rejects.toBeInstanceOf(HealthCheckRpcUnavailableError);

    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { code: '42501', message: 'forbidden_super_admin_only' },
    });
    await expect(fetchIntegrationHealthCheck()).rejects.toThrow('forbidden_super_admin_only');
  });

  it('5. Uji Struktural SQL migrasi 20261209121000 mengunci RPC ke is_super_admin() dan mencabut akses anon/public', () => {
    const sqlPath = path.resolve(
      process.cwd(),
      '../../my-supabase-project/supabase/migrations/20261209121000_admin_integration_health_check_rpc.sql',
    );
    const sql = fs.readFileSync(sqlPath, 'utf8');
    expect(sql).toContain('public.is_super_admin()');
    expect(sql).toContain("ERRCODE = '42501'");
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.admin_integration_health_check() FROM PUBLIC, anon');
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.admin_integration_health_check() TO authenticated');
  });
});
