import { beforeEach, describe, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

function ensureBrowserStorageShim(): void {
  const mem = new Map<string, string>();
  const storageShim: Storage = {
    get length() { return mem.size; },
    clear() { mem.clear(); },
    getItem(k: string) { return mem.has(k) ? mem.get(k)! : null; },
    key(i: number) { return Array.from(mem.keys())[i] ?? null; },
    removeItem(k: string) { mem.delete(k); },
    setItem(k: string, v: string) { mem.set(k, String(v)); },
  };
  if (typeof (globalThis as Record<string, unknown>).window === 'undefined') {
    (globalThis as Record<string, unknown>).window = {
      localStorage: storageShim,
      dispatchEvent: () => true,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      CustomEvent: class { type: string; detail: unknown; constructor(type: string, init?: { detail?: unknown }) { this.type = type; this.detail = init?.detail; } },
    };
  }
}
ensureBrowserStorageShim();

import { buildLocalFallbackOfficeRawData } from '../../../services/hqAgentOfficeService';
import { runChatCommand } from '../../../services/chatCommandEngine';
import { useChatWorkspaceStore } from '../../../store/chatWorkspaceStore';
import { useAppStore } from '../../../store/appStore';

function makeFixtureRawData() {
  const projects = [
    {
      id: 'proj-a', tenant_id: 'demo', name: 'Renovasi Rumah Kemang', code: 'PRJ-01',
      client_name: 'Ibu Sari', type: 'Renovasi', status: 'active' as const,
      progress_percentage: 45, planned_progress: 50, health_status: 'on_track' as const,
      total_budget_planned: 100_000_000, spent_amount: 35_000_000, total_received: 50_000_000,
      currency: 'IDR', start_date: '2026-10-01', end_date: '2026-12-30',
      created_at: '2026-10-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z',
    },
    {
      id: 'proj-b', tenant_id: 'demo', name: 'Kitchen Set BSD', code: 'PRJ-02',
      client_name: 'Pak Hendra', type: 'Interior', status: 'active' as const,
      progress_percentage: 70, planned_progress: 65, health_status: 'on_track' as const,
      total_budget_planned: 45_000_000, spent_amount: 20_000_000, total_received: 30_000_000,
      currency: 'IDR', start_date: '2026-11-01', end_date: '2026-12-15',
      created_at: '2026-11-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z',
    },
  ];
  const transactions = [
    { id: 'tx-1', project_id: 'proj-a', type: 'income' as const, category: 'Termin', account: 'BCA Usaha', description: 'DP Proyek Kemang', amount: 50_000_000, date: '2026-12-01', created_at: '2026-12-01T08:00:00Z' },
    { id: 'tx-2', project_id: 'proj-a', type: 'expense' as const, category: 'Material', account: 'Kas Lapangan', description: 'Beli semen & bata', amount: 12_000_000, date: '2026-12-02', created_at: '2026-12-02T09:00:00Z' },
  ];
  useAppStore.setState({ projects, transactions, todos: [] });
  return buildLocalFallbackOfficeRawData({
    orgId: 'demo', orgName: 'Kontraktor Demo', demoActive: true,
    projects, transactions: transactions.map((t) => ({ type: t.type, amount: t.amount, date: t.date })), todos: [],
  });
}

describe('probe live skenario', () => {
  beforeEach(() => {
    if (typeof window !== 'undefined') window.localStorage.clear();
    useChatWorkspaceStore.setState({
      orgId: 'demo', userId: 'owner', hydratedKey: null, sessions: [], messagesBySession: {},
      activeSessionId: null, readOnlyAiMode: false, autoApproveRules: [], snoozedUntilByKey: {},
      scrollTopBySession: {}, pendingPrefill: null,
    });
  });

  it('jalankan semua giliran skenario', async () => {
    const rawData = makeFixtureRawData();
    const file = path.resolve(__dirname, '../../../../../../docs/agent/uji/audit-chat/skenario.jsonl');
    const rows = fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    const sess = useChatWorkspaceStore.getState().createSession({ activate: true });
    const errors: string[] = [];
    const empties: string[] = [];
    const slow: string[] = [];
    const samples: Record<string, { input: string; content: string; blocks: string[] }> = {};
    let count = 0;
    for (const r of rows) {
      if (r.id.startsWith('ADP-')) continue;
      for (const turn of r.giliran as string[]) {
        if (!turn || turn.startsWith('[SLOT')) continue;
        count += 1;
        const t0 = Date.now();
        try {
          const reply = await runChatCommand({
            sessionId: sess.id, text: turn, pageContext: null, rawData, orgId: 'demo', demoActive: true,
          });
          const dt = Date.now() - t0;
          if (dt > 1500) slow.push(`${r.id} ${dt}ms: ${turn.slice(0, 60)}`);
          if (!reply || !String(reply.content || '').trim()) empties.push(`${r.id}: ${turn.slice(0, 80)}`);
          if (!samples[r.bagian] && reply) samples[r.bagian] = { input: turn, content: String(reply.content).slice(0, 220), blocks: reply.blocks.map((b) => b.type) };
        } catch (e) {
          errors.push(`${r.id} (${r.bagian}) "${turn.slice(0, 80)}" -> ${(e as Error).message}`);
        }
      }
    }
    console.log('TOTAL', count, 'ERRORS', errors.length, 'EMPTY', empties.length, 'SLOW', slow.length);
    console.log('ERRORS:', errors.slice(0, 40).join('\n'));
    console.log('EMPTIES:', empties.slice(0, 40).join('\n'));
    console.log('SLOW:', slow.slice(0, 20).join('\n'));
    console.log('SAMPLES:', JSON.stringify(samples, null, 1));
  }, 600000);
});
