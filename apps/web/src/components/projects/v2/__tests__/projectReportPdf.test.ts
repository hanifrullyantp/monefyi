import { describe, expect, it } from 'vitest';
import type { TDocumentDefinitions } from 'pdfmake/interfaces';
import type { NormalizedProjectView } from '../../../../lib/migration/project-normalize';
import type { MappedProjectView } from '../../../../lib/migration/planner-mapper';
import type { RapItem } from '../../../../services/rapService';
import {
  buildProjectReportPdfDefinition,
  localDateKey,
  type ProjectReportKind,
} from '../projectReportPdf';
import { computeFallbackEvm } from '../projectEvmFallback';

function baseProject(overrides: Partial<MappedProjectView> = {}): MappedProjectView {
  return {
    id: 'p1',
    name: 'Proyek Uji',
    client: 'Klien Uji',
    type: 'Konstruksi',
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    duration: 365,
    contractValue: 200_000_000,
    saldo: 25_000_000,
    status: 'ok',
    progress: { plan: 40, actual: 50, deviation: 10 },
    rap: {
      totalRAP: 100_000_000,
      realisasi: 60_000_000,
      estLaba: 40_000_000,
      materials: [],
      workers: [],
    },
    budget: {
      bahan: { plan: 60_000_000, actual: 40_000_000 },
      tukang: { plan: 40_000_000, actual: 20_000_000 },
      piutang: 30_000_000,
      hutang: 5_000_000,
    },
    payments: [],
    expenses: [],
    timeline: [
      {
        id: 1,
        name: 'Pekerjaan Pondasi',
        weight: 20,
        progress: 55,
        planProgress: 50,
        status: 'active',
        start: '2026-01-01',
        end: '2026-03-31',
      },
    ],
    hutangPiutang: [],
    ...overrides,
  };
}

function normalizedView(project = baseProject()): NormalizedProjectView {
  return {
    project,
    totalRealisasi: project.rap.realisasi,
    totalPemasukan: 80_000_000,
    sisaKontrak: 140_000_000,
    sisaPembayaran: 120_000_000,
    realisasiPct: '30',
    totalAktiva: 0,
    totalPasiva: 0,
    estLaba: project.rap.estLaba,
    bahanActual: project.budget.bahan.actual,
    tukangActual: project.budget.tukang.actual,
    hutangItems: [],
    piutangItems: [],
    workItems: [],
    checkedCount: 0,
    totalWorkItems: 0,
    allTransactions: [],
  };
}

const rapItems: RapItem[] = [
  { id: 'rap-1', project_id: 'p1', type: 'material', name: 'Semen Portland', unit: 'sak', quantity: 10, unit_price: 60_000 },
  { id: 'rap-2', project_id: 'p1', type: 'labor', name: 'Pasang Dinding', unit: 'm2', quantity: 20, unit_price: 50_000 },
];

const rapActuals = {
  'rap-1': { amount: 120_000 },
  'rap-2': { amount: 250_000 },
};

function collectText(node: unknown, out: string[] = []): string[] {
  if (node == null) return out;
  if (typeof node === 'string' || typeof node === 'number') {
    out.push(String(node));
    return out;
  }
  if (Array.isArray(node)) {
    for (const item of node) collectText(item, out);
    return out;
  }
  if (typeof node === 'object') {
    for (const value of Object.values(node as Record<string, unknown>)) collectText(value, out);
  }
  return out;
}

function contentText(definition: TDocumentDefinitions): string {
  return collectText(definition.content).join('\n');
}

function build(kind: ProjectReportKind, overrides: Partial<Parameters<typeof buildProjectReportPdfDefinition>[0]> = {}) {
  return buildProjectReportPdfDefinition({
    reportType: kind,
    reportDate: '2026-12-22',
    normalized: normalizedView(),
    rapItems,
    rapActuals,
    pdfSettings: {
      company_name: 'PT Kontraktor Uji',
      company_tagline: 'Bangun Lebih Baik',
      address: 'Jl. Uji No. 1',
      phone: '021-123',
      email: 'halo@uji.id',
      signature_name: 'Andi',
      signature_title: 'Direktur',
      footer_text: 'Terima kasih',
    },
    companyName: 'Organisasi Fallback',
    printedAt: new Date('2026-12-22T03:00:00.000Z'),
    ...overrides,
  });
}

describe('buildProjectReportPdfDefinition', () => {
  it('builds all four report kinds with header, signature, and paginated footer', () => {
    const kinds: ProjectReportKind[] = [
      'Laporan Mingguan',
      'Laporan Keuangan',
      'Laporan Progress',
      'Laporan Klien (Ringkasan)',
    ];
    for (const kind of kinds) {
      const definition = build(kind);
      const text = contentText(definition);
      expect(text).toContain('PT Kontraktor Uji');
      expect(text).toContain('Proyek Uji');
      expect(text).toContain(kind.toUpperCase());
      expect(text).toContain('Hormat kami');
      expect(text).toContain('Andi');
      const footer = definition.footer;
      expect(typeof footer).toBe('function');
      if (typeof footer === 'function') {
        const footerFn = footer as unknown as (
          currentPage: number,
          pageCount: number,
          pageSize: unknown,
        ) => unknown;
        const footerText = collectText(footerFn(1, 3, {})).join(' ');
        expect(footerText).toContain('Halaman 1 dari 3');
        expect(footerText).toContain('Terima kasih');
      }
    }
  });

  it('renders RAP items and total row in Mingguan and Keuangan reports', () => {
    for (const kind of ['Laporan Mingguan', 'Laporan Keuangan'] as const) {
      const text = contentText(build(kind));
      expect(text).toContain('RINCIAN RAP');
      expect(text).toContain('Semen Portland');
      expect(text).toContain('Pasang Dinding');
      expect(text).toContain('TOTAL');
      expect(text).toContain('Pagu RAP');
    }
  });

  it('renders plan vs actual, deviation, and detail in Progress report', () => {
    const text = contentText(build('Laporan Progress'));
    expect(text).toContain('PROGRESS FISIK');
    expect(text).toContain('RINCIAN PROGRESS');
    expect(text).toContain('Pekerjaan Pondasi');
    expect(text).toContain('+5%');
  });

  it('keeps client report free of Total RAP, internal cost realization, and Est. Laba', () => {
    const text = contentText(build('Laporan Klien (Ringkasan)'));
    expect(text).toContain('STATUS PEMBAYARAN KONTRAK');
    expect(text).toContain('Nilai Kontrak');
    expect(text).toContain('Sudah Dibayar');
    expect(text).toContain('Sisa Tagihan');
    expect(text).not.toContain('Total RAP');
    expect(text).not.toContain('Realisasi Biaya');
    expect(text).not.toContain('HPP');
    expect(text).not.toContain('Est. Laba');
    expect(text).not.toContain('Semen Portland');
  });

  it('uses a local YYYY-MM-DD report date by default', () => {
    expect(localDateKey(new Date(2026, 11, 5, 23, 30))).toBe('2026-12-05');
    const definition = buildProjectReportPdfDefinition({
      reportType: 'Laporan Progress',
      normalized: normalizedView(),
      rapItems: [],
      companyName: 'Organisasi Fallback',
    });
    expect(contentText(definition)).toContain('Dicetak:');
  });
});

describe('computeFallbackEvm', () => {
  it('derives CPI, SPI, EAC, and ETC from BAC, plan, actual, and AC', () => {
    const evm = computeFallbackEvm({
      totalRAP: 100_000_000,
      actualProgress: 50,
      planProgress: 40,
      realisasi: 60_000_000,
    });
    expect(evm).not.toBeNull();
    expect(evm!.totalBudget).toBe(100_000_000);
    expect(evm!.ev).toBe(50_000_000);
    expect(evm!.pv).toBe(40_000_000);
    expect(evm!.ac).toBe(60_000_000);
    expect(evm!.spi).toBeCloseTo(1.25);
    expect(evm!.cpi).toBeCloseTo(50_000_000 / 60_000_000);
    expect(evm!.eac).toBeCloseTo(120_000_000);
    expect(evm!.etc).toBeCloseTo(60_000_000);
  });

  it('guards zero division and zero budget', () => {
    expect(computeFallbackEvm({ totalRAP: 0, actualProgress: 50, planProgress: 40, realisasi: 10 })).toBeNull();
    const zeroPlan = computeFallbackEvm({ totalRAP: 100, actualProgress: 50, planProgress: 0, realisasi: 10 });
    expect(zeroPlan?.spi).toBe(0);
    const zeroAc = computeFallbackEvm({ totalRAP: 100, actualProgress: 50, planProgress: 40, realisasi: 0 });
    expect(zeroAc?.cpi).toBe(0);
    expect(zeroAc?.eac).toBe(100);
    expect(zeroAc?.etc).toBe(100);
  });
});
