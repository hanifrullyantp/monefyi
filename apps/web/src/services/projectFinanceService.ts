import { loadAllCosts, aggregateByProject } from './costService';
import { loadAllIncomes } from './incomeService';
import { aggregateInterProjectDebt } from './projectTransferService';
import { supabase } from '../lib/supabase';

export type UnifiedTransaction = {
  id: string;
  kind: 'income' | 'expense';
  project_id: string;
  date: string;
  description: string;
  amount: number;
  meta?: string;
};

export async function loadUnifiedTransactions(orgId: string): Promise<UnifiedTransaction[]> {
  const [incomes, costs] = await Promise.all([
    loadAllIncomes(orgId),
    loadAllCosts(orgId),
  ]);

  const rows: UnifiedTransaction[] = [
    ...incomes.map(i => ({
      id: i.id,
      kind: 'income' as const,
      project_id: i.project_id,
      date: i.date,
      description: i.description,
      amount: i.amount,
      meta: i.category,
    })),
    ...costs.map(c => ({
      id: c.id,
      kind: 'expense' as const,
      project_id: c.project_id,
      date: c.date,
      description: c.description,
      amount: Number(c.total_amount) || 0,
      meta: c.supplier || undefined,
    })),
  ];

  return rows.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}

export interface DailyCashflowPoint {
  isoDate: string; // YYYY-MM-DD
  date: string;    // e.g. '7 Des'
  inflow: number;  // millions (jt) with decimal precision, backward-compatible
  outflow: number; // millions (jt)
  net: number;     // millions (jt)
  inflowRp: number;
  outflowRp: number;
  netRp: number;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function normalizeIsoDate(raw?: string | null): string | null {
  if (!raw) return null;
  const iso = String(raw).trim().slice(0, 10);
  return ISO_DATE_RE.test(iso) ? iso : null;
}

function safeNumber(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

function formatShortIdDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

/**
 * Membangun deret arus kas harian yang kontigu selama `days` hari terakhir berakhir pada `now`,
 * menormalisasi tanggal ke `YYYY-MM-DD`, serta menyimpan nilai akurat dalam Rupiah dan juta Rp.
 */
export function buildDailyCashflowSeries(params: {
  incomes: Array<{ date?: string | null; amount?: number | null }>;
  costs: Array<{ date?: string | null; total_amount?: number | null; amount?: number | null }>;
  opex?: Array<{ paid_date?: string | null; amount?: number | null }>;
  days?: number;
  now?: Date;
}): DailyCashflowPoint[] {
  const days = Math.floor(params.days ?? 30);
  if (!Number.isFinite(days) || days <= 0) return [];

  const now =
    params.now instanceof Date && !Number.isNaN(params.now.getTime())
      ? params.now
      : new Date();

  const orderedIsoDates: string[] = [];
  const buckets = new Map<string, { inflowRp: number; outflowRp: number }>();

  for (let i = 0; i < days; i++) {
    const offset = days - 1 - i;
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - offset));
    const isoDate = d.toISOString().slice(0, 10);
    orderedIsoDates.push(isoDate);
    buckets.set(isoDate, { inflowRp: 0, outflowRp: 0 });
  }

  const startIso = orderedIsoDates[0];
  const endIso = orderedIsoDates[orderedIsoDates.length - 1];

  for (const inc of params.incomes || []) {
    const iso = normalizeIsoDate(inc.date);
    if (!iso || iso < startIso || iso > endIso) continue;
    const bucket = buckets.get(iso);
    if (bucket) bucket.inflowRp += safeNumber(inc.amount);
  }

  for (const cost of params.costs || []) {
    const iso = normalizeIsoDate(cost.date);
    if (!iso || iso < startIso || iso > endIso) continue;
    const bucket = buckets.get(iso);
    if (bucket) bucket.outflowRp += safeNumber(cost.total_amount ?? cost.amount);
  }

  for (const op of params.opex || []) {
    const iso = normalizeIsoDate(op.paid_date);
    if (!iso || iso < startIso || iso > endIso) continue;
    const bucket = buckets.get(iso);
    if (bucket) bucket.outflowRp += safeNumber(op.amount);
  }

  return orderedIsoDates.map(isoDate => {
    const bucket = buckets.get(isoDate)!;
    const inflowRp = bucket.inflowRp;
    const outflowRp = bucket.outflowRp;
    const netRp = inflowRp - outflowRp;
    return {
      isoDate,
      date: formatShortIdDate(isoDate),
      inflow: inflowRp / 1_000_000,
      outflow: outflowRp / 1_000_000,
      net: netRp / 1_000_000,
      inflowRp,
      outflowRp,
      netRp,
    };
  });
}

async function loadSafeOpexRealizations(
  orgId: string,
): Promise<Array<{ paid_date: string | null; amount: number | null }>> {
  try {
    const { data, error } = await supabase
      .from('planner_opex_realizations')
      .select('paid_date, amount')
      .eq('org_id', orgId);
    if (error || !data) {
      if (error) {
        console.warn('[projectFinanceService] planner_opex_realizations query failed:', error.message);
      }
      return [];
    }
    return data as Array<{ paid_date: string | null; amount: number | null }>;
  } catch (err) {
    console.warn('[projectFinanceService] planner_opex_realizations unexpected error:', err);
    return [];
  }
}

export async function aggregateNetCashflow(orgId: string, days = 30): Promise<DailyCashflowPoint[]> {
  const [incomes, costs, opex] = await Promise.all([
    loadAllIncomes(orgId),
    loadAllCosts(orgId),
    loadSafeOpexRealizations(orgId),
  ]);

  return buildDailyCashflowSeries({
    incomes,
    costs,
    opex,
    days,
  });
}

export async function aggregateFinanceByProject(orgId: string) {
  const base = await aggregateByProject(orgId);
  const { data: projects, error } = await supabase.from('planner_projects')
    .select('id, total_received')
    .eq('org_id', orgId);
  if (error) throw new Error(error.message);

  const receivedMap = Object.fromEntries(
    (projects || []).map(p => [p.id, Number(p.total_received) || 0]),
  );

  const enriched = await Promise.all(
    base.map(async p => {
      const { getProjectCashSummary } = await import('./projectTransferService');
      const cash = await getProjectCashSummary(p.projectId, orgId, p.name, p.spent);
      return {
        ...p,
        received: receivedMap[p.projectId] ?? cash.received,
        surplus: cash.surplus,
        interProjectDebt: cash.owedToProjects.reduce((s, x) => s + x.amount, 0),
      };
    }),
  );

  const debt = await aggregateInterProjectDebt(orgId);
  return { projects: enriched, interProjectDebt: debt };
}
export async function getOrgFinanceTotals(orgId: string) {
  const [incomes, costs, opex, { projects, interProjectDebt }] = await Promise.all([
    loadAllIncomes(orgId),
    loadAllCosts(orgId),
    loadSafeOpexRealizations(orgId),
    aggregateFinanceByProject(orgId),
  ]);

  const totalInflow = incomes.reduce((s, i) => s + i.amount, 0);
  const projectOutflow = costs.reduce((s, c) => s + (Number(c.total_amount) || 0), 0);
  const opexOutflow = opex.reduce((s, o) => s + (Number(o.amount) || 0), 0);
  const totalOutflow = projectOutflow + opexOutflow;
  const totalBudget = projects.reduce((s, p) => s + p.budget, 0);

  return {
    totalInflow,
    totalOutflow,
    projectOutflow,
    opexOutflow,
    netCash: totalInflow - totalOutflow,
    totalBudget,
    interProjectDebtOutstanding: interProjectDebt.totalOutstanding,
    projects,
  };
}
