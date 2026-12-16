import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildAiUsageCsv,
  fetchSuperAdminAiUsageAnalytics,
  formatIdr,
  formatUsd,
  normalizeAiUsageAnalyticsReport,
} from './aiUsageAnalyticsService';
import SuperAdminAiUsagePanel from '../components/admin/SuperAdminAiUsagePanel';

describe('aiUsageAnalyticsService', () => {
  it('memformat USD & IDR dan merangkum report secara akurat', async () => {
    expect(formatUsd(0)).toBe('$0.00');
    expect(formatUsd(0.000123)).toBe('$0.000123');
    expect(formatIdr(16500)).toContain('16.500');

    const invoker = vi.fn(async () => ({
      data: {
        ok: true,
        days: 7,
        generatedAt: '2026-12-14T12:00:00Z',
        summary: {
          totalCalls: 4,
          successCalls: 3,
          failedCalls: 1,
          errorRatePct: 25,
          totalPromptTokens: 400,
          totalCompletionTokens: 120,
          totalTokens: 520,
          totalCostUsd: 0.002,
          totalCostIdr: 33,
          usdToIdrRate: 16500,
          freeCalls: 3,
          paidCalls: 1,
          avgLatencyMs: 910,
          p95LatencyMs: 1400,
        },
        openrouterAccount: {
          configured: true,
          source: 'platform_super_admin',
          keyHint: 'sk-...c401',
          isFreeTier: true,
          usageUsd: 0.12,
        },
        byOrg: [
          {
            orgId: 'org-a',
            orgName: 'UJI-Alpha',
            calls: 4,
            successCalls: 3,
            failedCalls: 1,
            totalTokens: 520,
            costUsd: 0.002,
            costIdr: 33,
            freeCalls: 3,
            paidCalls: 1,
          },
        ],
        byModel: [],
        byDay: [],
        recentLogs: [
          {
            id: 'log-1',
            createdAt: '2026-12-14T12:00:00Z',
            orgId: 'org-a',
            orgName: 'UJI-Alpha',
            userId: 'u-1',
            provider: 'openrouter',
            model: 'particle-ai/particle-1:free',
            isFree: true,
            success: true,
            promptTokens: 100,
            completionTokens: 40,
            totalTokens: 140,
            costUsd: 0,
            costIdr: 0,
            latencyMs: 850,
            errorMessage: null,
          },
        ],
      },
      error: null,
    }));

    const report = await fetchSuperAdminAiUsageAnalytics({ days: 7, orgId: 'org-a' }, invoker);
    expect(invoker).toHaveBeenCalledWith('planner-ai-proxy', {
      body: {
        action: 'usage_analytics',
        days: 7,
        org_id: 'org-a',
        include_openrouter_balance: true,
      },
    });
    expect(report.summary.totalTokens).toBe(520);
    expect(report.byOrg[0]?.orgName).toBe('UJI-Alpha');

    const csv = buildAiUsageCsv(report);
    expect(csv).toContain('UJI-Alpha');
    expect(csv).toContain('particle-ai/particle-1:free');
  });

  it('menangani respons error proxy dan fallback normalize kosong', async () => {
    const empty = normalizeAiUsageAnalyticsReport(null);
    expect(empty.summary.totalCalls).toBe(0);
    expect(empty.summary.usdToIdrRate).toBe(16500);

    await expect(
      fetchSuperAdminAiUsageAnalytics({}, async () => ({
        data: { error: 'Akses analisa pemakaian AI khusus Super Admin.' },
        error: null,
      })),
    ).rejects.toThrow('khusus Super Admin');
  });

  it('merender SuperAdminAiUsagePanel tanpa elemen dark mode dan menampilkan filter organisasi', () => {
    const html = renderToStaticMarkup(
      createElement(SuperAdminAiUsagePanel, {
        organizations: [{ id: 'org-a', name: 'UJI-Alpha', slug: 'uji-alpha' }],
      }),
    );
    expect(html).toContain('Mesin Pencatat');
    expect(html).toContain('UJI-Alpha');
    expect(html).toContain('Ekspor CSV');
    expect(html).toContain('Rantai Model Gratis Platform (:free)');
    expect(html).not.toContain('bg-slate-900');
  });
});
