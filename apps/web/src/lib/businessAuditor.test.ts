import { describe, expect, it } from 'vitest';
import {
  BUSINESS_HEALTH_FORMULA,
  NOTICE_THRESHOLDS,
  runBusinessAudit,
  type BusinessAuditSnapshot,
} from '@agent-core/businessAuditor';

function makeCleanSnapshot(): BusinessAuditSnapshot {
  return {
    orgId: 'org-clean-1',
    todayIso: '2026-12-07',
    projects: [
      {
        id: 'proj-1',
        name: 'Renovasi Villa Ubud',
        client_name: 'Ibu Sari',
        planned_start: '2026-10-01',
        planned_end: '2026-12-30',
        status: 'active',
        progress_pct: 60,
        total_budget: 200_000_000,
        total_spent: 50_000_000,
        total_received: 100_000_000,
        updated_at: '2026-12-06T08:00:00Z',
      },
    ],
    workItems: [
      {
        id: 'wi-1',
        project_id: 'proj-1',
        name: 'Pekerjaan Struktur',
        planned_start: '2026-10-01',
        planned_end: '2026-12-20',
        weight: 100,
        progress_pct: 60,
        status: 'in_progress',
        assigned_member_id: 'mem-1',
      },
    ],
    rapItems: [
      { id: 'rap-1', project_id: 'proj-1', name: 'Besi & Semen', quantity: 100, unit_price: 800_000 },
    ],
    costRealizations: [
      {
        id: 'cost-1',
        project_id: 'proj-1',
        rap_item_id: 'rap-1',
        date: '2026-12-05',
        description: 'Pembelian semen tahap 1',
        total_amount: 50_000_000,
        receipt_url: 'https://storage.local/nota-1.jpg',
        party_id: 'party-1',
        journal_entry_id: 'j-1',
      },
    ],
    dailyLogs: [
      {
        id: 'log-1',
        project_id: 'proj-1',
        work_item_id: 'wi-1',
        date: '2026-12-06',
        description: 'Cor kolom lantai 1 selesai',
        progress_increment: 10,
        photo_urls: ['https://storage.local/foto-1.jpg'],
      },
    ],
    projectIncomes: [
      { id: 'inc-1', project_id: 'proj-1', date: '2026-11-01', amount: 100_000_000, status: 'received' },
    ],
    receivables: [
      {
        id: 'rec-1',
        debtor_name: 'Ibu Sari',
        debtor_project_id: 'proj-1',
        amount: 100_000_000,
        paid_amount: 100_000_000,
        due_date: '2026-12-15',
        status: 'paid',
        party_id: 'party-2',
      },
    ],
    payables: [
      {
        id: 'pay-1',
        creditor_name: 'TB Makmur',
        amount: 20_000_000,
        paid_amount: 20_000_000,
        due_date: '2026-12-20',
        status: 'paid',
        party_id: 'party-1',
      },
    ],
    journalEntries: [
      { id: 'j-1', entry_date: '2026-12-05', description: 'Biaya semen', total_amount: 50_000_000 },
    ],
    journalLines: [
      { id: 'jl-1', journal_id: 'j-1', account_id: 'acc-beban', debit: 50_000_000, credit: 0, project_id: 'proj-1' },
      { id: 'jl-2', journal_id: 'j-1', account_id: 'acc-kas', debit: 0, credit: 50_000_000, project_id: 'proj-1' },
    ],
    financeAccounts: [
      { id: 'acc-kas', type: 'asset', category: 'cash', name: 'Kas Utama', current_balance: 150_000_000, is_active: true },
      { id: 'acc-beban', type: 'expense', category: 'cogs', name: 'Biaya Material', current_balance: 50_000_000, is_active: true },
    ],
    parties: [
      { id: 'party-1', display_name: 'TB Makmur', normalized_name: 'tb makmur', kind: 'supplier' },
      { id: 'party-2', display_name: 'Ibu Sari', normalized_name: 'ibu sari', kind: 'client' },
    ],
    orgMembers: [
      {
        id: 'mem-1',
        user_id: 'u-1',
        role: 'worker',
        status: 'active',
        position: 'Mandor',
        phone: '08123456789',
        bank_account: '1234567890',
        last_active_at: '2026-12-07T06:00:00Z',
        joined_at: '2026-10-01',
      },
    ],
    attendanceRecords: [
      {
        id: 'att-1',
        user_id: 'u-1',
        type: 'checkin',
        recorded_at: '2026-12-07T01:00:00Z',
        project_id: 'proj-1',
        is_offsite: false,
        geofence_status: 'inside',
      },
    ],
    payrollEntries: [
      {
        id: 'pr-1',
        user_id: 'u-1',
        period_month: '2026-12-01',
        days_present: 1,
        base_amount: 3_000_000,
        bonus_amount: 0,
        deduction_amount: 0,
        net_amount: 3_000_000,
        status: 'draft',
      },
    ],
    bonRequests: [],
    purchaseRequisitions: [],
    purchaseOrders: [],
    purchaseReceipts: [],
    clientPortalTokens: [
      { id: 'tok-1', project_id: 'proj-1', client_name: 'Ibu Sari', expires_at: '2026-12-31' },
    ],
    csTickets: [],
    estimations: [],
  };
}

describe('businessAuditor (D2)', () => {
  it('returns score 100 and zero findings on clean business snapshot, marking empty purchasing belum_dipindai', () => {
    const result = runBusinessAudit(makeCleanSnapshot());

    expect(result.findings).toHaveLength(0);
    expect(result.health.totalScore).toBe(100);
    expect(result.health.criticalCount).toBe(0);
    expect(result.notice.shouldNotify).toBe(false);
    expect(result.notice.suppressedReason).toBe('healthy');
    expect(result.health.formulaSummary).toBe(BUSINESS_HEALTH_FORMULA);

    const purchasing = result.health.domains.find((d) => d.domain === 'purchasing');
    expect(purchasing?.status).toBe('belum_dipindai');
    expect(purchasing?.score).toBeNull();
    expect(purchasing?.normalizedWeight).toBe(0);

    const sumWeights = result.health.domains.reduce((acc, d) => acc + d.normalizedWeight, 0);
    expect(sumWeights).toBeCloseTo(1, 2);
  });

  it('detects issues deterministically across all 6 domains with exact rupiah & evidence_refs', () => {
    const snap = makeCleanSnapshot();
    // Proyek: stagnan + tenggat lewat + tanpa foto + tanpa RAP + over RAP + metadata kosong
    snap.projects[0].planned_end = '2026-11-15';
    snap.projects[0].client_name = '';
    snap.projects[0].total_spent = 120_000_000; // derived mismatch (actual 50jt + 15jt = 65jt)
    snap.dailyLogs = []; // progress 60% without photos!
    snap.workItems[0].weight = 0;
    snap.costRealizations.push(
      {
        id: 'cost-dup-a',
        project_id: 'proj-1',
        rap_item_id: null,
        date: '2026-12-02',
        description: 'Batu Split 1 Truk',
        total_amount: 7_500_000,
        receipt_url: null,
        party_id: null,
      },
      {
        id: 'cost-dup-b',
        project_id: 'proj-1',
        rap_item_id: null,
        date: '2026-12-02',
        description: 'Batu Split 1 Truk',
        total_amount: 7_500_000,
        receipt_url: null,
        party_id: null,
      },
    );
    // Keuangan: piutang jatuh tempo + jurnal tidak seimbang (kritis) + saldo negatif + pihak kosong
    snap.receivables.push({
      id: 'rec-late',
      debtor_name: 'PT Telat Bayar',
      amount: 80_000_000,
      paid_amount: 20_000_000,
      due_date: '2026-10-01',
      status: 'overdue',
      party_id: null,
    });
    snap.journalLines.push(
      { id: 'jl-bad-1', journal_id: 'j-bad', account_id: 'acc-kas', debit: 10_000_000, credit: 0 },
      { id: 'jl-bad-2', journal_id: 'j-bad', account_id: 'acc-missing', debit: 0, credit: 7_000_000 },
    );
    snap.financeAccounts[0].current_balance = -4_500_000;
    // SDM: absensi offsite, payroll mismatch, bon gantung, member invited
    snap.attendanceRecords.push({
      id: 'att-off',
      user_id: 'u-1',
      type: 'checkin',
      recorded_at: '2026-12-07T02:00:00Z',
      is_offsite: true,
      geofence_status: 'outside',
    });
    snap.payrollEntries[0].net_amount = 5_000_000; // mismatch 3jt vs 5jt
    snap.bonRequests.push({
      id: 'bon-1',
      user_id: 'u-1',
      amount: 2_500_000,
      status: 'pending',
      created_at: '2026-11-25T10:00:00Z',
    });
    snap.orgMembers.push({
      id: 'mem-2',
      user_id: 'u-2',
      role: 'tukang_palsu',
      status: 'invited',
      joined_at: '2026-11-20',
    });
    // Purchasing: PR gantung, PO tanpa GRN & menyimpang RAP
    snap.purchaseRequisitions.push({
      id: 'prq-1',
      pr_number: 'PR-001',
      estimated_total: 12_000_000,
      status: 'pending',
      created_at: '2026-11-20',
    });
    snap.purchaseOrders.push({
      id: 'po-1',
      po_number: 'PO-001',
      total_amount: 30_000_000,
      rap_budget_amount: 20_000_000,
      status: 'ordered',
      created_at: '2026-11-20',
    });
    // CS & Kualitas Data: tiket SLA, portal expired, work item orphan, tanggal terbalik
    snap.csTickets.push({
      id: 'tkt-1',
      ticket_number: 'CS-101',
      priority: 'urgent',
      status: 'open',
      created_at: '2026-12-01T00:00:00Z',
    });
    snap.clientPortalTokens[0].expires_at = '2026-12-01';
    snap.workItems.push({ id: 'wi-orphan', project_id: 'proj-tidak-ada', name: 'Item Yatim' });
    snap.projects.push({
      id: 'proj-bad-date',
      name: 'Renovasi Villa Ubud',
      planned_start: '2026-12-10',
      planned_end: '2026-11-01',
      status: 'active',
      total_budget: 10_000_000,
    });

    const result = runBusinessAudit(snap);
    const detectors = new Set(result.findings.map((f) => f.detector));

    expect(detectors.has('tenggat_terlewat')).toBe(true);
    expect(detectors.has('progres_tanpa_bukti')).toBe(true);
    expect(detectors.has('realisasi_tanpa_rap')).toBe(true);
    expect(detectors.has('piutang_jatuh_tempo')).toBe(true);
    expect(detectors.has('jurnal_tidak_seimbang')).toBe(true);
    expect(detectors.has('duplikat_transaksi')).toBe(true);
    expect(detectors.has('saldo_janggal')).toBe(true);
    expect(detectors.has('total_turunan_tidak_cocok')).toBe(true);
    expect(detectors.has('absensi_janggal')).toBe(true);
    expect(detectors.has('payroll_vs_absensi_tidak_cocok')).toBe(true);
    expect(detectors.has('bon_menggantung')).toBe(true);
    expect(detectors.has('po_tanpa_penerimaan')).toBe(true);
    expect(detectors.has('harga_po_menyimpang_rap')).toBe(true);
    expect(detectors.has('tiket_klien_belum_dijawab')).toBe(true);
    expect(detectors.has('portal_klien_basi')).toBe(true);
    expect(detectors.has('referensi_yatim')).toBe(true);
    expect(detectors.has('tanggal_tidak_masuk_akal')).toBe(true);
    expect(detectors.has('duplikat_master_data')).toBe(true);

    for (const f of result.findings) {
      expect(f.evidenceRefs.length).toBeGreaterThan(0);
      expect(f.dedupeKey.length).toBeGreaterThan(0);
    }

    const piutangFinding = result.findings.find((f) => f.detector === 'piutang_jatuh_tempo');
    expect(piutangFinding?.rupiahImpact).toBe(60_000_000);
    const jurnalFinding = result.findings.find((f) => f.detector === 'jurnal_tidak_seimbang');
    expect(jurnalFinding?.severity).toBe('kritis');
    expect(jurnalFinding?.rupiahImpact).toBe(3_000_000);

    expect(result.health.totalScore).toBeLessThan(NOTICE_THRESHOLDS.minHealthScore);
    expect(result.health.criticalCount).toBeGreaterThanOrEqual(3);
    expect(result.notice.shouldNotify).toBe(true);
    expect(result.notice.severity).toBe('kritis');
    expect(result.notice.dedupeKey).toBe(`data_tidak_rapi:${snap.orgId}`);
  });

  it('respects killSwitch and snoozedUntil without losing underlying findings', () => {
    const snap = makeCleanSnapshot();
    snap.financeAccounts[0].current_balance = -100_000; // critical

    const killed = runBusinessAudit(snap, { killSwitch: true });
    expect(killed.findings.length).toBeGreaterThan(0);
    expect(killed.notice.shouldNotify).toBe(false);
    expect(killed.notice.suppressedReason).toBe('kill_switch');

    const snoozed = runBusinessAudit(snap, { snoozedUntil: '2026-12-09T00:00:00Z' });
    expect(snoozed.notice.shouldNotify).toBe(false);
    expect(snoozed.notice.suppressedReason).toBe('snoozed');
  });

  it('Open Observer proposes candidate detectors when >= 50% of table column is null (review-only)', () => {
    const snap = makeCleanSnapshot();
    snap.costRealizations = Array.from({ length: 6 }, (_, i) => ({
      id: `cr-${i}`,
      project_id: 'proj-1',
      rap_item_id: 'rap-1',
      date: '2026-12-05',
      description: `Item ${i}`,
      total_amount: 500_000,
      receipt_url: 'https://storage.local/nota.jpg',
      party_id: i === 0 ? 'party-1' : null,
      journal_entry_id: 'j-1',
    }));

    const result = runBusinessAudit(snap);
    const proposal = result.candidateDetectors.find((c) => c.columnName === 'party_id');
    expect(proposal).toBeDefined();
    expect(proposal?.nullRatioPct).toBe(83);
    expect(proposal?.reviewOnly).toBe(true);
    expect(proposal?.evidenceRefs.length).toBeGreaterThan(0);
  });
});
