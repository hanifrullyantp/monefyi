import { describe, expect, it } from 'vitest';
import { frameStepToCanonical } from '../canonical';
import type { ResolvedStepEntities } from '../entityResolver';

const baseResolved: ResolvedStepEntities = {
  project: { id: 'p1', name: 'Gudang Melati', client_name: 'PT Karya' },
  projectAmbiguous: null,
  estimation: { id: 'e1', title: 'Penawaran Anggrek', code: 'EST-001', customer_name: 'Bu Maya' },
  estimationAmbiguous: null,
  partyName: 'CV Mawar',
  partyId: null,
  stockItemName: 'Cat Dasar',
  stockItemId: null,
  itemText: 'engsel',
  titleText: 'cek pintu',
  nominalText: '1,2jt',
  dateText: 'besok',
  qty: 10,
  unit: 'sak',
};

describe('R4 F2 — frameStepToCanonical', () => {
  it('membentuk kalimat kanonik valid untuk realisasi, pemasukan DP, tugas, RAP, dan Estimator', () => {
    expect(
      frameStepToCanonical(
        { intent: 'catat_biaya', target: 'realisasi', entities: {}, span: 'x' },
        baseResolved,
      ).canonical,
    ).toBe('catat biaya engsel Rp 1.200.000 di Gudang Melati');

    expect(
      frameStepToCanonical(
        { intent: 'catat_pemasukan', target: 'pemasukan', entities: {}, span: 'setor uang muka' },
        baseResolved,
      ).canonical,
    ).toBe('catat DP masuk Rp 1.200.000 untuk proyek Gudang Melati');

    expect(
      frameStepToCanonical(
        { intent: 'buat_tugas', target: 'tugas', entities: {}, span: 'x' },
        baseResolved,
      ).canonical,
    ).toBe('buatkan tugas cek pintu besok di Gudang Melati');

    expect(
      frameStepToCanonical(
        { intent: 'tanya_data', target: 'hutang', entities: {}, span: 'x' },
        baseResolved,
      ).canonical,
    ).toBe('cek hutang ke CV Mawar');

    expect(
      frameStepToCanonical(
        { intent: 'tanya_data', target: 'stok', entities: {}, span: 'x' },
        baseResolved,
      ).canonical,
    ).toBe('cek stok Cat Dasar');

    expect(
      frameStepToCanonical(
        { intent: 'tanya_data', target: 'estimator', entities: {}, span: 'x' },
        baseResolved,
      ).canonical,
    ).toBe('bacakan isi item dan total harga jual dari Penawaran Anggrek');

    expect(
      frameStepToCanonical(
        { intent: 'tambah_item', target: 'rap', entities: {}, span: 'x' },
        baseResolved,
      ).canonical,
    ).toBe('tambahkan ke rap Gudang Melati: engsel 10 sak @ Rp 1.200.000');
  });

  it('menandai slot hilang ketika proyek atau nominal tidak ada', () => {
    const noProj = { ...baseResolved, project: null };
    const incRes = frameStepToCanonical(
      { intent: 'catat_pemasukan', target: 'pemasukan', entities: {}, span: 'x' },
      noProj,
    );
    expect(incRes.canonical).toBeNull();
    expect(incRes.missingSlot).toBe('proyek');

    const noAmt = { ...baseResolved, nominalText: null };
    const costRes = frameStepToCanonical(
      { intent: 'catat_biaya', target: 'realisasi', entities: {}, span: 'x' },
      noAmt,
    );
    expect(costRes.canonical).toBeNull();
    expect(costRes.missingSlot).toBe('nominal');
  });
});
