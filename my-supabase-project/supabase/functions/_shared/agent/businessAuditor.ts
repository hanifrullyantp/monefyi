/**
 * Mesin Pemeriksa Bisnis Deterministik (Fase D2) + Pengamat Terbuka + Skor Kerapian Bisnis.
 * Self-contained TypeScript murni (nol ketergantungan Node/DOM/Supabase) sehingga
 * 100% identik di Deno Edge Functions, Vitest, dan frontend Demo/Dashboard.
 *
 * CATATAN PENTING:
 * - Seluruh angka & dampak rupiah dihitung murni oleh kode/SQL, BUKAN oleh LLM.
 * - "Skor Kerapian Bisnis" (0–100) TERPISAH dari "Skor Kesiapan Aplikasi" (Modul 08).
 */

export type AuditDomain =
  | 'proyek'
  | 'keuangan'
  | 'sdm'
  | 'purchasing'
  | 'cs'
  | 'kualitas_data'
  | 'kandidat_detektor';

export type OperationalDomain = Exclude<AuditDomain, 'kandidat_detektor'>;

export type FindingSeverity = 'kritis' | 'tinggi' | 'sedang' | 'rendah' | 'info';

export type ProjectRowLite = {
  id: string;
  name?: string | null;
  client_name?: string | null;
  planned_start?: string | null;
  planned_end?: string | null;
  actual_start?: string | null;
  actual_end?: string | null;
  status?: string | null;
  progress_pct?: number | null;
  total_budget?: number | null;
  total_spent?: number | null;
  total_received?: number | null;
  finance_status?: string | null;
  updated_at?: string | null;
  deleted_at?: string | null;
};

export type WorkItemRowLite = {
  id: string;
  project_id: string;
  name?: string | null;
  planned_start?: string | null;
  planned_end?: string | null;
  weight?: number | null;
  progress_pct?: number | null;
  status?: string | null;
  assigned_member_id?: string | null;
  updated_at?: string | null;
};

export type RapItemRowLite = {
  id: string;
  project_id: string;
  name?: string | null;
  quantity?: number | null;
  unit_price?: number | null;
  is_critical?: boolean | null;
};

export type CostRealizationRowLite = {
  id: string;
  project_id: string;
  rap_item_id?: string | null;
  date?: string | null;
  description?: string | null;
  quantity?: number | null;
  unit_price?: number | null;
  total_amount?: number | null;
  receipt_url?: string | null;
  supplier?: string | null;
  party_id?: string | null;
  status?: string | null;
  journal_entry_id?: string | null;
  deleted_at?: string | null;
};

export type DailyLogRowLite = {
  id: string;
  project_id: string;
  work_item_id?: string | null;
  date?: string | null;
  description?: string | null;
  progress_increment?: number | null;
  photo_urls?: string[] | null;
};

export type ProjectIncomeRowLite = {
  id: string;
  project_id: string;
  date?: string | null;
  amount?: number | null;
  status?: string | null;
  deleted_at?: string | null;
};

export type ReceivableRowLite = {
  id: string;
  debtor_name?: string | null;
  debtor_project_id?: string | null;
  amount?: number | null;
  paid_amount?: number | null;
  due_date?: string | null;
  status?: string | null;
  party_id?: string | null;
};

export type PayableRowLite = {
  id: string;
  creditor_name?: string | null;
  creditor_project_id?: string | null;
  amount?: number | null;
  paid_amount?: number | null;
  due_date?: string | null;
  status?: string | null;
  party_id?: string | null;
};

export type JournalEntryRowLite = {
  id: string;
  entry_date?: string | null;
  description?: string | null;
  reference_type?: string | null;
  total_amount?: number | null;
  source?: string | null;
};

export type JournalLineRowLite = {
  id: string;
  journal_id: string;
  account_id?: string | null;
  debit?: number | null;
  credit?: number | null;
  project_id?: string | null;
  party_id?: string | null;
  needs_review?: boolean | null;
};

export type FinanceAccountRowLite = {
  id: string;
  type?: string | null;
  category?: string | null;
  name?: string | null;
  current_balance?: number | null;
  is_active?: boolean | null;
};

export type OpexRealizationRowLite = {
  id: string;
  category_id?: string | null;
  paid_date?: string | null;
  amount?: number | null;
  attachment_url?: string | null;
  notes?: string | null;
};

export type PartyRowLite = {
  id: string;
  display_name?: string | null;
  normalized_name?: string | null;
  kind?: string | null;
};

export type OrgMemberRowLite = {
  id: string;
  user_id?: string | null;
  role?: string | null;
  status?: string | null;
  position?: string | null;
  phone?: string | null;
  bank_account?: string | null;
  last_active_at?: string | null;
  joined_at?: string | null;
  removed_at?: string | null;
};

export type AttendanceRecordRowLite = {
  id: string;
  user_id?: string | null;
  type?: string | null;
  recorded_at?: string | null;
  project_id?: string | null;
  is_offsite?: boolean | null;
  geofence_status?: string | null;
};

export type PayrollEntryRowLite = {
  id: string;
  user_id?: string | null;
  period_month?: string | null;
  days_present?: number | null;
  base_amount?: number | null;
  bonus_amount?: number | null;
  deduction_amount?: number | null;
  net_amount?: number | null;
  status?: string | null;
};

export type BonRequestRowLite = {
  id: string;
  user_id?: string | null;
  amount?: number | null;
  status?: string | null;
  created_at?: string | null;
  payroll_entry_id?: string | null;
  journal_entry_id?: string | null;
};

export type PurchaseRequisitionRowLite = {
  id: string;
  project_id?: string | null;
  pr_number?: string | null;
  estimated_total?: number | null;
  status?: string | null;
  created_at?: string | null;
};

export type PurchaseOrderRowLite = {
  id: string;
  project_id?: string | null;
  rap_item_id?: string | null;
  vendor_party_id?: string | null;
  vendor_name?: string | null;
  po_number?: string | null;
  total_amount?: number | null;
  rap_budget_amount?: number | null;
  status?: string | null;
  created_at?: string | null;
};

export type PurchaseReceiptRowLite = {
  id: string;
  po_id?: string | null;
  received_qty?: number | null;
  accepted_qty?: number | null;
  delivery_note_ref?: string | null;
  photo_path?: string | null;
};

export type ClientPortalTokenRowLite = {
  id: string;
  project_id?: string | null;
  client_name?: string | null;
  expires_at?: string | null;
  revoked_at?: string | null;
  created_at?: string | null;
};

export type CsTicketRowLite = {
  id: string;
  project_id?: string | null;
  ticket_number?: string | null;
  priority?: string | null;
  status?: string | null;
  client_name?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

export type EstimationRowLite = {
  id: string;
  code?: string | null;
  title?: string | null;
  customer_name?: string | null;
  total_selling_price?: number | null;
  discount_amount?: number | null;
  tax_pct?: number | null;
  status?: string | null;
  updated_at?: string | null;
  deleted_at?: string | null;
  items?: Array<{ total_selling?: number | null; included?: boolean | null }>;
};

export type InventoryItemRowLite = {
  id: string;
  name?: string | null;
  qty?: number | null;
  min_stock?: number | null;
};

export type BusinessAuditSnapshot = {
  orgId: string;
  todayIso?: string;
  projects: ProjectRowLite[];
  workItems: WorkItemRowLite[];
  rapItems: RapItemRowLite[];
  costRealizations: CostRealizationRowLite[];
  dailyLogs: DailyLogRowLite[];
  projectIncomes?: ProjectIncomeRowLite[];
  receivables: ReceivableRowLite[];
  payables: PayableRowLite[];
  journalEntries: JournalEntryRowLite[];
  journalLines: JournalLineRowLite[];
  financeAccounts: FinanceAccountRowLite[];
  opexRealizations?: OpexRealizationRowLite[];
  parties: PartyRowLite[];
  orgMembers: OrgMemberRowLite[];
  attendanceRecords: AttendanceRecordRowLite[];
  payrollEntries: PayrollEntryRowLite[];
  bonRequests: BonRequestRowLite[];
  purchaseRequisitions: PurchaseRequisitionRowLite[];
  purchaseOrders: PurchaseOrderRowLite[];
  purchaseReceipts: PurchaseReceiptRowLite[];
  clientPortalTokens: ClientPortalTokenRowLite[];
  csTickets: CsTicketRowLite[];
  estimations: EstimationRowLite[];
  inventoryItems?: InventoryItemRowLite[];
};

export type AuditFindingDraft = {
  domain: AuditDomain;
  detector: string;
  severity: FindingSeverity;
  title: string;
  description: string;
  rupiahImpact: number;
  entityType: string;
  entityId: string;
  evidenceRefs: string[];
  dedupeKey: string;
  rootCauseKey: string;
  ageDays: number;
  metadata?: Record<string, unknown>;
};

export type CandidateDetectorProposal = {
  detectorCode: string;
  tableName: string;
  columnName: string;
  title: string;
  rationale: string;
  nullRatioPct: number;
  sampleRows: number;
  affectedCount: number;
  evidenceRefs: string[];
  reviewOnly: true;
};

export type DomainHealthBreakdown = {
  domain: OperationalDomain;
  label: string;
  status: 'aktif' | 'perlu_data';
  rowCount: number;
  findingCount: number;
  criticalCount: number;
  highCount: number;
  rupiahImpact: number;
  rawWeight: number;
  normalizedWeight: number;
  penaltyPoints: number;
  score: number | null;
};

export type RupiahImpactBreakdown = {
  overdueReceivablesRp: number;
  overduePayablesRp: number;
  delayedProjectsRp: number;
  overbudgetRapRp: number;
  missingReceiptsRp: number;
  negativeAccountBalancesRp: number;
  otherRp: number;
};

export type BusinessHealthReport = {
  totalScore: number;
  criticalCount: number;
  openFindingCount: number;
  /** Total dampak terdeduplikasi per entitas unik (tidak menghitung ganda entitas yang sama). */
  totalRupiahImpact: number;
  /** Total mentah penjumlahan semua temuan sebelum deduplikasi (hanya untuk referensi audit internal). */
  rawSumRupiahImpact?: number;
  /** Rincian sumber nilai dampak agar pengguna tahu persis komponen angkanya. */
  rupiahImpactBreakdown?: RupiahImpactBreakdown;
  affectedDomains: OperationalDomain[];
  domains: DomainHealthBreakdown[];
  formulaSummary: string;
};

export type NoticeEvaluation = {
  shouldNotify: boolean;
  kind: 'data_tidak_rapi';
  severity: FindingSeverity;
  title: string;
  summary: string;
  findingCount: number;
  rupiahImpact: number;
  healthScore: number;
  affectedDomains: OperationalDomain[];
  dedupeKey: string;
  suppressedReason: 'none' | 'kill_switch' | 'snoozed' | 'healthy';
};

export type AuditOptions = {
  staleProjectDays?: number;
  ancientProjectDays?: number;
  staleAttendanceDays?: number;
  staleBonDays?: number;
  stalePrDays?: number;
  stalePoDays?: number;
  staleTicketHours?: number;
  staleEstimationDays?: number;
  killSwitch?: boolean;
  snoozedUntil?: string | null;
  minScoreThreshold?: number;
  minOpenFindingsThreshold?: number;
};

export const DOMAIN_LABELS: Record<OperationalDomain, string> = {
  keuangan: 'Keuangan',
  proyek: 'Proyek & Lapangan',
  sdm: 'SDM & Absensi',
  kualitas_data: 'Kualitas Data',
  purchasing: 'Purchasing & Stok',
  cs: 'CS & Portal Klien',
};

export const DOMAIN_WEIGHTS: Record<OperationalDomain, number> = {
  keuangan: 0.28,
  proyek: 0.26,
  sdm: 0.16,
  kualitas_data: 0.14,
  purchasing: 0.08,
  cs: 0.08,
};

export const SEVERITY_BASE_PENALTY: Record<FindingSeverity, number> = {
  kritis: 18,
  tinggi: 9,
  sedang: 4,
  rendah: 1.5,
  info: 0,
};

export const NOTICE_THRESHOLDS = {
  minHealthScore: 70,
  minCriticalCount: 1,
  minOpenFindings: 10,
} as const;

export const BUSINESS_HEALTH_FORMULA =
  'Skor per domain = max(0, 100 - sum(penalti * faktor_rupiah * faktor_umur / sqrt(k), cap 32/detektor)). ' +
  'Total tertimbang (Keuangan 28%, Proyek 26%, SDM 16%, Kualitas Data 14%, Purchasing 8%, CS 8%), ' +
  'otomatis merenormalisasi domain yang punya data (domain kosong berlabel Perlu data).';

function toNum(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function toIntRupiah(v: unknown): number {
  const n = Math.round(Math.abs(toNum(v, 0)));
  return Number.isFinite(n) ? n : 0;
}

function normalizeStr(v: string | null | undefined): string {
  return String(v ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function parseDateMs(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const parsed = Date.parse(s.length === 10 ? `${s}T00:00:00Z` : s);
  return Number.isFinite(parsed) ? parsed : null;
}

function diffDays(earlierIso: string | null | undefined, todayMs: number): number {
  const ms = parseDateMs(earlierIso);
  if (ms === null) return 0;
  return Math.max(0, Math.floor((todayMs - ms) / 86_400_000));
}

function isPlausibleDate(raw: string | null | undefined): boolean {
  const ms = parseDateMs(raw);
  if (ms === null) return true;
  const year = new Date(ms).getUTCFullYear();
  return year >= 2000 && year <= 2035;
}

function resolveToday(todayIso?: string): { todayIso: string; todayMs: number } {
  if (todayIso && /^\d{4}-\d{2}-\d{2}/.test(todayIso)) {
    const clean = todayIso.slice(0, 10);
    return { todayIso: clean, todayMs: Date.parse(`${clean}T12:00:00Z`) };
  }
  const now = new Date();
  const clean = now.toISOString().slice(0, 10);
  return { todayIso: clean, todayMs: Date.parse(`${clean}T12:00:00Z`) };
}

function isProjectActive(status: string | null | undefined): boolean {
  const s = normalizeStr(status);
  return s === '' || s === 'active' || s === 'in_progress' || s === 'berjalan' || s === 'ongoing';
}

function isProjectDone(status: string | null | undefined): boolean {
  const s = normalizeStr(status);
  return s === 'completed' || s === 'selesai' || s === 'closed' || s === 'done';
}

function calcMedian(sortedNums: number[]): number {
  if (sortedNums.length === 0) return 0;
  const mid = Math.floor(sortedNums.length / 2);
  if (sortedNums.length % 2 === 0) {
    return (sortedNums[mid - 1] + sortedNums[mid]) / 2;
  }
  return sortedNums[mid];
}

export function detectProjectFindings(
  snapshot: BusinessAuditSnapshot,
  todayIso: string,
  todayMs: number,
  opts: Required<Pick<AuditOptions, 'staleProjectDays' | 'ancientProjectDays'>>,
): AuditFindingDraft[] {
  const findings: AuditFindingDraft[] = [];
  const activeProjects = (snapshot.projects ?? []).filter((p) => !p.deleted_at);
  const projectMap = new Map(activeProjects.map((p) => [p.id, p]));
  const workItemsByProject = new Map<string, WorkItemRowLite[]>();
  for (const wi of snapshot.workItems ?? []) {
    const list = workItemsByProject.get(wi.project_id) ?? [];
    list.push(wi);
    workItemsByProject.set(wi.project_id, list);
  }

  const dailyLogsByProject = new Map<string, DailyLogRowLite[]>();
  for (const log of snapshot.dailyLogs ?? []) {
    const list = dailyLogsByProject.get(log.project_id) ?? [];
    list.push(log);
    dailyLogsByProject.set(log.project_id, list);
  }

  const rapById = new Map<string, RapItemRowLite>();
  const rapBudgetByProject = new Map<string, number>();
  for (const r of snapshot.rapItems ?? []) {
    rapById.set(r.id, r);
    const val = Math.max(0, toNum(r.quantity) * toNum(r.unit_price));
    rapBudgetByProject.set(r.project_id, (rapBudgetByProject.get(r.project_id) ?? 0) + val);
  }

  const realByRap = new Map<string, number>();
  const realByProject = new Map<string, number>();

  for (const c of snapshot.costRealizations ?? []) {
    if (c.deleted_at) continue;
    const amt = Math.max(0, toNum(c.total_amount));
    realByProject.set(c.project_id, (realByProject.get(c.project_id) ?? 0) + amt);
    if (c.rap_item_id) {
      realByRap.set(c.rap_item_id, (realByRap.get(c.rap_item_id) ?? 0) + amt);
    } else if (projectMap.has(c.project_id)) {
      findings.push({
        domain: 'proyek',
        detector: 'realisasi_tanpa_rap',
        severity: amt >= 5_000_000 ? 'tinggi' : 'sedang',
        title: `Realisasi biaya tanpa pos RAP (${c.description || 'tanpa uraian'})`,
        description: `Realisasi Rp ${toIntRupiah(amt).toLocaleString('id-ID')} pada proyek ${projectMap.get(c.project_id)?.name || c.project_id} belum tertaut ke item RAP.`,
        rupiahImpact: toIntRupiah(amt),
        entityType: 'planner_cost_realizations',
        entityId: c.id,
        evidenceRefs: [`planner_cost_realizations:${c.id}`, `planner_projects:${c.project_id}`],
        dedupeKey: `proyek:realisasi_tanpa_rap:${c.id}`,
        rootCauseKey: 'kontrol_rap_realisasi',
        ageDays: diffDays(c.date, todayMs),
      });
    }
  }

  for (const [rapId, spent] of realByRap.entries()) {
    const rap = rapById.get(rapId);
    if (!rap) continue;
    const budget = Math.max(0, toNum(rap.quantity) * toNum(rap.unit_price));
    if (budget > 0 && spent > budget * 1.05) {
      const overrun = toIntRupiah(spent - budget);
      findings.push({
        domain: 'proyek',
        detector: 'realisasi_melebihi_rap',
        severity: spent > budget * 1.25 ? 'kritis' : 'tinggi',
        title: `Realisasi melebihi pagu RAP (${rap.name || rapId})`,
        description: `Realisasi Rp ${toIntRupiah(spent).toLocaleString('id-ID')} melampaui RAP Rp ${toIntRupiah(budget).toLocaleString('id-ID')} (selisih Rp ${overrun.toLocaleString('id-ID')}).`,
        rupiahImpact: overrun,
        entityType: 'planner_rap_items',
        entityId: rapId,
        evidenceRefs: [`planner_rap_items:${rapId}`, `planner_projects:${rap.project_id}`],
        dedupeKey: `proyek:realisasi_melebihi_rap:${rapId}`,
        rootCauseKey: 'kontrol_rap_realisasi',
        ageDays: 0,
        metadata: { rapBudget: toIntRupiah(budget), spent: toIntRupiah(spent), overrun },
      });
    }
  }

  for (const p of activeProjects) {
    const label = p.name?.trim() || p.id;
    const progress = toNum(p.progress_pct, 0);
    const budget = Math.max(0, toNum(p.total_budget, 0));
    const logs = dailyLogsByProject.get(p.id) ?? [];
    const items = workItemsByProject.get(p.id) ?? [];

    const latestLogDate = logs.reduce<string | null>((acc, l) => {
      if (!l.date) return acc;
      return !acc || l.date > acc ? l.date : acc;
    }, null);
    const lastTouchIso = latestLogDate && (!p.updated_at || latestLogDate > p.updated_at.slice(0, 10))
      ? latestLogDate
      : p.updated_at;
    const staleDays = diffDays(lastTouchIso, todayMs);

    if (isProjectActive(p.status) && progress < 100 && lastTouchIso && staleDays >= opts.ancientProjectDays) {
      findings.push({
        domain: 'proyek',
        detector: 'proyek_lama_tidak_diperbarui',
        severity: 'tinggi',
        title: `Proyek lama tidak diperbarui (${label})`,
        description: `Proyek aktif berstatus "${p.status || 'aktif'}" belum memiliki pembaruan progres selama ${staleDays} hari.`,
        rupiahImpact: toIntRupiah(budget),
        entityType: 'planner_projects',
        entityId: p.id,
        evidenceRefs: [`planner_projects:${p.id}`],
        dedupeKey: `proyek:proyek_lama_tidak_diperbarui:${p.id}`,
        rootCauseKey: 'disiplin_update_proyek',
        ageDays: staleDays,
      });
    } else if (isProjectActive(p.status) && progress < 100 && lastTouchIso && staleDays >= opts.staleProjectDays) {
      findings.push({
        domain: 'proyek',
        detector: 'proyek_stagnan_n_hari',
        severity: 'sedang',
        title: `Progres proyek stagnan ${staleDays} hari (${label})`,
        description: `Progres proyek tertahan di ${progress}% selama ${staleDays} hari tanpa log baru.`,
        rupiahImpact: toIntRupiah(budget * 0.1),
        entityType: 'planner_projects',
        entityId: p.id,
        evidenceRefs: [`planner_projects:${p.id}`],
        dedupeKey: `proyek:proyek_stagnan:${p.id}`,
        rootCauseKey: 'disiplin_update_proyek',
        ageDays: staleDays,
      });
    }

    const hasPhotoProof = logs.some((l) => Array.isArray(l.photo_urls) && l.photo_urls.length > 0);
    if (progress > 0 && !hasPhotoProof) {
      findings.push({
        domain: 'proyek',
        detector: 'progres_tanpa_bukti',
        severity: progress >= 50 ? 'tinggi' : 'sedang',
        title: `Progres ${progress}% tanpa foto bukti (${label})`,
        description: `Proyek mencatat progres ${progress}% namun belum ada foto bukti di planner_daily_logs.`,
        rupiahImpact: 0,
        entityType: 'planner_projects',
        entityId: p.id,
        evidenceRefs: [`planner_projects:${p.id}`],
        dedupeKey: `proyek:progres_tanpa_bukti:${p.id}`,
        rootCauseKey: 'disiplin_bukti_lapangan',
        ageDays: staleDays,
      });
    }

    if (isProjectActive(p.status) && p.planned_end && p.planned_end.slice(0, 10) < todayIso && progress < 100) {
      const overdueDays = diffDays(p.planned_end, todayMs);
      findings.push({
        domain: 'proyek',
        detector: 'tenggat_terlewat',
        severity: overdueDays > 14 ? 'kritis' : 'tinggi',
        title: `Tenggat proyek terlewat ${overdueDays} hari (${label})`,
        description: `Batas rencana selesai ${p.planned_end.slice(0, 10)}, progres saat ini baru ${progress}%.`,
        rupiahImpact: toIntRupiah(budget * ((100 - progress) / 100)),
        entityType: 'planner_projects',
        entityId: p.id,
        evidenceRefs: [`planner_projects:${p.id}`],
        dedupeKey: `proyek:tenggat_terlewat:${p.id}`,
        rootCauseKey: 'keterlambatan_jadwal_proyek',
        ageDays: overdueDays,
      });
    }

    const missingMeta: string[] = [];
    if (!p.client_name?.trim()) missingMeta.push('client_name');
    if (budget <= 0) missingMeta.push('total_budget');
    if (!p.planned_start) missingMeta.push('planned_start');
    if (!p.planned_end) missingMeta.push('planned_end');
    if (missingMeta.length > 0) {
      findings.push({
        domain: 'proyek',
        detector: 'proyek_metadata_tidak_lengkap',
        severity: missingMeta.includes('total_budget') ? 'tinggi' : 'sedang',
        title: `Data inti proyek tidak lengkap (${label})`,
        description: `Kolom penting proyek masih kosong: ${missingMeta.join(', ')}.`,
        rupiahImpact: 0,
        entityType: 'planner_projects',
        entityId: p.id,
        evidenceRefs: [`planner_projects:${p.id}`],
        dedupeKey: `proyek:metadata_tidak_lengkap:${p.id}`,
        rootCauseKey: 'kelengkapan_master_proyek',
        ageDays: 0,
        metadata: { missingColumns: missingMeta },
      });
    }

    if ((isProjectActive(p.status) && progress >= 100) || (isProjectDone(p.status) && progress < 95)) {
      findings.push({
        domain: 'proyek',
        detector: 'status_proyek_tidak_sesuai',
        severity: 'sedang',
        title: `Status proyek tidak selaras dengan progres (${label})`,
        description: `Status "${p.status || '-'}" bertentangan dengan progress_pct=${progress}%.`,
        rupiahImpact: 0,
        entityType: 'planner_projects',
        entityId: p.id,
        evidenceRefs: [`planner_projects:${p.id}`],
        dedupeKey: `proyek:status_tidak_sesuai:${p.id}`,
        rootCauseKey: 'sinkronisasi_status_proyek',
        ageDays: 0,
      });
    }

    if (items.length > 0) {
      const zeroWeightItems = items.filter((i) => toNum(i.weight, 0) <= 0);
      if (zeroWeightItems.length > 0) {
        findings.push({
          domain: 'proyek',
          detector: 'work_item_tanpa_bobot',
          severity: 'sedang',
          title: `${zeroWeightItems.length} item pekerjaan tanpa bobot (${label})`,
          description: `Item pekerjaan tanpa bobot menyebabkan perhitungan kurva-S dan progres proyek bias.`,
          rupiahImpact: 0,
          entityType: 'planner_projects',
          entityId: p.id,
          evidenceRefs: [
            `planner_projects:${p.id}`,
            ...zeroWeightItems.slice(0, 5).map((wi) => `planner_work_items:${wi.id}`),
          ],
          dedupeKey: `proyek:work_item_tanpa_bobot:${p.id}`,
          rootCauseKey: 'kelengkapan_master_proyek',
          ageDays: 0,
        });
      }
      for (const wi of items) {
        if (wi.planned_end && wi.planned_end.slice(0, 10) < todayIso && toNum(wi.progress_pct, 0) < 100 && !isProjectDone(wi.status)) {
          findings.push({
            domain: 'proyek',
            detector: 'tenggat_terlewat',
            severity: 'sedang',
            title: `Item kerja lewat tenggat (${wi.name || wi.id})`,
            description: `Item pada ${label} melewati rencana ${wi.planned_end.slice(0, 10)} (progres ${toNum(wi.progress_pct, 0)}%).`,
            rupiahImpact: 0,
            entityType: 'planner_work_items',
            entityId: wi.id,
            evidenceRefs: [`planner_work_items:${wi.id}`, `planner_projects:${p.id}`],
            dedupeKey: `proyek:wi_tenggat:${wi.id}`,
            rootCauseKey: 'keterlambatan_jadwal_proyek',
            ageDays: diffDays(wi.planned_end, todayMs),
          });
        }
      }
    }

    const totalProjectReal = realByProject.get(p.id) ?? 0;
    const pagu = budget > 0 ? budget : (rapBudgetByProject.get(p.id) ?? 0);
    if (pagu > 0 && totalProjectReal > pagu * 1.05 && realByRap.size === 0) {
      findings.push({
        domain: 'proyek',
        detector: 'realisasi_melebihi_rap',
        severity: 'tinggi',
        title: `Total biaya melampaui pagu proyek (${label})`,
        description: `Total realisasi Rp ${toIntRupiah(totalProjectReal).toLocaleString('id-ID')} melampaui anggaran Rp ${toIntRupiah(pagu).toLocaleString('id-ID')}.`,
        rupiahImpact: toIntRupiah(totalProjectReal - pagu),
        entityType: 'planner_projects',
        entityId: p.id,
        evidenceRefs: [`planner_projects:${p.id}`],
        dedupeKey: `proyek:project_overbudget:${p.id}`,
        rootCauseKey: 'kontrol_rap_realisasi',
        ageDays: 0,
      });
    }
  }

  return findings;
}

export function detectFinanceFindings(
  snapshot: BusinessAuditSnapshot,
  todayIso: string,
  todayMs: number,
): AuditFindingDraft[] {
  const findings: AuditFindingDraft[] = [];
  const activeProjects = (snapshot.projects ?? []).filter((p) => !p.deleted_at);

  // 1. Piutang jatuh tempo (umur & prioritas)
  for (const r of snapshot.receivables ?? []) {
    const remaining = Math.max(0, toNum(r.amount) - toNum(r.paid_amount));
    const status = normalizeStr(r.status);
    if (remaining <= 0 || status === 'paid' || status === 'lunas') continue;
    if (r.due_date && r.due_date.slice(0, 10) < todayIso) {
      const age = diffDays(r.due_date, todayMs);
      const sev: FindingSeverity = age > 60 || remaining >= 50_000_000 ? 'kritis' : age > 14 ? 'tinggi' : 'sedang';
      findings.push({
        domain: 'keuangan',
        detector: 'piutang_jatuh_tempo',
        severity: sev,
        title: `Piutang jatuh tempo ${age} hari (${r.debtor_name || 'Tanpa nama'})`,
        description: `Sisa tagihan Rp ${toIntRupiah(remaining).toLocaleString('id-ID')} melewati jatuh tempo ${r.due_date.slice(0, 10)}.`,
        rupiahImpact: toIntRupiah(remaining),
        entityType: 'planner_receivables',
        entityId: r.id,
        evidenceRefs: [`planner_receivables:${r.id}`],
        dedupeKey: `keuangan:piutang_jatuh_tempo:${r.id}`,
        rootCauseKey: 'penagihan_piutang_terlambat',
        ageDays: age,
        metadata: { overdueDays: age, remainingRupiah: toIntRupiah(remaining) },
      });
    }
    if (!r.party_id) {
      findings.push({
        domain: 'keuangan',
        detector: 'pihak_master_kosong',
        severity: 'sedang',
        title: `Piutang belum tertaut ke master pihak (${r.debtor_name || r.id})`,
        description: `party_id kosong sehingga agregasi hutang-piutang per pihak tidak tersambung.`,
        rupiahImpact: toIntRupiah(remaining),
        entityType: 'planner_receivables',
        entityId: r.id,
        evidenceRefs: [`planner_receivables:${r.id}`],
        dedupeKey: `keuangan:party_link_rec:${r.id}`,
        rootCauseKey: 'master_pihak_belum_terbentuk',
        ageDays: 0,
      });
    }
  }

  // 2. Hutang tanpa jadwal atau jatuh tempo
  for (const p of snapshot.payables ?? []) {
    const remaining = Math.max(0, toNum(p.amount) - toNum(p.paid_amount));
    const status = normalizeStr(p.status);
    if (remaining <= 0 || status === 'paid' || status === 'lunas') continue;
    if (!p.due_date || p.due_date.slice(0, 10) < todayIso) {
      const overdue = p.due_date ? diffDays(p.due_date, todayMs) : 0;
      findings.push({
        domain: 'keuangan',
        detector: 'hutang_tanpa_jadwal',
        severity: overdue > 14 ? 'tinggi' : 'sedang',
        title: p.due_date
          ? `Hutang melewati jatuh tempo ${overdue} hari (${p.creditor_name || 'Vendor'})`
          : `Hutang tanpa tanggal jatuh tempo (${p.creditor_name || 'Vendor'})`,
        description: `Sisa kewajiban Rp ${toIntRupiah(remaining).toLocaleString('id-ID')} perlu penjadwalan pembayaran.`,
        rupiahImpact: toIntRupiah(remaining),
        entityType: 'planner_payables',
        entityId: p.id,
        evidenceRefs: [`planner_payables:${p.id}`],
        dedupeKey: `keuangan:hutang:${p.id}`,
        rootCauseKey: 'manajemen_hutang_vendor',
        ageDays: overdue,
      });
    }
  }

  // 3. Jurnal tidak seimbang
  const lineTotalsByJournal = new Map<string, { debit: number; credit: number; count: number }>();
  for (const line of snapshot.journalLines ?? []) {
    const cur = lineTotalsByJournal.get(line.journal_id) ?? { debit: 0, credit: 0, count: 0 };
    cur.debit += toNum(line.debit, 0);
    cur.credit += toNum(line.credit, 0);
    cur.count += 1;
    lineTotalsByJournal.set(line.journal_id, cur);
  }
  const entryMap = new Map((snapshot.journalEntries ?? []).map((e) => [e.id, e]));
  for (const [journalId, totals] of lineTotalsByJournal.entries()) {
    const diff = Math.abs(Math.round(totals.debit - totals.credit));
    if (diff > 1) {
      const entry = entryMap.get(journalId);
      findings.push({
        domain: 'keuangan',
        detector: 'jurnal_tidak_seimbang',
        severity: 'kritis',
        title: `Jurnal tidak seimbang (selisih Rp ${diff.toLocaleString('id-ID')})`,
        description: `Entri ${entry?.description || journalId} memiliki debit Rp ${toIntRupiah(totals.debit).toLocaleString('id-ID')} vs kredit Rp ${toIntRupiah(totals.credit).toLocaleString('id-ID')}.`,
        rupiahImpact: diff,
        entityType: 'planner_journal_entries',
        entityId: journalId,
        evidenceRefs: [`planner_journal_entries:${journalId}`],
        dedupeKey: `keuangan:jurnal_tidak_seimbang:${journalId}`,
        rootCauseKey: 'integritas_buku_besar',
        ageDays: diffDays(entry?.entry_date, todayMs),
      });
    }
  }

  // 4. Duplikat transaksi & transaksi tanpa bukti & outlier nominal
  const seenCostFp = new Map<string, CostRealizationRowLite[]>();
  const activeRealAmounts: number[] = [];
  const realSumByProject = new Map<string, number>();

  for (const c of snapshot.costRealizations ?? []) {
    if (c.deleted_at) continue;
    const amt = Math.max(0, toNum(c.total_amount));
    if (amt > 0) activeRealAmounts.push(amt);
    realSumByProject.set(c.project_id, (realSumByProject.get(c.project_id) ?? 0) + amt);

    const fp = `${c.project_id}|${(c.date || '').slice(0, 10)}|${toIntRupiah(amt)}|${normalizeStr(c.description)}`;
    const bucket = seenCostFp.get(fp) ?? [];
    bucket.push(c);
    seenCostFp.set(fp, bucket);

    if (!c.receipt_url?.trim() && amt >= 100_000) {
      findings.push({
        domain: 'keuangan',
        detector: 'transaksi_tanpa_bukti_atau_ref',
        severity: amt >= 5_000_000 ? 'tinggi' : 'sedang',
        title: `Realisasi biaya tanpa bukti/nota (${c.description || c.id})`,
        description: `Pengeluaran Rp ${toIntRupiah(amt).toLocaleString('id-ID')} tidak memiliki receipt_url atau referensi bukti.`,
        rupiahImpact: toIntRupiah(amt),
        entityType: 'planner_cost_realizations',
        entityId: c.id,
        evidenceRefs: [`planner_cost_realizations:${c.id}`, `planner_projects:${c.project_id}`],
        dedupeKey: `keuangan:tanpa_bukti:${c.id}`,
        rootCauseKey: 'disiplin_bukti_keuangan',
        ageDays: diffDays(c.date, todayMs),
        metadata: { hasJournalEntry: Boolean(c.journal_entry_id) },
      });
    }
  }

  for (const [fp, rows] of seenCostFp.entries()) {
    if (rows.length > 1) {
      const sample = rows[0];
      const dupAmount = toIntRupiah(toNum(sample.total_amount) * (rows.length - 1));
      findings.push({
        domain: 'keuangan',
        detector: 'duplikat_transaksi',
        severity: dupAmount >= 1_000_000 ? 'tinggi' : 'sedang',
        title: `Dugaan duplikat ${rows.length}x realisasi biaya (${sample.description || sample.id})`,
        description: `${rows.length} transaksi berurutan memiliki proyek, tanggal, nominal, dan uraian identik.`,
        rupiahImpact: dupAmount,
        entityType: 'planner_cost_realizations',
        entityId: sample.id,
        evidenceRefs: rows.map((r) => `planner_cost_realizations:${r.id}`),
        dedupeKey: `keuangan:duplikat_cost:${fp}`,
        rootCauseKey: 'duplikasi_pencatatan_transaksi',
        ageDays: diffDays(sample.date, todayMs),
      });
    }
  }

  // Opex tanpa bukti
  for (const o of snapshot.opexRealizations ?? []) {
    const amt = Math.max(0, toNum(o.amount));
    if (!o.attachment_url?.trim() && amt >= 100_000) {
      findings.push({
        domain: 'keuangan',
        detector: 'transaksi_tanpa_bukti_atau_ref',
        severity: 'sedang',
        title: `Opex tanpa lampiran bukti (${o.notes || o.id})`,
        description: `Biaya operasional Rp ${toIntRupiah(amt).toLocaleString('id-ID')} belum melampirkan nota/kwitansi.`,
        rupiahImpact: toIntRupiah(amt),
        entityType: 'planner_opex_realizations',
        entityId: o.id,
        evidenceRefs: [`planner_opex_realizations:${o.id}`],
        dedupeKey: `keuangan:opex_tanpa_bukti:${o.id}`,
        rootCauseKey: 'disiplin_bukti_keuangan',
        ageDays: diffDays(o.paid_date, todayMs),
      });
    }
  }

  // Outlier nominal berbasis median/IQR (tanpa LLM)
  if (activeRealAmounts.length >= 6) {
    const sorted = [...activeRealAmounts].sort((a, b) => a - b);
    const med = calcMedian(sorted);
    const threshold = Math.max(med * 10, 50_000_000);
    for (const c of snapshot.costRealizations ?? []) {
      if (c.deleted_at) continue;
      const amt = toNum(c.total_amount);
      if (amt > threshold) {
        findings.push({
          domain: 'keuangan',
          detector: 'outlier_nominal',
          severity: 'sedang',
          title: `Outlier nominal realisasi biaya (Rp ${toIntRupiah(amt).toLocaleString('id-ID')})`,
          description: `Nominal jauh di atas median historis Rp ${toIntRupiah(med).toLocaleString('id-ID')}; perlu verifikasi salah ketik nol.`,
          rupiahImpact: toIntRupiah(amt),
          entityType: 'planner_cost_realizations',
          entityId: c.id,
          evidenceRefs: [`planner_cost_realizations:${c.id}`],
          dedupeKey: `keuangan:outlier:${c.id}`,
          rootCauseKey: 'anomali_input_nominal',
          ageDays: diffDays(c.date, todayMs),
        });
      }
    }
  }

  // 5. Saldo janggal
  for (const acc of snapshot.financeAccounts ?? []) {
    const typeNorm = normalizeStr(acc.type);
    const catNorm = normalizeStr(acc.category);
    const bal = toNum(acc.current_balance, 0);
    const isCashAsset = typeNorm === 'asset' || /kas|cash|bank|wallet/.test(catNorm) || /kas|bank/.test(normalizeStr(acc.name));
    if (isCashAsset && bal < 0) {
      findings.push({
        domain: 'keuangan',
        detector: 'saldo_janggal',
        severity: 'kritis',
        title: `Saldo akun kas/aset negatif (${acc.name || acc.id})`,
        description: `Saldo tercatat Rp ${Math.round(bal).toLocaleString('id-ID')} menunjukkan transaksi masuk belum tercatat atau dobel pengeluaran.`,
        rupiahImpact: toIntRupiah(bal),
        entityType: 'planner_finance_accounts',
        entityId: acc.id,
        evidenceRefs: [`planner_finance_accounts:${acc.id}`],
        dedupeKey: `keuangan:saldo_negatif:${acc.id}`,
        rootCauseKey: 'integritas_buku_besar',
        ageDays: 0,
      });
    }
  }

  // 6. Total turunan proyek vs komponen & estimasi vs komponen
  const incomeSumByProject = new Map<string, number>();
  for (const inc of snapshot.projectIncomes ?? []) {
    if (inc.deleted_at) continue;
    incomeSumByProject.set(inc.project_id, (incomeSumByProject.get(inc.project_id) ?? 0) + Math.max(0, toNum(inc.amount)));
  }

  for (const p of activeProjects) {
    if (snapshot.costRealizations.length > 0 && p.total_spent != null) {
      const calcSpent = realSumByProject.get(p.id) ?? 0;
      const recordedSpent = toNum(p.total_spent, 0);
      const delta = Math.abs(Math.round(recordedSpent - calcSpent));
      if (delta > 1_000) {
        findings.push({
          domain: 'keuangan',
          detector: 'total_turunan_tidak_cocok',
          severity: 'tinggi',
          title: `Total biaya proyek tidak cocok (${p.name || p.id})`,
          description: `Kolom total_spent=Rp ${toIntRupiah(recordedSpent).toLocaleString('id-ID')} sedangkan jumlah realisasi=Rp ${toIntRupiah(calcSpent).toLocaleString('id-ID')}.`,
          rupiahImpact: delta,
          entityType: 'planner_projects',
          entityId: p.id,
          evidenceRefs: [`planner_projects:${p.id}`],
          dedupeKey: `keuangan:turunan_spent:${p.id}`,
          rootCauseKey: 'sinkronisasi_total_turunan',
          ageDays: 0,
          metadata: { field: 'total_spent', recorded: toIntRupiah(recordedSpent), computed: toIntRupiah(calcSpent) },
        });
      }
    }
    if ((snapshot.projectIncomes?.length ?? 0) > 0 && p.total_received != null) {
      const calcIncome = incomeSumByProject.get(p.id) ?? 0;
      const recordedIncome = toNum(p.total_received, 0);
      const delta = Math.abs(Math.round(recordedIncome - calcIncome));
      if (delta > 1_000) {
        findings.push({
          domain: 'keuangan',
          detector: 'total_turunan_tidak_cocok',
          severity: 'tinggi',
          title: `Total pemasukan proyek tidak cocok (${p.name || p.id})`,
          description: `Kolom total_received=Rp ${toIntRupiah(recordedIncome).toLocaleString('id-ID')} sedangkan jumlah penerimaan=Rp ${toIntRupiah(calcIncome).toLocaleString('id-ID')}.`,
          rupiahImpact: delta,
          entityType: 'planner_projects',
          entityId: p.id,
          evidenceRefs: [`planner_projects:${p.id}`],
          dedupeKey: `keuangan:turunan_received:${p.id}`,
          rootCauseKey: 'sinkronisasi_total_turunan',
          ageDays: 0,
          metadata: { field: 'total_received', recorded: toIntRupiah(recordedIncome), computed: toIntRupiah(calcIncome) },
        });
      }
    }
  }

  for (const est of snapshot.estimations ?? []) {
    if (est.deleted_at || !est.items || est.items.length === 0) continue;
    const itemsSum = est.items
      .filter((it) => it.included !== false)
      .reduce((acc, it) => acc + toNum(it.total_selling, 0), 0);
    const disc = toNum(est.discount_amount, 0);
    const taxRate = toNum(est.tax_pct, 0) / 100;
    const expected = Math.max(0, (itemsSum - disc) * (1 + taxRate));
    const recorded = toNum(est.total_selling_price, 0);
    const delta = Math.abs(Math.round(recorded - expected));
    if (delta > 2_000) {
      findings.push({
        domain: 'keuangan',
        detector: 'total_turunan_tidak_cocok',
        severity: 'sedang',
        title: `Total penawaran tidak selaras rincian item (${est.code || est.title || est.id})`,
        description: `total_selling_price=Rp ${toIntRupiah(recorded).toLocaleString('id-ID')} berbeda Rp ${delta.toLocaleString('id-ID')} dari komponen item/diskon/PPN.`,
        rupiahImpact: delta,
        entityType: 'planner_estimations',
        entityId: est.id,
        evidenceRefs: [`planner_estimations:${est.id}`],
        dedupeKey: `keuangan:turunan_est:${est.id}`,
        rootCauseKey: 'sinkronisasi_total_turunan',
        ageDays: 0,
      });
    }
  }

  return findings;
}

export function detectHrFindings(
  snapshot: BusinessAuditSnapshot,
  _todayIso: string,
  todayMs: number,
  opts: Required<Pick<AuditOptions, 'staleAttendanceDays' | 'staleBonDays'>>,
): AuditFindingDraft[] {
  const findings: AuditFindingDraft[] = [];
  const activeMembers = (snapshot.orgMembers ?? []).filter((m) => !m.removed_at);

  const attendanceDatesByUser = new Map<string, Set<string>>();
  const lastAttendanceByUser = new Map<string, string>();
  const duplicateAttendanceKey = new Set<string>();

  for (const att of snapshot.attendanceRecords ?? []) {
    const userId = att.user_id ?? '';
    const dateKey = (att.recorded_at ?? '').slice(0, 10);
    if (userId && dateKey) {
      const set = attendanceDatesByUser.get(userId) ?? new Set<string>();
      set.add(dateKey);
      attendanceDatesByUser.set(userId, set);
      const prev = lastAttendanceByUser.get(userId);
      if (!prev || dateKey > prev) lastAttendanceByUser.set(userId, dateKey);

      const typeKey = `${userId}|${dateKey}|${normalizeStr(att.type)}`;
      if (duplicateAttendanceKey.has(typeKey)) {
        findings.push({
          domain: 'sdm',
          detector: 'absensi_janggal',
          severity: 'sedang',
          title: `Absensi ganda pada tanggal ${dateKey}`,
          description: `Lebih dari satu catatan "${att.type || 'checkin'}" pada hari yang sama untuk user ${userId}.`,
          rupiahImpact: 0,
          entityType: 'planner_attendance_records',
          entityId: att.id,
          evidenceRefs: [`planner_attendance_records:${att.id}`],
          dedupeKey: `sdm:absensi_ganda:${typeKey}`,
          rootCauseKey: 'integritas_absensi_sdm',
          ageDays: diffDays(dateKey, todayMs),
        });
      }
      duplicateAttendanceKey.add(typeKey);
    }

    if (att.is_offsite || normalizeStr(att.geofence_status) === 'outside' || normalizeStr(att.geofence_status) === 'flagged') {
      findings.push({
        domain: 'sdm',
        detector: 'absensi_janggal',
        severity: 'tinggi',
        title: `Absensi di luar geofence (${dateKey || att.id})`,
        description: `Catatan absensi berstatus offsite / luar radius geofence proyek.`,
        rupiahImpact: 0,
        entityType: 'planner_attendance_records',
        entityId: att.id,
        evidenceRefs: [`planner_attendance_records:${att.id}`],
        dedupeKey: `sdm:absensi_geofence:${att.id}`,
        rootCauseKey: 'integritas_absensi_sdm',
        ageDays: diffDays(dateKey, todayMs),
      });
    }
  }

  for (const m of activeMembers) {
    const uid = m.user_id ?? m.id;
    const statusNorm = normalizeStr(m.status);

    if (statusNorm === 'invited' || (!m.last_active_at && m.joined_at && diffDays(m.joined_at, todayMs) >= 3)) {
      findings.push({
        domain: 'sdm',
        detector: 'anggota_belum_aktivasi',
        severity: 'sedang',
        title: `Anggota organisasi belum aktif/login (${m.position || m.id})`,
        description: `Status "${m.status || 'active'}" dengan last_active_at masih kosong.`,
        rupiahImpact: 0,
        entityType: 'planner_org_members',
        entityId: m.id,
        evidenceRefs: [`planner_org_members:${m.id}`],
        dedupeKey: `sdm:belum_aktivasi:${m.id}`,
        rootCauseKey: 'onboarding_aktivasi_tim',
        ageDays: diffDays(m.joined_at, todayMs),
      });
    }

    if (m.user_id && normalizeStr(m.role) === 'worker') {
      const lastAtt = lastAttendanceByUser.get(m.user_id);
      if ((snapshot.attendanceRecords?.length ?? 0) > 0 && (!lastAtt || diffDays(lastAtt, todayMs) >= opts.staleAttendanceDays)) {
        const days = lastAtt ? diffDays(lastAtt, todayMs) : opts.staleAttendanceDays;
        findings.push({
          domain: 'sdm',
          detector: 'tidak_absen_n_hari',
          severity: 'rendah',
          title: `Pekerja tidak absen ${days}+ hari (${m.position || m.id})`,
          description: `Tidak ditemukan absensi terbaru untuk user ${uid} dalam ${days} hari terakhir.`,
          rupiahImpact: 0,
          entityType: 'planner_org_members',
          entityId: m.id,
          evidenceRefs: [`planner_org_members:${m.id}`],
          dedupeKey: `sdm:tidak_absen:${m.id}`,
          rootCauseKey: 'kepatuhan_absensi_lapangan',
          ageDays: days,
        });
      }
    }

    const missingFields: string[] = [];
    if (!m.position?.trim()) missingFields.push('position');
    if (!m.phone?.trim()) missingFields.push('phone');
    if (normalizeStr(m.role) === 'worker' && !m.bank_account?.trim()) missingFields.push('bank_account');
    if (missingFields.length > 0) {
      findings.push({
        domain: 'sdm',
        detector: 'data_karyawan_tidak_lengkap',
        severity: 'rendah',
        title: `Profil karyawan belum lengkap (${m.position || m.id})`,
        description: `Kolom masih kosong: ${missingFields.join(', ')}.`,
        rupiahImpact: 0,
        entityType: 'planner_org_members',
        entityId: m.id,
        evidenceRefs: [`planner_org_members:${m.id}`],
        dedupeKey: `sdm:profil_tidak_lengkap:${m.id}`,
        rootCauseKey: 'kelengkapan_data_sdm',
        ageDays: 0,
      });
    }

    const roleNorm = normalizeStr(m.role);
    if (!['owner', 'admin', 'manager', 'worker'].includes(roleNorm)) {
      findings.push({
        domain: 'sdm',
        detector: 'peran_akses_janggal',
        severity: 'tinggi',
        title: `Peran anggota tidak dikenal (${m.role || 'kosong'})`,
        description: `Nilai role "${m.role || ''}" tidak termasuk owner/admin/manager/worker.`,
        rupiahImpact: 0,
        entityType: 'planner_org_members',
        entityId: m.id,
        evidenceRefs: [`planner_org_members:${m.id}`],
        dedupeKey: `sdm:peran_janggal:${m.id}`,
        rootCauseKey: 'tata_kelola_akses_sdm',
        ageDays: 0,
      });
    }
  }

  for (const pay of snapshot.payrollEntries ?? []) {
    const netExpected = Math.round(toNum(pay.base_amount) + toNum(pay.bonus_amount) - toNum(pay.deduction_amount));
    const netRecorded = Math.round(toNum(pay.net_amount));
    if (Math.abs(netExpected - netRecorded) > 100) {
      const diff = Math.abs(netExpected - netRecorded);
      findings.push({
        domain: 'sdm',
        detector: 'payroll_vs_absensi_tidak_cocok',
        severity: 'kritis',
        title: `Perhitungan gaji bersih tidak cocok (${pay.period_month || pay.id})`,
        description: `net_amount=Rp ${netRecorded.toLocaleString('id-ID')} ≠ base+bonus-potongan=Rp ${netExpected.toLocaleString('id-ID')}.`,
        rupiahImpact: diff,
        entityType: 'planner_payroll_entries',
        entityId: pay.id,
        evidenceRefs: [`planner_payroll_entries:${pay.id}`],
        dedupeKey: `sdm:payroll_math:${pay.id}`,
        rootCauseKey: 'rekonsiliasi_payroll_absensi',
        ageDays: 0,
      });
    } else if (pay.user_id && pay.period_month && (snapshot.attendanceRecords?.length ?? 0) > 0) {
      const ym = pay.period_month.slice(0, 7);
      const attDays = Array.from(attendanceDatesByUser.get(pay.user_id) ?? []).filter((d) => d.startsWith(ym)).length;
      if (toNum(pay.days_present) > attDays + 2) {
        findings.push({
          domain: 'sdm',
          detector: 'payroll_vs_absensi_tidak_cocok',
          severity: 'tinggi',
          title: `Hari kerja payroll (${pay.days_present}h) melebihi catatan absen (${attDays}h)`,
          description: `Periode ${ym}: selisih ${toNum(pay.days_present) - attDays} hari perlu verifikasi sebelum finalisasi.`,
          rupiahImpact: 0,
          entityType: 'planner_payroll_entries',
          entityId: pay.id,
          evidenceRefs: [`planner_payroll_entries:${pay.id}`],
          dedupeKey: `sdm:payroll_absen:${pay.id}`,
          rootCauseKey: 'rekonsiliasi_payroll_absensi',
          ageDays: 0,
        });
      }
    }
  }

  for (const bon of snapshot.bonRequests ?? []) {
    const statusNorm = normalizeStr(bon.status);
    const age = diffDays(bon.created_at, todayMs);
    if ((statusNorm === 'pending' && age >= opts.staleBonDays) || (statusNorm === 'approved' && !bon.payroll_entry_id && !bon.journal_entry_id && age >= opts.staleBonDays)) {
      findings.push({
        domain: 'sdm',
        detector: 'bon_menggantung',
        severity: toNum(bon.amount) >= 2_000_000 ? 'tinggi' : 'sedang',
        title: `Kasbon menggantung ${age} hari (${bon.status || 'pending'})`,
        description: `Pengajuan/pencairan bon Rp ${toIntRupiah(bon.amount).toLocaleString('id-ID')} belum dituntaskan ke payroll/jurnal.`,
        rupiahImpact: toIntRupiah(bon.amount),
        entityType: 'planner_bon_requests',
        entityId: bon.id,
        evidenceRefs: [`planner_bon_requests:${bon.id}`],
        dedupeKey: `sdm:bon_menggantung:${bon.id}`,
        rootCauseKey: 'penyelesaian_kasbon_sdm',
        ageDays: age,
      });
    }
  }

  return findings;
}

export function detectPurchasingFindings(
  snapshot: BusinessAuditSnapshot,
  _todayIso: string,
  todayMs: number,
  opts: Required<Pick<AuditOptions, 'stalePrDays' | 'stalePoDays'>>,
): AuditFindingDraft[] {
  const findings: AuditFindingDraft[] = [];
  const receiptsByPo = new Map<string, PurchaseReceiptRowLite[]>();
  for (const r of snapshot.purchaseReceipts ?? []) {
    if (!r.po_id) continue;
    const list = receiptsByPo.get(r.po_id) ?? [];
    list.push(r);
    receiptsByPo.set(r.po_id, list);
  }

  for (const pr of snapshot.purchaseRequisitions ?? []) {
    const st = normalizeStr(pr.status);
    const age = diffDays(pr.created_at, todayMs);
    if ((st === 'pending' || st === 'submitted' || st === 'draft') && age >= opts.stalePrDays) {
      findings.push({
        domain: 'purchasing',
        detector: 'pr_menggantung',
        severity: 'sedang',
        title: `PR menggantung ${age} hari (${pr.pr_number || pr.id})`,
        description: `Permintaan pembelian Rp ${toIntRupiah(pr.estimated_total).toLocaleString('id-ID')} belum diproses menjadi PO.`,
        rupiahImpact: toIntRupiah(pr.estimated_total),
        entityType: 'planner_purchase_requisitions',
        entityId: pr.id,
        evidenceRefs: [`planner_purchase_requisitions:${pr.id}`],
        dedupeKey: `purchasing:pr_menggantung:${pr.id}`,
        rootCauseKey: 'antrean_pengadaan_vendor',
        ageDays: age,
      });
    }
  }

  for (const po of snapshot.purchaseOrders ?? []) {
    const st = normalizeStr(po.status);
    const age = diffDays(po.created_at, todayMs);
    const grns = receiptsByPo.get(po.id) ?? [];
    if (['approved', 'ordered', 'sent', 'partial'].includes(st) && grns.length === 0 && age >= opts.stalePoDays) {
      findings.push({
        domain: 'purchasing',
        detector: 'po_tanpa_penerimaan',
        severity: 'tinggi',
        title: `PO tanpa penerimaan barang ${age} hari (${po.po_number || po.id})`,
        description: `PO senilai Rp ${toIntRupiah(po.total_amount).toLocaleString('id-ID')} belum memiliki GRN di planner_purchase_receipts.`,
        rupiahImpact: toIntRupiah(po.total_amount),
        entityType: 'planner_purchase_orders',
        entityId: po.id,
        evidenceRefs: [`planner_purchase_orders:${po.id}`],
        dedupeKey: `purchasing:po_tanpa_grn:${po.id}`,
        rootCauseKey: 'penerimaan_barang_proyek',
        ageDays: age,
      });
    }

    const budget = toNum(po.rap_budget_amount, 0);
    const amt = toNum(po.total_amount, 0);
    if (budget > 0 && amt > budget * 1.1) {
      const diff = toIntRupiah(amt - budget);
      findings.push({
        domain: 'purchasing',
        detector: 'harga_po_menyimpang_rap',
        severity: 'tinggi',
        title: `Harga PO melebihi RAP +10% (${po.po_number || po.id})`,
        description: `Nilai PO Rp ${toIntRupiah(amt).toLocaleString('id-ID')} melebihi RAP Rp ${toIntRupiah(budget).toLocaleString('id-ID')}.`,
        rupiahImpact: diff,
        entityType: 'planner_purchase_orders',
        entityId: po.id,
        evidenceRefs: [`planner_purchase_orders:${po.id}`],
        dedupeKey: `purchasing:harga_po_rap:${po.id}`,
        rootCauseKey: 'kontrol_rap_realisasi',
        ageDays: age,
      });
    }

    if (!po.vendor_party_id || !po.vendor_name?.trim()) {
      findings.push({
        domain: 'purchasing',
        detector: 'vendor_tanpa_data',
        severity: 'rendah',
        title: `PO tanpa tautan master vendor (${po.po_number || po.id})`,
        description: `vendor_party_id kosong pada PO sehingga evaluasi kinerja vendor terputus.`,
        rupiahImpact: 0,
        entityType: 'planner_purchase_orders',
        entityId: po.id,
        evidenceRefs: [`planner_purchase_orders:${po.id}`],
        dedupeKey: `purchasing:vendor_kosong:${po.id}`,
        rootCauseKey: 'master_pihak_belum_terbentuk',
        ageDays: age,
      });
    }
  }

  return findings;
}

export function detectCsFindings(
  snapshot: BusinessAuditSnapshot,
  todayIso: string,
  todayMs: number,
  opts: Required<Pick<AuditOptions, 'staleTicketHours' | 'staleEstimationDays'>>,
): AuditFindingDraft[] {
  const findings: AuditFindingDraft[] = [];

  for (const tok of snapshot.clientPortalTokens ?? []) {
    if (tok.revoked_at) continue;
    if (tok.expires_at && tok.expires_at.slice(0, 10) < todayIso) {
      findings.push({
        domain: 'cs',
        detector: 'portal_klien_basi',
        severity: 'sedang',
        title: `Token portal klien kadaluarsa (${tok.client_name || tok.id})`,
        description: `Akses portal klien habis masa berlakunya pada ${tok.expires_at.slice(0, 10)} tanpa pencabutan atau perpanjangan.`,
        rupiahImpact: 0,
        entityType: 'planner_client_portal_tokens',
        entityId: tok.id,
        evidenceRefs: [`planner_client_portal_tokens:${tok.id}`],
        dedupeKey: `cs:portal_basi:${tok.id}`,
        rootCauseKey: 'retensi_komunikasi_klien',
        ageDays: diffDays(tok.expires_at, todayMs),
      });
    }
  }

  for (const t of snapshot.csTickets ?? []) {
    const st = normalizeStr(t.status);
    if (['resolved', 'closed', 'selesai', 'ditutup'].includes(st)) continue;
    const ms = parseDateMs(t.updated_at || t.created_at);
    const hours = ms === null ? 0 : Math.max(0, (todayMs - ms) / 3_600_000);
    if (hours >= opts.staleTicketHours) {
      findings.push({
        domain: 'cs',
        detector: 'tiket_klien_belum_dijawab',
        severity: normalizeStr(t.priority) === 'urgent' || hours >= 72 ? 'tinggi' : 'sedang',
        title: `Tiket klien belum tertangani ${Math.round(hours)} jam (${t.ticket_number || t.client_name || t.id})`,
        description: `Tiket berstatus "${t.status || 'open'}" melewati SLA respons.`,
        rupiahImpact: 0,
        entityType: 'planner_cs_tickets',
        entityId: t.id,
        evidenceRefs: [`planner_cs_tickets:${t.id}`],
        dedupeKey: `cs:tiket_sla:${t.id}`,
        rootCauseKey: 'sla_layanan_klien',
        ageDays: Math.floor(hours / 24),
      });
    }
  }

  for (const est of snapshot.estimations ?? []) {
    if (est.deleted_at) continue;
    const st = normalizeStr(est.status);
    const age = diffDays(est.updated_at, todayMs);
    const val = toIntRupiah(est.total_selling_price);
    if ((st === 'sent' || st === 'terkirim') && age >= opts.staleEstimationDays && val > 0) {
      findings.push({
        domain: 'cs',
        detector: 'estimasi_menggantung',
        severity: val >= 100_000_000 ? 'tinggi' : 'sedang',
        title: `Penawaran belum difollow-up ${age} hari (${est.customer_name || est.code || est.id})`,
        description: `Estimasi senilai Rp ${val.toLocaleString('id-ID')} berstatus "${est.status}" sejak ${age} hari lalu.`,
        rupiahImpact: val,
        entityType: 'planner_estimations',
        entityId: est.id,
        evidenceRefs: [`planner_estimations:${est.id}`],
        dedupeKey: `cs:estimasi_gantung:${est.id}`,
        rootCauseKey: 'followup_penawaran_klien',
        ageDays: age,
      });
    }
  }

  return findings;
}

export function detectDataQualityFindings(
  snapshot: BusinessAuditSnapshot,
  todayMs: number,
): AuditFindingDraft[] {
  const findings: AuditFindingDraft[] = [];
  const projectIds = new Set((snapshot.projects ?? []).map((p) => p.id));
  const rapIds = new Set((snapshot.rapItems ?? []).map((r) => r.id));
  const accountIds = new Set((snapshot.financeAccounts ?? []).map((a) => a.id));

  // 1. Tanggal tidak masuk akal
  for (const p of snapshot.projects ?? []) {
    if (p.deleted_at) continue;
    if (p.planned_start && p.planned_end && p.planned_end.slice(0, 10) < p.planned_start.slice(0, 10)) {
      findings.push({
        domain: 'kualitas_data',
        detector: 'tanggal_tidak_masuk_akal',
        severity: 'tinggi',
        title: `Tanggal selesai mendahului tanggal mulai (${p.name || p.id})`,
        description: `planned_start=${p.planned_start.slice(0, 10)} > planned_end=${p.planned_end.slice(0, 10)}.`,
        rupiahImpact: 0,
        entityType: 'planner_projects',
        entityId: p.id,
        evidenceRefs: [`planner_projects:${p.id}`],
        dedupeKey: `kualitas:tgl_terbalik:${p.id}`,
        rootCauseKey: 'validasi_tanggal_master',
        ageDays: 0,
      });
    }
    if (!p.name?.trim()) {
      findings.push({
        domain: 'kualitas_data',
        detector: 'kolom_penting_kosong',
        severity: 'tinggi',
        title: `Proyek tanpa nama (${p.id})`,
        description: `Kolom name pada planner_projects kosong.`,
        rupiahImpact: 0,
        entityType: 'planner_projects',
        entityId: p.id,
        evidenceRefs: [`planner_projects:${p.id}`],
        dedupeKey: `kualitas:proj_no_name:${p.id}`,
        rootCauseKey: 'kelengkapan_master_proyek',
        ageDays: 0,
      });
    }
  }

  // 2. Referensi yatim (orphan)
  for (const wi of snapshot.workItems ?? []) {
    if (!projectIds.has(wi.project_id)) {
      findings.push({
        domain: 'kualitas_data',
        detector: 'referensi_yatim',
        severity: 'tinggi',
        title: `Work item yatim tanpa induk proyek (${wi.name || wi.id})`,
        description: `project_id=${wi.project_id} tidak ditemukan di daftar proyek aktif.`,
        rupiahImpact: 0,
        entityType: 'planner_work_items',
        entityId: wi.id,
        evidenceRefs: [`planner_work_items:${wi.id}`],
        dedupeKey: `kualitas:orphan_wi:${wi.id}`,
        rootCauseKey: 'integritas_relasi_data',
        ageDays: 0,
      });
    }
  }

  for (const c of snapshot.costRealizations ?? []) {
    if (c.deleted_at) continue;
    if (c.rap_item_id && rapIds.size > 0 && !rapIds.has(c.rap_item_id)) {
      findings.push({
        domain: 'kualitas_data',
        detector: 'referensi_yatim',
        severity: 'sedang',
        title: `Realisasi merujuk item RAP tidak ada (${c.id})`,
        description: `rap_item_id=${c.rap_item_id} tidak ditemukan di planner_rap_items.`,
        rupiahImpact: toIntRupiah(c.total_amount),
        entityType: 'planner_cost_realizations',
        entityId: c.id,
        evidenceRefs: [`planner_cost_realizations:${c.id}`],
        dedupeKey: `kualitas:orphan_cost_rap:${c.id}`,
        rootCauseKey: 'integritas_relasi_data',
        ageDays: diffDays(c.date, todayMs),
      });
    }
    if (c.date && (!isPlausibleDate(c.date) || parseDateMs(c.date)! > todayMs + 3 * 86_400_000)) {
      findings.push({
        domain: 'kualitas_data',
        detector: 'tanggal_tidak_masuk_akal',
        severity: 'sedang',
        title: `Tanggal realisasi tidak wajar (${c.date})`,
        description: `Tanggal transaksi berada di masa depan jauh atau sebelum tahun 2000.`,
        rupiahImpact: toIntRupiah(c.total_amount),
        entityType: 'planner_cost_realizations',
        entityId: c.id,
        evidenceRefs: [`planner_cost_realizations:${c.id}`],
        dedupeKey: `kualitas:tgl_real:${c.id}`,
        rootCauseKey: 'validasi_tanggal_master',
        ageDays: 0,
      });
    }
  }

  if (accountIds.size > 0) {
    for (const jl of snapshot.journalLines ?? []) {
      if (jl.account_id && !accountIds.has(jl.account_id)) {
        findings.push({
          domain: 'kualitas_data',
          detector: 'referensi_yatim',
          severity: 'kritis',
          title: `Baris jurnal merujuk akun COA tidak dikenal (${jl.id})`,
          description: `account_id=${jl.account_id} tidak ada di planner_finance_accounts.`,
          rupiahImpact: toIntRupiah(Math.max(toNum(jl.debit), toNum(jl.credit))),
          entityType: 'planner_journal_lines',
          entityId: jl.id,
          evidenceRefs: [`planner_journal_lines:${jl.id}`, `planner_journal_entries:${jl.journal_id}`],
          dedupeKey: `kualitas:orphan_jl_acc:${jl.id}`,
          rootCauseKey: 'integritas_relasi_data',
          ageDays: 0,
        });
      }
    }
  }

  // 3. Duplikat master data
  const seenProjNames = new Map<string, ProjectRowLite[]>();
  for (const p of snapshot.projects ?? []) {
    if (p.deleted_at) continue;
    const norm = normalizeStr(p.name);
    if (!norm) continue;
    const arr = seenProjNames.get(norm) ?? [];
    arr.push(p);
    seenProjNames.set(norm, arr);
  }
  for (const [norm, arr] of seenProjNames.entries()) {
    if (arr.length > 1) {
      findings.push({
        domain: 'kualitas_data',
        detector: 'duplikat_master_data',
        severity: 'sedang',
        title: `Nama proyek duplikat (${arr[0].name})`,
        description: `Ditemukan ${arr.length} proyek dengan nama identik "${arr[0].name}".`,
        rupiahImpact: 0,
        entityType: 'planner_projects',
        entityId: arr[0].id,
        evidenceRefs: arr.map((x) => `planner_projects:${x.id}`),
        dedupeKey: `kualitas:dup_project:${norm}`,
        rootCauseKey: 'duplikasi_master_data',
        ageDays: 0,
      });
    }
  }

  const seenPartyNames = new Map<string, PartyRowLite[]>();
  for (const pt of snapshot.parties ?? []) {
    const norm = normalizeStr(pt.normalized_name || pt.display_name);
    if (!norm) continue;
    const arr = seenPartyNames.get(norm) ?? [];
    arr.push(pt);
    seenPartyNames.set(norm, arr);
  }
  for (const [norm, arr] of seenPartyNames.entries()) {
    if (arr.length > 1) {
      findings.push({
        domain: 'kualitas_data',
        detector: 'duplikat_master_data',
        severity: 'sedang',
        title: `Master pihak ganda (${arr[0].display_name || norm})`,
        description: `Ditemukan ${arr.length} entitas pihak dengan nama dinormalisasi identik.`,
        rupiahImpact: 0,
        entityType: 'planner_parties',
        entityId: arr[0].id,
        evidenceRefs: arr.map((x) => `planner_parties:${x.id}`),
        dedupeKey: `kualitas:dup_party:${norm}`,
        rootCauseKey: 'duplikasi_master_data',
        ageDays: 0,
      });
    }
  }

  return findings;
}

/**
 * Pengamat Terbuka: memeriksa rasio null & distribusi tanggal/nominal di tabel snapshot
 * untuk mengusulkan calon detektor baru (review-only, tidak dieksekusi otomatis).
 */
export function discoverCandidateDetectors(snapshot: BusinessAuditSnapshot): CandidateDetectorProposal[] {
  const proposals: CandidateDetectorProposal[] = [];

  const checkNullColumn = <T extends { id: string }>(
    tableName: string,
    rows: T[],
    columnName: string,
    isMissing: (row: T) => boolean,
    rationale: string,
  ) => {
    if (rows.length < 5) return;
    const missing = rows.filter(isMissing);
    const ratioPct = Math.round((missing.length / rows.length) * 100);
    if (ratioPct >= 50) {
      proposals.push({
        detectorCode: `calon_${tableName}_${columnName}_kosong`,
        tableName,
        columnName,
        title: `Calon Detektor: ${ratioPct}% baris ${tableName}.${columnName} kosong`,
        rationale,
        nullRatioPct: ratioPct,
        sampleRows: rows.length,
        affectedCount: missing.length,
        evidenceRefs: missing.slice(0, 5).map((r) => `${tableName}:${r.id}`),
        reviewOnly: true,
      });
    }
  };

  checkNullColumn(
    'planner_cost_realizations',
    (snapshot.costRealizations ?? []).filter((c) => !c.deleted_at),
    'party_id',
    (r) => !r.party_id,
    'Sebagian besar realisasi biaya tidak tertaut ke ID supplier di planner_parties.',
  );

  checkNullColumn(
    'planner_cost_realizations',
    (snapshot.costRealizations ?? []).filter((c) => !c.deleted_at),
    'journal_entry_id',
    (r) => !r.journal_entry_id,
    'Mayoritas realisasi biaya proyek belum memiliki tautan langsung ke jurnal akuntansi.',
  );

  checkNullColumn(
    'planner_work_items',
    snapshot.workItems ?? [],
    'assigned_member_id',
    (w) => !w.assigned_member_id,
    'Lebih dari separuh item pekerjaan tidak memiliki penanggung jawab lapangan (PIC).',
  );

  checkNullColumn(
    'planner_journal_lines',
    snapshot.journalLines ?? [],
    'project_id',
    (jl) => !jl.project_id,
    'Banyak baris jurnal belum ditandai proyek sehingga laporan laba/rugi per proyek bisa kurang tajam.',
  );

  return proposals;
}

function countDomainRows(snapshot: BusinessAuditSnapshot): Record<OperationalDomain, number> {
  const activeProj = (snapshot.projects ?? []).filter((p) => !p.deleted_at).length;
  const activeReal = (snapshot.costRealizations ?? []).filter((c) => !c.deleted_at).length;
  const activeEst = (snapshot.estimations ?? []).filter((e) => !e.deleted_at).length;
  return {
    proyek: activeProj + (snapshot.workItems?.length ?? 0) + (snapshot.rapItems?.length ?? 0) + (snapshot.dailyLogs?.length ?? 0),
    keuangan:
      (snapshot.receivables?.length ?? 0) +
      (snapshot.payables?.length ?? 0) +
      (snapshot.journalEntries?.length ?? 0) +
      (snapshot.financeAccounts?.length ?? 0) +
      activeReal,
    sdm:
      (snapshot.orgMembers?.length ?? 0) +
      (snapshot.attendanceRecords?.length ?? 0) +
      (snapshot.payrollEntries?.length ?? 0) +
      (snapshot.bonRequests?.length ?? 0),
    purchasing:
      (snapshot.purchaseRequisitions?.length ?? 0) +
      (snapshot.purchaseOrders?.length ?? 0) +
      (snapshot.purchaseReceipts?.length ?? 0) +
      (snapshot.inventoryItems?.length ?? 0),
    cs: (snapshot.clientPortalTokens?.length ?? 0) + (snapshot.csTickets?.length ?? 0) + activeEst,
    kualitas_data: activeProj + activeReal + (snapshot.parties?.length ?? 0) + (snapshot.workItems?.length ?? 0),
  };
}

function dedupeRupiahImpactByEntity(findings: AuditFindingDraft[]): number {
  const byEntity = new Map<string, number>();
  for (const f of findings) {
    // Pengeluaran yang sudah tercatat ke jurnal akuntansi tidak dihitung sebagai "kerugian" hanya karena tanpa foto struk.
    if (f.detector === 'transaksi_tanpa_bukti_atau_ref' && f.metadata?.hasJournalEntry === true) {
      continue;
    }
    const key = `${f.entityType}:${f.entityId}`;
    const prev = byEntity.get(key) ?? 0;
    const val = Math.max(0, toIntRupiah(f.rupiahImpact));
    if (val > prev) {
      byEntity.set(key, val);
    }
  }
  let total = 0;
  for (const val of byEntity.values()) {
    total += val;
  }
  return total;
}

function buildRupiahImpactBreakdown(findings: AuditFindingDraft[]): RupiahImpactBreakdown {
  const buckets = {
    overdueReceivablesRp: new Map<string, number>(),
    overduePayablesRp: new Map<string, number>(),
    delayedProjectsRp: new Map<string, number>(),
    overbudgetRapRp: new Map<string, number>(),
    missingReceiptsRp: new Map<string, number>(),
    negativeAccountBalancesRp: new Map<string, number>(),
    otherRp: new Map<string, number>(),
  };

  const putMax = (map: Map<string, number>, f: AuditFindingDraft) => {
    const key = `${f.entityType}:${f.entityId}`;
    const val = Math.max(0, toIntRupiah(f.rupiahImpact));
    if (val > (map.get(key) ?? 0)) map.set(key, val);
  };

  for (const f of findings) {
    if (f.rupiahImpact <= 0) continue;
    if (f.detector === 'piutang_jatuh_tempo' || f.detector === 'pihak_master_kosong') {
      putMax(buckets.overdueReceivablesRp, f);
    } else if (f.detector === 'hutang_tanpa_jadwal') {
      putMax(buckets.overduePayablesRp, f);
    } else if (f.detector === 'tenggat_terlewat' || f.detector === 'proyek_lama_tidak_diperbarui' || f.detector === 'proyek_stagnan_n_hari') {
      putMax(buckets.delayedProjectsRp, f);
    } else if (f.detector === 'realisasi_melebihi_rap' || f.detector === 'realisasi_tanpa_rap') {
      putMax(buckets.overbudgetRapRp, f);
    } else if (f.detector === 'transaksi_tanpa_bukti_atau_ref') {
      putMax(buckets.missingReceiptsRp, f);
    } else if (f.detector === 'saldo_janggal') {
      putMax(buckets.negativeAccountBalancesRp, f);
    } else {
      putMax(buckets.otherRp, f);
    }
  }

  const sumMap = (m: Map<string, number>) => {
    let s = 0;
    for (const v of m.values()) s += v;
    return s;
  };

  return {
    overdueReceivablesRp: sumMap(buckets.overdueReceivablesRp),
    overduePayablesRp: sumMap(buckets.overduePayablesRp),
    delayedProjectsRp: sumMap(buckets.delayedProjectsRp),
    overbudgetRapRp: sumMap(buckets.overbudgetRapRp),
    missingReceiptsRp: sumMap(buckets.missingReceiptsRp),
    negativeAccountBalancesRp: sumMap(buckets.negativeAccountBalancesRp),
    otherRp: sumMap(buckets.otherRp),
  };
}

export function computeBusinessHealthScore(
  findings: AuditFindingDraft[],
  snapshot: BusinessAuditSnapshot,
): BusinessHealthReport {
  const rowCounts = countDomainRows(snapshot);
  const opDomains: OperationalDomain[] = ['keuangan', 'proyek', 'sdm', 'kualitas_data', 'purchasing', 'cs'];
  const opFindings = findings.filter((f) => f.domain !== 'kandidat_detektor');

  const draftBreakdowns = opDomains.map((domain) => {
    const domFindings = opFindings.filter((f) => f.domain === domain);
    const rowCount = rowCounts[domain];
    const isActive = rowCount > 0 || domFindings.length > 0;

    // Group penalty by detector with 1/sqrt(k) diminishing return and cap 32 per detector
    const byDetector = new Map<string, AuditFindingDraft[]>();
    for (const f of domFindings) {
      const list = byDetector.get(f.detector) ?? [];
      list.push(f);
      byDetector.set(f.detector, list);
    }

    let totalPenalty = 0;
    for (const list of byDetector.values()) {
      const sorted = [...list].sort((a, b) => b.rupiahImpact - a.rupiahImpact);
      let detPenalty = 0;
      sorted.forEach((f, idx) => {
        const base = SEVERITY_BASE_PENALTY[f.severity];
        const impactFactor = 1 + Math.min(0.75, Math.log10(1 + f.rupiahImpact / 1_000_000) * 0.25);
        const ageFactor = 1 + Math.min(0.5, (f.ageDays / 60) * 0.5);
        detPenalty += (base * impactFactor * ageFactor) / Math.sqrt(idx + 1);
      });
      totalPenalty += Math.min(32, detPenalty);
    }

    const score = isActive ? Math.max(0, Math.round(100 - totalPenalty)) : null;
    const criticalCount = domFindings.filter((f) => f.severity === 'kritis').length;
    const highCount = domFindings.filter((f) => f.severity === 'tinggi').length;
    const rupiahImpact = dedupeRupiahImpactByEntity(domFindings);

    return {
      domain,
      label: DOMAIN_LABELS[domain],
      status: isActive ? ('aktif' as const) : ('perlu_data' as const),
      rowCount,
      findingCount: domFindings.length,
      criticalCount,
      highCount,
      rupiahImpact,
      rawWeight: DOMAIN_WEIGHTS[domain],
      normalizedWeight: 0,
      penaltyPoints: Math.round(totalPenalty * 10) / 10,
      score,
    };
  });

  const activeWeightSum = draftBreakdowns
    .filter((d) => d.status === 'aktif')
    .reduce((acc, d) => acc + d.rawWeight, 0);

  let weightedScoreSum = 0;
  for (const d of draftBreakdowns) {
    if (d.status === 'aktif' && activeWeightSum > 0 && d.score !== null) {
      d.normalizedWeight = Math.round((d.rawWeight / activeWeightSum) * 1000) / 1000;
      weightedScoreSum += d.score * (d.rawWeight / activeWeightSum);
    }
  }

  const totalScore = activeWeightSum > 0 ? Math.max(0, Math.min(100, Math.round(weightedScoreSum))) : 100;
  const criticalCount = opFindings.filter((f) => f.severity === 'kritis').length;
  const rawSumRupiahImpact = opFindings.reduce((acc, f) => acc + f.rupiahImpact, 0);
  const totalRupiahImpact = dedupeRupiahImpactByEntity(opFindings);
  const rupiahImpactBreakdown = buildRupiahImpactBreakdown(opFindings);
  const affectedDomains = draftBreakdowns.filter((d) => d.findingCount > 0).map((d) => d.domain);

  return {
    totalScore,
    criticalCount,
    openFindingCount: opFindings.length,
    totalRupiahImpact,
    rawSumRupiahImpact,
    rupiahImpactBreakdown,
    affectedDomains,
    domains: draftBreakdowns,
    formulaSummary: BUSINESS_HEALTH_FORMULA,
  };
}

export function evaluateNoticeTrigger(
  orgId: string,
  health: BusinessHealthReport,
  todayMs: number,
  options: AuditOptions = {},
): NoticeEvaluation {
  const minScore = options.minScoreThreshold ?? NOTICE_THRESHOLDS.minHealthScore;
  const minFindings = options.minOpenFindingsThreshold ?? NOTICE_THRESHOLDS.minOpenFindings;
  const snoozedMs = parseDateMs(options.snoozedUntil);
  const isSnoozed = snoozedMs !== null && snoozedMs > todayMs;

  const unhealthy =
    health.totalScore < minScore ||
    health.criticalCount >= NOTICE_THRESHOLDS.minCriticalCount ||
    health.openFindingCount >= minFindings;

  let suppressedReason: NoticeEvaluation['suppressedReason'] = 'none';
  if (options.killSwitch) suppressedReason = 'kill_switch';
  else if (isSnoozed) suppressedReason = 'snoozed';
  else if (!unhealthy) suppressedReason = 'healthy';

  const severity: FindingSeverity =
    health.criticalCount > 0 || health.totalScore < 45
      ? 'kritis'
      : health.totalScore < 65 || health.openFindingCount >= 15
        ? 'tinggi'
        : unhealthy
          ? 'sedang'
          : 'info';

  const shouldNotify = unhealthy && !options.killSwitch && !isSnoozed;
  const domainLabelsText = health.affectedDomains.map((d) => DOMAIN_LABELS[d]).join(', ') || 'Tidak ada';

  return {
    shouldNotify,
    kind: 'data_tidak_rapi',
    severity,
    title: unhealthy
      ? `Ditemukan ${health.openFindingCount} masalah data bisnis (Skor Kerapian ${health.totalScore}/100)`
      : `Data bisnis rapi (Skor Kerapian ${health.totalScore}/100)`,
    summary: unhealthy
      ? `Dampak terukur Rp ${health.totalRupiahImpact.toLocaleString('id-ID')} pada domain ${domainLabelsText}. Klik Susun rencana perbaikan untuk analisa berurutan oleh General Manager.`
      : 'Tidak ada masalah menumpuk lintas domain saat ini.',
    findingCount: health.openFindingCount,
    rupiahImpact: health.totalRupiahImpact,
    healthScore: health.totalScore,
    affectedDomains: health.affectedDomains,
    dedupeKey: `data_tidak_rapi:${orgId}`,
    suppressedReason,
  };
}

export function runBusinessAudit(
  snapshot: BusinessAuditSnapshot,
  options: AuditOptions = {},
): {
  findings: AuditFindingDraft[];
  candidateDetectors: CandidateDetectorProposal[];
  health: BusinessHealthReport;
  notice: NoticeEvaluation;
} {
  const { todayIso, todayMs } = resolveToday(snapshot.todayIso);

  const findings: AuditFindingDraft[] = [
    ...detectProjectFindings(snapshot, todayIso, todayMs, {
      staleProjectDays: options.staleProjectDays ?? 7,
      ancientProjectDays: options.ancientProjectDays ?? 30,
    }),
    ...detectFinanceFindings(snapshot, todayIso, todayMs),
    ...detectHrFindings(snapshot, todayIso, todayMs, {
      staleAttendanceDays: options.staleAttendanceDays ?? 5,
      staleBonDays: options.staleBonDays ?? 3,
    }),
    ...detectPurchasingFindings(snapshot, todayIso, todayMs, {
      stalePrDays: options.stalePrDays ?? 5,
      stalePoDays: options.stalePoDays ?? 7,
    }),
    ...detectCsFindings(snapshot, todayIso, todayMs, {
      staleTicketHours: options.staleTicketHours ?? 24,
      staleEstimationDays: options.staleEstimationDays ?? 14,
    }),
    ...detectDataQualityFindings(snapshot, todayMs),
  ];

  // Dedupe deterministik di memori sebelum return
  const deduped = new Map<string, AuditFindingDraft>();
  for (const f of findings) {
    if (!deduped.has(f.dedupeKey)) {
      deduped.set(f.dedupeKey, f);
    }
  }
  const uniqueFindings = Array.from(deduped.values());
  const candidateDetectors = discoverCandidateDetectors(snapshot);
  const health = computeBusinessHealthScore(uniqueFindings, snapshot);
  const notice = evaluateNoticeTrigger(snapshot.orgId, health, todayMs, options);

  return {
    findings: uniqueFindings,
    candidateDetectors,
    health,
    notice,
  };
}
