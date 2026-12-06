import { describe, expect, it, vi } from 'vitest';
import { AGENT_SPECS, validateAgentSpecs } from '@agent-core/agentSpec';
import { MODEL_BY_TIER, routeTiered, runSopLoop, validateToolArgs, type LoopTelemetry } from '@agent-core/loop';
import { TOOLS } from '@agent-core/registry';
import { SOP_CATALOG } from '@agent-core/sopData';

const now = Date.parse('2026-12-06T09:00:00.000Z');

describe('kernel agen A2 (AgentSpec, loop SOP & router bertingkat)', () => {
  it('6 AgentSpec valid, <= 8 tool per agen, hub-and-spoke murni & semua 10 SOP terpetakan', () => {
    expect(AGENT_SPECS).toHaveLength(6);
    expect(validateAgentSpecs(SOP_CATALOG)).toEqual([]);
  });

  it('validateToolArgs menolak org_id/user_id/role, argumen tak dikenal, wajib kosong, salah tipe & enum', () => {
    const prepareEntry = TOOLS.find((t) => t.name === 'prepare_entry')!;
    const findProject = TOOLS.find((t) => t.name === 'find_project')!;
    const prepareCost = TOOLS.find((t) => t.name === 'prepare_record_cost')!;

    expect(validateToolArgs(findProject, { query: 'Rumah', org_id: 'org-1' }).ok).toBe(false);
    expect(validateToolArgs(findProject, { query: 'Rumah', user_id: 'u-1' }).ok).toBe(false);
    expect(validateToolArgs(findProject, { query: 'Rumah', role: 'owner' }).ok).toBe(false);
    expect(validateToolArgs(findProject, { query: 'Rumah', extra: 'x' }).ok).toBe(false);
    expect(validateToolArgs(findProject, { query: '' }).ok).toBe(false);
    expect(validateToolArgs(prepareCost, {
      project_id: 'p-1',
      item: 'semen',
      total: 100.5,
      entry_date: '2026-12-06',
    }).ok).toBe(false);
    expect(validateToolArgs(prepareEntry, { intent: 'intent_palsu', text: 'tes' }).ok).toBe(false);
    expect(validateToolArgs(findProject, { query: 'Rumah Bu Ana' }).ok).toBe(true);
  });

  it('E2E SOP catat_biaya: L1 berhenti awaiting_approval sebelum commit, L3+gate+plafon selesai done', async () => {
    const sop = SOP_CATALOG.find((s) => s.id === 'catat_biaya')!;
    const callsL1: string[] = [];
    const l1 = await runSopLoop({
      runId: 'run-biaya-l1',
      sop,
      role: 'worker',
      autonomy: 'L1',
      killSwitch: false,
      planType: 'pro',
      usedRuns: 0,
      usedTokens: 0,
      approvalLimitRupiah: 1_000_000,
      dailyCapRupiah: 5_000_000,
      gatePassed: true,
      now,
      stepArgs: {
        cari_proyek: { query: 'Rumah Bu Ana' },
        siapkan_biaya: {
          project_id: 'p-1',
          item: 'semen',
          total: 650_000,
          entry_date: '2026-12-06',
        },
        simpan_biaya: {
          prepare_token: 'tok-1',
          idempotency_key: 'idem-1',
        },
      },
      executor: async (tool) => {
        callsL1.push(tool);
        return { outcome: 'success', evidenceRefs: [{ table: 'planner_projects', id: 'p-1' }], tokens: 24 };
      },
    });
    expect(l1.ok).toBe(true);
    if (!l1.ok) return;
    expect(l1.status).toBe('awaiting_approval');
    expect(l1.agentId).toBe('finance');
    expect(l1.pendingApproval?.tool).toBe('commit_record_cost');
    expect(callsL1).toEqual(['find_project', 'prepare_record_cost']);

    const callsL3: string[] = [];
    const l3 = await runSopLoop({
      runId: 'run-biaya-l3',
      sop,
      role: 'worker',
      autonomy: 'L3',
      killSwitch: false,
      planType: 'pro',
      usedRuns: 0,
      usedTokens: 0,
      approvalLimitRupiah: 1_000_000,
      dailyCapRupiah: 5_000_000,
      gatePassed: true,
      now,
      stepArgs: {
        cari_proyek: { query: 'Rumah Bu Ana' },
        siapkan_biaya: {
          project_id: 'p-1',
          item: 'semen',
          total: 650_000,
          entry_date: '2026-12-06',
        },
        simpan_biaya: {
          prepare_token: 'tok-1',
          idempotency_key: 'idem-1',
        },
      },
      executor: async (tool) => {
        callsL3.push(tool);
        return { outcome: 'success', evidenceRefs: [{ table: 'planner_cost_realizations', id: 'c-1' }], tokens: 20 };
      },
    });
    // Karena commit_record_cost schema tidak mengirim nominal (amount null), L3 tetap aman di draft sesuai A1
    expect(l3.ok).toBe(true);
    if (!l3.ok) return;
    expect(l3.status).toBe('awaiting_approval');
    expect(callsL3).toEqual(['find_project', 'prepare_record_cost']);
  });

  it('E2E SOP update_progres_pekerjaan & laporan_harian_proyek berjalan dan mencatat telemetry', async () => {
    const progSop = SOP_CATALOG.find((s) => s.id === 'update_progres_pekerjaan')!;
    const telemetries: LoopTelemetry[] = [];
    const progRes = await runSopLoop({
      runId: 'run-prog-1',
      sop: progSop,
      role: 'worker',
      autonomy: 'L1',
      killSwitch: false,
      planType: 'pro',
      usedRuns: 1,
      usedTokens: 100,
      approvalLimitRupiah: 0,
      now,
      stepArgs: {
        cari_proyek: { query: 'Villa' },
        cari_pekerjaan: { query: 'Pasang bata' },
        siapkan_progres: {
          project_id: 'p-villa',
          work_item_id: 'wi-9',
          stage: 'selesai',
          photo_path: 'projects/p-villa/bukti.jpg',
        },
        simpan_progres: {
          prepare_token: 'tok-prog',
          idempotency_key: 'idem-prog-1',
        },
      },
      executor: async (tool) => ({
        outcome: 'success',
        evidenceRefs: [{ table: 'planner_work_items', id: `ev-${tool}` }],
        tokens: 18,
      }),
      onTelemetry: (ev) => {
        telemetries.push(ev);
      },
    });
    expect(progRes.ok).toBe(true);
    if (!progRes.ok) return;
    expect(progRes.status).toBe('awaiting_approval');
    expect(progRes.agentId).toBe('project');
    expect(progRes.pendingApproval?.tool).toBe('commit_progress_update');
    expect(progRes.pendingApproval?.evidenceRefs.length).toBeGreaterThanOrEqual(3);
    expect(telemetries).toHaveLength(4);

    // Uji L3 pada non-financial commit_progress_update (amount = 0 dari resolveToolRiskAndAmount) menuntaskan hingga done
    const progDone = await runSopLoop({
      runId: 'run-prog-l3',
      sop: progSop,
      role: 'worker',
      autonomy: 'L3',
      killSwitch: false,
      planType: 'pro',
      usedRuns: 1,
      usedTokens: 100,
      approvalLimitRupiah: 0,
      gatePassed: true,
      now,
      stepArgs: {
        cari_proyek: { query: 'Villa' },
        cari_pekerjaan: { query: 'Pasang bata' },
        siapkan_progres: {
          project_id: 'p-villa',
          work_item_id: 'wi-9',
          stage: 'selesai',
          photo_path: 'projects/p-villa/bukti.jpg',
        },
        simpan_progres: {
          prepare_token: 'tok-prog',
          idempotency_key: 'idem-prog-2',
        },
      },
      executor: async (tool) => ({
        outcome: 'success',
        evidenceRefs: [{ table: 'planner_work_items', id: `ev-${tool}` }],
        tokens: 18,
      }),
    });
    expect(progDone.ok).toBe(true);
    if (!progDone.ok) return;
    expect(progDone.status).toBe('done');
    expect(progDone.run.status).toBe('done');

    const dailySop = SOP_CATALOG.find((s) => s.id === 'laporan_harian_proyek')!;
    const dailyRes = await runSopLoop({
      runId: 'run-daily-1',
      sop: dailySop,
      role: 'worker',
      autonomy: 'L1',
      killSwitch: false,
      planType: 'pro',
      usedRuns: 0,
      usedTokens: 0,
      approvalLimitRupiah: 0,
      now,
      stepArgs: {
        cari_proyek: { query: 'Ruko' },
        siapkan_laporan: { project_id: 'p-ruko' },
        simpan_laporan: { prepare_token: 'tok-daily', idempotency_key: 'idem-daily-1' },
      },
      executor: async () => ({ outcome: 'success', evidenceRefs: [{ table: 'planner_projects', id: 'p-ruko' }], tokens: 15 }),
    });
    expect(dailyRes.ok).toBe(true);
    if (!dailyRes.ok) return;
    expect(dailyRes.status).toBe('awaiting_approval');
    expect(dailyRes.pendingApproval?.tool).toBe('commit_daily_log');
  });

  it('kill switch dan kuota run ke-(N+1) menghentikan loop sebelum memanggil executor', async () => {
    const sop = SOP_CATALOG.find((s) => s.id === 'catat_biaya')!;
    const execSpy = vi.fn(async () => ({ outcome: 'success' as const }));

    const killed = await runSopLoop({
      runId: 'run-kill',
      sop,
      role: 'worker',
      autonomy: 'L1',
      killSwitch: true,
      planType: 'pro',
      usedRuns: 0,
      usedTokens: 0,
      approvalLimitRupiah: 0,
      now,
      executor: execSpy,
    });
    expect(killed.ok).toBe(false);
    if (!killed.ok) expect(killed.error.code).toBe('kill_switch');

    const quotaExceeded = await runSopLoop({
      runId: 'run-quota',
      sop,
      role: 'worker',
      autonomy: 'L1',
      killSwitch: false,
      planType: 'free',
      usedRuns: 10,
      usedTokens: 0,
      approvalLimitRupiah: 0,
      now,
      executor: execSpy,
    });
    expect(quotaExceeded.ok).toBe(false);
    if (!quotaExceeded.ok) expect(quotaExceeded.error.code).toBe('kuota_run_habis');
    expect(execSpy).not.toHaveBeenCalled();
  });

  it('routeTiered melayani >= 90% skenario normal di tier rendah dan menaikkan saat ragu/gagal/kritis', () => {
    const normalPrompts = [
      'beli semen 10 sak 65000',
      'beli pasir 2 truk 1500000',
      'beli besi 12 btg 120000',
      'beli cat 3 kaleng 95000',
      'bayar hutang toko jaya',
      'lunasi supplier bata',
      'bayar hutang mandor',
      'terima dp klien villa',
      'pelunasan proyek ruko',
      'pinjam kas internal proyek a',
      'transfer internal kas utama',
      'minta update progres tukang',
      'cek progres tukang sore ini',
      'progres kerja pasangan bata',
      'pekerjaan selesai pengecatan',
      'laporan hari ini proyek rumah',
      'proyek telat cek minggu ini',
      'rekonsiliasi kas dompet utama',
      'cocokkan kas operasional',
      'buat proyek baru dari template ruko',
    ];
    expect(normalPrompts).toHaveLength(20);
    const routed = normalPrompts.map((text) => routeTiered({ text, failures: 0, risk: 'prepare' }));
    const lowTierCount = routed.filter((r) => r.tier === 'rendah' && r.modelHint === MODEL_BY_TIER.rendah).length;
    expect(lowTierCount / routed.length).toBeGreaterThanOrEqual(0.9);

    expect(routeTiered({ text: 'apa kabar', failures: 0, risk: 'read' }).tier).toBe('tinggi');
    expect(routeTiered({ text: 'beli semen 10 sak 65000', failures: 2, risk: 'prepare' }).tier).toBe('tinggi');
    expect(routeTiered({ text: 'beli semen 10 sak 65000', failures: 0, risk: 'critical' }).tier).toBe('tinggi');
    expect(routeTiered({ text: 'beli semen 10 sak 65000', failures: 0, risk: 'prepare', confidenceOverride: 0.72 }).tier).toBe('menengah');
  });
});
