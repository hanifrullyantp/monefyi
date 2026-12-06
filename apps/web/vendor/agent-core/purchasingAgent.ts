import { toRupiah } from '../../packages/domain/src/journal.ts';
import {
  decideActionStatus,
  type ActionRisk,
  type ActionStatus,
  type Autonomy,
} from './runtime.ts';

function uniqueRefs(refs: Array<string | null | undefined>): string[] {
  return Array.from(new Set(refs.filter((r): r is string => Boolean(r && r.trim()))));
}

export interface PurchasingRapItemRef {
  id: string;
  projectId: string;
  name: string;
  unit: string;
  quantity: number;
  unitPrice: number;
}

export interface PurchasingInventoryRef {
  id: string;
  orgId: string;
  name: string;
  unit: string;
  qty: number;
  minStock: number;
  unitCost: number;
}

export interface EvaluatePrAgainstRapInput {
  orgId: string;
  prId: string;
  projectId: string;
  itemName: string;
  unit: string;
  requestedQty: number;
  estimatedUnitPrice?: number | null;
  rapItem?: PurchasingRapItemRef | null;
  inventoryItem?: PurchasingInventoryRef | null;
}

export interface EvaluatePrAgainstRapResult {
  ok: true;
  prId: string;
  rapCoverageStatus: 'within_rap' | 'over_rap' | 'unmapped_rap';
  stockCoverageStatus: 'sufficient_stock' | 'partial_stock' | 'need_purchase';
  requestedQty: number;
  usableFreeStockQty: number;
  recommendedPurchaseQty: number;
  rapBudgetRupiah: number | null;
  estimatedTotalRupiah: number | null;
  varianceVsRapRupiah: number | null;
  notes: string[];
  evidenceRefs: string[];
}

/** Evaluasi PR terhadap anggaran RAP item dan stok gudang eksisting tanpa mengarang budget. */
export function evaluatePurchaseRequisitionAgainstRap(
  input: EvaluatePrAgainstRapInput,
): EvaluatePrAgainstRapResult {
  const notes: string[] = [];
  const evidenceRefs = uniqueRefs([
    `planner_purchase_requisitions:${input.prId}`,
    `planner_projects:${input.projectId}`,
    input.rapItem ? `planner_rap_items:${input.rapItem.id}` : null,
    input.inventoryItem ? `planner_inventory_items:${input.inventoryItem.id}` : null,
  ]);

  const requestedQty = Math.max(0, Number(input.requestedQty) || 0);
  const availableAboveMin = input.inventoryItem
    ? Math.max(0, Number(input.inventoryItem.qty) - Math.max(0, Number(input.inventoryItem.minStock)))
    : 0;

  let stockCoverageStatus: EvaluatePrAgainstRapResult['stockCoverageStatus'] = 'need_purchase';
  let recommendedPurchaseQty = requestedQty;

  if (availableAboveMin >= requestedQty && requestedQty > 0) {
    stockCoverageStatus = 'sufficient_stock';
    recommendedPurchaseQty = 0;
    notes.push(
      `Stok gudang tersedia (${availableAboveMin} ${input.unit} di atas min_stock) mencukupi kebutuhan PR.`,
    );
  } else if (availableAboveMin > 0) {
    stockCoverageStatus = 'partial_stock';
    recommendedPurchaseQty = Math.max(0, requestedQty - availableAboveMin);
    notes.push(
      `Stok gudang menutup ${availableAboveMin} ${input.unit}; cukup beli selisih ${recommendedPurchaseQty} ${input.unit}.`,
    );
  }

  const rapBudgetRupiah = input.rapItem
    ? toRupiah(input.rapItem.quantity * input.rapItem.unitPrice)
    : null;
  const effectiveUnitPrice =
    input.estimatedUnitPrice != null && Number.isFinite(input.estimatedUnitPrice)
      ? input.estimatedUnitPrice
      : input.rapItem?.unitPrice ?? null;
  const estimatedTotalRupiah =
    effectiveUnitPrice != null ? toRupiah(requestedQty * effectiveUnitPrice) : null;

  let rapCoverageStatus: EvaluatePrAgainstRapResult['rapCoverageStatus'] = 'unmapped_rap';
  let varianceVsRapRupiah: number | null = null;

  if (rapBudgetRupiah == null) {
    notes.push('Item belum tertaut ke baris RAP; agen dilarang mengarang plafon RAP.');
  } else if (estimatedTotalRupiah != null) {
    varianceVsRapRupiah = estimatedTotalRupiah - rapBudgetRupiah;
    rapCoverageStatus = varianceVsRapRupiah <= 0 ? 'within_rap' : 'over_rap';
    if (rapCoverageStatus === 'over_rap') {
      notes.push(`Estimasi PR melebihi RAP sebesar Rp ${varianceVsRapRupiah.toLocaleString('id-ID')}.`);
    }
  }

  return {
    ok: true,
    prId: input.prId,
    rapCoverageStatus,
    stockCoverageStatus,
    requestedQty,
    usableFreeStockQty: availableAboveMin,
    recommendedPurchaseQty,
    rapBudgetRupiah,
    estimatedTotalRupiah,
    varianceVsRapRupiah,
    notes,
    evidenceRefs,
  };
}

export interface VendorQuoteInput {
  id: string;
  orgId: string;
  prId: string;
  vendorPartyId?: string | null;
  vendorName: string;
  unitPrice: number;
  quotedQty: number;
  leadTimeDays?: number | null;
}

export interface RankedVendorQuote extends VendorQuoteInput {
  totalPriceRupiah: number;
  withinRap: boolean | null;
  varianceVsRapRupiah: number | null;
  isNewVendor: boolean;
}

export type CompareVendorQuotesResult =
  | {
      ok: false;
      status: 'perlu_data';
      reason: string;
      evidenceRefs: string[];
    }
  | {
      ok: true;
      status: 'ranked';
      recommendedQuote: RankedVendorQuote;
      rankedQuotes: RankedVendorQuote[];
      savingsVsHighestRupiah: number;
      evidenceRefs: string[];
    };

/** Merangking penawaran vendor berdasarkan harga total & lead time terhadap RAP. */
export function compareVendorQuotes(input: {
  orgId: string;
  prId: string;
  quotes: VendorQuoteInput[];
  rapBudgetRupiah?: number | null;
}): CompareVendorQuotesResult {
  const scopedQuotes = input.quotes.filter((q) => q.orgId === input.orgId && q.prId === input.prId);
  const evidenceRefs = uniqueRefs([
    `planner_purchase_requisitions:${input.prId}`,
    ...scopedQuotes.map((q) => `planner_vendor_quotes:${q.id}`),
  ]);

  if (scopedQuotes.length === 0) {
    return {
      ok: false,
      status: 'perlu_data',
      reason: 'Belum ada penawaran vendor pada PR ini; minta minimal 1 penawaran terlebih dahulu.',
      evidenceRefs,
    };
  }

  const rankedQuotes: RankedVendorQuote[] = scopedQuotes
    .map((q) => {
      const totalPriceRupiah = toRupiah(q.unitPrice * q.quotedQty);
      const variance =
        input.rapBudgetRupiah != null ? totalPriceRupiah - toRupiah(input.rapBudgetRupiah) : null;
      return {
        ...q,
        totalPriceRupiah,
        withinRap: variance != null ? variance <= 0 : null,
        varianceVsRapRupiah: variance,
        isNewVendor: !q.vendorPartyId,
      };
    })
    .sort((a, b) => {
      if (a.totalPriceRupiah !== b.totalPriceRupiah) {
        return a.totalPriceRupiah - b.totalPriceRupiah;
      }
      const leadA = a.leadTimeDays ?? Number.MAX_SAFE_INTEGER;
      const leadB = b.leadTimeDays ?? Number.MAX_SAFE_INTEGER;
      return leadA - leadB;
    });

  const cheapest = rankedQuotes[0]!;
  const highest = rankedQuotes[rankedQuotes.length - 1]!;

  return {
    ok: true,
    status: 'ranked',
    recommendedQuote: cheapest,
    rankedQuotes,
    savingsVsHighestRupiah: Math.max(0, highest.totalPriceRupiah - cheapest.totalPriceRupiah),
    evidenceRefs,
  };
}

export interface BuildPurchaseOrderDraftInput {
  orgId: string;
  projectId: string;
  prId?: string | null;
  quoteId?: string | null;
  rapItem?: PurchasingRapItemRef | null;
  vendorPartyId?: string | null;
  vendorName: string;
  isNewVendor?: boolean;
  poNumber: string;
  itemName: string;
  unit: string;
  orderedQty: number;
  unitPrice: number;
  autonomy?: Autonomy;
  approvalLimitRupiah?: number;
  dailyCapRupiah?: number | null;
  dailyUsedRupiah?: number;
}

export interface BuildPurchaseOrderDraftResult {
  ok: true;
  poNumber: string;
  actionKey: 'transfer_pihak_baru' | 'create_purchase_order';
  actionStatus: ActionStatus;
  requiresOwnerApproval: boolean;
  isNewVendor: boolean;
  totalAmountRupiah: number;
  rapBudgetRupiah: number | null;
  rapVarianceRupiah: number | null;
  overRap: boolean;
  evidenceRefs: string[];
}

/** Menyusun draft PO dengan penegakan Aturan Besi #4 (vendor baru = selalu draft hingga L3) & cek RAP. */
export function buildPurchaseOrderDraft(
  input: BuildPurchaseOrderDraftInput,
): BuildPurchaseOrderDraftResult {
  const autonomy: Autonomy = input.autonomy ?? 'L1';
  const approvalLimit = input.approvalLimitRupiah ?? 0;
  const totalAmountRupiah = toRupiah(input.orderedQty * input.unitPrice);
  const rapBudgetRupiah = input.rapItem
    ? toRupiah(input.rapItem.quantity * input.rapItem.unitPrice)
    : null;
  const rapVarianceRupiah =
    rapBudgetRupiah != null ? totalAmountRupiah - rapBudgetRupiah : null;
  const overRap = rapVarianceRupiah != null && rapVarianceRupiah > 0;
  const isNewVendor = Boolean(input.isNewVendor) || !input.vendorPartyId;

  const actionKey = isNewVendor ? 'transfer_pihak_baru' : 'create_purchase_order';
  const risk: ActionRisk = isNewVendor || overRap ? 'critical' : 'commit';
  const gatePassed = !isNewVendor && !overRap && rapBudgetRupiah != null;

  const actionStatus = decideActionStatus(
    autonomy,
    risk,
    totalAmountRupiah,
    approvalLimit,
    gatePassed,
    {
      actionKey,
      dailyCapRupiah: input.dailyCapRupiah,
      dailyUsedRupiah: input.dailyUsedRupiah,
    },
  );

  const evidenceRefs = uniqueRefs([
    `planner_projects:${input.projectId}`,
    input.prId ? `planner_purchase_requisitions:${input.prId}` : null,
    input.quoteId ? `planner_vendor_quotes:${input.quoteId}` : null,
    input.rapItem ? `planner_rap_items:${input.rapItem.id}` : null,
    input.vendorPartyId ? `planner_parties:${input.vendorPartyId}` : null,
  ]);

  return {
    ok: true,
    poNumber: input.poNumber,
    actionKey,
    actionStatus,
    requiresOwnerApproval: actionStatus === 'draft',
    isNewVendor,
    totalAmountRupiah,
    rapBudgetRupiah,
    rapVarianceRupiah,
    overRap,
    evidenceRefs,
  };
}

export interface PurchaseOrderRef {
  id: string;
  orgId: string;
  projectId: string;
  rapItemId?: string | null;
  orderedQty: number;
  unitPrice: number;
  rapBudgetRupiah?: number | null;
  inventoryItemId?: string | null;
  payableId?: string | null;
}

export interface PurchaseReceiptRecord {
  id: string;
  orgId: string;
  poId: string;
  receivedQty: number;
  acceptedQty: number;
  rejectedQty: number;
  inventoryItemId?: string | null;
  payableId?: string | null;
}

export interface PurchaseReturnRecord {
  id: string;
  orgId: string;
  poId: string;
  returnedQty: number;
  unitPrice: number;
  creditAmount: number;
  status: 'draft' | 'approved' | 'shipped' | 'credited' | 'cancelled';
}

export type PurchasingAnomalyCode = 'over_delivery' | 'high_rejection_rate' | 'rap_overrun';

export interface PurchasingAnomalyItem {
  anomalyCode: PurchasingAnomalyCode;
  severity: 'medium' | 'high';
  title: string;
  evidenceRefs: string[];
}

export interface GoodsReceiptReconciliationResult {
  ok: true;
  poId: string;
  orderedQty: number;
  totalReceivedQty: number;
  totalAcceptedQty: number;
  totalRejectedQty: number;
  totalReturnedQty: number;
  netInventoryDeltaQty: number;
  grossPayableAmountRupiah: number;
  returnedCreditRupiah: number;
  netPayableAmountRupiah: number;
  rapBudgetRupiah: number | null;
  varianceVsRapRupiah: number | null;
  anomalies: PurchasingAnomalyItem[];
  evidenceRefs: string[];
}

/** Rekonsiliasi 3-arah PO × Penerimaan (GRN) × Retur terhadap stok gudang, hutang vendor, dan RAP. */
export function reconcileGoodsReceiptAndReturn(input: {
  po: PurchaseOrderRef;
  receipts: PurchaseReceiptRecord[];
  returns: PurchaseReturnRecord[];
}): GoodsReceiptReconciliationResult {
  const po = input.po;
  const receipts = input.receipts.filter((r) => r.orgId === po.orgId && r.poId === po.id);
  const returns = input.returns.filter(
    (ret) =>
      ret.orgId === po.orgId &&
      ret.poId === po.id &&
      (ret.status === 'approved' || ret.status === 'shipped' || ret.status === 'credited'),
  );

  const totalReceivedQty = receipts.reduce((s, r) => s + Number(r.receivedQty || 0), 0);
  const totalAcceptedQty = receipts.reduce((s, r) => s + Number(r.acceptedQty || 0), 0);
  const totalRejectedQty = receipts.reduce((s, r) => s + Number(r.rejectedQty || 0), 0);
  const totalReturnedQty = returns.reduce((s, r) => s + Number(r.returnedQty || 0), 0);

  const netInventoryDeltaQty = Math.max(0, totalAcceptedQty - totalReturnedQty);
  const grossPayableAmountRupiah = toRupiah(totalAcceptedQty * po.unitPrice);
  const returnedCreditRupiah = returns.reduce((s, r) => s + toRupiah(r.creditAmount), 0);
  const netPayableAmountRupiah = Math.max(0, grossPayableAmountRupiah - returnedCreditRupiah);

  const rapBudgetRupiah = po.rapBudgetRupiah != null ? toRupiah(po.rapBudgetRupiah) : null;
  const varianceVsRapRupiah =
    rapBudgetRupiah != null ? netPayableAmountRupiah - rapBudgetRupiah : null;

  const evidenceRefs = uniqueRefs([
    `planner_purchase_orders:${po.id}`,
    po.rapItemId ? `planner_rap_items:${po.rapItemId}` : null,
    po.inventoryItemId ? `planner_inventory_items:${po.inventoryItemId}` : null,
    po.payableId ? `planner_payables:${po.payableId}` : null,
    ...receipts.map((r) => `planner_purchase_receipts:${r.id}`),
    ...receipts.map((r) => (r.inventoryItemId ? `planner_inventory_items:${r.inventoryItemId}` : null)),
    ...receipts.map((r) => (r.payableId ? `planner_payables:${r.payableId}` : null)),
    ...returns.map((r) => `planner_purchase_returns:${r.id}`),
  ]);

  const anomalies: PurchasingAnomalyItem[] = [];
  if (totalReceivedQty > po.orderedQty) {
    anomalies.push({
      anomalyCode: 'over_delivery',
      severity: 'medium',
      title: `Pengiriman berlebih (${totalReceivedQty} > PO ${po.orderedQty}).`,
      evidenceRefs,
    });
  }
  if (totalReceivedQty > 0 && totalRejectedQty / totalReceivedQty > 0.1) {
    anomalies.push({
      anomalyCode: 'high_rejection_rate',
      severity: 'high',
      title: `Tingkat barang ditolak tinggi (${totalRejectedQty}/${totalReceivedQty}).`,
      evidenceRefs,
    });
  }
  if (varianceVsRapRupiah != null && varianceVsRapRupiah > 0) {
    anomalies.push({
      anomalyCode: 'rap_overrun',
      severity: 'high',
      title: `Realisasi purchasing melebihi RAP sebesar Rp ${varianceVsRapRupiah.toLocaleString('id-ID')}.`,
      evidenceRefs,
    });
  }

  return {
    ok: true,
    poId: po.id,
    orderedQty: po.orderedQty,
    totalReceivedQty,
    totalAcceptedQty,
    totalRejectedQty,
    totalReturnedQty,
    netInventoryDeltaQty,
    grossPayableAmountRupiah,
    returnedCreditRupiah,
    netPayableAmountRupiah,
    rapBudgetRupiah,
    varianceVsRapRupiah,
    anomalies,
    evidenceRefs,
  };
}

/** Isolasi ketat catatan purchasing per orgId untuk mencegah kebocoran lintas organisasi. */
export function filterPurchasingRecordsByOrg<T extends { orgId: string }>(
  orgId: string,
  records: T[],
): { orgId: string; records: T[]; crossOrgBlockedCount: number } {
  const scoped = records.filter((r) => r.orgId === orgId);
  return {
    orgId,
    records: scoped,
    crossOrgBlockedCount: records.length - scoped.length,
  };
}
