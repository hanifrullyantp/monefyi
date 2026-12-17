import { describe, expect, it } from 'vitest';
import { normalizePdfTemplate } from '../../types/estimator';
import { invoiceStatusFromAmounts, buildInvoiceNumber, buildInvoicePdfContext } from './invoicePdfContext';
import { previewEstimationDraft, previewPdfSettings } from './pdfTemplatePreviewData';
import { buildQuotationDoc, buildInvoiceDoc } from './templates';
import { buildQuotationPdfContext } from './quotationPdfContext';
import { FREE_ESTIMATOR_WATERMARK } from './pdfPlanPolicy';
import { displayOptionsFromDraft } from '../../types/pdfSettings';
import { defaultPdfSettings } from '../../services/pdfSettingsService';
import { generateQuotationPdfBlob } from './generateQuotationPdf';
import { generateInvoicePdfBlob } from './generateInvoicePdf';
import { buildKwitansiPdfInputFromDraft, generateKwitansiPdfBlob } from './generateKwitansiPdf';

describe('normalizePdfTemplate - alias lama', () => {
  it('maps classic/minimal/bold to new ids', () => {
    expect(normalizePdfTemplate('classic')).toBe('formal');
    expect(normalizePdfTemplate('minimal')).toBe('clean');
    expect(normalizePdfTemplate('bold')).toBe('fullcolor');
  });

  it('keeps new ids and falls back to modern', () => {
    expect(normalizePdfTemplate('futuristic')).toBe('futuristic');
    expect(normalizePdfTemplate('modern')).toBe('modern');
    expect(normalizePdfTemplate('unknown')).toBe('modern');
    expect(normalizePdfTemplate(null)).toBe('modern');
  });
});

describe('invoiceStatusFromAmounts', () => {
  it('returns pending/partial/paid', () => {
    expect(invoiceStatusFromAmounts(0, 1_000_000)).toBe('pending');
    expect(invoiceStatusFromAmounts(400_000, 1_000_000)).toBe('partial');
    expect(invoiceStatusFromAmounts(1_000_000, 1_000_000)).toBe('paid');
  });
});

describe('buildInvoiceNumber', () => {
  it('prefixes INV', () => {
    expect(buildInvoiceNumber('PWR-2026-001')).toBe('INV-PWR-2026-001');
  });
});

describe('quotationPdfContext - potongan tagihan', () => {
  it('uses billed grand total after billing discount', async () => {
    const draft = previewEstimationDraft('modern');
    draft.billing_config = {
      ...draft.billing_config,
      billing_discount_amount: 1_000_000,
      billing_bonus_note: 'Gratis 1 bulan garansi',
    };
    const settings = previewPdfSettings(defaultPdfSettings('org', 'CV Test'));
    const ctx = await buildQuotationPdfContext(draft, settings, displayOptionsFromDraft(draft));
    expect(ctx.billingDiscountLabel).toMatch(/1\.000\.000/);
    expect(ctx.bonusNote).toBe('Gratis 1 bulan garansi');
    expect(ctx.grandTotal).toMatch(/Rp/);
    expect(ctx.watermarkText).toBe('');
    const branded = previewPdfSettings({ ...settings, logo_url: 'https://example.com/logo.png', watermark_text: null });
    const freeCtx = await buildQuotationPdfContext(draft, branded, displayOptionsFromDraft(draft), {
      forceWatermark: true,
      allowCustomBranding: false,
    });
    expect(freeCtx.watermarkText).toBe(FREE_ESTIMATOR_WATERMARK);
    expect(freeCtx.logoDataUri).toBeNull();
    expect(ctx.grandTotal).not.toEqual(
      (await buildQuotationPdfContext(
        { ...draft, billing_config: { ...draft.billing_config, billing_discount_amount: 0, billing_bonus_note: '' } },
        settings,
        displayOptionsFromDraft(draft),
      )).grandTotal,
    );
  });
});

describe('invoicePdfContext - termin dari billing', () => {
  it('marks DP paid from local payments', async () => {
    const draft = previewEstimationDraft('modern');
    const settings = previewPdfSettings(defaultPdfSettings('org', 'CV Test'));
    const ctx = await buildInvoicePdfContext(draft, settings, displayOptionsFromDraft(draft));
    expect(ctx.invoiceNumber).toBe('INV-PWR-2026-001');
    expect(ctx.installments.length).toBeGreaterThan(0);
    expect(ctx.installments[0].status).not.toBe('pending');
    expect(ctx.paymentStatus).toBe('partial');
    expect(ctx.amountPaidRaw).toBeGreaterThan(0);
  });
});

describe('pdf templates - document definition', () => {
  it('builds quotation and invoice docs for all templates without throw', async () => {
    const ids = [
      'formal',
      'modern',
      'clean',
      'fullcolor',
      'futuristic',
      'wellness',
      'realestate',
      'cardblue',
      'greenpoly',
      'yellowblock',
      'navyorange',
      'bluepill',
      'innovagreen',
      'atlasblue',
      'yellowcharcoal',
    ] as const;
    for (const id of ids) {
      const draft = previewEstimationDraft(id);
      draft.items = [];
      const settings = previewPdfSettings(defaultPdfSettings('org', 'CV Test'));
      const opts = displayOptionsFromDraft(draft);
      const q = await buildQuotationPdfContext(draft, settings, opts);
      const i = await buildInvoicePdfContext(draft, settings, opts);
      expect(buildQuotationDoc(q).content).toBeTruthy();
      expect(buildInvoiceDoc(i).content).toBeTruthy();
    }
  });

  it('generates invoice blobs for all 10 new remake templates with items', async () => {
    const remakeTemplates = [
      'wellness',
      'realestate',
      'cardblue',
      'greenpoly',
      'yellowblock',
      'navyorange',
      'bluepill',
      'innovagreen',
      'atlasblue',
      'yellowcharcoal',
    ] as const;
    const settings = previewPdfSettings(defaultPdfSettings('org', 'CV Test'));
    for (const id of remakeTemplates) {
      const draft = previewEstimationDraft(id);
      draft.pdf_invoice_template = id;
      const opts = displayOptionsFromDraft(draft);
      const blob = await generateInvoicePdfBlob(draft, settings, opts);
      expect(blob.size).toBeGreaterThan(100);
    }
  }, 20000);
});

describe('generate blobs - tiga jenis dokumen', () => {
  it('creates quotation, invoice, and kwitansi blobs from dummy data', async () => {
    const draft = previewEstimationDraft('modern');
    const settings = previewPdfSettings(defaultPdfSettings('org', 'CV Test'));
    const opts = displayOptionsFromDraft(draft);
    const quotation = await generateQuotationPdfBlob(draft, settings, opts);
    const invoice = await generateInvoicePdfBlob(draft, settings, opts);
    const kwitansi = await generateKwitansiPdfBlob(buildKwitansiPdfInputFromDraft(draft, settings));
    expect(quotation.size).toBeGreaterThan(100);
    expect(invoice.size).toBeGreaterThan(100);
    expect(kwitansi.size).toBeGreaterThan(100);
  }, 20000);

  it('creates quotation and invoice blobs when items are empty', async () => {
    const draft = previewEstimationDraft('formal');
    draft.items = [];
    const settings = previewPdfSettings(defaultPdfSettings('org', 'CV Test'));
    const opts = displayOptionsFromDraft(draft);
    await expect(generateQuotationPdfBlob(draft, settings, opts)).resolves.toBeInstanceOf(Blob);
    await expect(generateInvoicePdfBlob(draft, settings, opts)).resolves.toBeInstanceOf(Blob);
  }, 20000);

  it('renders dual digital signatures (user & buyer) in quotation and invoice', async () => {
    const draft = previewEstimationDraft('modern');
    const dummySig = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    draft.signatures = {
      userSignature: {
        dataUri: dummySig,
        signerName: 'Pak Budi (Kontraktor)',
        signerTitle: 'Direktur',
        signedAt: '08 Nov 2026',
      },
      buyerSignature: {
        dataUri: dummySig,
        signerName: 'Ibu Anita (Pemilik Rumah)',
        signerTitle: 'Disetujui Oleh (Klien)',
        signedAt: '08 Nov 2026',
      },
      showBuyerSignature: true,
    };
    const settings = previewPdfSettings(defaultPdfSettings('org', 'CV Test'));
    const opts = displayOptionsFromDraft(draft);

    const ctx = await buildQuotationPdfContext(draft, settings, opts);
    expect(ctx.signatureDataUri).toBe(dummySig);
    expect(ctx.signatureName).toBe('Pak Budi (Kontraktor)');
    expect(ctx.buyerSignatureDataUri).toBe(dummySig);
    expect(ctx.buyerSignatureName).toBe('Ibu Anita (Pemilik Rumah)');
    expect(ctx.showBuyerSignature).toBe(true);

    const quotationBlob = await generateQuotationPdfBlob(draft, settings, opts);
    expect(quotationBlob.size).toBeGreaterThan(100);

    const invoiceBlob = await generateInvoicePdfBlob(draft, settings, opts);
    expect(invoiceBlob.size).toBeGreaterThan(100);
  }, 20000);
});

describe('invoice & quotation PDF page bounds — anti-truncation', () => {
  it('keeps all text elements within A4 horizontal margins across all 10 invoice templates', async () => {
    const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const templates = [
      'wellness',
      'realestate',
      'cardblue',
      'greenpoly',
      'yellowblock',
      'navyorange',
      'bluepill',
      'innovagreen',
      'atlasblue',
      'yellowcharcoal',
    ] as const;

    const settings = previewPdfSettings({
      ...defaultPdfSettings('org', 'Intero'),
      company_tagline: '1x Buat, Pakai Selamanya',
      address: 'Jln. Parit bugis Gg bahwan no 7A, Pontianak Tenggara, Kalimantan Barat',
      bank_name: "Bank Jago Syari'ah",
      bank_account: '501571593064',
      bank_account_name: 'Indra Gunawan',
    });

    for (const id of templates) {
      const draft = previewEstimationDraft(id);
      draft.pdf_invoice_template = id;
      const opts = displayOptionsFromDraft(draft);
      const blob = await generateInvoicePdfBlob(draft, settings, opts);
      const data = new Uint8Array(await blob.arrayBuffer());
      const pdf = await pdfjsLib.getDocument({ data }).promise;

      expect(pdf.numPages, `${id} should fit on 1 A4 page for standard 3-item preview`).toBe(1);

      const fullTexts: string[] = [];
      for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
        const page = await pdf.getPage(pageNum);
        const vp = page.getViewport({ scale: 1 });
        const tc = await page.getTextContent();
        for (const rawItem of tc.items) {
          if (!('str' in rawItem) || !rawItem.str.trim()) continue;
          fullTexts.push(rawItem.str);
          const x = Number(rawItem.transform[4]);
          const right = x + Number(rawItem.width);
          expect(
            x,
            `${id} p${pageNum} "${rawItem.str}" overflows left margin (x=${x.toFixed(2)})`,
          ).toBeGreaterThanOrEqual(34);
          expect(
            right,
            `${id} p${pageNum} "${rawItem.str}" overflows right margin (right=${right.toFixed(2)}, pageWidth=${vp.width.toFixed(2)})`,
          ).toBeLessThanOrEqual(vp.width - 34);
        }
      }

      const joined = fullTexts.join(' ');
      expect(joined).toContain('Rp 7.090.000');
      expect(joined).toContain('Rp 779.900 (11%)');
      expect(joined).toContain('Rp 7.869.900');
    }
  }, 30000);

  it('handles billion-Rupiah amounts, long addresses, discounts, and dual signatures without horizontal overflow', async () => {
    const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const dummySig = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const settings = previewPdfSettings({
      ...defaultPdfSettings('org', 'PT Karya Konstruksi Nusantara Sejahtera'),
      company_tagline: 'General Contractor, Architecture & Interior Build',
      address: 'Jl. Jend. Sudirman Kav. 52-53 Gedung Artha Graha Lt. 12, Kebayoran Baru, Jakarta Selatan 12190',
    });

    for (const id of ['greenpoly', 'cardblue', 'wellness', 'innovagreen', 'realestate'] as const) {
      const draft = previewEstimationDraft(id);
      draft.pdf_invoice_template = id;
      draft.overhead_pct = 5;
      draft.discount_pct = 3;
      draft.discount_amount = 15_000_000;
      draft.items = [
        {
          ...draft.items[0],
          name: 'Pekerjaan Struktur Beton Bertulang Rumah 2 Lantai Tipe 180',
          qty: 180,
          unit: 'm²',
          hpp_per_unit: 5_000_000,
          selling_price_per_unit: 6_850_000,
          total_hpp: 900_000_000,
          total_selling: 1_233_000_000,
          total_profit: 333_000_000,
        },
      ];
      draft.signatures = {
        userSignature: {
          dataUri: dummySig,
          signerName: 'Ir. Budi Santoso, M.T.',
          signerTitle: 'Direktur Utama',
          signedAt: '14 Des 2026',
        },
        buyerSignature: {
          dataUri: dummySig,
          signerName: 'Andi Wijaya Kusuma',
          signerTitle: 'Pemilik Proyek',
          signedAt: '14 Des 2026',
        },
        showBuyerSignature: true,
      };

      const opts = displayOptionsFromDraft(draft);
      const blob = await generateInvoicePdfBlob(draft, settings, opts);
      const data = new Uint8Array(await blob.arrayBuffer());
      const pdf = await pdfjsLib.getDocument({ data }).promise;

      for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
        const page = await pdf.getPage(pageNum);
        const vp = page.getViewport({ scale: 1 });
        const tc = await page.getTextContent();
        for (const rawItem of tc.items) {
          if (!('str' in rawItem) || !rawItem.str.trim()) continue;
          const x = Number(rawItem.transform[4]);
          const right = x + Number(rawItem.width);
          expect(
            right,
            `${id} stress p${pageNum} "${rawItem.str}" overflows right margin (right=${right.toFixed(2)}/${vp.width.toFixed(2)})`,
          ).toBeLessThanOrEqual(vp.width - 34);
        }
      }
    }
  }, 30000);
});
