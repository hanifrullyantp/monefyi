import { beforeEach, describe, expect, it, vi } from 'vitest';
import { dispatchFrame } from '../dispatch';
import type { EntityPoolData } from '../entityResolver';
import type { IntentFrame } from '@agent-core/intent/schema';
import { useChatWorkspaceStore } from '@/store/chatWorkspaceStore';
import type { Project } from '@/store/appStore';

function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    id: 'p-anggrek',
    tenant_id: 't1',
    name: 'Proyek Anggrek',
    code: 'P-001',
    client_name: 'Bu Maya',
    type: 'renovasi',
    status: 'active',
    start_date: '2026-12-01',
    end_date: '2027-01-31',
    total_budget_planned: 10_000_000,
    currency: 'IDR',
    progress_percentage: 0,
    health_status: 'on_track',
    planned_progress: 0,
    spent_amount: 0,
    total_received: 0,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

const sampleProject: Project = makeProject();

const pool: EntityPoolData = {
  projects: [sampleProject],
  estimations: [],
};

describe('R4 F2 — dispatchFrame', () => {
  beforeEach(() => {
    const ws = useChatWorkspaceStore.getState();
    ws.hydrateSync('org-test', 'user-test');
  });

  it('mengeksekusi kalimat majemuk dan menggabungkan blok serta melaporkan span tak tertangani', async () => {
    const called: string[] = [];
    const runner = vi.fn(async (canonicalText: string) => {
      called.push(canonicalText);
      return {
        content: `OK: ${canonicalText}`,
        blocks: [{ v: 1 as const, type: 'teks' as const, content: `OK: ${canonicalText}` }],
        toolSteps: [`run:${canonicalText}`],
        modelUsed: 'TestRunner',
        degraded: false,
      };
    });

    const frame: IntentFrame = {
      steps: [
        {
          intent: 'tanya_data',
          target: 'hutang',
          entities: { pihak: 'CV Mawar' },
          span: 'cek tagihan CV Mawar',
        },
        {
          intent: 'tanya_data',
          target: 'stok',
          entities: { item: 'kabel' },
          span: 'lihat stok kabel',
        },
      ],
      confidence: 0.9,
    };

    const res = await dispatchFrame(
      frame,
      {
        sessionId: 'sess-compound',
        originalText: 'cek tagihan CV Mawar, lihat stok kabel, dan buatkan kopi panas',
        data: pool,
        focus: { project: null, estimation: null },
      },
      runner,
    );

    expect(called).toEqual(['cek hutang ke CV Mawar', 'cek stok kabel']);
    expect(res?.content).toContain('OK: cek hutang ke CV Mawar');
    expect(res?.content).toContain('OK: cek stok kabel');
    expect(res?.content).toContain('Bagian yang belum saya kerjakan');
    expect(res?.content).toContain('buatkan kopi panas');
  });

  it('meminta klarifikasi proyek ketika slot proyek wajib kosong', async () => {
    const runner = vi.fn(async () => null);
    const frame: IntentFrame = {
      steps: [
        {
          intent: 'tanya_data',
          target: 'rap',
          entities: {},
          span: 'lihat daftar rap',
        },
      ],
      confidence: 0.9,
    };

    const res = await dispatchFrame(
      frame,
      {
        sessionId: 'sess-missing-proj',
        originalText: 'lihat daftar rap',
        data: pool,
        focus: { project: null, estimation: null },
      },
      runner,
    );

    expect(runner).not.toHaveBeenCalled();
    expect(res?.blocks?.some((b) => b.type === 'pertanyaan_dengan_tombol')).toBe(true);
  });

  it('menangani batal dan revisi_draf secara deterministik tanpa LLM tambahan', async () => {
    const ws = useChatWorkspaceStore.getState();
    const sess = ws.createSession({ title: 'Uji Revisi' });
    ws.appendUserMessage({ sessionId: sess.id, content: 'catat beli engsel 100rb di Proyek Anggrek' });
    const draftMsg = ws.appendAssistantMessage({
      sessionId: sess.id,
      content: 'Pratinjau disiapkan.',
      blocks: [
        {
          v: 1,
          type: 'pratinjau_realisasi',
          batchId: 'batch-rev-1',
          idempotencyHash: 'hash-1',
          sourceText: 'catat beli engsel 100rb di Proyek Anggrek',
          projects: [{ id: 'p-anggrek', name: 'Proyek Anggrek' }],
          preview: {
            batchId: 'batch-rev-1',
            idempotencyHash: 'hash-1',
            sourceTextHash: 'src-hash-1',
            inheritedContextSummary: [],
            sourceLineCount: 1,
            rows: [
              {
                rowId: 'r1',
                sourceRowId: 'sr1',
                lineNumber: 1,
                rawLine: 'engsel 100rb',
                date: '2026-12-16',
                dateMissing: false,
                dateInherited: false,
                item: 'engsel',
                normalizedItem: 'engsel',
                subItems: [],
                quantity: 1,
                unit: 'pcs',
                unitPrice: 100_000,
                nominal: 100_000,
                nominalAmbiguous: false,
                projectId: 'p-anggrek',
                projectName: 'Proyek Anggrek',
                projectHint: 'Proyek Anggrek',
                category: 'bahan',
                isSalarySensitive: false,
                salaryRestricted: false,
                fundingType: 'kas',
                fundingPartyId: null,
                fundingPartyName: null,
                offerCreatePayable: false,
                ambiguousParenthetical: null,
                rapItemId: null,
                rapItemName: null,
                rapPlannedTotal: null,
                rapDiff: null,
                matchStatus: 'tanpa_rap',
                possibleDuplicate: false,
                needsCheck: false,
                needsCheckReasons: [],
                readyToApprove: true,
                idempotencyKey: 'idem-r1',
              },
            ],
            totalNominal: 100_000,
            readyCount: 1,
            readyTotalNominal: 100_000,
            needsCheckCount: 0,
            rapMatchedCount: 0,
            rapMatchRatePct: 0,
            questions: [],
            suppressedQuestionsCount: 0,
            summaryQuestionNote: null,
            suggestedRules: [],
            blockedReasons: [],
          },
          status: 'menunggu',
        },
      ],
    });

    const runner = vi.fn(async (canonicalText: string) => ({
      content: `Pratinjau baru: ${canonicalText}`,
      blocks: [{ v: 1 as const, type: 'teks' as const, content: `Pratinjau baru: ${canonicalText}` }],
      toolSteps: ['fresh'],
      modelUsed: 'TestRunner',
      degraded: false,
    }));

    const revRes = await dispatchFrame(
      {
        steps: [
          {
            intent: 'revisi_draf',
            entities: { nominal_teks: '250rb' },
            span: 'ubah nominal jadi 250rb',
          },
        ],
        confidence: 0.9,
      },
      {
        sessionId: sess.id,
        originalText: 'ubah nominal jadi 250rb',
        data: pool,
        focus: { project: null, estimation: null },
      },
      runner,
    );

    expect(runner).toHaveBeenCalledWith('catat biaya engsel Rp 250.000 di Proyek Anggrek');
    expect(revRes?.content).toContain('Rp 250.000');

    const updatedMsgs = useChatWorkspaceStore.getState().messagesBySession[sess.id];
    const updatedDraftMsg = updatedMsgs.find((m) => m.id === draftMsg.id);
    expect(updatedDraftMsg?.blocks[0]).toMatchObject({ type: 'pratinjau_realisasi', status: 'dibatalkan' });

    // Now test batal when a kartu_tindakan is menunggu
    const todoMsg = ws.appendAssistantMessage({
      sessionId: sess.id,
      content: 'Pratinjau tugas.',
      blocks: [
        {
          v: 1,
          type: 'kartu_tindakan',
          actionId: 'act-todo-1',
          title: 'Buat tugas: cek pintu',
          summary: 'Tambah tugas',
          preview: 'cek pintu',
          reversible: true,
          intentKey: 'create_todo',
          status: 'menunggu',
        },
      ],
    });

    const cancelRes = await dispatchFrame(
      { steps: [{ intent: 'batal', entities: {}, span: 'batalkan saja' }], confidence: 0.95 },
      {
        sessionId: sess.id,
        originalText: 'batalkan saja',
        data: pool,
        focus: { project: null, estimation: null },
      },
      runner,
    );
    expect(cancelRes?.content).toContain('dibatalkan');
    const updatedTodoMsg = useChatWorkspaceStore
      .getState()
      .messagesBySession[sess.id]
      .find((m) => m.id === todoMsg.id);
    expect(updatedTodoMsg?.blocks[0]).toMatchObject({ type: 'kartu_tindakan', status: 'dibatalkan' });
  });
});
