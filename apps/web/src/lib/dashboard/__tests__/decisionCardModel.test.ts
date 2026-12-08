import { describe, expect, it } from 'vitest';
import { buildStructuredDecisionView } from '../decisionCardModel';
import type { Decision, ProjectItem } from '../futuristicAdapter';

const SAMPLE_PROJECTS: ProjectItem[] = [
  {
    id: 'proj-kanopi-ws',
    name: 'Kanopi Workshop',
    code: 'P-101',
    agent: 'proyek',
    type: 'Proyek Aktif',
    isActive: true,
    rawStatus: 'active',
    progress: 80,
    budget: 'Rp 25 jt',
    spent: 'Rp 18 jt',
    deviation: 0,
    status: 'aman',
    milestone: 'Target 2026-12-20',
    crew: 'Tim Workshop',
    term: 'Progres 80%',
    risk: 10,
    action: 'Pantau',
    dataAccuracy: { pct: 75, completed: 3, total: 4, checks: [], missing: ['Absensi'] },
  },
];

describe('decisionCardModel (3-second decision card)', () => {
  it('parses raw live piutang screenshot string without DRAF aman and with honest Rupiah formatting', () => {
    const decision: Decision = {
      id: 'inbox:1',
      agentId: 'keuangan',
      kind: 'agent_action',
      title: 'Tindak Lanjut Piutang: WORKSHOP : Galvanis 3030 1mm 16 btg kanopi workshop',
      detail:
        'DRAF aman (belum ada pesan terkirim / belum ada jurnal): tagihan Rp 1,504,000 jatuh tempo 2026-06-26 dari total 52 piutang lewat tempo.',
      impact: 'Menjaga kas senilai Rp 1.504.000 tetap aman.',
      cost: 'Rp 1.504.000',
      exactAmountRp: 1_504_000,
      priority: 'Tinggi',
      requested: '2026-12-07',
      sopCode: 'INBOX-FINANCE',
      sop: 'Usulan ini berdampak langsung ke operasional atau keuangan.',
    };

    const view = buildStructuredDecisionView(decision, SAMPLE_PROJECTS, 'Keuangan');

    expect(view.headline).toMatch(/Konfirmasi Piutang/i);
    expect(view.projectName).toBe('Kanopi Workshop');
    expect(view.projectId).toBe('proj-kanopi-ws');
    expect(view.subjectLabel).toBe('Piutang');
    expect(view.subjectValue).toBe('WORKSHOP : Galvanis 3030 1mm 16 btg kanopi workshop');
    expect(view.amountText).toBe('Rp 1.504.000');
    expect(view.openSourceLabel).toBe('Buka Piutang');
    expect(view.openSourceKind).toBe('receivables');

    // Harus menghapus kalimat membingungkan "DRAF aman (...):"
    expect(view.purposeSummary).not.toContain('DRAF aman');
    expect(view.purposeSummary).not.toContain('belum ada jurnal');
    expect(view.purposeSummary).toContain('Rp 1.504.000');
    expect(view.purposeSummary).toContain('26 Jun 2026');
    expect(view.purposeSummary).toContain('52 piutang lewat tempo');

    // Harus memiliki Alasan, Dampak, dan opsi Yang akan dilakukan dengan default pemutihan/koreksi
    expect(view.reasonText.length).toBeGreaterThan(20);
    expect(view.impactText).toContain('Rp 1.504.000');
    expect(view.actionOptions.length).toBe(3);
    const defaultOpt = view.actionOptions.find((o) => o.isDefault);
    expect(defaultOpt?.id).toBe('mark_internal_writeoff');
  });

  it('defaults to customer collection task for normal customer receivables', () => {
    const decision: Decision = {
      id: 'inbox:2',
      agentId: 'keuangan',
      kind: 'finance_reminder',
      title: 'Tindak Lanjut Piutang: Ibu Sari - Renovasi Dapur',
      detail: 'tagihan Rp 5,250,000 jatuh tempo 2026-11-30.',
      impact: 'Menjaga arus kas proyek.',
      cost: 'Rp 5.250.000',
      exactAmountRp: 5_250_000,
      priority: 'Normal',
      requested: '2026-12-08',
      sopCode: 'FIN-1',
      sop: 'Menunggu konfirmasi.',
    };

    const view = buildStructuredDecisionView(decision, SAMPLE_PROJECTS, 'Keuangan');
    expect(view.headline).toBe('Konfirmasi Piutang');
    expect(view.amountText).toBe('Rp 5.250.000');
    const defaultOpt = view.actionOptions.find((o) => o.isDefault);
    expect(defaultOpt?.id).toBe('create_collection_task');
    expect(defaultOpt?.buttonLabel).toContain('tidak kirim pesan');
  });
});
