import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearEntryEngineStateForTests,
  FINANCE_AGENT_INTENTS,
  prepareEntry,
} from '@agent-core/financeEntryEngine';
import { evaluateMonthlyFinanceHealthForAgent } from '@agent-core/financeHealthCheck';
import { estimateJsonTokens } from '@agent-core/financeSnapshot';
import { assertRegistry, TOOLS, toolsFor } from '@agent-core/registry';
import { verifyNarrativeNumbersMatchSource } from '@domain/advisorNarrationGuard';
import {
  deriveReconciliationItems,
  matchBankStatementToLedger,
  parseBankStatementCsv,
  reconcileCashVsBank,
  type LedgerCashLine,
} from '@domain/bankStatement';
import type { LedgerReportLine } from '@domain/ledgerReportEngine';
import {
  buildMonthlyFinanceReport,
  detectMonthlyLedgerAnomalies,
} from '@domain/monthlyFinanceReport';
import {
  detectOrphanSourceTransactions,
  type JournalBalanceMeta,
  type OrphanSourceRecordInput,
} from '@domain/orphanDetector';

const REPO_ROOT = resolve(fileURLToPath(new URL('../../../../../..', import.meta.url)));
const AGENT_GUIDE_PATH = resolve(REPO_ROOT, 'docs/finance/AGENT-GUIDE.md');

const COA = {
  kas: { id: 'acc-kas-bca', name: 'Bank BCA Operasional', type: 'kas', category: 'aktiva' },
  pendapatan: { id: 'acc-pendapatan', name: 'Pendapatan Proyek', type: 'pendapatan_proyek', category: 'pendapatan' },
  uangMuka: { id: 'acc-dp', name: 'Uang Muka Klien', type: 'uang_muka_klien', category: 'pasiva' },
  hppMaterial: { id: 'acc-hpp-mat', name: 'HPP Material', type: 'hpp_material', category: 'beban' },
  hppLabor: { id: 'acc-hpp-lab', name: 'HPP Upah Tukang', type: 'hpp_labor', category: 'beban' },
  opex: { id: 'acc-opex', name: 'Beban Operasional Kantor', type: 'beban_opex', category: 'beban' },
  modal: { id: 'acc-modal', name: 'Modal Disetor', type: 'modal_disetor', category: 'pasiva' },
  labaLegacy: { id: 'acc-laba', name: 'Laba Legacy', type: 'laba', category: 'pasiva' },
} as const;

type AccountKey = keyof typeof COA;

function makeReportLine(opts: {
  journalId: string;
  entryDate: string;
  description: string;
  accountKey: AccountKey;
  projectId?: string | null;
  referenceType?: string | null;
  referenceId?: string | null;
  debit?: number;
  credit?: number;
}): LedgerReportLine {
  const acc = COA[opts.accountKey];
  return {
    journalId: opts.journalId,
    entryDate: opts.entryDate,
    description: opts.description,
    referenceType: opts.referenceType ?? 'manual',
    referenceId: opts.referenceId ?? opts.journalId,
    accountId: acc.id,
    accountName: acc.name,
    accountType: acc.type,
    accountCategory: acc.category,
    projectId: opts.projectId ?? null,
    debit: opts.debit ?? 0,
    credit: opts.credit ?? 0,
  };
}

describe('K3 — Pengujian Independen Sistem Pintar, Rekonsiliasi Rp 0, Orphan Detector, Agent 08c, & Anomali', () => {
  beforeEach(() => {
    clearEntryEngineStateForTests();
  });

  describe('1. Backtest Rekonsiliasi Bank 1 Bulan (Selisih Rp 0 & Kasus Selisih Non-Nol)', () => {
    it('mengurai CSV BCA 2026-03, mencocokkan 1-to-1, menangani biaya admin bank Rp 25.000, dan menghasilkan unexplainedDifference === 0 (Rp 0) & status === reconciled', () => {
      // Saldo awal per 2026-02-28 = Rp 10.000.000
      // Mutasi buku 2026-03:
      // + 30.000.000 DP Klien
      // + 40.000.000 Termin 1
      // - 25.000.000 Belanja Material
      // - 15.000.000 Bayar Tukang
      // -  2.000.000 Opex Listrik
      // Saldo akhir buku sebelum penyesuaian admin bank = 38.000.000
      // Di rekening koran bank ada biaya admin bank -25.000 yang belum dijurnal di buku -> saldo akhir bank = 37.975.000
      const bcaCsv202603 = [
        'Informasi Rekening',
        'No. Rekening : 8810234567',
        'Periode : 01/03/2026 - 31/03/2026',
        'Tanggal,Keterangan,Cabang,Jumlah,Saldo',
        '03/03,"TRSF E-BANKING CR DP PROYEK VILLA KEMANG PAK HENDRA",0000,"30.000.000,00 CR","40.000.000,00"',
        '10/03,"TRSF E-BANKING CR TERMIN 1 PROYEK VILLA KEMANG",0000,"40.000.000,00 CR","80.000.000,00"',
        '14/03,"BI-FAST DB BELANJA MATERIAL SEMEN BESI TB MAJU JAYA",0000,"25.000.000,00 DB","55.000.000,00"',
        '20/03,"TRSF E-BANKING DB BAYAR TUKANG MINGGU 3 MANDOR BUDI",0000,"15.000.000,00 DB","40.000.000,00"',
        '25/03,"AUTODEBET DB OPEX LISTRIK KANTOR PLN",0000,"2.000.000,00 DB","38.000.000,00"',
        '31/03,"BIAYA ADM BANK BULANAN",0000,"25.000,00 DB","37.975.000,00"',
        'Saldo Awal,,,"10.000.000,00",',
        'Saldo Akhir,,,"37.975.000,00",',
      ].join('\n');

      const parsed = parseBankStatementCsv(bcaCsv202603, { yearHint: 2026 });

      expect(parsed.bankFormat).toBe('bca');
      expect(parsed.rows).toHaveLength(6);
      expect(parsed.endingBalance).toBe(37_975_000);
      expect(parsed.rows[0]).toMatchObject({
        entryDate: '2026-03-03',
        direction: 'in',
        amountRupiah: 30_000_000,
        runningBalance: 40_000_000,
      });
      expect(parsed.rows[5]).toMatchObject({
        entryDate: '2026-03-31',
        direction: 'out',
        amountRupiah: 25_000,
        runningBalance: 37_975_000,
      });

      const ledgerCashLines: LedgerCashLine[] = [
        {
          id: 'jl-dp-1',
          journalId: 'je-dp-1',
          entryDate: '2026-03-03',
          description: 'DP Proyek Villa Kemang',
          partyName: 'Pak Hendra',
          debit: 30_000_000,
          credit: 0,
          accountId: COA.kas.id,
        },
        {
          id: 'jl-term-1',
          journalId: 'je-term-1',
          entryDate: '2026-03-10',
          description: 'Termin 1 Proyek Villa Kemang',
          partyName: 'Pak Hendra',
          debit: 40_000_000,
          credit: 0,
          accountId: COA.kas.id,
        },
        {
          id: 'jl-mat-1',
          journalId: 'je-mat-1',
          entryDate: '2026-03-14',
          description: 'Belanja material semen dan besi',
          partyName: 'TB Maju Jaya',
          debit: 0,
          credit: 25_000_000,
          accountId: COA.kas.id,
        },
        {
          id: 'jl-tukang-1',
          journalId: 'je-tukang-1',
          entryDate: '2026-03-21', // beda 1 hari dalam toleransi default 3 hari
          description: 'Bayar tukang minggu 3',
          partyName: 'Mandor Budi',
          debit: 0,
          credit: 15_000_000,
          accountId: COA.kas.id,
        },
        {
          id: 'jl-opex-1',
          journalId: 'je-opex-1',
          entryDate: '2026-03-25',
          description: 'Opex listrik kantor PLN',
          debit: 0,
          credit: 2_000_000,
          accountId: COA.kas.id,
        },
      ];

      const matchResult = matchBankStatementToLedger(parsed.rows, ledgerCashLines);

      expect(matchResult.stats.matchedCount).toBe(5);
      expect(matchResult.stats.ambiguousCount).toBe(0);
      expect(matchResult.stats.unmatchedBankCount).toBe(1);
      expect(matchResult.stats.unmatchedLedgerCount).toBe(0);
      expect(matchResult.unmatchedBankRows[0].amountRupiah).toBe(25_000);

      const items = deriveReconciliationItems(
        matchResult.unmatchedBankRows,
        matchResult.unmatchedLedgerLines,
      );
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({
        type: 'bank_fee',
        amountRupiah: 25_000,
        entryDate: '2026-03-31',
      });

      const openingBookBalance = 10_000_000;
      const periodBookNet = ledgerCashLines.reduce((acc, l) => acc + l.debit - l.credit, 0);
      const bookCashBalance = openingBookBalance + periodBookNet; // 38.000.000

      const recon = reconcileCashVsBank({
        bookCashBalance,
        bankEndingBalance: parsed.endingBalance!,
        items,
        periodMonth: '2026-03',
        walletAccountId: COA.kas.id,
        matchedCount: matchResult.stats.matchedCount,
        ambiguousCount: matchResult.stats.ambiguousCount,
        unmatchedBankCount: matchResult.stats.unmatchedBankCount,
        unmatchedLedgerCount: matchResult.stats.unmatchedLedgerCount,
      });

      expect(recon.bookCashBalance).toBe(38_000_000);
      expect(recon.bankEndingBalance).toBe(37_975_000);
      expect(recon.rawDifference).toBe(-25_000);
      expect(recon.explainedDifference).toBe(-25_000);
      expect(recon.unexplainedDifference).toBe(0);
      expect(recon.adjustedBookBalance).toBe(37_975_000);
      expect(recon.adjustedBankBalance).toBe(37_975_000);
      expect(recon.status).toBe('reconciled');
      expect(recon.breakdown.bank_fee.totalRupiah).toBe(25_000);
      expect(recon.provenance.periodMonth).toBe('2026-03');
    });

    it('mencapai Rp 0 dan status reconciled pula saat biaya admin bank Rp 25.000 sudah dicatat sebagai jurnal di buku', () => {
      const genericCsv = [
        'Date,Memo,Amount,Balance',
        '2026-03-03,DP Masuk Proyek A,+30000000,40000000',
        '2026-03-10,Termin Masuk Proyek A,+40000000,80000000',
        '2026-03-14,Belanja Material Proyek A,-25000000,55000000',
        '2026-03-20,Bayar Tukang Proyek A,-15000000,40000000',
        '2026-03-25,Opex Listrik Kantor,-2000000,38000000',
        '2026-03-31,Biaya Admin Bank,-25000,37975000',
      ].join('\n');

      const parsed = parseBankStatementCsv(genericCsv);
      expect(parsed.bankFormat).toBe('generic');
      expect(parsed.rows).toHaveLength(6);
      expect(parsed.endingBalance).toBe(37_975_000);

      const fullBookLines: LedgerCashLine[] = [
        { id: 'l1', journalId: 'j1', entryDate: '2026-03-03', description: 'DP Masuk Proyek A', debit: 30_000_000, credit: 0 },
        { id: 'l2', journalId: 'j2', entryDate: '2026-03-10', description: 'Termin Masuk Proyek A', debit: 40_000_000, credit: 0 },
        { id: 'l3', journalId: 'j3', entryDate: '2026-03-14', description: 'Belanja Material Proyek A', debit: 0, credit: 25_000_000 },
        { id: 'l4', journalId: 'j4', entryDate: '2026-03-20', description: 'Bayar Tukang Proyek A', debit: 0, credit: 15_000_000 },
        { id: 'l5', journalId: 'j5', entryDate: '2026-03-25', description: 'Opex Listrik Kantor', debit: 0, credit: 2_000_000 },
        { id: 'l6', journalId: 'j6', entryDate: '2026-03-31', description: 'Biaya Admin Bank', debit: 0, credit: 25_000 },
      ];

      const matched = matchBankStatementToLedger(parsed.rows, fullBookLines);
      expect(matched.stats.matchedCount).toBe(6);
      expect(matched.stats.unmatchedBankCount).toBe(0);
      expect(matched.stats.unmatchedLedgerCount).toBe(0);

      const recon = reconcileCashVsBank({
        bookCashBalance: 37_975_000,
        bankEndingBalance: parsed.endingBalance!,
        items: deriveReconciliationItems(matched.unmatchedBankRows, matched.unmatchedLedgerLines),
        periodMonth: '2026-03',
        matchedCount: matched.stats.matchedCount,
      });

      expect(recon.unexplainedDifference).toBe(0);
      expect(recon.status).toBe('reconciled');
    });

    it('menandai status === needs_review ketika unexplainedDifference !== 0 (ada transaksi tak tercatat di buku)', () => {
      const recon = reconcileCashVsBank({
        bookCashBalance: 38_000_000,
        bankEndingBalance: 37_475_000, // ada selisih -525.000, hanya -25.000 yang dijelaskan admin bank
        items: [
          {
            type: 'bank_fee',
            amountRupiah: 25_000,
            description: 'Biaya admin bank',
            entryDate: '2026-03-31',
          },
        ],
        periodMonth: '2026-03',
      });

      expect(recon.rawDifference).toBe(-525_000);
      expect(recon.explainedDifference).toBe(-25_000);
      expect(recon.unexplainedDifference).toBe(-500_000);
      expect(recon.unexplainedDifference).not.toBe(0);
      expect(recon.status).toBe('needs_review');
    });
  });

  describe('2. Daily Orphan Detector (packages/domain/src/orphanDetector.ts)', () => {
    it('mendeteksi orphan aktif across semua 5 tabel, mengabaikan cancelled/dividend/draft/deleted, menyertakan repairProposal owner-approval, & menjaga isolasi orgId', () => {
      const existingJournals: JournalBalanceMeta[] = [
        // Jurnal seimbang valid di org-utama
        { id: 'je-valid-cost', orgId: 'org-utama', totalDebit: 2_500_000, totalCredit: 2_500_000 },
        { id: 'je-valid-pay', orgId: 'org-utama', totalDebit: 4_000_000, totalCredit: 4_000_000 },
        // Jurnal tidak seimbang di org-utama
        { id: 'je-unbalanced-inc', orgId: 'org-utama', totalDebit: 15_000_000, totalCredit: 14_000_000 },
        // Jurnal milik org lain (TIDAK boleh dianggap valid oleh org-utama!)
        { id: 'je-other-org-only', orgId: 'org-lain', totalDebit: 7_000_000, totalCredit: 7_000_000 },
      ];

      const records: OrphanSourceRecordInput[] = [
        // 1. planner_cost_realizations
        {
          id: 'cost-orphan-1',
          table: 'planner_cost_realizations',
          orgId: 'org-utama',
          projectId: 'proj-1',
          entryDate: '2026-03-05',
          amount: 1_800_000,
          status: 'posted',
          journalEntryId: null,
          description: 'Beli keramik tanpa jurnal',
        },
        {
          id: 'cost-ok-1',
          table: 'planner_cost_realizations',
          orgId: 'org-utama',
          projectId: 'proj-1',
          entryDate: '2026-03-06',
          amount: 2_500_000,
          status: 'posted',
          journalEntryId: 'je-valid-cost',
          description: 'Beli semen valid',
        },
        {
          id: 'cost-cancelled',
          table: 'planner_cost_realizations',
          orgId: 'org-utama',
          projectId: 'proj-1',
          entryDate: '2026-03-07',
          amount: 900_000,
          status: 'cancelled',
          journalEntryId: null,
          description: 'Dibatalkan',
        },
        {
          id: 'cost-dividend',
          table: 'planner_cost_realizations',
          orgId: 'org-utama',
          projectId: 'proj-1',
          entryDate: '2026-03-08',
          amount: 5_000_000,
          status: 'dividend',
          journalEntryId: null,
          description: 'Distribusi dividen non-biaya',
        },
        {
          id: 'cost-deleted',
          table: 'planner_cost_realizations',
          orgId: 'org-utama',
          projectId: 'proj-1',
          entryDate: '2026-03-09',
          amount: 600_000,
          status: 'posted',
          deletedAt: '2026-03-10T01:00:00Z',
          journalEntryId: null,
          description: 'Soft-deleted',
        },

        // 2. planner_project_incomes
        {
          id: 'inc-not-found',
          table: 'planner_project_incomes',
          orgId: 'org-utama',
          projectId: 'proj-1',
          entryDate: '2026-03-11',
          amount: 20_000_000,
          status: 'received',
          journalEntryId: 'je-hilang-999',
          description: 'Termin 1 menunjuk jurnal hilang',
        },
        {
          id: 'inc-unbalanced',
          table: 'planner_project_incomes',
          orgId: 'org-utama',
          projectId: 'proj-1',
          entryDate: '2026-03-12',
          amount: 15_000_000,
          status: 'received',
          journalEntryId: 'je-unbalanced-inc',
          description: 'Termin 2 jurnal timpang',
        },
        {
          id: 'inc-cancelled',
          table: 'planner_project_incomes',
          orgId: 'org-utama',
          projectId: 'proj-1',
          entryDate: '2026-03-12',
          amount: 10_000_000,
          status: 'cancelled',
          journalEntryId: null,
        },

        // 3. planner_payroll_entries
        {
          id: 'pay-approved-orphan',
          table: 'planner_payroll_entries',
          orgId: 'org-utama',
          projectId: 'proj-1',
          entryDate: '2026-03-15',
          amount: 6_500_000,
          status: 'approved',
          journalEntryId: null,
          description: 'Payroll tukang disetujui tanpa jurnal',
        },
        {
          id: 'pay-draft-skip',
          table: 'planner_payroll_entries',
          orgId: 'org-utama',
          projectId: 'proj-1',
          entryDate: '2026-03-16',
          amount: 3_200_000,
          status: 'draft',
          journalEntryId: null,
          description: 'Draft payroll belum disetujui',
        },

        // 4. planner_payables
        {
          id: 'ap-orphan-1',
          table: 'planner_payables',
          orgId: 'org-utama',
          projectId: 'proj-2',
          entryDate: '2026-03-18',
          amount: 8_200_000,
          status: 'unpaid',
          journalEntryId: null,
          description: 'Hutang TB Sinar tanpa jurnal',
        },
        {
          id: 'ap-valid-1',
          table: 'planner_payables',
          orgId: 'org-utama',
          projectId: 'proj-2',
          entryDate: '2026-03-19',
          amount: 4_000_000,
          status: 'unpaid',
          journalEntryId: 'je-valid-pay',
          description: 'Hutang valid berjurnal',
        },
        {
          id: 'ap-void-skip',
          table: 'planner_payables',
          orgId: 'org-utama',
          projectId: 'proj-2',
          entryDate: '2026-03-19',
          amount: 1_500_000,
          status: 'void',
          journalEntryId: null,
        },

        // 5. planner_receivables (termasuk percobaan referensi jurnal org lain!)
        {
          id: 'ar-cross-org-journal',
          table: 'planner_receivables',
          orgId: 'org-utama',
          projectId: 'proj-1',
          entryDate: '2026-03-20',
          amount: 7_000_000,
          status: 'open',
          journalEntryId: 'je-other-org-only',
          description: 'Piutang termin menunjuk ID jurnal org lain',
        },

        // 6. Baris milik org-lain (harus diisolasi / diabaikan seluruhnya)
        {
          id: 'cost-other-org',
          table: 'planner_cost_realizations',
          orgId: 'org-lain',
          projectId: 'proj-other',
          entryDate: '2026-03-22',
          amount: 99_000_000,
          status: 'posted',
          journalEntryId: null,
          description: 'Data tenant lain',
        },
      ];

      const report = detectOrphanSourceTransactions({
        orgId: 'org-utama',
        checkedAt: '2026-03-31',
        records,
        existingJournals,
      });

      expect(report.orgId).toBe('org-utama');
      expect(report.checkedAt).toBe('2026-03-31');
      // 6 inactive di org-utama: cost-cancelled, cost-dividend, cost-deleted, inc-cancelled, pay-draft-skip, ap-void-skip
      expect(report.totalSkippedInactive).toBe(6);
      // 8 active di org-utama: 2 valid + 6 orphan (cost-other-org diabaikan)
      expect(report.totalInspected).toBe(8);
      expect(report.orphanCount).toBe(6);

      expect(report.byTable).toEqual({
        planner_cost_realizations: 1,
        planner_project_incomes: 2,
        planner_payroll_entries: 1,
        planner_payables: 1,
        planner_receivables: 1,
      });

      expect(report.totalOrphanAmountRupiah).toBe(
        1_800_000 + 20_000_000 + 15_000_000 + 6_500_000 + 8_200_000 + 7_000_000,
      );

      const byId = new Map(report.orphans.map((o) => [o.sourceId, o]));
      expect(byId.get('cost-orphan-1')?.reason).toBe('missing_journal_entry_id');
      expect(byId.get('inc-not-found')?.reason).toBe('journal_entry_not_found');
      expect(byId.get('inc-unbalanced')?.reason).toBe('linked_journal_unbalanced');
      expect(byId.get('pay-approved-orphan')?.reason).toBe('missing_journal_entry_id');
      expect(byId.get('ap-orphan-1')?.reason).toBe('missing_journal_entry_id');
      // Cross-tenant journal ID tidak dianggap valid pada org-utama
      expect(byId.get('ar-cross-org-journal')?.reason).toBe('journal_entry_not_found');
      expect(byId.has('cost-other-org')).toBe(false);

      for (const orphan of report.orphans) {
        expect(orphan.repairProposal.requiresOwnerApproval).toBe(true);
        expect(orphan.repairProposal.suggestedSummary).toContain(orphan.sourceId);
        if (orphan.reason === 'linked_journal_unbalanced') {
          expect(orphan.repairProposal.action).toBe('repost_balanced_adjustment');
        } else {
          expect(orphan.repairProposal.action).toBe('post_append_only_journal');
        }
      }
    });
  });

  describe('3. Agent Keuangan 08c (A5) — Intent "cek kesehatan bulan ini", Provenance, Anti-Halusinasi, Registry & Token Budget', () => {
    it('prepareEntry mengenali "cek kesehatan bulan ini" -> read_snapshot, snapshotKind: kesehatan_bulanan, recommendedTool: get_finance_snapshot', () => {
      const now = Date.parse('2026-03-28T03:00:00.000Z');
      const prep = prepareEntry({
        text: 'cek kesehatan bulan ini',
        now,
      });

      expect(prep.ok).toBe(true);
      if (!prep.ok || prep.status !== 'read_snapshot') {
        throw new Error(`Ekspektasi status read_snapshot, diterima ${JSON.stringify(prep)}`);
      }
      expect(prep.intent).toBe('tanya_saldo');
      expect(prep.action).toBe('read_only');
      expect(prep.recommendedTool).toBe('get_finance_snapshot');
      expect(prep.snapshotKind).toBe('kesehatan_bulanan');
      expect(prep.summary).toMatch(/invarian K1/i);
    });

    it('evaluateMonthlyFinanceHealthForAgent MENOLAK menyimpulkan (refused_invariant_failed, canConclude: false) jika ada invarian K1 gagal', () => {
      // Skenario A: Jurnal tidak seimbang
      const unbalancedLines: LedgerReportLine[] = [
        makeReportLine({
          journalId: 'j-bad-1',
          entryDate: '2026-03-05',
          description: 'Pemasukan tidak seimbang',
          accountKey: 'kas',
          projectId: 'proj-1',
          debit: 25_000_000,
        }),
        makeReportLine({
          journalId: 'j-bad-1',
          entryDate: '2026-03-05',
          description: 'Pemasukan tidak seimbang',
          accountKey: 'pendapatan',
          projectId: 'proj-1',
          credit: 20_000_000,
        }),
      ];

      const resUnbalanced = evaluateMonthlyFinanceHealthForAgent({
        orgName: 'PT Froyek Konstruksi',
        periodMonth: '2026-03',
        periodLines: unbalancedLines,
        allLinesUpToMonthEnd: unbalancedLines,
        projectNames: { 'proj-1': 'Villa Kemang' },
      });

      expect(resUnbalanced.status).toBe('refused_invariant_failed');
      expect(resUnbalanced.canConclude).toBe(false);
      if (resUnbalanced.status !== 'refused_invariant_failed') return;
      expect(resUnbalanced.metrics).toEqual([]);
      expect(resUnbalanced.failedInvariants.length).toBeGreaterThanOrEqual(1);
      expect(resUnbalanced.failedInvariants.some((f) => f.code === 'balanced_journals')).toBe(true);
      expect(resUnbalanced.refusedReason).toMatch(/DITOLAK/);
      expect(resUnbalanced.provenance.source).toBe('k1_invariants_gate');
      expect(resUnbalanced.provenance.periodMonth).toBe('2026-03');
      expect(resUnbalanced.provenance.deterministicHash).toMatch(/^[a-f0-9]{64}$/);

      // Skenario B: Jurnal seimbang tetapi terdapat legacy_laba_unreclassified
      const cleanLines: LedgerReportLine[] = [
        makeReportLine({
          journalId: 'j-ok-1',
          entryDate: '2026-03-05',
          description: 'Termin 1',
          accountKey: 'kas',
          projectId: 'proj-1',
          debit: 50_000_000,
        }),
        makeReportLine({
          journalId: 'j-ok-1',
          entryDate: '2026-03-05',
          description: 'Termin 1',
          accountKey: 'pendapatan',
          projectId: 'proj-1',
          credit: 50_000_000,
        }),
      ];

      const resLegacyWarning = evaluateMonthlyFinanceHealthForAgent({
        orgName: 'PT Froyek Konstruksi',
        periodMonth: '2026-03',
        periodLines: cleanLines,
        allLinesUpToMonthEnd: cleanLines,
        loaderWarnings: [
          {
            code: 'legacy_laba_unreclassified',
            severity: 'error',
            message: 'Masih ada saldo akun legacy laba yang belum direklasifikasi.',
            count: 1,
            amountRupiah: 5_000_000,
          },
        ],
      });

      expect(resLegacyWarning.status).toBe('refused_invariant_failed');
      expect(resLegacyWarning.canConclude).toBe(false);
      if (resLegacyWarning.status === 'refused_invariant_failed') {
        expect(resLegacyWarning.failedInvariants.some((f) => f.code === 'no_missing_account_lines')).toBe(true);
      }

      // Skenario C: Kontinuitas saldo awal vs priorClosingCash gagal (Neraca/arus kas timpang antar bulan)
      const resCarryMismatch = evaluateMonthlyFinanceHealthForAgent({
        orgName: 'PT Froyek Konstruksi',
        periodMonth: '2026-03',
        periodLines: cleanLines,
        allLinesUpToMonthEnd: cleanLines,
        priorClosingCash: 12_000_000, // saldo awal periode sebenarnya 0
      });

      expect(resCarryMismatch.status).toBe('refused_invariant_failed');
      expect(resCarryMismatch.canConclude).toBe(false);
      if (resCarryMismatch.status === 'refused_invariant_failed') {
        expect(resCarryMismatch.failedInvariants.some((f) => f.code === 'opening_equals_prior_closing')).toBe(true);
      }
    });

    it('evaluateMonthlyFinanceHealthForAgent mengembalikan status ok, canConclude: true, provenance lengkap, & narrationVerified: true saat invarian K1 lulus', () => {
      const balancedLines: LedgerReportLine[] = [
        // Modal awal 2026-02
        makeReportLine({
          journalId: 'j-feb-modal',
          entryDate: '2026-02-20',
          description: 'Setoran modal awal',
          accountKey: 'kas',
          debit: 20_000_000,
        }),
        makeReportLine({
          journalId: 'j-feb-modal',
          entryDate: '2026-02-20',
          description: 'Setoran modal awal',
          accountKey: 'modal',
          credit: 20_000_000,
        }),
        // Pendapatan 2026-03: Rp 70.000.000
        makeReportLine({
          journalId: 'j-mar-1',
          entryDate: '2026-03-10',
          description: 'Termin 1 Villa Kemang',
          accountKey: 'kas',
          projectId: 'proj-1',
          referenceType: 'project_income',
          debit: 70_000_000,
        }),
        makeReportLine({
          journalId: 'j-mar-1',
          entryDate: '2026-03-10',
          description: 'Termin 1 Villa Kemang',
          accountKey: 'pendapatan',
          projectId: 'proj-1',
          referenceType: 'project_income',
          credit: 70_000_000,
        }),
        // HPP Material: Rp 25.000.000
        makeReportLine({
          journalId: 'j-mar-2',
          entryDate: '2026-03-14',
          description: 'Belanja material utama',
          accountKey: 'hppMaterial',
          projectId: 'proj-1',
          referenceType: 'project_expense',
          debit: 25_000_000,
        }),
        makeReportLine({
          journalId: 'j-mar-2',
          entryDate: '2026-03-14',
          description: 'Belanja material utama',
          accountKey: 'kas',
          projectId: 'proj-1',
          referenceType: 'project_expense',
          credit: 25_000_000,
        }),
        // Opex: Rp 5.000.000
        makeReportLine({
          journalId: 'j-mar-3',
          entryDate: '2026-03-22',
          description: 'Listrik dan operasional kantor',
          accountKey: 'opex',
          referenceType: 'opex',
          debit: 5_000_000,
        }),
        makeReportLine({
          journalId: 'j-mar-3',
          entryDate: '2026-03-22',
          description: 'Listrik dan operasional kantor',
          accountKey: 'kas',
          referenceType: 'opex',
          credit: 5_000_000,
        }),
      ];

      const periodLines = balancedLines.filter((l) => l.entryDate.startsWith('2026-03'));

      const res = evaluateMonthlyFinanceHealthForAgent({
        orgName: 'PT Froyek Konstruksi',
        periodMonth: '2026-03',
        periodLines,
        allLinesUpToMonthEnd: balancedLines,
        priorClosingCash: 20_000_000,
        projectNames: { 'proj-1': 'Villa Kemang' },
        rapPlannedByProject: { 'proj-1': 50_000_000 },
      });

      expect(res.status).toBe('ok');
      expect(res.canConclude).toBe(true);
      if (res.status !== 'ok') return;

      expect(res.healthStatus).toBe('SEHAT');
      expect(res.narrationVerified).toBe(true);
      expect(res.narrationGuard.ok).toBe(true);
      expect(res.provenance).toMatchObject({
        source: 'laporan_bulanan_buku_besar_k1',
        periodMonth: '2026-03',
        statusBadge: 'sementara',
        asOfDate: '2026-03-31',
      });
      expect(res.provenance.deterministicHash).toMatch(/^[a-f0-9]{64}$/);

      expect(res.metrics.length).toBeGreaterThanOrEqual(5);
      for (const m of res.metrics) {
        expect(m.source).toBeTruthy();
        expect(m.period).toMatch(/^2026-03/);
      }

      const revenueMetric = res.metrics.find((m) => m.key === 'revenue');
      const profitMetric = res.metrics.find((m) => m.key === 'net_profit');
      const cashMetric = res.metrics.find((m) => m.key === 'closing_cash');
      expect(revenueMetric?.value).toBe(70_000_000);
      expect(profitMetric?.value).toBe(40_000_000);
      expect(cashMetric?.value).toBe(60_000_000);

      // Verifikasi ulang narasi lewat guard langsung
      const allowedNumbers = res.metrics.map((m) => m.value);
      const recheck = verifyNarrativeNumbersMatchSource(res.narrative, allowedNumbers);
      expect(recheck.ok).toBe(true);
    });

    it('verifyNarrativeNumbersMatchSource menolak angka halusinasi di narasi AI', () => {
      const allowedNumbers = [70_000_000, 40_000_000, 60_000_000, 0];
      const hallucinatedNarrative =
        'Kesehatan Maret 2026 SEHAT. Pendapatan Rp 70.000.000, laba Rp 40.000.000, dan cadangan dana tersembunyi Rp 999.000.000 (margin naik 85%).';

      const guard = verifyNarrativeNumbersMatchSource(hallucinatedNarrative, allowedNumbers);
      expect(guard.ok).toBe(false);
      if (!guard.ok) {
        expect(guard.reason).toBe('unsourced_numbers_detected');
        expect(guard.unsourcedNumbers).toContain(999_000_000);
        expect(guard.unsourcedNumbers).toContain(85);
      }
    });

    it('assertRegistry() === [], toolsFor("finance","manager").length <= 8, FINANCE_AGENT_INTENTS valid, & docs/finance/AGENT-GUIDE.md <= 1.500 token', () => {
      expect(assertRegistry()).toEqual([]);

      const financeManagerTools = toolsFor('finance', 'manager');
      expect(financeManagerTools.length).toBeGreaterThan(0);
      expect(financeManagerTools.length).toBeLessThanOrEqual(8);

      const snapshotTool = TOOLS.find((t) => t.name === 'get_finance_snapshot');
      expect(snapshotTool).toBeDefined();
      const kindArg = snapshotTool?.args.find((a) => a.name === 'kind');
      expect(kindArg?.enum).toContain('kesehatan_bulanan');

      expect(FINANCE_AGENT_INTENTS).toHaveLength(13);
      expect(new Set(FINANCE_AGENT_INTENTS).size).toBe(13);
      expect(FINANCE_AGENT_INTENTS).toContain('tanya_saldo');

      const guideContent = readFileSync(AGENT_GUIDE_PATH, 'utf8');
      const estimatedTokens = estimateJsonTokens(guideContent);
      expect(estimatedTokens).toBeLessThanOrEqual(1500);
    });
  });

  describe('4. Deteksi Anomali Dashboard Bulanan (detectMonthlyLedgerAnomalies & buildMonthlyFinanceReport)', () => {
    it('mendeteksi duplikat identik, outlier >= 4x median & >= 5jt, serta hpp_material tanpa projectId dan memasukkannya ke anomalies Laporan Bulanan', () => {
      const periodLines: LedgerReportLine[] = [
        // Modal/Pemasukan agar kas sehat dan laporan valid
        makeReportLine({
          journalId: 'j-inc-1',
          entryDate: '2026-03-02',
          description: 'Termin 1 Proyek Kemang',
          accountKey: 'kas',
          projectId: 'proj-kemang',
          referenceType: 'project_income',
          debit: 120_000_000,
        }),
        makeReportLine({
          journalId: 'j-inc-1',
          entryDate: '2026-03-02',
          description: 'Termin 1 Proyek Kemang',
          accountKey: 'pendapatan',
          projectId: 'proj-kemang',
          referenceType: 'project_income',
          credit: 120_000_000,
        }),

        // (a) Dua biaya duplikat nominal identik (Rp 3.000.000) pada proyek & akun sama
        makeReportLine({
          journalId: 'j-dup-1',
          entryDate: '2026-03-06',
          description: 'Beli kerikil beton batch 1',
          accountKey: 'hppMaterial',
          projectId: 'proj-kemang',
          referenceType: 'project_expense',
          debit: 3_000_000,
        }),
        makeReportLine({
          journalId: 'j-dup-1',
          entryDate: '2026-03-06',
          description: 'Beli kerikil beton batch 1',
          accountKey: 'kas',
          projectId: 'proj-kemang',
          referenceType: 'project_expense',
          credit: 3_000_000,
        }),
        makeReportLine({
          journalId: 'j-dup-2',
          entryDate: '2026-03-06',
          description: 'Beli kerikil beton batch 2 (duplikat)',
          accountKey: 'hppMaterial',
          projectId: 'proj-kemang',
          referenceType: 'project_expense',
          debit: 3_000_000,
        }),
        makeReportLine({
          journalId: 'j-dup-2',
          entryDate: '2026-03-06',
          description: 'Beli kerikil beton batch 2 (duplikat)',
          accountKey: 'kas',
          projectId: 'proj-kemang',
          referenceType: 'project_expense',
          credit: 3_000_000,
        }),

        // Biaya normal tambahan untuk menjaga median sekitar Rp 3.000.000
        makeReportLine({
          journalId: 'j-norm-1',
          entryDate: '2026-03-10',
          description: 'Bayar tukang harian',
          accountKey: 'hppLabor',
          projectId: 'proj-kemang',
          referenceType: 'project_expense',
          debit: 2_500_000,
        }),
        makeReportLine({
          journalId: 'j-norm-1',
          entryDate: '2026-03-10',
          description: 'Bayar tukang harian',
          accountKey: 'kas',
          projectId: 'proj-kemang',
          referenceType: 'project_expense',
          credit: 2_500_000,
        }),

        // (c) Satu biaya hpp_material tanpa projectId (expense_without_project)
        makeReportLine({
          journalId: 'j-noproj-1',
          entryDate: '2026-03-15',
          description: 'Pembelian besi tanpa proyek',
          accountKey: 'hppMaterial',
          projectId: null,
          referenceType: 'project_expense',
          debit: 2_000_000,
        }),
        makeReportLine({
          journalId: 'j-noproj-1',
          entryDate: '2026-03-15',
          description: 'Pembelian besi tanpa proyek',
          accountKey: 'kas',
          projectId: null,
          referenceType: 'project_expense',
          credit: 2_000_000,
        }),

        // (b) Satu nominal outlier jauh >= 4x median (median = 3.000.000 -> 4x = 12.000.000) & >= 5.000.000
        makeReportLine({
          journalId: 'j-outlier-1',
          entryDate: '2026-03-20',
          description: 'Pembelian material baja impor mendadak',
          accountKey: 'hppMaterial',
          projectId: 'proj-kemang',
          referenceType: 'project_expense',
          debit: 35_000_000,
        }),
        makeReportLine({
          journalId: 'j-outlier-1',
          entryDate: '2026-03-20',
          description: 'Pembelian material baja impor mendadak',
          accountKey: 'kas',
          projectId: 'proj-kemang',
          referenceType: 'project_expense',
          credit: 35_000_000,
        }),
      ];

      const anomaliesDirect = detectMonthlyLedgerAnomalies(periodLines);
      const directKinds = new Set(anomaliesDirect.map((a) => a.kind));
      expect(directKinds.has('duplicate_entry')).toBe(true);
      expect(directKinds.has('outlier_amount')).toBe(true);
      expect(directKinds.has('expense_without_project')).toBe(true);

      const dupAnomaly = anomaliesDirect.find((a) => a.kind === 'duplicate_entry');
      const outlierAnomaly = anomaliesDirect.find((a) => a.kind === 'outlier_amount');
      const noProjAnomaly = anomaliesDirect.find((a) => a.kind === 'expense_without_project');
      expect(dupAnomaly?.amountRupiah).toBe(3_000_000);
      expect(outlierAnomaly?.amountRupiah).toBe(35_000_000);
      expect(noProjAnomaly?.amountRupiah).toBe(2_000_000);

      const report = buildMonthlyFinanceReport({
        orgName: 'PT Froyek Konstruksi',
        periodMonth: '2026-03',
        periodLines,
        allLinesUpToMonthEnd: periodLines,
        projectNames: { 'proj-kemang': 'Villa Kemang' },
        rapPlannedByProject: { 'proj-kemang': 60_000_000 },
      });

      expect(report.invariants.ok).toBe(true);
      expect(report.anomalies).toEqual(anomaliesDirect);
      const reportKinds = new Set(report.anomalies.map((a) => a.kind));
      expect(reportKinds.has('duplicate_entry')).toBe(true);
      expect(reportKinds.has('outlier_amount')).toBe(true);
      expect(reportKinds.has('expense_without_project')).toBe(true);
      // Anomali high severity menurunkan status kesehatan minimal menjadi WASPADA
      expect(report.health.status).toBe('WASPADA');
    });
  });
});
