import { beforeEach, describe, expect, it } from 'vitest';

function ensureBrowserStorageShim(): void {
  const mem = new Map<string, string>();
  const storageShim: Storage = {
    get length() {
      return mem.size;
    },
    clear() {
      mem.clear();
    },
    getItem(k: string) {
      return mem.has(k) ? mem.get(k)! : null;
    },
    key(index: number) {
      return Array.from(mem.keys())[index] ?? null;
    },
    removeItem(k: string) {
      mem.delete(k);
    },
    setItem(k: string, v: string) {
      mem.set(k, String(v));
    },
  };
  if (typeof (globalThis as Record<string, unknown>).window === 'undefined') {
    (globalThis as Record<string, unknown>).window = {
      localStorage: storageShim,
      dispatchEvent: () => true,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      CustomEvent: class CustomEventPolyfill {
        type: string;
        detail: unknown;
        constructor(type: string, init?: { detail?: unknown }) {
          this.type = type;
          this.detail = init?.detail;
        }
      },
    };
  }
  if (typeof (globalThis as Record<string, unknown>).localStorage === 'undefined') {
    (globalThis as Record<string, unknown>).localStorage = storageShim;
  }
}

ensureBrowserStorageShim();

import { cariPengetahuanAplikasi } from '@agent-core/appKnowledgeSearch';
import { resolvePageContext } from '../../../../lib/chat/pageContextRegistry';
import { tryRunBizFinanceChatQuery } from '../../../../services/bizFinanceChatBridge';
import {
  isFinanceNotificationId,
  loadReadFinanceNotificationIds,
  markFinanceNotificationIdsRead,
  syncFinanceNotificationsToAppStore,
} from '../financeNotificationBridge';
import { useAppStore } from '../../../../store/appStore';
import type { ExtendedAgentOfficeRawData } from '../../../../services/hqAgentOfficeService';

const SAMPLE_RAW_DATA = {
  projects: [],
  financeTotals: { totalInflow: 120_000_000, totalOutflow: 75_000_000, netCash: 45_000_000 },
  receivables: [{ id: 'r1', debtor_name: 'Pak Ahmad', remaining_amount: 10_000_000, status: 'open' }],
} as unknown as ExtendedAgentOfficeRawData;

describe('BizFinance → NotificationPanel utama & App Knowledge & Chat AI bridge', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useAppStore.getState().setNotifications([
      {
        id: 'uuid-non-finance-1',
        type: 'update',
        title: 'Progres lapangan',
        message: 'Update pekerjaan proyek',
        read: false,
        created_at: '2026-12-08T00:00:00Z',
      },
    ]);
  });

  it('menyinkronkan notifikasi bizfin:* ke appStore tanpa menimpa notifikasi non-keuangan & menyimpan status baca', () => {
    expect(isFinanceNotificationId('bizfin:piutang-overdue')).toBe(true);
    expect(isFinanceNotificationId('uuid-non-finance-1')).toBe(false);

    syncFinanceNotificationsToAppStore([
      {
        id: 'bizfin:piutang-overdue',
        tipe: 'urgent',
        priority: 'high',
        title: '56 Piutang Lewat Jatuh Tempo',
        pesan: 'Total Rp 33.424.271 belum tertagih.',
        action_url: '/app/finance-v2/bisnis/piutang-hutang',
        tanggal: '2026-12-08',
        dibaca: false,
      },
    ]);

    const all = useAppStore.getState().notifications;
    expect(all.map(n => n.id)).toEqual(['bizfin:piutang-overdue', 'uuid-non-finance-1']);
    expect(useAppStore.getState().unreadCount).toBe(2);

    markFinanceNotificationIdsRead(['bizfin:piutang-overdue']);
    expect(loadReadFinanceNotificationIds().has('bizfin:piutang-overdue')).toBe(true);
  });

  it('resolvePageContext mengenali subhalaman Keuangan Bisnis secara spesifik', () => {
    const taxCtx = resolvePageContext({ pathname: '/app/finance-v2/bisnis/tax-center' });
    expect(taxCtx.domain).toBe('keuangan');
    expect(taxCtx.label).toBe('Keuangan Bisnis · Tax Center');
    expect(taxCtx.routeKey).toBe('keuangan_tax-center');

    const opexCtx = resolvePageContext({ pathname: '/app/finance-v2/bisnis/operasional' });
    expect(opexCtx.label).toBe('Keuangan Bisnis · Budgeting');
  });

  it('cariPengetahuanAplikasi menemukan materi BizFinance yang diadaptasi ke KB utama', () => {
    const q1 = cariPengetahuanAplikasi('cara pakai jurnal pembalik transaksi');
    expect(q1.found).toBe(true);
    expect(q1.matches[0]?.entry.id).toBe('kb-finance-transaksi-grid');

    const q2 = cariPengetahuanAplikasi('bagaimana cara cek estimasi pph final tax center');
    expect(q2.found).toBe(true);
    expect(q2.matches[0]?.entry.id).toBe('kb-finance-tax-center');

    const q3 = cariPengetahuanAplikasi('cara baca neraca buku besar');
    expect(q3.found).toBe(true);
    expect(q3.matches[0]?.entry.id).toBe('kb-finance-neraca-f1');
  });

  it('tryRunBizFinanceChatQuery menjawab query keuangan BizFinance dengan aman pada mode demo/offline', async () => {
    const resAnalisa = await tryRunBizFinanceChatQuery({
      lower: 'analisa keuangan',
      orgId: 'demo',
      demoActive: true,
      rawData: SAMPLE_RAW_DATA,
    });
    expect(resAnalisa).not.toBeNull();
    expect(resAnalisa?.content).toContain('45.000.000');

    const resNeraca = await tryRunBizFinanceChatQuery({
      lower: 'tampilkan posisi neraca',
      orgId: 'demo',
      demoActive: true,
      rawData: SAMPLE_RAW_DATA,
    });
    expect(resNeraca?.blocks.some(b => b.type === 'tautan_halaman')).toBe(true);

    const resHutang = await tryRunBizFinanceChatQuery({
      lower: 'daftar hutang aktif',
      orgId: 'demo',
      demoActive: true,
      rawData: SAMPLE_RAW_DATA,
    });
    expect(resHutang?.content).toContain('Piutang & Hutang');

    const resPajak = await tryRunBizFinanceChatQuery({
      lower: 'estimasi pph final',
      orgId: 'demo',
      demoActive: true,
      rawData: SAMPLE_RAW_DATA,
    });
    expect(resPajak?.content).toContain('PPh Final 0,5%');
  });
});

