/**
 * Fase J3–J6 — Service Pratinjau, Eksekusi Realisasi Aman, Idempotensi Batch, Undo & Aturan Kamus.
 * Aturan besi:
 * - Tidak ada penulisan tanpa pratinjau + persetujuan.
 * - Tidak pernah menyentuh org Intero (072144fe-05e4-45c4-9138-61a62cdb18f8) secara otomatis.
 * - Mode demo memakai store deterministik dengan snapshot Undo lengkap.
 * - Mode live menulis via createCostRealization & createPayable yang dipakai manusia di UI.
 */
import {
  CATEGORY_LABELS,
  parseAndMatchRealizationInput,
  stableTextHash,
  type ClarificationOption,
  type ExistingRealizationRef,
  type MatchedRealizationPreviewRow,
  type PartyDebtRef,
  type ProjectRefItem,
  type RapRefItem,
  type RealizationBatchPreview,
  type RealizationCategory,
  type RealizationRule,
  type ViewerRole,
} from '@agent-core/realization/index';
import { supabase } from '../lib/supabase';
import { createCostRealization, deleteCostRealization } from './costService';
import { createPayable, deletePayable } from './financeV2/payableService';

const INTERO_ORG_ID = '072144fe-05e4-45c4-9138-61a62cdb18f8';
const inFlightBatchLocks = new Set<string>();

export interface DemoUndoSnapshot {
  realizationsBefore: ExistingRealizationRef[];
  partiesBefore: PartyDebtRef[];
  recordedHash: string;
}

const DEMO_PROJECTS: ProjectRefItem[] = [
  { id: 'demo-proj-verita', name: 'Verita', status: 'active' },
  { id: 'demo-proj-aloevera', name: 'kanopi aloevera', status: 'active' },
];

const DEMO_INITIAL_RAP: RapRefItem[] = [
  {
    id: 'demo-rap-edging',
    project_id: 'demo-proj-verita',
    name: 'edging PVC 4.2 cm',
    type: 'material',
    unit: 'm',
    quantity: 20,
    unit_price: 7500, // 150.000 pas
  },
  {
    id: 'demo-rap-engsel',
    project_id: 'demo-proj-verita',
    name: 'engsel 180°',
    type: 'material',
    unit: 'psg',
    quantity: 2,
    unit_price: 100000, // RAP 200.000 vs realisasi 215.000 (+15.000 selisih)
  },
  {
    id: 'demo-rap-kawat-las',
    project_id: 'demo-proj-aloevera',
    name: 'kawat las rd 260',
    type: 'material',
    unit: 'kg',
    quantity: 4,
    unit_price: 46500, // 186.000 pas
  },
  {
    id: 'demo-rap-gaji-gustam',
    project_id: 'demo-proj-aloevera',
    name: 'gaji Gustam',
    type: 'labor',
    unit: 'hari',
    quantity: 4,
    unit_price: 180000, // 720.000 pas
  },
];

const DEMO_INITIAL_PARTIES: PartyDebtRef[] = [
  {
    id: 'demo-party-indra',
    display_name: 'Indra',
    normalized_name: 'indra',
    payable_count: 1,
    outstanding_rupiah: 0,
  },
];

interface DemoState {
  projects: ProjectRefItem[];
  rapItems: RapRefItem[];
  realizations: ExistingRealizationRef[];
  parties: PartyDebtRef[];
  rules: RealizationRule[];
  recordedBatchHashes: Set<string>;
  undoSnapshots: Map<string, DemoUndoSnapshot>;
}

function createFreshDemoState(): DemoState {
  return {
    projects: [...DEMO_PROJECTS],
    rapItems: [...DEMO_INITIAL_RAP],
    realizations: [],
    parties: DEMO_INITIAL_PARTIES.map((p) => ({ ...p })),
    rules: [],
    recordedBatchHashes: new Set<string>(),
    undoSnapshots: new Map<string, DemoUndoSnapshot>(),
  };
}

let demoState: DemoState = createFreshDemoState();

export function resetDemoRealizationStoreForTests(extraProjects?: ProjectRefItem[]): void {
  demoState = createFreshDemoState();
  if (extraProjects?.length) {
    const existingIds = new Set(demoState.projects.map((p) => p.id));
    for (const p of extraProjects) {
      if (!existingIds.has(p.id)) demoState.projects.push(p);
    }
  }
}

export function getDemoRealizationSnapshot() {
  return {
    projects: [...demoState.projects],
    rapItems: [...demoState.rapItems],
    realizations: [...demoState.realizations],
    parties: [...demoState.parties],
    rules: [...demoState.rules],
  };
}

function recomputePreviewAggregates(preview: RealizationBatchPreview): RealizationBatchPreview {
  const rows = preview.rows.map((row) => {
    if (row.approved) {
      return {
        ...row,
        needsCheck: false,
        needsCheckReasons: ['Sudah dicatat'],
        readyToApprove: false,
      };
    }
    const reasons: string[] = [];
    if (row.nominal <= 0) reasons.push('Nominal kosong atau tidak valid');
    if (row.nominalAmbiguous) reasons.push(`Angka singkat perlu dicek (Rp ${row.nominal.toLocaleString('id-ID')})`);
    if (row.dateMissing) reasons.push('Tanggal belum disebut');
    if (!row.projectId && row.matchStatus !== 'non_proyek_sdm' && row.matchStatus !== 'non_proyek_bisnis') {
      reasons.push('Proyek belum dipilih');
    }
    if (row.ambiguousParenthetical) reasons.push(`Keterangan kurung "${row.ambiguousParenthetical}" belum dikonfirmasi`);
    if (row.offerCreatePayable) reasons.push(`Hutang ke ${row.fundingPartyName ?? 'pihak'} belum dibuat`);
    if (row.possibleDuplicate) reasons.push('Mungkin sudah tercatat (perlu konfirmasi)');
    if (row.salaryRestricted) reasons.push('Data gaji SDM butuh izin Pemilik/Manajer');
    if (row.matchStatus === 'tanpa_rap') reasons.push('Belum ada item RAP yang cocok');
    else if (row.matchStatus === 'cocok_selisih' && row.rapDiff !== null) {
      reasons.push(`Selisih dari RAP ${row.rapDiff >= 0 ? '+' : ''}Rp ${row.rapDiff.toLocaleString('id-ID')}`);
    }

    const hardBlocked =
      row.nominal <= 0 ||
      row.dateMissing ||
      (!row.projectId && row.matchStatus !== 'non_proyek_sdm' && row.matchStatus !== 'non_proyek_bisnis') ||
      Boolean(row.ambiguousParenthetical) ||
      row.possibleDuplicate ||
      row.salaryRestricted;

    return {
      ...row,
      unitPrice: row.quantity && row.quantity > 0 && row.nominal > 0 ? Math.round(row.nominal / row.quantity) : null,
      rapDiff: row.rapPlannedTotal !== null ? row.nominal - row.rapPlannedTotal : null,
      needsCheck: reasons.length > 0,
      needsCheckReasons: reasons,
      readyToApprove: !hardBlocked,
    };
  });

  const totalNominal = rows.reduce((s, r) => s + (Number(r.nominal) || 0), 0);
  const readyRows = rows.filter((r) => r.readyToApprove && !r.approved);
  const readyTotalNominal = readyRows.reduce((s, r) => s + (Number(r.nominal) || 0), 0);
  const needsCheckCount = rows.filter((r) => r.needsCheck && !r.approved).length;
  const rapMatchedCount = rows.filter((r) => r.matchStatus === 'cocok_pas' || r.matchStatus === 'cocok_selisih').length;
  const rapMatchRatePct = rows.length > 0 ? Math.round((rapMatchedCount / rows.length) * 100) : 0;

  return {
    ...preview,
    rows,
    totalNominal,
    readyCount: readyRows.length,
    readyTotalNominal,
    needsCheckCount,
    rapMatchedCount,
    rapMatchRatePct,
  };
}

export function markRowsApprovedInPreview(
  preview: RealizationBatchPreview,
  recordedRowIds: string[],
): RealizationBatchPreview {
  const idSet = new Set(recordedRowIds);
  const rows = preview.rows.map((r) => (idSet.has(r.rowId) ? { ...r, approved: true } : r));
  return recomputePreviewAggregates({ ...preview, rows });
}

export function applyRowPatchToPreview(
  preview: RealizationBatchPreview,
  rowId: string,
  patch: Partial<{
    date: string;
    item: string;
    quantity: number | null;
    unit: string | null;
    projectId: string | null;
    projectName: string | null;
    nominal: number;
    category: RealizationCategory;
    fundingPartyName: string | null;
    fundingType: 'kas' | 'hutang_pihak';
  }>,
): { preview: RealizationBatchPreview; suggestedRule?: { pattern: string; targetValue: RealizationCategory; label: string } } {
  let suggestedRule: { pattern: string; targetValue: RealizationCategory; label: string } | undefined;
  const rows = preview.rows.map((row) => {
    if (row.rowId !== rowId) return row;
    const nextCat = patch.category ?? row.category;
    if (patch.category && patch.category !== row.category) {
      const cleanPattern = row.normalizedItem.toLowerCase().slice(0, 48).trim();
      if (cleanPattern.length >= 3) {
        suggestedRule = {
          pattern: cleanPattern,
          targetValue: nextCat,
          label: `Selalu catat "${row.normalizedItem}" sebagai ${CATEGORY_LABELS[nextCat]}?`,
        };
      }
    }
    const nextProjectId = patch.projectId !== undefined ? patch.projectId : row.projectId;
    const nextProjectName = patch.projectName !== undefined ? patch.projectName : row.projectName;
    const nextDate = patch.date !== undefined ? patch.date : row.date;
    const nextNominal = patch.nominal !== undefined ? Math.max(0, Math.round(patch.nominal)) : row.nominal;
    return {
      ...row,
      ...patch,
      date: nextDate,
      dateMissing: !nextDate,
      projectId: nextProjectId,
      projectName: nextProjectName,
      nominal: nextNominal,
      nominalAmbiguous: patch.nominal !== undefined ? false : row.nominalAmbiguous,
      category: nextCat,
    };
  });

  const updated = recomputePreviewAggregates({ ...preview, rows });
  if (suggestedRule && !updated.suggestedRules.some((r) => r.pattern === suggestedRule!.pattern)) {
    updated.suggestedRules = [
      ...updated.suggestedRules,
      {
        id: `rule-${suggestedRule.pattern.replace(/\s+/g, '-')}`,
        ruleType: 'category',
        pattern: suggestedRule.pattern,
        targetValue: suggestedRule.targetValue,
        label: suggestedRule.label,
      },
    ];
  }
  return { preview: updated, suggestedRule };
}

export function applyClarificationOptionToPreview(
  preview: RealizationBatchPreview,
  questionId: string,
  option: ClarificationOption,
  knownProjects: Array<{ id: string; name: string }>,
): RealizationBatchPreview {
  const targetSet = new Set(option.targetRowIds ?? []);
  const rows: MatchedRealizationPreviewRow[] = [...preview.rows];

  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i];
    if (targetSet.size > 0 && !targetSet.has(r.rowId)) continue;
    const p = option.patch ?? {};
    let next = { ...r };

    if (p.projectId) {
      const proj = knownProjects.find((pr) => pr.id === p.projectId);
      next.projectId = p.projectId;
      next.projectName = p.projectName ?? proj?.name ?? next.projectName;
    }
    if (p.date) {
      next.date = p.date;
      next.dateMissing = false;
    }
    if (p.category) {
      next.category = p.category;
    }
    if (p.ignoreAmbiguousParenthetical) {
      next.ambiguousParenthetical = null;
    }
    if (p.confirmDuplicate) {
      next.possibleDuplicate = false;
      next.duplicateReason = null;
    }
    if (p.createPayableParty) {
      next.fundingType = 'hutang_pihak';
      next.fundingPartyName = p.createPayableParty;
      next.offerCreatePayable = true;
    }
    if (p.treatAsSecondTransaction && r.ambiguousParenthetical) {
      const extraNumMatch = r.ambiguousParenthetical.match(/(\d+(?:[.,]\d+)?)\s*(k)?/i);
      const extraNominal = extraNumMatch
        ? Math.round(Number(extraNumMatch[1].replace(',', '.')) * (extraNumMatch[2] || Number(extraNumMatch[1]) <= 999 ? 1000 : 1))
        : 0;
      next.ambiguousParenthetical = null;
      if (extraNominal > 0) {
        rows.push({
          ...next,
          rowId: `${r.rowId}-paren`,
          item: `Catatan kurung (${r.fundingPartyName ?? 'pihak'})`,
          normalizedItem: `Catatan kurung (${r.fundingPartyName ?? 'pihak'})`,
          nominal: extraNominal,
          ambiguousParenthetical: null,
          idempotencyKey: `${r.idempotencyKey}-paren`,
        });
      }
    }
    rows[i] = next;
  }

  const remainingQuestions = preview.questions.filter((q) => q.id !== questionId);
  return recomputePreviewAggregates({ ...preview, rows, questions: remainingQuestions });
}

export async function loadRealizationContext(params: {
  orgId: string;
  demoActive: boolean;
  fallbackProjects?: ProjectRefItem[];
}): Promise<{
  projects: ProjectRefItem[];
  rapItems: RapRefItem[];
  existingRealizations: ExistingRealizationRef[];
  parties: PartyDebtRef[];
  rules: RealizationRule[];
}> {
  if (params.demoActive || params.orgId === 'demo') {
    const mergedProjects = [...demoState.projects];
    const seen = new Set(mergedProjects.map((p) => p.id));
    for (const p of params.fallbackProjects ?? []) {
      if (!seen.has(p.id)) {
        seen.add(p.id);
        mergedProjects.push(p);
      }
    }
    return {
      projects: mergedProjects,
      rapItems: [...demoState.rapItems],
      existingRealizations: [...demoState.realizations],
      parties: [...demoState.parties],
      rules: [...demoState.rules],
    };
  }

  const { data: projRows } = await supabase
    .from('planner_projects')
    .select('id, name, status')
    .eq('org_id', params.orgId)
    .is('deleted_at', null);

  const projects: ProjectRefItem[] = (projRows ?? []).map((p) => ({
    id: String(p.id),
    name: String(p.name),
    status: p.status ? String(p.status) : null,
  }));
  const projectIds = projects.map((p) => p.id);

  let rapItems: RapRefItem[] = [];
  let existingRealizations: ExistingRealizationRef[] = [];

  if (projectIds.length > 0) {
    const [rapRes, costRes] = await Promise.all([
      supabase
        .from('planner_rap_items')
        .select('id, project_id, name, type, unit, quantity, unit_price')
        .in('project_id', projectIds)
        .limit(400),
      supabase
        .from('planner_cost_realizations')
        .select('id, project_id, rap_item_id, date, description, total_amount, party_id, supplier, deleted_at, status')
        .in('project_id', projectIds)
        .is('deleted_at', null)
        .order('date', { ascending: false })
        .limit(200),
    ]);

    rapItems = (rapRes.data ?? []).map((r) => ({
      id: String(r.id),
      project_id: String(r.project_id),
      name: String(r.name),
      type: String(r.type ?? 'other'),
      unit: r.unit ? String(r.unit) : null,
      quantity: Number(r.quantity) || 0,
      unit_price: Number(r.unit_price) || 0,
    }));

    existingRealizations = (costRes.data ?? [])
      .filter((c) => c.status !== 'cancelled')
      .map((c) => ({
        id: String(c.id),
        project_id: String(c.project_id),
        rap_item_id: c.rap_item_id ? String(c.rap_item_id) : null,
        date: String(c.date),
        description: String(c.description ?? ''),
        total_amount: Number(c.total_amount) || 0,
        party_id: c.party_id ? String(c.party_id) : null,
        supplier: c.supplier ? String(c.supplier) : null,
      }));
  }

  const [partyRes, payableRes, ruleRes] = await Promise.all([
    supabase.from('planner_parties').select('id, display_name, normalized_name').eq('org_id', params.orgId).limit(100),
    supabase.from('planner_payables').select('party_id, creditor_name, amount, paid_amount').eq('org_id', params.orgId).limit(200),
    supabase
      .from('planner_realization_rules')
      .select('id, rule_type, pattern, target_value, is_active')
      .eq('org_id', params.orgId)
      .eq('is_active', true)
      .limit(100),
  ]);

  const payableByParty = new Map<string, { count: number; outstanding: number }>();
  for (const py of payableRes.data ?? []) {
    const key = String(py.party_id || py.creditor_name || '').toLowerCase();
    if (!key) continue;
    const prev = payableByParty.get(key) ?? { count: 0, outstanding: 0 };
    prev.count += 1;
    prev.outstanding += Math.max(0, (Number(py.amount) || 0) - (Number(py.paid_amount) || 0));
    payableByParty.set(key, prev);
  }

  const parties: PartyDebtRef[] = (partyRes.data ?? []).map((pt) => {
    const byId = payableByParty.get(String(pt.id).toLowerCase());
    const byName = payableByParty.get(String(pt.display_name).toLowerCase());
    const stats = byId ?? byName;
    return {
      id: String(pt.id),
      display_name: String(pt.display_name),
      normalized_name: pt.normalized_name ? String(pt.normalized_name) : null,
      payable_count: stats?.count ?? 0,
      outstanding_rupiah: stats?.outstanding ?? 0,
    };
  });

  const rules: RealizationRule[] = (ruleRes.data ?? []).map((r) => ({
    id: String(r.id),
    ruleType: r.rule_type as RealizationRule['ruleType'],
    pattern: String(r.pattern),
    targetValue: String(r.target_value),
    isActive: Boolean(r.is_active),
  }));

  return { projects, rapItems, existingRealizations, parties, rules };
}

export async function prepareRealizationPreview(params: {
  rawText: string;
  orgId: string;
  demoActive: boolean;
  viewerRole: ViewerRole;
  pageProjectId?: string | null;
  pageProjectName?: string | null;
  fallbackProjects?: ProjectRefItem[];
  todayIso?: string;
  isVoiceTranscript?: boolean;
}): Promise<{ preview: RealizationBatchPreview; projects: Array<{ id: string; name: string }> }> {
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
    pageProjectId: params.pageProjectId,
    pageProjectName: params.pageProjectName,
    todayIso,
    isVoiceTranscript: params.isVoiceTranscript,
  });

  return {
    preview,
    projects: ctx.projects.map((p) => ({ id: p.id, name: p.name })),
  };
}

export async function approveRealizationBatch(params: {
  orgId: string;
  userId: string;
  demoActive: boolean;
  preview: RealizationBatchPreview;
  mode: 'ready_only' | 'all_valid';
  ownerConfirmedIntero?: boolean;
}): Promise<{
  ok: boolean;
  duplicateBatch?: boolean;
  recordedCount: number;
  recordedTotalNominal: number;
  recordedRowIds: string[];
  pendingCount: number;
  undoGroupId: string;
  summaryText: string;
  error?: string;
}> {
  if (params.orgId === INTERO_ORG_ID && !params.ownerConfirmedIntero) {
    return {
      ok: false,
      recordedCount: 0,
      recordedTotalNominal: 0,
      recordedRowIds: [],
      pendingCount: params.preview.rows.filter((r) => !r.approved).length,
      undoGroupId: '',
      summaryText: 'Pencatatan pada org Intero hanya dapat dipicu langsung oleh pemilik di UI.',
      error: 'intero_guard',
    };
  }

  const unapprovedRows = params.preview.rows.filter((r) => !r.approved);
  const rowsToRecord = unapprovedRows.filter((r) =>
    params.mode === 'ready_only' ? r.readyToApprove : r.readyToApprove && !r.salaryRestricted,
  );
  const pendingCount = Math.max(0, unapprovedRows.length - rowsToRecord.length);

  if (rowsToRecord.length === 0) {
    return {
      ok: false,
      recordedCount: 0,
      recordedTotalNominal: 0,
      recordedRowIds: [],
      pendingCount,
      undoGroupId: '',
      summaryText: `Belum ada baris siap dicatat (${pendingCount} menunggu Anda). Lengkapi proyek atau konfirmasi baris yang perlu dicek dulu.`,
    };
  }

  const executionHash = `${params.preview.idempotencyHash}-${stableTextHash(rowsToRecord.map((r) => r.idempotencyKey).sort().join('|'))}`;
  if (inFlightBatchLocks.has(executionHash)) {
    return {
      ok: true,
      duplicateBatch: true,
      recordedCount: 0,
      recordedTotalNominal: 0,
      recordedRowIds: [],
      pendingCount,
      undoGroupId: '',
      summaryText: 'Sedang memproses persetujuan catatan ini — klik ganda dicegah.',
    };
  }

  inFlightBatchLocks.add(executionHash);
  try {
    const undoGroupId = `undo-real-${params.preview.sourceTextHash}-${Date.now()}`;
    const totalRecorded = rowsToRecord.reduce((s, r) => s + r.nominal, 0);
    const rapMatchedCount = rowsToRecord.filter((r) => Boolean(r.rapItemId)).length;

    // Demo mode: idempotensi ketat per subset baris + snapshot sebelum untuk Undo bit-for-bit
    if (params.demoActive || params.orgId === 'demo') {
      if (demoState.recordedBatchHashes.has(executionHash)) {
        return {
          ok: true,
          duplicateBatch: true,
          recordedCount: 0,
          recordedTotalNominal: 0,
          recordedRowIds: [],
          pendingCount,
          undoGroupId: '',
          summaryText: 'Catatan ini sudah pernah disetujui sebelumnya (idempoten — tidak dicatat dua kali).',
        };
      }

      demoState.undoSnapshots.set(undoGroupId, {
        realizationsBefore: demoState.realizations.map((r) => ({ ...r })),
        partiesBefore: demoState.parties.map((p) => ({ ...p })),
        recordedHash: executionHash,
      });
      demoState.recordedBatchHashes.add(executionHash);

      const createdParties = new Set<string>();
      for (const row of rowsToRecord) {
        if (row.fundingType === 'hutang_pihak' && row.fundingPartyName && row.offerCreatePayable) {
          const lower = row.fundingPartyName.toLowerCase();
          if (!createdParties.has(lower) && !demoState.parties.some((p) => p.display_name.toLowerCase() === lower)) {
            const totalForParty = rowsToRecord
              .filter((r) => r.fundingType === 'hutang_pihak' && (r.fundingPartyName ?? '').toLowerCase() === lower)
              .reduce((s, r) => s + r.nominal, 0);
            demoState.parties.push({
              id: `demo-party-${lower.replace(/\s+/g, '-')}`,
              display_name: row.fundingPartyName,
              normalized_name: lower,
              payable_count: 1,
              outstanding_rupiah: totalForParty,
            });
            createdParties.add(lower);
          }
        }

        if (row.projectId) {
          demoState.realizations.push({
            id: `demo-real-${row.idempotencyKey}`,
            project_id: row.projectId,
            rap_item_id: row.rapItemId,
            date: row.date,
            description: row.item,
            total_amount: row.nominal,
            party_id: row.fundingPartyId,
            supplier: row.fundingPartyName ?? undefined,
          });
        }
      }

      const summaryText = `Tercatat ${rowsToRecord.length} baris, Rp ${totalRecorded.toLocaleString('id-ID')}. ${pendingCount} menunggu Anda.`;
      return {
        ok: true,
        recordedCount: rowsToRecord.length,
        recordedTotalNominal: totalRecorded,
        recordedRowIds: rowsToRecord.map((r) => r.rowId),
        pendingCount,
        undoGroupId,
        summaryText,
      };
    }

    // Live mode: klaim idempotensi batch pada DB dengan INSERT status='pending' SEBELUM menulis biaya/hutang
    const { data: existingBatch } = await supabase
      .from('planner_realization_chat_batches')
      .select('id, status, row_count, total_rupiah, undo_group_id')
      .eq('org_id', params.orgId)
      .eq('idempotency_hash', executionHash)
      .maybeSingle();

    if (existingBatch && (existingBatch.status === 'recorded' || existingBatch.status === 'pending')) {
      return {
        ok: true,
        duplicateBatch: true,
        recordedCount: 0,
        recordedTotalNominal: 0,
        recordedRowIds: [],
        pendingCount,
        undoGroupId: String(existingBatch.undo_group_id ?? ''),
        summaryText: 'Catatan ini sudah pernah disetujui atau sedang diproses (tidak dicatat dua kali).',
      };
    }

    const claimHash =
      existingBatch && (existingBatch.status === 'undone' || existingBatch.status === 'cancelled')
        ? `${executionHash}-r${Date.now()}`
        : executionHash;

    const { data: claimedBatch, error: claimErr } = await supabase
      .from('planner_realization_chat_batches')
      .insert({
        org_id: params.orgId,
        idempotency_hash: claimHash,
        actor_id: params.userId,
        row_count: rowsToRecord.length,
        total_rupiah: totalRecorded,
        rap_matched_count: rapMatchedCount,
        needs_check_count: pendingCount,
        undo_group_id: undoGroupId,
        status: 'pending',
      })
      .select('id')
      .single();

    if (claimErr) {
      if (claimErr.code === '23505') {
        return {
          ok: true,
          duplicateBatch: true,
          recordedCount: 0,
          recordedTotalNominal: 0,
          recordedRowIds: [],
          pendingCount,
          undoGroupId: '',
          summaryText: 'Catatan ini sedang atau sudah diproses (idempoten).',
        };
      }
      return {
        ok: false,
        recordedCount: 0,
        recordedTotalNominal: 0,
        recordedRowIds: [],
        pendingCount,
        undoGroupId: '',
        summaryText: `Gagal mengunci batch pencatatan: ${claimErr.message}`,
        error: claimErr.message,
      };
    }

    const createdRecords: Array<{ costId: string; projectId: string }> = [];
    const createdPayableIds: string[] = [];
    const resolvedPartyByName = new Map<string, string | null>();

    try {
      for (const row of rowsToRecord) {
        let resolvedPartyId = row.fundingPartyId;
        const partyKey = (row.fundingPartyName ?? '').trim().toLowerCase();

        if (row.fundingType === 'hutang_pihak' && partyKey) {
          if (resolvedPartyByName.has(partyKey)) {
            resolvedPartyId = resolvedPartyByName.get(partyKey) ?? null;
          } else if (row.offerCreatePayable && !resolvedPartyId) {
            const groupTotalForParty = rowsToRecord
              .filter((r) => r.fundingType === 'hutang_pihak' && (r.fundingPartyName ?? '').trim().toLowerCase() === partyKey)
              .reduce((s, r) => s + r.nominal, 0);
            const py = await createPayable({
              orgId: params.orgId,
              creditorType: 'other',
              creditorName: row.fundingPartyName!,
              creditorProjectId: row.projectId ?? undefined,
              amount: groupTotalForParty > 0 ? groupTotalForParty : row.nominal,
              dueDate: row.date,
              notes: `Dari Chat AI (kelompok ${rowsToRecord.length} baris): ${row.item}`,
              createdBy: params.userId,
              withJournal: false,
            });
            createdPayableIds.push(py.id);
            resolvedPartyId = py.party_id ?? null;
            resolvedPartyByName.set(partyKey, resolvedPartyId);
          } else if (resolvedPartyId) {
            resolvedPartyByName.set(partyKey, resolvedPartyId);
          }
        }

        if (row.projectId) {
          const created = await createCostRealization({
            project_id: row.projectId,
            rap_item_id: row.rapItemId ?? undefined,
            date: row.date,
            description: row.item,
            quantity: row.quantity ?? undefined,
            unit_price: row.unitPrice ?? undefined,
            total_amount: row.nominal,
            payment_method: row.fundingType === 'hutang_pihak' ? 'hutang' : 'cash',
            supplier: row.fundingPartyName ?? undefined,
            recorded_by: params.userId,
            status: 'recorded',
          });
          if (resolvedPartyId) {
            const { error: partyLinkErr } = await supabase
              .from('planner_cost_realizations')
              .update({ party_id: resolvedPartyId })
              .eq('id', created.id);
            if (partyLinkErr) {
              throw new Error(`Gagal menautkan pihak ke realisasi: ${partyLinkErr.message}`);
            }
          }
          createdRecords.push({ costId: created.id, projectId: row.projectId });
        }
      }

      // Simpan jejak reversible & update batch menjadi 'recorded' (CHECK DB: active | undone | expired)
      const { error: revErr } = await supabase.from('planner_reversible_actions').insert({
        org_id: params.orgId,
        actor_id: params.userId,
        action_type: 'realization_chat_batch',
        entity_type: 'planner_cost_realizations',
        entity_id: undoGroupId,
        before_state: { createdRecords: [], createdPayableIds: [] },
        after_state: { createdRecords, createdPayableIds, idempotencyHash: claimHash },
        status: 'active',
      });
      if (revErr && revErr.code !== '42501') {
        throw new Error(`Gagal menyimpan jejak Undo: ${revErr.message}`);
      }

      const { error: finalizeErr } = await supabase
        .from('planner_realization_chat_batches')
        .update({
          status: 'recorded',
          created_records_json: createdRecords,
          created_payable_ids_json: createdPayableIds,
          updated_at: new Date().toISOString(),
        })
        .eq('id', claimedBatch.id);

      if (finalizeErr) {
        throw new Error(`Gagal memfinalisasi status batch: ${finalizeErr.message}`);
      }

      const summaryText = `Tercatat ${rowsToRecord.length} baris, Rp ${totalRecorded.toLocaleString('id-ID')}. ${pendingCount} menunggu Anda.`;
      return {
        ok: true,
        recordedCount: rowsToRecord.length,
        recordedTotalNominal: totalRecorded,
        recordedRowIds: rowsToRecord.map((r) => r.rowId),
        pendingCount,
        undoGroupId,
        summaryText,
      };
    } catch (err) {
      // Kompensasi otomatis bila gagal di tengah batch
      for (const rec of createdRecords) {
        await deleteCostRealization(rec.costId, rec.projectId).catch(() => {});
      }
      for (const pId of createdPayableIds) {
        await deletePayable(pId).catch(() => {});
      }
      await supabase
        .from('planner_realization_chat_batches')
        .update({ status: 'cancelled', updated_at: new Date().toISOString() })
        .eq('id', claimedBatch.id);

      const errMsg = err instanceof Error ? err.message : 'Gagal mencatat realisasi kelompok.';
      return {
        ok: false,
        recordedCount: 0,
        recordedTotalNominal: 0,
        recordedRowIds: [],
        pendingCount,
        undoGroupId: '',
        summaryText: errMsg,
        error: errMsg,
      };
    }
  } finally {
    inFlightBatchLocks.delete(executionHash);
  }
}

export async function undoRealizationBatch(params: {
  orgId: string;
  userId: string;
  demoActive: boolean;
  undoGroupId: string;
  ownerConfirmedIntero?: boolean;
}): Promise<{ ok: boolean; summaryText: string }> {
  if (!params.undoGroupId) {
    return { ok: false, summaryText: 'ID kelompok Undo tidak ditemukan.' };
  }
  if (params.orgId === INTERO_ORG_ID && !params.ownerConfirmedIntero) {
    return {
      ok: false,
      summaryText: 'Pembatalan pada org Intero hanya dapat dipicu langsung oleh pemilik di UI.',
    };
  }

  if (params.demoActive || params.orgId === 'demo') {
    const snap = demoState.undoSnapshots.get(params.undoGroupId);
    if (!snap) {
      return { ok: false, summaryText: 'Snapshot Undo tidak ditemukan.' };
    }
    demoState.realizations = snap.realizationsBefore.map((r) => ({ ...r }));
    demoState.parties = snap.partiesBefore.map((p) => ({ ...p }));
    demoState.recordedBatchHashes.delete(snap.recordedHash);
    demoState.undoSnapshots.delete(params.undoGroupId);
    return { ok: true, summaryText: 'Seluruh catatan kelompok dibatalkan; RAP & realisasi kembali seperti semula.' };
  }

  const [{ data: batch }, { data: rev }] = await Promise.all([
    supabase
      .from('planner_realization_chat_batches')
      .select('id, status, created_records_json, created_payable_ids_json')
      .eq('org_id', params.orgId)
      .eq('undo_group_id', params.undoGroupId)
      .maybeSingle(),
    supabase
      .from('planner_reversible_actions')
      .select('id, after_state, status')
      .eq('org_id', params.orgId)
      .eq('entity_id', params.undoGroupId)
      .maybeSingle(),
  ]);

  if ((batch && batch.status === 'undone') || (!batch && (!rev || rev.status === 'undone'))) {
    return { ok: false, summaryText: 'Kelompok ini sudah pernah dibatalkan atau tidak ditemukan.' };
  }

  const revAfter = (rev?.after_state ?? {}) as {
    createdRecords?: Array<{ costId: string; projectId: string }>;
    createdPayableIds?: string[];
  };
  const batchRecords = Array.isArray(batch?.created_records_json)
    ? (batch.created_records_json as Array<{ costId: string; projectId: string }>)
    : [];
  const batchPayables = Array.isArray(batch?.created_payable_ids_json)
    ? (batch.created_payable_ids_json as string[])
    : [];

  const recordsToDelete = batchRecords.length > 0 ? batchRecords : (revAfter.createdRecords ?? []);
  const payablesToDelete = batchPayables.length > 0 ? batchPayables : (revAfter.createdPayableIds ?? []);

  for (const item of recordsToDelete) {
    await deleteCostRealization(item.costId, item.projectId);
  }
  for (const pId of payablesToDelete) {
    await deletePayable(pId);
  }

  const now = new Date().toISOString();
  if (rev?.id) {
    const { error: revUpdErr } = await supabase
      .from('planner_reversible_actions')
      .update({ status: 'undone', undone_at: now, undone_by: params.userId })
      .eq('id', rev.id);
    if (revUpdErr && revUpdErr.code !== '42501') {
      throw new Error(revUpdErr.message);
    }
  }

  if (batch?.id) {
    const { error: batchUpdErr } = await supabase
      .from('planner_realization_chat_batches')
      .update({ status: 'undone', updated_at: now })
      .eq('id', batch.id);
    if (batchUpdErr) {
      throw new Error(batchUpdErr.message);
    }
  }

  return { ok: true, summaryText: 'Seluruh realisasi, hutang pihak & jurnal kelompok dibatalkan (Undo).' };
}

export async function saveApprovedRealizationRule(params: {
  orgId: string;
  userId: string;
  demoActive: boolean;
  rule: RealizationRule;
  ownerConfirmedIntero?: boolean;
}): Promise<{ ok: boolean; message: string }> {
  if (params.orgId === INTERO_ORG_ID && !params.ownerConfirmedIntero) {
    return {
      ok: false,
      message: 'Penyimpanan aturan pada org Intero hanya dapat dipicu langsung oleh pemilik di UI.',
    };
  }
  if (params.demoActive || params.orgId === 'demo') {
    const exists = demoState.rules.some(
      (r) => r.ruleType === params.rule.ruleType && r.pattern.toLowerCase() === params.rule.pattern.toLowerCase(),
    );
    if (!exists) {
      demoState.rules.push({ ...params.rule, isActive: true });
    }
    return { ok: true, message: `Aturan baru disimpan: "${params.rule.pattern}" → ${params.rule.targetValue}.` };
  }

  const { error } = await supabase.from('planner_realization_rules').upsert(
    {
      org_id: params.orgId,
      rule_type: params.rule.ruleType,
      pattern: params.rule.pattern.trim().toLowerCase(),
      target_value: params.rule.targetValue,
      approved_by: params.userId,
      approved_at: new Date().toISOString(),
      is_active: true,
    },
    { onConflict: 'org_id,rule_type,pattern' },
  );

  if (error) {
    return { ok: false, message: `Gagal menyimpan aturan: ${error.message}` };
  }
  return { ok: true, message: `Aturan baru aktif: "${params.rule.pattern}" → ${params.rule.targetValue}.` };
}

export async function loadRealizationAdminStats(orgId?: string): Promise<{
  totalBatches: number;
  totalRowsRecorded: number;
  rapMatchRatePct: number;
  needsCheckCount: number;
}> {
  if (!orgId || orgId === 'demo') {
    return {
      totalBatches: demoState.recordedBatchHashes.size,
      totalRowsRecorded: demoState.realizations.length,
      rapMatchRatePct: 0,
      needsCheckCount: 0,
    };
  }
  const { data } = await supabase
    .from('planner_realization_chat_batches')
    .select('row_count, rap_matched_count, needs_check_count, status')
    .eq('org_id', orgId)
    .eq('status', 'recorded')
    .limit(200);

  const rows = data ?? [];
  const totalRowsRecorded = rows.reduce((s, r) => s + (Number(r.row_count) || 0), 0);
  const rapMatched = rows.reduce((s, r) => s + (Number(r.rap_matched_count) || 0), 0);
  const needsCheckCount = rows.reduce((s, r) => s + (Number(r.needs_check_count) || 0), 0);
  return {
    totalBatches: rows.length,
    totalRowsRecorded,
    rapMatchRatePct: totalRowsRecorded > 0 ? Math.round((rapMatched / totalRowsRecorded) * 100) : 0,
    needsCheckCount,
  };
}
