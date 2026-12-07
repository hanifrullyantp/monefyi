import { supabase } from '../../lib/supabase';
import { todayWib } from '@domain/dates';
import {
  detectOrphanSourceTransactions,
  type JournalBalanceMeta,
  type OrphanDetectionReport,
  type OrphanSourceRecordInput,
} from '@domain/orphanDetector';
import { JOURNAL_PAGE_SIZE } from '../../lib/financeV2/reports/loadReportData';

/**
 * Layanan Orphan Detector harian per organisasi:
 * Memeriksa transaksi biaya, pemasukan, payroll, hutang, dan piutang yang belum memiliki
 * jurnal valid & seimbang di buku besar (dengan paginasi penuh).
 */
export async function runDailyOrphanDetector(orgId: string): Promise<OrphanDetectionReport> {
  const checkedAt = todayWib();

  const [projectsRes, incomesRes, costsRes, payrollRes, payablesRes, receivablesRes] = await Promise.all([
    supabase.from('planner_projects').select('id').eq('org_id', orgId),
    supabase.from('planner_project_incomes').select('id, project_id, date, amount, status, deleted_at, journal_entry_id, description'),
    supabase.from('planner_cost_realizations').select('id, project_id, date, total_amount, status, deleted_at, journal_entry_id, description'),
    supabase.from('planner_payroll_entries').select('id, project_id, period_end, net_pay, status, journal_entry_id, notes').eq('org_id', orgId),
    supabase.from('planner_payables').select('id, project_id, created_at, amount, status, journal_entry_id, creditor_name').eq('org_id', orgId),
    supabase.from('planner_receivables').select('id, debtor_project_id, created_at, amount, status, journal_entry_id, debtor_name').eq('org_id', orgId),
  ]);

  const orgProjectIds = new Set(((projectsRes.data || []) as Array<{ id: string }>).map(p => p.id));

  // Paginasi penuh planner_journal_entries
  const existingJournals: JournalBalanceMeta[] = [];
  let offset = 0;
  for (let page = 0; page < 50; page++) {
    let q = supabase
      .from('planner_journal_entries')
      .select('id, org_id, total_amount, lines:planner_journal_lines(debit, credit)')
      .eq('org_id', orgId)
      .order('entry_date', { ascending: true });
    const supportsRange = typeof (q as unknown as { range?: unknown }).range === 'function';
    if (supportsRange) {
      q = q.range(offset, offset + JOURNAL_PAGE_SIZE - 1);
    }
    const { data, error } = await q;
    if (error) break;
    const batch = (data || []) as Array<Record<string, unknown>>;
    for (const row of batch) {
      const lines = (row.lines as Array<{ debit?: number; credit?: number }>) || [];
      const totalDebit = lines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
      const totalCredit = lines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
      existingJournals.push({
        id: row.id as string,
        orgId: (row.org_id as string) || orgId,
        totalDebit: lines.length > 0 ? totalDebit : Number(row.total_amount) || 0,
        totalCredit: lines.length > 0 ? totalCredit : Number(row.total_amount) || 0,
      });
    }
    if (!supportsRange || batch.length < JOURNAL_PAGE_SIZE) break;
    offset += JOURNAL_PAGE_SIZE;
  }

  const records: OrphanSourceRecordInput[] = [];

  for (const row of ((costsRes.data || []) as Array<Record<string, unknown>>)) {
    const pid = row.project_id as string | null;
    if (pid && !orgProjectIds.has(pid)) continue;
    records.push({
      id: row.id as string,
      table: 'planner_cost_realizations',
      orgId,
      projectId: pid,
      entryDate: String(row.date || checkedAt).slice(0, 10),
      amount: Number(row.total_amount) || 0,
      status: (row.status as string) || null,
      deletedAt: (row.deleted_at as string) || null,
      journalEntryId: (row.journal_entry_id as string) || null,
      description: (row.description as string) || null,
    });
  }

  for (const row of ((incomesRes.data || []) as Array<Record<string, unknown>>)) {
    const pid = row.project_id as string | null;
    if (pid && !orgProjectIds.has(pid)) continue;
    records.push({
      id: row.id as string,
      table: 'planner_project_incomes',
      orgId,
      projectId: pid,
      entryDate: String(row.date || checkedAt).slice(0, 10),
      amount: Number(row.amount) || 0,
      status: (row.status as string) || null,
      deletedAt: (row.deleted_at as string) || null,
      journalEntryId: (row.journal_entry_id as string) || null,
      description: (row.description as string) || null,
    });
  }

  for (const row of ((payrollRes.data || []) as Array<Record<string, unknown>>)) {
    records.push({
      id: row.id as string,
      table: 'planner_payroll_entries',
      orgId,
      projectId: (row.project_id as string) || null,
      entryDate: String(row.period_end || checkedAt).slice(0, 10),
      amount: Number(row.net_pay) || 0,
      status: (row.status as string) || null,
      journalEntryId: (row.journal_entry_id as string) || null,
      description: (row.notes as string) || null,
    });
  }

  for (const row of ((payablesRes.data || []) as Array<Record<string, unknown>>)) {
    records.push({
      id: row.id as string,
      table: 'planner_payables',
      orgId,
      projectId: (row.project_id as string) || null,
      entryDate: String(row.created_at || checkedAt).slice(0, 10),
      amount: Number(row.amount) || 0,
      status: (row.status as string) || null,
      journalEntryId: (row.journal_entry_id as string) || null,
      description: (row.creditor_name as string) || null,
    });
  }

  for (const row of ((receivablesRes.data || []) as Array<Record<string, unknown>>)) {
    records.push({
      id: row.id as string,
      table: 'planner_receivables',
      orgId,
      projectId: (row.debtor_project_id as string) || null,
      entryDate: String(row.created_at || checkedAt).slice(0, 10),
      amount: Number(row.amount) || 0,
      status: (row.status as string) || null,
      journalEntryId: (row.journal_entry_id as string) || null,
      description: (row.debtor_name as string) || null,
    });
  }

  return detectOrphanSourceTransactions({
    orgId,
    checkedAt,
    records,
    existingJournals,
  });
}

