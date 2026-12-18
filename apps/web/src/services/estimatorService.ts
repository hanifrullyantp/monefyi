import { supabase } from '../lib/supabase';
import { buildStatusUpdatePayload, isStatusTransitionAllowed, normalizeEstimationStatus } from '../lib/estimationStatus';
import {
  billingConfigFromOrgDefaults,
  billingConfigToDb,
  emptyBillingConfig,
  normalizeBillingConfig,
} from '../lib/estimationBillingConfig';
import { calcEstimationSummary, countedEstimationItems, normalizeEstimationItem, summaryOptsFromDraft } from '../lib/estimatorCalc';
import { nextEstimationCode } from '../lib/estimatorFormat';

export const ESTIMATION_UPDATED_EVENT = 'froyek:estimation-updated';

function emitEstimationUpdated(estimationId: string): void {
  if (typeof window === 'undefined' || !estimationId) return;
  window.dispatchEvent(
    new CustomEvent(ESTIMATION_UPDATED_EVENT, { detail: { estimationId } }),
  );
}
import { emptyImageDrafts, hydrateImageDrafts, imagesToDbFields } from './estimationImageService';
import { normalizePdfTemplate } from '../types/estimator';
import type {
  BillingMilestoneConfig,
  Estimation,
  EstimationFormDraft,
  EstimationItem,
  EstimationItemDraft,
  EstimationStatus,
} from '../types/estimator';

function mapItemsToDb(
  estimationId: string,
  items: EstimationItemDraft[],
) {
  return items
    .filter(i => i.name.trim())
    .map((item, idx) => {
      const normalized = normalizeEstimationItem(item);
      return {
        estimation_id: estimationId,
        pricelist_item_id: normalized.pricelist_item_id || null,
        name: normalized.name.trim(),
        category: normalized.category || null,
        unit: normalized.unit || 'pcs',
        qty: normalized.qty,
        hpp_per_unit: normalized.hpp_per_unit,
        margin_pct: normalized.margin_pct,
        selling_price_per_unit: normalized.selling_price_per_unit,
        item_discount_pct: normalized.item_discount_pct ?? 0,
        item_discount_amount: normalized.item_discount_amount ?? 0,
        is_bonus: normalized.is_bonus ?? false,
        included: normalized.included !== false,
        total_hpp: normalized.total_hpp,
        total_selling: normalized.total_selling,
        total_profit: normalized.total_profit,
        sort_order: idx,
        notes: normalized.notes || null,
      };
    });
}

function summaryToHeader(
  draft: EstimationFormDraft,
  items: EstimationItemDraft[],
) {
  const s = calcEstimationSummary(
    countedEstimationItems(items),
    draft.overhead_pct,
    draft.discount_pct,
    draft.tax_pct,
    summaryOptsFromDraft(draft),
  );
  return {
    subtotal_hpp: s.subtotalHpp,
    total_selling_price: s.grandTotal,
    total_profit: s.totalProfit,
    margin_pct: s.avgMarginPct,
  };
}

function isOrgCodeDuplicateError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return (
    error.code === '23505'
    || String(error.message || '').includes('planner_estimations_org_code_unique')
  );
}

export async function generateEstimationCode(orgId: string): Promise<string> {
  const { data, error } = await supabase
    .from('planner_estimations')
    .select('code')
    .eq('org_id', orgId);
  if (error) throw new Error(error.message);
  return nextEstimationCode((data || []).map(r => r.code as string));
}

export async function loadEstimations(
  orgId: string,
  opts?: { status?: EstimationStatus; search?: string; includeArchived?: boolean },
): Promise<Estimation[]> {
  let q = supabase
    .from('planner_estimations')
    .select('*')
    .eq('org_id', orgId);

  // Default: sembunyikan yang sudah di-soft delete (deleted_at IS NULL)
  if (!opts?.includeArchived) {
    q = q.is('deleted_at', null);
  }

  q = q.order('updated_at', { ascending: false });

  if (opts?.status) q = q.eq('status', opts.status);

  const { data, error } = await q;
  if (error) {
    // Graceful fallback jika kolom deleted_at belum ada di schema database
    if (error.message.includes('deleted_at') || error.code === '42703') {
      let retryQ = supabase
        .from('planner_estimations')
        .select('*')
        .eq('org_id', orgId)
        .order('updated_at', { ascending: false });
      if (opts?.status) retryQ = retryQ.eq('status', opts.status);
      const { data: retryData, error: retryErr } = await retryQ;
      if (retryErr) throw new Error(retryErr.message);
      return processEstimationRows(retryData, opts?.search);
    }
    throw new Error(error.message);
  }

  return processEstimationRows(data, opts?.search);
}

function processEstimationRows(data: any[] | null, search?: string): Estimation[] {
  let rows = (data || []).map(row => ({
    ...(row as Estimation),
    status: normalizeEstimationStatus((row as Estimation).status),
    sort_order: Number((row as any).sort_order ?? 0),
  }));

  // Sanitasi orphaning: jika status 'converted' namun tidak ada converted_project_id atau project_id,
  // ubah status tampilannya ke 'selesai' agar user dapat mengubah status atau me-launch ulang.
  rows = rows.map(r => {
    if (r.status === 'converted' && !r.converted_project_id && !r.project_id) {
      return { ...r, status: 'selesai' as EstimationStatus };
    }
    return r;
  });

  const cleanSearch = search?.toLowerCase().trim();
  if (cleanSearch) {
    rows = rows.filter(
      e =>
        e.code.toLowerCase().includes(cleanSearch) ||
        e.title.toLowerCase().includes(cleanSearch) ||
        (e.customer_name || '').toLowerCase().includes(cleanSearch),
    );
  }
  return rows;
}

export async function countLifetimeEstimations(orgId: string): Promise<number> {
  const { data, error } = await supabase
    .from('planner_estimation_usage')
    .select('created_count')
    .eq('org_id', orgId)
    .maybeSingle();
  if (error) {
    if (error.code === '42P01' || error.message.includes('does not exist')) {
      const { count, error: countError } = await supabase
        .from('planner_estimations')
        .select('id', { count: 'exact', head: true })
        .eq('org_id', orgId);
      if (countError) throw new Error(countError.message);
      return count ?? 0;
    }
    throw new Error(error.message);
  }
  return Number(data?.created_count ?? 0);
}

export async function countEstimationsInLast30Days(orgId: string): Promise<{
  count: number;
  totalAmount: number;
}> {
  const since = new Date();
  since.setDate(since.getDate() - 30);

  const { data, error } = await supabase
    .from('planner_estimations')
    .select('total_selling_price, created_at')
    .eq('org_id', orgId)
    .gte('created_at', since.toISOString());

  if (error) throw new Error(error.message);

  const rows = data || [];
  const totalAmount = rows.reduce(
    (sum, row) => sum + Number(row.total_selling_price || 0),
    0,
  );
  return { count: rows.length, totalAmount };
}

export async function loadEstimation(id: string): Promise<Estimation | null> {
  const { data: est, error } = await supabase
    .from('planner_estimations')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!est) return null;

  const { data: items, error: itemsErr } = await supabase
    .from('planner_estimation_items')
    .select('*')
    .eq('estimation_id', id)
    .order('sort_order', { ascending: true });
  if (itemsErr) throw new Error(itemsErr.message);

  return {
    ...(est as Estimation),
    status: normalizeEstimationStatus((est as Estimation).status),
    items: (items || []) as EstimationItem[],
  };
}

export async function createEstimation(
  orgId: string,
  userId: string,
  draft: EstimationFormDraft,
): Promise<Estimation> {
  const items = draft.items.filter(i => i.name.trim());
  const header = summaryToHeader(draft, items);

  let codeToUse = draft.code;
  let est: Estimation | null = null;
  let lastError: { code?: string; message: string } | null = null;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const { data, error } = await supabase
      .from('planner_estimations')
      .insert({
        org_id: orgId,
        code: codeToUse,
        title: draft.title,
        customer_name: draft.customer_name || null,
        customer_phone: draft.customer_phone || null,
        customer_address: draft.customer_address || null,
        project_id: draft.project_id,
        overhead_pct: draft.overhead_pct,
        discount_pct: draft.discount_pct,
        discount_amount: draft.discount_amount,
        adjustments: draft.adjustments.filter(a => a.label.trim() && a.amount > 0),
        tax_pct: draft.tax_pct,
        notes: draft.notes || null,
        terms_conditions: draft.terms_conditions || null,
        validity_days: draft.validity_days,
        status: draft.status,
        pdf_template: normalizePdfTemplate(draft.pdf_template),
        pdf_invoice_template: normalizePdfTemplate(draft.pdf_invoice_template),
        pdf_primary_color: draft.pdf_primary_color || null,
        pdf_secondary_color: draft.pdf_secondary_color || null,
        billing_config: draft.billing_config?.milestones ? billingConfigToDb(draft.billing_config) : null,
        created_by: userId,
        ...imagesToDbFields(draft.images),
        ...header,
      })
      .select()
      .single();

    if (!error && data) {
      est = data as Estimation;
      lastError = null;
      break;
    }

    lastError = error;
    if (!isOrgCodeDuplicateError(error)) {
      throw new Error(error?.message || 'Gagal menyimpan estimasi');
    }

    codeToUse = await generateEstimationCode(orgId);
  }

  if (!est) {
    throw new Error(lastError?.message || 'Gagal menyimpan estimasi');
  }

  const estimationId = (est as Estimation).id;
  const dbItems = mapItemsToDb(estimationId, items);
  if (dbItems.length) {
    const { error: itemsErr } = await supabase.from('planner_estimation_items').insert(dbItems);
    if (itemsErr) throw new Error(itemsErr.message);
  }

  const created = (await loadEstimation(estimationId)) as Estimation;
  emitEstimationUpdated(estimationId);
  return created;
}

const updateLocks = new Map<string, Promise<Estimation>>();

export async function updateEstimation(
  id: string,
  draft: EstimationFormDraft,
): Promise<Estimation> {
  const prev = updateLocks.get(id) ?? Promise.resolve(null as unknown as Estimation);
  const next = prev.catch(() => null as unknown as Estimation).then(() => performUpdateEstimation(id, draft));
  updateLocks.set(id, next);
  try {
    return await next;
  } finally {
    if (updateLocks.get(id) === next) {
      updateLocks.delete(id);
    }
  }
}

async function performUpdateEstimation(
  id: string,
  draft: EstimationFormDraft,
): Promise<Estimation> {
  const existing = await loadEstimation(id);
  if (!existing) throw new Error('Estimasi tidak ditemukan');

  const items = draft.items.filter(i => i.name.trim());
  const header = summaryToHeader(draft, items);

  const basePayload = {
    title: draft.title,
    customer_name: draft.customer_name || null,
    customer_phone: draft.customer_phone || null,
    customer_address: draft.customer_address || null,
    project_id: draft.project_id,
    overhead_pct: draft.overhead_pct,
    discount_pct: draft.discount_pct,
    discount_amount: draft.discount_amount,
    adjustments: draft.adjustments.filter(a => a.label.trim() && a.amount > 0),
    tax_pct: draft.tax_pct,
    notes: draft.notes || null,
    terms_conditions: draft.terms_conditions || null,
    validity_days: draft.validity_days,
    status: draft.status,
    pdf_template: normalizePdfTemplate(draft.pdf_template),
    pdf_invoice_template: normalizePdfTemplate(draft.pdf_invoice_template),
    pdf_primary_color: draft.pdf_primary_color || null,
    pdf_secondary_color: draft.pdf_secondary_color || null,
    billing_config: draft.billing_config?.milestones ? billingConfigToDb(draft.billing_config) : null,
    updated_at: new Date().toISOString(),
    ...imagesToDbFields(draft.images),
    ...header,
  };

  let { error } = await supabase
    .from('planner_estimations')
    .update({
      ...basePayload,
      code: draft.code,
    })
    .eq('id', id);

  if (isOrgCodeDuplicateError(error)) {
    const fallbackCode = existing.code && existing.code !== draft.code
      ? existing.code
      : await generateEstimationCode(existing.org_id);
    const retry = await supabase
      .from('planner_estimations')
      .update({
        ...basePayload,
        code: fallbackCode,
      })
      .eq('id', id);
    error = retry.error;
  }

  if (error) throw new Error(error.message);

  const { error: delErr } = await supabase
    .from('planner_estimation_items')
    .delete()
    .eq('estimation_id', id);
  if (delErr) throw new Error(delErr.message);

  const dbItems = mapItemsToDb(id, items);
  if (dbItems.length) {
    const { error: insErr } = await supabase.from('planner_estimation_items').insert(dbItems);
    if (insErr) throw new Error(insErr.message);
  }

  // ─── SINKRONISASI KE HARGA PROJECT (CONTRACT VALUE) ───
  // Jika estimasi terhubung dengan project, perbarui harga project (contract_value) secara otomatis
  const linkedProjectId = draft.project_id || existing.converted_project_id || existing.project_id;
  const newContractValue = Number(header.total_selling_price) || 0;

  try {
    const query = supabase
      .from('planner_projects')
      .select('id, settings, total_budget')
      .is('deleted_at', null);

    if (linkedProjectId) {
      query.or(`id.eq.${linkedProjectId},source_estimation_id.eq.${id}`);
    } else {
      query.eq('source_estimation_id', id);
    }

    const { data: linkedProjects } = await query;

    if (linkedProjects && linkedProjects.length > 0) {
      for (const proj of linkedProjects) {
        const currentSettings = typeof proj.settings === 'object' && proj.settings !== null ? proj.settings : {};
        const updatedSettings = {
          ...currentSettings,
          contract_value: newContractValue,
        };

        await supabase
          .from('planner_projects')
          .update({
            settings: updatedSettings,
            updated_at: new Date().toISOString(),
          })
          .eq('id', proj.id);

        // Update state in-memory AppStore agar UI Project Detail dan Project List langsung update seketika
        if (typeof window !== 'undefined') {
          try {
            const { useAppStore } = await import('../store/appStore');
            useAppStore.getState().updateProject(proj.id, {
              contract_value: newContractValue,
            });
          } catch {
            // non-blocking
          }
        }
      }
    }
  } catch (syncErr) {
    console.error('Gagal sinkronisasi harga estimasi ke project:', syncErr);
  }

  const updated = (await loadEstimation(id)) as Estimation;
  emitEstimationUpdated(id);
  return updated;
}

export async function appendItemsToEstimation(
  estimationId: string,
  newItems: EstimationItemDraft[],
): Promise<{
  updated: Estimation;
  previousItems: EstimationItemDraft[];
  addedCount: number;
}> {
  const existing = await loadEstimation(estimationId);
  if (!existing) throw new Error('Estimasi tujuan tidak ditemukan.');

  const formDraft = await estimationToFormDraft(existing);
  const previousItems = formDraft.items.map((it) => ({ ...it }));
  const validNew = newItems.filter((i) => i.name.trim());
  const appended = validNew.map((it, idx) =>
    normalizeEstimationItem({
      ...it,
      id: undefined,
      sort_order: previousItems.length + idx,
    }),
  );

  const updated = await updateEstimation(estimationId, {
    ...formDraft,
    items: [...previousItems, ...appended],
  });
  return { updated, previousItems, addedCount: appended.length };
}

export async function restoreEstimationItemsSnapshot(
  estimationId: string,
  previousItems: EstimationItemDraft[],
): Promise<Estimation> {
  const existing = await loadEstimation(estimationId);
  if (!existing) throw new Error('Estimasi tujuan tidak ditemukan.');
  const formDraft = await estimationToFormDraft(existing);
  return updateEstimation(estimationId, {
    ...formDraft,
    items: previousItems.map((it, idx) =>
      normalizeEstimationItem({
        ...it,
        sort_order: idx,
      }),
    ),
  });
}

export async function deleteEstimation(id: string, userId?: string): Promise<void> {
  const now = new Date();
  const purgeAt = new Date();
  purgeAt.setDate(purgeAt.getDate() + 30);

  // Soft-delete ke arsip 30 hari
  const updatePayload: Record<string, unknown> = {
    deleted_at: now.toISOString(),
    archive_purge_at: purgeAt.toISOString(),
    status: 'rejected',
    updated_at: now.toISOString(),
  };
  if (userId) {
    updatePayload.deleted_by = userId;
  }

  const { error } = await supabase
    .from('planner_estimations')
    .update(updatePayload)
    .eq('id', id);

  if (error) {
    // Jika kolom deleted_at belum ada di DB, fallback ke status rejected / hard delete jika perlu
    if (error.message.includes('deleted_at') || error.code === '42703') {
      const { error: fallbackErr } = await supabase
        .from('planner_estimations')
        .update({ status: 'rejected', updated_at: now.toISOString() })
        .eq('id', id);
      if (fallbackErr) throw new Error(fallbackErr.message);
      emitEstimationUpdated(id);
      return;
    }
    throw new Error(error.message);
  }
  emitEstimationUpdated(id);
}

/** Hard delete langsung (misal saat purge permanen setelah 30 hari atau pembersihan) */
export async function hardDeleteEstimation(id: string): Promise<void> {
  const { error } = await supabase.from('planner_estimations').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

/** Pulihkan estimasi yang diarsipkan */
export async function restoreArchivedEstimation(id: string): Promise<Estimation> {
  const now = new Date().toISOString();
  const { error } = await supabase
    .from('planner_estimations')
    .update({
      deleted_at: null,
      deleted_by: null,
      archive_purge_at: null,
      status: 'wa',
      updated_at: now,
    })
    .eq('id', id);

  if (error) throw new Error(error.message);
  return (await loadEstimation(id)) as Estimation;
}

/** Simpan urutan drag & drop kartu estimasi */
export async function updateEstimationOrder(
  items: Array<{ id: string; sort_order: number }>,
): Promise<void> {
  if (!items.length) return;
  try {
    const promises = items.map(item =>
      supabase
        .from('planner_estimations')
        .update({ sort_order: item.sort_order })
        .eq('id', item.id),
    );
    await Promise.all(promises);
  } catch (err) {
    console.error('Peringatan: Gagal memperbarui urutan estimasi:', err);
  }
}

export async function updateEstimationStatus(
  id: string,
  newStatus: EstimationStatus,
): Promise<Estimation> {
  const current = await loadEstimation(id);
  if (!current) throw new Error('Estimasi tidak ditemukan');
  let fromStatus = normalizeEstimationStatus(current.status);

  // Jika status estimasi tercatat 'converted', cek apakah proyek yang dituju masih ada & belum dihapus
  if (fromStatus === 'converted') {
    const targetProjId = current.converted_project_id || current.project_id;
    if (targetProjId) {
      const { data: projRow } = await supabase
        .from('planner_projects')
        .select('id, deleted_at')
        .eq('id', targetProjId)
        .maybeSingle();

      // Jika proyek tidak ditemukan sama sekali atau sudah terhapus/diarsipkan
      if (!projRow || projRow.deleted_at !== null) {
        // Otomatis bebaskan estimasi dari status converted agar user bisa mengubah status atau launch ulang!
        await supabase
          .from('planner_estimations')
          .update({
            converted_project_id: null,
            project_id: null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', id);
        fromStatus = 'selesai';
      } else {
        throw new Error('Estimasi sudah menjadi proyek aktif');
      }
    } else {
      // Tidak ada target project id sama sekali
      fromStatus = 'selesai';
    }
  }

  const toStatus = normalizeEstimationStatus(newStatus);
  if (!isStatusTransitionAllowed(fromStatus, toStatus)) {
    throw new Error('Transisi status tidak valid');
  }

  const payload = buildStatusUpdatePayload(fromStatus, toStatus);
  // Pastikan membersihkan kaitan proyek jika berpindah status dari converted
  if (current.status === 'converted' && toStatus !== 'converted') {
    payload.converted_project_id = null;
    payload.project_id = null;
  }

  const { error } = await supabase
    .from('planner_estimations')
    .update(payload)
    .eq('id', id);
  if (error) throw new Error(error.message);

  return (await loadEstimation(id)) as Estimation;
}

export async function unlinkEstimationProject(id: string): Promise<Estimation> {
  const now = new Date().toISOString();
  const { error } = await supabase
    .from('planner_estimations')
    .update({
      project_id: null,
      converted_project_id: null,
      status: 'disetujui',
      updated_at: now,
    })
    .eq('id', id);
  if (error) throw new Error(error.message);
  return (await loadEstimation(id)) as Estimation;
}

export async function duplicateEstimation(
  id: string,
  orgId: string,
  userId: string,
): Promise<Estimation> {
  const source = await loadEstimation(id);
  if (!source) throw new Error('Estimasi tidak ditemukan');

  const code = await generateEstimationCode(orgId);
  const draft: EstimationFormDraft = {
    code,
    title: `${source.title} (salinan)`,
    customer_name: source.customer_name || '',
    customer_phone: source.customer_phone || '',
    customer_address: source.customer_address || '',
    project_id: source.project_id,
    overhead_pct: Number(source.overhead_pct),
    margin_pct: Number(source.margin_pct),
    discount_pct: Number(source.discount_pct),
    discount_amount: Number(source.discount_amount ?? 0),
    adjustments: Array.isArray(source.adjustments) ? source.adjustments : [],
    tax_pct: Number(source.tax_pct),
    notes: source.notes || '',
    terms_conditions: source.terms_conditions || '',
    validity_days: source.validity_days,
    status: 'wa',
    pdf_template: normalizePdfTemplate(source.pdf_template),
    pdf_invoice_template: normalizePdfTemplate(source.pdf_invoice_template || source.pdf_template),
    pdf_primary_color: source.pdf_primary_color || '#059669',
    pdf_secondary_color: source.pdf_secondary_color || '#1e293b',
    pdf_show_images: true,
    pdf_show_bank: true,
    pdf_show_signature: true,
    pdf_show_logo: true,
    pdf_show_stamp: true,
    pdf_show_footer: true,
    images: emptyImageDrafts(),
    billing_config: {
      ...normalizeBillingConfig(source.billing_config),
      payments: [],
    },
    items: (source.items || []).map((item, idx) => ({
      pricelist_item_id: item.pricelist_item_id,
      name: item.name,
      category: item.category || 'material',
      unit: item.unit,
      qty: Number(item.qty),
      hpp_per_unit: Number(item.hpp_per_unit),
      margin_pct: Number(item.margin_pct),
      selling_price_per_unit: Number(item.selling_price_per_unit),
      item_discount_pct: Number(item.item_discount_pct ?? 0),
      item_discount_amount: Number(item.item_discount_amount ?? 0),
      is_bonus: Boolean(item.is_bonus),
      included: item.included !== false,
      total_hpp: Number(item.total_hpp),
      total_selling: Number(item.total_selling),
      total_profit: Number(item.total_profit),
      sort_order: idx,
      notes: item.notes || '',
    })),
  };
  return createEstimation(orgId, userId, draft);
}

export async function estimationToFormDraft(est: Estimation): Promise<EstimationFormDraft> {
  const images = await hydrateImageDrafts(est);
  return {
    code: est.code,
    title: est.title,
    customer_name: est.customer_name || '',
    customer_phone: est.customer_phone || '',
    customer_address: est.customer_address || '',
    project_id: est.project_id,
    overhead_pct: Number(est.overhead_pct),
    margin_pct: Number(est.margin_pct),
    discount_pct: Number(est.discount_pct),
    discount_amount: Number(est.discount_amount ?? 0),
    adjustments: Array.isArray(est.adjustments) ? est.adjustments : [],
    tax_pct: Number(est.tax_pct),
    notes: est.notes || '',
    terms_conditions: est.terms_conditions || '',
    validity_days: est.validity_days,
    status: est.status,
    pdf_template: normalizePdfTemplate(est.pdf_template),
    pdf_invoice_template: normalizePdfTemplate(est.pdf_invoice_template || est.pdf_template),
    pdf_primary_color: est.pdf_primary_color || '#059669',
    pdf_secondary_color: est.pdf_secondary_color || '#1e293b',
    pdf_show_images: true,
    pdf_show_bank: true,
    pdf_show_signature: true,
    pdf_show_logo: true,
    pdf_show_stamp: true,
    pdf_show_footer: true,
    images,
    billing_config: normalizeBillingConfig(est.billing_config),
    items: (est.items || []).map(item =>
      normalizeEstimationItem({
        id: item.id,
        pricelist_item_id: item.pricelist_item_id,
        name: item.name,
        category: item.category || 'material',
        unit: item.unit,
        qty: Number(item.qty),
        hpp_per_unit: Number(item.hpp_per_unit),
        margin_pct: Number(item.margin_pct),
        selling_price_per_unit: Number(item.selling_price_per_unit),
        item_discount_pct: Number(item.item_discount_pct ?? 0),
        item_discount_amount: Number(item.item_discount_amount ?? 0),
        is_bonus: Boolean(item.is_bonus),
        included: item.included !== false,
        total_hpp: Number(item.total_hpp),
        total_selling: Number(item.total_selling),
        total_profit: Number(item.total_profit),
        sort_order: item.sort_order,
        notes: item.notes || '',
      }),
    ),
  };
}

export function newEstimationDraft(
  code: string,
  defaultDpPct = 50,
  defaultMilestones?: BillingMilestoneConfig[] | null,
): EstimationFormDraft {
  const billing_config = billingConfigFromOrgDefaults(defaultMilestones, defaultDpPct);
  return {
    code,
    title: '',
    customer_name: '',
    customer_phone: '',
    customer_address: '',
    project_id: null,
    overhead_pct: 0,
    margin_pct: 20,
    discount_pct: 0,
    discount_amount: 0,
    adjustments: [],
    tax_pct: 0,
    notes: '',
    terms_conditions: '',
    validity_days: 14,
    status: 'wa',
    pdf_template: 'modern',
    pdf_invoice_template: 'modern',
    pdf_primary_color: '#059669',
    pdf_secondary_color: '#1e293b',
    pdf_show_images: true,
    pdf_show_bank: true,
    pdf_show_signature: true,
    pdf_show_logo: true,
    pdf_show_stamp: true,
    pdf_show_footer: true,
    images: emptyImageDrafts(),
    billing_config,
    items: [],
  };
}
