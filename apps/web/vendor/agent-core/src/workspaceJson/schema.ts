import { canonicalJsonStringify } from '../backup/checksum.ts';
import { redactSecretString, sanitizeUntrustedAuditText } from '../backup/redaction.ts';

export const WORKSPACE_SCHEMA_VERSION = 'froyek.workspace.v1' as const;

export type WorkspaceViewerRole = 'owner' | 'manager' | 'worker';

export interface WorkspaceRouteNode {
  key: string;
  label: string;
  url: string;
  domain: string;
  writablePaths: string[];
}

export interface WorkspaceProjectWorkItemNode {
  id: string;
  name: string;
  status: string;
  progress_pct: number;
  weight: number | null;
  planned_start: string | null;
  planned_end: string | null;
}

export interface WorkspaceProjectRapSummaryNode {
  total_items: number;
  total_planned_rp: number;
  top_items: Array<{
    id: string;
    name: string;
    unit: string;
    qty: number;
    unit_price_rp: number;
    subtotal_rp: number;
  }>;
}

export interface WorkspaceProjectNode {
  id: string;
  code: string | null;
  name: string;
  owner_name: string | null;
  location: string | null;
  status: string;
  progress_pct: number;
  planned_progress_pct: number;
  budget_planned_rp: number;
  spent_rp: number;
  received_rp: number;
  remaining_budget_rp: number;
  linked_estimation_id: string | null;
  updated_at: string | null;
  work_items: Record<string, WorkspaceProjectWorkItemNode>;
  rap_summary: WorkspaceProjectRapSummaryNode | null;
}

export interface WorkspaceEstimationItemNode {
  id: string;
  sort_order: number;
  category: string;
  name: string;
  qty: number;
  unit: string;
  hpp_per_unit_rp?: number;
  margin_pct?: number;
  selling_per_unit_rp: number;
  total_hpp_rp?: number;
  total_selling_rp: number;
  notes: string;
}

export interface WorkspaceEstimationNode {
  id: string;
  code: string | null;
  title: string;
  owner_name: string | null;
  owner_phone: string | null;
  owner_address: string | null;
  status: string;
  linked_project_id: string | null;
  item_count: number;
  total_hpp_rp?: number;
  total_selling_rp: number;
  updated_at: string | null;
  items_loaded: boolean;
  items: Record<string, WorkspaceEstimationItemNode>;
}

export interface WorkspaceReceivableNode {
  id: string;
  party_name: string;
  project_id: string | null;
  total_rp: number;
  paid_rp: number;
  remaining_rp: number;
  due_date: string | null;
  status: string;
}

export interface WorkspaceRealizationSummaryNode {
  id: string;
  date: string;
  project_id: string | null;
  item: string;
  total_rp: number;
  category: string;
}

export interface WorkspaceFinanceNode {
  redacted_for_role?: boolean;
  cash_balances: {
    net_cash_rp: number;
    inflow_30d_rp: number;
    outflow_30d_rp: number;
    open_receivables_rp: number;
    overdue_receivables_count: number;
  } | null;
  receivables: Record<string, WorkspaceReceivableNode>;
  realizations_recent: WorkspaceRealizationSummaryNode[];
}

export interface WorkspaceHrMemberNode {
  id: string;
  name: string;
  role: string;
  position: string | null;
}

export interface WorkspaceHrNode {
  total_members: number;
  present_today_count: number;
  absent_names: string[];
  pending_bon_count: number;
  members: Record<string, WorkspaceHrMemberNode>;
}

export interface WorkspaceTodoNode {
  id: string;
  title: string;
  status: string;
  priority: string;
  project_id: string | null;
  due_date: string | null;
}

export interface WorkspaceAliasEntry {
  alias: string;
  label: string;
  project_path: string | null;
  estimation_path: string | null;
}

export interface WorkspaceAddressRuleSummary {
  pattern: string;
  access: 'READ_ONLY' | 'WRITABLE';
  allowedOps: string[];
  minRole: WorkspaceViewerRole;
  description: string;
}

export interface WorkspaceJsonTwinV1 {
  schemaVersion: typeof WORKSPACE_SCHEMA_VERSION;
  meta: {
    orgId: string;
    orgName: string;
    viewerRole: WorkspaceViewerRole;
    rev: string;
    generatedAt: string;
    activeScreen: {
      route: string;
      badgeLabel: string;
      domain: string;
      focusedPath: string | null;
    };
  };
  addressDirectory: WorkspaceAddressRuleSummary[];
  routes: Record<string, WorkspaceRouteNode>;
  aliases: Record<string, WorkspaceAliasEntry>;
  projects: Record<string, WorkspaceProjectNode>;
  estimations: Record<string, WorkspaceEstimationNode>;
  finance: WorkspaceFinanceNode;
  hr: WorkspaceHrNode;
  todos: Record<string, WorkspaceTodoNode>;
}

export interface BuildWorkspaceTwinInput {
  orgId: string;
  orgName?: string | null;
  viewerRole?: string | null;
  generatedAt?: string;
  activeScreen?: {
    route?: string | null;
    badgeLabel?: string | null;
    domain?: string | null;
    entityType?: string | null;
    entityId?: string | null;
  };
  routes?: ReadonlyArray<{
    key: string;
    label: string;
    url: string;
    domain?: string;
    writablePaths?: string[];
  }>;
  projects?: ReadonlyArray<{
    id: string;
    code?: string | null;
    name: string;
    client_name?: string | null;
    location?: string | null;
    status?: string | null;
    progress_percentage?: number | null;
    progress_pct?: number | null;
    planned_progress?: number | null;
    total_budget_planned?: number | null;
    spent_amount?: number | null;
    total_received?: number | null;
    source_estimation_id?: string | null;
    updated_at?: string | null;
  }>;
  workItems?: ReadonlyArray<{
    id: string;
    project_id: string;
    name: string;
    status?: string | null;
    progress_pct?: number | null;
    weight?: number | null;
    planned_start?: string | null;
    planned_end?: string | null;
  }>;
  rapItems?: ReadonlyArray<{
    id: string;
    project_id: string;
    name: string;
    unit?: string | null;
    quantity?: number | null;
    unit_price?: number | null;
  }>;
  estimations?: ReadonlyArray<{
    id: string;
    code?: string | null;
    title?: string | null;
    customer_name?: string | null;
    client_name?: string | null;
    customer_phone?: string | null;
    customer_address?: string | null;
    status?: string | null;
    project_id?: string | null;
    converted_project_id?: string | null;
    total_hpp?: number | null;
    total_selling_price?: number | null;
    updated_at?: string | null;
    items?: ReadonlyArray<{
      id?: string | null;
      sort_order?: number | null;
      category?: string | null;
      name: string;
      qty?: number | null;
      quantity?: number | null;
      unit?: string | null;
      hpp_per_unit?: number | null;
      hpp_unit?: number | null;
      margin_pct?: number | null;
      selling_price_per_unit?: number | null;
      selling_unit?: number | null;
      unit_price?: number | null;
      total_hpp?: number | null;
      total_selling?: number | null;
      notes?: string | null;
    }> | null;
  }>;
  financeTotals?: {
    netCash?: number | null;
    inflow30d?: number | null;
    outflow30d?: number | null;
    openReceivables?: number | null;
    overdueReceivablesCount?: number | null;
  } | null;
  receivables?: ReadonlyArray<{
    id: string;
    debtor_name: string;
    debtor_project_id?: string | null;
    amount?: number | null;
    paid_amount?: number | null;
    remaining_amount?: number | null;
    due_date?: string | null;
    status?: string | null;
  }>;
  realizationsRecent?: ReadonlyArray<{
    id: string;
    date?: string | null;
    project_id?: string | null;
    description?: string | null;
    item?: string | null;
    total_amount?: number | null;
    amount?: number | null;
    category?: string | null;
  }>;
  hr?: {
    members?: ReadonlyArray<{
      id?: string | null;
      user_id?: string | null;
      role?: string | null;
      position?: string | null;
      profile?: { name?: string | null } | null;
      name?: string | null;
    }>;
    presentTodayCount?: number | null;
    absentNames?: readonly string[];
    pendingBonCount?: number | null;
  };
  todos?: ReadonlyArray<{
    id: string;
    title?: string | null;
    text?: string | null;
    status?: string | null;
    completed?: boolean | null;
    priority?: string | null;
    project_id?: string | null;
    due_date?: string | null;
  }>;
}

export const WORKSPACE_ADDRESS_DIRECTORY: WorkspaceAddressRuleSummary[] = [
  {
    pattern: '/estimations/<estimationId>/items/-',
    access: 'WRITABLE',
    allowedOps: ['append_item'],
    minRole: 'manager',
    description: 'Tambah item pekerjaan/material baru ke Estimator yang sudah ada',
  },
  {
    pattern: '/estimations/<estimationId>/items/<itemId>',
    access: 'WRITABLE',
    allowedOps: ['update_fields', 'soft_remove_item'],
    minRole: 'manager',
    description: 'Ubah nama/qty/satuan/harga jual/catatan atau hapus halus 1 item Estimator',
  },
  {
    pattern: '/estimations/-',
    access: 'WRITABLE',
    allowedOps: ['append_item'],
    minRole: 'manager',
    description: 'Buat dokumen Estimator penawaran baru (hanya bila belum ada atau diminta eksplisit)',
  },
  {
    pattern: '/projects/<projectId>',
    access: 'WRITABLE',
    allowedOps: ['update_fields'],
    minRole: 'manager',
    description: 'Ubah progress_pct (0-100), status, atau location proyek',
  },
  {
    pattern: '/projects/<projectId>/work_items/-',
    access: 'WRITABLE',
    allowedOps: ['append_item'],
    minRole: 'manager',
    description: 'Tambah tahapan/item pekerjaan baru pada proyek',
  },
  {
    pattern: '/projects/<projectId>/work_items/<workItemId>',
    access: 'WRITABLE',
    allowedOps: ['update_fields'],
    minRole: 'worker',
    description: 'Perbarui progress_pct atau status tahapan pekerjaan proyek',
  },
  {
    pattern: '/finance/realizations/-',
    access: 'WRITABLE',
    allowedOps: ['append_item'],
    minRole: 'worker',
    description: 'Siapkan pencatatan pengeluaran/realisasi biaya proyek atau bisnis',
  },
  {
    pattern: '/todos/-',
    access: 'WRITABLE',
    allowedOps: ['append_item'],
    minRole: 'worker',
    description: 'Tambah tugas / pengingat kerja baru',
  },
  {
    pattern: '/todos/<todoId>',
    access: 'WRITABLE',
    allowedOps: ['update_fields', 'soft_remove_item'],
    minRole: 'worker',
    description: 'Ubah judul/status/prioritas/tenggat atau batalkan tugas',
  },
  {
    pattern: '/ui/navigation',
    access: 'WRITABLE',
    allowedOps: ['navigate'],
    minRole: 'worker',
    description: 'Arahkan layar aplikasi ke rute menu, proyek, atau estimator tertentu',
  },
  {
    pattern: '/finance/cash_balances/* & /estimations/*/total_selling_rp & /projects/*/spent_rp',
    access: 'READ_ONLY',
    allowedOps: [],
    minRole: 'manager',
    description: 'Angka saldo buku besar & total kalkulasi otomatis (dikunci READ_ONLY agar tidak bisa dipalsukan)',
  },
];

export function normalizeViewerRole(raw?: string | null): WorkspaceViewerRole {
  const r = String(raw ?? '').trim().toLowerCase();
  if (r === 'owner' || r === 'super_admin' || r === 'superadmin') return 'owner';
  if (r === 'manager' || r === 'admin' || r === 'finance' || r === 'pm' || r === 'estimator') {
    return 'manager';
  }
  return 'worker';
}

function cleanStr(val: string | null | undefined, maxLen = 180): string {
  if (!val) return '';
  return sanitizeUntrustedAuditText(redactSecretString(String(val)), maxLen);
}

function cleanNullableStr(val: string | null | undefined, maxLen = 180): string | null {
  const s = cleanStr(val, maxLen);
  return s ? s : null;
}

function roundInt(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

function normalizeAliasKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\b(pak|bapak|bu|ibu|bpk|sdr|sdri|pt|cv|ud|ny|tn)\b\.?/gi, ' ')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
}

/**
 * Menghasilkan fingerprint deterministik 64-bit (2x32-bit FNV-1a hex) dari state kanonik
 * agar pembuatan `rev` berjalan sinkron (<1ms) di browser, Vitest, maupun Edge Function.
 */
export function computeDeterministicWorkspaceRev(canonicalPayload: unknown): string {
  const serialized = canonicalJsonStringify(canonicalPayload);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < serialized.length; i += 1) {
    const code = serialized.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code ^ (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `wrev-${hex1}${hex2}`;
}

export function buildWorkspaceJsonTwin(input: BuildWorkspaceTwinInput): WorkspaceJsonTwinV1 {
  const viewerRole = normalizeViewerRole(input.viewerRole);
  const isWorker = viewerRole === 'worker';
  const orgId = cleanStr(input.orgId || 'demo', 64) || 'demo';
  const orgName = cleanStr(input.orgName || 'Organisasi Froyek', 96) || 'Organisasi Froyek';

  // 1. Routes
  const routes: Record<string, WorkspaceRouteNode> = {};
  for (const r of input.routes ?? []) {
    const key = cleanStr(r.key, 48);
    if (!key) continue;
    routes[key] = {
      key,
      label: cleanStr(r.label, 80),
      url: cleanStr(r.url, 160),
      domain: cleanStr(r.domain || 'umum', 32),
      writablePaths: (r.writablePaths ?? []).map((p) => cleanStr(p, 120)),
    };
  }

  // Group work items & RAP items by project_id
  const workItemsByProject = new Map<string, Record<string, WorkspaceProjectWorkItemNode>>();
  for (const wi of input.workItems ?? []) {
    const pid = cleanStr(wi.project_id, 64);
    const wid = cleanStr(wi.id, 64);
    if (!pid || !wid) continue;
    const bucket = workItemsByProject.get(pid) ?? {};
    bucket[wid] = {
      id: wid,
      name: cleanStr(wi.name, 140),
      status: cleanStr(wi.status || 'pending', 32),
      progress_pct: Math.max(0, Math.min(100, roundInt(wi.progress_pct))),
      weight: wi.weight != null && Number.isFinite(Number(wi.weight)) ? Number(wi.weight) : null,
      planned_start: cleanNullableStr(wi.planned_start, 24),
      planned_end: cleanNullableStr(wi.planned_end, 24),
    };
    workItemsByProject.set(pid, bucket);
  }

  const rapByProject = new Map<string, WorkspaceProjectRapSummaryNode>();
  const rawRapGroup = new Map<string, Array<{ id: string; name: string; unit: string; qty: number; unit_price_rp: number; subtotal_rp: number }>>();
  for (const ri of input.rapItems ?? []) {
    const pid = cleanStr(ri.project_id, 64);
    const rid = cleanStr(ri.id, 64);
    if (!pid || !rid) continue;
    const qty = Number.isFinite(Number(ri.quantity)) ? Number(ri.quantity) : 0;
    const unitPrice = roundInt(ri.unit_price);
    const subtotal = Math.round(qty * unitPrice);
    const arr = rawRapGroup.get(pid) ?? [];
    arr.push({
      id: rid,
      name: cleanStr(ri.name, 120),
      unit: cleanStr(ri.unit || 'ls', 20) || 'ls',
      qty,
      unit_price_rp: unitPrice,
      subtotal_rp: subtotal,
    });
    rawRapGroup.set(pid, arr);
  }
  for (const [pid, list] of rawRapGroup.entries()) {
    const sorted = [...list].sort((a, b) => b.subtotal_rp - a.subtotal_rp);
    rapByProject.set(pid, {
      total_items: list.length,
      total_planned_rp: list.reduce((acc, x) => acc + x.subtotal_rp, 0),
      top_items: isWorker ? [] : sorted.slice(0, 15),
    });
  }

  // 2. Estimations (worker tidak boleh melihat HPP/margin/penawaran klien)
  const estimations: Record<string, WorkspaceEstimationNode> = {};
  const projectToPrimaryEstId = new Map<string, string>();

  if (!isWorker) {
    for (const est of input.estimations ?? []) {
      const eid = cleanStr(est.id, 64);
      if (!eid) continue;
      const linkedProjId = cleanNullableStr(est.converted_project_id || est.project_id, 64);
      const title = cleanStr(est.title || est.code || 'Estimasi', 140);
      const isAddon = /\b(pekerjaan\s+tambahan|addendum|tambahan)\b/i.test(title);
      if (linkedProjId && (!projectToPrimaryEstId.has(linkedProjId) || !isAddon)) {
        if (!projectToPrimaryEstId.has(linkedProjId) || (!isAddon && est.converted_project_id === linkedProjId)) {
          projectToPrimaryEstId.set(linkedProjId, eid);
        }
      }

      const itemsRecord: Record<string, WorkspaceEstimationItemNode> = {};
      const rawItems = Array.isArray(est.items) ? est.items : [];
      rawItems.forEach((it, idx) => {
        const itemId = cleanStr(it.id || `item-${idx + 1}`, 64);
        const qty = Number(it.qty ?? it.quantity ?? 1);
        const safeQty = Number.isFinite(qty) && qty > 0 ? qty : 1;
        const sellingUnit = roundInt(
          it.selling_price_per_unit ?? it.selling_unit ?? it.unit_price ?? (Number(it.total_selling || 0) / safeQty),
        );
        const totalSelling = roundInt(it.total_selling ?? safeQty * sellingUnit);
        const hppUnit = roundInt(it.hpp_per_unit ?? it.hpp_unit ?? sellingUnit);
        const totalHpp = roundInt(it.total_hpp ?? safeQty * hppUnit);
        const marginPct = Number.isFinite(Number(it.margin_pct))
          ? Math.round(Number(it.margin_pct) * 100) / 100
          : 0;

        const itemNode: WorkspaceEstimationItemNode = {
          id: itemId,
          sort_order: typeof it.sort_order === 'number' ? it.sort_order : idx,
          category: cleanStr(it.category || 'material', 32) || 'material',
          name: cleanStr(it.name, 160),
          qty: safeQty,
          unit: cleanStr(it.unit || 'ls', 20) || 'ls',
          selling_per_unit_rp: sellingUnit,
          total_selling_rp: totalSelling,
          notes: cleanStr(it.notes || '', 220),
        };
        if (viewerRole === 'owner') {
          itemNode.hpp_per_unit_rp = hppUnit;
          itemNode.margin_pct = marginPct;
          itemNode.total_hpp_rp = totalHpp;
        }
        itemsRecord[itemId] = itemNode;
      });

      const computedSellingSum = Object.values(itemsRecord).reduce((s, x) => s + x.total_selling_rp, 0);
      const totalSellingRp =
        roundInt(est.total_selling_price) > 0 ? roundInt(est.total_selling_price) : computedSellingSum;

      const estNode: WorkspaceEstimationNode = {
        id: eid,
        code: cleanNullableStr(est.code, 40),
        title,
        owner_name: cleanNullableStr(est.customer_name || est.client_name, 100),
        owner_phone: cleanNullableStr(est.customer_phone, 36),
        owner_address: cleanNullableStr(est.customer_address, 180),
        status: cleanStr(est.status || 'wa', 32),
        linked_project_id: linkedProjId,
        item_count: rawItems.length,
        total_selling_rp: totalSellingRp,
        updated_at: cleanNullableStr(est.updated_at, 40),
        items_loaded: Array.isArray(est.items),
        items: itemsRecord,
      };
      if (viewerRole === 'owner' && est.total_hpp != null) {
        estNode.total_hpp_rp = roundInt(est.total_hpp);
      }
      estimations[eid] = estNode;
    }
  }

  // 3. Projects
  const projects: Record<string, WorkspaceProjectNode> = {};
  for (const p of input.projects ?? []) {
    const pid = cleanStr(p.id, 64);
    if (!pid) continue;
    const progress = roundInt(p.progress_pct ?? p.progress_percentage ?? 0);
    const budget = isWorker ? 0 : roundInt(p.total_budget_planned);
    const spent = isWorker ? 0 : roundInt(p.spent_amount);
    const received = isWorker ? 0 : roundInt(p.total_received);
    const linkedEst =
      cleanNullableStr(p.source_estimation_id, 64) || projectToPrimaryEstId.get(pid) || null;

    projects[pid] = {
      id: pid,
      code: cleanNullableStr(p.code, 40),
      name: cleanStr(p.name, 140),
      owner_name: cleanNullableStr(p.client_name, 100),
      location: cleanNullableStr(p.location, 140),
      status: cleanStr(p.status || 'active', 32),
      progress_pct: Math.max(0, Math.min(100, progress)),
      planned_progress_pct: Math.max(0, Math.min(100, roundInt(p.planned_progress))),
      budget_planned_rp: budget,
      spent_rp: spent,
      received_rp: received,
      remaining_budget_rp: budget - spent,
      linked_estimation_id: isWorker ? null : linkedEst,
      updated_at: cleanNullableStr(p.updated_at, 40),
      work_items: workItemsByProject.get(pid) ?? {},
      rap_summary: rapByProject.get(pid) ?? null,
    };
  }

  // 4. Aliases (memetakan nama proyek, nama owner, dan kode estimasi ke alamat JSON Pointer)
  const aliases: Record<string, WorkspaceAliasEntry> = {};
  const registerAlias = (
    rawTerm: string | null | undefined,
    label: string,
    projectId: string | null,
    estimationId: string | null,
  ) => {
    if (!rawTerm) return;
    const key = normalizeAliasKey(rawTerm);
    if (!key || key.length < 2) return;
    const existing = aliases[key];
    aliases[key] = {
      alias: key,
      label: existing?.label || cleanStr(label, 100),
      project_path: projectId ? `/projects/${projectId}` : existing?.project_path ?? null,
      estimation_path:
        !isWorker && estimationId ? `/estimations/${estimationId}` : existing?.estimation_path ?? null,
    };
  };

  for (const p of Object.values(projects)) {
    registerAlias(p.name, p.name, p.id, p.linked_estimation_id);
    registerAlias(p.code, `${p.code} (${p.name})`, p.id, p.linked_estimation_id);
    if (p.owner_name) {
      registerAlias(p.owner_name, `${p.owner_name} -> ${p.name}`, p.id, p.linked_estimation_id);
    }
  }
  for (const e of Object.values(estimations)) {
    registerAlias(e.title, e.title, e.linked_project_id, e.id);
    registerAlias(e.code, `${e.code} (${e.title})`, e.linked_project_id, e.id);
    if (e.owner_name) {
      registerAlias(e.owner_name, `${e.owner_name} -> ${e.title}`, e.linked_project_id, e.id);
    }
  }

  // 5. Finance (direduksi ketat untuk worker)
  const receivables: Record<string, WorkspaceReceivableNode> = {};
  if (!isWorker) {
    for (const rec of input.receivables ?? []) {
      const rid = cleanStr(rec.id, 64);
      if (!rid) continue;
      receivables[rid] = {
        id: rid,
        party_name: cleanStr(rec.debtor_name, 120),
        project_id: cleanNullableStr(rec.debtor_project_id, 64),
        total_rp: roundInt(rec.amount),
        paid_rp: roundInt(rec.paid_amount),
        remaining_rp: roundInt(rec.remaining_amount),
        due_date: cleanNullableStr(rec.due_date, 24),
        status: cleanStr(rec.status || 'open', 24),
      };
    }
  }

  const realizationsRecent: WorkspaceRealizationSummaryNode[] = (input.realizationsRecent ?? [])
    .filter((r) => {
      // Jangan pernah bocorkan baris gaji/upah sensitif SDM ke peran worker
      const text = `${r.category ?? ''} ${r.description ?? ''} ${r.item ?? ''}`.toLowerCase();
      if (isWorker && /\b(gaji|payroll|kompensasi|bonus|thr|dividen)\b/.test(text)) return false;
      return true;
    })
    .slice(0, 25)
    .map((r, idx) => ({
      id: cleanStr(r.id || `real-${idx + 1}`, 64),
      date: cleanStr(r.date || '', 24),
      project_id: cleanNullableStr(r.project_id, 64),
      item: cleanStr(r.item || r.description || 'Pengeluaran', 140),
      total_rp: roundInt(r.total_amount ?? r.amount),
      category: cleanStr(r.category || 'material', 32),
    }));

  const finance: WorkspaceFinanceNode = isWorker
    ? {
        redacted_for_role: true,
        cash_balances: null,
        receivables: {},
        realizations_recent: realizationsRecent,
      }
    : {
        cash_balances: {
          net_cash_rp: roundInt(input.financeTotals?.netCash),
          inflow_30d_rp: roundInt(input.financeTotals?.inflow30d),
          outflow_30d_rp: roundInt(input.financeTotals?.outflow30d),
          open_receivables_rp:
            input.financeTotals?.openReceivables != null
              ? roundInt(input.financeTotals.openReceivables)
              : Object.values(receivables).reduce((s, r) => s + Math.max(0, r.remaining_rp), 0),
          overdue_receivables_count: roundInt(input.financeTotals?.overdueReceivablesCount),
        },
        receivables,
        realizations_recent: realizationsRecent,
      };

  // 6. HR (tanpa data gaji/rekening bank; semua melewati redaksi)
  const hrMembers: Record<string, WorkspaceHrMemberNode> = {};
  for (const [idx, m] of (input.hr?.members ?? []).entries()) {
    const mid = cleanStr(m.id || m.user_id || `member-${idx + 1}`, 64);
    const mName = cleanStr(m.profile?.name || m.name || m.user_id || `Anggota ${idx + 1}`, 100);
    hrMembers[mid] = {
      id: mid,
      name: mName,
      role: cleanStr(m.role || 'worker', 32),
      position: cleanNullableStr(m.position, 64),
    };
  }
  const hr: WorkspaceHrNode = {
    total_members: Object.keys(hrMembers).length,
    present_today_count: roundInt(input.hr?.presentTodayCount),
    absent_names: (input.hr?.absentNames ?? []).slice(0, 20).map((n) => cleanStr(n, 80)),
    pending_bon_count: isWorker ? 0 : roundInt(input.hr?.pendingBonCount),
    members: hrMembers,
  };

  // 7. Todos
  const todos: Record<string, WorkspaceTodoNode> = {};
  for (const t of input.todos ?? []) {
    const tid = cleanStr(t.id, 64);
    if (!tid) continue;
    const status = t.status
      ? cleanStr(t.status, 24)
      : t.completed
        ? 'done'
        : 'pending';
    if (status === 'cancelled') continue;
    todos[tid] = {
      id: tid,
      title: cleanStr(t.title || t.text || 'Tugas', 160),
      status,
      priority: cleanStr(t.priority || 'medium', 20),
      project_id: cleanNullableStr(t.project_id, 64),
      due_date: cleanNullableStr(t.due_date, 24),
    };
  }

  // Focused path dari layar aktif
  let focusedPath: string | null = null;
  const activeEntityId = cleanNullableStr(input.activeScreen?.entityId, 64);
  const activeEntityType = cleanStr(input.activeScreen?.entityType || '', 32);
  if (activeEntityId) {
    if (activeEntityType === 'estimasi' && estimations[activeEntityId]) {
      focusedPath = `/estimations/${activeEntityId}`;
    } else if (activeEntityType === 'proyek' && projects[activeEntityId]) {
      focusedPath = `/projects/${activeEntityId}`;
    }
  }

  const rev = computeDeterministicWorkspaceRev({
    schemaVersion: WORKSPACE_SCHEMA_VERSION,
    orgId,
    viewerRole,
    projects,
    estimations,
    finance,
    hr,
    todos,
  });

  return {
    schemaVersion: WORKSPACE_SCHEMA_VERSION,
    meta: {
      orgId,
      orgName,
      viewerRole,
      rev,
      generatedAt: input.generatedAt || new Date().toISOString(),
      activeScreen: {
        route: cleanStr(input.activeScreen?.route || '/app', 160) || '/app',
        badgeLabel: cleanStr(input.activeScreen?.badgeLabel || 'Beranda Utama', 100) || 'Beranda Utama',
        domain: cleanStr(input.activeScreen?.domain || 'umum', 32) || 'umum',
        focusedPath,
      },
    },
    addressDirectory: WORKSPACE_ADDRESS_DIRECTORY,
    routes,
    aliases,
    projects,
    estimations,
    finance,
    hr,
    todos,
  };
}

/**
 * Menghasilkan tampilan JSON 2-Tingkat (L0 Master Index + L1 Deep Slice untuk path yang sedang difokuskan)
 * agar ukuran konteks LLM selalu hemat (<15 KB) namun 100% akurat alamat baca & alamat tulisnya.
 */
export function extractPromptWorkspaceView(
  twin: WorkspaceJsonTwinV1,
  options?: {
    focusedPaths?: readonly string[];
    maxProjects?: number;
    maxEstimations?: number;
  },
): Record<string, unknown> {
  const focusSet = new Set<string>(
    [twin.meta.activeScreen.focusedPath, ...(options?.focusedPaths ?? [])].filter(
      (p): p is string => Boolean(p),
    ),
  );

  const maxProjects = options?.maxProjects ?? 15;
  const maxEstimations = options?.maxEstimations ?? 15;

  const l0Projects: Record<string, unknown> = {};
  for (const p of Object.values(twin.projects).slice(0, maxProjects)) {
    const pPath = `/projects/${p.id}`;
    const includeDeep = focusSet.has(pPath);
    l0Projects[p.id] = {
      _path: pPath,
      name: p.name,
      code: p.code,
      owner_name: p.owner_name,
      status: p.status,
      progress_pct: p.progress_pct,
      budget_planned_rp: p.budget_planned_rp,
      spent_rp: p.spent_rp,
      remaining_budget_rp: p.remaining_budget_rp,
      linked_estimation_path: p.linked_estimation_id ? `/estimations/${p.linked_estimation_id}` : null,
      work_items_count: Object.keys(p.work_items).length,
      ...(includeDeep ? { work_items: p.work_items, rap_summary: p.rap_summary } : {}),
    };
  }

  const l0Estimations: Record<string, unknown> = {};
  for (const e of Object.values(twin.estimations).slice(0, maxEstimations)) {
    const ePath = `/estimations/${e.id}`;
    const includeDeep = focusSet.has(ePath);
    l0Estimations[e.id] = {
      _path: ePath,
      _append_items_path: `${ePath}/items/-`,
      code: e.code,
      title: e.title,
      owner_name: e.owner_name,
      status: e.status,
      total_selling_rp: e.total_selling_rp,
      item_count: e.item_count,
      linked_project_path: e.linked_project_id ? `/projects/${e.linked_project_id}` : null,
      ...(includeDeep ? { items: e.items } : {}),
    };
  }

  return {
    schemaVersion: twin.schemaVersion,
    meta: twin.meta,
    writableAddresses: twin.addressDirectory
      .filter((a) => a.access === 'WRITABLE')
      .map((a) => ({ pattern: a.pattern, ops: a.allowedOps, desc: a.description })),
    aliases: twin.aliases,
    projects: l0Projects,
    estimations: l0Estimations,
    finance: {
      cash_balances: twin.finance.cash_balances,
      open_receivables: Object.values(twin.finance.receivables)
        .filter((r) => r.remaining_rp > 0)
        .slice(0, 10),
    },
    hr: {
      total_members: twin.hr.total_members,
      present_today_count: twin.hr.present_today_count,
      absent_names: twin.hr.absent_names,
    },
    todos: Object.values(twin.todos).slice(0, 12),
    routes: Object.values(twin.routes).map((r) => ({ key: r.key, label: r.label, url: r.url })),
  };
}
