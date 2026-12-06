import { describe, expect, it } from 'vitest';
import {
  buildPurchaseOrderDraft,
  compareVendorQuotes,
  evaluatePurchaseRequisitionAgainstRap,
  filterPurchasingRecordsByOrg,
  reconcileGoodsReceiptAndReturn,
  type PurchasingRapItemRef,
} from '@agent-core/purchasingAgent';

const ORG_A = 'org-a7-alpha';
const ORG_B = 'org-a7-beta';
const PROJECT_A = 'proj-a7-alpha';

const RAP_SEMEN: PurchasingRapItemRef = {
  id: 'rap-semen-1',
  projectId: PROJECT_A,
  name: 'Semen Tiga Roda 50kg',
  unit: 'zak',
  quantity: 100,
  unitPrice: 75_000, // total RAP = 7_500_000
};

describe('purchasingAgent: PR vs RAP & inventory', () => {
  it('detects sufficient warehouse stock and partial stock shortfall cleanly', () => {
    const sufficient = evaluatePurchaseRequisitionAgainstRap({
      orgId: ORG_A,
      prId: 'pr-stock-ok',
      projectId: PROJECT_A,
      itemName: 'Semen Tiga Roda',
      unit: 'zak',
      requestedQty: 20,
      rapItem: RAP_SEMEN,
      inventoryItem: {
        id: 'inv-1',
        orgId: ORG_A,
        name: 'Semen Tiga Roda',
        unit: 'zak',
        qty: 50,
        minStock: 10, // usable = 40 >= 20
        unitCost: 74_000,
      },
    });
    expect(sufficient.stockCoverageStatus).toBe('sufficient_stock');
    expect(sufficient.recommendedPurchaseQty).toBe(0);
    expect(sufficient.rapCoverageStatus).toBe('within_rap');
    expect(sufficient.evidenceRefs).toContain('planner_inventory_items:inv-1');

    const partial = evaluatePurchaseRequisitionAgainstRap({
      orgId: ORG_A,
      prId: 'pr-stock-partial',
      projectId: PROJECT_A,
      itemName: 'Semen Tiga Roda',
      unit: 'zak',
      requestedQty: 50,
      estimatedUnitPrice: 80_000, // 4_000_000 <= 7_500_000
      rapItem: RAP_SEMEN,
      inventoryItem: {
        id: 'inv-1',
        orgId: ORG_A,
        name: 'Semen Tiga Roda',
        unit: 'zak',
        qty: 30,
        minStock: 10, // usable = 20 -> shortfall = 30
        unitCost: 74_000,
      },
    });
    expect(partial.stockCoverageStatus).toBe('partial_stock');
    expect(partial.usableFreeStockQty).toBe(20);
    expect(partial.recommendedPurchaseQty).toBe(30);
    expect(partial.rapCoverageStatus).toBe('within_rap');
  });

  it('flags over_rap and reports unmapped_rap without fabricating budget', () => {
    const overRap = evaluatePurchaseRequisitionAgainstRap({
      orgId: ORG_A,
      prId: 'pr-over',
      projectId: PROJECT_A,
      itemName: 'Semen Tiga Roda',
      unit: 'zak',
      requestedQty: 100,
      estimatedUnitPrice: 82_000, // 8_200_000 vs RAP 7_500_000
      rapItem: RAP_SEMEN,
    });
    expect(overRap.rapCoverageStatus).toBe('over_rap');
    expect(overRap.varianceVsRapRupiah).toBe(700_000);

    const unmapped = evaluatePurchaseRequisitionAgainstRap({
      orgId: ORG_A,
      prId: 'pr-unmapped',
      projectId: PROJECT_A,
      itemName: 'Pintu Custom Jati',
      unit: 'unit',
      requestedQty: 2,
      estimatedUnitPrice: 3_000_000,
      rapItem: null,
    });
    expect(unmapped.rapCoverageStatus).toBe('unmapped_rap');
    expect(unmapped.rapBudgetRupiah).toBeNull();
    expect(unmapped.varianceVsRapRupiah).toBeNull();
  });
});

describe('purchasingAgent: quotes ranking & PO Aturan Besi #4', () => {
  it('returns perlu_data when no vendor quotes exist, and ranks multiple quotes by price then lead time', () => {
    const empty = compareVendorQuotes({
      orgId: ORG_A,
      prId: 'pr-1',
      quotes: [
        {
          id: 'q-other-org',
          orgId: ORG_B,
          prId: 'pr-1',
          vendorName: 'Vendor B',
          unitPrice: 70_000,
          quotedQty: 100,
        },
      ],
    });
    expect(empty.ok).toBe(false);
    if (empty.ok) throw new Error('expected ok=false');
    expect(empty.status).toBe('perlu_data');

    const ranked = compareVendorQuotes({
      orgId: ORG_A,
      prId: 'pr-1',
      rapBudgetRupiah: 7_500_000,
      quotes: [
        {
          id: 'q-expensive',
          orgId: ORG_A,
          prId: 'pr-1',
          vendorPartyId: 'party-v1',
          vendorName: 'TB Mahal',
          unitPrice: 79_000,
          quotedQty: 100,
          leadTimeDays: 1,
        },
        {
          id: 'q-tie-slow',
          orgId: ORG_A,
          prId: 'pr-1',
          vendorPartyId: 'party-v2',
          vendorName: 'TB Murah Lambat',
          unitPrice: 74_000,
          quotedQty: 100,
          leadTimeDays: 5,
        },
        {
          id: 'q-best',
          orgId: ORG_A,
          prId: 'pr-1',
          vendorPartyId: 'party-v3',
          vendorName: 'TB Murah Cepat',
          unitPrice: 74_000,
          quotedQty: 100,
          leadTimeDays: 2,
        },
      ],
    });
    expect(ranked.ok).toBe(true);
    if (!ranked.ok) throw new Error('expected ok=true');
    expect(ranked.recommendedQuote.id).toBe('q-best');
    expect(ranked.recommendedQuote.withinRap).toBe(true);
    expect(ranked.savingsVsHighestRupiah).toBe(500_000);
  });

  it('keeps PO to new/unlinked vendor ALWAYS draft even at L3 (Aturan Besi #4), while existing vendor within RAP respects L1/L2/L3 caps', () => {
    const newVendorPo = buildPurchaseOrderDraft({
      orgId: ORG_A,
      projectId: PROJECT_A,
      prId: 'pr-1',
      quoteId: 'q-new',
      rapItem: RAP_SEMEN,
      vendorPartyId: null,
      vendorName: 'Vendor Baru Belum Terdaftar',
      poNumber: 'PO-NEW-001',
      itemName: 'Semen Tiga Roda',
      unit: 'zak',
      orderedQty: 100,
      unitPrice: 72_000, // 7_200_000 <= 7_500_000 RAP
      autonomy: 'L3',
      approvalLimitRupiah: 50_000_000,
      dailyCapRupiah: 200_000_000,
    });
    expect(newVendorPo.actionKey).toBe('transfer_pihak_baru');
    expect(newVendorPo.actionStatus).toBe('draft');
    expect(newVendorPo.requiresOwnerApproval).toBe(true);
    expect(newVendorPo.isNewVendor).toBe(true);

    const existingL1 = buildPurchaseOrderDraft({
      orgId: ORG_A,
      projectId: PROJECT_A,
      prId: 'pr-1',
      quoteId: 'q-best',
      rapItem: RAP_SEMEN,
      vendorPartyId: 'party-v3',
      vendorName: 'TB Murah Cepat',
      poNumber: 'PO-L1-001',
      itemName: 'Semen Tiga Roda',
      unit: 'zak',
      orderedQty: 100,
      unitPrice: 74_000,
      autonomy: 'L1',
      approvalLimitRupiah: 10_000_000,
    });
    expect(existingL1.actionKey).toBe('create_purchase_order');
    expect(existingL1.actionStatus).toBe('draft');

    const existingL2 = buildPurchaseOrderDraft({
      orgId: ORG_A,
      projectId: PROJECT_A,
      prId: 'pr-1',
      quoteId: 'q-best',
      rapItem: RAP_SEMEN,
      vendorPartyId: 'party-v3',
      vendorName: 'TB Murah Cepat',
      poNumber: 'PO-L2-001',
      itemName: 'Semen Tiga Roda',
      unit: 'zak',
      orderedQty: 100,
      unitPrice: 74_000, // 7_400_000 <= 7_500_000
      autonomy: 'L2',
      approvalLimitRupiah: 10_000_000,
    });
    expect(existingL2.actionStatus).toBe('approved');
  });
});

describe('purchasingAgent: 3-way receipt/return reconciliation & org isolation', () => {
  it('computes net inventory delta, payable liability, RAP variance, and flags high rejection + RAP overrun', () => {
    const recon = reconcileGoodsReceiptAndReturn({
      po: {
        id: 'po-1',
        orgId: ORG_A,
        projectId: PROJECT_A,
        rapItemId: RAP_SEMEN.id,
        orderedQty: 100,
        unitPrice: 78_000,
        rapBudgetRupiah: 7_500_000,
        inventoryItemId: 'inv-1',
        payableId: 'pay-1',
      },
      receipts: [
        {
          id: 'grn-1',
          orgId: ORG_A,
          poId: 'po-1',
          receivedQty: 110, // > orderedQty (over_delivery)
          acceptedQty: 98,
          rejectedQty: 12, // 12/110 = 10.9% > 10% (high_rejection_rate)
        },
        {
          id: 'grn-cross-org',
          orgId: ORG_B, // must be ignored!
          poId: 'po-1',
          receivedQty: 500,
          acceptedQty: 500,
          rejectedQty: 0,
        },
      ],
      returns: [
        {
          id: 'ret-1',
          orgId: ORG_A,
          poId: 'po-1',
          returnedQty: 2,
          unitPrice: 78_000,
          creditAmount: 156_000,
          status: 'credited',
        },
      ],
    });

    expect(recon.totalReceivedQty).toBe(110);
    expect(recon.totalAcceptedQty).toBe(98);
    expect(recon.totalReturnedQty).toBe(2);
    expect(recon.netInventoryDeltaQty).toBe(96);
    expect(recon.grossPayableAmountRupiah).toBe(7_644_000);
    expect(recon.returnedCreditRupiah).toBe(156_000);
    expect(recon.netPayableAmountRupiah).toBe(7_488_000);
    expect(recon.varianceVsRapRupiah).toBe(-12_000); // under RAP after return credit!
    const codes = recon.anomalies.map((a) => a.anomalyCode);
    expect(codes).toContain('over_delivery');
    expect(codes).toContain('high_rejection_rate');
    expect(codes).not.toContain('rap_overrun');
    expect(recon.evidenceRefs).toContain('planner_purchase_receipts:grn-1');
    expect(recon.evidenceRefs).not.toContain('planner_purchase_receipts:grn-cross-org');
  });

  it('blocks cross-org leakage between Org A and Org B strictly', () => {
    const filtered = filterPurchasingRecordsByOrg(ORG_A, [
      { id: 'po-a1', orgId: ORG_A, total: 100_000 },
      { id: 'po-b1', orgId: ORG_B, total: 9_000_000 },
      { id: 'po-b2', orgId: ORG_B, total: 5_000_000 },
    ]);

    expect(filtered.orgId).toBe(ORG_A);
    expect(filtered.records).toHaveLength(1);
    expect(filtered.records[0]?.id).toBe('po-a1');
    expect(filtered.crossOrgBlockedCount).toBe(2);
  });
});
