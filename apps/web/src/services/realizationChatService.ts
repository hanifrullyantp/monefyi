import {
  canViewSalaryRealization,
  matchBestRapItemForRow,
  parseAndMatchRealizationInput,
  parseIndonesianNominalToken,
  stableTextHash,
  type ClarificationOption,
  type ExistingRealizationRef,
  type MatchedRealizationPreviewRow,
  type PartyDebtRef,
  type ProjectRefItem,
  type RapRefItem,
  type RealizationBatchPreview,
  type RealizationCategory,
  type RealizationMatchStatus,
  type RealizationRule,
  type RuleSuggestion,
  type ViewerRole,
} from '@agent-core/realization';
import { supabase } from '../lib/supabase';
import { createCostRealization, deleteCostRealization } from './costService';
import { createPayable } from './financeV2/payableService';

export const INTERO_ORG_ID = '072144fe-05e4-45c4-9138-61a62cdb18f8';

const DEMO_REALIZATION_STORE_KEY = 'froyek.demo.realizationStore.v1';

interface DemoRealizationStore {
  realizations: ExistingRealizationRef[];
  payables: Array<{ id: string; partyName: string; amount: number; projectId: string | null }>;
  rules: RealizationRule[];
  recordedBatches: Record<
    string,
    {
      undoGroupId: string;
      status: 'recorded' | 'undone';
      createdRealizationIds: string[];
      createdPayableIds: string[];
      rowCount: number;
      totalNominal: number;
    }
  >;
}

const DEMO_INITIAL_PROJECTS: ProjectRefItem[] = [
  { id: 'demo-proj-verita', name: 'Verita', client_name: 'Ibu Verita', location: 'Kemang', status: 'active' },
  {
    id: 'demo-proj-aloevera',
    name: 'kanopi aloevera',
    client_name: 'Pak Hendra',
    location: 'Perumahan Aloevera',
    status: 'active',
  },
];

const DEMO_INITIAL_RAP: RapRefItem[] = [
  {
    id: 'rap-verita-engsel180',
    project_id: 'demo-proj-verita',
    name: 'engsel 180°',
    type: 'material',
    unit: 'psg',
    quantity: 2,
    unit_price: 100_000,
  },
  {
    id: 'rap-verita-edging',
    project_id: 'demo-proj-verita',
    name: 'edging PVC 4.2 cm',
    type: 'material',
    unit: 'm',
    quantity: 20,
    unit_price: 7_500,
  },
  {
    id: 'rap-verita-kabel25',
    project_id: 'demo-proj-verita',
    name: 'kabel 2x2.5',
    type: 'material',
    unit: 'm',
    quantity: 10,
    unit_price: 26_300,
  },
  {
    id: 'rap-verita-upah',
    project_id: 'demo-proj-verita',
    name: 'gaji tukang harian',
    type: 'labor',
    unit: 'hari',
    quantity: 10,
    unit_price: 120_000,
  },
  {
    id: 'rap-aloevera-kawatlas',
    project_id: 'demo-proj-aloevera',
    name: 'kawat las rd 260',
    type: 'material',
    unit: 'kg',
    quantity: 4,
    unit_price: 46_500,
  },
  {
    id: 'rap-aloevera-bautatap',
    project_id: 'demo-proj-aloevera',
    name: 'baut atap seng polos',
    type: 'material',
    unit: 'bks',
    quantity: 1,
    unit_price: 280_000,
  },
];

const DEMO_INITIAL_PARTIES: PartyDebtRef[] = [
  {
    id: 'demo-party-indra',
    display_name: 'Indra',
    normalized_name: 'indra',
    payable_count: 1,
    outstanding_rupiah: 1_500_000,
  },
];

let memoryDemoStore: DemoRealizationStore = {
  realizations: [],
  payables: [],
  rules: [],
  recordedBatches: {},
};

const inFlightBatchApprovals = new Set<string>();

function readDemoStore(): DemoRealizationStore {
  if (typeof window === 'undefined') return memoryDemoStore;
  try {
    const raw = window.localStorage.getItem(DEMO_REALIZATION_STORE_KEY);
    if (!raw) return memoryDemoStore;
    const parsed = JSON.parse(raw) as DemoRealizationStore;
    memoryDemoStore = {
      realizations: Array.isArray(parsed.realizations) ? parsed.realizations : [],
      payables: Array.isArray(parsed.payables) ? parsed.payables : [],
      rules: Array.isArray(parsed.rules) ? parsed.rules : [],
      recordedBatches: parsed.recordedBatches ?? {},
    };
    return memoryDemoStore;
  } catch {
    return memoryDemoStore;
  }
}

function writeDemoStore(next: DemoRealizationStore): void {
  memoryDemoStore = next;
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DEMO_REALIZATION_STORE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
}

export function resetDemoRealizationStore(): void {
  writeDemoStore({
    realizations: [],
    payables: [],
    rules: [],
    recordedBatches: {},
  });
}

export function getDemoRealizationSnapshot(): DemoRealizationStore {
  return readDemoStore();
}

export async function loadRealizationContext(params: {
  orgId: string;
  demoActive: boolean;
  fallbackProjects?: Array<{
    id: string;
    name: string;
    client_name?: string | null;
    location?: string | null;
    description?: string | null;
    status?: string | null;
    updated_at?: string | null;
  }>;
}): Promise<{
  projects: ProjectRefItem[];
  rapItems: RapRefItem[];
  existingRealizations: ExistingRealizationRef[];
  parties: PartyDebtRef[];
  rules: RealizationRule[];
}> {
  if (params.demoActive || !params.orgId || params.orgId === 'demo') {
    const store = readDemoStore();
    const mergedProjects = [...DEMO_INITIAL_PROJECTS];
    for (const fp of params.fallbackProjects ?? []) {
      if (!mergedProjects.some((p) => p.name.toLowerCase() === fp.name.toLowerCase() || p.id === fp.id)) {
        mergedProjects.push({
          id: fp.id,
          name: fp.name,
          client_name: fp.client_name ?? null,
          location: fp.location ?? null,
          description: fp.description ?? null,
          status: fp.status ?? 'active',
          updated_at: fp.updated_at ?? null,
        });
      }
    }
    return {
      projects: mergedProjects,
      rapItems: DEMO_INITIAL_RAP,
      existingRealizations: store.realizations,
      parties: DEMO_INITIAL_PARTIES,
      rules: store.rules,
    };
  }

  const [projRes, partyRes, debtRes, ruleRes] = await Promise.all([
    supabase
      .from('planner_projects')
      .select('id, name, client_name, location, description, status, updated_at')
      .eq('org_id', params.orgId)
      .is('deleted_at', null)
      .order('updated_at', { ascending: false }),
    supabase
      .from('planner_parties')
      .select('id, display_name, normalized_name')
      .eq('org_id', params.orgId),
    supabase
      .from('planner_v_party_debt_detail')
      .select('party_id, party_name, payable_rupiah')
      .eq('org_id', params.orgId),
    supabase
      .from('planner_realization_rules')
      .select('id, rule_type, pattern, target_value, is_active')
      .eq('org_id', params.orgId)
      .eq('is_active', true),
  ]);

  const dbProjects: ProjectRefItem[] = (projRes.data ?? []).map((p: Record<string, unknown>) => ({
    id: String(p.id),
    name: String(p.name ?? ''),
    client_name: p.client_name ? String(p.client_name) : null,
    location: p.location ? String(p.location) : null,
    description: p.description ? String(p.description) : null,
    status: p.status ? String(p.status) : null,
    updated_at: p.updated_at ? String(p.updated_at) : null,
  }));

  // Gabungkan fallbackProjects dari store klien bila ada proyek yang baru dibuat & belum ter-cache
  const projects: ProjectRefItem[] = dbProjects.length > 0 ? [...dbProjects] : [];
  for (const fp of params.fallbackProjects ?? []) {
    if (!projects.some((p) => p.id === fp.id)) {
      projects.push({
        id: fp.id,
        name: fp.name,
        client_name: fp.client_name ?? null,
        location: fp.location ?? null,
        description: fp.description ?? null,
        status: fp.status ?? 'active',
        updated_at: fp.updated_at ?? null,
      });
    }
  }

  const projectIds = projects.map((p) => p.id);
  const [rapRes, realRes] =
    projectIds.length > 0
      ? await Promise.all([
          supabase
            .from('planner_rap_items')
            .select('id, project_id, name, description, type, unit, quantity, unit_price')
            .in('project_id', projectIds)
            .limit(2500),
          supabase
            .from('planner_cost_realizations')
            .select('id, project_id, rap_item_id, date, description, total_amount, party_id, supplier')
            .in('project_id', projectIds)
            .is('deleted_at', null)
            .neq('status', 'cancelled')
            .order('date', { ascending: false })
            .limit(400),
        ])
      : [{ data: [] }, { data: [] }];

  const debtByParty = new Map<string, { count: number; sum: number }>();
  for (const d of (debtRes.data ?? []) as Array<Record<string, unknown>>) {
    const pid = String(d.party_id ?? '');
    if (!pid) continue;
    const prev = debtByParty.get(pid) ?? { count: 0, sum: 0 };
    const amt = Number(d.payable_rupiah) || 0;
    debtByParty.set(pid, { count: prev.count + (amt > 0 ? 1 : 0), sum: prev.sum + amt });
  }

  const parties: PartyDebtRef[] = ((partyRes.data ?? []) as Array<Record<string, unknown>>).map((pt) => {
    const id = String(pt.id);
    const debt = debtByParty.get(id);
    return {
      id,
      display_name: String(pt.display_name ?? ''),
      normalized_name: pt.normalized_name ? String(pt.normalized_name) : null,
      payable_count: debt?.count ?? 0,
      outstanding_rupiah: debt?.sum ?? 0,
    };
  });

  const rules: RealizationRule[] = ((ruleRes.data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    id: String(r.id),
    ruleType: String(r.rule_type) as RealizationRule['ruleType'],
    pattern: String(r.pattern ?? ''),
    targetValue: String(r.target_value ?? ''),
    isActive: Boolean(r.is_active ?? true),
  }));

  return {
    projects,
    rapItems: ((rapRes.data ?? []) as Array<Record<string, unknown>>).map((ri) => ({
      id: String(ri.id),
      project_id: String(ri.project_id),
      name: String(ri.name ?? ''),
      description: ri.description ? String(ri.description) : null,
      type: String(ri.type ?? 'material'),
      unit: ri.unit ? String(ri.unit) : null,
      quantity: Number(ri.quantity) || 0,
      unit_price: Number(ri.unit_price) || 0,
    })),
    existingRealizations: ((realRes.data ?? []) as Array<Record<string, unknown>>).map((cr) => ({
      id: String(cr.id),
      project_id: String(cr.project_id),
      rap_item_id: cr.rap_item_id ? String(cr.rap_item_id) : null,
      date: String(cr.date ?? ''),
      description: String(cr.description ?? ''),
      total_amount: Number(cr.total_amount) || 0,
      party_id: cr.party_id ? String(cr.party_id) : null,
      supplier: cr.supplier ? String(cr.supplier) : null,
    })),
    parties,
    rules,
  };
}

export async function prepareRealizationPreview(params: {
  rawText: string;
  orgId: string;
  demoActive: boolean;
  viewerRole: ViewerRole;
  pageProjectId?: string | null;
  pageProjectName?: string | null;
  fallbackProjects?: Array<{
    id: string;
    name: string;
    client_name?: string | null;
    location?: string | null;
    description?: string | null;
    status?: string | null;
    updated_at?: string | null;
  }>;
  todayIso?: string;
  isVoiceTranscript?: boolean;
}): Promise<{
  preview: RealizationBatchPreview;
  projects: ProjectRefItem[];
  rapItems: RapRefItem[];
}> {
  const ctx = await loadRealizationContext({
    orgId: params.orgId,
    demoActive: params.demoActive,
    fallbackProjects: params.fallbackProjects,
  });
  const todayIso = params.todayIso ?? new Date().toISOString().slice(0, 10);

  const preview = parseAndMatchRealizationInput({
    rawText: params.rawText,
    projects: ctx.projects,
    rapItems: ctx.rapItems,
    existingRealizations: ctx.existingRealizations,
    parties: ctx.parties,
    rules: ctx.rules,
    viewerRole: params.viewerRole,
    pageProjectId: params.pageProjectId ?? null,
    pageProjectName: params.pageProjectName ?? null,
    todayIso,
    isVoiceTranscript: params.isVoiceTranscript,
  });

  return { preview, projects: ctx.projects, rapItems: ctx.rapItems };
}

function recomputeRowRapMatch(
  row: MatchedRealizationPreviewRow,
  rapItems?: RapRefItem[],
  manualRapItemId?: string | null,
): Pick<
  MatchedRealizationPreviewRow,
  'rapItemId' | 'rapItemName' | 'rapPlannedTotal' | 'rapDiff' | 'matchStatus'
> {
  if (row.category === 'gaji_sdm') {
    return {
      rapItemId: null,
      rapItemName: null,
      rapPlannedTotal: null,
      rapDiff: null,
      matchStatus: 'non_proyek_sdm',
    };
  }
  if (row.category === 'operasional' && !row.projectId) {
    return {
      rapItemId: null,
      rapItemName: null,
      rapPlannedTotal: null,
      rapDiff: null,
      matchStatus: 'non_proyek_bisnis',
    };
  }

  // Jika pengguna memilih manual "-- Di luar RAP --" (null eksplisit)
  if (manualRapItemId === null) {
    return {
      rapItemId: null,
      rapItemName: null,
      rapPlannedTotal: null,
      rapDiff: null,
      matchStatus: 'tanpa_rap',
    };
  }

  // Jika pengguna memilih manual satu item RAP dari dropdown
  if (typeof manualRapItemId === 'string' && manualRapItemId && rapItems?.length) {
    const chosen = rapItems.find((r) => r.id === manualRapItemId && r.project_id === row.projectId);
    if (chosen) {
      const planned = Math.round((Number(chosen.quantity) || 0) * (Number(chosen.unit_price) || 0));
      const diff = row.nominal - planned;
      const status: RealizationMatchStatus = diff === 0 ? 'cocok_pas' : 'cocok_selisih';
      return {
        rapItemId: chosen.id,
        rapItemName: chosen.name,
        rapPlannedTotal: planned,
        rapDiff: diff,
        matchStatus: status,
      };
    }
  }

  // Jika rapItems tersedia, cocokkan ulang otomatis ke RAP proyek terpilih
  if (rapItems && rapItems.length > 0) {
    if (!row.projectId) {
      return {
        rapItemId: null,
        rapItemName: null,
        rapPlannedTotal: null,
        rapDiff: null,
        matchStatus: 'tanpa_rap',
      };
    }
    const hit = matchBestRapItemForRow(
      {
        normalizedItem: row.normalizedItem || row.item,
        subItems: row.subItems,
        unit: row.unit,
        category: row.category,
      },
      row.projectId,
      rapItems,
    );
    if (hit) {
      const planned = Math.round((Number(hit.item.quantity) || 0) * (Number(hit.item.unit_price) || 0));
      const diff = row.nominal - planned;
      return {
        rapItemId: hit.item.id,
        rapItemName: hit.item.name,
        rapPlannedTotal: planned,
        rapDiff: diff,
        matchStatus: diff === 0 ? 'cocok_pas' : 'cocok_selisih',
      };
    }
    return {
      rapItemId: null,
      rapItemName: null,
      rapPlannedTotal: null,
      rapDiff: null,
      matchStatus: 'tanpa_rap',
    };
  }

  return {
    rapItemId: row.rapItemId,
    rapItemName: row.rapItemName,
    rapPlannedTotal: row.rapPlannedTotal,
    rapDiff: row.rapPlannedTotal !== null ? row.nominal - row.rapPlannedTotal : null,
    matchStatus:
      row.rapPlannedTotal !== null
        ? row.nominal - row.rapPlannedTotal === 0
          ? 'cocok_pas'
          : 'cocok_selisih'
        : row.matchStatus,
  };
}

function recalculatePreviewAggregates(
  prev: RealizationBatchPreview,
  rows: MatchedRealizationPreviewRow[],
  extraSuggestedRules: RuleSuggestion[] = [],
): RealizationBatchPreview {
  const totalNominal = rows.reduce((sum, r) => sum + (Number(r.nominal) || 0), 0);
  const readyRows = rows.filter((r) => r.readyToApprove && !r.approved);
  const readyTotalNominal = readyRows.reduce((sum, r) => sum + (Number(r.nominal) || 0), 0);
  const needsCheckCount = rows.filter((r) => r.needsCheck && !r.approved).length;
  const rapMatchedCount = rows.filter((r) => r.matchStatus === 'cocok_pas' || r.matchStatus === 'cocok_selisih').length;
  const rapMatchRatePct = rows.length > 0 ? Math.round((rapMatchedCount / rows.length) * 100) : 0;

  const mergedRules = [...prev.suggestedRules];
  for (const sr of extraSuggestedRules) {
    if (!mergedRules.some((r) => r.id === sr.id)) {
      mergedRules.push(sr);
    }
  }

  return {
    ...prev,
    idempotencyHash: `batch-${prev.sourceTextHash}-${rows.length}-${totalNominal}`,
    rows,
    totalNominal,
    readyCount: readyRows.length,
    readyTotalNominal,
    needsCheckCount,
    rapMatchedCount,
    rapMatchRatePct,
    suggestedRules: mergedRules,
  };
}

function recomputeRowReadiness(row: MatchedRealizationPreviewRow): MatchedRealizationPreviewRow {
  const reasons: string[] = [];
  if (row.salaryRestricted) {
    reasons.push('Data gaji SDM hanya dapat dilihat & dicatat oleh Pemilik/Manajer SDM');
  }
  if (row.nominal <= 0) reasons.push('Nominal kosong atau tidak valid');
  if (row.nominalAmbiguous) reasons.push('Angka singkat perlu dicek');
  if (row.dateMissing) reasons.push('Tanggal belum dikonfirmasi');
  if (!row.projectId && row.matchStatus !== 'non_proyek_bisnis') {
    reasons.push('Proyek belum dipilih');
  }
  if (row.ambiguousParenthetical) {
    reasons.push(`Angka dalam kurung "${row.ambiguousParenthetical}" belum dikonfirmasi`);
  }
  if (row.possibleDuplicate) {
    reasons.push('Mungkin duplikat catatan sebelumnya');
  }
  if (row.offerCreatePayable) {
    reasons.push(`Hutang ke ${row.fundingPartyName ?? 'pihak'} belum ada`);
  }
  if (row.matchStatus === 'tanpa_rap') {
    reasons.push('Belum ada item RAP yang cocok');
  } else if (row.matchStatus === 'cocok_selisih' && row.rapDiff !== null && row.rapDiff !== 0) {
    reasons.push(`Selisih dari RAP ${row.rapDiff > 0 ? '+' : ''}Rp ${row.rapDiff.toLocaleString('id-ID')}`);
  }

  const hardBlocked =
    row.nominal <= 0 ||
    row.nominalAmbiguous ||
    row.dateMissing ||
    (!row.projectId && row.matchStatus !== 'non_proyek_bisnis') ||
    Boolean(row.ambiguousParenthetical) ||
    row.possibleDuplicate ||
    row.salaryRestricted;

  return {
    ...row,
    needsCheck: reasons.length > 0,
    needsCheckReasons: reasons,
    readyToApprove: !hardBlocked,
  };
}

export function applyRowPatchToPreview(
  preview: RealizationBatchPreview,
  rowId: string,
  patch: Partial<{
    date: string;
    item: string;
    nominal: number;
    projectId: string | null;
    projectName: string | null;
    rapItemId: string | null;
    rapItemName: string | null;
    category: RealizationCategory;
    fundingType: 'kas' | 'hutang_pihak';
    fundingPartyName: string | null;
    quantity: number | null;
    unit: string | null;
  }>,
  knownProjects: ProjectRefItem[],
  rapItems?: RapRefItem[],
): RealizationBatchPreview {
  const newRules: RuleSuggestion[] = [];

  const nextRows = preview.rows.map((row) => {
    if (row.rowId !== rowId || row.approved || row.salaryRestricted) return row;
    const resolvedProj =
      patch.projectId !== undefined
        ? knownProjects.find((p) => p.id === patch.projectId) ?? null
        : undefined;
    const nextNominal = patch.nominal !== undefined ? Math.max(0, Math.round(Number(patch.nominal) || 0)) : row.nominal;
    const nextCategory = patch.category ?? row.category;
    const nextItem = patch.item !== undefined ? patch.item : row.item;
    const nextQty = patch.quantity !== undefined ? patch.quantity : row.quantity;
    const nextUnit = patch.unit !== undefined ? patch.unit : row.unit;

    if (patch.category && patch.category !== row.category && nextItem.trim().length >= 3) {
      const ruleId = `rule-cat-${stableTextHash(`${nextItem}|${patch.category}`)}`;
      newRules.push({
        id: ruleId,
        ruleType: 'category',
        pattern: nextItem.trim().toLowerCase(),
        targetValue: patch.category,
        label: `Selalu catat "${nextItem.trim()}" sebagai kategori "${patch.category}"?`,
      });
    }

    if (
      resolvedProj &&
      row.projectHint &&
      !row.projectId &&
      row.projectHint.trim().toLowerCase() !== resolvedProj.name.trim().toLowerCase()
    ) {
      const aliasRuleId = `rule-proj-${stableTextHash(`${row.projectHint}|${resolvedProj.name}`)}`;
      newRules.push({
        id: aliasRuleId,
        ruleType: 'project_alias',
        pattern: row.projectHint.trim().toLowerCase(),
        targetValue: resolvedProj.name,
        label: `Selalu kenali "${row.projectHint.trim()}" sebagai proyek "${resolvedProj.name}"?`,
      });
    }

    let updated: MatchedRealizationPreviewRow = {
      ...row,
      date: patch.date ?? row.date,
      dateMissing: patch.date ? false : row.dateMissing,
      item: nextItem,
      normalizedItem: nextItem,
      quantity: nextQty,
      unit: nextUnit,
      unitPrice: nextQty && nextQty > 0 && nextNominal > 0 ? Math.round(nextNominal / nextQty) : row.unitPrice,
      nominal: nextNominal,
      nominalAmbiguous: patch.nominal !== undefined ? false : row.nominalAmbiguous,
      projectId: resolvedProj !== undefined ? (resolvedProj?.id ?? null) : row.projectId,
      projectName: resolvedProj !== undefined ? (resolvedProj?.name ?? null) : row.projectName,
      projectOwnerName: resolvedProj !== undefined ? (resolvedProj?.client_name ?? null) : row.projectOwnerName,
      category: nextCategory,
      isSalarySensitive: nextCategory === 'upah' || nextCategory === 'gaji_sdm',
      fundingType: patch.fundingType ?? row.fundingType,
      fundingPartyName:
        patch.fundingType === 'kas'
          ? null
          : patch.fundingPartyName !== undefined
            ? patch.fundingPartyName
            : row.fundingPartyName,
    };

    const projectOrItemChanged =
      patch.projectId !== undefined || patch.item !== undefined || patch.nominal !== undefined;
    const manualRapProvided = patch.rapItemId !== undefined;

    if (manualRapProvided || projectOrItemChanged) {
      const rapUpdate = recomputeRowRapMatch(
        updated,
        rapItems,
        manualRapProvided ? patch.rapItemId : undefined,
      );
      updated = { ...updated, ...rapUpdate };
    }

    return recomputeRowReadiness(updated);
  });

  // Bersihkan pertanyaan missing_project jika semua targetRowIds sudah memiliki projectId
  const remainingQuestions = preview.questions.filter((q) => {
    if (q.kind === 'missing_project') {
      return q.targetRowIds.some((tid) => {
        const target = nextRows.find((r) => r.rowId === tid);
        return target && !target.projectId;
      });
    }
    return true;
  });

  return recalculatePreviewAggregates(
    { ...preview, questions: remainingQuestions },
    nextRows,
    newRules,
  );
}

export function applyClarificationOptionToPreview(
  preview: RealizationBatchPreview,
  questionId: string,
  option: ClarificationOption,
  knownProjects: ProjectRefItem[],
  rapItems?: RapRefItem[],
): RealizationBatchPreview {
  const targetSet = new Set(option.targetRowIds ?? []);
  const patch = option.patch ?? {};
  const nextRows: MatchedRealizationPreviewRow[] = [];
  const extraRules: RuleSuggestion[] = [];

  for (const row of preview.rows) {
    if (!targetSet.has(row.rowId) || row.approved || row.salaryRestricted) {
      nextRows.push(row);
      continue;
    }

    let updated: MatchedRealizationPreviewRow = { ...row };
    let needsRapRematch = false;

    if (patch.projectId !== undefined) {
      const p = knownProjects.find((proj) => proj.id === patch.projectId);
      if (
        p &&
        row.projectHint &&
        !row.projectId &&
        row.projectHint.trim().toLowerCase() !== p.name.trim().toLowerCase()
      ) {
        extraRules.push({
          id: `rule-proj-${stableTextHash(`${row.projectHint}|${p.name}`)}`,
          ruleType: 'project_alias',
          pattern: row.projectHint.trim().toLowerCase(),
          targetValue: p.name,
          label: `Selalu kenali "${row.projectHint.trim()}" sebagai proyek "${p.name}"?`,
        });
      }
      updated.projectId = p?.id ?? patch.projectId;
      updated.projectName = p?.name ?? patch.projectName ?? null;
      updated.projectOwnerName = p?.client_name ?? updated.projectOwnerName ?? null;
      needsRapRematch = true;
    }
    if (patch.date) {
      updated.date = patch.date;
      updated.dateMissing = false;
    }
    if (patch.category) {
      updated.category = patch.category;
      needsRapRematch = true;
    }
    if (patch.ignoreAmbiguousParenthetical) {
      updated.ambiguousParenthetical = null;
    }
    if (patch.confirmDuplicate) {
      updated.possibleDuplicate = false;
    }
    if (patch.createPayableParty) {
      updated.fundingType = 'hutang_pihak';
      updated.fundingPartyName = patch.createPayableParty;
      updated.offerCreatePayable = true;
    }

    if (patch.splitIntoPartyAndCash && updated.ambiguousParenthetical) {
      const secondNominal = parseIndonesianNominalToken(updated.ambiguousParenthetical).value ?? patch.splitIntoPartyAndCash.partyAmount;
      const partyPortion = Math.min(updated.nominal, Math.max(0, secondNominal));
      const cashPortion = Math.max(0, updated.nominal - partyPortion);
      updated.ambiguousParenthetical = null;

      if (partyPortion > 0 && cashPortion > 0) {
        const partyRow: MatchedRealizationPreviewRow = {
          ...updated,
          nominal: partyPortion,
          fundingType: 'hutang_pihak',
        };
        const cashRow: MatchedRealizationPreviewRow = {
          ...updated,
          rowId: `${updated.rowId}-kas`,
          item: `${updated.item} (porsi kas)`,
          normalizedItem: `${updated.normalizedItem} (porsi kas)`,
          nominal: cashPortion,
          fundingType: 'kas',
          fundingPartyId: null,
          fundingPartyName: null,
          offerCreatePayable: false,
          idempotencyKey: `${updated.idempotencyKey}-kas`,
        };
        nextRows.push(
          recomputeRowReadiness({ ...partyRow, ...recomputeRowRapMatch(partyRow, rapItems) }),
          recomputeRowReadiness({ ...cashRow, ...recomputeRowRapMatch(cashRow, rapItems) }),
        );
        continue;
      }
    }

    if (patch.treatAsSecondTransaction && updated.ambiguousParenthetical) {
      const secondNominal = parseIndonesianNominalToken(updated.ambiguousParenthetical).value ?? 0;
      const originalToken = updated.ambiguousParenthetical;
      updated.ambiguousParenthetical = null;
      nextRows.push(recomputeRowReadiness(updated));
      if (secondNominal > 0) {
        const extraRow: MatchedRealizationPreviewRow = {
          ...updated,
          rowId: `${updated.rowId}-paren2`,
          item: `Tambahan catatan (${updated.fundingPartyName ?? 'Pihak'} ${originalToken})`,
          normalizedItem: `Tambahan catatan (${updated.fundingPartyName ?? 'Pihak'})`,
          nominal: secondNominal,
          rapItemId: null,
          rapItemName: null,
          rapPlannedTotal: null,
          rapDiff: null,
          matchStatus: 'tanpa_rap',
          idempotencyKey: `${updated.idempotencyKey}-paren2`,
        };
        nextRows.push(recomputeRowReadiness(extraRow));
      }
      continue;
    }

    if (needsRapRematch) {
      updated = { ...updated, ...recomputeRowRapMatch(updated, rapItems) };
    }

    nextRows.push(recomputeRowReadiness(updated));
  }

  const remainingQuestions = preview.questions.filter((q) => q.id !== questionId);
  return recalculatePreviewAggregates(
    {
      ...preview,
      questions: remainingQuestions,
    },
    nextRows,
    extraRules,
  );
}

export interface RealizationApproveResult {
  ok: boolean;
  duplicateBatch?: boolean;
  blockedByInteroGuard?: boolean;
  undoGroupId?: string;
  recordedCount: number;
  recordedTotal: number;
  approvedRowIds?: string[];
  createdPayableParties: string[];
  message: string;
}

export async function approveRealizationBatch(params: {
  orgId: string;
  userId?: string | null;
  viewerRole: ViewerRole;
  demoActive: boolean;
  preview: RealizationBatchPreview;
  onlyReadyRows?: boolean;
  ownerConfirmedIntero?: boolean;
  readOnly?: boolean;
}): Promise<RealizationApproveResult> {
  if (params.readOnly) {
    return {
      ok: false,
      recordedCount: 0,
      recordedTotal: 0,
      createdPayableParties: [],
      message: 'Mode baca-saja sedang aktif; tidak ada realisasi yang ditulis.',
    };
  }

  if (params.orgId === INTERO_ORG_ID && !params.ownerConfirmedIntero) {
    return {
      ok: false,
      blockedByInteroGuard: true,
      recordedCount: 0,
      recordedTotal: 0,
      createdPayableParties: [],
      message: 'Penulisan otomatis ke organisasi Intero diblokir tanpa persetujuan eksplisit pemilik di layar.',
    };
  }

  const salaryAllowed = canViewSalaryRealization(params.viewerRole);
  const candidateRows = (
    params.onlyReadyRows !== false
      ? params.preview.rows.filter((r) => r.readyToApprove && !r.approved)
      : params.preview.rows.filter((r) => !r.approved)
  ).filter((r) => (r.isSalarySensitive ? salaryAllowed && !r.salaryRestricted : true));

  if (candidateRows.length === 0) {
    return {
      ok: false,
      recordedCount: 0,
      recordedTotal: 0,
      createdPayableParties: [],
      message: 'Belum ada baris yang siap disetujui. Lengkapi proyek atau konfirmasi pertanyaan terlebih dahulu.',
    };
  }

  const subsetSignature = candidateRows
    .map((r) => `${r.rowId}:${r.projectId ?? 'none'}:${r.rapItemId ?? 'norap'}:${r.date}:${r.nominal}`)
    .sort()
    .join('|');
  const subsetIdempotencyHash = `${params.preview.sourceTextHash}-${stableTextHash(subsetSignature)}`;

  const flightKey = `${params.orgId}:${subsetIdempotencyHash}`;
  if (inFlightBatchApprovals.has(flightKey)) {
    return {
      ok: false,
      duplicateBatch: true,
      recordedCount: 0,
      recordedTotal: 0,
      createdPayableParties: [],
      message: 'Batch ini sedang diproses. Mohon tunggu sebentar agar tidak tercatat ganda.',
    };
  }
  inFlightBatchApprovals.add(flightKey);

  try {
    const undoGroupId = `undo-real-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    if (params.demoActive || !params.orgId || params.orgId === 'demo') {
      const store = readDemoStore();
      const existingBatch = store.recordedBatches[subsetIdempotencyHash];
      if (existingBatch && existingBatch.status === 'recorded') {
        return {
          ok: false,
          duplicateBatch: true,
          undoGroupId: existingBatch.undoGroupId,
          recordedCount: 0,
          recordedTotal: 0,
          createdPayableParties: [],
          message: 'Daftar realisasi ini sudah pernah dicatat sebelumnya (dicegah agar tidak tercatat dua kali).',
        };
      }

      const createdRealizationIds: string[] = [];
      const createdPayableIds: string[] = [];
      const createdPayableParties: string[] = [];
      const nextRealizations = [...store.realizations];
      const nextPayables = [...store.payables];

      for (const row of candidateRows) {
        if (!row.projectId) continue;
        const newId = `demo-cr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        createdRealizationIds.push(newId);
        nextRealizations.push({
          id: newId,
          project_id: row.projectId,
          rap_item_id: row.rapItemId,
          date: row.date,
          description: row.rapItemId ? `Realisasi: ${row.item}` : row.item,
          total_amount: row.nominal,
          supplier: row.fundingPartyName,
        });

        if (row.fundingType === 'hutang_pihak' && row.fundingPartyName && row.offerCreatePayable) {
          if (!createdPayableParties.includes(row.fundingPartyName)) {
            const pid = `demo-pay-${Date.now()}-${createdPayableParties.length}`;
            createdPayableIds.push(pid);
            createdPayableParties.push(row.fundingPartyName);
            nextPayables.push({
              id: pid,
              partyName: row.fundingPartyName,
              amount: candidateRows
                .filter((x) => x.fundingPartyName === row.fundingPartyName)
                .reduce((s, x) => s + x.nominal, 0),
              projectId: row.projectId,
            });
          }
        }
      }

      const recordedTotal = candidateRows.reduce((s, r) => s + r.nominal, 0);
      writeDemoStore({
        ...store,
        realizations: nextRealizations,
        payables: nextPayables,
        recordedBatches: {
          ...store.recordedBatches,
          [subsetIdempotencyHash]: {
            undoGroupId,
            status: 'recorded',
            createdRealizationIds,
            createdPayableIds,
            rowCount: createdRealizationIds.length,
            totalNominal: recordedTotal,
          },
        },
      });

      const rapCheckedCount = candidateRows.filter((r) => Boolean(r.rapItemId)).length;
      const rapNote = rapCheckedCount > 0 ? ` (${rapCheckedCount} item RAP otomatis tercentang)` : '';

      return {
        ok: true,
        undoGroupId,
        recordedCount: createdRealizationIds.length,
        recordedTotal,
        approvedRowIds: candidateRows.filter((r) => Boolean(r.projectId)).map((r) => r.rowId),
        createdPayableParties,
        message: `Berhasil mencatat ${createdRealizationIds.length} realisasi${rapNote} senilai Rp ${recordedTotal.toLocaleString('id-ID')}.`,
      };
    }

    const { data: existingDbBatch } = await supabase
      .from('planner_realization_chat_batches')
      .select('id, status, undo_group_id')
      .eq('org_id', params.orgId)
      .eq('idempotency_hash', subsetIdempotencyHash)
      .maybeSingle();

    if (
      existingDbBatch &&
      (existingDbBatch.status === 'recorded' || existingDbBatch.status === 'pending')
    ) {
      return {
        ok: false,
        duplicateBatch: true,
        undoGroupId: existingDbBatch.undo_group_id ? String(existingDbBatch.undo_group_id) : undefined,
        recordedCount: 0,
        recordedTotal: 0,
        createdPayableParties: [],
        message: 'Batch catatan ini sudah tercatat atau sedang diproses sebelumnya (idempotensi aktif).',
      };
    }

    let claimedBatchRowId: string | null = existingDbBatch?.id ? String(existingDbBatch.id) : null;
    if (claimedBatchRowId) {
      const { error: reclaimErr } = await supabase
        .from('planner_realization_chat_batches')
        .update({
          status: 'pending',
          undo_group_id: undoGroupId,
          updated_at: new Date().toISOString(),
        })
        .eq('id', claimedBatchRowId)
        .eq('org_id', params.orgId);
      if (reclaimErr) {
        return {
          ok: false,
          recordedCount: 0,
          recordedTotal: 0,
          createdPayableParties: [],
          message: `Gagal mengunci idempotensi batch: ${reclaimErr.message}`,
        };
      }
    } else {
      const { data: claimedRow, error: claimErr } = await supabase
        .from('planner_realization_chat_batches')
        .insert({
          org_id: params.orgId,
          idempotency_hash: subsetIdempotencyHash,
          actor_id: params.userId ?? undefined,
          row_count: 0,
          total_rupiah: 0,
          rap_matched_count: 0,
          needs_check_count: 0,
          undo_group_id: undoGroupId,
          created_records_json: [],
          created_payable_ids_json: [],
          status: 'pending',
        })
        .select('id')
        .single();

      if (claimErr) {
        const isUniqueViolation = claimErr.code === '23505';
        return {
          ok: false,
          duplicateBatch: isUniqueViolation,
          recordedCount: 0,
          recordedTotal: 0,
          createdPayableParties: [],
          message: isUniqueViolation
            ? 'Batch catatan ini sudah diklaim oleh permintaan lain (idempotensi aktif).'
            : `Gagal menginisialisasi batch pencatatan: ${claimErr.message}`,
        };
      }
      claimedBatchRowId = claimedRow?.id ? String(claimedRow.id) : null;
    }

    const createdRecords: Array<{ id: string; projectId: string; rowId: string; amount: number; kind?: 'cost' | 'opex' }> = [];
    const createdPayableIds: string[] = [];
    const createdPayableParties: string[] = [];
    const partyIdByName = new Map<string, string>();

    for (const row of candidateRows) {
      if (row.fundingPartyName && row.fundingPartyId) {
        partyIdByName.set(row.fundingPartyName.toLowerCase(), row.fundingPartyId);
      }
    }

    // Catat hutang pihak (planner_payables, withJournal: false agar tidak terjadi jurnal biaya ganda)
    const hutangParties = [
      ...new Set(
        candidateRows
          .filter((r) => r.fundingType === 'hutang_pihak' && r.fundingPartyName)
          .map((r) => r.fundingPartyName!.trim()),
      ),
    ];

    for (const partyName of hutangParties) {
      const partyKey = partyName.toLowerCase();
      const rowsForParty = candidateRows.filter(
        (x) => x.fundingType === 'hutang_pihak' && x.fundingPartyName?.trim().toLowerCase() === partyKey,
      );
      const totalDebtForParty = rowsForParty.reduce((s, x) => s + x.nominal, 0);
      if (totalDebtForParty <= 0) continue;
      const existingPartyId = partyIdByName.get(partyKey) ?? null;
      const sampleRow = rowsForParty[0];
      try {
        const py = await createPayable(
          {
            org_id: params.orgId,
            creditor_type: 'other',
            creditor_name: partyName,
            creditor_project_id: sampleRow?.projectId ?? null,
            party_id: existingPartyId,
            category: 'other',
            amount: totalDebtForParty,
            paid_amount: 0,
            due_date: null,
            status: 'open',
            notes: `Sumber dana realisasi chat (${rowsForParty.length} catatan)`,
          },
          { withJournal: false },
        );
        createdPayableIds.push(py.id);
        if (!createdPayableParties.includes(partyName)) {
          createdPayableParties.push(partyName);
        }
        if (py.party_id) {
          partyIdByName.set(partyKey, py.party_id);
        }
      } catch {
        // Lanjutkan pencatatan realisasi dengan supplier=partyName bila pembuatan payable gagal
      }
    }

    for (const row of candidateRows) {
      if (!row.projectId && row.matchStatus === 'non_proyek_bisnis') {
        // Coba catat sebagai biaya operasional kantor (opex) jika kategori & akun kas tersedia
        const [{ data: opexCat }, { data: cashAcc }] = await Promise.all([
          supabase
            .from('planner_opex_categories')
            .select('id')
            .eq('org_id', params.orgId)
            .eq('is_active', true)
            .limit(1)
            .maybeSingle(),
          supabase
            .from('planner_finance_accounts')
            .select('id')
            .eq('org_id', params.orgId)
            .eq('type', 'cash')
            .limit(1)
            .maybeSingle(),
        ]);
        if (opexCat?.id) {
          const { data: opexRow } = await supabase
            .from('planner_opex_realizations')
            .insert({
              org_id: params.orgId,
              category_id: opexCat.id,
              paid_date: row.date,
              amount: row.nominal,
              source_account_id: cashAcc?.id ?? null,
              notes: row.item,
              created_by: params.userId ?? null,
            })
            .select('id')
            .maybeSingle();
          if (opexRow?.id) {
            createdRecords.push({
              id: String(opexRow.id),
              projectId: '',
              rowId: row.rowId,
              amount: row.nominal,
              kind: 'opex',
            });
          }
        }
        continue;
      }

      if (!row.projectId) continue;
      const partyKey = row.fundingPartyName?.toLowerCase() ?? '';
      const resolvedPartyId = partyKey ? (partyIdByName.get(partyKey) ?? null) : null;

      // Tulis lewat createCostRealization dengan rap_item_id agar item RAP otomatis tercentang di TabV2Rap!
      const created = await createCostRealization({
        project_id: row.projectId,
        rap_item_id: row.rapItemId ?? null,
        date: row.date,
        description: row.rapItemId ? `Realisasi: ${row.item}` : row.item,
        quantity: row.quantity ?? 1,
        unit_price: row.unitPrice ?? row.nominal,
        total_amount: row.nominal,
        payment_method: row.fundingType === 'hutang_pihak' ? 'hutang' : 'cash',
        supplier: row.fundingPartyName ?? null,
        party_id: resolvedPartyId,
        status: 'recorded',
        recorded_by: params.userId ?? null,
      });

      createdRecords.push({
        id: created.id,
        projectId: row.projectId,
        rowId: row.rowId,
        amount: row.nominal,
        kind: 'cost',
      });
    }

    if (createdRecords.length === 0) {
      if (claimedBatchRowId) {
        await supabase
          .from('planner_realization_chat_batches')
          .update({ status: 'cancelled', updated_at: new Date().toISOString() })
          .eq('id', claimedBatchRowId)
          .eq('org_id', params.orgId);
      }
      return {
        ok: false,
        recordedCount: 0,
        recordedTotal: 0,
        createdPayableParties: [],
        message: 'Tidak ada baris ber-proyek valid yang dapat dicatat.',
      };
    }

    const recordedTotal = createdRecords.reduce((s, r) => s + r.amount, 0);
    const rapMatchedCount = candidateRows.filter(
      (r) => r.matchStatus === 'cocok_pas' || r.matchStatus === 'cocok_selisih',
    ).length;
    const needsCheckCount = candidateRows.filter((r) => r.needsCheck).length;

    await Promise.all([
      claimedBatchRowId
        ? supabase
            .from('planner_realization_chat_batches')
            .update({
              row_count: createdRecords.length,
              total_rupiah: recordedTotal,
              rap_matched_count: rapMatchedCount,
              needs_check_count: needsCheckCount,
              undo_group_id: undoGroupId,
              created_records_json: createdRecords,
              created_payable_ids_json: createdPayableIds,
              status: 'recorded',
              updated_at: new Date().toISOString(),
            })
            .eq('id', claimedBatchRowId)
            .eq('org_id', params.orgId)
        : Promise.resolve(),
      supabase.from('planner_reversible_actions').insert({
        org_id: params.orgId,
        actor_id: params.userId ?? null,
        action_type: 'chat_realization_batch',
        entity_type: 'planner_cost_realizations',
        entity_id: undoGroupId,
        before_state: { count: 0 },
        after_state: { createdRecords, createdPayableIds },
        status: 'active',
      }),
    ]);

    const rapNote = rapMatchedCount > 0 ? ` (${rapMatchedCount} item RAP otomatis tercentang)` : '';

    return {
      ok: true,
      undoGroupId,
      recordedCount: createdRecords.length,
      recordedTotal,
      approvedRowIds: createdRecords.map((r) => r.rowId),
      createdPayableParties,
      message: `Berhasil mencatat ${createdRecords.length} realisasi${rapNote} senilai Rp ${recordedTotal.toLocaleString('id-ID')}.`,
    };
  } finally {
    inFlightBatchApprovals.delete(flightKey);
  }
}

export async function undoRealizationBatch(params: {
  orgId: string;
  userId?: string | null;
  demoActive: boolean;
  undoGroupId: string;
}): Promise<{ ok: boolean; undoneCount: number; message: string }> {
  if (params.demoActive || !params.orgId || params.orgId === 'demo') {
    const store = readDemoStore();
    const entryKey = Object.keys(store.recordedBatches).find(
      (k) => store.recordedBatches[k].undoGroupId === params.undoGroupId,
    );
    if (!entryKey || store.recordedBatches[entryKey].status === 'undone') {
      return { ok: false, undoneCount: 0, message: 'Kelompok realisasi ini sudah pernah dibatalkan atau tidak ditemukan.' };
    }
    const batch = store.recordedBatches[entryKey];
    const removeIds = new Set(batch.createdRealizationIds);
    const removePayIds = new Set(batch.createdPayableIds);
    writeDemoStore({
      ...store,
      realizations: store.realizations.filter((r) => !removeIds.has(r.id)),
      payables: store.payables.filter((p) => !removePayIds.has(p.id)),
      recordedBatches: {
        ...store.recordedBatches,
        [entryKey]: { ...batch, status: 'undone' },
      },
    });
    return {
      ok: true,
      undoneCount: batch.createdRealizationIds.length,
      message: `${batch.createdRealizationIds.length} catatan realisasi telah dibatalkan (Undo) dan dikembalikan seperti semula.`,
    };
  }

  const { data: batchRow } = await supabase
    .from('planner_realization_chat_batches')
    .select('id, status, created_records_json, created_payable_ids_json')
    .eq('org_id', params.orgId)
    .eq('undo_group_id', params.undoGroupId)
    .maybeSingle();

  if (!batchRow || batchRow.status === 'undone') {
    return { ok: false, undoneCount: 0, message: 'Kelompok catatan ini sudah dibatalkan sebelumnya atau tidak ditemukan.' };
  }

  const records = Array.isArray(batchRow.created_records_json)
    ? (batchRow.created_records_json as Array<{ id: string; projectId: string; kind?: 'cost' | 'opex' }>)
    : [];
  const payableIds = Array.isArray(batchRow.created_payable_ids_json)
    ? (batchRow.created_payable_ids_json as string[])
    : [];

  let undoneCount = 0;
  for (const rec of records) {
    if (rec.id && rec.kind === 'opex') {
      await supabase
        .from('planner_opex_realizations')
        .delete()
        .eq('id', rec.id)
        .eq('org_id', params.orgId);
      undoneCount += 1;
    } else if (rec.id && rec.projectId) {
      await deleteCostRealization(rec.id, rec.projectId);
      undoneCount += 1;
    }
  }

  if (payableIds.length > 0) {
    await supabase
      .from('planner_payables')
      .delete()
      .eq('org_id', params.orgId)
      .in('id', payableIds);
  }

  await Promise.all([
    supabase
      .from('planner_realization_chat_batches')
      .update({ status: 'undone', updated_at: new Date().toISOString() })
      .eq('id', batchRow.id),
    supabase
      .from('planner_reversible_actions')
      .update({
        status: 'undone',
        undone_at: new Date().toISOString(),
        undone_by: params.userId ?? null,
      })
      .eq('org_id', params.orgId)
      .eq('entity_id', params.undoGroupId),
  ]);

  return {
    ok: true,
    undoneCount,
    message: `${undoneCount} catatan realisasi, hutang pihak & centang RAP berhasil dibatalkan (Undo).`,
  };
}

export async function approveRealizationRuleSuggestion(params: {
  orgId: string;
  userId?: string | null;
  demoActive: boolean;
  suggestion: RuleSuggestion;
}): Promise<{ ok: boolean; message: string }> {
  const newRule: RealizationRule = {
    ruleType: params.suggestion.ruleType,
    pattern: params.suggestion.pattern.trim(),
    targetValue: params.suggestion.targetValue.trim(),
    isActive: true,
  };

  if (params.demoActive || !params.orgId || params.orgId === 'demo') {
    const store = readDemoStore();
    const filtered = store.rules.filter(
      (r) => !(r.ruleType === newRule.ruleType && r.pattern.toLowerCase() === newRule.pattern.toLowerCase()),
    );
    writeDemoStore({
      ...store,
      rules: [...filtered, newRule],
    });
    return { ok: true, message: `Aturan "${newRule.pattern} -> ${newRule.targetValue}" diaktifkan.` };
  }

  const { error } = await supabase.from('planner_realization_rules').upsert(
    {
      org_id: params.orgId,
      rule_type: newRule.ruleType,
      pattern: newRule.pattern,
      target_value: newRule.targetValue,
      approved_by: params.userId ?? undefined,
      approved_at: new Date().toISOString(),
      is_active: true,
    },
    { onConflict: 'org_id,rule_type,pattern' },
  );

  if (error) {
    return { ok: false, message: `Gagal menyimpan aturan: ${error.message}` };
  }
  return { ok: true, message: `Aturan "${newRule.pattern}" berhasil disimpan untuk organisasi ini.` };
}

export async function loadAdminRealizationBatchSummary(params: {
  orgId: string;
  demoActive: boolean;
}): Promise<{
  batchCount: number;
  recordedRowCount: number;
  totalRupiah: number;
  rapMatchPct: number;
  needsCheckCount: number;
  activeRuleCount: number;
}> {
  if (params.demoActive || !params.orgId || params.orgId === 'demo') {
    const store = readDemoStore();
    const batches = Object.values(store.recordedBatches).filter((b) => b.status === 'recorded');
    const recordedRowCount = batches.reduce((s, b) => s + b.rowCount, 0);
    const totalRupiah = batches.reduce((s, b) => s + b.totalNominal, 0);
    const rapMatched = store.realizations.filter((r) => Boolean(r.rap_item_id)).length;
    return {
      batchCount: batches.length,
      recordedRowCount,
      totalRupiah,
      rapMatchPct: store.realizations.length > 0 ? Math.round((rapMatched / store.realizations.length) * 100) : 0,
      needsCheckCount: 0,
      activeRuleCount: store.rules.length,
    };
  }

  const [batchRes, ruleRes] = await Promise.all([
    supabase
      .from('planner_realization_chat_batches')
      .select('row_count, total_rupiah, rap_matched_count, needs_check_count, status')
      .eq('org_id', params.orgId)
      .eq('status', 'recorded')
      .limit(200),
    supabase
      .from('planner_realization_rules')
      .select('id', { count: 'exact', head: true })
      .eq('org_id', params.orgId)
      .eq('is_active', true),
  ]);

  const rows = (batchRes.data ?? []) as Array<Record<string, unknown>>;
  const recordedRowCount = rows.reduce((s, r) => s + (Number(r.row_count) || 0), 0);
  const totalRupiah = rows.reduce((s, r) => s + (Number(r.total_rupiah) || 0), 0);
  const rapMatched = rows.reduce((s, r) => s + (Number(r.rap_matched_count) || 0), 0);
  const needsCheckCount = rows.reduce((s, r) => s + (Number(r.needs_check_count) || 0), 0);

  return {
    batchCount: rows.length,
    recordedRowCount,
    totalRupiah,
    rapMatchPct: recordedRowCount > 0 ? Math.round((rapMatched / recordedRowCount) * 100) : 0,
    needsCheckCount,
    activeRuleCount: ruleRes.count ?? 0,
  };
}

export async function loadRealizationAdminStats(orgId: string): Promise<{
  totalBatches: number;
  totalRowsRecorded: number;
  rapMatchRatePct: number;
  needsCheckCount: number;
}> {
  const summary = await loadAdminRealizationBatchSummary({
    orgId,
    demoActive: !orgId || orgId === 'demo',
  });
  return {
    totalBatches: summary.batchCount,
    totalRowsRecorded: summary.recordedRowCount,
    rapMatchRatePct: summary.rapMatchPct,
    needsCheckCount: summary.needsCheckCount,
  };
}
