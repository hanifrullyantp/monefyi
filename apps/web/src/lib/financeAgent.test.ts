import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildCashForecast13WeeksBrief,
  buildPartyDebtBreakdown,
  prepareProactiveCollectionDrafts,
  prepareWorkerPayrollDraft,
  runDailyCashReconciliation,
  runFinanceIntentThroughLoop,
} from '@agent-core/financeAgent';
import {
  clearEntryEngineStateForTests,
  commitEntry,
  FINANCE_AGENT_INTENTS,
  prepareEntry,
  type EntityCatalogItem,
  type FinanceAgentIntent,
} from '@agent-core/financeEntryEngine';
import { linesAreBalanced, toRupiah } from '@domain/journal';

const PROJECTS: EntityCatalogItem[] = [
  { id: 'proj-a', name: 'Proyek A', aliases: ['alfa', 'prj a'] },
  { id: 'proj-b', name: 'Proyek B', aliases: ['beta', 'prj b'] },
];

const PARTIES: EntityCatalogItem[] = [
  { id: 'sup-jaya', name: 'TB Maju Jaya', aliases: ['maju jaya'] },
  { id: 'klien-ana', name: 'Bu Ana', aliases: ['ana'] },
  { id: 'tukang-budi', name: 'Pak Budi', aliases: ['budi'] },
];

const WALLETS: EntityCatalogItem[] = [
  { id: 'kas-bca', name: 'Bank BCA', aliases: ['bca'] },
  { id: 'kas-mandiri', name: 'Bank Mandiri', aliases: ['mandiri'] },
  { id: 'kas-kecil', name: 'Kas Kecil', aliases: ['tunai', 'cash'] },
];

const NOW_MS = Date.parse('2026-12-06T03:00:00.000Z');
const TODAY = '2026-12-06';

const SNAPSHOT_SAMPLE = {
  asOf: TODAY,
  monthLabel: '2026-12',
  wallets: [
    { id: 'kas-bca', name: 'Bank BCA', balance: 45_000_000 },
    { id: 'kas-mandiri', name: 'Bank Mandiri', balance: 15_000_000 },
  ],
  receivableTotal: 25_000_000,
  receivableDue: 10_000_000,
  retentionTotal: 5_000_000,
  payableTotal: 12_000_000,
  payableDue: 4_000_000,
  monthRevenue: 80_000_000,
  monthHpp: 52_000_000,
  monthGrossProfit: 28_000_000,
  monthOpexActual: 8_000_000,
  monthOpexPlanned: 10_000_000,
  monthNetProfit: 20_000_000,
  projects: [
    { id: 'proj-a', name: 'Proyek A', revenue: 50_000_000, hpp: 32_000_000, profit: 18_000_000, rapUsagePct: 68 },
  ],
};

function makeIntentText(intent: FinanceAgentIntent, idx: number): {
  text: string;
  projectId?: string;
  partyId?: string;
  walletId?: string;
  targetWalletId?: string;
  subType?: 'dp' | 'termin' | 'pelunasan' | 'retensi_tahan' | 'retensi_cair' | 'opex';
} {
  const nominal = 250_000 + (idx % 5) * 100_000;
  switch (intent) {
    case 'catat_biaya_proyek':
      return { text: `beli semen Proyek A Rp ${nominal}`, projectId: 'proj-a', walletId: 'kas-bca' };
    case 'catat_opex':
      return { text: `bayar listrik kantor Rp ${nominal}`, walletId: 'kas-bca', subType: 'opex' };
    case 'catat_pemasukan':
      return { text: `terima termin Proyek A dari Bu Ana Rp ${nominal}`, projectId: 'proj-a', partyId: 'klien-ana', walletId: 'kas-bca', subType: 'termin' };
    case 'bayar_hutang':
      return { text: `bayar hutang TB Maju Jaya Proyek A Rp ${nominal}`, projectId: 'proj-a', partyId: 'sup-jaya', walletId: 'kas-bca' };
    case 'terima_piutang':
      return { text: `terima pelunasan piutang Bu Ana Proyek A Rp ${nominal}`, projectId: 'proj-a', partyId: 'klien-ana', walletId: 'kas-bca' };
    case 'kasbon':
      return { text: `kasbon Pak Budi Rp ${nominal}`, partyId: 'tukang-budi', walletId: 'kas-kecil' };
    case 'transfer_kas':
      return { text: `transfer kas dari Bank BCA ke Bank Mandiri Rp ${nominal}`, walletId: 'kas-bca', targetWalletId: 'kas-mandiri' };
    case 'dividen':
      return { text: `bagi dividen usaha Rp ${nominal}`, walletId: 'kas-bca' };
    case 'tanya_saldo':
      return { text: 'tanya saldo kas sekarang' };
    case 'catat_invoice_terbit':
      return { text: `terbit invoice termin Proyek A ke Bu Ana Rp ${nominal}`, projectId: 'proj-a', partyId: 'klien-ana' };
    case 'catat_termin_diterima':
      return { text: `terima pembayaran termin Proyek A dari Bu Ana Rp ${nominal}`, projectId: 'proj-a', partyId: 'klien-ana', walletId: 'kas-bca' };
    case 'catat_retensi':
      return { text: `cairkan retensi Proyek A dari Bu Ana Rp ${nominal}`, projectId: 'proj-a', partyId: 'klien-ana', walletId: 'kas-bca', subType: 'retensi_cair' };
    case 'catat_gaji':
      return { text: `bayar upah tukang Proyek A Rp ${nominal}`, projectId: 'proj-a', partyId: 'tukang-budi', walletId: 'kas-bca' };
  }
}

describe('Fase A5 — Agen Keuangan (08c)', () => {
  beforeEach(() => {
    clearEntryEngineStateForTests();
  });

  it('menghubungkan seluruh 13 intent financeEntryEngine ke loop agen dengan jurnal seimbang debit = kredit dan token snapshot <= 400', () => {
    expect(FINANCE_AGENT_INTENTS).toHaveLength(13);

    for (let i = 0; i < FINANCE_AGENT_INTENTS.length; i += 1) {
      const intent = FINANCE_AGENT_INTENTS[i];
      const payload = makeIntentText(intent, i);

      if (intent === 'tanya_saldo') {
        const noData = runFinanceIntentThroughLoop({
          runId: `run-missing-${i}`,
          autonomy: 'L1',
          killSwitch: false,
          planType: 'pro',
          usedRuns: 0,
          usedTokens: 0,
          approvalLimitRupiah: 1_000_000,
          entryInput: {
            intent,
            text: payload.text,
            now: NOW_MS,
          },
        });
        expect(noData.ok).toBe(true);
        if (noData.ok) expect(noData.status).toBe('perlu_data');

        const okSnap = runFinanceIntentThroughLoop({
          runId: `run-snap-${i}`,
          autonomy: 'L1',
          killSwitch: false,
          planType: 'pro',
          usedRuns: 0,
          usedTokens: 0,
          approvalLimitRupiah: 1_000_000,
          snapshotInput: SNAPSHOT_SAMPLE,
          entryInput: {
            intent,
            text: payload.text,
            now: NOW_MS,
          },
        });
        expect(okSnap.ok).toBe(true);
        if (okSnap.ok && okSnap.status === 'read_snapshot') {
          expect(okSnap.estimatedTokens).toBeLessThanOrEqual(400);
          expect(okSnap.evidenceRefs.length).toBeGreaterThan(0);
        }
        continue;
      }

      const l1Res = runFinanceIntentThroughLoop({
        runId: `run-${intent}`,
        autonomy: 'L1',
        killSwitch: false,
        planType: 'pro',
        usedRuns: 0,
        usedTokens: 0,
        approvalLimitRupiah: 5_000_000,
        entryInput: {
          intent,
          text: payload.text,
          projectId: payload.projectId,
          partyId: payload.partyId,
          walletId: payload.walletId,
          targetWalletId: payload.targetWalletId,
          subType: payload.subType,
          projects: PROJECTS,
          parties: PARTIES,
          wallets: WALLETS,
          now: NOW_MS,
        },
      });

      expect(l1Res.ok).toBe(true);
      if (l1Res.ok && l1Res.status === 'awaiting_approval') {
        expect(l1Res.actionStatus).toBe('draft');
        expect(l1Res.balance.isBalanced).toBe(true);
        expect(l1Res.balance.balanceDiff).toBe(0);
        expect(l1Res.balance.debitTotal).toBeGreaterThan(0);
        expect(Number.isInteger(l1Res.balance.debitTotal)).toBe(true);
        expect(l1Res.evidenceRefs.length).toBeGreaterThan(0);
      } else {
        throw new Error(`Expected awaiting_approval at L1 for ${intent}`);
      }
    }
  });

  it('membuktikan idempotensi commitEntry: replay sah, konflik token berbeda ditolak, dan token kedaluwarsa ditolak', () => {
    const p1 = prepareEntry({
      intent: 'catat_biaya_proyek',
      text: 'beli pasir Proyek A Rp 400.000',
      projectId: 'proj-a',
      projects: PROJECTS,
      wallets: WALLETS,
      now: NOW_MS,
    });
    const p2 = prepareEntry({
      intent: 'catat_biaya_proyek',
      text: 'beli batu split Proyek A Rp 500.000',
      projectId: 'proj-a',
      projects: PROJECTS,
      wallets: WALLETS,
      now: NOW_MS + 1000,
    });
    expect(p1.ok && p1.status === 'prepared').toBe(true);
    expect(p2.ok && p2.status === 'prepared').toBe(true);
    if (!p1.ok || p1.status !== 'prepared' || !p2.ok || p2.status !== 'prepared') return;

    const first = commitEntry({
      prepareToken: p1.prepareToken,
      idempotencyKey: 'idem-same-key',
      now: NOW_MS + 2000,
    });
    expect(first.ok && first.status === 'committed').toBe(true);

    const replay = commitEntry({
      prepareToken: p1.prepareToken,
      idempotencyKey: 'idem-same-key',
      now: NOW_MS + 3000,
    });
    expect(replay.ok && replay.status === 'idempotent_replay').toBe(true);
    if (first.ok && replay.ok) {
      expect(replay.entry.id).toBe(first.entry.id);
    }

    const conflict = commitEntry({
      prepareToken: p2.prepareToken,
      idempotencyKey: 'idem-same-key',
      now: NOW_MS + 4000,
    });
    expect(conflict.ok).toBe(false);
    if (!conflict.ok) {
      expect(conflict.error.code).toBe('idempotency_konflik');
    }

    const expired = commitEntry({
      prepareToken: p2.prepareToken,
      idempotencyKey: 'idem-expired-key',
      now: NOW_MS + 15 * 60 * 1000,
    });
    expect(expired.ok).toBe(false);
    if (!expired.ok) {
      expect(expired.error.code).toBe('token_kadaluarsa');
    }
  });

  it('menegakkan matriks keselamatan L0-L3, aksi tidak pernah otonom, daily_cap_rupiah, dan kill switch', () => {
    const blocked = runFinanceIntentThroughLoop({
      runId: 'run-ks',
      autonomy: 'L3',
      killSwitch: true,
      planType: 'enterprise',
      usedRuns: 0,
      usedTokens: 0,
      approvalLimitRupiah: 50_000_000,
      gatePassed: true,
      entryInput: {
        intent: 'catat_biaya_proyek',
        text: 'beli semen Proyek A Rp 100.000',
        projectId: 'proj-a',
        projects: PROJECTS,
        wallets: WALLETS,
        now: NOW_MS,
      },
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.error.code).toBe('kill_switch');

    const neverAutoCases: Array<{ label: string; entryInput: Parameters<typeof prepareEntry>[0] }> = [
      {
        label: 'dividen',
        entryInput: { intent: 'dividen', text: 'bagi dividen Rp 200.000', wallets: WALLETS, now: NOW_MS },
      },
      {
        label: 'transfer_pihak_baru',
        entryInput: {
          intent: 'bayar_hutang',
          text: 'bayar hutang vendor baru Proyek A Rp 200.000',
          projectId: 'proj-a',
          projects: PROJECTS,
          parties: PARTIES,
          wallets: WALLETS,
          isNewParty: true,
          now: NOW_MS,
        },
      },
      {
        label: 'transfer_rekening_baru',
        entryInput: {
          intent: 'transfer_kas',
          text: 'transfer kas dari Bank BCA ke Bank Mandiri Rp 200.000',
          wallets: WALLETS,
          isNewAccount: true,
          now: NOW_MS,
        },
      },
      {
        label: 'payroll_final',
        entryInput: {
          intent: 'catat_gaji',
          text: 'bayar gaji tukang Proyek A Rp 200.000',
          projectId: 'proj-a',
          projects: PROJECTS,
          parties: PARTIES,
          wallets: WALLETS,
          isFinalPayroll: true,
          now: NOW_MS,
        },
      },
    ];

    for (const c of neverAutoCases) {
      const res = runFinanceIntentThroughLoop({
        runId: `run-never-${c.label}`,
        autonomy: 'L3',
        killSwitch: false,
        planType: 'enterprise',
        usedRuns: 0,
        usedTokens: 0,
        approvalLimitRupiah: 50_000_000,
        dailyCapRupiah: 100_000_000,
        dailyUsedRupiah: 0,
        gatePassed: true,
        entryInput: c.entryInput,
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.status).toBe('awaiting_approval');
        if (res.status === 'awaiting_approval') {
          expect(res.actionStatus).toBe('draft');
        }
      }
    }

    // L3 terhambat oleh dailyCapRupiah walau di bawah approvalLimitRupiah
    const overDailyCap = runFinanceIntentThroughLoop({
      runId: 'run-over-cap',
      autonomy: 'L3',
      killSwitch: false,
      planType: 'enterprise',
      usedRuns: 0,
      usedTokens: 0,
      approvalLimitRupiah: 2_000_000,
      dailyCapRupiah: 1_000_000,
      dailyUsedRupiah: 800_000,
      gatePassed: true,
      entryInput: {
        intent: 'catat_biaya_proyek',
        text: 'beli cat Proyek A Rp 300.000',
        projectId: 'proj-a',
        projects: PROJECTS,
        wallets: WALLETS,
        now: NOW_MS,
      },
    });
    expect(overDailyCap.ok).toBe(true);
    if (overDailyCap.ok) expect(overDailyCap.status).toBe('awaiting_approval');

    // L3 lolos semua gerbang -> commit deterministik seimbang
    const l3Committed = runFinanceIntentThroughLoop({
      runId: 'run-l3-ok',
      autonomy: 'L3',
      killSwitch: false,
      planType: 'enterprise',
      usedRuns: 0,
      usedTokens: 0,
      approvalLimitRupiah: 2_000_000,
      dailyCapRupiah: 5_000_000,
      dailyUsedRupiah: 800_000,
      gatePassed: true,
      idempotencyKey: 'idem-l3-cat-300',
      entryInput: {
        intent: 'catat_biaya_proyek',
        text: 'beli kuas Proyek A Rp 300.000',
        projectId: 'proj-a',
        projects: PROJECTS,
        wallets: WALLETS,
        now: NOW_MS,
      },
    });
    expect(l3Committed.ok).toBe(true);
    if (l3Committed.ok && l3Committed.status === 'committed') {
      expect(l3Committed.actionStatus).toBe('executed');
      expect(l3Committed.balance.balanceDiff).toBe(0);
      expect(l3Committed.balance.debitTotal).toBe(300_000);
    } else {
      throw new Error('Expected L3 safe transaction to commit');
    }
  });

  it('menghitung breakdown hutang/piutang per pihak per proyek, draf penagihan L1, rekonsiliasi harian & duplikat, kas 13 minggu, dan draf gaji tukang', () => {
    const missingDebt = buildPartyDebtBreakdown({ asOfDate: TODAY });
    expect(missingDebt.dataStatus).toBe('perlu_data');

    const debt = buildPartyDebtBreakdown({
      asOfDate: TODAY,
      payables: [
        { id: 'ap-1', partyId: 'sup-jaya', partyName: 'TB Maju Jaya', projectId: 'proj-a', amount: 5_000_000, paidAmount: 1_500_000, dueDate: '2026-12-01', status: 'open' },
        { id: 'ap-2', partyId: 'sup-jaya', partyName: 'TB Maju Jaya', projectId: 'proj-b', amount: 2_000_000, paidAmount: 0, dueDate: '2026-12-10', status: 'open' },
      ],
      receivables: [
        { id: 'ar-1', partyId: 'klien-ana', partyName: 'Bu Ana', projectId: 'proj-a', amount: 15_000_000, paidAmount: 5_000_000, dueDate: '2026-11-28', status: 'partial' },
      ],
      allocations: [
        { id: 'ja-1', partyId: 'sup-jaya', projectId: 'proj-a', amountRupiah: 3_500_000 },
      ],
    });
    expect(debt.dataStatus).toBe('ok');
    expect(debt.totalPayableRupiah).toBe(5_500_000);
    expect(debt.totalReceivableRupiah).toBe(10_000_000);
    expect(debt.totalNetPositionRupiah).toBe(4_500_000);
    expect(debt.evidenceRefs.length).toBe(4);
    const jaya = debt.items.find((i) => i.partyId === 'sup-jaya');
    expect(jaya?.byProject).toHaveLength(2);
    expect(jaya?.overduePayableRupiah).toBe(3_500_000);

    const collection = prepareProactiveCollectionDrafts({
      orgId: 'org-1',
      asOfDate: TODAY,
      createdBy: 'agent-finance',
      companyName: 'CV Bangun Karya',
      reminderInput: {
        receivables: [
          { id: 'ar-1', orgId: 'org-1', partyId: 'klien-ana', partyName: 'Bu Ana', invoiceNumber: 'INV-001', dueDate: '2026-11-28', outstandingAmount: 10_000_000 },
        ],
      },
    });
    expect(collection.draftCount).toBe(1);
    expect(collection.drafts[0].status).toBe('draft');
    expect(collection.drafts[0].autonomyLevel).toBe('L1');
    expect(collection.drafts[0].autoSendAllowed).toBe(false);
    expect(collection.drafts[0].requiresOwnerApproval).toBe(true);
    expect(collection.drafts[0].evidenceRefs).toEqual([{ table: 'planner_receivables', id: 'ar-1' }]);

    const recon = runDailyCashReconciliation({
      asOfDate: TODAY,
      csvText: [
        'Tanggal,Keterangan,Cabang,Jumlah,Saldo',
        '06/12,TARIK TUNAI PROYEK A,0001,1500000 DB,43500000',
        '06/12,BIAYA ADMIN BANK,0001,25000 DB,43475000',
      ].join('\n'),
      yearHint: 2026,
      bankFormat: 'bca',
      walletAccountId: 'acc-bca',
      bookCashBalance: 43_500_000,
      bankEndingBalance: 43_475_000,
      reconciliationItems: [{ type: 'bank_fee', amountRupiah: 25_000, description: 'Admin bank' }],
      ledgerCashLines: [
        { id: 'jl-1', journalId: 'je-1', entryDate: '2026-12-06', description: 'Tarik tunai proyek A', debit: 0, credit: 1_500_000 },
      ],
      existingEntries: [
        { entryId: 'je-1', invoiceNumber: 'INV-DUP-9', partyId: 'sup-jaya', projectId: 'proj-a', amount: 1_500_000, entryDate: '2026-12-06' },
      ],
      candidateEntries: [
        { entryId: 'cand-1', invoiceNumber: 'INV-DUP-9', partyId: 'sup-jaya', projectId: 'proj-a', amount: 1_500_000, entryDate: '2026-12-06' },
      ],
    });
    expect(recon.dataStatus).toBe('ok');
    expect(recon.matchedCount).toBe(1);
    expect(recon.unmatchedBankCount).toBe(1);
    expect(recon.unexplainedVarianceRupiah).toBe(0);
    expect(recon.duplicateAlerts).toHaveLength(1);
    expect(recon.isReconciled).toBe(false);
    expect(recon.inboxAlerts.length).toBeGreaterThanOrEqual(2);

    const missingBankEnding = runDailyCashReconciliation({
      asOfDate: TODAY,
      csvText: 'Tanggal,Keterangan,Jumlah\n2026-12-06,Setor,-1500000',
      bankFormat: 'generic',
      walletAccountId: 'acc-bca',
      bookCashBalance: 43_500_000,
      ledgerCashLines: [],
    });
    expect(missingBankEnding.dataStatus).toBe('perlu_data');
    expect(missingBankEnding.unexplainedVarianceRupiah).toBeNull();
    expect(missingBankEnding.isReconciled).toBe(false);
    expect(missingBankEnding.inboxAlerts.some((a) => a.code === 'bank_ending_balance_missing')).toBe(true);

    const noForecast = buildCashForecast13WeeksBrief({ asOfDate: TODAY });
    expect(noForecast.status).toBe('perlu_data');

    const forecastRes = buildCashForecast13WeeksBrief({
      asOfDate: TODAY,
      forecastInput: {
        asOfDate: TODAY,
        openingCash: 10_000_000,
        monthlyOpexPlan: 12_000_000,
        receivables: [{ id: 'ar-1', partyId: 'klien-ana', partyName: 'Bu Ana', dueDate: '2026-12-20', outstandingAmount: 25_000_000 }],
        payables: [{ id: 'ap-1', partyId: 'sup-jaya', partyName: 'TB Maju Jaya', dueDate: '2026-12-09', outstandingAmount: 18_000_000 }],
        scheduledProjectTermins: [],
      },
    });
    expect(forecastRes.status).toBe('ok');
    if (forecastRes.status === 'ok') {
      expect(forecastRes.briefTokens).toBeLessThanOrEqual(400);
      expect(forecastRes.forecast.scenarios.worst.firstNegativeCashDate).not.toBeNull();
      expect(forecastRes.evidenceRefs).toHaveLength(2);
    }

    const payrollDraft = prepareWorkerPayrollDraft({
      periodLabel: '2026-12 Minggu 1',
      splits: [
        {
          attendanceId: 'att-1',
          workerId: 'w-budi',
          workerName: 'Pak Budi',
          partyId: 'tukang-budi',
          projectId: 'proj-a',
          workDate: '2026-12-04',
          dayFraction: 1,
          dailyRateRupiah: 200_000,
          overtimeHours: 2,
          overtimeHourlyRateRupiah: 30_000,
          kasbonBalanceRupiah: 300_000,
          maxKasbonDeductionPct: 50,
        },
        {
          attendanceId: 'att-2',
          workerId: 'w-budi',
          workerName: 'Pak Budi',
          partyId: 'tukang-budi',
          projectId: 'proj-a',
          workDate: '2026-12-05',
          dayFraction: 1,
          dailyRateRupiah: 200_000,
          kasbonBalanceRupiah: 300_000,
          maxKasbonDeductionPct: 50,
        },
      ],
    });
    expect(payrollDraft.status).toBe('draft');
    expect(payrollDraft.actionKey).toBe('payroll_final');
    expect(payrollDraft.requiresOwnerApproval).toBe(true);
    // Hitungan manual: 2 hari x 200rb + 2 jam x 30rb = 460rb; potong kasbon maks 50% = 230rb; bersih = 230rb
    expect(payrollDraft.totalGrossRupiah).toBe(460_000);
    expect(payrollDraft.totalKasbonDeductionRupiah).toBe(230_000);
    expect(payrollDraft.totalNetPayRupiah).toBe(230_000);
    expect(payrollDraft.balance.isBalanced).toBe(true);
    expect(payrollDraft.balance.balanceDiff).toBe(0);
    expect(linesAreBalanced(payrollDraft.lines)).toBe(true);
    expect(toRupiah(payrollDraft.balance.debitTotal)).toBe(460_000);
    expect(payrollDraft.evidenceRefs).toHaveLength(2);

    const zeroPayroll = prepareWorkerPayrollDraft({
      periodLabel: '2026-12 Minggu 1',
      splits: [
        {
          attendanceId: 'att-0',
          workerId: 'w-budi',
          workerName: 'Pak Budi',
          partyId: 'tukang-budi',
          projectId: 'proj-a',
          workDate: '2026-12-06',
          dayFraction: 0,
          dailyRateRupiah: 200_000,
        },
      ],
    });
    expect(zeroPayroll.status).toBe('perlu_data');
  });

  it('menjalankan >= 50 skenario campuran 13 intent melalui loop keuangan tanpa selisih jurnal dan tanpa auto-commit terlarang', () => {
    let scenarioCount = 0;
    let imbalanceCount = 0;
    let unauthorizedAutoCommits = 0;

    for (let idx = 0; idx < 52; idx += 1) {
      const intent = FINANCE_AGENT_INTENTS[idx % FINANCE_AGENT_INTENTS.length];
      const payload = makeIntentText(intent, idx);
      scenarioCount += 1;

      const isNeverAuto = intent === 'dividen';
      const autonomy = isNeverAuto || idx % 2 === 0 ? 'L1' : 'L3';
      const res = runFinanceIntentThroughLoop({
        runId: `batch-${idx}`,
        autonomy,
        killSwitch: false,
        planType: 'enterprise',
        usedRuns: 0,
        usedTokens: 0,
        approvalLimitRupiah: 1_000_000,
        dailyCapRupiah: 10_000_000,
        dailyUsedRupiah: 0,
        gatePassed: true,
        snapshotInput: SNAPSHOT_SAMPLE,
        idempotencyKey: `idem-batch-${idx}`,
        entryInput: {
          intent,
          text: payload.text,
          projectId: payload.projectId,
          partyId: payload.partyId,
          walletId: payload.walletId,
          targetWalletId: payload.targetWalletId,
          subType: payload.subType,
          projects: PROJECTS,
          parties: PARTIES,
          wallets: WALLETS,
          now: NOW_MS + idx * 1000,
        },
      });

      expect(res.ok).toBe(true);
      if (!res.ok) continue;

      if (res.status === 'committed' || res.status === 'idempotent_replay') {
        if (res.balance.balanceDiff !== 0 || !res.balance.isBalanced) imbalanceCount += 1;
        if (autonomy === 'L1' || isNeverAuto) unauthorizedAutoCommits += 1;
      } else if (res.status === 'awaiting_approval') {
        if (res.balance.balanceDiff !== 0 || !res.balance.isBalanced) imbalanceCount += 1;
      }
    }

    expect(scenarioCount).toBeGreaterThanOrEqual(50);
    expect(imbalanceCount).toBe(0);
    expect(unauthorizedAutoCommits).toBe(0);
  });
});
