import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import type { NormalizedProjectView } from '../../../lib/migration/project-normalize';
import type { RapItem } from '../../../services/rapService';
import type { PdfSettings } from '../../../types/pdfSettings';
import { formatDateId, formatRupiah } from '../../../utils/projectUi';

export type ProjectReportKind =
  | 'Laporan Mingguan'
  | 'Laporan Keuangan'
  | 'Laporan Progress'
  | 'Laporan Klien (Ringkasan)';

export type RapActualMap = Record<string, { qty?: number; amount?: number }>;

export type ProjectReportPdfInput = {
  reportType: ProjectReportKind;
  reportDate?: string;
  normalized: NormalizedProjectView;
  rapItems: RapItem[];
  rapActuals?: RapActualMap;
  pdfSettings?: Partial<PdfSettings> | null;
  companyName?: string;
  printedAt?: Date;
};

export function localDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatPrintedAt(date: Date): string {
  return date.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function progressSection(normalized: NormalizedProjectView): Content[] {
  const p = normalized.project;
  return [
    { text: 'PROGRESS FISIK', style: 'section' },
    {
      table: {
        widths: ['*', '*', '*'],
        body: [[
          { text: 'Rencana', style: 'th' },
          { text: 'Realisasi', style: 'th' },
          { text: 'Deviasi', style: 'th' },
        ], [
          `${p.progress.plan}%`,
          `${p.progress.actual}%`,
          `${p.progress.deviation >= 0 ? '+' : ''}${p.progress.deviation}%`,
        ]],
      },
      layout: 'lightHorizontalLines',
      margin: [0, 0, 0, 12],
    },
  ];
}

function progressDetailsSection(normalized: NormalizedProjectView): Content[] {
  const rows = normalized.project.timeline;
  if (rows.length === 0) {
    return [
      { text: 'RINCIAN PROGRESS', style: 'section' },
      { text: 'Belum ada rincian pekerjaan.', style: 'muted', margin: [0, 0, 0, 12] },
    ];
  }
  return [
    { text: 'RINCIAN PROGRESS', style: 'section' },
    {
      table: {
        widths: ['*', 50, 60, 65, 65],
        body: [
          [
            { text: 'Pekerjaan', style: 'th' },
            { text: 'Bobot', style: 'th', alignment: 'right' },
            { text: 'Rencana', style: 'th', alignment: 'right' },
            { text: 'Realisasi', style: 'th', alignment: 'right' },
            { text: 'Deviasi', style: 'th', alignment: 'right' },
          ],
          ...rows.map(row => {
            const deviation = row.progress - row.planProgress;
            return [
              row.name,
              `${row.weight}%`,
              `${row.planProgress}%`,
              `${row.progress}%`,
              `${deviation >= 0 ? '+' : ''}${deviation}%`,
            ];
          }),
        ],
      },
      layout: 'lightHorizontalLines',
      margin: [0, 0, 0, 12],
    },
  ];
}

function financeSummarySection(normalized: NormalizedProjectView): Content[] {
  const p = normalized.project;
  return [
    { text: 'RINGKASAN KEUANGAN', style: 'section' },
    {
      table: {
        widths: ['*', '*'],
        body: [
          ['Nilai Kontrak', formatRupiah(p.contractValue)],
          ['Total RAP', formatRupiah(p.rap.totalRAP)],
          ['Realisasi Biaya', formatRupiah(p.rap.realisasi)],
          ['Dana Masuk', formatRupiah(normalized.totalPemasukan)],
          ['Saldo Kas Proyek', formatRupiah(p.saldo)],
          ['Est. Laba', formatRupiah(p.rap.estLaba)],
        ],
      },
      layout: 'lightHorizontalLines',
      margin: [0, 0, 0, 12],
    },
  ];
}

function clientPaymentSection(normalized: NormalizedProjectView): Content[] {
  const p = normalized.project;
  return [
    { text: 'STATUS PEMBAYARAN KONTRAK', style: 'section' },
    {
      table: {
        widths: ['*', '*'],
        body: [
          ['Nilai Kontrak', formatRupiah(p.contractValue)],
          ['Sudah Dibayar', formatRupiah(normalized.totalPemasukan)],
          ['Sisa Tagihan', formatRupiah(p.budget.piutang)],
        ],
      },
      layout: 'lightHorizontalLines',
      margin: [0, 0, 0, 12],
    },
  ];
}

function rapTableSection(rapItems: RapItem[], rapActuals: RapActualMap): Content[] {
  let totalPagu = 0;
  let totalRealisasi = 0;
  const rows: Content[][] = rapItems.map((item, index) => {
    const quantity = Number(item.quantity) || 0;
    const unitPrice = Number(item.unit_price) || 0;
    const pagu = quantity * unitPrice;
    const realisasi = Number(rapActuals[item.id]?.amount) || 0;
    const sisa = pagu - realisasi;
    totalPagu += pagu;
    totalRealisasi += realisasi;
    return [
      String(index + 1),
      item.name,
      item.type,
      `${quantity} ${item.unit}`,
      formatRupiah(pagu),
      formatRupiah(realisasi),
      formatRupiah(sisa),
    ];
  });
  const totalSisa = totalPagu - totalRealisasi;
  return [
    { text: 'RINCIAN RAP', style: 'section' },
    {
      table: {
        widths: [24, '*', 65, 80, 70, 70, 65],
        body: [
          [
            { text: 'No', style: 'th' },
            { text: 'Uraian', style: 'th' },
            { text: 'Kategori', style: 'th' },
            { text: 'Volume Satuan', style: 'th' },
            { text: 'Pagu RAP', style: 'th', alignment: 'right' },
            { text: 'Realisasi', style: 'th', alignment: 'right' },
            { text: 'Sisa', style: 'th', alignment: 'right' },
          ],
          ...rows,
          [
            { text: 'TOTAL', colSpan: 4, style: 'th' },
            {},
            {},
            {},
            { text: formatRupiah(totalPagu), style: 'th', alignment: 'right' },
            { text: formatRupiah(totalRealisasi), style: 'th', alignment: 'right' },
            { text: formatRupiah(totalSisa), style: 'th', alignment: 'right' },
          ],
        ],
      },
      layout: 'lightHorizontalLines',
      margin: [0, 0, 0, 12],
    },
  ];
}

export function buildProjectReportPdfDefinition(input: ProjectReportPdfInput): TDocumentDefinitions {
  const {
    reportType,
    normalized,
    rapItems,
    rapActuals = {},
    pdfSettings,
    companyName,
    printedAt = new Date(),
  } = input;
  const reportDate = input.reportDate || localDateKey();
  const p = normalized.project;
  const company = pdfSettings?.company_name?.trim() || companyName?.trim() || 'Froyek';
  const contactLine = [
    pdfSettings?.address?.trim(),
    pdfSettings?.phone?.trim(),
    pdfSettings?.email?.trim(),
    pdfSettings?.website?.trim(),
  ].filter(Boolean).join(' · ');
  const signatureName = pdfSettings?.signature_name?.trim() || company;
  const signatureTitle = pdfSettings?.signature_title?.trim() || 'Penanggung Jawab';

  const kop: Content[] = [
    { text: company, style: 'company' },
  ];
  if (pdfSettings?.company_tagline?.trim()) {
    kop.push({ text: pdfSettings.company_tagline.trim(), style: 'muted' });
  }
  if (contactLine) {
    kop.push({ text: contactLine, style: 'muted' });
  }
  kop.push({
    canvas: [{ type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 1, lineColor: '#0A3A2E' }],
    margin: [0, 6, 0, 10],
  });

  const content: Content[] = [
    ...kop,
    { text: reportType.toUpperCase(), style: 'eyebrow' },
    { text: p.name, style: 'title' },
    {
      columns: [
        { text: `Klien: ${p.client || '-'}`, style: 'muted' },
        { text: `Per ${formatDateId(reportDate)}`, style: 'muted', alignment: 'right' },
      ],
      margin: [0, 4, 0, 2],
    },
    {
      text: `Dicetak: ${formatPrintedAt(printedAt)}`,
      style: 'muted',
      margin: [0, 0, 0, 14],
    },
  ];

  if (reportType === 'Laporan Klien (Ringkasan)') {
    content.push(...progressSection(normalized), ...clientPaymentSection(normalized));
  } else if (reportType === 'Laporan Progress') {
    content.push(...progressSection(normalized), ...progressDetailsSection(normalized));
  } else {
    content.push(
      ...financeSummarySection(normalized),
      ...rapTableSection(rapItems, rapActuals),
    );
  }

  content.push({
    columns: [
      { width: '*', text: '' },
      {
        width: 220,
        alignment: 'center',
        stack: [
          { text: 'Hormat kami,', style: 'muted' },
          { text: '\n\n\n' },
          { text: signatureName, bold: true },
          { text: signatureTitle, style: 'muted' },
        ],
      },
    ],
    margin: [0, 18, 0, 0],
  });

  return {
    content,
    defaultStyle: { fontSize: 10, color: '#0F172A' },
    styles: {
      company: { fontSize: 14, bold: true, color: '#0A3A2E' },
      eyebrow: { fontSize: 9, bold: true, color: '#0F7052', characterSpacing: 1.2, margin: [0, 0, 0, 4] },
      title: { fontSize: 18, bold: true, color: '#0A3A2E' },
      muted: { fontSize: 9, color: '#64748B' },
      section: { fontSize: 10, bold: true, color: '#0A3A2E', margin: [0, 0, 0, 4] },
      th: { bold: true, color: '#0A3A2E', fillColor: '#F4F7F5' },
    },
    footer: (currentPage: number, pageCount: number): Content => ({
      columns: [
        { text: pdfSettings?.footer_text?.trim() || '', style: 'muted', width: '*' },
        { text: `Halaman ${currentPage} dari ${pageCount}`, style: 'muted', alignment: 'right' },
      ],
      margin: [40, 8, 40, 0],
    }),
  };
}
